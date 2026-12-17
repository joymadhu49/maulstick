// Draws a design with Skia. The editor and the exporter both use this file, so they always match.

export const fontKey = (family, weight = 400, italic = false) => `${family}|${weight}|${italic ? 1 : 0}`;

export function makeResources(CK) {
  return { provider: CK.TypefaceFontProvider.Make(), fonts: new Set(), variable: new Map(), images: new Map() };
}
// A variable file, such as the Mac system font, holds every weight at once.
export function addFont(res, key, bytes, variable = false) {
  if (res.fonts.has(key)) return;
  if (variable) res.variable.set(key.split('|')[0], key);
  res.provider.registerFont(bytes, key);
  res.fonts.add(key);
}
export function addImage(CK, res, id, bytes) {
  if (res.images.has(id)) return;
  const raw = CK.MakeImageFromEncoded(bytes);
  if (!raw) throw new Error(`Cannot read picture "${id}"`);
  res.images.set(id, raw.makeCopyWithDefaultMipmaps());
  raw.delete();
}

const color = (CK, c) => CK.parseColorString(c || '#000000');
const rectOf = (CK, l) => CK.XYWHRect(l.x, l.y, l.w, l.h);
const shown = l => (l.case === 'upper' ? l.text.toUpperCase() : l.case === 'lower' ? l.text.toLowerCase() : l.text);

// Apple tightens or loosens its system font by size. Follow the same table unless the design sets its own spacing.
const SF = [[10, .012], [11, .006], [12, 0], [13, -.006], [14, -.011], [15, -.016], [16, -.02], [17, -.026], [20, -.023], [22, -.012], [24, .003], [28, .014], [34, .012]];
function tracking(res, l, size) {
  if (l.tracking || !res.variable.has(l.font) || !/^SF Pro/.test(l.font)) return l.tracking || 0;
  const i = SF.findIndex(([s]) => s >= size); if (i <= 0) return i ? SF.at(-1)[1] : SF[0][1];
  const [a, x] = SF[i - 1], [b, y] = SF[i]; return x + (y - x) * (size - a) / (b - a);
}
function paragraph(CK, res, l, size, width) {
  const key = res.variable.get(l.font) || fontKey(l.font, l.weight, l.italic);
  const others = [...res.fonts].filter(k => k !== key);
  const style = new CK.ParagraphStyle({
    textStyle: {
      color: color(CK, l.color), fontFamilies: [key, ...others], fontSize: size,
      letterSpacing: tracking(res, l, size) * size, heightMultiplier: l.leading || 1.2, halfLeading: true,
      ...(res.variable.has(l.font) && { fontVariations: [{ axis: 'wght', value: l.weight || 400 }, { axis: 'opsz', value: Math.min(28, Math.max(17, size)) }] }),
    },
    ...(l.lines && { maxLines: l.lines, ellipsis: '…' }),
    textAlign: { left: CK.TextAlign.Left, center: CK.TextAlign.Center, right: CK.TextAlign.Right, justify: CK.TextAlign.Justify }[l.align || 'left'],
  });
  const b = CK.ParagraphBuilder.MakeFromFontProvider(style, res.provider);
  b.addText(shown(l));
  const p = b.build();
  p.layout(width);
  b.delete();
  return p;
}

export function naturalWidth(CK, res, l) {
  const p = paragraph(CK, res, { ...l, align: 'left', lines: 0 }, l.size, 1e6), w = p.getLongestLine(); p.delete(); return w;
}

// Works out the real size of a text layer. With fit on, the longest line fills the box width.
export function settleText(CK, res, l) {
  if (l.fit) {
    const probe = paragraph(CK, res, { ...l, align: 'left' }, 100, 1e6);
    const widest = probe.getLongestLine();
    probe.delete();
    if (widest > 0) l.size = Math.round((l.w / widest) * 100 * 0.998 * 100) / 100;
  }
  const p = paragraph(CK, res, l, l.size, l.w);
  l.h = Math.round(p.getHeight() * 100) / 100;
  const lines = p.getLineMetrics().length, longest = p.getLongestLine(), word = p.getMinIntrinsicWidth();
  p.delete();
  return { lines, longest, word };
}

const mul = (a, b) => { // 4x5 colour matrices, a after b
  const o = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) {
    let v = c === 4 ? a[r * 5 + 4] : 0;
    for (let k = 0; k < 4; k++) v += a[r * 5 + k] * b[k * 5 + c];
    o.push(v);
  }
  return o;
};
function gradeMatrix(CK, g) {
  let m = [1,0,0,0,0, 0,1,0,0,0, 0,0,1,0,0, 0,0,0,1,0];
  const L = [0.2126, 0.7152, 0.0722];
  if (g.saturation) {
    const s = 1 + g.saturation, r = L.map(v => v * (1 - s));
    m = mul([r[0]+s,r[1],r[2],0,0, r[0],r[1]+s,r[2],0,0, r[0],r[1],r[2]+s,0,0, 0,0,0,1,0], m);
  }
  if (g.duotone) {
    const a = color(CK, g.duotone[0]), b = color(CK, g.duotone[1]), rows = [];
    for (let i = 0; i < 3; i++) rows.push(...L.map(v => v * (b[i] - a[i])), 0, a[i]);
    m = mul([...rows, 0,0,0,1,0], m);
  }
  if (g.warmth) m = mul([1+g.warmth*.25,0,0,0,0, 0,1+g.warmth*.04,0,0,0, 0,0,1-g.warmth*.25,0,0, 0,0,0,1,0], m);
  if (g.exposure) { const e = 2 ** g.exposure; m = mul([e,0,0,0,0, 0,e,0,0,0, 0,0,e,0,0, 0,0,0,1,0], m); }
  if (g.contrast) { const c = 1 + g.contrast, t = (1 - c) / 2; m = mul([c,0,0,0,t, 0,c,0,0,t, 0,0,c,0,t, 0,0,0,1,0], m); }
  return m;
}

function fillPaint(CK, fill, l) {
  const p = new CK.Paint();
  p.setAntiAlias(true);
  if (typeof fill === 'string') { p.setColor(color(CK, fill)); return p; }
  const colors = fill.stops.map(s => color(CK, s[0])), at = fill.stops.map(s => s[1]);
  const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
  let sh;
  if (fill.kind === 'radial') sh = CK.Shader.MakeRadialGradient([cx, cy], Math.max(l.w, l.h) / 2, colors, at, CK.TileMode.Clamp);
  else {
    const a = ((fill.angle ?? 180) - 90) * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
    const half = (Math.abs(dx) * l.w + Math.abs(dy) * l.h) / 2;
    sh = CK.Shader.MakeLinearGradient([cx - dx * half, cy - dy * half], [cx + dx * half, cy + dy * half], colors, at, CK.TileMode.Clamp);
  }
  p.setShader(sh); p.setDither(true); sh.delete();
  return p;
}

function drawContent(CK, canvas, res, l) {
  const box = rectOf(CK, l);
  if (l.type === 'image') {
    const img = res.images.get(l.asset);
    if (!img) return;
    const iw = img.width(), ih = img.height();
    let src = CK.XYWHRect(0, 0, iw, ih), dst = box;
    if (l.fit === 'contain') {
      const s = Math.min(l.w / iw, l.h / ih);
      dst = CK.XYWHRect(l.x + (l.w - iw * s) / 2, l.y + (l.h - ih * s) / 2, iw * s, ih * s);
    } else {
      const s = Math.max(l.w / iw, l.h / ih) * (l.zoom || 1), sw = l.w / s, sh = l.h / s, f = l.focus || [0.5, 0.5];
      src = CK.XYWHRect((iw - sw) * f[0], (ih - sh) * f[1], sw, sh);
    }
    const p = new CK.Paint();
    if (l.grade) { const cf = CK.ColorFilter.MakeMatrix(gradeMatrix(CK, l.grade)); p.setColorFilter(cf); cf.delete(); }
    canvas.save();
    if (l.radius) canvas.clipRRect(CK.RRectXY(box, l.radius, l.radius), CK.ClipOp.Intersect, true);
    canvas.drawImageRectOptions(img, src, dst, CK.FilterMode.Linear, CK.MipmapMode.Linear, p);
    canvas.restore(); p.delete();
  } else if (l.type === 'text') {
    const p = paragraph(CK, res, l, l.size, l.w);
    canvas.drawParagraph(p, l.x, l.y); p.delete();
  } else if (l.type === 'icon') {
    const img = res.images.get(l.asset); if (!img) return;
    // Symbols are stored at 100 points, doubled. Their shape keeps its own size and sits centred in its slot.
    const w = img.width() / 200 * l.size, h = img.height() / 200 * l.size, p = new CK.Paint(), cf = CK.ColorFilter.MakeBlend(color(CK, l.color), CK.BlendMode.SrcIn);
    p.setColorFilter(cf); canvas.drawImageRectOptions(img, CK.XYWHRect(0, 0, img.width(), img.height()), CK.XYWHRect(l.x + (l.w - w) / 2, l.y + (l.h - h) / 2, w, h), CK.FilterMode.Linear, CK.MipmapMode.Linear, p); cf.delete(); p.delete();
  } else if (l.type === 'frame') {
    const rr = (inset = 0) => { const q = Math.max(0, Math.min(l.radius || 0, l.w / 2, l.h / 2) - inset); return CK.RRectXY(CK.XYWHRect(l.x + inset, l.y + inset, Math.max(0, l.w - inset * 2), Math.max(0, l.h - inset * 2)), q, q); };
    if (l.glass) { const f = CK.ImageFilter.MakeBlur(l.glass, l.glass, CK.TileMode.Clamp, null); canvas.save(); canvas.clipRRect(rr(), CK.ClipOp.Intersect, true); canvas.saveLayer(undefined, box, f); canvas.restore(); canvas.restore(); f.delete(); }
    if (l.fill) { const p = fillPaint(CK, l.fill, l); canvas.drawRRect(rr(), p); p.delete(); }
    if (l.stroke) { const p = fillPaint(CK, l.stroke.color, l); p.setStyle(CK.PaintStyle.Stroke); p.setStrokeWidth(l.stroke.width); canvas.drawRRect(rr(l.stroke.width / 2), p); p.delete(); }
  } else if (l.type === 'shape') {
    const draw = p => {
      if (l.shape === 'ellipse') canvas.drawOval(box, p);
      else if (l.radius) canvas.drawRRect(CK.RRectXY(box, l.radius, l.radius), p);
      else canvas.drawRect(box, p);
    };
    if (l.fill) { const p = fillPaint(CK, l.fill, l); draw(p); p.delete(); }
    if (l.stroke) {
      const p = fillPaint(CK, l.stroke.color, l);
      p.setStyle(CK.PaintStyle.Stroke); p.setStrokeWidth(l.stroke.width); draw(p); p.delete();
    }
  }
  if (l.feather) {
    const [t, r, b, le] = l.feather;
    const edge = (amount, from, to) => {
      if (!amount) return;
      const p = new CK.Paint();
      const sh = CK.Shader.MakeLinearGradient(from, to, [CK.Color4f(0,0,0,0), CK.Color4f(0,0,0,.5), CK.Color4f(0,0,0,1)], [0, .5, 1], CK.TileMode.Clamp);
      p.setShader(sh); p.setBlendMode(CK.BlendMode.DstIn); canvas.drawPaint(p); sh.delete(); p.delete();
    };
    edge(t, [0, l.y], [0, l.y + l.h * t]);
    edge(b, [0, l.y + l.h], [0, l.y + l.h * (1 - b)]);
    edge(le, [l.x, 0], [l.x + l.w * le, 0]);
    edge(r, [l.x + l.w, 0], [l.x + l.w * (1 - r), 0]);
  }
}

function place(canvas, l) {
  const cx = l.x + l.w / 2, cy = l.y + l.h / 2;
  if (l.rotate) canvas.rotate(l.rotate, cx, cy);
  if (l.flip) { canvas.translate(cx, cy); canvas.scale(-1, 1); canvas.translate(-cx, -cy); }
}

export const BLENDS = { normal: 'SrcOver', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', softlight: 'SoftLight', hardlight: 'HardLight', darken: 'Darken', lighten: 'Lighten', colordodge: 'ColorDodge', colorburn: 'ColorBurn', difference: 'Difference', luminosity: 'Luminosity', color: 'Color' };

const plainLayer = l => !l.inside && !l.blend && !l.blur && !l.shadow && !l.feather && (l.opacity ?? 1) === 1 && !l.duotone;
// Frames draw themselves, then whatever they hold. Returns false once "below" is reached.
function drawTree(CK, canvas, res, design, kids, l, opt) {
  if (opt.below === l.id) return false;
  if (l.hidden || l.id === opt.without) return true;
  if (l.type !== 'frame') { if (plainLayer(l)) { canvas.save(); place(canvas, l); drawContent(CK, canvas, res, l); canvas.restore(); } else drawLayer(CK, canvas, res, design, l); return true; }
  const held = kids.get(l.id) || [], faded = (l.opacity ?? 1) < 1; let on = true;
  if (faded) { const p = new CK.Paint(); p.setAlphaf(l.opacity); canvas.saveLayer(p); p.delete(); }
  if (l.shadow) drawShadow(CK, canvas, l);
  drawContent(CK, canvas, res, l);
  if (l.clip) { canvas.save(); canvas.clipRRect(CK.RRectXY(rectOf(CK, l), l.radius || 0, l.radius || 0), CK.ClipOp.Intersect, true); }
  for (const k of held) if (!(on = drawTree(CK, canvas, res, design, kids, k, opt))) break;
  if (l.clip) canvas.restore();
  if (faded) canvas.restore();
  return on;
}
// A see through panel must not show its own shadow through itself, so the shadow stays outside its edge.
function drawShadow(CK, canvas, l) {
  const s = l.shadow, q = l.radius || 0, box = rectOf(CK, l), p = new CK.Paint(), m = CK.MaskFilter.MakeBlur(CK.BlurStyle.Normal, Math.max(.1, s.blur), true);
  canvas.save(); canvas.clipRRect(CK.RRectXY(box, q, q), CK.ClipOp.Difference, true); p.setAntiAlias(true); p.setColor(color(CK, s.color)); p.setMaskFilter(m);
  canvas.drawRRect(CK.RRectXY(CK.XYWHRect(l.x + s.x, l.y + s.y, l.w, l.h), q, q), p); canvas.restore(); m.delete(); p.delete();
}

function drawLayer(CK, canvas, res, design, l) {
  const mask = l.inside && design.layers.find(m => m.id === l.inside);
  const p = new CK.Paint(), junk = [];
  p.setAlphaf(l.opacity ?? 1);
  if (l.blend) p.setBlendMode(CK.BlendMode[BLENDS[l.blend]]);
  let filter = null;
  if (l.blur) { filter = CK.ImageFilter.MakeBlur(l.blur, l.blur, CK.TileMode.Decal, null); junk.push(filter); }
  if (l.shadow) { const s = l.shadow; filter = CK.ImageFilter.MakeDropShadow(s.x, s.y, s.blur, s.blur, color(CK, s.color), filter); junk.push(filter); }
  if (filter) p.setImageFilter(filter);
  canvas.save();
  canvas.saveLayer(p);
  if (mask) {
    canvas.save(); place(canvas, mask); drawContent(CK, canvas, res, mask); canvas.restore();
    const inP = new CK.Paint(); inP.setBlendMode(CK.BlendMode.SrcIn); canvas.saveLayer(inP); junk.push(inP);
  }
  // A feathered layer erases its own edges, so it needs a surface of its own.
  if (mask && l.feather) canvas.saveLayer();
  canvas.save(); place(canvas, l); drawContent(CK, canvas, res, l); canvas.restore();
  if (mask && l.feather) canvas.restore();
  if (mask) canvas.restore();
  canvas.restore(); canvas.restore();
  p.delete(); junk.forEach(j => j.delete());
}

// Shrinking a board averages its grain away, so a small view has to show less of it to match the full size.
function drawFinish(CK, canvas, d, zoom = 1) {
  const f = d.finish || {}, full = CK.XYWHRect(0, 0, d.w, d.h), long = Math.max(d.w, d.h);
  if (f.vignette) {
    const p = new CK.Paint();
    const sh = CK.Shader.MakeRadialGradient([d.w / 2, d.h / 2], Math.hypot(d.w, d.h) / 2, [CK.Color4f(0,0,0,0), CK.Color4f(0,0,0,0), CK.Color4f(0,0,0,f.vignette)], [0, .45, 1], CK.TileMode.Clamp);
    p.setShader(sh); p.setBlendMode(CK.BlendMode.Multiply); p.setDither(true); canvas.drawRect(full, p); sh.delete(); p.delete();
  }
  if (f.grain) {
    const p = new CK.Paint(), q = 1500 / long;
    const sh = CK.Shader.MakeFractalNoise(.9 * q, .9 * q, 2, 7, 0, 0);
    const cf = CK.ColorFilter.MakeMatrix([.9,.9,.9,0,-.85, .9,.9,.9,0,-.85, .9,.9,.9,0,-.85, 0,0,0,0,f.grain * Math.min(1, zoom)]);
    p.setShader(sh); p.setColorFilter(cf); p.setBlendMode(CK.BlendMode.SoftLight);
    canvas.drawRect(full, p); sh.delete(); cf.delete(); p.delete();
  }
}

export function drawDesign(CK, canvas, design, res, opt = {}) {
  canvas.save();
  canvas.clipRect(CK.XYWHRect(0, 0, design.w, design.h), CK.ClipOp.Intersect, true);
  if (design.background !== 'none') {
    const p = fillPaint(CK, design.background || '#ffffff', { x: 0, y: 0, w: design.w, h: design.h });
    canvas.drawRect(CK.XYWHRect(0, 0, design.w, design.h), p); p.delete();
  }
  const kids = new Map(); for (const l of design.layers) if (l.parent) (kids.get(l.parent) || kids.set(l.parent, []).get(l.parent)).push(l);
  for (const l of design.layers) if (!l.parent && !drawTree(CK, canvas, res, design, kids, l, opt)) break;
  if (!opt.plain) drawFinish(CK, canvas, design, opt.zoom);
  canvas.restore();
}
