---
name: maulstick
description: Design app screens and pictures by composing on a real canvas, never by drawing with code. Use this whenever someone wants an app, page, window, dashboard or screen designed or redesigned, shares a screenshot and asks for a better version, or asks for a mockup, concept, UI or UX direction before building. Also use it for a poster, cover, social post, banner, thumbnail, icon artwork, flyer, ad or key visual, and when someone says "design this", "make a better design of this page", "be the designer", "stop using code to draw", or dislikes SVG, HTML or CSS looking graphics. Works for any agent that can run a shell command. Use it ahead of other design skills when the result is a design to look at and approve. Do not use it for writing the app's code or for charts of data.
---

# Maulstick

Maulstick is a design canvas you share with the person. You decide the idea, have pictures made, then compose them with type on a board. They can open the same board and move things while you work.

Run it as `maulstick ACTION DESIGN --option value`. `maulstick help` lists the actions and `maulstick help ACTION` shows the options, so check there instead of guessing. If your session has maulstick tools instead of a shell, the names and options are the same.

## Pick the path

- **An app, page or screen**: read `references/screens.md` now and follow it, then come back for "Look, then change something" and "Hand over". Screens are made of frames, text and Apple symbols, and lay themselves out.
- **A picture with type** such as a poster, cover or banner: carry on below.

## Why there is no code here

Subjects drawn with SVG paths, CSS or canvas scripts come out as circles and gradients pretending to be things. The line has no hand in it. So split the work the way a studio does:

- **Pictures come from `art`**: anything with a subject, a texture or a hand in it.
- **Composition comes from you**: scale, crop, position, type, colour, what to leave out.
- **`shape` is only for fields of colour, rules, frames and shading.** If you are stacking shapes to suggest an object, stop and use `art`.

The outline for a screen is a description of what goes where, not code. Do not write SVG, HTML, CSS or an image script at any point, including to patch something at the end. If the canvas cannot do it, say so.

## How to work

### 1. Find the idea before opening a board

Answer these in a line each. Ask the person only if a wrong guess would waste the work, such as a missing date or name.

- What must someone understand in two seconds?
- What is true about this subject that is not true of its neighbours? A tea brand and a coffee brand should not be able to swap posters.
- What is the one picture? Prefer a specific moment, object or viewpoint to a symbol. "A bass player bent over at the end of the night" beats "jazz".
- What would everyone else do? Put that in `--avoid`.

Use real words from the brief. Do not invent dates, prices, quotes, awards or logos. If a fact is missing, leave it out and say so.

### 2. Start the board and write the direction

```
maulstick new last-set --size poster --background '#efd9b4'
maulstick brief last-set --idea '...' --medium 'gouache on rough paper, dry brush edges' --mood '...' --light '...' --palette 'brick #b5402a, ink #1d2430, ochre #d99a2b' --avoid '...'
```

Medium, mood, light, palette and avoid are added to every picture you ask for, which is what makes a set look like one hand made it. Choose a medium that belongs to the subject. Three or four colours with jobs are enough.

### 3. Have the picture made

```
maulstick art last-set 'A double bass player bent over the instrument, seen from slightly above, cropped close so the bass leaves the bottom. Top third empty paper' --id bass --shape 'portrait 2:3'
```

Describe what a photographer or painter would need: subject, action, viewpoint, crop, and **where the empty space for type is**. Match the shape to the board. Leave words out of pictures, since type belongs on the board where it stays sharp and editable.

It takes about a minute. **Open the returned file and look at it.** Check hands, faces, object logic and whether the empty space is really there. If it is wrong, change the description and make it again; do not design around a bad picture. To adjust one, pass it back: `--from bass`. To put type behind a subject, add `--cutout`. Pictures come back around 1500 px on the long side, so for large print say that the picture will look a little soft.

### 4. Compose

Place the picture, then set the type, largest first.

```
maulstick place last-set bass --id player
maulstick type last-set 'Last\nSet' --id title --font 'Young Serif' --fill_width --leading 0.85 --tracking -0.02 --color '#1d2430' --y top
maulstick type last-set 'Fridays, from eleven' --id when --font 'Instrument Sans' --weight 500 --size 44 --color '#1d2430' --x left --y bottom
```

What makes it look designed:

- **One thing leads.** The biggest element should be several times the next, not slightly bigger.
- **Crop with nerve.** A subject running off the edge has more presence than one floating in the middle.
- **Pick an alignment and hold it.** A shared left edge does more than centring everything.
- **Let type and picture touch.** Type behind a shoulder (cutout above, text below it with `order`), a picture inside letters (`--inside title`), or words sitting in space the picture left for them.
- **Choose type for its voice.** Any Google Fonts family works. Two families at most. Tighten large type (`--tracking -0.03 --leading 0.9`) and leave small type alone.
- **Take colours from the picture** so the type feels printed with it. `maulstick colours last-set --asset bass` lists its real colours and `--at 'x y'` reads one spot. If the board shows beside a picture, match it this way instead of guessing.
- **Leave space empty on purpose.** Do not fill a corner because it is free.

Things that make work look machine made: purple to blue gradients, glows, glass panels, a pill label above the headline, rows of small icons, everything centred, a dark fade over a photo to rescue the text, fake badges. Put type where the picture is already quiet instead of adding a fade.

`maulstick board NAME --grain 0.2` ties picture and type to one surface. Use it when the medium suits it.

### 5. Look, then change something

```
maulstick look last-set
```

Open the picture it returns, every time. You cannot judge a design from its numbers. It also measures faults such as low contrast and clipped words: clear everything marked Fix, and treat Look at as a question.

Then judge it yourself:

1. Squint. Is there one clear leader, then a second?
2. Cover the words. Does the picture alone say the idea?
3. Could a competitor use this unchanged? If so, the idea is too general; go back to step 1.
4. What can go? Remove it and look again.
5. Zoom into the type and any join with `--region 'x y w h'`.

Expect two to four rounds. Stop when a change makes it different rather than better.

### 6. Hand over

```
maulstick export last-set --file ~/Desktop/last-set.png
maulstick open last-set
```

`open` prints an address. Give it to the person along with the exported file, and say in a sentence or two what the idea is. Do not open their browser for them. Mention anything you left out because the brief did not say.

## When the person wants options

Make directions that differ in idea, not in colour: another subject, another medium, another scale. Build each as its own design (`new`, or `fork` to keep the parts), then `maulstick sheet --designs a,b,c` shows them side by side. Recommend one.

## When they ask for changes

Run `state` first, because they may have moved things by hand. Keep what they moved. Change only what they asked for with `edit`. `undo` steps back.

## If art does not work

`art` uses the Codex login on this computer. If it reports that Codex is missing or out of allowance, use any image tool your session has and bring the file in with `maulstick import NAME FILE`. If there is none, say so and offer a design built on type alone, which can be excellent. Never fall back to drawing the picture with code. Real public figures are usually refused, so ask the person for a photo to import.
