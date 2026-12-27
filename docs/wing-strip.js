/* The butterfly wing on "More research and course projects" in index.html, drawn live so it is sharp on every screen.
   The heights are measured, not modeled: an atomic force microscope scan, 10 by 10 micrometers, from the characterization lab report (Fig. 17a),
   read back from the scan's own color bar and stored as a 200 x 200 gray picture (tools/make_wing.py). Height and width are to the same scale.
   The bright line is the row the needle is on. The picture underneath is the same scene, and stays if this can't run or motion is off. */
(function () {
  'use strict';
  var scene = document.querySelector('.wing-relief');
  if (window.frameElement || !scene || !window.IntersectionObserver || !window.Float32Array || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;

  var N = 200, G = N - 1, LOW = -1.1, SPAN = 2.4, TURN = 3.55, SWAY = 0.14, SECONDS = 16,        // LOW, SPAN: micrometers at black, and from black to white
      canvas = document.createElement('canvas'), gl, program, spot = {}, seen = false, playing = false, phase = 0, then = 0;

  // the same view as quantum-hall-strip.js; .67 is how much of a height this view shows, .115 is the depth of the base
  var VERTEX = 'attribute vec2 p; attribute vec3 land; attribute float low; uniform vec2 turn; uniform vec4 crop; varying vec3 v; varying float row;' +
    'void main() { float w = p.x * turn.y + p.y * turn.x, f = .62 / (1. - .22 * w), x = .5 + (p.x * turn.x - p.y * turn.y) * f, y = .48 + w * .74 * f - .67 * f * mix(land.x * .1, -.115, low);' +
    'v = land; row = p.y + .5; gl_Position = vec4(2. * (x - crop.x) / (crop.y - crop.x) - 1., 1. - 2. * (y - crop.z) / (crop.w - crop.z), -w, 1.); }',
  FRAGMENT = 'precision highp float; uniform vec2 turn; uniform vec4 wall; uniform float needle; varying vec3 v; varying float row;' +
    'void main() { if (wall.a > 0.) { gl_FragColor = wall; return; } float L = max(0., ((v.y * turn.x - v.z * turn.y) * .068 + .74) / sqrt(.01 * (v.y * v.y + v.z * v.z) + 1.)), t = clamp((v.x + .95) / 2., 0., 1.), d = row - needle;' +
    'vec3 c = mix(vec3(20., 46., 36.), vec3(52., 74., 66.), clamp(t / .2, 0., 1.)); c = mix(c, vec3(150., 96., 72.), clamp((t - .2) / .28, 0., 1.)); c = mix(c, vec3(226., 164., 132.), clamp((t - .48) / .27, 0., 1.)); c = mix(c, vec3(255., 242., 218.), clamp((t - .75) / .25, 0., 1.));' +
    'c = mix(c * (.42 + .74 * L), vec3(226., 212., 255.), max(.95 * exp(-d * d * 30000.), step(0., d) * .3 * exp(-d * 22.))); gl_FragColor = vec4(c / 255., 1.); }';

  function shader(type, source) { var s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(program, s); }
  function attribute(name, size, data) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); spot[name] = gl.getAttribLocation(program, name); gl.enableVertexAttribArray(spot[name]); gl.vertexAttribPointer(spot[name], size, gl.FLOAT, false, 0, 0); }
  // each point of the surface, then the two walls that face the reader: their top edge again, and the same points at the base
  function points(size, value) {
    var out = new Float32Array((N * N + 4 * N) * size), at = 0, j, i;
    function add(i, j, low) { out.set(value(i, j, low), at); at += size; }
    for (j = 0; j < N; j++) for (i = 0; i < N; i++) add(i, j, 0);
    for (i = 0; i < N; i++) { add(0, i, 0); add(0, i, 1); }
    for (i = 0; i < N; i++) { add(i, 0, 0); add(i, 0, 1); }
    return out;
  }
  function build(picture) {
    var sheet = document.createElement('canvas'), g = sheet.getContext('2d'), px, tiles = [], i, j, k;
    sheet.width = sheet.height = N; g.drawImage(picture, 0, 0); px = g.getImageData(0, 0, N, N).data;
    function h(i, j) { return px[4 * (Math.min(G, Math.max(0, j)) * N + Math.min(G, Math.max(0, i)))] / 255 * SPAN + LOW; }
    gl = canvas.getContext('webgl', { antialias: true, powerPreference: 'low-power' }); if (!gl) return false;
    program = gl.createProgram(); shader(gl.VERTEX_SHADER, VERTEX); shader(gl.FRAGMENT_SHADER, FRAGMENT); gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    attribute('p', 2, points(2, function (i, j) { return [i / G - 0.5, j / G - 0.5]; }));
    attribute('land', 3, points(3, function (i, j) { return [h(i, j), (h(i + 1, j) - h(i - 1, j)) * G / 2, (h(i, j + 1) - h(i, j - 1)) * G / 2]; }));      // height and slopes
    attribute('low', 1, points(1, function (i, j, low) { return [low]; }));
    for (j = 0; j < G; j++) for (i = 0; i < G; i++) { k = j * N + i; tiles.push(k, k + 1, k + N, k + 1, k + N + 1, k + N); }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(tiles), gl.STATIC_DRAW);
    ['turn', 'crop', 'wall', 'needle'].forEach(function (n) { spot[n] = gl.getUniformLocation(program, n); });
    gl.enable(gl.DEPTH_TEST); gl.uniform4f(spot.crop, 0.055, 0.914, 0.178, 0.911);                                            // the picture's crop
    return true;
  }
  function draw() {
    var angle = TURN + SWAY * Math.sin(2 * Math.PI * phase), sharp = Math.min(3, window.devicePixelRatio || 1), w = Math.round(scene.clientWidth * sharp), h = Math.round(scene.clientHeight * sharp);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    gl.uniform2f(spot.turn, Math.cos(angle), Math.sin(angle)); gl.uniform1f(spot.needle, 1.3 - 1.8 * ((2 * phase + 0.97) % 1));      // from the far edge to the near one, twice in each sway
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform4f(spot.wall, 0, 0, 0, 0); gl.drawElements(gl.TRIANGLES, G * G * 6, gl.UNSIGNED_SHORT, 0);
    gl.uniform4f(spot.wall, 16 / 255, 41 / 255, 31 / 255, 1); gl.drawArrays(gl.TRIANGLE_STRIP, N * N, 2 * N);
    gl.uniform4f(spot.wall, 12 / 255, 34 / 255, 26 / 255, 1); gl.drawArrays(gl.TRIANGLE_STRIP, N * N + 2 * N, 2 * N);
  }
  function play(now) {
    if (!seen || !canvas.isConnected) { playing = false; return; }
    phase = (phase + Math.min(100, now - then) / 1000 / SECONDS) % 1; then = now; draw(); requestAnimationFrame(play);
  }
  function wake() { if (seen && !playing && canvas.isConnected) { playing = true; then = performance.now(); requestAnimationFrame(play); } }
  function load() {
    var picture = new Image();
    picture.onload = function () { if (!build(picture)) return; draw(); scene.append(canvas); scene.classList.add('live'); wake(); };
    picture.src = 'assets/thumbs/wing-heights.png';
  }
  canvas.addEventListener('webglcontextlost', function () { canvas.remove(); scene.classList.remove('live'); });      // back to the picture
  new IntersectionObserver(function (all) { seen = all[all.length - 1].isIntersecting; if (seen && load) { var once = load; load = null; once(); } wake(); }, { rootMargin: '200px 0px' }).observe(scene);
})();
