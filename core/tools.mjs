// One description of every tool. The command line and the agent server are both generated from it.
import fs from 'node:fs';
import path from 'node:path';
import { OPS, DesignError } from './ops.mjs';
import * as store from './store.mjs';
import { check } from './check.mjs';
import { art, cutout } from './art.mjs';

const S = help => ({ type: 'string', help }), N = help => ({ type: 'number', help }), B = help => ({ type: 'boolean', help });
const fail = m => { throw new DesignError(m); };
const r = n => Math.round(n * 10) / 10;
const DESIGN = S('Design name');
export const SIZES = { post: [1080, 1350], square: [1080, 1080], story: [1080, 1920], poster: [1600, 2400], wide: [1920, 1080], banner: [1500, 500], thumbnail: [1280, 720], icon: [1024, 1024], a4: [1654, 2339], 'mac-app': [1320, 860], 'iphone-app': [402, 874], 'ipad-app': [1032, 1376], 'web-page': [1440, 900] };
const isScreen = d => d.kind === 'screen';

const describe = l => {
  const base = `${l.id}  ${l.type}  x ${r(l.x)} y ${r(l.y)} w ${r(l.w)} h ${r(l.h)}`;
  const more = { image: () => `  picture ${l.asset}`, text: () => `  "${l.text.replace(/\n/g, ' / ').slice(0, 60)}"  ${l.font} ${l.weight}${l.italic ? ' italic' : ''}, ${r(l.size)} px, ${l.color}`, shape: () => `  ${l.shape}`, icon: () => `  ${l.symbol} ${r(l.size)}`, frame: () => `  ${l.layout}, gap ${l.gap || 0}` }[l.type]();
  const extra = ['rotate', 'opacity', 'blend', 'blur', 'inside', 'hidden', 'locked'].filter(k => l[k] !== undefined && l[k] !== false && l[k] !== 0).map(k => `${k} ${l[k]}`);
  return base + more + (extra.length ? `  (${extra.join(', ')})` : '');
};
const tree = (d, parent, depth = 1) => d.layers.filter(l => l.parent === parent).flatMap(l => ['  '.repeat(depth) + describe(l), ...tree(d, l.id, depth + 1)]);
const summary = (d, full = true) => [`${d.name}  ${d.w} x ${d.h}  background ${typeof d.background === 'string' ? d.background : d.background.kind}`,
  ...(full ? Object.entries(d.brief).map(([k, v]) => `${k}: ${v}`) : []),
  ...(isScreen(d) ? (full ? ['Layers, in reading order:', ...tree(d)] : [`${d.layers.length} layers. Run state to list them`]) : [`Layers, front to back:`, ...(d.layers.length ? [...d.layers].reverse().map(l => '  ' + describe(l)) : ['  none yet'])]),
  `Pictures: ${Object.entries(d.assets).filter(([, a]) => !a.symbol).map(([k, a]) => `${k} (${a.w} x ${a.h})`).join(', ') || 'none yet'}`].join('\n');
const shot = (name, label, buf) => { const f = path.join(store.dir(name), 'renders', label); fs.mkdirSync(path.dirname(f), { recursive: true }); store.writeAtomic(f, buf); return f; };

export const TOOLS = {
  new: {
    help: 'Start a design', need: ['design'],
    args: { design: DESIGN, size: S(`${Object.entries(SIZES).map(([k, v]) => `${k} ${v.join('x')}`).join(', ')}, or any WIDTHxHEIGHT`), background: S('Hex colour or gradient') },
    async run(a) {
      const z = a.size || 'post', [w, h] = SIZES[z] || (/^\d+x\d+$/.test(z) ? z.split('x').map(Number) : fail(`size: ${Object.keys(SIZES).join(', ')} or WIDTHxHEIGHT`));
      const d = store.create(a.design, { w, h, kind: /-(app|page)$/.test(z) ? 'screen' : undefined }); if (a.background) await store.act(a.design, 'board', { background: a.background });
      return { text: `Started ${d.name}, ${w} x ${h}` };
    },
  },
  list: { help: 'Show every design', args: {}, async run() { return { text: store.all().map(d => `${d.name}  ${d.w} x ${d.h}  ${d.layers} layers`).join('\n') || 'No designs yet' }; } },
  state: { help: 'Read a design: direction, layers, positions and pictures', need: ['design'], args: { design: DESIGN }, async run(a) { return { text: summary(store.load(a.design)) }; } },
  art: {
    help: 'Make a picture from a description: photo, painting, texture, object, scene. Takes about a minute. Pass earlier pictures in "from" to keep a character or style, or to change a picture',
    need: ['design', 'prompt'],
    args: { design: DESIGN, prompt: S('What is in it, the viewpoint, the crop, and where to leave empty room for type'), id: S('Name for the picture'), shape: S('Such as "portrait 2:3", "landscape 3:2", "square"'), from: S('Picture ids or file paths with commas, used as references'), cutout: B('Also lift the subject off its background') },
    async run(a) {
      const p = await art(a.design, { ...a, from: a.from ? a.from.split(',').map(s => s.trim()) : [] });
      return { text: `Picture "${p.id}" ${p.w} x ${p.h}\n${p.path}${p.cut ? `\nCutout "${p.cut.id}"\n${p.cut.path}` : ''}\nLook at it before you place it`, image: p.path };
    },
  },
  import: { help: 'Bring in a picture file: PNG, JPG or WebP', need: ['design', 'file'], args: { design: DESIGN, file: S('Path to the file'), id: S('Name for the picture') }, async run(a) { if (!fs.existsSync(a.file)) fail(`No file at ${a.file}`); const p = await store.addPicture(a.design, a.id || path.parse(a.file).name, fs.readFileSync(a.file)); return { text: `Picture "${p.id}" ${p.w} x ${p.h}` }; } },
  cutout: { help: 'Lift the subject of a picture off its background', need: ['design', 'asset'], args: { design: DESIGN, asset: S('Picture id'), tighten: N('Pixels to pull the edge in, so no old background shows. Default 2, use 0 for hair') }, async run(a) { const p = await cutout(a.design, a.asset, Math.min(20, Math.max(0, a.tighten ?? 2))); return { text: `Cutout "${p.id}" ${p.w} x ${p.h}\n${p.path}`, image: p.path }; } },
  colours: {
    help: 'Read the real colours in a picture, or at one spot on the board, so type and fields match it', need: ['design'],
    args: { design: DESIGN, asset: S('Picture id. Leave out to read the whole board'), at: S('One spot on the board: "x y"') },
    async run(a) {
      const d = store.load(a.design), hex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
      if (a.at) {
        const [x, y] = a.at.split(/[\s,]+/).map(Number); if (!(x >= 0 && y >= 0 && x < d.w && y < d.h)) fail('at needs "x y" inside the board');
        const p = await store.render(a.design, { region: [Math.max(0, x - 4), Math.max(0, y - 4), 8, 8] }), px = p.pixels(), s = [0, 0, 0], n = px.length / 4; p.free();
        for (let i = 0; i < px.length; i += 4) for (let k = 0; k < 3; k++) s[k] += px[i + k] / n; return { text: hex(s) };
      }
      let design; if (a.asset) { const t = d.assets[a.asset] || fail(`No picture "${a.asset}"`); design = { ...d, w: t.w, h: t.h, background: 'none', finish: {}, layers: [{ id: 'p', type: 'image', asset: a.asset, x: 0, y: 0, w: t.w, h: t.h }] }; }
      const z = design || d, p = await store.render(a.design, { design, scale: 160 / Math.max(z.w, z.h) }), px = p.pixels(), bins = new Map(); p.free(); let total = 0;
      for (let i = 0; i < px.length; i += 4) { if (px[i + 3] < 200) continue; total++; const k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4, b = bins.get(k) || [0, 0, 0, 0]; b[0] += px[i]; b[1] += px[i + 1]; b[2] += px[i + 2]; b[3]++; bins.set(k, b); }
      const groups = []; for (const b of [...bins.values()].sort((m, n) => n[3] - m[3])) { const c = b.slice(0, 3).map(v => v / b[3]), g = groups.find(g => Math.hypot(...g.c.map((v, i) => v - c[i])) < 48); if (g) g.n += b[3]; else groups.push({ c, n: b[3] }); }
      return { text: groups.sort((m, n) => n.n - m.n).slice(0, 7).filter(g => g.n / total > .004).map(g => `${hex(g.c)}  ${(g.n / total * 100).toFixed(g.n / total < .1 ? 1 : 0)}%`).join('\n') || 'Nothing to read' };
    },
  },
  add_font: { help: 'Use a font file you own', need: ['design', 'family', 'file'], args: { design: DESIGN, family: S('Name to call it by'), file: S('Path to a .ttf or .otf') }, async run(a) { await store.addFontFile(a.design, a.family, a.file); return { text: `Added ${a.family}` }; } },
  look: {
    help: 'See the design as it stands, with anything measurable that is wrong. Do this after every few changes',
    need: ['design'], args: { design: DESIGN, region: S('Zoom into part of the board: "x y w h" in board pixels') },
    async run(a) {
      const d = store.load(a.design), region = a.region ? a.region.split(/[\s,]+/).map(Number) : undefined;
      if (region && (region.length !== 4 || region.some(n => !Number.isFinite(n)) || region[2] <= 0 || region[3] <= 0)) fail('region needs "x y w h"');
      const long = region ? Math.max(region[2], region[3]) : Math.max(d.w, d.h), p = await store.render(a.design, { scale: Math.min(region ? 3 : isScreen(d) ? 2 : 1, (isScreen(d) ? 2000 : 1400) / long), region });
      const f = shot(a.design, region ? 'detail.png' : 'look.png', p.encode()); p.free();
      const faults = region ? [] : await check(a.design);
      return { text: `${f}\n${region ? '' : summary(d, false) + '\n' + (faults.length ? 'Measured:\n' + faults.map(x => `  ${x.level === 'fix' ? 'Fix' : 'Look at'} ${x.layer ? x.layer + ': ' : ''}${x.text}`).join('\n') : 'Measured: nothing wrong. Taste is still yours to judge')}`, image: f };
    },
  },
  sheet: {
    help: 'See several designs side by side, to choose a direction', need: ['designs'], args: { designs: S('Design names with commas') },
    async run(a) {
      const names = a.designs.split(',').map(s => store.slug(s)), CK = await store.skia(), H = 900, gap = 40, pics = [];
      for (const n of names) { const d = store.load(n), p = await store.render(n, { scale: H / d.h }); pics.push({ W: p.W, img: CK.MakeImageFromEncoded(p.encode()) }); p.free(); }
      const W = pics.reduce((s, p) => s + p.W + gap, gap), s = CK.MakeSurface(W, H + gap * 2), c = s.getCanvas(); c.clear(CK.Color(120, 120, 120));
      let x = gap; for (const p of pics) { c.drawImage(p.img, x, gap); x += p.W + gap; p.img.delete(); }
      const i = s.makeImageSnapshot(), f = shot(names[0], 'sheet.png', Buffer.from(i.encodeToBytes())); i.delete(); s.delete();
      return { text: `${f}\nLeft to right: ${names.join(', ')}`, image: f };
    },
  },
  fork: { help: 'Copy a design to try another direction', need: ['design', 'to'], args: { design: DESIGN, to: S('Name for the copy') }, async run(a) { return { text: `Copied to ${store.fork(a.design, a.to).name}` }; } },
  undo: { help: 'Step back', need: ['design'], args: { design: DESIGN, steps: N('How many steps, default 1') }, async run(a) { await store.undo(a.design, a.steps || 1); return { text: 'Stepped back' }; } },
  export: {
    help: 'Save the finished picture', need: ['design'], args: { design: DESIGN, file: S('Where to save: .png, .jpg or .webp'), scale: N('2 doubles the pixels. Default 1, or 2 for app screens') },
    async run(a) {
      const f = path.resolve(a.file || path.join(store.dir(a.design), 'renders', `${store.slug(a.design)}.png`)), kind = { '.png': 'png', '.jpg': 'jpg', '.jpeg': 'jpg', '.webp': 'webp' }[path.extname(f).toLowerCase()] || fail('Save as .png, .jpg or .webp');
      const p = await store.render(a.design, { scale: a.scale || (isScreen(store.load(a.design)) ? 2 : 1) }); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, p.encode(kind)); p.free();
      return { text: `${f}\n${p.W} x ${p.H}` };
    },
  },
};
for (const [k, op] of Object.entries(OPS)) TOOLS[k] = {
  help: op.help, need: ['design', ...(op.need || [])], args: { design: DESIGN, ...op.args },
  async run({ design, ...a }) { if (k === 'build' && !a.outline.trim().startsWith('{')) { if (!fs.existsSync(a.outline)) fail(`No file at ${a.outline}`); a.outline = fs.readFileSync(a.outline, 'utf8'); } const o = await store.act(design, k, a); return { text: [o.say, o.layer && describe(o.layer), ...o.notes].filter(Boolean).join('\n') }; },
};

export async function call(name, args) {
  const t = TOOLS[name] || fail(`No tool "${name}". Tools: ${Object.keys(TOOLS).join(', ')}`);
  for (const k of Object.keys(args)) if (!t.args[k]) fail(`${name} does not know "${k}". It takes: ${Object.keys(t.args).join(', ') || 'nothing'}`);
  for (const k of t.need || []) if (args[k] === undefined || args[k] === '') fail(`${name} needs ${k}`);
  for (const [k, v] of Object.entries(args)) {
    if (t.args[k].type === 'number' && typeof v === 'string') { args[k] = Number(v); if (!Number.isFinite(args[k])) fail(`${k} needs a number`); }
    if (t.args[k].type === 'string' && typeof v === 'number') args[k] = String(v);
    if (t.args[k].type === 'boolean') args[k] = v === true || v === 'true';
  }
  return t.run(args);
}
