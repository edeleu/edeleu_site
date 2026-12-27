/* Small conveniences for edeleu.com. Everything works without this file:
   figures and photos open as plain images, and BibTeX can be selected by hand. */
(function () {
  'use strict';
  if (window.frameElement) return;                        // a copy that another page is loading ahead of time, not a visit

  /* ---- Cloudflare Web Analytics. It starts here, not in the pages, so a page loaded ahead isn't counted as a visit.
          The token is public by design: it only says which site a visit belongs to. ---- */
  var visits = document.createElement('script'), live = /^(www\.)?edeleu\.com$/.test(location.hostname);
  visits.type = 'module'; visits.src = 'https://static.cloudflareinsights.com/beacon.min.js'; visits.dataset.cfBeacon = '{"token": "e2f0e4f328a748168f9d7797228733a0"}';
  if (live) document.head.append(visits);

  /* ---- The small backend (a Cloudflare Worker): PDF counts, the status line on Personal, and the shared quantum Hall plot.
          Anywhere but the live site and the local preview, all three stay off and the pages work as before. ---- */
  var API = window.edeleuAPI = live ? 'https://edeleu-site.edeleu.workers.dev' : location.hostname === 'localhost' ? 'http://localhost:8787' : '';

  /* ---- Count which PDFs get opened: the file's name, nothing about the visitor ---- */
  function opened(e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (e.button > 1 || !a || a.host !== location.host || !/\/documents\/[^/]+\.pdf$/i.test(a.pathname)) return;
    navigator.sendBeacon(API + '/open', JSON.stringify({ file: a.pathname.split('/').pop() }));
  }
  if (API && navigator.sendBeacon) { document.addEventListener('click', opened); document.addEventListener('auxclick', opened); }

  /* ---- "Right now I'm drinking ... and reading ..." on Personal, set from my phone ---- */
  var now = document.querySelector('.now');
  if (API && now) fetch(API + '/now').then(function (r) { return r.ok ? r.json() : {}; }).then(function (d) {
    ['drinking', 'reading'].forEach(function (k) {
      if (!d[k] || !d[k].text) return;
      var b = document.createElement('b'); b.textContent = d[k].text;
      now.append(now.childNodes.length ? ' and ' : 'Right now I\u2019m ', k + ' ', b);
    });
    if (now.childNodes.length) { now.append('.'); }
  }).catch(function () {});

  /* ---- Load the other pages ahead of time, so a click opens them at once. A browser may keep each file for 10 minutes (GitHub Pages' limit);
          pointing at or touching a link renews it. Safari doesn't reuse a fetched page, only one it has loaded in a frame, so there each page
          loads once in a hidden frame. The scripts on that copy stop at their first line, and its photos wait, as they do on a real visit. ---- */
  var loaded = {}, pictures = [], links = document.createElement('link').relList, css = document.querySelector('link[rel="stylesheet"]'),
      framed = !(links && links.supports && links.supports('prefetch'));
  function ahead(url) {
    if (Date.now() - (loaded[url] || 0) < 3e5) return;
    loaded[url] = Date.now();
    if (framed) {
      var f = document.createElement('iframe'); f.hidden = true; f.title = 'The next page, loading ahead';
      f.addEventListener('load', function () { f.remove(); }); f.src = url; document.body.append(f); return;
    }
    fetch(url, { priority: 'low' }).then(function (r) { return r.text(); }).then(function (text) {
      var from = url !== css.href && new DOMParser().parseFromString(text, 'text/html').querySelector('img[fetchpriority="high"]'), img = new Image();
      if (from) { ['sizes', 'srcset', 'src'].forEach(function (k) { if (from.hasAttribute(k)) img.setAttribute(k, from.getAttribute(k)); }); pictures.push(img); }      // the picture at the top of that page
    }).catch(function () { delete loaded[url]; });
  }
  function aim(e) {
    var a = e.target.closest && e.target.closest('a[href]');
    if (!a || a.host !== location.host || a.pathname === location.pathname || !/(\/|\.html)$/.test(a.pathname)) return;
    ahead(a.origin + a.pathname); if (!framed) ahead(css.href);
  }
  if (css && !(navigator.connection && navigator.connection.saveData)) {
    ['pointerover', 'touchstart', 'focusin'].forEach(function (t) { document.addEventListener(t, aim, { passive: true }); });
    window.addEventListener('load', function () { setTimeout(function () {
      document.querySelectorAll('.site-nav a').forEach(function (a) { aim({ target: a }); });
    }, 600); });
  }

  /* ---- A link to something inside a closed section opens that section ---- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'),
        el = a && document.getElementById(a.getAttribute('href').slice(1)),
        d = el && el.closest('details');
    for (; d; d = d.parentElement.closest('details')) d.open = true;
  });

  /* ---- Safari prints pictures it hasn't loaded yet as empty boxes: load them all first ---- */
  window.addEventListener('beforeprint', function () { document.querySelectorAll('img[loading="lazy"]').forEach(function (i) { i.loading = 'eager'; }); });

  /* ---- Copy button for BibTeX entries ---- */
  if (navigator.clipboard && navigator.clipboard.writeText) {
    document.querySelectorAll('.bibtex pre').forEach(function (pre) {
      var b = document.createElement('button'), t;
      b.type = 'button'; b.className = 'copy'; b.textContent = 'Copy'; b.setAttribute('aria-live', 'polite');
      b.addEventListener('click', function () {
        navigator.clipboard.writeText(pre.textContent.trim() + '\n').then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Select the text to copy it'; })
          .then(function () { clearTimeout(t); t = setTimeout(function () { b.textContent = 'Copy'; }, 2000); });
      });
      pre.parentNode.insertBefore(b, pre);
    });
  }

  /* ---- Viewer: figures and photos open over the page instead of leaving it ----
     Each link carries its picture's real size (data-w, data-h; see tools/make_viewer_copies.py), so the frame has its final
     shape before the picture arrives. data-view is a lighter copy to show, data-original the file behind "Open original". */
  if (!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal) return;
  var IMAGE = /\.(jpe?g|png|svg|webp)$/i, BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
      dlg, fig, foot, img, cap, count, orig, prev, next, set = [], at = 0, turn = 0, size = [0, 0], ready = {}, touch;

  function make(tag, cls, text) { var e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; }
  function button(cls, label, path) {
    var b = make('button', cls); b.type = 'button'; b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="' + path + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return b;
  }
  function picture(a) { return a.getAttribute('data-view') || a.getAttribute('href'); }
  function load(a) {                                    // one request per picture, shared by hover, click, and the arrows
    var url = picture(a);
    if (!ready[url]) {
      var i = new Image(); i.src = url;
      ready[url] = { img: i, done: false };
      ready[url].wait = (i.decode ? i.decode() : new Promise(function (r, x) { i.onload = r; i.onerror = x; }))
        .then(function () { ready[url].done = true; }, function () { delete ready[url]; });
    }
    return ready[url];
  }
  function fit() {                                      // the largest frame of this shape that leaves room for the caption
    if (!dlg || !dlg.open || !size[0]) return;
    var s = getComputedStyle(fig), vector = img.classList.contains('vector'), W = fig.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
        H = fig.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) - foot.offsetHeight - 14, k = Math.min(W / size[0], vector ? 1100 / size[0] : 1);
    if (H > 140) k = Math.min(k, H / size[1]);          // when zoomed in so far that little height is left, the viewer scrolls instead
    img.style.width = Math.round(size[0] * k) + 'px'; img.style.height = Math.round(size[1] * k) + 'px';
  }
  function show(i) {
    at = (i + set.length) % set.length;
    var a = set[at], small = a.querySelector('img'), f = a.closest('figure'), p = a.closest('.project'), c = f ? f.querySelector('figcaption') : p && p.querySelector('.cap'),
        original = a.getAttribute('data-original') || a.getAttribute('href'), mine = ++turn, big = load(a);
    size = [+a.getAttribute('data-w') || 0, +a.getAttribute('data-h') || 0];
    img.alt = small ? small.alt : ''; img.classList.toggle('vector', /\.svg$/i.test(a.pathname));
    cap.textContent = c ? c.textContent : ''; count.textContent = set.length > 1 ? (at + 1) + ' of ' + set.length : '';
    orig.href = original; orig.textContent = /\.pdf$/i.test(original) ? 'Open original PDF' : 'Open original';
    function reveal() {
      if (mine !== turn || !dlg.open) return;
      if (!size[0]) size = [big.img.naturalWidth || 1600, big.img.naturalHeight || 1000];
      fit(); img.src = picture(a); img.classList.remove('loading');
      if (set.length > 1) [1, -1].forEach(function (d) { load(set[(at + d + set.length) % set.length]); });
    }
    if (big.done) return reveal();
    img.src = BLANK; img.classList.add('loading'); fit();
    big.wait.then(reveal);
  }
  function build() {
    dlg = make('dialog', 'viewer'); dlg.setAttribute('aria-label', 'Image viewer');
    var close = button('viewer-close', 'Close', 'M6 6l12 12M18 6L6 18'), text = make('span', 'viewer-text');
    fig = make('figure', 'viewer-figure'); foot = make('figcaption', 'viewer-caption');
    img = make('img', 'viewer-image'); img.src = BLANK; cap = make('span', 'viewer-words'); count = make('span', 'viewer-count'); text.append(cap, ' ', count); text.setAttribute('aria-live', 'polite'); orig = make('a', 'viewer-original');
    prev = button('viewer-prev', 'Previous image', 'M15 5l-7 7 7 7'); next = button('viewer-next', 'Next image', 'M9 5l7 7-7 7');
    foot.append(text, orig); fig.append(img, foot); dlg.append(close, prev, fig, next); document.body.append(dlg);
    close.addEventListener('click', function () { dlg.close(); });
    prev.addEventListener('click', function () { show(at - 1); });
    next.addEventListener('click', function () { show(at + 1); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target === fig) dlg.close(); });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' && set.length > 1) { e.preventDefault(); show(at - 1); }
      if (e.key === 'ArrowRight' && set.length > 1) { e.preventDefault(); show(at + 1); }
    });
    // swipe between photos on a touch screen, unless the reader has pinched to zoom in
    fig.addEventListener('touchstart', function (e) { touch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
    fig.addEventListener('touchend', function (e) {
      if (!touch || set.length < 2 || e.touches.length || (window.visualViewport && visualViewport.scale > 1.05)) return;
      var x = e.changedTouches[0].clientX - touch[0], y = e.changedTouches[0].clientY - touch[1]; touch = null;
      if (Math.abs(x) > 45 && Math.abs(x) > 1.6 * Math.abs(y)) show(at + (x < 0 ? 1 : -1));
    }, { passive: true });
    window.addEventListener('resize', fit);
    dlg.addEventListener('close', function () { if (dlg.open) return; turn++; document.documentElement.classList.remove('viewing'); img.src = BLANK; });
  }
  function link(e) {
    var a = e.target.closest && e.target.closest('main a[href]');
    return a && a.querySelector('img') && IMAGE.test(a.pathname) && !a.closest('.viewer') ? a : null;
  }
  // start fetching as soon as someone is about to open a picture
  ['pointerover', 'focusin', 'touchstart'].forEach(function (t) {
    document.addEventListener(t, function (e) { var a = link(e); if (a && !(navigator.connection && navigator.connection.saveData)) load(a); }, { passive: true });
  });
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = link(e);
    if (!a) return;
    e.preventDefault();
    if (!dlg) build();
    var grid = a.closest('.photo-grid');
    set = grid ? Array.prototype.slice.call((a.closest('.pfold-body') || grid).querySelectorAll('.photo-grid a[href]')) : [a];
    dlg.classList.toggle('single', set.length < 2);
    document.documentElement.classList.add('viewing');
    a.focus({ preventScroll: true });                      // Safari doesn't focus a clicked link, so the viewer had nothing to hand focus back to
    dlg.showModal(); show(set.indexOf(a));
  });
})();
