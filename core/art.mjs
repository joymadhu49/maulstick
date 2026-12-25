// Makes pictures from words. Runs on the Codex login that is already on this computer, with no API key.
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, addPicture, dir } from './store.mjs';
import { DesignError } from './ops.mjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = m => { throw new DesignError(m); };

function directed(prompt, d, shape) {
  const b = d.brief || {}, lines = [['Medium', b.medium], ['Mood', b.mood], ['Light', b.light], ['Palette', b.palette], ['Stay away from', b.avoid]].filter(([, v]) => v);
  return [
    'Make exactly one image with your built-in image generation tool, then stop. Do not draw it with code, SVG, HTML or scripts. Do not run shell commands. Do not save, copy or inspect files afterwards.',
    `Image: ${prompt}`, `Shape: ${shape}`,
    lines.length && `Art direction shared by the whole set:\n${lines.map(([k, v]) => `${k}: ${v}`).join('\n')}`,
    'No words, letters, logos, borders or mockup frames in the image unless the description asks for them.',
    'Reply with the single word done.',
  ].filter(Boolean).join('\n\n');
}

function findSession(id) {
  const base = path.join(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'), 'sessions');
  const days = [0, 1].map(n => { const t = new Date(Date.now() - n * 864e5); return path.join(base, String(t.getFullYear()), String(t.getMonth() + 1).padStart(2, '0'), String(t.getDate()).padStart(2, '0')); });
  for (const day of days) if (fs.existsSync(day)) { const f = fs.readdirSync(day).find(n => n.includes(id)); if (f) return path.join(day, f); }
}
function pullImage(file) {
  let found = null, why = null;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (line.length > 50000 && line.includes('"result"')) {
      try { const it = JSON.parse(line).payload?.item; if (typeof it?.result === 'string' && /^(iVBOR|\/9j\/|UklGR)/.test(it.result)) found = Buffer.from(it.result, 'base64'); } catch {}
    } else if (/moderation_blocked|content_policy/.test(line)) why = 'The image service refused this description. Real public figures and some brands are blocked. Describe it another way';
  }
  return { found, why };
}

export async function art(name, { prompt, id, shape = 'portrait 2:3', from = [], cutout: lift = false, timeout = 300 }) {
  if (!prompt) fail('art needs a prompt');
  const d = load(name), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maulstick-'));
  try {
    const refs = from.map(r => d.assets[r] ? path.join(dir(name), d.assets[r].file) : fs.existsSync(r) ? path.resolve(r) : fail(`No picture "${r}" to work from`));
    const args = ['exec', '--json', '--skip-git-repo-check', '--ignore-user-config', '--sandbox', 'read-only', '-C', tmp, '-c', 'model_reasoning_effort="low"', ...refs.flatMap(r => ['-i', r]), '-'];
    const got = await new Promise((ok, no) => {
      const p = spawn('codex', args, { stdio: ['pipe', 'pipe', 'pipe'] }); let out = '', err = '';
      const t = setTimeout(() => { p.kill('SIGTERM'); no(new DesignError(`No picture after ${timeout} seconds. Try again or simplify the description`)); }, timeout * 1000);
      p.stdout.on('data', c => { out += c; }); p.stderr.on('data', c => { err += c; });
      p.on('error', e => { clearTimeout(t); no(new DesignError(e.code === 'ENOENT' ? 'Codex is not installed here. Make the picture another way and bring it in with import' : e.message)); });
      p.on('close', code => { clearTimeout(t); ok({ code, out, err }); });
      p.stdin.end(directed(prompt, d, shape) + (refs.length ? '\n\nThe attached pictures are references. Keep what they establish and change only what the description asks for.' : ''));
    });
    const session = got.out.match(/"thread_id":"([0-9a-f-]+)"/)?.[1], log = session && findSession(session);
    const { found, why } = log ? pullImage(log) : {};
    if (!found) fail(why || `Codex made no picture. ${(got.err || got.out).trim().split('\n').slice(-2).join(' ').slice(0, 400)}`);
    const pic = await addPicture(name, id || prompt.split(/\s+/).slice(0, 3).join('-'), found, { prompt });
    return lift ? { ...pic, cut: await cutout(name, pic.id) } : pic;
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

export async function cutout(name, id, tighten = 2) {
  const d = load(name), a = d.assets[id] || fail(`No picture "${id}"`), tool = path.join(root, 'native', 'cutout');
  if (!fs.existsSync(tool)) fail('The cutout helper is missing. Build it with: swiftc -O native/cutout.swift -o native/cutout');
  const tmp = path.join(os.tmpdir(), `maulstick-cut-${process.pid}-${Date.now()}.png`);
  await new Promise((ok, no) => execFile(tool, [path.join(dir(name), a.file), tmp, String(tighten)], (e, _o, err) => e ? no(new DesignError(`Cutout failed: ${err.trim() || e.message}`)) : ok()));
  try { return await addPicture(name, `${id}-cut`, fs.readFileSync(tmp), { cutFrom: id }); } finally { fs.rmSync(tmp, { force: true }); }
}
