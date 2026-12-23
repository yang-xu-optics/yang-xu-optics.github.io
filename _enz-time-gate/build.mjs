#!/usr/bin/env node
// Builds the ENZ Time-Gate Bench:   src/ + assets/  ->  ../enz-time-gate/  (the folder that GitHub Pages serves)
//
//   npm install          once, for three.js and esbuild
//   node build.mjs       or: node build.mjs --watch
import { build, context } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFile, writeFile, rm, mkdir, cp } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = path.join(HERE, 'src'), OUT = path.join(HERE, '..', 'enz-time-gate');
const banner = { js: '/* ENZ Time-Gate Bench. Source: _enz-time-gate/ in the same repository. Contains three.js (https://threejs.org), MIT licence: see three-LICENSE.txt next to this file. */' };

const finish = {
  name: 'finish', setup(b) {
    b.onEnd(async r => {
      if (r.errors.length) return; await mkdir(path.join(OUT, 'app'), { recursive: true });
      const h = createHash('sha256'); for (const f of r.outputFiles) h.update(f.contents); const v = h.digest('hex').slice(0, 10);
      for (const f of r.outputFiles) await writeFile(path.join(OUT, 'app', path.basename(f.path)), path.basename(f.path) === 'main.js' ? f.text.replaceAll('%BUILD%', v) : f.contents);
      const html = (await readFile(path.join(SRC, 'index.html'), 'utf8')).replaceAll('%BUILD%', v); await writeFile(path.join(OUT, 'index.html'), html);
      await rm(path.join(OUT, 'assets'), { recursive: true, force: true }); await cp(path.join(HERE, 'assets'), path.join(OUT, 'assets'), { recursive: true });
      await cp(path.join(HERE, 'node_modules', 'three', 'LICENSE'), path.join(OUT, 'app', 'three-LICENSE.txt'));
      console.log(`built ${v}: ` + r.outputFiles.map(f => `${path.basename(f.path)} ${(f.contents.length / 1024).toFixed(0)} kB`).join(', '));
    });
  }
};
const opts = { entryPoints: { main: path.join(SRC, 'main.js'), worker: path.join(SRC, 'worker.js'), app: path.join(SRC, 'app.css') }, bundle: true, format: 'esm', target: 'es2021', minify: !process.argv.includes('--debug'), outdir: path.join(OUT, 'app'), write: false, banner, legalComments: 'none', logLevel: 'info', loader: { '.svg': 'dataurl' }, plugins: [finish] };
if (process.argv.includes('--watch')) { const c = await context(opts); await c.watch(); } else await build(opts);
