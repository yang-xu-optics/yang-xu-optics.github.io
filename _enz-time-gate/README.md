# ENZ Time-Gate Bench

Source of the interactive 3D model at <https://yang-xu-optics.github.io/tools/enz-time-gate/>. It explains two papers:

1. Y. Xu†, S. Choudhary† et al., “Epsilon-near-zero time-gate for high-fidelity spatial information transfer
   through dynamic scattering media”, Nature Communications 17, 5674 (2026),
   <https://doi.org/10.1038/s41467-026-71039-1>
2. H. Zhang†, Y. Xu† et al., “Hybrid deep reconstruction for vignetting-free upconversion imaging through scattering
   in epsilon-near-zero materials”, Light: Science & Applications 15, 327 (2026),
   <https://doi.org/10.1038/s41377-026-02375-6>

## Build

```
npm install        # three.js and esbuild
node build.mjs     # writes ../enz-time-gate/, the folder that the site serves; add --debug for readable code
```

Commit both folders. The page has no other dependency at run time than the web fonts.

## What is where

- `src/main.js` — start, views, clock; `src/views.js` — the eight views and all their text
- `src/data.js` — numbers of the two papers (tables, and curves read from the published figures)
- `src/optics.js`, `src/worker.js` — the wave model: object, scatterer, gate, conversion, two cameras. It runs in a worker
- `src/net.js`, `assets/toy-unet.*` — the small network of “DeepTimeGate” and “Try it”; `training/` holds the script that made it
- `src/gfx/` — the 3D scene; `src/charts.js`, `src/ui.js` — charts and panel

Address options: `?view=bench|how|gate|image|twist|move|net|try`, `&step=1…7` (with `how`), `&quality=low`, `&motion=off`, `&labels=off`.

## When you change a shader

GLSL leaves some results open: `pow` of a negative number, `smoothstep` with its edges the wrong way round, `normalize`
of a vector without length. Software renderers return something harmless. Real graphics cards may return “not a number”,
and the glow spreads one such pixel over the whole window: the picture flickers. Values from the vertex shader can lie
slightly outside of their range at the edge of a triangle, so clamp them first. `finite()` in `src/gfx/stage.js` is only
the safety net.

## Measured and modelled

Charts and numbers marked “measured” come from the papers. Everything marked “model” is computed in the browser by a
simplified wave model whose scatterers were tuned to the picture quality in the papers. The small network has 97 thousand
parameters and was trained only on pictures of that model. It is not the network of paper 2.

## Licences

- `assets/fig/p1f*.webp`: figures of paper 1, CC BY-NC-ND 4.0. **Show them only whole and unchanged**, with the credit and
  the licence link that the page puts under each. No crops, no recolouring, no commercial use.
- `assets/fig/p2f*.webp`, `assets/recon.webp`: figures of paper 2 and crops of its Fig. 5, CC BY 4.0. Crops are allowed with credit
  and the remark that they are cropped.
- three.js: MIT licence, copied to `enz-time-gate/app/three-LICENSE.txt` by the build.
