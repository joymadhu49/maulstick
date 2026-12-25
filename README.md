<h1 align="center">Maulstick</h1>

<p align="center">
  A design canvas that you and your AI agent share.<br>
  Ask Claude Code or Codex for an app screen or a poster, then open the same board and move things yourself.
</p>

<p align="center">
  <img src="docs/editor.jpg" width="860" alt="The Maulstick editor with a poster open, its layers on the left and text settings on the right">
</p>

Agents asked for a design usually write SVG or HTML, and it looks like it. Maulstick gives them a real canvas instead. The agent decides the idea, has pictures made, and arranges them with type. You get layers you can edit and a PNG you can use.

## What you can make

| App screens | Posters, covers and banners |
| :---: | :---: |
| <img src="docs/screen.png" height="460" alt="A reading app screen for iPhone"> | <img src="docs/poster.jpg" height="460" alt="A night market poster in a linocut style"> |
| Rows and columns that arrange themselves, Apple symbols and fonts | Generated pictures, cutouts, Google Fonts, blending and grain |

## Install

You need a Mac with macOS 14 or later, [Node.js](https://nodejs.org) 22 or later, and Apple's command line tools (`xcode-select --install`).

```sh
git clone https://github.com/joymadhu49/maulstick.git
cd maulstick
npm install
npm run setup    # builds the two small Mac helpers, for symbols and cutouts
npm link         # adds the maulstick command
```

Keep the folder where it is, because the command runs from it.

## Try it

This builds the reading app screen above and prints an address to open in your browser.

```sh
maulstick new reading --size iphone-app
maulstick build reading --outline examples/reading.json
maulstick open reading
```

Click a layer to change it, drag a picture file onto the board to add it, and press **Export PNG** when you are done.

## Use it with your agent

Link the skill once. It teaches the agent how to art direct, not only which commands exist. Run this from the `maulstick` folder.

**Claude Code**

```sh
mkdir -p ~/.claude/skills && ln -s "$PWD/skill" ~/.claude/skills/maulstick
```

**Codex**

```sh
mkdir -p ~/.agents/skills && ln -s "$PWD/skill" ~/.agents/skills/maulstick
```

Start a new session and ask in your own words:

> Design a home screen for a plant watering app. Two plants need water today.

> Here is a screenshot of my settings page. Make a better version.

> Make a poster for a Thursday night food market in Old Dhaka.

The agent works on the board, looks at the result, fixes what is wrong and gives you the address. You can move things while it works.

**Agents without a shell** can use Maulstick as an MCP server. The command is `maulstick mcp`. For example, in Claude Code: `claude mcp add maulstick -- maulstick mcp`.

## Generated pictures

`maulstick art` makes pictures through the [Codex CLI](https://github.com/openai/codex), using the account you are signed in to there. No API key is needed, and it counts toward your Codex usage.

Without Codex, everything else still works. Bring in your own pictures with `maulstick import DESIGN FILE`, or drop them on the board.

## Commands

| To do this | Use |
| --- | --- |
| Start, copy or list designs | `new` `fork` `list` |
| Build an app screen from an outline | `build` |
| Add things to the board | `type` `place` `shape` `icon` |
| Get pictures ready | `art` `import` `cutout` `colours` |
| Change things | `edit` `order` `align` `duplicate` `remove` `undo` |
| See it, and get faults such as low contrast or clipped words | `look` |
| Compare designs side by side | `sheet` |
| Edit by hand | `open` |
| Save the result as PNG, JPG or WebP | `export` |

`maulstick help` lists every command, and `maulstick help type` shows the options for one. The outline format for app screens is in [skill/references/screens.md](skill/references/screens.md).

## Your files and privacy

- Designs are plain folders in `~/Maulstick`. Set `MAULSTICK_HOME` to keep them somewhere else.
- The editor listens only on your own computer, at port 4848. Set `MAULSTICK_PORT` to change it.
- Cutouts are made on your Mac with Apple Vision.
- Two things use the internet: `art` sends your description, the art direction and any reference pictures to OpenAI through Codex, and new fonts are downloaded from Google Fonts.

## If something goes wrong

| You see | Do this |
| --- | --- |
| The symbol helper or cutout helper is missing | Run `npm run setup` in the `maulstick` folder |
| Codex is not installed here | Install Codex and sign in, or use `import` with your own picture |
| Port 4848 may be taken | Run `MAULSTICK_PORT=4900 maulstick open NAME` |
| `maulstick: command not found` | Run `npm link` again in the `maulstick` folder |

## Working on Maulstick

`npm test` runs the tests. They download a font the first time, so they need the internet.

`core/ops.mjs` holds every design action, and the command line, the MCP server and the editor all read from it. `core/render.mjs` draws with Skia for both the editor and exports, so what you see is what you save.
