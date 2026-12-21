/*
 * The page at /private/: shows the interactive model (private/app/, a page of its own) in a frame.
 * The options in this page's address go on to the model (?lang=zh&mode=colors), the language last
 * used is remembered on this device, and the frame can take the whole window.
 * Where the model comes from and how it is built: _private/NOTICE.md in the site's repository.
 */
(function () {
  'use strict';

  const LANG = 'private-page:lang';
  const SMALL = '(max-width: 720px), (max-height: 560px)';   // phones: the model takes the whole window
  const stage = document.getElementById('vault-stage'), frame = document.getElementById('vault-frame');
  const maxBtn = document.getElementById('vault-max');
  if (!stage || !frame || !maxBtn) return;

  // Without a language in the address, it is the one last used on this device, or else the browser's own.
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

  function watchLanguage() {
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
    } catch (e) { /* nothing to remember */ }
  }

  function setMax(on) {
    stage.classList.toggle('is-max', on);
    document.documentElement.classList.toggle('vault-max', on);
    maxBtn.textContent = on ? 'Exit full window' : 'Full window';
    maxBtn.setAttribute('aria-pressed', String(on));
  }

  maxBtn.addEventListener('click', () => setMax(!stage.classList.contains('is-max')));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && stage.classList.contains('is-max')) setMax(false); });
  frame.addEventListener('load', watchLanguage);
  frame.src = frame.dataset.src + query();
  if (matchMedia(SMALL).matches) setMax(true);
})();
