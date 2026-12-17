#!/usr/bin/env node
import { TOOLS, call } from './core/tools.mjs';
import { DesignError } from './core/ops.mjs';

const [cmd, ...rest] = process.argv.slice(2);
const help = name => {
  if (name === 'open') return 'Start the editor if needed and print its address. It does not open a window\n\nmaulstick open DESIGN';
  if (name && TOOLS[name]) { const t = TOOLS[name]; return `${t.help}\n\nmaulstick ${name}${t.args.design ? ' DESIGN' : ''} [options]\n` + Object.entries(t.args).filter(([k]) => k !== 'design').map(([k, a]) => `  --${k.padEnd(12)} ${a.help}${t.need?.includes(k) ? ' (needed, and works without writing its name)' : ''}`).join('\n'); }
  return `Maulstick, a design canvas agents and people share\n\n${Object.entries(TOOLS).map(([k, t]) => `  ${k.padEnd(10)} ${t.help.split('. ')[0]}`).join('\n')}\n  open       Show the editor address for a design\n  mcp        Run as an agent server\n\nmaulstick help ACTION shows its options`;
};
try {
  if (!cmd || cmd === 'help' || cmd === '--help') console.log(help(rest[0]));
  else if (cmd === 'mcp') (await import('./mcp.mjs')).serve();
  else if (cmd === 'serve') (await import('./server.mjs')).start();
  else if (cmd === 'open') console.log(await (await import('./server.mjs')).ensure(rest[0]));
  else {
    const t = TOOLS[cmd]; if (!t) throw new DesignError(`No action "${cmd}". Run maulstick help`);
    if (rest.includes('--help')) { console.log(help(cmd)); process.exit(0); }
    const args = {}, loose = [];
    for (let i = 0; i < rest.length; i++) {
      const s = rest[i];
      if (!s.startsWith('--')) { loose.push(s); continue; }
      let [k, ...v] = s.slice(2).split('='); k = k.replace(/-/g, '_');
      if (v.length) args[k] = v.join('=');
      else if (t.args[k]?.type === 'boolean' && !['true', 'false'].includes(rest[i + 1])) args[k] = true;
      else { if (rest[i + 1] === undefined) throw new DesignError(`--${k} needs a value`); args[k] = rest[++i]; }
    }
    for (const k of ['design', ...(t.need || []).filter(k => k !== 'design')]) if (loose.length && t.args[k] && args[k] === undefined) args[k] = loose.shift();
    if (loose.length) throw new DesignError(`Did not understand "${loose[0]}". Run maulstick help ${cmd}`);
    console.log((await call(cmd, args)).text);
  }
} catch (e) { console.error(e instanceof DesignError ? e.message : e.stack); process.exitCode = 1; }
