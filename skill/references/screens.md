# Designing app screens

A screen is frames inside frames. Frames lay out what they hold, so you describe the arrangement and never work out coordinates. Write the outline to a JSON file and build it in one step:

```
maulstick new notes-home --size mac-app --background none
maulstick build notes-home --outline /path/screen.json
maulstick look notes-home
maulstick build notes-home --outline /path/screen.json --replace window   # after changing the outline
maulstick edit notes-home title --text 'Today'                            # for a small change
```

Sizes are in points: `mac-app` 1320x860, `iphone-app` 402x874, `ipad-app`, `web-page`, or any WIDTHxHEIGHT. Exports come out at double size.

## Outline

```json
{
  "tokens": { "ink": "#f2f6fa", "muted": "#a6b3c0", "accent": "#76e1e0" },
  "parts": {
    "row": {
      "defaults": { "c": "$ink", "badge": "" },
      "node": { "row": 1, "w": "fill", "h": 36, "pad": "0 12", "gap": 12, "items": [
        { "icon": "$icon", "size": 15, "w": 20, "color": "$c" },
        { "text": "$label", "w": "fill", "size": 13, "weight": 500, "color": "$c" },
        { "text": "$badge", "when": "$badge", "size": 12, "color": "$muted" }
      ] }
    }
  },
  "screen": { "row": 1, "id": "window", "w": 1320, "h": 860, "radius": 16, "clip": true, "fill": "#0c1016", "items": [
    { "column": 1, "id": "sidebar", "w": 232, "h": "fill", "pad": 8, "gap": 4, "items": [
      { "use": "row", "with": { "icon": "tray", "label": "Inbox", "badge": "4", "c": "$accent" } },
      { "use": "row", "with": { "icon": "archivebox", "label": "Archive" } }
    ] },
    { "column": 1, "id": "main", "w": "fill", "h": "fill", "pad": "24", "gap": 16, "items": [] }
  ] }
}
```

Each item starts with one of these:

| Item | What it is |
| --- | --- |
| `row`, `column` | A frame that sets its items along or down. `gap`, `pad`, `align` (across), `justify` (along, including `between`) |
| `free` | A frame whose items sit at their own `at` |
| `text` | Words. `size`, `weight`, `color`, `leading`, `tracking`, `lines` to cut long text |
| `icon` | An SF Symbol by name. Give it a `w` so a column of icons lines up |
| `image` | A picture already in the design, by id |
| `block` | A plain rectangle, or `"shape": "ellipse"`. Rules, dots, bars |
| `use` | A part, with its values in `with` |

- **Size**: a number, `"fill"` to take the space left, or `"hug"` to fit the contents. Frames and text hug unless told otherwise. An empty frame with `"w": "fill"` or `"h": "fill"` pushes the rest apart.
- **Leaving the flow**: `"at": "right top"` or `"at": "12 -12"`. Negative counts from the far edge.
- **Surface**: `fill`, `stroke` ("1 #ffffff1c" or "1 linear 140 #ffffff38 #ffffff0e"), `radius`, `shadow`, `glass` to blur what is behind, `clip`.
- **Fonts**: `SF Pro` is the default, with `SF Pro Rounded`, `SF Mono` and `New York` on a Mac, and any Google Fonts family.
- **`when`** drops an item when its value is empty.
- `pad` takes one number for all sides, two for "top-and-bottom left-and-right", or four for "top right bottom left". Not three.
- Negative padding such as `"pad": "0 -14"` lets a highlight reach past the column while its words stay aligned.
- Give an `id` to anything you will want to edit later.

## Redesigning a screen that exists

1. **Learn what it does before how it looks.** Read the source if it is there: every control, every state, the limits, the real colours, icons and wording. A redesign that drops a control or invents a feature is not usable. Do not change the app's code unless asked.
2. **Find what the screen is for**, in a sentence, then look at what takes the most room. When those differ, that is the redesign. Colour and corner radius are rarely the problem.
3. **Keep what belongs to the rest of the app**: its sidebar, toolbar, type and palette. A page that looks like another product is worse, however handsome.
4. **Use real content** of believable length, including one long item. Never lorem ipsum. Take pictures the app would show from the app itself.
5. **Design the states**, at least full and empty. Copy the design with `fork` and rebuild.
6. List what moved, what was added that needs building, and anything removed.

## What makes a screen good

- One primary button. The accent colour marks that and where you are, nothing else.
- Put a control beside the thing it changes.
- Group with space first, then a hairline, then a box. Boxes inside boxes mean the spacing is not working.
- Share a few left and right edges across the whole screen, and line the bottom of neighbouring columns up.
- Body 13 to 15 points on a Mac, 17 on an iPhone. Nothing under 11. Rows at least 28 high on a Mac, touch targets at least 44 on a phone.
- Labels say what happens: "Approve and plan shots", not "Continue".
- Show the selected item in full. Cut only the ones that are not in use.
- Keep notices about sending data or spending money, next to the button that does it.
