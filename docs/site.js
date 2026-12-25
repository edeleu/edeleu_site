/* Two small conveniences for edeleu.com. Everything works without this file:
   figures and photos open as plain images, and BibTeX can be selected by hand. */
(function () {
  'use strict';

  /* ---- A link to something inside a closed section opens that section ---- */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#"]'),
        el = a && document.getElementById(a.getAttribute('href').slice(1)),
        d = el && el.closest('details');
    for (; d; d = d.parentElement.closest('details')) d.open = true;
  });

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

  /* ---- Viewer: figures and photos open over the page instead of leaving it ---- */
  if (!window.HTMLDialogElement || !HTMLDialogElement.prototype.showModal) return;
  var IMAGE = /\.(jpe?g|png|svg|webp)$/i, dlg, img, cap, orig, prev, next, wait, set = [], at = 0;

  function make(tag, cls, text) { var e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; }
  function button(cls, label, path) {
    var b = make('button', cls); b.type = 'button'; b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true"><path d="' + path + '" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    return b;
  }
  function build() {
    dlg = make('dialog', 'viewer'); dlg.setAttribute('aria-label', 'Image viewer');
    var fig = make('figure', 'viewer-figure'), foot = make('figcaption', 'viewer-caption'), close = button('viewer-close', 'Close', 'M6 6l12 12M18 6L6 18');
    img = make('img', 'viewer-image'); cap = make('span', 'viewer-text'); cap.setAttribute('aria-live', 'polite'); orig = make('a', 'viewer-original', 'Open original');
    prev = button('viewer-prev', 'Previous image', 'M15 5l-7 7 7 7'); next = button('viewer-next', 'Next image', 'M9 5l7 7-7 7');
    foot.append(cap, orig); fig.append(img, foot); dlg.append(close, prev, fig, next); document.body.append(dlg);
    close.addEventListener('click', function () { dlg.close(); });
    prev.addEventListener('click', function () { show(at - 1); });
    next.addEventListener('click', function () { show(at + 1); });
    dlg.addEventListener('click', function (e) { if (e.target === dlg || e.target === fig) dlg.close(); });
    dlg.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft' && set.length > 1) { e.preventDefault(); show(at - 1); }
      if (e.key === 'ArrowRight' && set.length > 1) { e.preventDefault(); show(at + 1); }
    });
    dlg.addEventListener('close', function () { if (dlg.open) return; document.documentElement.classList.remove('viewing'); img.removeAttribute('src'); });
  }
  function show(i) {
    at = (i + set.length) % set.length;
    var a = set[at], small = a.querySelector('img'), f = a.closest('figure'), p = a.closest('.project'), c = f ? f.querySelector('figcaption') : p && p.querySelector('.cap'), full = a.href;
    img.alt = small.alt; if (a.querySelectorAll('img').length > 1) img.src = full; else img.src = small.currentSrc || small.src;
    img.style.setProperty('--w', (small.naturalWidth || small.getAttribute('width')) + 'px');
    img.classList.toggle('vector', /\.svg$/i.test(full));
    cap.textContent = c ? c.textContent : ''; orig.href = full;
    // originals can be 4 MB: fetch them on larger screens, and leave them behind the link on phones
    clearTimeout(wait);
    var lean = Math.min(window.innerWidth, window.innerHeight) < 700 && /\.jpe?g$/i.test(full) || (navigator.connection && navigator.connection.saveData);
    if (lean) return;
    wait = setTimeout(function () {                    // skipping through photos does not fetch every original
      var big = new Image(); big.src = full;
      (big.decode ? big.decode() : new Promise(function (r, x) { big.onload = r; big.onerror = x; })).then(function () {
        if (set[at] === a && dlg.open) { img.src = full; img.style.setProperty('--w', (big.naturalWidth || 1600) + 'px'); }
      }, function () {});
    }, 250);
  }
  document.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest && e.target.closest('main a[href]');
    if (!a || !a.querySelector('img') || !IMAGE.test(a.pathname) || a.closest('.route-map')) return;
    e.preventDefault();
    if (!dlg) build();
    var grid = a.closest('.photo-grid');
    set = grid ? Array.prototype.slice.call((a.closest('.pfold-body') || grid).querySelectorAll('.photo-grid a[href]')) : [a];
    dlg.classList.toggle('single', set.length < 2);
    document.documentElement.classList.add('viewing');
    dlg.showModal(); show(set.indexOf(a));
  });
})();
