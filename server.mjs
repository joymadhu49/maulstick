// The editor's local server. Listens on this computer only.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import * as store from './core/store.mjs';
import { DesignError, OPS } from './core/ops.mjs';

const PORT = Number(process.env.MAULSTICK_PORT || 4848), here = path.dirname(fileURLToPath(import.meta.url));
const ckDir = path.dirname(createRequire(import.meta.url).resolve('canvaskit-wasm/bin/full/canvaskit.js'));
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ttf': 'font/ttf', '.otf': 'font/otf' };
const STATIC = { '/': 'editor/index.html', '/app.mjs': 'editor/app.mjs', '/style.css': 'editor/style.css', '/render.mjs': 'core/render.mjs', '/layout.mjs': 'core/layout.mjs' };

const body = (q, max) => new Promise((ok, no) => { const c = []; let n = 0; q.on('data', b => { n += b.length; if (n > max) { no(new DesignError('That file is too large')); q.destroy(); } else c.push(b); }); q.on('end', () => ok(Buffer.concat(c))); q.on('error', no); });

export function start() {
  const hosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  const server = http.createServer(async (q, s) => {
    const json = (o, code = 200) => { s.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); s.end(JSON.stringify(o)); };
    const send = f => { s.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); fs.createReadStream(f).pipe(s); };
    try {
      // Refuse other sites: the address must be ours, and changes need a header that browsers will not send across sites.
      if (!hosts.has(q.headers.host)) return json({ error: 'Not allowed' }, 403);
      if (q.method !== 'GET' && q.headers['x-maulstick'] !== '1') return json({ error: 'Not allowed' }, 403);
      const u = new URL(q.url, 'http://x'), parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
      if (q.method === 'GET') {
        if (STATIC[u.pathname]) return send(path.join(here, STATIC[u.pathname]));
        if (parts[0] === 'ck' && ['canvaskit.js', 'canvaskit.wasm'].includes(parts[1])) return send(path.join(ckDir, parts[1]));
        if (u.pathname === '/favicon.ico') { s.writeHead(204); return s.end(); }
        if (parts[0] === 'ping') return json({ app: 'maulstick' });
        if (parts[0] === 'designs') return json(store.all());
        if (parts[0] === 'design') return json(store.load(parts[1]));
        if (parts[0] === 'file') {
          const root = store.dir(parts[1]), f = path.resolve(root, parts.slice(2).join('/'));
          if (!/^(assets|fonts)\//.test(path.relative(root, f)) || !fs.existsSync(f)) return json({ error: 'No such file' }, 404);
          return send(f);
        }
        if (parts[0] === 'export') {
          const r = await store.render(parts[1], { scale: store.load(parts[1]).kind === 'screen' ? 2 : 1 }), b = r.encode(); r.free();
          s.writeHead(200, { 'Content-Type': 'image/png', 'Content-Disposition': `attachment; filename="${store.slug(parts[1])}.png"` }); return s.end(b);
        }
        if (parts[0] === 'events') {
          store.load(parts[1]);
          s.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); s.write(': hello\n\n');
          let last = 0, t;
          const w = fs.watch(store.dir(parts[1]), () => { clearTimeout(t); t = setTimeout(() => { try { const r = store.load(parts[1]).rev; if (r !== last) { last = r; s.write(`data: ${r}\n\n`); } } catch {} }, 30); });
          const beat = setInterval(() => s.write(': beat\n\n'), 25000);
          q.on('close', () => { w.close(); clearInterval(beat); clearTimeout(t); }); return;
        }
      } else if (q.method === 'POST') {
        if (parts[0] === 'act') { const { op, args } = JSON.parse(await body(q, 1e6)); if (!OPS[op]) return json({ error: 'Unknown action' }, 400); return json(await store.act(parts[1], op, args)); }
        if (parts[0] === 'undo') { await store.undo(parts[1]); return json({ ok: true }); }
        if (parts[0] === 'upload') return json(await store.addPicture(parts[1], u.searchParams.get('id') || 'picture', await body(q, 60e6)));
      }
      json({ error: 'Not found' }, 404);
    } catch (e) { if (!s.headersSent) json({ error: e instanceof DesignError ? e.message : 'Something broke. See the terminal' }, e instanceof DesignError ? 400 : 500); if (!(e instanceof DesignError)) console.error(e); }
  });
  server.listen(PORT, '127.0.0.1', () => console.log(`Maulstick editor at http://127.0.0.1:${PORT}`));
  return server;
}
const ping = () => fetch(`http://127.0.0.1:${PORT}/ping`).then(r => r.json()).then(j => j.app === 'maulstick').catch(() => false);
export async function ensure(name) {
  if (name) store.load(name);
  if (!await ping()) {
    spawn(process.execPath, [path.join(here, 'cli.mjs'), 'serve'], { detached: true, stdio: 'ignore' }).unref();
    for (let i = 0; i < 40 && !await ping(); i++) await new Promise(r => setTimeout(r, 100));
    if (!await ping()) throw new DesignError(`The editor did not start. Port ${PORT} may be taken; set MAULSTICK_PORT`);
  }
  return `http://127.0.0.1:${PORT}/${name ? '#' + store.slug(name) : ''}`;
}
