// Designs live as plain folders in ~/Maulstick, so nothing depends on a service staying alive.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { createRequire } from 'node:module';
import { applyOp, DesignError } from './ops.mjs';
import { makeResources, addFont, addImage, drawDesign, fontKey } from './render.mjs';
import { settle } from './layout.mjs';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
export const HOME = process.env.MAULSTICK_HOME || path.join(os.homedir(), 'Maulstick');
const FONTS = path.join(HOME, '.fonts');
const fail = m => { throw new DesignError(m); };
export const slug = s => String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

let ck;
export const skia = () => ck ||= require('canvaskit-wasm/bin/full/canvaskit.js')({ locateFile: f => path.join(path.dirname(require.resolve('canvaskit-wasm/bin/full/canvaskit.js')), f) });

export const dir = name => {
  const s = slug(name || ''); if (!s) fail('Which design? Give its name');
  return path.join(HOME, s);
};
const file = name => path.join(dir(name), 'design.json');
export const exists = name => fs.existsSync(file(name));
export function load(name) {
  if (!exists(name)) fail(`No design "${slug(name)}". Designs: ${all().map(d => d.name).join(', ') || 'none yet, make one with new'}`);
  return JSON.parse(fs.readFileSync(file(name), 'utf8'));
}
export function all() {
  if (!fs.existsSync(HOME)) return [];
  return fs.readdirSync(HOME).filter(n => fs.existsSync(path.join(HOME, n, 'design.json')))
    .map(n => { const d = JSON.parse(fs.readFileSync(path.join(HOME, n, 'design.json'), 'utf8')); return { name: n, w: d.w, h: d.h, layers: d.layers.length, changed: fs.statSync(path.join(HOME, n, 'design.json')).mtimeMs }; })
    .sort((a, b) => b.changed - a.changed);
}
export function writeAtomic(f, data) { const t = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}`; fs.writeFileSync(t, data); fs.renameSync(t, f); }

export async function locked(name, work) {
  const l = path.join(dir(name), '.lock');
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(l); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      let age = 0; try { age = Date.now() - fs.statSync(l).mtimeMs; } catch { continue; }
      if (age > 60000) { fs.rmSync(l, { recursive: true, force: true }); continue; }
      if (i > 400) fail('Another agent is holding this design. Try again');
      await new Promise(r => setTimeout(r, 50));
    }
  }
  try { return await work(); } finally { fs.rmSync(l, { recursive: true, force: true }); }
}
export function save(name, d) {
  const root = dir(name), hist = path.join(root, 'history');
  fs.mkdirSync(hist, { recursive: true });
  if (exists(name)) fs.copyFileSync(file(name), path.join(hist, `${String(d.rev).padStart(6, '0')}.json`));
  d.rev++;
  writeAtomic(file(name), JSON.stringify(d, null, 1));
  for (const old of fs.readdirSync(hist).sort().slice(0, -200)) fs.unlinkSync(path.join(hist, old));
}
export function create(name, { w = 1080, h = 1350, background = '#ffffff', kind } = {}) {
  if (exists(name)) fail(`"${slug(name)}" already exists. Pick another name, or fork it`);
  for (const v of [w, h]) if (!(v >= 16 && v <= 8192)) fail('Width and height must be 16 to 8192');
  fs.mkdirSync(path.join(dir(name), 'assets'), { recursive: true });
  const d = { v: 1, name: slug(name), rev: 0, kind, w: Math.round(w), h: Math.round(h), background, finish: {}, brief: {}, layers: [], assets: {}, fonts: {} };
  save(name, d); return d;
}
export function fork(from, to) {
  load(from); if (exists(to)) fail(`"${slug(to)}" already exists`);
  fs.cpSync(dir(from), dir(to), { recursive: true, filter: f => !/[/](history|\.lock|renders)$/.test(f) });
  const d = load(to); d.name = slug(to); save(to, d); return d;
}
export async function undo(name, steps = 1) {
  return locked(name, () => {
    const hist = path.join(dir(name), 'history'), now = load(name), seen = fs.readdirSync(hist).sort();
    // An undo is itself a saved step. "from" remembers where it landed so repeated undos keep going back.
    let at = now.undoneTo ?? now.rev;
    at -= steps;
    const f = `${String(at).padStart(6, '0')}.json`;
    if (at < 1 || !seen.includes(f)) fail('Nothing further back to undo');
    const old = JSON.parse(fs.readFileSync(path.join(hist, f), 'utf8'));
    old.rev = now.rev; old.undoneTo = at; old.assets = now.assets; old.fonts = { ...now.fonts, ...old.fonts };
    save(name, old); return old;
  });
}

// Fonts: fetched once from Google Fonts, kept in a shared cache and copied into the design.
async function fetchFont(family, weight, italic) {
  fs.mkdirSync(FONTS, { recursive: true });
  const tries = [...new Set([weight, 400, 500, 300, 600, 700, 800, 900, 200, 100])].sort((a, b) => Math.abs(a - weight) - Math.abs(b - weight));
  for (const it of italic ? [true, false] : [false]) for (const w of tries) {
    const f = path.join(FONTS, `${slug(family)}-${w}${it ? 'i' : ''}.ttf`);
    if (!fs.existsSync(f)) {
      const r = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:ital,wght@${it ? 1 : 0},${w}`, { headers: { 'User-Agent': 'Mozilla/4.0' } }).catch(() => fail('Cannot reach Google Fonts. Use a font already in the design, or add_font with a file'));
      let css = r.ok ? await r.text() : '';
      if (!css && !it) { const p = await fetch(`https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replace(/%20/g, '+')}:wght@${w}`, { headers: { 'User-Agent': 'Mozilla/4.0' } }); css = p.ok ? await p.text() : ''; }
      const url = css.match(/url\((https:\/\/fonts\.gstatic\.com\/[^)]+)\)/)?.[1];
      if (!url) continue;
      const got = await fetch(url); if (!got.ok) continue;
      writeAtomic(f, Buffer.from(await got.arrayBuffer()));
    }
    return { file: f, weight: w, italic: it };
  }
  fail(`Google Fonts has no family "${family}". Check the spelling, or use add_font with a file`);
}
// The Mac's own fonts, for designing Mac and iPhone apps. Each file holds every weight.
const SYSTEM = { 'SF Pro': 'SFNS.ttf', 'SF Pro Rounded': 'SFNSRounded.ttf', 'SF Mono': 'SFNSMono.ttf', 'New York': 'NewYork.ttf' };
function ensureSymbols(name, d) {
  const tool = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'native', 'symbol');
  for (const l of d.layers) if (l.type === 'icon' && (!l.asset || l.asset !== `sf-${l.symbol}-${l.weight}`)) {
    const key = `sf-${l.symbol}-${l.weight}`;
    if (!/^[\w.]+$/.test(l.symbol)) fail(`"${l.symbol}" is not a symbol name`);
    if (!d.assets[key]) {
      const rel = `assets/${key}.png`, f = path.join(dir(name), rel); fs.mkdirSync(path.dirname(f), { recursive: true });
      try { execFileSync(tool, [l.symbol, String(l.weight), f], { stdio: 'pipe' }); } catch (e) { fail(e.code === 'ENOENT' ? 'The symbol helper is missing. Build it with: swiftc -O native/symbol.swift -o native/symbol' : `Apple has no symbol called "${l.symbol}"`); }
      const b = fs.readFileSync(f); d.assets[key] = { file: rel, w: b.readUInt32BE(16), h: b.readUInt32BE(20), symbol: true };
    }
    l.asset = key;
  }
  for (const l of d.layers) if (l.type === 'icon') { const a = d.assets[l.asset]; if (l.autoW) l.w = a.w / 200 * l.size; if (l.autoH) l.h = a.h / 200 * l.size; }
}
async function ensureFonts(name, d) {
  const notes = [];
  for (const l of d.layers) if (l.type === 'text') {
    if (SYSTEM[l.font]) {
      const key = fontKey(l.font, 400, false), src = path.join('/System/Library/Fonts', SYSTEM[l.font]);
      if (!d.fonts[key]) { if (!fs.existsSync(src)) fail(`${l.font} only exists on a Mac`); const rel = `fonts/${SYSTEM[l.font]}`; fs.mkdirSync(path.join(dir(name), 'fonts'), { recursive: true }); fs.copyFileSync(src, path.join(dir(name), rel)); d.fonts[key] = { file: rel, variable: true }; }
      continue;
    }
    if (d.fonts[fontKey(l.font, l.weight, l.italic)]) continue;
    const own = Object.entries(d.fonts).find(([k, v]) => v.custom && k.startsWith(l.font + '|'));
    if (own) { const [, w, i] = own[0].split('|'); l.weight = +w; l.italic = i === '1'; notes.push(`${l.font} only has weight ${w}`); continue; }
    const g = await fetchFont(l.font, l.weight, l.italic);
    if (g.weight !== l.weight || g.italic !== !!l.italic) notes.push(`${l.font} has no ${l.weight}${l.italic ? ' italic' : ''}, used ${g.weight}${g.italic ? ' italic' : ''}`);
    l.weight = g.weight; l.italic = g.italic || undefined;
    const rel = `fonts/${path.basename(g.file)}`;
    fs.mkdirSync(path.join(dir(name), 'fonts'), { recursive: true });
    fs.copyFileSync(g.file, path.join(dir(name), rel));
    d.fonts[fontKey(l.font, l.weight, l.italic)] = { file: rel };
  }
  return notes;
}
export async function addFontFile(name, family, src) {
  if (!fs.existsSync(src)) fail(`No file at ${src}`);
  const ext = path.extname(src).toLowerCase(); if (!['.ttf', '.otf'].includes(ext)) fail('Use a .ttf or .otf file');
  return locked(name, () => {
    const d = load(name), rel = `fonts/own-${slug(family)}${ext}`;
    fs.mkdirSync(path.join(dir(name), 'fonts'), { recursive: true }); fs.copyFileSync(src, path.join(dir(name), rel));
    d.fonts[fontKey(family, 400, false)] = { file: rel, custom: true }; save(name, d); return d;
  });
}

export async function addPicture(name, id, bytes, about = {}) {
  const CK = await skia(), img = CK.MakeImageFromEncoded(bytes); if (!img) fail('That file is not a picture Maulstick can read. Use PNG, JPG or WebP');
  const w = img.width(), h = img.height(); img.delete();
  return locked(name, () => {
    const d = load(name); let key = slug(id || 'picture'), n = 1;
    while (d.assets[key]) key = `${slug(id || 'picture')}-${++n}`;
    const kind = bytes[0] === 0xff ? 'jpg' : bytes[0] === 0x52 ? 'webp' : 'png';
    fs.mkdirSync(path.join(dir(name), 'assets'), { recursive: true });
    fs.writeFileSync(path.join(dir(name), 'assets', `${key}.${kind}`), bytes);
    d.assets[key] = { file: `assets/${key}.${kind}`, w, h, ...about }; save(name, d);
    return { id: key, w, h, path: path.join(dir(name), d.assets[key].file) };
  });
}

export async function resources(name, d) {
  const CK = await skia(), res = makeResources(CK), root = dir(name);
  for (const [k, f] of Object.entries(d.fonts)) addFont(res, k, fs.readFileSync(path.join(root, f.file)), f.variable);
  const used = new Set(d.layers.map(l => l.asset).filter(Boolean));
  for (const id of used) addImage(CK, res, id, fs.readFileSync(path.join(root, d.assets[id].file)));
  return { CK, res };
}
const textOnly = d => ({ ...d, layers: d.layers.filter(l => l.type === 'text') });

export async function act(name, op, args) {
  if (!exists(name)) load(name);
  return locked(name, async () => {
    const d = load(name), out = applyOp(d, op, args);
    const notes = await ensureFonts(name, d);
    ensureSymbols(name, d);
    const { CK, res } = await resources(name, textOnly(d));
    settle(CK, res, d); out.after?.(); settle(CK, res, d);
    res.provider.delete();
    delete d.undoneTo;
    const l = out.id && d.layers.find(x => x.id === out.id);
    save(name, d);
    return { say: out.say, layer: l, notes, rev: d.rev };
  });
}

export async function render(name, { scale = 1, region, design, opt } = {}) {
  const d = design || load(name), { CK, res } = await resources(name, d);
  const [rx, ry, rw, rh] = region || [0, 0, d.w, d.h], W = Math.max(1, Math.round(rw * scale)), H = Math.max(1, Math.round(rh * scale));
  if (W > 12000 || H > 12000) fail('That export is too large. Use a smaller scale');
  const s = CK.MakeSurface(W, H); if (!s) fail('Not enough memory for an export this large');
  const c = s.getCanvas(); c.clear(CK.TRANSPARENT); c.scale(W / rw, H / rh); c.translate(-rx, -ry);
  drawDesign(CK, c, d, res, { zoom: scale, ...opt }); s.flush();
  const img = s.makeImageSnapshot();
  return {
    W, H,
    encode: (kind = 'png', q = 92) => Buffer.from(img.encodeToBytes({ png: CK.ImageFormat.PNG, jpg: CK.ImageFormat.JPEG, webp: CK.ImageFormat.WEBP }[kind], q)),
    pixels: () => img.readPixels(0, 0, { width: W, height: H, colorType: CK.ColorType.RGBA_8888, alphaType: CK.AlphaType.Unpremul, colorSpace: CK.ColorSpace.SRGB }),
    free: () => { img.delete(); s.delete(); for (const i of res.images.values()) i.delete(); res.provider.delete(); },
  };
}
