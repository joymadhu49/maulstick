// Measures the finished picture for faults an eye can miss. It cannot judge taste.
import { load, render, resources } from './store.mjs';
import { settleText } from './render.mjs';
import { settle } from './layout.mjs';

const lin = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; };
const lum = (r, g, b) => .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
const ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);

export async function check(name) {
  const d = load(name), out = [], say = (level, layer, text) => out.push({ level, layer, text });
  const up = l => { for (let q = l; q; q = d.layers.find(x => x.id === q.parent)) if (q.hidden) return false; return true; };
  const screen = d.kind === 'screen', texts = d.layers.filter(l => l.type === 'text' && up(l));
  const { CK, res } = await resources(name, { ...d, layers: texts });
  const scale = Math.min(1, 900 / Math.max(d.w, d.h)), short = Math.min(d.w, d.h);
  if (screen) for (const c of settle(CK, res, structuredClone(d))) if (c.by >= 2) say('fix', c.id, `what it holds is ${Math.round(c.by)} px too ${c.side} for it`);
  for (const l of texts) {
    const m = settleText(CK, res, { ...l });
    if (m.word > l.w + 1 && !l.lines) say('fix', l.id, `a word is wider than its ${Math.round(l.w)} px box and will break`);
    if (screen ? l.size < 10 : l.size < short * .016) say('fix', l.id, `letters are ${Math.round(l.size)} px on a ${d.w} x ${d.h} board, too small to read at normal viewing size`);
    const lastEdge = l.align === 'right' ? l.x + l.w - m.longest : l.align === 'center' ? l.x + (l.w - m.longest) / 2 : l.x;
    if (!l.rotate && (lastEdge < -1 || lastEdge + m.longest > d.w + 1 || l.y < -l.size * .3 || l.y + l.h > d.h + l.size * .3)) say('look', l.id, 'runs off the board. Keep it only if the crop is the idea');
    if ((l.blend && l.blend !== 'normal') || l.inside || l.rotate) continue;
    const hex = l.color, rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)), own = lum(...rgb);
    const r = await render(name, { scale, design: d, opt: { below: l.id, plain: true } }), px = r.pixels();
    const x0 = Math.max(0, Math.floor(lastEdge * scale)), x1 = Math.min(r.W, Math.ceil((lastEdge + m.longest) * scale)), y0 = Math.max(0, Math.floor(l.y * scale)), y1 = Math.min(r.H, Math.ceil((l.y + l.h) * scale));
    const rs = [];
    for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = (y * r.W + x) * 4; rs.push(ratio(own, lum(px[i], px[i + 1], px[i + 2]))); }
    r.free();
    if (!rs.length) continue;
    rs.sort((a, b) => a - b);
    const low = rs[Math.floor(rs.length * .1)], need = (screen ? l.size >= 18 : l.size > short * .04) ? 3 : 4.5;
    if (low < need) say(low < need * .6 ? 'fix' : 'look', l.id, `contrast drops to ${low.toFixed(1)} against what is behind it, aim for ${need}`);
  }
  // Compare the board with and without each text layer to see where its letters really show.
  const shot = async (design, opt) => { const r = await render(name, { scale, design, opt: { plain: true, ...opt } }), p = r.pixels(); r.free(); return p; };
  if (screen) { res.provider.delete(); return out; }
  const full = texts.length ? await shot(d) : null, ink = new Map();
  for (const l of texts) {
    const i = d.layers.indexOf(l), own = await shot({ ...d, background: '#ffffff', layers: [{ ...l, color: '#000000', inside: undefined, blend: undefined, opacity: 1, shadow: undefined }] });
    const m = new Uint8Array(own.length / 4); let all = 0, seen = 0; for (let k = 0; k < m.length; k++) if (own[k * 4] < 100) { m[k] = 1; all++; }
    ink.set(l.id, m);
    if (!all || i === d.layers.length - 1) continue;
    const gone = await shot(d, { without: l.id }); for (let k = 0; k < m.length; k++) if (m[k] && Math.abs(full[k * 4] - gone[k * 4]) + Math.abs(full[k * 4 + 1] - gone[k * 4 + 1]) + Math.abs(full[k * 4 + 2] - gone[k * 4 + 2]) > 24) seen++;
    const hid = 1 - seen / all; if (hid > .12 && !d.layers.some(o => o.inside === l.id)) say(hid > .4 ? 'fix' : 'look', l.id, `${Math.round(hid * 100)}% of its letters are covered or invisible. Make sure it still reads`);
  }
  res.provider.delete();
  for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
    const a = texts[i], b = texts[j];
    const p = ink.get(a.id), q = ink.get(b.id); let hit = 0; for (let k = 0; k < p.length; k++) hit += p[k] & q[k];
    if (hit > 3) say('look', a.id, `its letters touch "${b.id}"`);
  }
  for (const l of d.layers) if (l.type === 'image' && !l.hidden) {
    const a = d.assets[l.asset], s = (l.fit === 'contain' ? Math.min(l.w / a.w, l.h / a.h) : Math.max(l.w / a.w, l.h / a.h)) * (l.zoom || 1);
    if (s > 1.6) say('look', l.id, `picture is enlarged ${s.toFixed(1)} times and may look soft`);
  }
  const fams = new Set(texts.map(l => l.font)); if (fams.size > 3) say('look', null, `${fams.size} typefaces. Two usually say more`);
  // Large letters are often nudged on purpose so their stems line up by eye, so only small text counts here.
  const lefts = [...new Set(texts.filter(l => (l.align || 'left') === 'left' && !l.rotate && l.size < short * .07).map(l => Math.round(l.x)))].sort((a, b) => a - b);
  for (let i = 1; i < lefts.length; i++) if (lefts[i] - lefts[i - 1] < short * .025) say('look', null, `left edges at ${lefts[i - 1]} and ${lefts[i]} px nearly line up. Match them, or separate them clearly`);
  // Equal sizes are a deliberate pair, such as a title set as two layers. Nearly equal ones are the fault.
  const sizes = texts.map(l => l.size).sort((a, b) => b - a).filter((s, i, all) => !i || all[i - 1] / s > 1.03);
  if (sizes.length > 1 && sizes[0] / sizes[1] < 1.35) say('look', null, 'the two largest text sizes are close, so nothing leads');
  return out;
}
