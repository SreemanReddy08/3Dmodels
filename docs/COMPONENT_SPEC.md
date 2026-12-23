# Component contract

The viewer never guesses what a model can do. It reads the GLB and offers only what the file backs up.

## Metadata

Put a `component` object in a node's glTF `extras`. **The node's origin must sit on the hinge line, axle or slide start.** Axes use glTF space (Y up).

| Field | Meaning |
|---|---|
| `kind`, `label`, `group`, `tags` | What the part is, its name on screen, its panel section and other words people use for it |
| `joint` | `{ type: "hinge" \| "slide" \| "spin", axis: [x,y,z], min, max }`. Degrees for a hinge, metres for a slide |
| `rest` | Joint value when the model opens, such as 108 for a laptop lid |
| `rpm` | Speed of a spinning part |
| `drivenBy` | `{ node, ratio, axis }`: moves with another part, for example gears or road wheels that follow the steering wheel |
| `light` | `{ color, emissive, lamp }`. `lamp` adds a real light: `{ type: "spot" \| "point", intensity, distance, angle, penumbra, dir, offset, color }` |
| `material` | Limits the light to one named material on the part |
| `on`, `blink`, `useMap` | Lit at start, flashes per second, glow with the texture (screens) |
| `clip` | Name of a glTF animation this part belongs to |
| `internal`, `access` | Hidden inside; the cover that reveals the insides |
| `assembly`, `order`, `index` | Take-apart behaviour, floor number, position in a set ("second drawer") |

The scene's `extras.model` holds `{ title, category, front, views }`. A view is `{ position, target, inside }`. Materials with `extras: { editable: true, label }` appear in the Materials tab.

## Files without metadata

`ModelInspector` looks at node names, then checks the geometry before it offers a control:

- a wheel has to be round, and spins about its thin axis;
- a door or lid needs its origin on one of its edges, or it gets no hinge;
- a lamp needs a material of its own that can glow;
- glTF animations and lights in the file are always usable.

A part that fails the check can still be selected, hidden and coloured. It gets no motion control.

## Adding a model

1. Name the parts and set their origins in Blender (`tools/blender/lib.py` has helpers), or write the extras in any other tool.
2. Export to `build/raw/<name>.glb` and run `npm run models:optimize -- <name>`.
3. Add it to `src/data/library.ts`.
