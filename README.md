# Maulstick

A design canvas that agents and people share. Agents decide the idea, have pictures made, and compose them with type. No drawing with code.

- `maulstick help` lists the actions. `maulstick open NAME` prints the editor address. `maulstick mcp` runs it as an agent server.
- Designs are plain folders in `~/Maulstick`.
- `core/ops.mjs` holds every design action, and the command line, agent server and editor all read it. `core/render.mjs` draws with Skia for both the editor and exports.
- `skill/SKILL.md` teaches agents to art direct. It is linked into the Claude Code, Codex and Hermes skill folders.
- Pictures come from the Codex login on this computer. Cutouts use Apple Vision, offline.

Set up: `corepack pnpm install`, then `swiftc -O native/cutout.swift -o native/cutout`. Test: `node --test test/`.
