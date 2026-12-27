/* The quantum Hall demo in projects.html: controls, pictures, and the shared plot. The physics is in quantum-hall-worker.js.
   Samples are shared only when a visitor presses a button with the box ticked: size, seed, energies, and Chern numbers, nothing else. */
(function () {
  'use strict';
  var box = document.getElementById('qh-demo');
  if (window.frameElement || !box || !window.Worker || !window.crypto || !box.querySelector) return;
  box.hidden = false;

  // theta points per side: at or just above the 99.9% line in Fig. 3 of the report. share and trials: Table 1 of the report.
  var SIZES = { 16: { nt: 50, share: '15.05', trials: 191478 }, 32: { nt: 54, share: '12.93', trials: 521472 }, 64: { nt: 58, share: '11.27', trials: 96957 } },
      API = window.edeleuAPI || '', P = 150, BINS = 48, EMIN = -6, DE = 0.25,
      $ = function (c) { return box.querySelector('.' + c); }, form = $('qh-controls'), run = $('qh-run'), loop = $('qh-loop'), note = $('qh-note'), bar = $('qh-bar'),
      canvas = $('qh-canvas'), levels = $('qh-levels'), pick = $('qh-pick'), words = $('qh-state'), hist = $('qh-hist'), total = $('qh-total'), agree = $('qh-agree'), shareRow = $('qh-share'), looks = $('qh-looks'), key = $('qh-key'), back = $('qh-back'), next = $('qh-next'), thread = $('qh-thread'), dial = $('qh-dial'), moved = $('qh-moved'), newest = $('qh-newest'), view = $('qh-view'),
      pool = [], waiting = {}, ids = 0, busy = false, looping = false, sample = null, mine = {}, shared = null, offline = false, timer = 0, streak = 0, again = false, mapping = false, quiet = 0, holding = false, latest = null, fresh = 0, chosen = 0, held = null, WIDE = 1100, HIGH = 1100, turn = 0.62, lift = 0, tips = 0, tour = 0, toured = false, threading = null;
  canvas.width = WIDE; canvas.height = HIGH;

  function size() { return +form.elements.n.value; }
  function plain(x) { return x.toLocaleString('en-US'); }
  function signed(c) { return c > 0 ? '+' + c : c < 0 ? '\u2212' + -c : '0'; }
  function empty() { return { samples: 0, all: new Array(BINS).fill(0), extended: new Array(BINS).fill(0) }; }

  /* ---- Workers ---- */
  function ask(i, message, onRow) {
    if (!pool[i]) {
      pool[i] = new Worker('quantum-hall-worker.js');
      pool[i].onmessage = function (e) { var w = waiting[e.data.id]; if (!w) return; if (e.data.type === 'row') return w.row && w.row(); delete waiting[e.data.id]; w.done(e.data); };
      pool[i].onerror = function () { halt('worker'); };
    }
    message.id = ++ids;
    return new Promise(function (done, fail) { waiting[message.id] = { done: done, fail: fail, row: onRow, on: i }; pool[i].postMessage(message); });
  }
  function halt(why) {                                    // end all work; the next request starts fresh workers. Stop leaves the worker that draws electrons alone.
    pool.forEach(function (w, i) { if (why !== 'stopped' || i !== VIEW) { w.terminate(); delete pool[i]; } });
    Object.keys(waiting).forEach(function (id) { var w = waiting[id]; if (pool[w.on]) return; delete waiting[id]; w.fail(new Error(why)); });
  }
  var VIEW = 6;                                           // this worker only draws electrons, so the picture never waits for a running simulation
  var cores = Math.max(1, Math.min(6, Math.floor((navigator.hardwareConcurrency || 2) / 2)));

  /* ---- One sample ---- */
  function start(share) {
    if (busy) return;
    clearTimeout(timer); busy = true; run.setAttribute('aria-disabled', 'true');
    var began = Date.now();
    var n = size(), nt = SIZES[n].nt, seed = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (b) { return (b + 256).toString(16).slice(1); }).join(''),
        rows = nt - 1, k = Math.min(cores, n === 16 ? 2 : 6), done = 0, parts = [], i, s = { n: n, nt: nt, seed: seed, shared: false, example: !share };
    if (!looping) note.textContent = 'Solving ' + plain(nt * nt) + ' versions of the problem, one for each pair of boundary angles.';
    bar.style.transform = 'scaleX(0)';
    ask(0, { type: 'open', n: n, seed: seed, size: P }).then(function (r) {
      s.energies = r.energies; s.picture = r.picture; s.raw = r.raw; s.rawSize = r.rawSize;
      // while it keeps running, the last finished sample stays up until the next one is ready
      if (!looping || !sample || sample.n !== n) { tour++; sample = s; unthread(); paint(); ticks(); pick.disabled = true; words.textContent = 'Computing Chern numbers.'; }
      for (i = 0; i < k; i++) parts.push(ask(i, { type: 'rows', n: n, nt: nt, seed: seed, from: Math.round(i * rows / k), to: Math.round((i + 1) * rows / k) }, function () { bar.style.transform = 'scaleX(' + ++done / rows + ')'; }));
      return Promise.all(parts);
    }).then(function (all) {
      var c = Array.from({ length: n }, function (_, j) { return all.reduce(function (t, a) { return t + a.sum[j]; }, 0) / (2 * Math.PI) + 1 / n; }), whole = c.map(Math.round);
      s.ok = c.every(function (x, j) { return Math.abs(x - whole[j]) < 1e-6; }) && whole.reduce(function (a, b) { return a + b; }, 0) === 1;
      s.chern = whole;
      if (s.ok) count(s);
      finish(s);
      if (s.ok && share && API && form.elements.share.checked) send(s);      // the result is already up; sharing doesn't hold it back
    }).catch(function (e) {
      if (e.message === 'stopped') return;
      rest('The simulation could not run in this browser.');
    }).then(function () {
      busy = false; run.removeAttribute('aria-disabled'); bar.style.transform = 'scaleX(0)';
      if (again) { again = false; start(false); return; }                                    // the size was changed during the run
      if (!looping) return;
      if (++streak >= 500) rest('That was 500 samples in a row. Press Keep running for more.');
      else if (box.open && !document.hidden) timer = setTimeout(function () { if (looping) start(true); }, Math.max(60, began + 1150 - Date.now()));      // the server takes up to 60 samples a minute from one visitor
    });
  }
  function rest(why) { looping = false; hold(false); button(); if (why) note.textContent = why; else if (ready()) tell(sample); }
  function count(s) {                                     // this visitor's own histogram
    var h = mine[s.n] || (mine[s.n] = empty()); h.samples++;
    s.energies.forEach(function (e, j) { var b = Math.max(0, Math.min(BINS - 1, Math.floor((e - EMIN) / DE))); h.all[b]++; if (s.chern[j]) h.extended[b]++; });
  }
  // Picking a state while it keeps running holds that sample on screen, until the visitor asks for the new ones. How it is drawn never does.
  function hold(on) {
    on = on && looping;
    if (on === holding) return;
    holding = on; latest = null; fresh = 0; newest.hidden = !on;
    if (on) holdNote();
  }
  function holdNote() {
    note.textContent = 'Still running' + (fresh ? ', with ' + fresh + ' new sample' + (fresh === 1 ? '' : 's') + ' since you picked a state' : '') + '. This sample stays up while you explore it.';
    newest.textContent = 'Show new samples' + (fresh ? ' (' + fresh + ')' : '');
  }
  function finish(s) {
    if (!s.ok) { if (!holding) note.textContent = 'This one didn\u2019t pass the check (Chern numbers must add up to 1), so it was thrown out. Try another.'; if (sample === s) words.textContent = ''; plot(); return; }
    if (holding && sample.n === s.n) { latest = s; fresh++; holdNote(); plot(); return; }
    plot(); show(s);
  }
  function show(s) {
    var best = 0;
    sample = s; tell(s); words.setAttribute('aria-live', 'off');
    s.chern.forEach(function (c, j) { if (c && (!s.chern[best] || Math.abs(s.energies[j]) < Math.abs(s.energies[best]))) best = j; });
    ticks();
    if (s.example && !toured && !calm()) sweep(s, best); else choose(best);
  }
  function tell(s) {                                      // the line under the buttons, once a sample is done and again once it is shared
    var k = s.chern.filter(Boolean).length;
    if (holding) return holdNote();
    if (s.example) { note.textContent = API ? 'An example to start with. It isn\u2019t added to the shared plot.' : 'An example to start with.'; return; }
    note.textContent = (s.shared ? 'Added to the shared plot. ' : s.full ? 'The shared plot isn\u2019t taking more samples right now, so this one stays here. ' : s.lost ? 'The shared plot couldn\u2019t be reached, so this one stays here. ' : '') +
      (k === 1 ? 'One state is extended, with Chern number 1.' : k + ' of ' + s.n + ' states are extended, and their Chern numbers add up to 1.');
  }
  // the first time, run up from the lowest state, so it is clear that the handle moves and the picture follows
  function sweep(s, last) {
    var j = 0, mineNow = ++tour; toured = true;
    (function step() { if (mineNow !== tour || sample !== s) return; choose(j); if (j++ < last) setTimeout(step, 1900 / (last + 1)); })();
  }

  /* ---- The picture: the disorder, and the chosen electron over it ---- */
  function mix(a, b, t) { return a + (b - a) * t; }
  function at(v, side, x, y) {                            // v between its grid points; the sample wraps around
    var a = Math.floor(x * side), b = Math.floor(y * side), s = x * side - a, t = y * side - b, c, d;
    a %= side; b %= side; c = (a + 1) % side; d = (b + 1) % side;
    return mix(mix(v[b * side + a], v[b * side + c], s), mix(v[d * side + a], v[d * side + c], s), t);
  }
  // two sets of colors: a glow on dark green relief, or violet over sage valleys and clay hills
  var GLOW = [[0, 23, 53, 42], [0.22, 60, 84, 92], [0.45, 137, 116, 170], [0.7, 226, 170, 148], [1, 255, 246, 226]], VIOLET = [0, 62, 34, 112], PAPER = [0, 250, 251, 248], SAGE = [0, 104, 150, 90], CLAY = [0, 203, 124, 74];
  function ramp(t, x) { for (var n = 0; n < 3 && t > GLOW[n + 1][0]; n++); return mix(GLOW[n][x], GLOW[n + 1][x], (t - GLOW[n][0]) / (GLOW[n + 1][0] - GLOW[n][0])); }
  function set(name) { return looks.querySelector('input[name="' + name + '"]:checked').value; }
  function calm() { return window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  function paint() {
    if (!sample) return;
    var raw = set('noise') === 'raw', v = raw ? sample.raw : sample.picture, o = { v: v, side: raw ? sample.rawSize : P, raw: raw, violet: set('look') === 'violet', d: set('electron') === 'on' && sample.density,
      soft: Math.sqrt(sample.n / 64),                     // peaks are lower in a smaller sample, so its scale is shorter
      sd: Math.sqrt(v.reduce(function (t, x) { return t + x * x; }, 0) / v.length) };
    (lift ? solid : flat)(canvas.getContext('2d'), o);
    if (lift === 0 || lift === 1) scale(canvas.getContext('2d'), o);
  }
  // 2D, from straight above. The density is on one scale for every state: its average over the sample is 1.
  var sheet = document.createElement('canvas');
  function flat(g, o) {
    var W = o.raw ? o.side * Math.round(360 / o.side) : 300, k = 0, x, y, u, w, c, e, t, z, r, px, step = 1 / (o.raw ? o.side : P), slope = 1.6 / o.soft, f = sheet.getContext('2d'), im;
    function here(a, b) { return o.raw ? o.v[(Math.floor(b * o.side + 1e-6) + o.side) % o.side * o.side + (Math.floor(a * o.side + 1e-6) + o.side) % o.side] : at(o.v, o.side, (a + 1) % 1, (b + 1) % 1); }      // raw noise is drawn point by point
    sheet.width = sheet.height = W; im = f.createImageData(W, W); px = im.data;
    for (y = 0; y < W; y++) for (x = 0; x < W; x++, k += 4) {
      u = x / W; w = y / W; e = o.d ? Math.max(0, at(o.d, P, u, w)) : 0; px[k + 3] = 255;
      if (o.violet) {
        z = here(u, w) / (2.3 * o.sd); r = 0.92 * Math.pow(Math.min(1, Math.abs(z)), 0.8); t = 0.94 * (1 - Math.exp(-e / (3.2 * o.soft)));
        r *= 1 - 0.85 * t;                                // the hills fade under the electron, so violet stays violet
        for (c = 1; c < 4; c++) px[k + c - 1] = mix(mix(PAPER[c], (z < 0 ? SAGE : CLAY)[c], r), VIOLET[c], t);
      } else {                                            // slopes that face the top left are lit; raw noise is simply brighter where it is higher
        z = here(u, w) / o.sd; r = Math.max(-1, Math.min(1, o.raw ? z / 2 : slope * (here(u + step, w) - here(u - step, w) + here(u, w + step) - here(u, w - step)) / o.sd));
        t = 1 - Math.exp(-e / (3.6 * o.soft)); z = 0.5 + 0.5 * Math.tanh(z / 1.9);
        for (c = 1; c < 4; c++) px[k + c - 1] = o.d ? ramp(t, c) * (1 + 0.18 * r * (1 - 0.7 * t)) + 11 * r * (1 - 0.7 * t) : mix([0, 24, 55, 43][c], [0, 66, 107, 87][c], z) * (1 + 0.4 * r);
      }
    }
    f.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(sheet, 0, 0, WIDE, HIGH);
  }
  // 3D: height is the disorder. lift runs from 0, lying flat, to 1.
  var foot = 0.06;                                        // how far the base lies below the middle height, as a share of the picture
  function solid(g, o) {
    // a coarser surface keeps the turning smooth
    var moving = held !== null || lift < 1 || threading, G = moving ? (o.raw ? o.side : 60) : o.raw ? 2 * o.side : 120, C = G + 1, ca = Math.cos(turn * lift), sa = Math.sin(turn * lift), S = mix(1, 0.62, lift) * WIDE,
        full = (o.raw ? 0.08 : { 16: 0.13, 32: 0.108, 64: 0.09 }[sample.n]) * S, amp = full * lift, tilt = mix(1, 0.74, lift), low = 0, deep, walls = o.violet ? ['#b9c8b2', '#a9baa2'] : ['#10291f', '#0c221a'],
        h = new Float32Array(C * C), e = new Float32Array(C * C), X = new Float32Array(C * C), Y = new Float32Array(C * C),
        i, j, k, a, b, c, x, y, w, f, t, n, nx, ny, L, z, base, base2, col, one;
    for (j = 0; j < C; j++) for (i = 0; i < C; i++) {
      k = j * C + i; x = i / G - 0.5; y = j / G - 0.5; w = x * sa + y * ca; f = S / (1 - 0.22 * lift * w);
      h[k] = Math.tanh(at(o.v, o.side, i / G, j / G) / (1.9 * o.sd));
      e[k] = o.d ? 1 - Math.exp(-Math.max(0, at(o.d, P, i / G, j / G)) / (3.2 * o.soft)) : 0;
      X[k] = WIDE / 2 + (x * ca - y * sa) * f; Y[k] = (0.5 - 0.035 * lift) * HIGH + w * tilt * f - h[k] * amp * f / S;
    }
    for (i = 0; i < C; i++) low = Math.min(low, h[i], h[i * C]);                                             // the base lies below the lowest point of every edge, so no valley cuts through it
    foot = Math.max(0.06, 0.015 - low * 1.2 * full / WIDE); deep = foot * WIDE * lift;
    g.clearRect(0, 0, WIDE, HIGH); g.lineWidth = 2; g.lineJoin = 'round';                                    // the outline of each tile closes the seams
    for (var J = 0; J < G; J++) for (var I = 0; I < G; I++) {                                                // back to front
      i = sa >= 0 ? I : G - 1 - I; j = ca > 0 ? J : G - 1 - J; k = j * C + i; a = k + 1; b = k + C + 1; c = k + C;
      nx = (h[a] - h[k] + h[b] - h[c]) * G * full / S / 2; ny = (h[c] - h[k] + h[b] - h[a]) * G * full / S / 2;
      L = Math.max(0, ((nx * ca - ny * sa) * 0.68 + 0.74) / Math.sqrt(nx * nx + ny * ny + 1));              // light from the left
      t = (e[k] + e[a] + e[b] + e[c]) / 4; z = (h[k] + h[b]) / 2; col = 'rgb(';
      for (x = 1; x < 4; x++) {
        if (o.violet) one = mix(mix(PAPER[x], (z < 0 ? SAGE : CLAY)[x], 0.95 * Math.pow(Math.abs(z), 0.85) * (1 - 0.85 * t)) * (0.62 + 0.5 * L), VIOLET[x] * (0.7 + 0.5 * L), 0.95 * t);
        else one = mix(mix([0, 26, 60, 47][x], [0, 66, 107, 87][x], z / 2 + 0.5) * (0.45 + 0.75 * L), ramp(0.12 + 0.88 * t, x) * (0.76 + 0.33 * L), Math.min(1, 1.25 * t));
        col += Math.min(255, Math.round(one)) + (x < 3 ? ',' : ')');
      }
      g.fillStyle = g.strokeStyle = col; g.beginPath(); g.moveTo(X[k], Y[k]); g.lineTo(X[a], Y[a]); g.lineTo(X[b], Y[b]); g.lineTo(X[c], Y[c]); g.closePath(); g.fill(); g.stroke();
    }
    [[sa >= 0 ? G : 0, 0, 0, 1, walls[0]], [0, ca > 0 ? G : 0, 1, 0, walls[1]]].forEach(function (q) {        // the two cut faces toward the reader
      g.beginPath();
      for (n = 0; n <= G; n++) { k = (q[1] + n * q[3]) * C + q[0] + n * q[2]; g[n ? 'lineTo' : 'moveTo'](X[k], Y[k]); if (!n) base = k; base2 = k; }
      g.lineTo(X[base2], Y[base2] + h[base2] * amp + deep); g.lineTo(X[base], Y[base] + h[base] * amp + deep); g.closePath(); g.fillStyle = q[4]; g.fill();
    });
  }
  // The scale bar is two magnetic lengths. N flux quanta fill the sample, so each side is sqrt(2 pi N) magnetic lengths.
  function scale(g, o) {
    var css = WIDE / (canvas.clientWidth || 400), size = 14 * css, long = 2 / Math.sqrt(2 * Math.PI * sample.n), ink = o.violet ? '#1b231f' : '#fff', x, y, a, b, ca = Math.cos(turn), sa = Math.sin(turn), S = 0.62 * WIDE, small = 0.7 * size, w1, w2, front, q;
    function text(cx, cy) {                               // 2 l_B, with a real subscript
      g.textBaseline = 'alphabetic'; g.fillStyle = ink;
      g.font = '600 ' + size + 'px system-ui, sans-serif'; w1 = g.measureText('2\u2113').width; g.font = '600 ' + small + 'px system-ui, sans-serif'; w2 = g.measureText('B').width;
      g.fillText('B', cx - (w1 + w2) / 2 + w1, cy + 0.22 * size); g.font = '600 ' + size + 'px system-ui, sans-serif'; g.fillText('2\u2113', cx - (w1 + w2) / 2, cy);
    }
    g.lineCap = 'butt'; g.lineWidth = 3 * css;
    if (!lift) {                                          // on a small plate in the corner, so it reads over any color
      a = long * WIDE; b = Math.max(a, 2.4 * size) + 20 * css; x = 10 * css; y = HIGH - 10 * css;
      g.fillStyle = o.violet ? 'rgba(250,251,248,.86)' : 'rgba(16,37,29,.78)'; g.beginPath(); if (g.roundRect) g.roundRect(x, y - 38 * css, b, 38 * css, 4 * css); else g.rect(x, y - 38 * css, b, 38 * css); g.fill();
      g.strokeStyle = ink; g.beginPath(); g.moveTo(x + (b - a) / 2, y - 10 * css); g.lineTo(x + (b + a) / 2, y - 10 * css); g.stroke(); text(x + b / 2, y - 18 * css);
      return;
    }
    // in 3D it lies along the near edge of the block, in the same perspective
    front = Math.abs(ca) >= Math.abs(sa);
    q = [-1, 1].map(function (d) { var m = d * long / 2, u = front ? m : (sa >= 0 ? 0.5 : -0.5), v = front ? (ca > 0 ? 0.5 : -0.5) : m, w = u * sa + v * ca, f = S / (1 - 0.22 * w); return [WIDE / 2 + (u * ca - v * sa) * f, 0.465 * HIGH + w * 0.74 * f + foot * WIDE + 9 * css]; });
    g.strokeStyle = ink; g.beginPath(); g.moveTo(q[0][0], q[0][1]); g.lineTo(q[1][0], q[1][1]); g.stroke();
    text((q[0][0] + q[1][0]) / 2 + (q[1][0] === q[0][0] ? 0 : (q[1][1] - q[0][1]) / (q[1][0] - q[0][0])) * -10 * css, Math.max((q[0][1] + q[1][1]) / 2, 0) + size + 7 * css);
  }
  // lay the map flat, or raise it into hills
  function tip(to) {
    var from = lift, mineNow = ++tips, began = 0;
    if (calm() || !sample) { lift = to; return paint(); }
    requestAnimationFrame(function step(now) {
      if (mineNow !== tips) return;
      began = began || now; var t = Math.min(1, (now - began) / 520);
      lift = t === 1 ? to : mix(from, to, t * t * (3 - 2 * t)); paint();
      if (t < 1) requestAnimationFrame(step);
    });
  }
  // say what the picture shows, for the settings in use
  function describe() {
    var solidNow = set('view') === '3d', violet = set('look') === 'violet', on = set('electron') === 'on', raw = set('noise') === 'raw';
    canvas.dataset.view = set('view'); canvas.dataset.look = set('look');
    if (solidNow) canvas.tabIndex = 0; else canvas.removeAttribute('tabindex');
    key.innerHTML = (violet ? 'The random disorder is high in clay and low in sage' : solidNow ? 'The hills and valleys are the random disorder' : raw ? 'The grain is the random disorder, brighter where it is higher' : 'The relief is the random disorder, lit from the top left') +
      (on ? ', and ' + (violet ? 'violet' : 'the glow') + ' is where the chosen electron is likely to be. ' : '. ') + (solidNow ? 'Drag to turn it. ' : '') +
      (raw ? 'The electron feels only the smoothed version, averaged over its orbit. ' : 'The disorder is averaged over the electron\u2019s orbit, as the electron feels it. ') +
      'The scale bar is two magnetic lengths, 2\u2113<sub>B</sub>, about the width of that orbit: 16\u00a0nm in a 10-tesla field. Opposite edges join up' + (on ? ', so an electron can cross them. In a small sample, even an extended state can look bunched up.' : '.');
    canvas.setAttribute('aria-label', (solidNow ? 'The disorder as a landscape of hills and valleys' : 'A map of the disorder') + (on && sample && sample.chern ? ', with the places where the electron in state ' + (chosen + 1) + ' is likely to be in ' + (violet ? 'violet' : 'bright colors') : '') + '.' + (solidNow ? ' The left and right arrow keys turn it.' : ''));
  }
  // the lines and the handle run from this sample's lowest energy to its highest
  function low() { return sample.energies[0]; }
  function span() { return sample.energies[sample.n - 1] - low(); }
  function place(e) { return 100 * (e - low()) / span(); }
  function ticks() {
    var other = false;
    levels.textContent = ''; pick.min = low(); pick.max = low() + span();
    sample.energies.forEach(function (e, j) {
      var i = document.createElement('i'), c = sample.chern ? sample.chern[j] : 0;
      if (c > 1 || c < -1) other = true;
      i.style.left = place(e) + '%'; i.className = c > 1 || c < -1 ? 'more-than-one' : c === 1 ? 'plus' : c === -1 ? 'minus' : ''; levels.append(i);
    });
    $('qh-other').hidden = !other;
  }
  function choose(j) {
    var s = sample, c = s.chern[j];
    unthread(); unpin();
    chosen = j; pick.disabled = false; pick.value = s.energies[j];
    Array.prototype.forEach.call(levels.children, function (e, k) { e.toggleAttribute('data-on', k === j); });
    var name = document.createElement('b'); name.textContent = 'State ' + (j + 1) + ' of ' + s.n;
    words.replaceChildren(name, (c ? ' Extended' : ' Localized') + ', with Chern number ' + signed(c));
    pick.setAttribute('aria-valuetext', name.textContent + ':' + words.lastChild.textContent);
    back.setAttribute('aria-disabled', j === 0); next.setAttribute('aria-disabled', j === s.n - 1); describe(); map();
  }
  function map() {                                        // one density map at a time, so the picture keeps up while the handle moves
    if (mapping || !sample.chern) return;
    var s = sample, j = chosen; mapping = true;
    ask(VIEW, { type: 'state', n: s.n, seed: s.seed, state: j, size: P }).then(function (r) {
      mapping = false;
      if (sample === s) { s.density = r.picture; paint(); }
      if (sample !== s || chosen !== j) map();
    }, function () { mapping = false; });
  }

  /* ---- Twist the edges: theta_x makes one full turn (one flux quantum, as in Laughlin's argument), and the chosen electron answers ---- */
  var HINT = 'Try it on a tall line first, then on a short one near either end.';
  function unthread() {
    threading = null; thread.lastElementChild.textContent = 'Twist the edges'; dial.style.strokeDashoffset = 1; if (moved.textContent !== HINT) moved.textContent = HINT;
    thread.setAttribute('aria-disabled', !ready());
  }
  // The button sits below the picture, which has often scrolled away by then: pin it to the top of the window, over the text, so both stay in view.
  function pin() {
    var tall = view.offsetHeight, under;
    if (tall + thread.offsetHeight + 100 > innerHeight) { if (view.getBoundingClientRect().top < 0) view.scrollIntoView(); return; }      // no room for both
    removeEventListener('scroll', unpin); view.classList.add('pinned');
    under = tall + 24 - thread.getBoundingClientRect().top;
    if (under > 0) scrollBy(0, -under);
  }
  function unpin() { view.classList.remove('pinned'); }
  function flux(s, j) {                                   // once the picture of that state is up
    if (sample !== s || chosen !== j || threading) return;
    if (mapping || !s.density) { setTimeout(flux, 30, s, j); return; }
    var K = s.n === 64 ? 36 : 48, frames = [], run = threading = {}, then = 0, now = 0, most = 0, start = s.density;
    tour++; hold(true); pin(); frames[0] = frames[K] = start;
    [600, 1200].forEach(function (t) { setTimeout(function () { if (threading === run) pin(); }, t); });      // again, in case the page was still scrolling
    looks.querySelector('[name="electron"][value="on"]').checked = true; describe();
    thread.lastElementChild.textContent = 'Stop'; moved.textContent = 'Twisting. Watch the electron.';
    (function load(i) {                                   // frame i has i / K of a flux quantum
      if (threading !== run || i === K) return;
      ask(VIEW, { type: 'state', n: s.n, seed: s.seed, state: j, size: P, flux: i / K }).then(function (r) {
        frames[i] = r.picture; load(i + 1);
        most = Math.max(most, r.picture.reduce(function (t, x, k) { return t + Math.abs(x - start[k]); }, 0) / 2 / (P * P));
      }, function () { if (threading === run) { s.density = start; unthread(); paint(); } });
    })(1);
    requestAnimationFrame(function step(t) {
      if (threading !== run || sample !== s) return;
      var a, b, f, mid;
      if (then && frames[Math.floor(now) + 1]) now = Math.min(K, now + Math.min(100, t - then) / 6000 * K);
      then = t; a = frames[Math.floor(now)]; b = frames[Math.min(K, Math.floor(now) + 1)]; f = now % 1;
      if (b) { mid = new Float32Array(P * P); for (var k = 0; k < mid.length; k++) mid[k] = mix(a[k], b[k], f); s.density = mid; paint(); }
      dial.style.strokeDashoffset = 1 - now / K;
      if (now < K) return requestAnimationFrame(step);
      s.density = start; unthread(); paint(); told(s, j, most); addEventListener('scroll', unpin, { once: true, passive: true });
    });
  }
  function told(s, j, most) {
    var c = s.chern[j], other = s.chern.findIndex(Boolean), b = document.createElement('button'), share = Math.round(100 * most);
    if (c) other = 0;                                     // the lowest state: strongly localized, so it barely moves
    else s.chern.forEach(function (x, k) { if (x && Math.abs(s.energies[k]) < Math.abs(s.energies[other])) other = k; });
    b.type = 'button'; b.className = 'qh-other-kind'; b.textContent = c ? 'Try a localized state' : 'Try an extended state';
    b.addEventListener('click', function () { if (sample !== s) return; thread.focus({ preventScroll: true }); go(other); pin(); flux(s, other); });
    moved.replaceChildren((share < 1 ? 'Less than 1%' : (share < 10 ? 'Only ' : 'As much as ') + share + '%') + ' of this ' + (c ? 'extended' : 'localized') + ' electron moved during the turn. Now it is back where it started. ', b);
  }

  function plot() {
    var n = size(), h = shared ? shared.sizes[n] : mine[n], all, ext, top, i, b;
    if (!h) h = empty();
    top = Math.max.apply(null, h.all.concat(1));
    if (!hist.firstChild) for (i = 4; i < BINS - 4; i++) { b = document.createElement('i'); b.append(document.createElement('b')); hist.append(b); }
    for (i = 4; i < BINS - 4; i++) { b = hist.children[i - 4]; b.style.height = 100 * h.all[i] / top + '%'; b.firstChild.style.height = (h.all[i] ? 100 * h.extended[i] / h.all[i] : 0) + '%'; }
    all = h.samples * n; ext = h.extended.reduce(function (a, b) { return a + b; }, 0);
    total.textContent = h.samples ? plain(h.samples) + (h.samples === 1 ? ' sample' : ' samples') + (shared ? ' run by visitors so far' : ' on this page so far') + ', or ' + plain(all) + ' states.' + (offline ? ' The shared plot can\u2019t be reached right now, so these are only yours.' : '') :
      offline ? 'The shared plot can\u2019t be reached right now. Samples you run will show here.' : API && !shared ? 'Loading the shared plot.' : 'No samples of this size yet. Yours can be the first.';
    agree.textContent = h.samples ? (100 * ext / all).toFixed(h.samples < 100 ? 0 : 1) + '% of them are extended. In my own runs of ' + plain(SIZES[n].trials) + ' samples, ' + SIZES[n].share + '% were.' : '';
  }

  /* ---- The shared plot ---- */
  function valid(r) { if (!r.ok) throw new Error(r.status); return r.json(); }
  function fetchShared() {
    if (!API) return;
    fetch(API + '/qh/summary').then(valid).then(function (d) { if (!d.sizes) throw new Error('no sizes'); return d; }).then(function (d) { shared = d; offline = false; plot(); }, function () { offline = !shared; plot(); });
  }
  function send(s) {
    if (Date.now() < quiet) { s.full = true; tell(s); return; }                              // it was full a moment ago: don't keep asking
    var stop = window.AbortController && new AbortController(), wait = setTimeout(function () { if (stop) stop.abort(); }, 8000);
    fetch(API + '/qh/samples', { method: 'POST', signal: stop ? stop.signal : undefined, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ v: 1, n: s.n, nt: s.nt, seed: s.seed, e: Array.from(s.energies, function (e) { return +e.toFixed(6); }), c: s.chern }) })
      .then(valid).then(function (d) { s.shared = true; offline = false; if (shared) shared.sizes[s.n] = d.sizes[s.n]; else fetchShared(); },
        function (e) { if (e.message === '429') { s.full = true; quiet = Date.now() + 6e5; } else { s.lost = true; offline = !shared; } })
      .then(function () { clearTimeout(wait); if (sample === s && (looping || !busy) && streak < 500) tell(s); if (s.n === size()) plot(); });
  }

  /* ---- Controls ---- */
  function button() { loop.textContent = looping ? 'Stop' : 'Keep running'; note.setAttribute('aria-live', looping ? 'off' : 'polite'); }
  form.addEventListener('submit', function (e) { e.preventDefault(); streak = 0; start(true); });
  loop.addEventListener('click', function () {
    looping = !looping; streak = 0; clearTimeout(timer); button();
    if (looping) { hold(!!threading); start(true); return; }
    hold(false);
    if (!ready()) return;                                 // the first one finishes
    tell(sample);
    if (busy) halt('stopped');                            // stop at once, with the sample on screen
  });
  newest.addEventListener('click', function () {
    var s = latest; hold(false); pick.focus({ preventScroll: true });
    if (s) show(s); else note.textContent = 'Running. The next sample shows up here when it is done.';
  });
  form.addEventListener('change', function (e) { if (e.target.name === 'n') { looping = false; hold(false); button(); plot(); if (busy) { again = true; halt('stopped'); } else start(false); } });
  function ready() { return sample && sample.chern && sample.ok; }
  function nearest(e) { return sample.energies.reduce(function (b, v, j) { return Math.abs(v - e) < Math.abs(sample.energies[b] - e) ? j : b; }, 0); }
  looks.addEventListener('change', function (e) { describe(); if (e.target.name === 'view') tip(set('view') === '3d' ? 1 : 0); else paint(); });
  var due = 0;
  function rotate(by) { turn = Math.atan2(Math.sin(turn + by), Math.cos(turn + by)); if (!due) due = requestAnimationFrame(function () { due = 0; paint(); }); }
  canvas.addEventListener('pointerdown', function (e) { if (e.button || lift < 1) return; held = e.clientX; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', function (e) { if (held === null) return; rotate((held - e.clientX) / 130); held = e.clientX; });
  ['pointerup', 'pointercancel'].forEach(function (t) { canvas.addEventListener(t, function () { if (held !== null) { held = null; paint(); } }); });
  canvas.addEventListener('keydown', function (e) { var d = { ArrowLeft: 0.12, ArrowRight: -0.12 }[e.key]; if (d && lift === 1) { e.preventDefault(); rotate(d); } });
  function go(j, say) { words.setAttribute('aria-live', say ? 'polite' : 'off'); tour++; hold(true); choose(Math.max(0, Math.min(sample.n - 1, j))); }                          // a visitor's own choice ends the opening run
  thread.addEventListener('click', function () { if (threading) choose(chosen); else if (ready()) { tour++; flux(sample, chosen); } });
  back.addEventListener('click', function () { if (ready()) go(chosen - 1, true); });
  next.addEventListener('click', function () { if (ready()) go(chosen + 1, true); });
  pick.addEventListener('input', function () { if (ready()) go(nearest(+pick.value)); });          // the handle sits under the state it picks
  pick.addEventListener('keydown', function (e) {
    var to = { ArrowLeft: chosen - 1, ArrowDown: chosen - 1, ArrowRight: chosen + 1, ArrowUp: chosen + 1, Home: 0, End: sample ? sample.n - 1 : 0 }[e.key];
    if (to === undefined || !ready()) return;
    e.preventDefault(); go(to);
  });
  function slide(e) { var r = levels.getBoundingClientRect(); if (ready()) go(nearest(low() + span() * (e.clientX - r.left) / r.width)); }
  levels.addEventListener('pointerdown', function (e) { if (e.button) return; levels.setPointerCapture(e.pointerId); slide(e); });      // dragging across the lines works too
  levels.addEventListener('pointermove', function (e) { if (levels.hasPointerCapture(e.pointerId)) slide(e); });
  window.addEventListener('resize', function () { if (box.open && lift === set('view').charAt(0) - 2) paint(); });      // keeps the scale bar's label one size
  document.addEventListener('visibilitychange', function () { if (!document.hidden && looping && !busy) start(true); });
  box.addEventListener('toggle', function () {
    if (!box.open) { clearTimeout(timer); unpin(); rest(); return; }
    if (!sample) { shareRow.hidden = !API; plot(); fetchShared(); start(false); }
  });
  lift = set('view') === '3d' ? 1 : 0;                    // some browsers bring back the last choice on a reload
  describe();
  if (box.open) box.dispatchEvent(new Event('toggle'));
})();
