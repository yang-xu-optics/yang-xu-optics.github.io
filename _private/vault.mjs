#!/usr/bin/env node
// The private page (/private/) shows one encrypted file, private/vault.bin, that the browser decrypts
// with a passphrase.  This tool makes that file from a working folder and turns it back into one.
// It needs Node 18 or newer and nothing else.
//
//   node _private/vault.mjs unpack      private/vault.bin -> local/private/   (asks for the passphrase)
//   node _private/vault.mjs pack        local/private/ -> private/vault.bin
//   node _private/vault.mjs list        the files inside private/vault.bin
//   node _private/vault.mjs info        what the file says about itself without a passphrase
//   node _private/vault.mjs passphrase  print a new random passphrase
//
//   pack   [folder] [file]  [--new-key] [--allow-weak]
//   unpack [folder] [file]  [--force]
//   list   [file]
//   info   [file]
//
// The passphrase is asked for at the terminal.  For scripts it can come from the environment variable
// VAULT_PASSPHRASE or from the first line of a file: --passphrase-file <path>.  It is never stored.
//
// The working folder (local/ is git-ignored) holds whatever should stay private, and a vault.json:
//   { "serve": "dist",                 folder whose index.html the page shows
//     "title": "…", "eyebrow": "…", "lede": "…", "note": "…",    headings of the page once unlocked
//     "exclude": ["node_modules"] }    names in the working folder that are left out of the file
// Everything else in the folder is packed as it is, so that "unpack" gives back the whole folder.
// The page that is shown (serve/index.html) has to be one self-contained file; the other files under
// serve/ reach it as blob URLs in window.__VAULT__.assets, keyed by their path inside serve/.
//
// Packing again with the same passphrase keeps the key, so browsers that remember it keep working.
// A different passphrase, or --new-key, makes every browser ask again.
//
// File layout (all integers big-endian):
//    0  "PVLT"            4   version (1)       5   key derivation (1 = PBKDF2-HMAC-SHA256)
//    6  reserved, 0       8   iterations, u32  12   salt, 16 bytes
//   28  IV, 12 bytes     40   AES-256-GCM of "private-vault-ok" (16 bytes + 16-byte tag): passphrase check
//   72  IV, 12 bytes     84   AES-256-GCM of gzip(container), tag at the end
//   Bytes 0..28 are authenticated with both ciphertexts.
// Container: "PVC1", u32 length of the index, index as JSON, then the file contents one after another.
//   index = { v: 1, created, files: [[path, n], …], blobs: [[offset, length], …] }   (equal files share a blob)

import { createCipheriv, createDecipheriv, createHash, pbkdf2Sync, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { gzipSync, gunzipSync, constants as zlib } from 'node:zlib';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_FOLDER = path.join(ROOT, 'local', 'private');
const DEFAULT_FILE = path.join(ROOT, 'private', 'vault.bin');

const MAGIC = Buffer.from('PVLT'), BOX = Buffer.from('PVC1'), CHECK = Buffer.from('private-vault-ok');
const VERSION = 1, KDF_PBKDF2_SHA256 = 1, ITERATIONS = 600_000;
const HEAD = 28, CHECK_AT = 28, DATA_AT = 72, BODY_AT = 84, IV = 12, TAG = 16;
const MIN_LENGTH = 12;
const ENV_MARK = '/*VAULT_ENV*/null';
const ALWAYS_SKIPPED = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini', '.git']);
// no i, l, o, 0 or 1: nothing to mix up when typing it on a phone
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

class Problem extends Error {}
const stop = msg => { throw new Problem(msg); };
const kb = n => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);
const shown = p => { const r = path.relative(process.cwd(), p) || '.'; return r.startsWith('..') ? p : r; };

// ------------------------------------------------------------------------------------------ crypto
// the page normalises what is typed in the same way (private/vault.js)
const normalise = pass => pass.normalize('NFKC').trim();
const deriveKey = (pass, salt, iterations) => pbkdf2Sync(Buffer.from(normalise(pass), 'utf8'), salt, iterations, 32, 'sha256');

function seal(key, iv, aad, data) {
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(aad);
  return Buffer.concat([c.update(data), c.final(), c.getAuthTag()]);
}

function unseal(key, iv, aad, data) {
  const d = createDecipheriv('aes-256-gcm', key, iv);
  d.setAAD(aad);
  d.setAuthTag(data.subarray(data.length - TAG));
  return Buffer.concat([d.update(data.subarray(0, data.length - TAG)), d.final()]);   // throws if anything was changed
}

function readHeader(file, name) {
  if (file.length < BODY_AT + TAG || !file.subarray(0, 4).equals(MAGIC)) stop(`${name} is not a file made by this tool`);
  if (file[4] !== VERSION || file[5] !== KDF_PBKDF2_SHA256) stop(`${name} was made by a newer version of this tool (format ${file[4]}.${file[5]})`);
  return { iterations: file.readUInt32BE(8), salt: file.subarray(12, 28), aad: file.subarray(0, HEAD) };
}

// the key if the passphrase fits the file, otherwise null
function keyFor(file, pass, name) {
  const h = readHeader(file, name);
  const key = deriveKey(pass, h.salt, h.iterations);
  try {
    const ok = unseal(key, file.subarray(CHECK_AT, CHECK_AT + IV), h.aad, file.subarray(CHECK_AT + IV, DATA_AT));
    return ok.length === CHECK.length && timingSafeEqual(ok, CHECK) ? key : null;
  } catch { return null; }
}

function encrypt(container, pass, reuse) {
  const head = Buffer.alloc(HEAD);
  MAGIC.copy(head, 0); head[4] = VERSION; head[5] = KDF_PBKDF2_SHA256;
  const iterations = reuse ? reuse.iterations : ITERATIONS, salt = reuse ? reuse.salt : randomBytes(16);
  head.writeUInt32BE(iterations, 8); salt.copy(head, 12);
  const key = reuse ? reuse.key : deriveKey(pass, salt, iterations);
  const iv1 = randomBytes(IV), iv2 = randomBytes(IV);
  const packed = gzipSync(container, { level: zlib.Z_BEST_COMPRESSION });
  return Buffer.concat([head, iv1, seal(key, iv1, head, CHECK), iv2, seal(key, iv2, head, packed)]);
}

function decrypt(file, key, name) {
  const h = readHeader(file, name);
  let packed;
  try { packed = unseal(key, file.subarray(DATA_AT, BODY_AT), h.aad, file.subarray(BODY_AT)); }
  catch { stop(`${name} is damaged: its contents do not match its checksum`); }
  return gunzipSync(packed);
}

// ------------------------------------------------------------------------------------------ container
function boxUp(files) {
  const index = { v: 1, created: new Date().toISOString(), files: [], blobs: [] };
  const seen = new Map(), parts = [];
  let offset = 0;
  for (const f of files) {
    const hash = createHash('sha256').update(f.data).digest('hex');
    let n = seen.get(hash);
    if (n === undefined) {
      n = index.blobs.length; seen.set(hash, n);
      index.blobs.push([offset, f.data.length]); parts.push(f.data); offset += f.data.length;
    }
    index.files.push([f.path, n]);
  }
  const json = Buffer.from(JSON.stringify(index), 'utf8'), len = Buffer.alloc(4);
  len.writeUInt32BE(json.length);
  return Buffer.concat([BOX, len, json, ...parts]);
}

function unbox(box, name) {
  if (box.length < 8 || !box.subarray(0, 4).equals(BOX)) stop(`${name}: unexpected contents`);
  const len = box.readUInt32BE(4), base = 8 + len;
  const index = JSON.parse(box.subarray(8, base).toString('utf8'));
  if (index.v !== 1) stop(`${name} was made by a newer version of this tool (contents ${index.v})`);
  const files = index.files.map(([p, n]) => {
    const [offset, length] = index.blobs[n];
    if (base + offset + length > box.length) stop(`${name}: ${p} runs past the end of the file`);
    return { path: p, data: box.subarray(base + offset, base + offset + length) };
  });
  return { created: index.created, files, stored: index.blobs.reduce((a, b) => a + b[1], 0) };
}

// a path from inside the file may only ever land inside the folder that is being unpacked
function safePath(p) {
  const parts = p.split('/');
  if (!p || p.includes('\\') || p.includes('\0') || path.isAbsolute(p) || /^[A-Za-z]:/.test(p)
    || parts.some(s => s === '' || s === '.' || s === '..')) stop(`refusing the path ${JSON.stringify(p)} found inside the file`);
  return parts;
}

// ------------------------------------------------------------------------------------------ folders
async function walk(dir, skip, rel = '', out = { files: [], skipped: [] }) {
  const entries = await readdir(path.join(dir, rel), { withFileTypes: true });
  for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (ALWAYS_SKIPPED.has(e.name) || skip.has(r)) { if (skip.has(r)) out.skipped.push(r); continue; }
    if (e.isSymbolicLink()) { out.skipped.push(`${r} (a link)`); continue; }
    if (e.isDirectory()) await walk(dir, skip, r, out);
    else if (e.isFile()) out.files.push(r);
  }
  return out;
}

async function readSettings(folder) {
  let text;
  try { text = await readFile(path.join(folder, 'vault.json'), 'utf8'); }
  catch { stop(`${shown(folder)} has no vault.json (see the notes at the top of this tool)`); }
  let s;
  try { s = JSON.parse(text); } catch (e) { stop(`vault.json is not valid JSON: ${e.message}`); }
  if (typeof s.serve !== 'string' || !s.serve) stop('vault.json: "serve" has to name the folder that holds index.html');
  safePath(s.serve);
  if (s.exclude !== undefined && !(Array.isArray(s.exclude) && s.exclude.every(x => typeof x === 'string'))) stop('vault.json: "exclude" has to be a list of names');
  return s;
}

// ------------------------------------------------------------------------------------------ passphrase
function ask(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stderr } = process;
    if (!stdin.isTTY) return reject(new Problem('there is no terminal to ask for the passphrase: set VAULT_PASSPHRASE or use --passphrase-file <path>'));
    stderr.write(question);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let typed = '';
    const end = () => { stdin.setRawMode(false); stdin.pause(); stdin.off('data', onData); stderr.write('\n'); };
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n' || ch === '\u0004') { end(); return resolve(typed); }
        if (ch === '\u0003') { end(); return reject(new Problem('stopped')); }
        if (ch === '\u007f' || ch === '\b') typed = [...typed].slice(0, -1).join('');
        else if (ch >= ' ') typed += ch;
      }
    };
    stdin.on('data', onData);
  });
}

// { pass, typed }: typed is true when it came from the keyboard, where a slip of the finger is possible
async function passphrase(opts, question) {
  if (opts['passphrase-file']) {
    let text;
    try { text = await readFile(opts['passphrase-file'], 'utf8'); } catch (e) { stop(`cannot read the passphrase file: ${e.message}`); }
    return { pass: text.split(/\r?\n/)[0], typed: false };
  }
  if (process.env.VAULT_PASSPHRASE !== undefined) return { pass: process.env.VAULT_PASSPHRASE, typed: false };
  return { pass: await ask(question), typed: true };
}

function newPassphrase() {
  const group = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
  return [group(), group(), group(), group()].join('-');
}

// ------------------------------------------------------------------------------------------ commands
async function pack(args, opts) {
  const folder = path.resolve(args[0] || DEFAULT_FOLDER), out = path.resolve(args[1] || DEFAULT_FILE);
  if (!existsSync(folder)) stop(`there is no folder ${shown(folder)}: "unpack" makes it from ${shown(out)}`);
  const settings = await readSettings(folder);
  const { files: names, skipped } = await walk(folder, new Set(settings.exclude || []));
  const index = `${settings.serve}/index.html`;
  if (!names.includes(index)) stop(`${index} is missing: build the page first`);
  const files = [];
  for (const n of names) files.push({ path: n, data: await readFile(path.join(folder, ...n.split('/'))) });
  const served = names.filter(n => n.startsWith(`${settings.serve}/`));
  const page = files.find(f => f.path === index).data.toString('utf8');
  if (served.length > 1 && !page.includes(ENV_MARK)) {
    console.error(`note: ${index} has no "${ENV_MARK}" for the page to fill in, so it will not find the other ${served.length - 1} files under ${settings.serve}/`);
  }

  const old = existsSync(out) ? await readFile(out) : null;
  const { pass, typed } = await passphrase(opts, 'Passphrase: ');
  if (!normalise(pass)) stop('the passphrase is empty');
  let reuse = null;
  if (old && !opts['new-key']) {
    let key = null;
    try { key = keyFor(old, pass, shown(out)); } catch (e) { if (!(e instanceof Problem)) throw e; }
    if (key) { const h = readHeader(old, shown(out)); reuse = { key, salt: Buffer.from(h.salt), iterations: h.iterations }; }
  }
  if (!reuse) {
    const length = [...normalise(pass)].length;
    if (length < MIN_LENGTH && !opts['allow-weak']) {
      stop(`this passphrase has ${length} characters. The encrypted file is public, so anyone can try passphrases against it for as long as they like: use at least ${MIN_LENGTH} characters ("passphrase" prints a good one), or add --allow-weak.`);
    }
    if (typed) {
      if (old && !opts['new-key']) console.error(`This is not the passphrase of ${shown(out)}: it becomes the new one.`);
      if (await ask('Passphrase again: ') !== pass) stop('the two passphrases differ');
    }
  }

  const box = boxUp(files);
  const sealed = encrypt(box, pass, reuse);
  // read it back before it replaces anything
  const key = keyFor(sealed, pass, 'the new file');
  if (!key || !decrypt(sealed, key, 'the new file').equals(box)) stop('the new file does not decrypt to what went in: nothing was written');
  await mkdir(path.dirname(out), { recursive: true });
  const tmp = `${out}.tmp-${process.pid}`;
  await writeFile(tmp, sealed);
  await rename(tmp, out);

  const total = files.reduce((a, f) => a + f.data.length, 0);
  console.log(`${shown(out)}: ${kb(sealed.length)} from ${files.length} files (${kb(total)}), ${served.length} of them under ${settings.serve}/`);
  if (skipped.length) console.log(`left out: ${skipped.join(', ')}`);
  console.log(reuse ? 'same passphrase as before: browsers that remember it keep working'
    : old ? 'new key: every browser will ask for the passphrase again' : 'new file');
}

async function openFile(args, opts, at = 0) {
  const file = path.resolve(args[at] || DEFAULT_FILE);
  if (!existsSync(file)) stop(`there is no file ${shown(file)}`);
  const sealed = await readFile(file);
  readHeader(sealed, shown(file));
  const { pass } = await passphrase(opts, 'Passphrase: ');
  const key = keyFor(sealed, pass, shown(file));
  if (!key) stop('that is not the passphrase of this file');
  return { file, sealed, ...unbox(decrypt(sealed, key, shown(file)), shown(file)) };
}

async function unpack(args, opts) {
  const folder = path.resolve(args[0] || DEFAULT_FOLDER);
  const present = existsSync(folder) ? (await readdir(folder)).filter(n => !ALWAYS_SKIPPED.has(n)) : [];
  if (present.length && !opts.force) stop(`${shown(folder)} is not empty. Move it away first, or add --force to write over the files in it.`);
  const { file, files, created } = await openFile(args, opts, 1);
  for (const f of files) {
    const target = path.join(folder, ...safePath(f.path));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, f.data);
  }
  console.log(`${shown(folder)}: ${files.length} files from ${shown(file)} (packed ${created})`);
  if (present.length) {
    const mine = new Set(files.map(f => f.path));
    const { files: now } = await walk(folder, new Set());
    const extra = now.filter(n => !mine.has(n) && !n.startsWith('node_modules/'));
    if (extra.length) console.log(`already there and not in the file (left alone): ${extra.slice(0, 12).join(', ')}${extra.length > 12 ? `, … ${extra.length - 12} more` : ''}`);
  }
}

async function list(args, opts) {
  const { file, sealed, files, created, stored } = await openFile(args, opts);
  for (const f of files) console.log(`${String(f.data.length).padStart(9)}  ${f.path}`);
  console.log(`${files.length} files, ${kb(stored)} stored once each, ${kb(sealed.length)} encrypted in ${shown(file)} (packed ${created})`);
}

async function info(args) {
  const file = path.resolve(args[0] || DEFAULT_FILE);
  if (!existsSync(file)) stop(`there is no file ${shown(file)}`);
  const sealed = await readFile(file), h = readHeader(sealed, shown(file));
  console.log(`${shown(file)}: ${kb(sealed.length)}, format ${sealed[4]}`);
  console.log(`key: PBKDF2-HMAC-SHA256, ${h.iterations.toLocaleString('en-US')} iterations, then AES-256-GCM`);
  console.log(`key id (changes when the passphrase does): ${h.salt.toString('hex').slice(0, 12)}`);
}

function usage() {
  console.log(`usage: node _private/vault.mjs <command>

  unpack [folder] [file] [--force]                   decrypt the file into the working folder
  pack   [folder] [file] [--new-key] [--allow-weak]  encrypt the working folder into the file
  list   [file]                                      list what is inside the file
  info   [file]                                      what the file says without a passphrase
  passphrase                                         print a new random passphrase

  folder: ${shown(DEFAULT_FOLDER)}    file: ${shown(DEFAULT_FILE)}
  passphrase: asked for, or from VAULT_PASSPHRASE, or --passphrase-file <path>`);
}

const FLAGS = new Set(['force', 'new-key', 'allow-weak', 'help']), VALUES = new Set(['passphrase-file']);
function parse(argv) {
  const args = [], opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { args.push(a); continue; }
    const [name, inline] = a.slice(2).split(/=(.*)/s);
    if (FLAGS.has(name)) opts[name] = true;
    else if (VALUES.has(name)) { opts[name] = inline ?? argv[++i]; if (!opts[name]) stop(`--${name} needs a value`); }
    else stop(`unknown option --${name}`);
  }
  return { command: args.shift(), args, opts };
}

try {
  const { command, args, opts } = parse(process.argv.slice(2));
  if (opts.help || !command || command === 'help') usage();
  else if (command === 'pack') await pack(args, opts);
  else if (command === 'unpack') await unpack(args, opts);
  else if (command === 'list') await list(args, opts);
  else if (command === 'info') await info(args);
  else if (command === 'passphrase') console.log(newPassphrase());
  else stop(`unknown command "${command}" (try --help)`);
} catch (e) {
  if (!(e instanceof Problem)) throw e;
  console.error(`vault: ${e.message}`);
  process.exitCode = 1;
}
