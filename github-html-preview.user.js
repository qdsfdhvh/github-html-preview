// ==UserScript==
// @name         GitHub HTML Preview
// @namespace    https://github.com/qdsfdhvh/github-html-preview
// @version      4.2.0
// @description  Adds a Preview tab to .html files on GitHub — the same preview GitHub gives SVG files. Works on private repos.
// @author       qdsfdhvh
// @copyright    2026, qdsfdhvh (https://github.com/qdsfdhvh)
// @license      MIT
// @homepageURL  https://github.com/qdsfdhvh/github-html-preview
// @supportURL   https://github.com/qdsfdhvh/github-html-preview/issues
// @updateURL    https://raw.githubusercontent.com/qdsfdhvh/github-html-preview/main/github-html-preview.user.js
// @downloadURL  https://raw.githubusercontent.com/qdsfdhvh/github-html-preview/main/github-html-preview.user.js
// @icon         https://raw.githubusercontent.com/qdsfdhvh/github-html-preview/main/docs/icon64.png
// @icon64       https://raw.githubusercontent.com/qdsfdhvh/github-html-preview/main/docs/icon128.png
// @match        https://github.com/*
// @grant        GM_xmlhttpRequest
// @connect      github.com
// @connect      raw.githubusercontent.com
// @noframes
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  const HTML_RE = /\.x?html?$/i;
  const CSS_ON = 'gh-html-preview-on';
  const STYLE_ID = 'gh-html-preview-style';
  const rawCache = new Map();   // url -> Promise<{text, finalUrl}>
  let state = 'native';         // 'native' | 'preview'
  let lastPath = '';
  let tabEl = null;             // the <li> we insert, reused across re-renders
  let panelEl = null;           // the preview panel, reused across re-renders
  let booted = false;

  boot();

  function boot() {
    const early = () => {
      injectStyle();
      start();
    };
    if (document.documentElement) early();
    else document.addEventListener('DOMContentLoaded', early, { once: true });
  }

  function start() {
    if (booted) return;
    booted = true;
    // React re-renders can drop the tab/panel; the observer puts them back in the same
    // microtask so there is never a frame without them.
    new MutationObserver(refresh).observe(document.documentElement, { childList: true, subtree: true });
    // Path changes don't always produce mutations (pushState), so poll for those.
    setInterval(refresh, 400);
    refresh();
  }

  function isHtmlFile() {
    return /\/(blob|blame)\//.test(location.pathname) && HTML_RE.test(location.pathname);
  }

  function rawStartUrl() {
    return location.origin + location.pathname.replace(/\/(blob|blame)\//, '/raw/');
  }

  // Toggles "hide the code view, show the preview". Lives on <html>, which React never touches.
  function setOn(on) {
    const root = document.documentElement;
    if (root) root.classList.toggle(CSS_ON, !!on);
  }

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent =
      'html.' + CSS_ON + ' section[class*="blobContentSection"] > :not(#gh-html-preview-panel){display:none !important;}' +
      '#gh-html-preview-panel[hidden]{display:none !important;}';
    (document.head || document.documentElement).appendChild(st);
  }

  function refresh() {
    const path = location.pathname;
    if (path !== lastPath) {
      lastPath = path;
      state = 'native';
      teardown();
      if (isHtmlFile()) prefetch();
    }
    if (!isHtmlFile()) return;

    const ctl = findControl();
    if (!ctl) return;

    // Wait for React hydration before touching the tab bar.
    // Inserting an <li> into server-rendered DOM causes a hydration mismatch and React
    // throws the whole header away (the flicker users saw). Hydrated nodes carry __reactFiber$.
    if (!isHydrated(ctl)) return;

    bindNative(ctl);
    if (!tabEl) tabEl = makeTab();
    if (tabEl && !tabEl.isConnected) ctl.ul.insertBefore(tabEl, ctl.codeLi);

    if (state === 'preview') syncPreview();
  }

  function isHydrated(ctl) {
    const node = ctl.ul || ctl.codeLi;
    if (!node) return false;
    for (const k in node) if (k.startsWith('__reactFiber$')) return true;
    return false;
  }

  function teardown() {
    if (tabEl) { tabEl.remove(); tabEl = null; }
    if (panelEl) { panelEl.remove(); panelEl = null; }
    setOn(false);
  }

  // ---- DOM lookup ----

  function findControl() {
    const codeBtn = document.querySelector('button[data-telemetry-action="code_view.blob.select_code"]');
    if (!codeBtn) return null;
    const codeLi = codeBtn.closest('li');
    const ul = codeLi && codeLi.parentElement;
    if (!ul) return null;
    const blameLi = [...ul.children].find(li => li !== codeLi && li !== tabEl && /^Blame$/i.test(li.textContent.trim())) || null;
    return { ul, codeLi, blameLi };
  }

  function findSection() {
    return document.querySelector('section[class*="blobContentSection"]')
      || document.querySelector('.react-code-file-contents')?.closest('section')
      || null;
  }

  // ---- Native tab clicks: only restore local state, never block GitHub's own behaviour ----

  function bindNative(ctl) {
    for (const nb of [ctl.codeLi?.querySelector('button'), ctl.blameLi?.querySelector('button')]) {
      if (nb && !nb.__ghPreviewBound) {
        nb.__ghPreviewBound = true;
        nb.addEventListener('click', onNativeClick, true);
      }
    }
  }

  function onNativeClick() {
    if (state !== 'preview') return;
    state = 'native';
    restoreNative();
  }

  // ---- Prefetch ----

  function prefetch() {
    rawGet(rawStartUrl()).catch(() => {});
  }

  function rawGet(url) {
    if (!rawCache.has(url)) {
      const p = new Promise((resolve, reject) => {
        GM_xmlhttpRequest({
          method: 'GET', url, withCredentials: true, redirect: 'follow',
          headers: { Accept: '*/*' },
          onload: r => (r.status >= 200 && r.status < 300)
            ? resolve({ text: r.responseText, finalUrl: r.finalUrl || url })
            : reject(new Error('HTTP ' + r.status)),
          onerror: e => reject(new Error(e.error || 'network error')),
          ontimeout: () => reject(new Error('timeout'))
        });
      }).catch(e => { rawCache.delete(url); throw e; });
      rawCache.set(url, p);
    }
    return rawCache.get(url);
  }

  // ---- Tab ----

  function makeTab() {
    const ctl = findControl();
    const ref = (ctl && ctl.codeLi) || null;
    if (!ref) return null;
    const li = ref.cloneNode(true);
    li.id = 'gh-preview-tab';
    li.removeAttribute('data-selected');

    const btn = li.querySelector('button');
    if (btn) {
      btn.setAttribute('data-telemetry-action', 'code_view.blob.select_preview');
      btn.setAttribute('aria-pressed', 'false');
      btn.addEventListener('click', onPreviewClick, true);
    }
    const label = li.querySelector('[data-text]');
    if (label) { label.textContent = 'Preview'; label.setAttribute('data-text', 'Preview'); }
    return li;
  }

  function onPreviewClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (state === 'preview') return;
    showPreview();
  }

  // Make the DOM match state='preview'; recovers right away after React re-renders.
  function syncPreview() {
    const sec = findSection();
    if (!sec) return;
    setOn(true);

    if (!panelEl) panelEl = createPanel();
    if (!panelEl.isConnected) sec.appendChild(panelEl);
    panelEl.hidden = false;

    const ctl = findControl();
    if (ctl) setPreviewDom(ctl);
    fillPanel(panelEl);
  }

  function setPreviewDom(ctl) {
    for (const li of [ctl.codeLi, ctl.blameLi]) {
      if (!li) continue;
      li.removeAttribute('data-selected');
      li.querySelector('button')?.setAttribute('aria-pressed', 'false');
    }
    const my = tabEl || document.getElementById('gh-preview-tab');
    if (my) {
      my.setAttribute('data-selected', '');
      my.querySelector('button')?.setAttribute('aria-pressed', 'true');
    }
  }

  function restoreNative() {
    setOn(false);
    if (panelEl) panelEl.hidden = true;

    const ctl = findControl();
    if (ctl) {
      // On /blame/ the native selection is Blame; everywhere else it is Code.
      const onBlame = /\/blame\//.test(location.pathname);
      for (const li of [ctl.codeLi, ctl.blameLi]) {
        if (!li) continue;
        const active = onBlame ? li === ctl.blameLi : li === ctl.codeLi;
        if (active) { li.setAttribute('data-selected', ''); li.querySelector('button')?.setAttribute('aria-pressed', 'true'); }
        else { li.removeAttribute('data-selected'); li.querySelector('button')?.setAttribute('aria-pressed', 'false'); }
      }
    }
    const my = tabEl || document.getElementById('gh-preview-tab');
    if (my) {
      my.removeAttribute('data-selected');
      my.querySelector('button')?.setAttribute('aria-pressed', 'false');
    }
  }

  // ---- Preview panel ----

  function showPreview() {
    state = 'preview';
    // Like the native SVG preview: drop the ?short_path=… the Code view adds.
    const u = new URL(location.href);
    if (u.searchParams.has('short_path')) {
      u.searchParams.delete('short_path');
      history.replaceState(history.state, '', u.pathname + (u.search || '') + u.hash);
    }
    syncPreview();
  }

  function createPanel() {
    const panel = document.createElement('div');
    panel.id = 'gh-html-preview-panel';
    panel.style.cssText = 'display:block;position:relative;';

    const frame = document.createElement('iframe');
    frame.id = 'gh-html-preview-frame';
    frame.setAttribute('sandbox', 'allow-scripts allow-forms allow-popups allow-modals allow-same-origin');
    frame.setAttribute('title', 'File display');
    frame.style.cssText = 'width:100%;height:82vh;border:0;display:block;background:#fff;visibility:hidden';

    const status = document.createElement('div');
    status.className = 'gh-preview-status';
    status.textContent = 'Loading…';
    status.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--fgColor-muted,#59636e);font:14px system-ui,sans-serif;pointer-events:none;';

    panel.append(frame, status);
    return panel;
  }

  function fillPanel(panel) {
    const frame = panel.querySelector('iframe');
    const status = panel.querySelector('.gh-preview-status');
    if (!frame || frame.dataset.loaded === '1' || frame.dataset.loading === '1') return;
    frame.dataset.loading = '1';
    rawGet(rawStartUrl()).then(({ text, finalUrl }) => {
      frame.dataset.loading = '';
      renderFrame(frame, text, finalUrl);
    }).catch(e => {
      frame.dataset.loading = '';
      if (status) status.textContent = 'Failed to load: ' + e.message;
    });
  }

  function renderFrame(frame, text, finalUrl) {
    const doc = new DOMParser().parseFromString(text, 'text/html');

    // GitHub's CSP blocks inline scripts in srcdoc; strip them here and re-inject them
    // from the parent after the iframe has loaded.
    const scripts = [...doc.querySelectorAll('script')].map(s => ({
      type: (s.getAttribute('type') || '').toLowerCase(),
      src: s.getAttribute('src'),
      text: s.textContent
    }));
    doc.querySelectorAll('script').forEach(s => s.remove());

    // Relative assets (images/CSS) resolve against the tokenised raw URL.
    const base = doc.createElement('base');
    base.href = finalUrl;
    if (doc.head) doc.head.insertBefore(base, doc.head.firstChild);
    else doc.documentElement.insertBefore(doc.createElement('head'), doc.documentElement.firstChild).appendChild(base);

    const panel = frame.closest('#gh-html-preview-panel');
    const status = panel ? panel.querySelector('.gh-preview-status') : null;

    frame.addEventListener('load', function onload() {
      frame.removeEventListener('load', onload);
      const d = frame.contentDocument;
      if (d) {
        for (const s of scripts) {
          if (s.type && !/javascript|module/.test(s.type)) continue;
          try {
            const el = d.createElement('script');
            if (s.src) el.src = new URL(s.src, finalUrl).href;
            else el.textContent = s.text;
            if (s.type === 'module') el.type = 'module';
            d.body.appendChild(el);
          } catch (e) { console.error('[gh-html-preview]', e); }
        }
      }
      // Wait one frame so the page has painted its scripts' output before revealing it.
      requestAnimationFrame(() => {
        frame.style.visibility = 'visible';
        frame.dataset.loaded = '1';
        if (status) status.style.display = 'none';
      });
    });

    frame.srcdoc = '<!doctype html>\n' + doc.documentElement.outerHTML;
  }
})();
