/* The moving landscape on "Run the simulation yourself" in projects.html, drawn live so it is sharp on every screen.
   One sample with 16 states, chosen from 2,889: the electron in state 8 (Chern number 1) while the edges are twisted through one full turn,
   after which it is back where it started. The picture underneath is the same scene, and stays if this can't run or motion is off. */
(function () {
  'use strict';
  var scene = document.querySelector('.qh-scene');
  if (window.frameElement || !scene || !window.Worker || !window.IntersectionObserver || !window.Float32Array || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;

  var N = 16, SEED = 'be9bca3cf7a1ffd6', STATE = 7, G = 120, C = G + 1, K = 48, SECONDS = 8, STILL = 0.72,      // STILL: the moment in the picture underneath
      LEFT = 82 / 1600, RIGHT = 1503 / 1600, TOP = 342 / 1600, BOTTOM = 1520 / 1600,                             // the picture's crop (tools/make_doorway.py)
      canvas = document.createElement('canvas'), gl, program, spot = {}, frames = [], seen = false, playing = false, phase = STILL, then = 0;

  // the same drawing as solid() in quantum-hall.js, with the light and colors worked out for every pixel
  var VERTEX = 'attribute vec2 p; attribute vec3 land; attribute float a, b, low; uniform float mixed; uniform vec2 turn; uniform vec4 crop; varying vec3 v; varying float d, side;' +
    'void main() { float w = p.x * turn.y + p.y * turn.x, f = .62 / (1. - .22 * w), x = .5 + (p.x * turn.x - p.y * turn.y) * f, y = .465 + w * .74 * f - land.x * .13 * f * (1. - low) + low * .09;' +
    'v = land; d = mix(a, b, mixed); side = low; gl_Position = vec4(2. * (x - crop.x) / (crop.y - crop.x) - 1., 1. - 2. * (y - crop.z) / (crop.w - crop.z), -w, 1.); }',
  FRAGMENT = 'precision highp float; uniform vec2 turn; uniform vec4 wall; varying vec3 v; varying float d, side;' +
    'vec3 ramp(float t) { vec3 c = mix(vec3(23., 53., 42.), vec3(60., 84., 92.), clamp(t / .22, 0., 1.)); c = mix(c, vec3(137., 116., 170.), clamp((t - .22) / .23, 0., 1.)); c = mix(c, vec3(226., 170., 148.), clamp((t - .45) / .25, 0., 1.)); return mix(c, vec3(255., 246., 226.), clamp((t - .7) / .3, 0., 1.)); }' +
    'void main() { if (wall.a > 0.) { gl_FragColor = wall; return; } float L = max(0., ((v.y * turn.x - v.z * turn.y) * .68 + .74) / sqrt(v.y * v.y + v.z * v.z + 1.)), t = 1. - exp(-max(0., d) / 1.6);' +
    'vec3 c = mix(mix(vec3(26., 60., 47.), vec3(66., 107., 87.), v.x / 2. + .5) * (.45 + .75 * L), ramp(.12 + .88 * t) * (.76 + .33 * L), min(1., 1.25 * t)); gl_FragColor = vec4(c / 255., 1.); }';

  function shader(type, source) { var s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  function buffer(data, kind) { var b = gl.createBuffer(); gl.bindBuffer(kind || gl.ARRAY_BUFFER, b); gl.bufferData(kind || gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; }
  function use(name, b, size, stride, offset) { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.vertexAttribPointer(spot[name], size, gl.FLOAT, false, stride || 0, offset || 0); }

  // each point of the surface, then the two walls that face the reader: their top edge again, and the same points at the base
  function points(value) {
    var out = [], j, i;
    for (j = 0; j < C; j++) for (i = 0; i < C; i++) out.push(value(i, j, 0));
    for (i = 0; i < C; i++) out.push(value(G, i, 0), value(G, i, 1));
    for (i = 0; i < C; i++) out.push(value(i, 0, 0), value(i, 0, 1));
    return new Float32Array(Array.prototype.concat.apply([], out));
  }
  function build(v) {
    var sd = 1.9 * Math.sqrt(v.reduce(function (t, x) { return t + x * x; }, 0) / v.length), tiles = [], i, j, k;
    function h(i, j) { return Math.tanh(v[(j + G) % G * G + (i + G) % G] / sd); }
    program = gl.createProgram(); shader(gl.VERTEX_SHADER, VERTEX); shader(gl.FRAGMENT_SHADER, FRAGMENT); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    ['p', 'land', 'a', 'b', 'low'].forEach(function (n) { spot[n] = gl.getAttribLocation(program, n); gl.enableVertexAttribArray(spot[n]); });
    ['mixed', 'turn', 'crop', 'wall'].forEach(function (n) { spot[n] = gl.getUniformLocation(program, n); });
    use('p', buffer(points(function (i, j) { return [i / G - 0.5, j / G - 0.5]; })), 2);
    use('land', buffer(points(function (i, j) { return [h(i, j), (h(i + 1, j) - h(i - 1, j)) * G * 0.065, (h(i, j + 1) - h(i, j - 1)) * G * 0.065]; })), 3);      // height and slopes
    use('low', buffer(points(function (i, j, low) { return [low]; })), 1);
    for (j = 0; j < G; j++) for (i = 0; i < G; i++) { k = j * C + i; tiles.push(k, k + 1, k + C, k + 1, k + C + 1, k + C); }
    buffer(new Uint16Array(tiles), gl.ELEMENT_ARRAY_BUFFER);
    gl.enable(gl.DEPTH_TEST); gl.uniform4f(spot.crop, LEFT, RIGHT, TOP, BOTTOM);
    return true;
  }
  function draw() {
    var x = phase * K, i = Math.floor(x) % K, angle = 2.1908 + 0.12 * Math.sin(2 * Math.PI * phase), sharp = Math.min(3, window.devicePixelRatio || 1), w = Math.round(scene.clientWidth * sharp), h = Math.round(scene.clientHeight * sharp);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    use('a', frames[i], 1); use('b', frames[(i + 1) % K], 1);
    gl.uniform1f(spot.mixed, x % 1); gl.uniform2f(spot.turn, Math.cos(angle), Math.sin(angle));
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(spot.wall, 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, G * G * 6, gl.UNSIGNED_SHORT, 0);
    gl.uniform4f(spot.wall, 16 / 255, 41 / 255, 31 / 255, 1); gl.drawArrays(gl.TRIANGLE_STRIP, C * C, 2 * C);
    gl.uniform4f(spot.wall, 12 / 255, 34 / 255, 26 / 255, 1); gl.drawArrays(gl.TRIANGLE_STRIP, C * C + 2 * C, 2 * C);
  }
  function play(now) {
    if (!seen || frames.length < K) { playing = false; return; }
    if (now - then > 10) { phase = (phase + Math.min(100, now - then) / 1000 / SECONDS) % 1; then = now; draw(); }      // about 60 pictures a second is plenty on a 120 Hz screen
    requestAnimationFrame(play);
  }
  function wake() { if (seen && !playing && frames.length === K) { playing = true; then = performance.now(); requestAnimationFrame(play); } }

  function load() {
    var worker, v;
    gl = canvas.getContext('webgl', { antialias: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: true });      // no graphics chip: the picture stays
    if (!gl) return;
    worker = new Worker('quantum-hall-worker.js');
    worker.onerror = function () { worker.terminate(); };
    worker.onmessage = function (e) {
      if (gl.isContextLost()) { worker.terminate(); return; }
      if (!v) { v = e.data.picture; if (!build(v)) { worker.terminate(); return; } }
      else { v = e.data.picture; frames.push(buffer(points(function (i, j) { return [v[j % G * G + i % G]]; }))); }
      if (frames.length < K) { worker.postMessage({ type: 'state', n: N, seed: SEED, state: STATE, size: G, flux: frames.length / K }); return; }
      worker.terminate(); draw(); scene.append(canvas); scene.classList.add('live'); wake();
    };
    worker.postMessage({ type: 'open', n: N, seed: SEED, size: G });
  }
  canvas.addEventListener('webglcontextlost', function () { frames = []; canvas.remove(); scene.classList.remove('live'); });      // back to the picture
  new IntersectionObserver(function (all) { seen = all[all.length - 1].isIntersecting; if (seen && load) { var once = load; load = null; once(); } wake(); }, { rootMargin: '200px 0px' }).observe(scene);
})();
