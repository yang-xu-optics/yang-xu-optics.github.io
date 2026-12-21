#!/usr/bin/env node
// Builds the private page from the untouched original in upstream/ (see NOTICE.md):
//
//   upstream/  +  zh.js   ->   preview/   the changed page as plain files, to try locally
//                         ->   dist/      the same page as one index.html plus its data files:
//                                         this is what the site decrypts and shows
//
// Every change is a text replacement that must match exactly the expected number of times, so a new
// version of the original either builds cleanly or stops here with the line that no longer fits.
//
//   npm install        (once, for esbuild)
//   node build.mjs

import { readFile, writeFile, mkdir, rm, cp, symlink, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const UP = path.join(HERE, 'upstream');
const PREVIEW = path.join(HERE, 'preview');
const DIST = path.join(HERE, 'dist');

// folder names of the original's current version
const JS = 'js-8a5a943e';
const DATA = 'data-1b6df661';
const THREE = 'vendor/three-0.186.1';

const FONT_CSS = '"Segoe UI", system-ui, -apple-system, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", "Source Han Sans SC", "Hiragino Sans GB", sans-serif';
const FONT_CANVAS = '"Segoe UI", system-ui, "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", "Noto Sans CJK SC", "Noto Sans SC", sans-serif';
const COPY_NOTE_EN = 'Copy with edits. The Simplified Chinese text is an unofficial translation.';
// The owner's edit of the quantum-light view (NOTICE.md, change 7): it no longer says that its set-up is
// proposed, not yet demonstrated or not yet built.  What it still says is what it shows: a simulation that the
// paper's Supplementary Information analyses.  This is the English; zh.js is written the same way.
// Each line: the entry, the piece of its English text that goes, and what takes its place.
const QUANTUM_EN = [
  ['mode.quantum', ' (proposed)', ''],
  ['badge.quantum', 'PROPOSED · analysed in the Supplementary Information, not yet demonstrated', 'Simulation · analysed in the Supplementary Information'],
  ['quantum.note', 'Proposed, not yet demonstrated. Photon-pair', 'Photon-pair'],
  ['comp.qPump.name', ' (proposed)', ''],
  ['comp.qPump.detail', 'Part of the proposed quantum-light set-up; not built yet.', 'Part of the quantum-light set-up.'],
  ['comp.qFilter.name', ' (proposed)', ''],
  ['comp.dichroic.name', ' (proposed)', ''],
  ['comp.spdA.name', ' (proposed)', ''],
  ['comp.spdB.name', ' (proposed)', ''],
  ['comp.coinc.name', ' (proposed)', ''],
  ['paper.quantum', 'Not demonstrated: the Supplementary', 'The Supplementary'],
];
// the wording that was taken out: the build stops if it is in either text table, so that a newer version of the
// original, or a new entry, cannot bring it back unnoticed
const STATUS_WORDS = { English: /propos|not yet demonstrated|not demonstrated|not built/i, Chinese: /设想|尚未|未演示|未实现|未搭建|提案|拟议/ };
// what the page says when it is opened as a file: the original points to a helper that this copy does not have
const FILE_NOTE_WAS = 'This page has to be opened through a small local web server: double-click “View-locally.bat”, next to the “docs” folder.';
const FILE_NOTE_EN = 'This page has to be opened through a small local web server: see “NOTICE.md”, next to this folder.';
// URL options come from the private page when the widget runs inside it (a blob: page has no query string)
const QUERY = '(window.__VAULT__?.query ?? location.search)';

const fail = msg => { console.error(`build: ${msg}`); process.exit(1); };
const up = rel => readFile(path.join(UP, rel), 'utf8');

// replace `from` by `to` (both taken literally); `from` has to occur exactly `count` times
function swap(text, from, to, where, count = 1) {
  const n = text.split(from).length - 1;
  if (n !== count) fail(`${where}: expected ${count} × ${JSON.stringify(from.length > 90 ? from.slice(0, 90) + '…' : from)}, found ${n}`);
  return text.split(from).join(to);
}

// in the English text table, replace `piece` by `instead` inside the entry `key`; the entry has its own line,
// and the piece has to be in it exactly once
function editEnglish(src, key, piece, instead) {
  const end = src.indexOf('\nconst JA = {'), start = `\n  '${key}': '`;
  if (end < 0) fail('i18n.js: the end of the English table was not found');
  const at = src.indexOf(start);
  if (at < 0 || at > end) fail(`i18n.js: no English entry ${key} on a line of its own`);
  const next = src.indexOf(start, at + 1);
  if (next >= 0 && next < end) fail(`i18n.js: the English entry ${key} is there twice`);
  const stop = src.indexOf('\n', at + 1);
  return src.slice(0, at) + swap(src.slice(at, stop), piece, instead, `i18n.js ${key}`) + src.slice(stop);
}

// ---------------------------------------------------------------------------------- the text tables
// "const NAME = { 'key': 'text', … };" -> its entries, in order.  Values are plain single-quoted strings.
function entries(src, name) {
  const m = new RegExp(`const ${name} = \\{\\n([\\s\\S]*?)\\n\\};\\n`).exec(src);
  if (!m) fail(`text table ${name} not found`);
  const body = m[1], out = [];
  const tok = /\s*(?:\/\/[^\n]*\n)|\s*(?:'([^'\\]*)'|([A-Za-z_$][\w$]*))\s*:\s*'((?:[^'\\\n]|\\.)*)'\s*,?/y;
  let at = 0;
  while (at < body.length) {
    if (/^\s*$/.test(body.slice(at))) break;
    tok.lastIndex = at;
    const t = tok.exec(body);
    if (!t) fail(`text table ${name}: cannot read near ${JSON.stringify(body.slice(at, at + 60))}`);
    at = tok.lastIndex;
    if (t[3] !== undefined) out.push([t[1] ?? t[2], t[3]]);
  }
  return out;
}

function checkTables(en, ja, zh) {
  const problems = [], notes = [];
  const dup = list => list.map(e => e[0]).filter((k, i, a) => a.indexOf(k) !== i);
  for (const [name, list] of [['English', en], ['Chinese', zh]]) {
    const d = dup(list);
    if (d.length) problems.push(`${name} table has repeated keys: ${d.join(', ')}`);
    for (const [k, text] of list) {
      if (STATUS_WORDS[name].test(text)) problems.push(`${k} (${name}) says that something is proposed or not yet demonstrated: see QUANTUM_EN in build.mjs`);
    }
  }
  const E = new Map(en), Z = new Map(zh), J = new Map(ja);
  const missing = [...E.keys()].filter(k => !Z.has(k));
  const extra = [...Z.keys()].filter(k => !E.has(k));
  if (extra.length) problems.push(`Chinese keys that the English table does not have: ${extra.join(', ')}`);
  if (missing.length) notes.push(`not translated yet (shown in English): ${missing.join(', ')}`);
  const notInJa = [...E.keys()].filter(k => !J.has(k)), onlyJa = [...J.keys()].filter(k => !E.has(k));
  if (notInJa.length) notes.push(`English keys the original Japanese table did not have: ${notInJa.join(', ')}`);
  if (onlyJa.length) notes.push(`keys only in the original Japanese table: ${onlyJa.join(', ')}`);
  const holes = s => (s.match(/\{[a-z]+\}/g) || []).sort().join();
  const same = [];
  for (const [k, z] of Z) {
    if (!E.has(k)) continue;
    const e = E.get(k);
    if (holes(e) !== holes(z)) problems.push(`${k}: placeholders differ (${holes(e) || 'none'} / ${holes(z) || 'none'})`);
    if ((e === '') !== (z === '')) problems.push(`${k}: empty in one table only`);
    if (/[\u3040-\u30ff]/.test(z)) problems.push(`${k}: Japanese kana left in the Chinese text`);
    if (/[\uff61-\uff9f]/.test(z)) problems.push(`${k}: half-width kana in the Chinese text`);
    if (z !== '' && z === e) same.push(k);
  }
  if (same.length) notes.push(`same in both languages (${same.length}): ${same.join(', ')}`);
  return { problems, notes, counts: { en: E.size, ja: J.size, zh: Z.size } };
}

// ---------------------------------------------------------------------------------- patches
async function patched() {
  const out = {};

  // --- text tables
  let i18n = await up(`${JS}/i18n.js`);
  for (const [key, piece, instead] of QUANTUM_EN) i18n = editEnglish(i18n, key, piece, instead);
  const zhFile = await readFile(path.join(HERE, 'zh.js'), 'utf8');
  const zhStart = zhFile.indexOf('const ZH = {');
  if (zhStart < 0) fail('zh.js: "const ZH = {" not found');
  const zhBlock = zhFile.slice(zhStart).trimEnd() + '\n';
  const zhList = entries(zhBlock, 'ZH'), zh = new Map(zhList);
  const check = checkTables(entries(i18n, 'EN').concat([['copy.note', COPY_NOTE_EN]]), entries(i18n, 'JA'), zhList);
  // the two messages that the page also keeps outside its text table come from zh.js as well
  const zhText = key => zh.get(key) || fail(`zh.js: no text for ${key}`);

  i18n = swap(i18n, '// English and Japanese text.  The Japanese is a draft for the authors to edit.',
    '// English and Simplified Chinese text.  The Chinese is an unofficial translation that takes the place of\n// the original page\'s Japanese (see NOTICE.md).', 'i18n.js header');
  i18n = swap(i18n, "  langToggle: '日本語',", "  langToggle: '中文',", 'i18n.js language button');
  i18n = swap(i18n, `  'file.notice': '${FILE_NOTE_WAS}',`, `  'file.notice': '${FILE_NOTE_EN}',`, 'i18n.js file notice');
  i18n = swap(i18n, '\n};\n\nconst JA = {', `\n  'copy.note': '${COPY_NOTE_EN}',\n};\n\nconst JA = {`, 'i18n.js end of the English table');
  const ja = /const JA = \{\n[\s\S]*?\n\};\n/.exec(i18n);
  if (!ja || !i18n.slice(ja.index + ja[0].length).startsWith('\nconst DICTS')) fail('i18n.js: the Japanese table is not where it was');
  i18n = i18n.slice(0, ja.index) + zhBlock + i18n.slice(ja.index + ja[0].length);
  i18n = swap(i18n, 'const DICTS = { en: EN, ja: JA };', 'const DICTS = { en: EN, zh: ZH };', 'i18n.js DICTS');
  i18n = swap(i18n, '  document.documentElement.lang = lang;', "  document.documentElement.lang = lang === 'zh' ? 'zh-Hans' : lang;", 'i18n.js html lang');
  out[`${JS}/i18n.js`] = i18n;

  // --- page logic: Japanese -> Chinese, and the URL options
  let app = await up(`${JS}/app.js`);
  app = swap(app, "const KIOSK_LANG = params.get('lang') === 'en' ? 'en' : 'ja';", "const KIOSK_LANG = params.get('lang') === 'en' ? 'en' : 'zh';", 'app.js kiosk language');
  app = swap(app, "setLang(KIOSK ? KIOSK_LANG : (params.get('lang') === 'ja' ? 'ja' : 'en'));",
    "setLang(KIOSK ? KIOSK_LANG : (/^zh/i.test(params.get('lang') || '') ? 'zh' : 'en'));", 'app.js first language');
  app = swap(app, "setLang(getLang() === 'en' ? 'ja' : 'en');", "setLang(getLang() === 'en' ? 'zh' : 'en');", 'app.js language button');
  app = swap(app, ".join(getLang() === 'ja' ? '' : ' ')", ".join(getLang() === 'zh' ? '' : ' ')", 'app.js note joiner');
  app = swap(app, 'new URLSearchParams(location.search)', `new URLSearchParams${QUERY}`, 'app.js URL options');
  // the quantum-light view gets the same kind of banner as the other simulated views (see QUANTUM_EN)
  app = swap(app, "else if (m === 'quantum') { text = t('badge.quantum'); cls = 'proposed'; }",
    "else if (m === 'quantum') { text = t('badge.quantum'); cls = 'sim'; }", 'app.js banner of the quantum-light view');
  out[`${JS}/app.js`] = app;

  let main = await up(`${JS}/main.js`);
  main = swap(main, "  ja: '3D表示を開始できませんでした。ページを再読み込みしてください。',", `  zh: '${zhText('err.load')}',`, 'main.js message');
  main = swap(main, "const ja = params.get('lang') === 'ja' || (params.has('kiosk') && params.get('lang') !== 'en');",
    "const zh = /^zh/i.test(params.get('lang') || '') || (params.has('kiosk') && params.get('lang') !== 'en');", 'main.js language');
  main = swap(main, 'span.textContent = ja ? `${FAIL.ja}\\n${FAIL.en}` : `${FAIL.en}\\n${FAIL.ja}`;',
    'span.textContent = zh ? `${FAIL.zh}\\n${FAIL.en}` : `${FAIL.en}\\n${FAIL.zh}`;', 'main.js message order');
  main = swap(main, 'new URLSearchParams(location.search)', `new URLSearchParams${QUERY}`, 'main.js URL options');
  out[`${JS}/main.js`] = main;

  let scene = await up(`${JS}/scene.js`);
  scene = swap(scene, 'new URLSearchParams(location.search)', `new URLSearchParams${QUERY}`, 'scene.js URL options');
  out[`${JS}/scene.js`] = scene;

  let plots = await up(`${JS}/plots.js`);
  plots = swap(plots, `const FONT = '"Segoe UI", "Yu Gothic UI", Meiryo, system-ui, sans-serif';`, `const FONT = '${FONT_CANVAS}';`, 'plots.js font');
  // labels on the quantum-light plot: break Chinese between any two characters, also when the label has a space
  plots = swap(plots, "const parts = text.includes(' ') ? text.split(/(\\s+)/) : [...text];",
    "const parts = text.match(/\\s+|[\\u2e80-\\u9fff\\uff00-\\uffef]|[^\\s\\u2e80-\\u9fff\\uff00-\\uffef]+/g) || [];", 'plots.js label wrapping');
  out[`${JS}/plots.js`] = plots;

  // --- data files: inside the private page they are blob URLs, listed by the page under window.__VAULT__.assets
  let data = await up(`${JS}/data.js`);
  data = swap(data, "const url = p => (DATA_VERSION === 'dev' ? `./data/${p}` : `./data-${DATA_VERSION}/${p}`);",
    "const rel = p => (DATA_VERSION === 'dev' ? `data/${p}` : `data-${DATA_VERSION}/${p}`);\n" +
    "// inside the site's private page the files are decrypted in the browser and handed over as blob URLs\n" +
    'const url = p => (window.__VAULT__?.assets?.[rel(p)] ?? `./${rel(p)}`);', 'data.js file URLs');
  if (!data.includes(`export const DATA_VERSION = '${DATA.slice('data-'.length)}';`)) fail(`data.js: DATA_VERSION is not ${DATA}`);
  out[`${JS}/data.js`] = data;

  // --- stylesheet
  let css = await up('css/app.css');
  css = swap(css, '--font: "Segoe UI", "Yu Gothic UI", "Meiryo", system-ui, -apple-system, "Hiragino Sans", sans-serif;', `--font: ${FONT_CSS};`, 'app.css font');
  css = swap(css, 'html[lang="ja"]', 'html[lang^="zh"]', 'app.css language rules', 9);
  // the dashed banner that only the quantum-light view used
  css = swap(css, '.badge.proposed {\n  font-size: 1.1em; font-weight: 650; border: 2px dashed #ffb36b; color: #ffe1c2; background: rgba(30, 19, 10, 0.92);\n}\n',
    '', 'app.css banner of the quantum-light view');
  out['css/app.css'] = css;

  // --- page
  let html = await up('index.html');
  html = swap(html, '<button type="button" id="btn-lang" class="lang">日本語</button>', '<button type="button" id="btn-lang" class="lang">中文</button>', 'index.html language button');
  html = swap(html, "var q = location.search, ja = /lang=ja/.test(q) || (/kiosk/.test(q) && !/lang=en/.test(q));",
    `var q = ${QUERY}, zh = /lang=zh/i.test(q) || (/kiosk/.test(q) && !/lang=en/.test(q));`, 'index.html start-up language');
  html = swap(html, 'function show(en, jp) {', 'function show(en, cn) {', 'index.html show()');
  html = swap(html, "s.textContent = ja ? jp + '\\n' + en : en + '\\n' + jp;", "s.textContent = zh ? cn + '\\n' + en : en + '\\n' + cn;", 'index.html message order');
  html = swap(html, `'${FILE_NOTE_WAS}'`, `'${FILE_NOTE_EN}'`, 'index.html file notice');
  html = swap(html, "'このページはローカルのWebサーバー経由で開く必要があります。「docs」フォルダと同じ場所にある「View-locally.bat」をダブルクリックしてください。'",
    `'${zhText('file.notice')}'`, 'index.html file notice, second language');
  html = swap(html, "'3D表示を開始できませんでした。ページを再読み込みしてください。'", `'${zhText('err.load')}'`, 'index.html start-up failure');
  html = swap(html, 'data-i18n="homepage">Made by Ryotatsu Yanagimoto · yanagimotor.github.io</a></p>\n',
    `data-i18n="homepage">Made by Ryotatsu Yanagimoto · yanagimotor.github.io</a></p>\n      <p data-i18n="copy.note">${COPY_NOTE_EN}</p>\n`, 'index.html footer');
  out['index.html'] = html;

  // nothing Japanese may be left, in text or in language codes
  for (const [rel, text] of Object.entries(out)) {
    if (/[\u3040-\u30ff]/.test(text)) fail(`${rel}: Japanese text left after the changes`);
    if (/'ja'|"ja"|lang=ja|\bFAIL\.ja\b|\bJA\b/.test(text)) fail(`${rel}: a Japanese language code is left after the changes`);
  }
  // nor may the page itself or its stylesheet say "proposed" (the text tables are checked with the translation)
  for (const rel of ['index.html', 'css/app.css']) {
    if (STATUS_WORDS.English.test(out[rel]) || STATUS_WORDS.Chinese.test(out[rel])) fail(`${rel}: says that something is proposed or not yet demonstrated: see QUANTUM_EN in build.mjs`);
  }
  return { files: out, check };
}

// ---------------------------------------------------------------------------------- output
async function walk(dir, base = dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await walk(p, base)); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out.sort();
}

async function writePreview(files) {
  await rm(PREVIEW, { recursive: true, force: true });
  await mkdir(path.join(PREVIEW, JS), { recursive: true });
  await mkdir(path.join(PREVIEW, 'css'), { recursive: true });
  for (const f of await readdir(path.join(UP, JS))) {
    if (!(`${JS}/${f}` in files)) await cp(path.join(UP, JS, f), path.join(PREVIEW, JS, f));
  }
  for (const [rel, text] of Object.entries(files)) await writeFile(path.join(PREVIEW, rel), text);
  await symlink(path.join('..', 'upstream', DATA), path.join(PREVIEW, DATA), 'dir');
  await symlink(path.join('..', 'upstream', 'vendor'), path.join(PREVIEW, 'vendor'), 'dir');
}

async function bundle() {
  let esbuild;
  try { esbuild = await import('esbuild'); } catch { fail('esbuild is not installed: run "npm install" in this folder first'); }
  const three = path.join(UP, THREE);
  const r = await esbuild.build({
    entryPoints: [path.join(PREVIEW, JS, 'main.js')],
    bundle: true, format: 'esm', write: false, target: 'es2022', charset: 'utf8',
    // whitespace and syntax only: names are kept as written
    minifyWhitespace: true, minifySyntax: true, legalComments: 'inline', logLevel: 'warning',
    plugins: [{
      name: 'three-from-upstream',
      setup(b) {
        b.onResolve({ filter: /^three$/ }, () => ({ path: path.join(three, 'build', 'three.module.js') }));
        b.onResolve({ filter: /^three\/addons\// }, a => ({ path: path.join(three, 'examples', 'jsm', a.path.slice('three/addons/'.length)) }));
      },
    }],
  });
  if (r.outputFiles.length !== 1) fail(`the bundle has ${r.outputFiles.length} files, expected 1`);
  const text = r.outputFiles[0].text;
  if (/<\/script|<!--/i.test(text)) fail('the bundle contains "</script" or "<!--" and cannot be inlined as it is');
  if (/^\s*import\s|\bimport\s*\(/m.test(text.replace(/\/\*[\s\S]*?\*\//g, ''))) fail('the bundle still imports something');
  return text;
}

async function writeDist(files, js) {
  const css = files['css/app.css'];
  if (/<\/style/i.test(css)) fail('app.css contains "</style"');
  if (/url\(/i.test(css)) fail('app.css now loads files with url(): add them to the page\'s data files');
  let html = files['index.html'];
  html = swap(html, '<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="robots" content="noindex, nofollow">\n<script>window.__VAULT__ = /*VAULT_ENV*/null;</script>', 'dist: environment');
  const link = /<link rel="stylesheet" href="\.\/css\/app\.css(\?v=[0-9a-f]+)?">/.exec(html);
  if (!link) fail('dist: stylesheet link not found');
  html = swap(html, link[0], `<style>\n${css}</style>`, 'dist: stylesheet');
  const map = /<script type="importmap">[\s\S]*?<\/script>\n/.exec(html);
  if (!map) fail('dist: import map not found');
  html = swap(html, map[0], '', 'dist: import map');
  html = swap(html, `<script type="module" src="./${JS}/main.js"></script>`, `<script type="module">\n${js}</script>`, 'dist: scripts');
  if (/<script[^>]*\ssrc=|<link[^>]*rel="stylesheet"/.test(html)) fail('dist: index.html still loads a script or stylesheet by URL');

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
  await writeFile(path.join(DIST, 'index.html'), html);
  await cp(path.join(UP, DATA), path.join(DIST, DATA), { recursive: true });
  return html.length;
}

const { files, check } = await patched();
if (check.problems.length) fail('the text tables do not fit:\n  - ' + check.problems.join('\n  - '));
await writePreview(files);
const js = await bundle();
const htmlSize = await writeDist(files, js);

const distFiles = await walk(DIST);
let bytes = 0;
for (const f of distFiles) bytes += (await stat(path.join(DIST, f))).size;
const kb = n => `${(n / 1024).toFixed(0)} KB`;
console.log(`text entries: ${check.counts.en} English, ${check.counts.zh} Chinese (the original had ${check.counts.ja} Japanese)`);
for (const n of check.notes) console.log(`  note: ${n}`);
console.log(`preview/  ${(await walk(PREVIEW)).length} files of its own, data and three.js linked from upstream/`);
console.log(`dist/     index.html ${kb(htmlSize)} (scripts ${kb(js.length)}), ${distFiles.length - 1} data files, ${kb(bytes)} in all`);
