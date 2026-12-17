// Sizes and positions everything: words wrap, rows and stacks flow, children fill or hug.
import { settleText, naturalWidth } from './render.mjs';

const pad = f => f.pad || [0, 0, 0, 0];
export const childrenOf = (d, id) => d.layers.filter(l => l.parent === id);
export const inFlow = (d, l) => { const p = l.parent && d.layers.find(x => x.id === l.parent); return !!p && p.layout !== 'free' && !l.at; };

export function settle(CK, res, d) {
  const kids = new Map(); for (const l of d.layers) if (l.parent) (kids.get(l.parent) || kids.set(l.parent, []).get(l.parent)).push(l);
  const cram = []; // layers that did not fit, for the checker
  const widths = new Map();
  const natural = l => { const k = [l.text, l.font, l.weight, l.italic, l.size, l.tracking, l.case].join('|'); if (!widths.has(k)) widths.set(k, Math.ceil(naturalWidth(CK, res, l) + .5)); return widths.get(k); };

  function size(l, aw, ah) {
    if (l.type === 'text') {
      if (l.parent) { if (l.sizeW === 'fill' && Number.isFinite(aw)) l.w = aw; else if (l.sizeW !== 'fixed') l.w = Math.max(1, Math.min(natural(l), Number.isFinite(aw) ? aw : Infinity)); }
      settleText(CK, res, l); return;
    }
    if (l.type !== 'frame') { if (l.sizeW === 'fill' && Number.isFinite(aw)) l.w = aw; if (l.sizeH === 'fill' && Number.isFinite(ah)) l.h = ah; return; }
    const [t, r, b, le] = pad(l), all = (kids.get(l.id) || []).filter(k => !k.hidden), flow = l.layout === 'free' ? [] : all.filter(k => !k.at), loose = all.filter(k => !flow.includes(k)), gaps = Math.max(0, flow.length - 1) * (l.gap || 0);
    let W = l.sizeW === 'fill' && Number.isFinite(aw) ? aw : l.sizeW === 'hug' ? null : l.w, H = l.sizeH === 'fill' && Number.isFinite(ah) ? ah : l.sizeH === 'hug' ? null : l.h;
    const iw = W === null ? (Number.isFinite(aw) ? aw : Infinity) - le - r : W - le - r, ih = H === null ? Infinity : H - t - b;
    if (l.layout === 'row') {
      const solid = flow.filter(k => k.sizeW !== 'fill'), soft = flow.filter(k => k.sizeW === 'fill');
      let left = iw - gaps; for (const k of solid) { size(k, Math.max(1, left), ih); left -= k.w; }
      for (const k of soft) size(k, W === null ? Infinity : Math.max(1, left / soft.length), ih);
      const used = flow.reduce((s, k) => s + k.w, 0) + gaps; if (W === null) W = used + le + r; else if (used > iw + 1) cram.push({ id: l.id, by: used - iw, side: 'wide' });
      const tall = Math.max(0, ...flow.map(k => k.h)); if (H === null) { H = tall + t + b; for (const k of flow) if (k.sizeH === 'fill') size(k, k.w, tall); } else if (tall > ih + 1) cram.push({ id: l.id, by: tall - ih, side: 'tall' });
    } else if (l.layout === 'column') {
      if (W === null) { for (const k of flow) size(k, iw, Infinity); W = Math.max(0, ...flow.map(k => k.w)) + le + r; }
      const inner = W - le - r, solid = flow.filter(k => k.sizeH !== 'fill'), soft = flow.filter(k => k.sizeH === 'fill');
      let left = ih - gaps; for (const k of solid) { size(k, inner, Infinity); left -= k.h; }
      for (const k of soft) size(k, inner, H === null ? Infinity : Math.max(1, left / soft.length));
      const used = flow.reduce((s, k) => s + k.h, 0) + gaps; if (H === null) H = used + t + b; else if (used > ih + 1) cram.push({ id: l.id, by: used - ih, side: 'tall' });
      const wide = Math.max(0, ...flow.map(k => k.w)); if (wide > inner + 1) cram.push({ id: l.id, by: wide - inner, side: 'wide' });
    }
    l.w = W ?? 0; l.h = H ?? 0;
    for (const k of loose) size(k, l.w - le - r, l.h - t - b);
  }
  const spot = (v, total, own) => ({ left: 0, top: 0, center: (total - own) / 2, middle: (total - own) / 2, right: total - own, bottom: total - own })[v] ?? (/%$/.test(v) ? parseFloat(v) / 100 * total : Number(v) < 0 || Object.is(Number(v), -0) ? total - own + Number(v) : Number(v));
  function put(l) {
    if (l.type !== 'frame') return;
    const [t, r, b, le] = pad(l), all = (kids.get(l.id) || []).filter(k => !k.hidden), iw = l.w - le - r, ih = l.h - t - b, row = l.layout === 'row', flow = l.layout === 'free' ? [] : all.filter(k => !k.at);
    const used = flow.reduce((s, k) => s + (row ? k.w : k.h), 0), room = (row ? iw : ih) - used;
    let gap = l.gap || 0, at = 0; const free = room - gap * Math.max(0, flow.length - 1);
    if (l.justify === 'between' && flow.length > 1) gap = Math.max(gap, room / (flow.length - 1)); else if (l.justify === 'center') at = free / 2; else if (l.justify === 'end') at = free;
    for (const k of flow) {
      const c = row ? ih - k.h : iw - k.w, off = { center: c / 2, end: c }[l.align] ?? 0;
      k.x = l.x + le + (row ? at : off); k.y = l.y + t + (row ? off : at); at += (row ? k.w : k.h) + gap; put(k);
    }
    for (const k of all) if (!flow.includes(k)) { const [px, py] = (k.at || '0 0').split(/\s+/); k.x = l.x + le + spot(px, iw, k.w); k.y = l.y + t + spot(py, ih, k.h); put(k); }
  }
  for (const l of d.layers) if (!l.parent) { size(l, d.w, d.h); put(l); }
  return cram;
}
