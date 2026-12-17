import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawn } from 'node:child_process';
process.env.MAULSTICK_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'maul-test-')); process.env.MAULSTICK_PORT = '4899';
const { call } = await import('../core/tools.mjs'), store = await import('../core/store.mjs');
const px = async (n, x, y) => { const r = await store.render(n), p = r.pixels(), i = (y * r.W + x) * 4, o = [...p.slice(i, i + 4)]; r.free(); return o; };
test('composes, masks and measures', async () => {
  await call('new', { design: 'a', size: '400x400', background: '#ffffff' });
  await call('shape', { design: 'a', id: 'dot', shape: 'ellipse', w: 200, h: 200, x: 'center', y: 'middle', fill: '#000000' });
  await call('shape', { design: 'a', id: 'red', fill: '#ff0000', inside: 'dot' });
  assert.deepEqual(await px('a', 200, 200), [255, 0, 0, 255]); assert.deepEqual(await px('a', 10, 10), [255, 255, 255, 255]);
  await assert.rejects(call('remove', { design: 'a', layer: 'dot' }), /sits inside/);
});
test('text fills its width, sits at the bottom margin, and weak contrast is caught', async () => {
  await call('new', { design: 'b', size: '1000x1000', background: '#ffffff' });
  await call('type', { design: 'b', id: 't', text: 'Hello', font: 'Inter', weight: 700, fill_width: true, color: '#eeeeee', y: 'bottom' });
  const l = store.load('b').layers[0]; assert.ok(l.size > 250); assert.ok(Math.abs(l.y + l.h - 940) < 1);
  assert.match((await call('look', { design: 'b' })).text, /Fix t: contrast/);
  await assert.rejects(call('type', { design: 'b', text: 'x', font: 'Nope Not A Font' }), /no family/);
});
test('covered words and true colours are reported', async () => {
  await call('new', { design: 'k', size: '1000x1000', background: '#ffffff' });
  await call('type', { design: 'k', id: 't', text: 'Hello', font: 'Inter', weight: 700, size: 200, color: '#111111', x: 0, y: 0, w: 900 });
  assert.doesNotMatch((await call('look', { design: 'k' })).text, /covered/);
  await call('shape', { design: 'k', id: 'lid', x: 0, y: 0, w: 1000, h: 600, fill: '#b5402a' });
  assert.match((await call('look', { design: 'k' })).text, /Fix t: 100% of its letters/);
  assert.equal((await call('colours', { design: 'k', at: '500 300' })).text, '#b5402a'); assert.match((await call('colours', { design: 'k' })).text, /^#b5402a  60%/);
});
test('screens lay themselves out', async () => {
  await call('new', { design: 's', size: '400x300' });
  await call('build', { design: 's', outline: JSON.stringify({ tokens: { ink: '#111111' }, parts: { item: { row: 1, w: 'fill', h: 40, pad: '0 10', justify: 'between', items: [{ text: '$name', color: '$ink' }, { icon: 'chevron.right', size: 12, when: '$more' }] } }, screen: { row: 1, id: 'root', w: 400, h: 300, pad: 20, gap: 10, align: 'start', items: [{ column: 1, id: 'side', w: 100, h: 'fill' }, { column: 1, id: 'main', w: 'fill', h: 'fill', gap: 5, items: [{ use: 'item', id: 'one', with: { name: 'One', more: 'yes' } }, { use: 'item', id: 'two', with: { name: 'Two', more: '' } }] }, { block: 1, id: 'badge', at: '-0 -0', w: 10, h: 10 }] } }) });
  const g = id => store.load('s').layers.find(l => l.id === id); assert.equal(g('main').x, 130); assert.equal(g('main').w, 250); assert.equal(g('side').h, 260); assert.equal(g('two').y, 65); assert.equal(g('badge').x, 370); assert.equal(store.load('s').layers.filter(l => l.type === 'icon').length, 1);
  await call('edit', { design: 's', layer: 'side', w: 150 }); assert.equal(g('main').x, 180); assert.equal(g('two').w, 200);
  await call('duplicate', { design: 's', layer: 'one', id: 'three' }); assert.equal(g('three').y, 65); assert.equal(g('two').y, 110);
  await call('edit', { design: 's', layer: 'main', h: 60 }); assert.match((await call('look', { design: 's' })).text, /Fix main: .*too tall/);
  await call('remove', { design: 's', layer: 'main' }); assert.equal(store.load('s').layers.length, 3);
  await assert.rejects(call('build', { design: 's', outline: '{"row":1,"items":[{"icon":"not.a.symbol"}]}' }), /no symbol/); await assert.rejects(call('build', { design: 's', outline: '{"row":1,"items":[{"text":"a","colour":"#fff"}]}' }), /nothing called "colour"/);
});
test('grain follows its setting', async () => {
  const spread = async g => { const n = `g${g * 100}`; await call('new', { design: n, size: '600x600', background: '#808080' }); await call('board', { design: n, grain: g }); const r = await store.render(n), p = r.pixels(); let s = 0, q = 0, c = 0; for (let i = 0; i < p.length; i += 4) { s += p[i]; q += p[i] ** 2; c++; } r.free(); return Math.sqrt(q / c - (s / c) ** 2); };
  const [a, b, c] = [await spread(0), await spread(.2), await spread(.6)]; assert.ok(a < .5 && b > 1 && b < 8 && c > b * 2, `${a} ${b} ${c}`);
});
test('undo goes back step by step', async () => {
  await call('new', { design: 'c', size: 'square' }); for (const id of ['one', 'two', 'three']) await call('shape', { design: 'c', id });
  await call('undo', { design: 'c' }); await call('undo', { design: 'c' }); assert.deepEqual(store.load('c').layers.map(l => l.id), ['one']);
  await call('shape', { design: 'c', id: 'four' }); await call('undo', { design: 'c' }); assert.deepEqual(store.load('c').layers.map(l => l.id), ['one']);
});
test('agents working at once lose nothing', async () => {
  await call('new', { design: 'e', size: 'square' }); await Promise.all(Array.from({ length: 12 }, (_, i) => call('shape', { design: 'e', id: `s${i}` }))); assert.equal(store.load('e').layers.length, 12);
});
test('bad input is refused in plain words', async () => {
  await assert.rejects(call('shape', { design: 'c', fill: 'red' }), /hex colour/); await assert.rejects(call('shape', { design: 'c', colour: '#fff' }), /does not know/);
  await assert.rejects(call('place', { design: 'c', asset: 'ghost' }), /No picture/); await assert.rejects(call('state', { design: 'zzz' }), /No design/);
});
test('agent server answers', async () => {
  const p = spawn(process.execPath, ['cli.mjs', 'mcp'], { env: process.env }); let out = ''; p.stdout.on('data', c => { out += c; });
  for (const m of [{ id: 1, method: 'initialize', params: {} }, { id: 2, method: 'tools/list' }, { id: 3, method: 'tools/call', params: { name: 'look', arguments: { design: 'b' } } }]) p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  for (let i = 0; i < 100 && out.split('\n').length < 4; i++) await new Promise(r => setTimeout(r, 50)); p.kill();
  const r = out.trim().split('\n').map(JSON.parse), by = id => r.find(x => x.id === id).result; assert.ok(by(2).tools.length > 20); assert.equal(by(3).content[1].type, 'image');
});
test('editor server keeps other sites and stray paths out', async () => {
  const s = (await import('../server.mjs')).start(); await new Promise(r => s.once('listening', r)); const u = 'http://127.0.0.1:4899';
  assert.equal((await fetch(u + '/act/c', { method: 'POST', body: '{}' })).status, 403); assert.equal((await fetch(u + '/file/c/..%2F..%2Fdesign.json')).status, 404);
  assert.equal((await fetch(u + '/file/c/design.json')).status, 404);
  const ok = await fetch(u + '/act/c', { method: 'POST', headers: { 'X-Maulstick': '1' }, body: JSON.stringify({ op: 'shape', args: { id: 'web' } }) }); assert.equal(ok.status, 200);
  s.closeAllConnections(); s.close();
});
