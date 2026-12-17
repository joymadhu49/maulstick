// Every design action, in one list. The command line, the agent server and the editor all read it.
import { BLENDS } from './render.mjs';

export class DesignError extends Error {}
const fail = m => { throw new DesignError(m); };
const num = (v, n) => { const x = Number(v); if (!Number.isFinite(x)) fail(`${n} needs a number, got "${v}"`); return x; };
const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
export const hex = (v, n = 'color') => {
  if (!HEX.test(v)) fail(`${n} needs a hex colour such as #1d3b2a, got "${v}"`);
  return v.length === 4 ? '#' + [...v.slice(1)].map(c => c + c).join('') : v;
};
// "#112233" or "linear 180 #112233 #445566@0.4 #000000" or "radial #fff #000"
export function fill(v, n = 'fill') {
  if (typeof v !== 'string') return v;
  if (v.startsWith('#')) return hex(v, n);
  const [kind, ...rest] = v.trim().split(/[\s,]+/);
  if (!['linear', 'radial'].includes(kind)) fail(`${n}: start with a hex colour, "linear" or "radial"`);
  const angle = kind === 'linear' && rest[0] && !rest[0].startsWith('#') ? num(rest.shift(), 'angle') : 180;
  if (rest.length < 2) fail(`${n}: a gradient needs at least two colours`);
  const stops = rest.map((s, i) => { const [c, at] = s.split('@'); return [hex(c, n), at === undefined ? i / (rest.length - 1) : num(at, 'stop')]; });
  return { kind, angle, stops };
}
const pairs = v => typeof v !== 'string' ? v : Object.fromEntries(v.split(/[\s,]+/).filter(Boolean).map(s => s.split('=')));
const list = (v, n, count) => { const a = (Array.isArray(v) ? v : String(v).split(/[\s,]+/)).map(x => num(x, n)); if (a.length !== count) fail(`${n} needs ${count} numbers`); return a; };
const off = v => v === null || v === 'none' || v === 'off';

const S = (help, extra) => ({ type: 'string', help, ...extra }), N = (help, extra) => ({ type: 'number', help, ...extra }), B = (help, extra) => ({ type: 'boolean', help, ...extra });
const PLACE = {
  x: S('Left edge: pixels, a percent such as 12%, or left, center, right (uses margin)'),
  y: S('Top edge: pixels, a percent, or top, middle, bottom (uses margin)'),
  w: S('Width: pixels, a percent, or full'),
  h: S('Height: pixels, a percent, or full. Text works out its own height'),
  margin: N('Distance from the board edge for named positions. Default is 6% of the short side'),
};
const LOOK = {
  rotate: N('Degrees'), opacity: N('0 to 1'), blend: S(Object.keys(BLENDS).join(', ')), blur: N('Softness in pixels'),
  shadow: S('"x y blur #rrggbbaa", or none'), feather: S('Fade edges into what is below: "top right bottom left", each 0 to 1, or none'),
  inside: S('Show this layer only inside the shape, letters or picture of another layer id, or none. Its own place in the stack decides what it covers'), hidden: B('Hide the layer'), locked: B('Stop it moving in the editor'),
  flip: B('Mirror left to right'), radius: N('Corner radius in pixels'),
};
const IMAGE = {
  asset: S('Picture id'), fit: S('cover fills the box, contain shows the whole picture'), focus: S('Which part stays in view: "x y", each 0 to 1'), zoom: N('1 or more, crops in closer'),
  grade: S('"exposure=0.2 contrast=0.1 saturation=-0.3 warmth=0.2", or none'), duotone: S('"#dark #light", or none'),
};
const TEXT = {
  text: S('The words. Use \\n for a new line'), font: S('Any Google Fonts family, or one added with add_font'), weight: N('100 to 900'), italic: B('Italic'),
  size: N('Letter size in pixels'), fill_width: B('Size the letters so the longest line fills the width'), leading: N('Line height, for example 0.95'),
  tracking: N('Letter spacing in em, for example -0.03'), align: S('left, center, right, justify'), color: S('Hex colour'), case: S('upper, lower, none'),
};
const SHAPE = { shape: S('rect or ellipse'), fill: S('Hex, or "linear 180 #111111 #33333300", or "radial #fff #000", or none'), stroke: S('"width #color", or none') };

const layerOf = (d, id) => d.layers.find(l => l.id === id) || fail(`No layer "${id}". Layers: ${d.layers.map(l => l.id).join(', ') || 'none yet'}`);
const freeId = (d, want, base) => {
  if (want) { if (!/^[\w.-]+$/.test(want)) fail('Layer ids use letters, numbers, dots, dashes'); if (d.layers.some(l => l.id === want)) fail(`Layer "${want}" already exists. Use edit to change it`); return want; }
  for (let i = 1; ; i++) if (!d.layers.some(l => l.id === `${base}${i}`)) return `${base}${i}`;
};
const span = (v, total, n) => v === 'full' ? total : /%$/.test(v) ? num(String(v).slice(0, -1), n) / 100 * total : num(v, n);

function setProps(d, l, a) {
  const has = k => a[k] !== undefined;
  const margin = has('margin') ? num(a.margin, 'margin') : Math.round(Math.min(d.w, d.h) * .06);
  if (has('w')) l.w = span(a.w, d.w, 'w');
  if (has('h') && l.type !== 'text') l.h = span(a.h, d.h, 'h');
  for (const k of ['rotate', 'opacity', 'blur', 'radius', 'zoom', 'weight', 'size', 'leading', 'tracking']) if (has(k)) l[k] = num(a[k], k);
  for (const k of ['hidden', 'locked', 'flip', 'italic']) if (has(k)) l[k] = a[k] === true || a[k] === 'true';
  if (has('fill_width')) l.fit = a.fill_width === true || a.fill_width === 'true';
  if (has('size') && !has('fill_width') && l.type === 'text') l.fit = false;
  if (has('blend')) { if (!BLENDS[a.blend]) fail(`blend: pick one of ${Object.keys(BLENDS).join(', ')}`); l.blend = a.blend === 'normal' ? undefined : a.blend; }
  if (has('shadow')) {
    if (off(a.shadow)) delete l.shadow;
    else if (typeof a.shadow === 'object') l.shadow = a.shadow;
    else { const p = a.shadow.trim().split(/[\s,]+/); if (p.length !== 4) fail('shadow needs "x y blur #color"'); l.shadow = { x: num(p[0], 'x'), y: num(p[1], 'y'), blur: num(p[2], 'blur'), color: hex(p[3]) }; }
  }
  if (has('feather')) { if (off(a.feather)) delete l.feather; else l.feather = list(a.feather, 'feather', 4); }
  if (has('inside')) {
    if (off(a.inside)) delete l.inside;
    else { const m = layerOf(d, a.inside); if (m.id === l.id) fail('A layer cannot sit inside itself'); l.inside = m.id; }
  }
  if (l.type === 'image') {
    if (has('asset')) { if (!d.assets[a.asset]) fail(`No picture "${a.asset}". Pictures: ${Object.keys(d.assets).join(', ') || 'none yet'}`); l.asset = a.asset; }
    if (has('fit')) { if (!['cover', 'contain'].includes(a.fit)) fail('fit: cover or contain'); l.fit = a.fit; }
    if (has('focus')) l.focus = list(a.focus, 'focus', 2);
    if (has('grade')) {
      const duo = l.grade?.duotone;
      if (off(a.grade)) l.grade = duo ? { duotone: duo } : undefined;
      else { l.grade = { ...l.grade }; for (const [k, v] of Object.entries(pairs(a.grade))) { if (k === 'duotone') continue; if (!['exposure', 'contrast', 'saturation', 'warmth'].includes(k)) fail(`grade does not know "${k}"`); l.grade[k] = num(v, k); } }
    }
    if (has('duotone')) { l.grade = { ...l.grade }; if (off(a.duotone)) delete l.grade.duotone; else { const c = a.duotone.trim().split(/[\s,]+/); if (c.length !== 2) fail('duotone needs two colours'); l.grade.duotone = c.map(x => hex(x)); } }
  }
  if (l.type === 'text') {
    if (has('text')) { l.text = String(a.text).replace(/\\n/g, '\n'); if (!l.text.trim()) fail('text is empty'); }
    if (has('font')) l.font = a.font;
    if (has('color')) l.color = hex(a.color);
    if (has('align')) { if (!['left', 'center', 'right', 'justify'].includes(a.align)) fail('align: left, center, right or justify'); l.align = a.align; }
    if (has('case')) l.case = off(a.case) ? undefined : a.case;
  }
  if (l.type === 'shape') {
    if (has('shape')) { if (!['rect', 'ellipse'].includes(a.shape)) fail('shape: rect or ellipse'); l.shape = a.shape; }
    if (has('fill')) l.fill = off(a.fill) ? undefined : fill(a.fill);
    if (has('stroke')) { if (off(a.stroke)) delete l.stroke; else if (typeof a.stroke === 'object') l.stroke = a.stroke; else { const p = a.stroke.trim().split(/[\s,]+/); l.stroke = { width: num(p[0], 'stroke width'), color: hex(p[1] || '#000000') }; } }
  }
  if (!(l.w > 0)) fail('w must be more than 0');
  // Named positions need the final height, and text only knows that after it is measured.
  return () => {
    const X = { left: margin, center: (d.w - l.w) / 2, right: d.w - l.w - margin }, Y = { top: margin, middle: (d.h - l.h) / 2, bottom: d.h - l.h - margin };
    if (has('x')) l.x = X[a.x] ?? span(a.x, d.w, 'x');
    if (has('y')) l.y = Y[a.y] ?? span(a.y, d.h, 'y');
  };
}

export const OPS = {
  brief: {
    help: 'Write down the art direction. Every generated picture then follows it, so a set of pictures looks like one hand made them',
    args: { idea: S('The one idea, in a sentence'), audience: S('Who it is for'), mood: S('How it should feel'), medium: S('Photo, gouache, linocut, clay, collage...'), light: S('Light and colour of the pictures'), palette: S('Hex colours with a role each'), type_voice: S('Typefaces and why'), avoid: S('Clichés to stay away from') },
    run(d, a) { d.brief = { ...d.brief, ...Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) }; return { say: 'Brief saved' }; },
  },
  board: {
    help: 'Change the board: size, background and the finish over everything',
    args: { w: N('Width in pixels'), h: N('Height in pixels'), background: S('Hex, gradient, or none for transparent'), grain: N('Film grain, 0 to 1. Around 0.25 is gentle'), vignette: N('Darker corners, 0 to 1') },
    run(d, a) {
      for (const k of ['w', 'h']) if (a[k] !== undefined) { const v = num(a[k], k); if (v < 16 || v > 8192) fail(`${k} must be 16 to 8192`); d[k] = Math.round(v); }
      if (a.background !== undefined) d.background = off(a.background) ? 'none' : fill(a.background, 'background');
      d.finish ||= {};
      for (const k of ['grain', 'vignette']) if (a[k] !== undefined) d.finish[k] = Math.min(1, Math.max(0, num(a[k], k)));
      return { say: `Board ${d.w} x ${d.h}` };
    },
  },
  place: {
    help: 'Put a picture on the board',
    args: { id: S('Name for the layer'), ...IMAGE, ...PLACE, ...LOOK }, need: ['asset'],
    run(d, a) {
      const pic = d.assets[a.asset] || fail(`No picture "${a.asset}". Pictures: ${Object.keys(d.assets).join(', ') || 'none yet'}`);
      const l = { id: freeId(d, a.id, 'picture'), type: 'image', asset: a.asset, fit: 'cover', x: 0, y: 0 }, r = pic.w / pic.h;
      // One side given: keep the picture's own shape. None given: cover the board.
      if (a.w === undefined && a.h === undefined) { l.w = d.w; l.h = d.h; }
      else if (a.h === undefined) { l.w = span(a.w, d.w, 'w'); l.h = l.w / r; }
      else if (a.w === undefined) { l.h = span(a.h, d.h, 'h'); l.w = l.h * r; }
      const after = setProps(d, l, a); d.layers.push(l); return { id: l.id, after };
    },
  },
  type: {
    help: 'Set words on the board',
    args: { id: S('Name for the layer'), ...TEXT, ...PLACE, ...LOOK }, need: ['text', 'font'],
    run(d, a) {
      const m = a.margin !== undefined ? num(a.margin, 'margin') : Math.round(Math.min(d.w, d.h) * .06);
      const l = { id: freeId(d, a.id, 'text'), type: 'text', x: m, y: m, w: d.w - m * 2, h: 0, weight: 400, size: Math.round(d.h * .05), leading: 1.15, tracking: 0, align: 'left', color: '#111111' };
      const after = setProps(d, l, a); d.layers.push(l); return { id: l.id, after };
    },
  },
  shape: {
    help: 'Add a plain block, circle or gradient. Use it for fields of colour, rules, frames and shading, never to draw a subject',
    args: { id: S('Name for the layer'), ...SHAPE, ...PLACE, ...LOOK },
    run(d, a) {
      const l = { id: freeId(d, a.id, 'shape'), type: 'shape', shape: 'rect', x: 0, y: 0, w: d.w, h: d.h, fill: '#111111' };
      const after = setProps(d, l, a); d.layers.push(l); return { id: l.id, after };
    },
  },
  edit: {
    help: 'Change anything about a layer. Only what you name changes',
    args: { layer: S('Layer id'), rename: S('New id'), dx: N('Move right by pixels'), dy: N('Move down by pixels'), ...TEXT, ...IMAGE, ...SHAPE, ...PLACE, ...LOOK }, need: ['layer'],
    run(d, a) {
      const l = layerOf(d, a.layer), after = setProps(d, l, a);
      if (a.rename) { const id = freeId(d, a.rename); d.layers.forEach(o => { if (o.inside === l.id) o.inside = id; }); l.id = id; }
      return { id: l.id, after: () => { after(); if (a.dx !== undefined) l.x += num(a.dx, 'dx'); if (a.dy !== undefined) l.y += num(a.dy, 'dy'); } };
    },
  },
  order: {
    help: 'Move a layer in front of or behind others',
    args: { layer: S('Layer id'), to: S('front, back, up, down, or "above ID", "below ID"') }, need: ['layer', 'to'],
    run(d, a) {
      const l = layerOf(d, a.layer), i = d.layers.indexOf(l), [word, ref] = a.to.trim().split(/\s+/);
      const target = ref && layerOf(d, ref);
      if (target === l) fail('Pick a different layer to order against');
      d.layers.splice(i, 1);
      const at = { front: d.layers.length, back: 0, up: Math.min(i + 1, d.layers.length), down: Math.max(i - 1, 0), above: d.layers.indexOf(target) + 1, below: d.layers.indexOf(target) }[word];
      if (at === undefined || (/above|below/.test(word) && !target)) { d.layers.splice(i, 0, l); fail('to: front, back, up, down, "above ID" or "below ID"'); }
      d.layers.splice(at, 0, l); return { id: l.id };
    },
  },
  align: {
    help: 'Line layers up with each other, or space them evenly',
    args: { layers: S('Layer ids with commas. They line up to the first one'), edge: S('left, center, right, top, middle, bottom'), stack: S('down or across: set them one after another'), gap: N('Pixels between stacked layers') }, need: ['layers'],
    run(d, a) {
      const ls = a.layers.split(/[\s,]+/).filter(Boolean).map(i => layerOf(d, i)), f = ls[0];
      if (a.stack) for (let i = 1; i < ls.length; i++) { const p = ls[i - 1]; if (a.stack === 'down') ls[i].y = p.y + p.h + num(a.gap ?? 0, 'gap'); else ls[i].x = p.x + p.w + num(a.gap ?? 0, 'gap'); }
      const go = { left: l => { l.x = f.x; }, center: l => { l.x = f.x + (f.w - l.w) / 2; }, right: l => { l.x = f.x + f.w - l.w; }, top: l => { l.y = f.y; }, middle: l => { l.y = f.y + (f.h - l.h) / 2; }, bottom: l => { l.y = f.y + f.h - l.h; } };
      if (a.edge) { if (!go[a.edge]) fail(`edge: ${Object.keys(go).join(', ')}`); ls.slice(1).forEach(go[a.edge]); }
      return { say: `Lined up ${ls.length} layers` };
    },
  },
  duplicate: {
    help: 'Copy a layer', args: { layer: S('Layer id'), id: S('Name for the copy') }, need: ['layer'],
    run(d, a) { const l = layerOf(d, a.layer), c = structuredClone(l); c.id = freeId(d, a.id, l.id + '.'); d.layers.splice(d.layers.indexOf(l) + 1, 0, c); return { id: c.id }; },
  },
  remove: {
    help: 'Take a layer off the board', args: { layer: S('Layer id') }, need: ['layer'],
    run(d, a) { const l = layerOf(d, a.layer), held = d.layers.filter(o => o.inside === l.id); if (held.length) fail(`${held.map(o => o.id).join(', ')} sits inside "${l.id}". Change that first`); d.layers.splice(d.layers.indexOf(l), 1); return { say: `Removed ${l.id}` }; },
  },
};

export function applyOp(d, name, args) {
  const op = OPS[name] || fail(`No action "${name}"`);
  for (const k of Object.keys(args)) if (!op.args[k]) fail(`${name} does not know "${k}". It takes: ${Object.keys(op.args).join(', ')}`);
  for (const k of op.need || []) if (args[k] === undefined || args[k] === '') fail(`${name} needs ${k}`);
  return op.run(d, args);
}
