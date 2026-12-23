# Tool choices

| Need | Choice | Why |
|---|---|---|
| Rendering | Three.js with React Three Fiber and Drei, WebGL 2 | The effects used here (N8AO, bloom through `postprocessing`) run on WebGL. Three is pinned to 0.187 because `postprocessing` does not yet accept 0.188 |
| Motion | GSAP for joints and camera changes, `AnimationMixer` for clips in the file | Joints need interruptible tweens to any value; clips are baked |
| State | Zustand | The scene subscribes without re-rendering React |
| Geometry compression | Meshopt | Decodes fast and compresses animation too. Draco files load as well |
| Textures | KTX2: UASTC for normals, ETC1S for colour | Stays compressed in GPU memory |
| Authoring | Blender through `bpy` | Repeatable scripts with exact pivots |
| Commands | Offline parser first, then Claude with structured output | Common commands are instant and free; every answer is checked against the registry |

## Generating models

| Route | Result | Moving parts |
|---|---|---|
| Claude blueprint | Clean, stylised, built from parametric shapes | Yes, with real hinges, axles and lamps |
| [Tripo](https://developers.tripo3d.com/en/docs/generation-text-to-model/p.md) | Realistic textured mesh | Separate parts through [segmentation](https://developers.tripo3d.com/en/docs/mesh-segment.md), but no hinges |
| [Meshy](https://docs.meshy.ai/api/text-to-3d.md) | Realistic textured mesh | None: one fused piece |

Of the two paid mesh services Tripo fits this project better, because separate parts are what the interaction system works with. Neither says where a hinge is, so a realistic generated car will not open its doors until someone sets the pivots.
