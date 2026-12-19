/*
 * The private page.  Its content is one encrypted file next to this script (vault.bin).  The file is
 * downloaded, decrypted in the browser with a key made from the passphrase, and shown in a frame.
 * Neither the passphrase nor the decrypted content leaves the browser.
 * The file's layout, and the tool that makes it: _private/vault.mjs in the site's repository.
 */
(function () {
  'use strict';

  const FILE = new URL('vault.bin', document.currentScript.src).href;
  const MARK = '/*VAULT_ENV*/null';                   // filled in with the list of the page's own files
  const HEAD = 28, CHECK_AT = 28, DATA_AT = 72, BODY_AT = 84, IV = 12;
  const DB = 'private-page', STORE = 'keys', LANG = 'private-page:lang';
  const SMALL = '(max-width: 720px), (max-height: 560px)';   // phones: the page takes the whole window

  const TYPES = {
    html: 'text/html', css: 'text/css', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json',
    txt: 'text/plain', csv: 'text/csv', xml: 'application/xml', pdf: 'application/pdf', wasm: 'application/wasm',
    svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', avif: 'image/avif', ico: 'image/x-icon',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
    mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg',
  };
  const SAY = {
    https: 'This page only opens over https.',
    old: 'This browser is too old to open the page. It needs a current version of Chrome, Edge, Firefox or Safari.',
    network: 'The page’s data could not be downloaded. Check the connection and try again.',
    damaged: 'The page’s data arrived incomplete or damaged. Reload to try again.',
    newer: 'The page’s data is in a newer format than this page understands. Reload to try again.',
    wrong: 'That passphrase does not open this page.',
    changed: 'The passphrase of this page has changed since this browser last opened it.',
    other: 'Something went wrong while opening the page. Reload to try again.',
  };

  const $ = id => document.getElementById(id);
  const gate = $('vault-gate'), statusEl = $('vault-status'), opened = $('vault-open'), stage = $('vault-stage');
  const maxBtn = $('vault-max'), lockBtn = $('vault-lock');
  const urls = [];
  let download = null, busy = false, controls = null;

  class Problem extends Error {
    constructor(kind) { super(kind); this.kind = kind; }
  }
  const text = bytes => new TextDecoder().decode(bytes);
  const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');

  function say(message, isError) {
    statusEl.textContent = message || '';
    statusEl.classList.toggle('is-error', !!isError);
  }
  function explain(e) {
    if (!(e instanceof Problem)) console.error(e);
    return SAY[e instanceof Problem ? e.kind : 'other'] || SAY.other;
  }

  // ------------------------------------------------------------------------------------ the file
  function join(chunks, limit) {
    const size = chunks.reduce((n, c) => n + c.length, 0), out = new Uint8Array(limit ? Math.min(limit, size) : size);
    let at = 0;
    for (const c of chunks) {
      if (at >= out.length) break;
      out.set(c.length > out.length - at ? c.subarray(0, out.length - at) : c, at);
      at += c.length;
    }
    return out;
  }

  function readHead(b) {
    if (b[0] !== 0x50 || b[1] !== 0x56 || b[2] !== 0x4c || b[3] !== 0x54) throw new Problem('damaged');   // "PVLT"
    if (b[4] !== 1 || b[5] !== 1) throw new Problem('newer');
    return {
      id: hex(b.subarray(12, HEAD)),                  // the salt: it changes whenever the key does
      salt: b.slice(12, HEAD), iterations: new DataView(b.buffer, b.byteOffset, b.byteLength).getUint32(8),
      aad: b.slice(0, HEAD),
      checkIv: b.slice(CHECK_AT, CHECK_AT + IV), check: b.slice(CHECK_AT + IV, DATA_AT),
      dataIv: b.slice(DATA_AT, BODY_AT),
    };
  }

  // Starts the download.  `head` is ready after the first few bytes, so the passphrase can be checked
  // while the rest is still on its way; `file` is the whole file.
  function fetchFile() {
    const d = { received: 0, total: 0, onprogress: null };
    let gotHead, noHead;
    d.head = new Promise((yes, no) => { gotHead = yes; noHead = no; });
    d.head.catch(() => {});
    d.file = (async () => {
      let res;
      try { res = await fetch(FILE, { cache: 'no-cache', credentials: 'omit' }); } catch (e) { throw new Problem('network'); }
      if (!res.ok) throw new Problem('network');
      d.total = +res.headers.get('content-length') || 0;
      const chunks = [];
      let head = null;
      const add = chunk => {
        chunks.push(chunk); d.received += chunk.length;
        if (!head && d.received >= BODY_AT) { head = readHead(join(chunks, BODY_AT)); gotHead(head); }
        if (d.onprogress) d.onprogress();
      };
      if (res.body && res.body.getReader) {
        const reader = res.body.getReader();
        for (;;) {
          let step;
          try { step = await reader.read(); } catch (e) { throw new Problem('network'); }
          if (step.done) break;
          add(step.value);
        }
      } else {
        let all;
        try { all = new Uint8Array(await res.arrayBuffer()); } catch (e) { throw new Problem('network'); }
        add(all);
      }
      if (!head) throw new Problem('damaged');
      return join(chunks);
    })();
    d.file.catch(e => { noHead(e); if (download === d) download = null; });   // the next try starts afresh
    return d;
  }

  // ------------------------------------------------------------------------------------ the key
  // the tool that makes the file normalises the passphrase in the same way
  async function deriveKey(pass, head) {
    const typed = new TextEncoder().encode(pass.normalize('NFKC').trim());
    const base = await crypto.subtle.importKey('raw', typed, 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: head.salt, iterations: head.iterations },
      base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  }

  async function fits(key, head) {
    try {
      const out = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: head.checkIv, additionalData: head.aad }, key, head.check);
      return text(out) === 'private-vault-ok';
    } catch (e) { return false; }
  }

  // "Remember on this device" keeps the key, not the passphrase, in this browser's own storage, in a form
  // that scripts can use but cannot read out.
  async function keyStore(mode, work) {
    const db = await new Promise((yes, no) => {
      const open = indexedDB.open(DB, 1);            // throws where storage is switched off: then nothing is kept
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onsuccess = () => yes(open.result);
      open.onerror = () => no(open.error);
    });
    try {
      return await new Promise((yes, no) => {
        const tx = db.transaction(STORE, mode), request = work(tx.objectStore(STORE));
        tx.oncomplete = () => yes(request.result);
        tx.onerror = tx.onabort = () => no(tx.error);
      });
    } finally { db.close(); }
  }
  const remembered = () => keyStore('readonly', s => s.get('key')).catch(() => null);
  const remember = (id, key) => keyStore('readwrite', s => s.put({ id, key }, 'key')).catch(() => null);
  const forget = () => keyStore('readwrite', s => s.clear()).catch(() => null);

  // ------------------------------------------------------------------------------------ opening
  async function decrypt(key, head, d) {
    d.onprogress = () => say(d.total ? `Downloading… ${Math.min(99, Math.round(100 * d.received / d.total))}%` : 'Downloading…');
    if (d.received < d.total || !d.total) d.onprogress();
    const file = await d.file;
    say('Decrypting…');
    let box;
    try {
      const packed = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: head.dataIv, additionalData: head.aad }, key, file.subarray(BODY_AT));
      const plain = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
      box = new Uint8Array(await new Response(plain).arrayBuffer());
    } catch (e) { throw new Problem('damaged'); }
    if (text(box.subarray(0, 4)) !== 'PVC1') throw new Problem('damaged');
    const size = new DataView(box.buffer, box.byteOffset, box.byteLength).getUint32(4), base = 8 + size;
    const index = JSON.parse(text(box.subarray(8, base)));
    if (index.v !== 1) throw new Problem('newer');
    const files = new Map();
    for (const [name, n] of index.files) {
      const [offset, length] = index.blobs[n];
      files.set(name, box.subarray(base + offset, base + offset + length));
    }
    return files;
  }

  // What the address asked for goes on to the page inside.  Without a language in the address, it is the
  // one the page was last used in on this device, or else the browser's own.
  function query() {
    const q = new URLSearchParams(location.search);
    if (!q.has('lang')) {
      let lang = null;
      try { lang = localStorage.getItem(LANG); } catch (e) { /* storage switched off */ }
      if (!lang) lang = (navigator.language || '').split('-')[0];
      if (lang) q.set('lang', lang);
    }
    const s = q.toString();
    return s ? `?${s}` : '';
  }

  function watchLanguage(frame) {
    try {
      const win = frame.contentWindow, root = win.document.documentElement;
      let last = null;
      const note = () => {
        if (!root.lang || root.lang === last) return;
        last = root.lang;
        try { localStorage.setItem(LANG, last); } catch (e) { /* storage switched off */ }
      };
      note();
      new win.MutationObserver(note).observe(root, { attributes: true, attributeFilter: ['lang'] });
    } catch (e) { /* the page inside does not allow it: nothing to remember */ }
  }

  function setMax(on) {
    stage.classList.toggle('is-max', on);
    document.documentElement.classList.toggle('vault-max', on);
    maxBtn.textContent = on ? 'Exit full window' : 'Full window';
    maxBtn.setAttribute('aria-pressed', String(on));
  }

  function show(files) {
    const put = (el, value) => { if (el) { el.textContent = value || ''; el.hidden = !value; } };
    const settings = JSON.parse(text(files.get('vault.json') || new Uint8Array()) || '{}');
    const serve = `${String(settings.serve || '').replace(/\/+$/, '')}/`;
    const page = files.get(`${serve}index.html`);
    if (!page) throw new Problem('damaged');

    // the page's own files become addresses that only exist in this tab
    const assets = {};
    files.forEach((bytes, name) => {
      if (!name.startsWith(serve) || name === `${serve}index.html`) return;
      const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
      const url = URL.createObjectURL(new Blob([bytes], { type: TYPES[ext] || 'application/octet-stream' }));
      urls.push(url); assets[name.slice(serve.length)] = url;
    });
    const env = JSON.stringify({ assets, query: query() })
      .replace(/[<>&\u2028\u2029]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    const html = text(page).replace(MARK, () => env);
    const pageUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    urls.push(pageUrl);

    const title = settings.title || document.querySelector('.masthead h1').textContent;
    const masthead = document.querySelector('.masthead');
    put(masthead.querySelector('.eyebrow'), settings.eyebrow);
    put(masthead.querySelector('h1'), title);
    put(masthead.querySelector('p'), settings.lede);
    put($('vault-bar-title'), title);
    put($('vault-note'), settings.note);
    document.title = `${title} — ${gate.dataset.site}`;

    const frame = document.createElement('iframe');
    frame.className = 'vault-frame';
    frame.title = title;
    frame.addEventListener('load', () => watchLanguage(frame));
    frame.src = pageUrl;
    stage.appendChild(frame);
    gate.hidden = true;
    opened.hidden = false;
    download = null;                                  // the encrypted copy is not needed any more
    if (matchMedia(SMALL).matches) setMax(true);
    else stage.scrollIntoView({ block: 'start' });
  }

  // ------------------------------------------------------------------------------------ the form
  function setBusy(on) {
    busy = on;
    if (controls) for (const c of controls) c.disabled = on;
  }

  function showForm(message, isError) {
    if (!controls) {
      const form = $('vault-form-template').content.firstElementChild.cloneNode(true);
      const input = form.querySelector('#vault-pass');
      form.addEventListener('submit', e => { e.preventDefault(); unlock(input, form.querySelector('#vault-remember').checked); });
      form.querySelector('#vault-show').addEventListener('change', e => { input.type = e.target.checked ? 'text' : 'password'; });
      // the download starts with the first keystroke, so it is usually done by the time the passphrase is in
      input.addEventListener('input', () => { if (!download) download = fetchFile(); }, { once: true });
      gate.insertBefore(form, statusEl);
      controls = Array.from(form.querySelectorAll('input:not(.vault-user), button'));
      input.focus({ preventScroll: true });
    }
    setBusy(false);
    say(message, isError);
  }

  async function unlock(input, keep) {
    if (busy || !input.value.trim()) return;
    setBusy(true);
    say('Checking…');
    try {
      const d = download || (download = fetchFile());
      const head = await d.head;
      const key = await deriveKey(input.value, head);
      if (!(await fits(key, head))) {
        showForm(SAY.wrong, true);
        input.focus(); input.select();
        return;
      }
      if (keep) await remember(head.id, key);
      show(await decrypt(key, head, d));
    } catch (e) { showForm(explain(e), true); }
  }

  async function start() {
    const fallback = $('vault-fallback');
    if (fallback) fallback.remove();
    if (!window.isSecureContext || !window.crypto || !crypto.subtle) return say(SAY.https, true);
    if (!window.DecompressionStream || !window.TextDecoder || !Blob.prototype.stream) return say(SAY.old, true);

    maxBtn.addEventListener('click', () => setMax(!stage.classList.contains('is-max')));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && stage.classList.contains('is-max')) setMax(false); });
    lockBtn.addEventListener('click', async () => {
      lockBtn.disabled = true;
      await forget();
      urls.forEach(u => URL.revokeObjectURL(u));
      location.reload();
    });

    const saved = await remembered();
    if (!saved || !saved.key) return showForm();
    say('Opening…');
    try {
      const d = download = fetchFile();
      const head = await d.head;
      if (saved.id !== head.id || !(await fits(saved.key, head))) {
        await forget();
        return showForm(SAY.changed);
      }
      show(await decrypt(saved.key, head, d));
    } catch (e) { showForm(explain(e), true); }
  }

  start();
})();
