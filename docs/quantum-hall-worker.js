/* Electrons in the lowest Landau level with random disorder: one sample, start to finish.
   A JavaScript port of simulation.py from https://github.com/edeleu/iqhe-simulation, for the demo in projects.html.
   The potential, Hamiltonian, theta grid (0 to 2 pi, both ends included), and Chern sum follow the Python version.
   Two things are regrouped for speed and do not change the numbers: the sum over m is done once per theta_y,
   and only two rows of the theta grid are kept in memory at a time. Runs in a Web Worker, so the page stays responsive. */
(function (root) {
  'use strict';
  var PI = Math.PI;

  /* ---- Random numbers: sfc32 from a 16-digit hex seed, so any sample can be run again from its seed ---- */
  function random(seed) {
    var a = parseInt(seed.slice(0, 8), 16) | 0, b = parseInt(seed.slice(8, 16), 16) | 0, c = 0x9e3779b9 | 0, d = 1, spare = null, i;
    function next() {
      var t = (a + b | 0) + d | 0;
      d = d + 1 | 0; a = b ^ b >>> 9; b = c + (c << 3) | 0; c = c << 21 | c >>> 11; c = c + t | 0;
      return ((t >>> 0) + 0.5) / 4294967296;
    }
    for (i = 0; i < 20; i++) next();
    return function () {                                  // standard normal (Box-Muller)
      var r, f;
      if (spare !== null) { r = spare; spare = null; return r; }
      r = Math.sqrt(-2 * Math.log(next())); f = 2 * PI * next();
      spare = r * Math.sin(f); return r * Math.cos(f);
    };
  }

  /* ---- constructPotential: Fourier coefficients V[m, n] of Gaussian white noise, with V(-m, -n) = conj V(m, n) ---- */
  function potential(N, normal) {
    var M = Math.floor(4 * Math.sqrt(N)), W = 2 * M + 1, re = new Float64Array(W * W), im = new Float64Array(W * W), s = 1 / Math.sqrt(N), i, j, x, y;
    for (i = 0; i <= M; i++) for (j = -M; j <= M; j++) {
      x = normal() * s; y = normal() * s;
      re[(M + i) * W + M + j] = x; im[(M + i) * W + M + j] = y;
      if (i || j) { re[(M - i) * W + M - j] = x; im[(M - i) * W + M - j] = -y; }
    }
    re[M * W + M] = im[M * W + M] = 0;                    // no offset: the average of V(r) is zero
    return { M: M, W: W, re: re, im: im };
  }

  /* ---- The sum over m in the Hamiltonian, for one theta_y: S[n, j] = sum_m V e^{-pi(m^2+n^2)/2N} e^{-i pi mn/N} e^{-2 pi i mj/N} e^{i m theta_y/N} ---- */
  function table(N, V, ty) {
    var M = V.M, W = V.W, re = new Float64Array(W * N), im = new Float64Array(W * N), n, m, j, g, f, c, s, x, y, p;
    for (n = -M; n <= M; n++) for (m = -M; m <= M; m++) {
      g = Math.exp(-PI * (m * m + n * n) / (2 * N)); p = (m + M) * W + n + M;
      x = V.re[p] * g; y = V.im[p] * g;
      for (j = 0; j < N; j++) {
        f = (-PI * m * n - 2 * PI * m * j + m * ty) / N; c = Math.cos(f); s = Math.sin(f);
        re[(n + M) * N + j] += x * c - y * s; im[(n + M) * N + j] += x * s + y * c;
      }
    }
    return { re: re, im: im };
  }
  /* ---- constructHamiltonian: H[j, k] collects every n with j = k - n (mod N), times e^{-i n theta_x/N} ---- */
  function hamiltonian(N, V, T, tx, A, B) {
    var M = V.M, n, j, k, c, s, x, y, p;
    A.fill(0); B.fill(0);
    for (n = -M; n <= M; n++) {
      c = Math.cos(n * tx / N); s = -Math.sin(n * tx / N);
      for (j = 0; j < N; j++) {
        k = ((j + n) % N + N) % N; p = (n + M) * N + j; x = T.re[p]; y = T.im[p];
        A[j * N + k] += x * c - y * s; B[j * N + k] += x * s + y * c;
      }
    }
  }

  /* ---- numpy.linalg.eigh: all eigenvalues (ascending) and eigenvectors of the Hermitian matrix A + iB.
          Householder reduction to tridiagonal form, then QL with implicit shifts. U + iX has one eigenvector per row. ---- */
  function eigh(N, A, B, U, X, valuesOnly) {
    var d = new Float64Array(N), e = new Float64Array(N), Z = new Float64Array(N * N), pr = new Float64Array(N), pi = new Float64Array(N),
        phr = new Float64Array(N), phi = new Float64Array(N), house = [], i, j, k, l, m, it, x, y, r, g, f, s, c, p, b, dd, xr, xi, vr, vi, K, t;
    for (k = 0; k < N - 1; k++) {
      s = 0; for (i = k + 1; i < N; i++) s += A[i * N + k] * A[i * N + k] + B[i * N + k] * B[i * N + k];
      x = A[(k + 1) * N + k]; y = B[(k + 1) * N + k]; r = Math.hypot(x, y); s = Math.sqrt(s);
      if (k === N - 2 || s === 0 || s === r) { phr[k] = x; phi[k] = y; house.push(null); continue; }
      var ar = r ? -s * x / r : -s, ai = r ? -s * y / r : 0;          // the new subdiagonal element
      vr = new Float64Array(N); vi = new Float64Array(N);
      for (i = k + 1; i < N; i++) { vr[i] = A[i * N + k]; vi[i] = B[i * N + k]; }
      vr[k + 1] -= ar; vi[k + 1] -= ai;
      t = 0; for (i = k + 1; i < N; i++) t += vr[i] * vr[i] + vi[i] * vi[i];
      t = Math.sqrt(2 / t); for (i = k + 1; i < N; i++) { vr[i] *= t; vi[i] *= t; }      // reflection = 1 - v v*
      K = 0;
      for (i = k + 1; i < N; i++) {
        x = 0; y = 0;
        for (j = k + 1, p = i * N + j; j < N; j++, p++) { x += A[p] * vr[j] - B[p] * vi[j]; y += A[p] * vi[j] + B[p] * vr[j]; }
        pr[i] = x; pi[i] = y; K += vr[i] * x + vi[i] * y;
      }
      for (i = k + 1; i < N; i++) { pr[i] -= K / 2 * vr[i]; pi[i] -= K / 2 * vi[i]; }
      for (i = k + 1; i < N; i++) for (j = k + 1, p = i * N + j; j < N; j++, p++) {
        A[p] -= vr[i] * pr[j] + vi[i] * pi[j] + pr[i] * vr[j] + pi[i] * vi[j];
        B[p] -= vi[i] * pr[j] - vr[i] * pi[j] + pi[i] * vr[j] - pr[i] * vi[j];
      }
      phr[k] = ar; phi[k] = ai; house.push([vr, vi]);
    }
    for (i = 0; i < N; i++) d[i] = A[i * N + i];
    // make the subdiagonal real with a diagonal phase
    var qr = new Float64Array(N), qi = new Float64Array(N); qr[0] = 1;
    for (k = 0; k < N - 1; k++) {
      r = Math.hypot(phr[k], phi[k]); e[k] = r; x = r ? phr[k] / r : 1; y = r ? phi[k] / r : 0;
      qr[k + 1] = qr[k] * x - qi[k] * y; qi[k + 1] = qr[k] * y + qi[k] * x;
    }
    for (i = 0; i < N; i++) Z[i * N + i] = 1;                         // row i of Z becomes eigenvector i
    for (l = 0; l < N; l++) for (it = 0; it < 60; it++) {
      for (m = l; m < N - 1; m++) { dd = Math.abs(d[m]) + Math.abs(d[m + 1]); if (Math.abs(e[m]) <= 1.1e-16 * dd) break; }
      if (m === l) break;
      g = (d[l + 1] - d[l]) / (2 * e[l]); r = Math.hypot(g, 1); g = d[m] - d[l] + e[l] / (g + (g >= 0 ? r : -r)); s = c = 1; p = 0;
      for (i = m - 1; i >= l; i--) {
        f = s * e[i]; b = c * e[i]; e[i + 1] = r = Math.hypot(f, g);
        if (r === 0) { d[i + 1] -= p; e[m] = 0; break; }
        s = f / r; c = g / r; g = d[i + 1] - p; r = (d[i] - g) * s + 2 * c * b; p = s * r; d[i + 1] = g + p; g = c * r - b;
        if (!valuesOnly) for (k = 0, x = i * N, y = x + N; k < N; k++, x++, y++) { f = Z[y]; Z[y] = s * Z[x] + c * f; Z[x] = c * Z[x] - s * f; }
      }
      if (r === 0 && i >= l) continue;
      d[l] -= p; e[l] = g; e[m] = 0;
    }
    var order = Array.from(d.keys()).sort(function (a, b) { return d[a] - d[b]; }), out = new Float64Array(N);
    for (i = 0; i < N; i++) out[i] = d[order[i]];
    if (valuesOnly) return out;
    for (i = 0; i < N; i++) for (j = 0; j < N; j++) { t = Z[order[i] * N + j]; U[i * N + j] = t * qr[j]; X[i * N + j] = t * qi[j]; }
    for (k = N - 2; k >= 0; k--) if (house[k]) {
      vr = house[k][0]; vi = house[k][1];
      for (i = 0; i < N; i++) {
        xr = xi = 0;
        for (j = k + 1, p = i * N + j; j < N; j++, p++) { xr += vr[j] * U[p] + vi[j] * X[p]; xi += vr[j] * X[p] - vi[j] * U[p]; }
        for (j = k + 1, p = i * N + j; j < N; j++, p++) { U[p] -= vr[j] * xr - vi[j] * xi; X[p] -= vr[j] * xi + vi[j] * xr; }
      }
    }
    return out;
  }

  /* ---- The Berry phase of every state, added up over theta_x rows [from, to) of the grid (Fukui-Hatsugai-Suzuki) ---- */
  function berry(N, V, nt, from, to, onRow) {
    var step = 2 * PI / (nt - 1), T = [], sum = new Float64Array(N), A = new Float64Array(N * N), B = new Float64Array(N * N), last, row, a, b, k;
    for (b = 0; b < nt; b++) T.push(table(N, V, b * step));
    function solve(a, r) {                                // r: a row that is no longer needed, to write over
      for (var b = 0; b < nt; b++) { r[b] = r[b] || [new Float64Array(N * N), new Float64Array(N * N)]; hamiltonian(N, V, T[b], a * step, A, B); eigh(N, A, B, r[b][0], r[b][1]); }
      return r;
    }
    function inner(P, Q, k, z) {                          // multiply z by <P_k | Q_k>
      var U = P[0], X = P[1], Y = Q[0], W = Q[1], i = k * N, end = i + N, x = 0, y = 0, r;
      for (; i < end; i++) { x += U[i] * Y[i] + X[i] * W[i]; y += U[i] * W[i] - X[i] * Y[i]; }
      r = z[0] * x - z[1] * y; z[1] = z[0] * y + z[1] * x; z[0] = r;
    }
    last = solve(from, []); row = [];
    for (a = from; a < to; a++) {
      solve(a + 1, row);
      for (b = 0; b < nt - 1; b++) for (k = 0; k < N; k++) {
        var z = [1, 0];
        inner(last[b], row[b], k, z); inner(row[b], row[b + 1], k, z); inner(row[b + 1], last[b + 1], k, z); inner(last[b + 1], last[b], k, z);
        sum[k] += Math.atan2(z[1], z[0]);
      }
      k = last; last = row; row = k; if (onRow) onRow(a);
    }
    return sum;
  }
  function chern(N, sum) { return Array.from(sum, function (s) { return s / (2 * PI) + 1 / N; }); }

  /* ---- saveEigenvalues: energies at one pair of twist angles. The report, and this demo, use (pi, pi). ---- */
  function energies(N, V, tx, ty) {
    var A = new Float64Array(N * N), B = new Float64Array(N * N);
    hamiltonian(N, V, table(N, V, ty), tx, A, B);
    return eigh(N, A, B, null, null, true);
  }

  /* ---- Pictures, in real space on a P x P grid ---- */
  // f(x, y) = sum F[m, n] e^{2 pi i (m x + n y)/L} for real f
  function draw(M, re, im, P) {
    var W = 2 * M + 1, hr = new Float64Array(W * P), hi = new Float64Array(W * P), out = new Float32Array(P * P), c = new Float64Array(P), s = new Float64Array(P), m, n, x, y, a, b, r, i, t;
    for (t = 0; t < P; t++) { c[t] = Math.cos(2 * PI * t / P); s[t] = Math.sin(2 * PI * t / P); }
    function at(k) { return (k % P + P) % P; }
    for (m = 0; m < W; m++) for (y = 0; y < P; y++) {
      r = i = 0;
      for (n = 0; n < W; n++) { t = at((n - M) * y); a = re[m * W + n]; b = im[m * W + n]; r += a * c[t] - b * s[t]; i += a * s[t] + b * c[t]; }
      hr[m * P + y] = r; hi[m * P + y] = i;
    }
    for (x = 0; x < P; x++) for (m = 0; m < W; m++) { t = at((m - M) * x); for (y = 0; y < P; y++) out[y * P + x] += hr[m * P + y] * c[t] - hi[m * P + y] * s[t]; }
    return out;
  }
  // the potential as an electron in the lowest Landau level feels it: every wave weakened by the same e^{-pi(m^2+n^2)/2N} as in the Hamiltonian
  function landscape(N, V, P) {
    var M = V.M, W = V.W, re = V.re.slice(), im = V.im.slice(), m, n, g;
    for (m = 0; m < W; m++) for (n = 0; n < W; n++) { g = Math.exp(-PI * ((m - M) * (m - M) + (n - M) * (n - M)) / (2 * N)); re[m * W + n] *= g; im[m * W + n] *= g; }
    return draw(M, re, im, P);
  }
  // where the electron is: |psi(r)|^2 from <psi| e^{iq.r} |psi>, with the matrix elements that build the Hamiltonian. The average over the sample is 1.
  function density(N, M, vec, tx, ty, P) {
    var W = 2 * M + 1, re = new Float64Array(W * W), im = new Float64Array(W * W), U = vec[0], X = vec[1], m, n, j, k, g, f, c, s, x, y, a, b;
    for (m = -M; m <= M; m++) for (n = -M; n <= M; n++) {
      g = Math.exp(-PI * (m * m + n * n) / (2 * N)); a = b = 0;
      if (g > 1e-7) for (j = 0; j < N; j++) {
        k = ((j + n) % N + N) % N; f = (-PI * m * n - 2 * PI * m * j + m * ty - n * tx) / N; c = Math.cos(f); s = Math.sin(f);
        x = U[j] * U[k] + X[j] * X[k]; y = U[j] * X[k] - X[j] * U[k]; a += x * c - y * s; b += x * s + y * c;
      }
      re[(m + M) * W + n + M] = a * g; im[(m + M) * W + n + M] = -b * g;
    }
    return draw(M, re, im, P);
  }
  function states(N, V, tx, ty) {                         // energies and eigenvectors at one pair of twist angles
    var A = new Float64Array(N * N), B = new Float64Array(N * N), U = new Float64Array(N * N), X = new Float64Array(N * N);
    hamiltonian(N, V, table(N, V, ty), tx, A, B);
    return { energies: eigh(N, A, B, U, X), vector: function (k) { return [U.subarray(k * N, k * N + N), X.subarray(k * N, k * N + N)]; } };
  }

  var api = { random: random, potential: potential, table: table, hamiltonian: hamiltonian, eigh: eigh, berry: berry, chern: chern, energies: energies, landscape: landscape, density: density, states: states, draw: draw };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }

  /* ---- Messages from the page: 'open' starts a sample (picture and energies), 'rows' solves part of the theta grid, 'state' maps one electron ---- */
  var last = {};
  root.onmessage = function (event) {
    var q = event.data, V;
    if (last.key !== q.n + q.seed) last = { key: q.n + q.seed, V: potential(q.n, random(q.seed)) };
    V = last.V;
    function reply(type, more) { more.id = q.id; more.type = type; root.postMessage(more); }
    if (q.type === 'rows') return reply('done', { sum: berry(q.n, V, q.nt, q.from, q.to, function () { reply('row', {}); }) });
    if (!last.states) last.states = states(q.n, V, PI, PI);
    if (q.type === 'open') reply('done', { energies: last.states.energies, picture: landscape(q.n, V, q.size), raw: draw(V.M, V.re, V.im, V.W), rawSize: V.W });      // raw: the potential at the points of an inverse FFT, as in Fig. 1 of the report
    else if (q.flux) reply('done', { picture: density(q.n, V.M, states(q.n, V, PI + 2 * PI * q.flux, PI).vector(q.state), PI + 2 * PI * q.flux, PI, q.size) });      // flux: how much of a flux quantum is threaded, which turns theta_x
    else reply('done', { picture: density(q.n, V.M, last.states.vector(q.state), PI, PI, q.size) });
  };
})(typeof self !== 'undefined' ? self : this);
