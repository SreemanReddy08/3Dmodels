# Interactive 3D viewer

A web viewer for articulated 3D models. People type "open the second drawer" or "turn on the building lights", or use controls built from whatever the loaded model really contains.

## Run it

Needs Node 20 or later.

```bash
npm install
cp .env.example .env.local   # optional keys
npm run dev                  # http://localhost:3000
```

`npm test` runs the command, state and blueprint tests. `npm run build && npm start` serves production. `/?model=house` opens a sample directly.

## What each key adds

| Setting | Adds | Without it |
|---|---|---|
| none | Five samples, GLB import, all controls, built-in command parser | |
| `ANTHROPIC_API_KEY` | Free-form commands, and new models with real moving parts | The parser handles commands that name a part |
| `TRIPO_API_KEY` | Realistic textured models, split into selectable parts | Option hidden |
| `MESHY_API_KEY` | Realistic textured models in one piece | Option hidden |

`CLAUDE_MODEL` changes the model (default `claude-opus-5-6`, which requires 30-day data retention; organisations with zero retention can set `claude-opus-5-5`). Requests use Anthropic's server-side fallbacks, so a harmless request that a safety check declines is retried on another model.

## How it works

```
words, buttons, taps
   -> CommandProcessor (offline parser, then Claude if unsure)
   -> Action, checked against the model's registry
   -> store -> InteractionManager, MaterialEditor, AnimationManager, CameraManager
```

| Module | Job |
|---|---|
| `src/components/ModelViewer.tsx` | Canvas, lighting, shadows, effects, picking |
| `src/core/ModelLoader.ts` | GLB with Draco, Meshopt and KTX2; frees GPU memory on change |
| `src/core/ModelInspector.ts` | Builds the registry of parts and what each can do |
| `src/core/InteractionManager.ts` | Hinges, slides, spins, lamps, gears, take-apart |
| `src/core/CommandProcessor.ts`, `language.ts` | Words to actions |
| `src/core/AnimationManager.ts` | glTF clips |
| `src/core/MaterialEditor.ts` | Colour, roughness, x-ray |
| `src/core/CameraManager.ts` | Presets, room views, focus |
| `src/core/PerformanceManager.ts` | Picks a quality level and lowers it if frames drop |
| `src/core/blueprint.ts` | Turns a parametric design into an articulated GLB |
| `src/services`, `src/server` | Generation and language services, separate from interaction |

Nothing is faked: an action the registry can't back up is refused with a message. See [docs/COMPONENT_SPEC.md](docs/COMPONENT_SPEC.md) and [docs/TOOL_CHOICES.md](docs/TOOL_CHOICES.md).

## Models

Python scripts in `tools/blender` build the samples (`pip install bpy`, then `npm run models:build`). `npm run models:optimize` compresses them into a full and a light version.

| Model | Full | Light | Triangles (full / light) |
|---|---|---|---|
| cabinet | 690 KB | 288 KB | 13,206 / 7,795 |
| car | 483 KB | 299 KB | 69,874 / 35,192 |
| gearbox | 244 KB | 152 KB | 27,992 / 13,174 |
| house | 730 KB | 497 KB | 16,952 / 10,198 |
| laptop | 150 KB | 105 KB | 14,600 / 7,804 |

## Before going live

- The rate limiter in `src/server/limit.ts` is in memory. Put a shared store behind it if you run more than one instance.
- The generation routes spend money and have no sign-in. Add authentication before exposing them.
- The Claude, Tripo and Meshy calls follow the current documentation but have not been run against live accounts.
- Frame rates were not measured on physical phones.

## Third-party model

The "Aero concept supercar" sample is adapted from [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept)
by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, based on a public domain model by Unity Fan. It is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), which allows commercial use as long as the credit stays. The viewer
shows that credit under the model's title.

Changed here: working hinges, axles, steering and lamps were added, the lamp pairs were split, glass, paint and wheel materials
were adjusted, and the Khronos and 3D Commerce logos were removed. To rebuild it from the original file:

```bash
node tools/import/supercar.mjs path/to/CarConcept.glb
node tools/optimize/optimize.mjs supercar
```
