// Agent server over stdio. No dependencies beyond the renderer.
import fs from 'node:fs';
import readline from 'node:readline';
import { TOOLS, call } from './core/tools.mjs';
import { DesignError } from './core/ops.mjs';

const send = m => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const tools = Object.entries(TOOLS).map(([name, t]) => ({
  name, description: t.help,
  inputSchema: { type: 'object', properties: Object.fromEntries(Object.entries(t.args).map(([k, a]) => [k, { type: a.type, description: a.help }])), required: t.need || [], additionalProperties: false },
}));
export function serve() {
  readline.createInterface({ input: process.stdin }).on('line', async line => {
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.id === undefined) return;
    if (m.method === 'initialize') return send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'maulstick', version: '0.1.0' }, instructions: 'A design canvas. Decide the direction with brief, make pictures with art, compose with place, type and shape, then look and revise. Read the maulstick skill for how to art direct.' } });
    if (m.method === 'ping') return send({ id: m.id, result: {} });
    if (m.method === 'tools/list') return send({ id: m.id, result: { tools } });
    if (m.method !== 'tools/call') return send({ id: m.id, error: { code: -32601, message: 'Unknown method' } });
    try {
      const o = await call(m.params.name, { ...m.params.arguments });
      const content = [{ type: 'text', text: o.text }];
      if (o.image) content.push({ type: 'image', data: fs.readFileSync(o.image).toString('base64'), mimeType: 'image/png' });
      send({ id: m.id, result: { content } });
    } catch (e) { send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: e instanceof DesignError ? e.message : `Maulstick broke: ${e.stack}` }] } }); }
  });
}
