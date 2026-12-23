# Edited copy: “Programmable on-chip nonlinear photonics: interactive 3D”

This folder is the source of the page at `/private/` of yang-xu-optics.github.io. The page is unlisted
(no link from the site, not in the sitemap, `noindex`) but opens for anyone who has its address; until
21 December 2026 it was stored encrypted behind a passphrase. `build.mjs` turns this folder into the
files the site serves, which are committed in `private/app/`.

## Where it comes from

- Original page: “Programmable on-chip nonlinear photonics: interactive 3D”, made by Ryotatsu Yanagimoto.
  Live at https://yanagimotor.github.io/programmable-nlo-3d/ ; source at
  https://github.com/yanagimotor/programmable-nlo-3d
- Copied from commit `030eb2b838f5969c8a1122606b1b247266c80562` (2026-10-20,
  “Link to the author's homepage; keep the beam splitter's label in view”).
- `upstream/` holds the files of that commit's `docs/` folder that the live page uses, byte for byte:
  `index.html`, `css/`, `js-8a5a943e/`, `data-1b6df661/`, plus the repository's `README.md`. Left out: the
  superseded `js-9976ff1e/`, `.nojekyll`, `serve.py`, `View-locally.bat`.
- `upstream/vendor/three-0.186.1/` holds three.js r186. Its files come from the npm package `three@0.186.1`,
  not from the original's `docs/` folder: the 14 scripts that the page loads, in the package's folder
  structure, and the package's `LICENSE`.
- The page shows the experiments of R. Yanagimoto et al., “Programmable on-chip nonlinear photonics”,
  Nature 649, 330–337 (2026), https://doi.org/10.1038/s41586-025-09620-9 .

## Rights

- The original repository states no licence for the page's own code and text. Showing this copy on a
  public address is the site owner's decision (21 December 2026); the author's agreement is the owner's
  to arrange.
- The paper's data panels in `upstream/data-1b6df661/paper/` are published under CC BY 4.0 (see the
  original README).
- `upstream/vendor/three-0.186.1/` is three.js r186, MIT licence (its `LICENSE` file is kept).

## What was changed

All changes are made by `build.mjs`, which reads `upstream/` and never edits it:

1. **Japanese → Simplified Chinese.** The Japanese text table in `i18n.js` is replaced by `zh.js`
   (an unofficial translation from the English, with the Japanese as a cross-check). The language button
   reads “中文”, `?lang=zh` opens the page in Chinese, kiosk mode defaults to Chinese, and the start-up
   and error messages that were bilingual English/Japanese are English/Chinese.
2. **Chinese typography.** The font lists name Simplified Chinese fonts instead of Japanese ones
   (`app.css`, `plots.js`), the page language is set to `zh-Hans`, and the CSS rules that applied to
   Japanese apply to Chinese.
3. **A footer line** saying that this is a copy with edits and that the Chinese is unofficial. The
   citation and the “Made by Ryotatsu Yanagimoto” line are kept.
4. **The notice for a page opened as a file** pointed to the original's `View-locally.bat`, which is not
   part of this copy; it now points to this file.
5. **A hook for an embedding page.** `data.js` looks its files up in `window.__VAULT__.assets` first, and
   the URL options (`?lang=`, `?mode=`, …) are read from `window.__VAULT__.query` when it is set. This is
   left over from the time the page was decrypted in the browser; `__VAULT__` is now always `null`, so
   both fall back to the original behaviour.
6. **One file.** For `dist/` the scripts (with three.js) are bundled by esbuild and inlined, together with
   the stylesheet, into a single `index.html`. Nothing else in the code is altered.
7. **The quantum-light view no longer says “proposed”** (the site owner's edit, 19 December 2026; the
   author of the original page did not make or review it). The original marks this view, in both
   languages, as proposed and not yet demonstrated. Taken out, in English (`QUANTUM_EN` in `build.mjs`)
   and in Chinese (`zh.js`):
   - “(proposed)” after the view's name and after the names of its six components (780 nm pump laser,
     pump-blocking filter, wavelength splitter, single-photon detectors A and B, coincidence counter);
   - the banner “PROPOSED · analysed in the Supplementary Information, not yet demonstrated”, which now
     reads “Simulation · analysed in the Supplementary Information” and looks like the banners of the
     other simulated views instead of a dashed box;
   - “Proposed, not yet demonstrated.” at the start of the note under the plot;
   - “proposed” and “not built yet” in the pump laser's description;
   - “Not demonstrated:” at the start of the line in the “In the paper” box.

   The set-up, the simulation and every other text of the view are unchanged, including “simulated”,
   “model” and “as a future application”. After this edit the page nowhere says that the quantum-light
   set-up has not been built, so this copy should not be presented as the author's own page.

The site's page adds two things of its own, outside this folder: it passes the options in its address on
to the model (`/private/?lang=zh&mode=colors`), and it remembers the language last used on each device.

## Folders

| Path | What |
| --- | --- |
| `upstream/` | the original files, untouched |
| `zh.js` | the Simplified Chinese text: edit this to change wording |
| `build.mjs` | applies the changes; writes `preview/` and `dist/` |
| `package.json` | names esbuild, the one tool the build needs |
| `dist/` | what the site shows: `index.html` plus the data files (git-ignored; copied to `private/app/`) |
| `preview/` | the changed page as plain files, for trying it locally (git-ignored; the build makes it) |

## Working on it

Needs Node 18 or newer. In this folder:

```bash
npm install                      # once: installs esbuild
node build.mjs                   # writes preview/ and dist/, and checks the translation table
python3 -m http.server 8137 --bind 127.0.0.1 --directory preview    # then open http://127.0.0.1:8137/?lang=zh
```

The build stops if a Chinese entry has a key the English table lacks, placeholders that differ from the
English, or Japanese characters left in it, and it lists entries that are not translated yet. It also
stops if a text in either language says “proposed” or “not yet demonstrated” again (change 7).

Then copy the result to where the site serves it, and commit:

```bash
rm -rf ../private/app && cp -r dist ../private/app
```

To move to a newer version of the original: replace the contents of `upstream/`, update the folder names
at the top of `build.mjs`, and run the build. It stops with a message if a line it patches has changed,
and lists any text entries that are new and still untranslated (those show in English until added to
`zh.js`).
