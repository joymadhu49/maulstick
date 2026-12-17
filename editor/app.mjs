import { makeResources, addFont, addImage, drawDesign, BLENDS } from '/render.mjs';
import { settle, childrenOf, inFlow } from '/layout.mjs';
const $ = i => document.getElementById(i), el = (t, p = {}, ...c) => { const e = Object.assign(document.createElement(t), p); e.append(...c); return e; };
const CK = await CanvasKitInit({ locateFile: f => '/ck/' + f });
const unfolded = new Set();
let name, d, res, surface, picked, view = { x: 0, y: 0, z: 1 }, events, drag = null, dpr = 1, fitted = false;
const stage = $('stage'), canvas = $('paint'), marks = $('marks');

let tt; const toast = m => { $('toast').textContent = m; $('toast').classList.add('on'); clearTimeout(tt); tt = setTimeout(() => $('toast').classList.remove('on'), 3500); };
async function ask(url, opt) { const r = await fetch(url, opt), j = await r.json(); if (!r.ok) throw new Error(j.error); return j; }
const post = (url, body) => ask(url, { method: 'POST', headers: { 'X-Maulstick': '1' }, body: body instanceof Blob ? body : JSON.stringify(body || {}) });
async function act(op, args) { try { const r = await post(`/act/${name}`, { op, args }); if (r.notes?.length) toast(r.notes.join('. ')); if (r.layer && op !== 'edit') picked = r.layer.id; if (args.rename) picked = args.rename; } catch (e) { toast(e.message); } await pull(); }

async function pull() {
  const next = await ask(`/design/${name}`);
  const bytes = async f => new Uint8Array(await (await fetch(`/file/${name}/${f}`)).arrayBuffer());
  await Promise.all([
    ...Object.entries(next.fonts).filter(([k]) => !res.fonts.has(k)).map(async ([k, f]) => addFont(res, k, await bytes(f.file), f.variable)),
    ...[...new Set(next.layers.map(l => l.asset).filter(Boolean))].filter(i => !res.images.has(i)).map(async i => addImage(CK, res, i, await bytes(next.assets[i].file))),
  ]);
  if (drag) return;
  d = next; if (!d.layers.some(l => l.id === picked)) picked = null;
  if (!fitted) fit(); panels(); paint();
}
async function open(n) {
  events?.close(); name = n; res = makeResources(CK); picked = null; fitted = false; location.hash = n;
  await pull(); events = new EventSource(`/events/${n}`); events.onmessage = e => { if (+e.data !== d.rev) pull(); };
  $('designs').value = n; document.title = `${n}, Maulstick`;
}

let queued; const paint = () => { if (!queued) queued = requestAnimationFrame(() => { queued = 0; draw(); }); };
function resize() {
  dpr = devicePixelRatio || 1; const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  canvas.width = w * dpr; canvas.height = h * dpr; surface?.delete(); surface = CK.MakeWebGLCanvasSurface(canvas) || CK.MakeSWCanvasSurface(canvas); paint();
}
function draw() {
  if (!surface || !d) return; const c = surface.getCanvas();
  c.clear(CK.parseColorString('#1c1c1b')); c.save(); c.scale(dpr, dpr); c.translate(view.x, view.y); c.scale(view.z, view.z);
  drawDesign(CK, c, d, res, { zoom: view.z * dpr }); c.restore(); surface.flush(); $('zoom').textContent = Math.round(view.z * 100) + '%'; outline();
}
function outline(guides = drag?.guides || []) {
  const l = d.layers.find(x => x.id === picked), X = v => v * view.z + view.x, Y = v => v * view.z + view.y; let s = '';
  if (l) {
    const x = X(l.x), y = Y(l.y), w = l.w * view.z, h = l.h * view.z;
    s += `<g transform="rotate(${l.rotate || 0} ${x + w / 2} ${y + h / 2})"><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#d98a4b" stroke-width="1.5"/>` + (l.locked ? '' : corners(l).map(([cx, cy]) => `<rect x="${X(cx) - 4}" y="${Y(cy) - 4}" width="8" height="8" fill="#fff" stroke="#d98a4b" stroke-width="1.5"/>`).join('')) + '</g>';
  }
  for (const g of guides) s += g.x !== undefined ? `<line x1="${X(g.x)}" x2="${X(g.x)}" y1="${Y(0)}" y2="${Y(d.h)}" stroke="#e5533d"/>` : `<line y1="${Y(g.y)}" y2="${Y(g.y)}" x1="${X(0)}" x2="${X(d.w)}" stroke="#e5533d"/>`;
  marks.innerHTML = s;
}
const corners = l => [[l.x, l.y], [l.x + l.w, l.y], [l.x + l.w, l.y + l.h], [l.x, l.y + l.h]];
function fit() { const w = stage.clientWidth, h = stage.clientHeight; view.z = Math.min((w - 64) / d.w, (h - 64) / d.h); view.x = (w - d.w * view.z) / 2; view.y = (h - d.h * view.z) / 2; fitted = true; paint(); }

const at = e => { const r = stage.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.z, (e.clientY - r.top - view.y) / view.z]; };
const inner = (l, [x, y]) => { const a = -(l.rotate || 0) * Math.PI / 180, cx = l.x + l.w / 2, cy = l.y + l.h / 2, dx = x - cx, dy = y - cy; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
const drawn = parent => childrenOf(d, parent).filter(l => !l.hidden).flatMap(l => [l, ...drawn(l.id)]), parentOf = l => l.parent && d.layers.find(x => x.id === l.parent);
const hit = p => drawn().reverse().find(l => { if (l.locked || (l.type === 'frame' && !l.fill && !l.stroke && !l.glass)) return false; const [x, y] = inner(l, p); return x >= l.x && x <= l.x + l.w && y >= l.y && y <= l.y + l.h; });
let space = false;
stage.addEventListener('pointerdown', e => {
  if (!d) return; document.activeElement?.blur(); stage.setPointerCapture(e.pointerId); const p = at(e);
  if (space || e.button === 1) { drag = { kind: 'pan', px: e.clientX - view.x, py: e.clientY - view.y }; return; }
  const cur = d.layers.find(l => l.id === picked);
  if (cur && !cur.locked) { const q = inner(cur, p), i = corners(cur).findIndex(c => Math.hypot(c[0] - q[0], c[1] - q[1]) < 9 / view.z); if (i >= 0) { drag = { kind: 'size', l: cur, i, o: { ...cur } }; return; } }
  const l = hit(p); picked = l?.id || null; if (l) { for (let q = l; q; q = parentOf(q)) unfolded.add(q.id); if (!inFlow(d, l)) drag = { kind: 'move', l, p, o: { ...l }, guides: [] }; } panels(); outline();
});
stage.addEventListener('pointermove', e => {
  if (!drag) return; const p = at(e), { l, o } = drag;
  if (drag.kind === 'pan') { view.x = e.clientX - drag.px; view.y = e.clientY - drag.py; return paint(); }
  drag.moved = true;
  if (drag.kind === 'move') {
    l.x = o.x + p[0] - drag.p[0]; l.y = o.y + p[1] - drag.p[1]; drag.guides = [];
    if (!e.metaKey) {
      const near = 6 / view.z, others = d.layers.filter(m => m !== l && !m.hidden && m.parent === l.parent), m = Math.round(Math.min(d.w, d.h) * .06);
      for (const [k, s, total] of [['x', 'w', d.w], ['y', 'h', d.h]]) {
        const lines = [0, m, total / 2, total - m, total, ...others.flatMap(q => [q[k], q[k] + q[s] / 2, q[k] + q[s]])]; let best = null;
        for (const t of lines) for (const off of [0, l[s] / 2, l[s]]) { const g = t - (l[k] + off); if (Math.abs(g) < near && (!best || Math.abs(g) < Math.abs(best.g))) best = { g, t }; }
        if (best) { l[k] += best.g; drag.guides.push({ [k]: best.t }); }
      }
    }
  } else {
    const q = inner(o, p), right = drag.i === 1 || drag.i === 2, low = drag.i > 1, min = 8;
    let w = Math.max(min, right ? q[0] - o.x : o.x + o.w - q[0]), h = Math.max(min, low ? q[1] - o.y : o.y + o.h - q[1]);
    if (l.type === 'text') { l.w = w; if (!l.fit && !e.shiftKey && !l.parent) l.size = o.size * w / o.w; else if (l.parent) l.sizeW = 'fixed'; settle(CK, res, d); h = l.h; }
    else { if ((l.type === 'image') !== e.shiftKey) h = w * o.h / o.w; l.w = w; l.h = h; if (l.parent || l.type === 'frame') l.sizeW = l.sizeH = 'fixed'; }
    if (!l.parent) { l.x = right ? o.x : o.x + o.w - w; l.y = low ? o.y : o.y + o.h - h; }
  }
  if (l.parent && drag.kind === 'move') { const f = parentOf(l), [t, , , le] = f.pad || [0, 0, 0, 0]; l.at = `${Math.round(l.x - f.x - le)} ${Math.round(l.y - f.y - t)}`; }
  if (l.type === 'frame' || l.parent) settle(CK, res, d);
  paint();
});
const drop = async () => {
  const g = drag; drag = null; if (!g || g.kind === 'pan') return; outline([]); if (!g.moved) return;
  const { l } = g, a = { layer: l.id }; if (!l.parent) { a.x = Math.round(l.x * 10) / 10; a.y = Math.round(l.y * 10) / 10; } else if (g.kind === 'move') a.at = l.at;
  if (g.kind === 'size') { a.w = Math.round(l.w * 10) / 10; if (l.type !== 'text') a.h = Math.round(l.h * 10) / 10; else if (!l.fit) a.size = Math.round(l.size * 100) / 100; }
  await act('edit', a);
};
stage.addEventListener('pointerup', drop); stage.addEventListener('pointercancel', () => { drag = null; pull(); });
stage.addEventListener('wheel', e => {
  e.preventDefault(); if (!d) return;
  if (e.ctrlKey || e.metaKey) { const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top, z = Math.min(16, Math.max(.03, view.z * Math.exp(-e.deltaY * .008))); view.x = mx - (mx - view.x) * z / view.z; view.y = my - (my - view.y) * z / view.z; view.z = z; }
  else { view.x -= e.deltaX; view.y -= e.deltaY; } paint();
}, { passive: false });
stage.addEventListener('dragover', e => e.preventDefault());
stage.addEventListener('drop', async e => { e.preventDefault(); for (const f of e.dataTransfer.files) try { const p = await post(`/upload/${name}?id=${encodeURIComponent(f.name.replace(/\.\w+$/, ''))}`, f); await act('place', { asset: p.id, w: '60%', x: 'center', y: 'middle' }); } catch (x) { toast(x.message); } });
const typing = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
addEventListener('keydown', e => {
  if (typing() || !d) return; if (e.code === 'Space') { space = true; e.preventDefault(); return; }
  if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); $('undo').click(); return; }
  if (!picked) return; const s = e.shiftKey ? 10 : 1, go = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
  if (go) { e.preventDefault(); act('edit', { layer: picked, dx: go[0], dy: go[1] }); }
  else if (e.key === 'Backspace' || e.key === 'Delete') act('remove', { layer: picked });
  else if ((e.metaKey || e.ctrlKey) && e.key === 'd') { e.preventDefault(); act('duplicate', { layer: picked }); }
  else if (e.key === 'Escape') { picked = null; panels(); outline(); }
});
addEventListener('keyup', e => { if (e.code === 'Space') space = false; });

const row = (label, input) => { const id = 'f' + Math.random().toString(36).slice(2); input.id = id; return el('div', { className: 'row' }, el('label', { htmlFor: id, textContent: label }), input); };
function panels() {
  $('size').textContent = `${d.w} x ${d.h}`; $('empty').hidden = true;
  const line = (l, depth) => {
    const kids = childrenOf(d, l.id), open = unfolded.has(l.id);
    const b = el('button', { textContent: l.hidden ? 'Show' : 'Hide', onclick: e => { e.stopPropagation(); act('edit', { layer: l.id, hidden: !l.hidden }); } });
    const fold = el('button', { className: 'fold', textContent: kids.length ? (open ? '▾' : '▸') : '', disabled: !kids.length, ariaLabel: open ? 'Fold' : 'Unfold', onclick: e => { e.stopPropagation(); open ? unfolded.delete(l.id) : unfolded.add(l.id); panels(); } });
    const li = el('li', { className: (l.id === picked ? 'on ' : '') + (l.hidden ? 'off' : ''), draggable: true, onclick: () => { picked = l.id; panels(); outline(); } }, ...(d.kind === 'screen' ? [fold] : []), el('span', { textContent: l.id, title: l.type }), b);
    li.style.paddingLeft = 8 + depth * 12 + 'px';
    li.ondragstart = e => { e.dataTransfer.setData('text/plain', l.id); }; li.ondragover = e => { e.preventDefault(); li.classList.add('drop'); }; li.ondragleave = () => li.classList.remove('drop');
    li.ondrop = e => { e.preventDefault(); const h = d.layers.find(x => x.id === e.dataTransfer.getData('text/plain')); if (!h || h === l) return; if (h.parent !== l.parent) return toast('Layers can only be reordered inside the same frame'); act('order', { layer: h.id, to: `${d.kind === 'screen' ? 'below' : 'above'} ${l.id}` }); };
    return [li, ...(open ? list(l.id, depth + 1) : [])];
  };
  const list = (parent, depth) => { const k = childrenOf(d, parent); return (d.kind === 'screen' ? k : k.reverse()).flatMap(l => line(l, depth)); };
  $('layers').replaceChildren(...list(undefined, 0)); $('layers').querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  $('pictures').replaceChildren(...Object.entries(d.assets).filter(([, a]) => !a.symbol).map(([k, a]) => el('button', { title: `Place ${k}`, onclick: () => act('place', { asset: k, w: '60%', x: 'center', y: 'middle' }) }, el('img', { src: `/file/${name}/${a.file}`, alt: k, loading: 'lazy' }))));
  inspect();
}
function inspect() {
  const R = $('right'); if (R.contains(document.activeElement) && typing()) document.activeElement.blur(); const l = d.layers.find(x => x.id === picked);
  if (!l) {
    const b = (k, v) => act('board', { [k]: v }), n = (k, v, s) => el('input', { type: 'number', step: s, value: v, onchange: e => b(k, +e.target.value) });
    R.replaceChildren(el('h2', { textContent: 'Board' }), el('div', { className: 'group' }, row('Width', n('w', d.w, 1)), row('Height', n('h', d.h, 1)), ...(typeof d.background === 'string' && d.background !== 'none' ? [row('Colour', el('input', { type: 'color', value: d.background.slice(0, 7), onchange: e => b('background', e.target.value) }))] : []), row('Grain', n('grain', d.finish?.grain || 0, .05)), row('Vignette', n('vignette', d.finish?.vignette || 0, .05))),
      el('h2', { textContent: 'Direction' }), ...Object.entries(d.brief).map(([k, v]) => el('p', { textContent: `${k.replace('_', ' ')}: ${v}` })), ...(Object.keys(d.brief).length ? [] : [el('p', { className: 'hint', textContent: 'No brief written yet' })])); return;
  }
  const set = (k, v) => act('edit', { layer: l.id, [k]: v });
  const n = (k, v, s = 1) => el('input', { type: 'number', step: s, value: Math.round((v ?? 0) * 1000) / 1000, onchange: e => set(k, +e.target.value) });
  const t = (k, v) => el('input', { value: v ?? '', onchange: e => set(k, e.target.value) }), c = (k, v) => el('input', { type: 'color', value: v.slice(0, 7), onchange: e => set(k, e.target.value + v.slice(7)) });
  const s = (k, v, o) => { const x = el('select', { onchange: e => set(k, e.target.value) }, ...o.map(i => el('option', { value: i, textContent: i }))); x.value = v; return x; }, b = (k, v) => el('input', { type: 'checkbox', checked: !!v, onchange: e => set(k, e.target.checked) });
  const G = (title, ...r) => [el('h2', { textContent: title }), el('div', { className: 'group' }, ...r)];
  const own = { text: () => G('Text', row('Words', el('textarea', { value: l.text, onchange: e => set('text', e.target.value) })), row('Font', t('font', l.font)), row('Weight', n('weight', l.weight, 100)), row('Size', n('size', l.size)), row('Fill width', b('fill_width', l.fit)), row('Italic', b('italic', l.italic)), row('Line height', n('leading', l.leading, .02)), row('Spacing', n('tracking', l.tracking, .005)), row('Align', s('align', l.align || 'left', ['left', 'center', 'right', 'justify'])), row('Colour', c('color', l.color))),
    image: () => { const g = l.grade || {}, gr = (k) => el('input', { type: 'range', min: -1, max: 1, step: .05, value: g[k] || 0, onchange: e => set('grade', { [k]: +e.target.value }) }), f = l.focus || [.5, .5]; return G('Picture', row('Picture', s('asset', l.asset, Object.keys(d.assets))), row('Fit', s('fit', l.fit, ['cover', 'contain'])), row('Zoom', n('zoom', l.zoom || 1, .05)), ...[0, 1].map(i => row(i ? 'Focus down' : 'Focus across', el('input', { type: 'range', min: 0, max: 1, step: .01, value: f[i], onchange: e => { const q = [...f]; q[i] = +e.target.value; set('focus', q); } }))), row('Exposure', gr('exposure')), row('Contrast', gr('contrast')), row('Saturation', gr('saturation')), row('Warmth', gr('warmth'))); },
    icon: () => G('Icon', row('Symbol', t('symbol', l.symbol)), row('Size', n('size', l.size)), row('Weight', n('weight', l.weight, 100)), row('Colour', c('color', l.color))),
    frame: () => G('Frame', row('Layout', s('layout', l.layout, ['row', 'column', 'free'])), row('Gap', n('gap', l.gap)), row('Space inside', t('pad', (l.pad || [0]).join(' '))), row('Across', s('align', l.align || 'start', ['start', 'center', 'end'])), row('Along', s('justify', l.justify || 'start', ['start', 'center', 'end', 'between'])), ...(typeof l.fill === 'string' ? [row('Fill', c('fill', l.fill))] : []), row('Glass', n('glass', l.glass)), row('Clip', b('clip', l.clip))),
    shape: () => G('Shape', row('Shape', s('shape', l.shape, ['rect', 'ellipse'])), ...(typeof l.fill === 'string' ? [row('Fill', c('fill', l.fill))] : [])) }[l.type]();
  R.replaceChildren(...G('Layer', row('Name', t('rename', l.id)), ...(l.parent ? [] : [row('Position', el('div', { className: 'pair' }, n('x', l.x), n('y', l.y)))]), row('Size', el('div', { className: 'pair' }, n('w', l.w), Object.assign(n('h', l.h), { disabled: l.type === 'text' }))), row('Rotate', n('rotate', l.rotate)), row('Opacity', n('opacity', l.opacity ?? 1, .05)), row('Blend', s('blend', l.blend || 'normal', Object.keys(BLENDS))), row('Blur', n('blur', l.blur)), ...(l.type === 'text' ? [] : [row('Corners', n('radius', l.radius))]), row('Locked', b('locked', l.locked))), ...own,
    el('div', { className: 'pair' }, el('button', { textContent: 'Duplicate', onclick: () => act('duplicate', { layer: l.id }) }), el('button', { textContent: 'Remove', onclick: () => act('remove', { layer: l.id }) })));
}
$('undo').onclick = async () => { try { await post(`/undo/${name}`); } catch (e) { toast(e.message); } pull(); };
$('fit').onclick = () => d && fit(); $('export').onclick = () => { if (name) location.href = `/export/${name}?scale=1`; };
$('designs').onchange = e => open(e.target.value);
const list = await ask('/designs'); $('designs').replaceChildren(...list.map(x => el('option', { value: x.name, textContent: x.name })));
new ResizeObserver(resize).observe(stage); resize();
addEventListener('hashchange', () => { const h = location.hash.slice(1); if (h && h !== name) open(h).catch(e => toast(e.message)); });
const first = location.hash.slice(1) || list[0]?.name;
if (first) open(first).catch(e => toast(e.message)); else { $('empty').hidden = false; $('empty').textContent = 'No designs yet. Ask an agent to design something and it will appear here.'; }
window.maul = { get d() { return d; }, get picked() { return picked; }, get view() { return view; } };
