/* "Zoom in on a butterfly wing" in projects.html: five of my microscope pictures, each drawn at its true size on top of the one before.
   Loaded the first time it is opened. Without it, the five pictures and their captions are a plain list, and this script reads them from there. */
const box = document.getElementById('wing-zoom'), list = box.querySelector('.wing-list'), still = matchMedia('(prefers-reduced-motion: reduce)'),
      pictures = [...list.children].map(li => { const img = li.querySelector('img'); img.loading = 'eager'; return { img, um: +li.dataset.um, at: (li.dataset.at || '.5 .5').split(' ').map(Number), words: li.querySelector('figcaption').innerHTML }; }),
      last = pictures.length - 1, names = [...box.querySelectorAll('.wing-strip span')].map(s => s.textContent);
let zoom = 0, move = 0, shown = -1;                                                                    // 0 is the first picture, 4 the last, and 1.5 is halfway between the second and the third

const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; },
      body = make('div', 'wing-body'), view = make('div', 'wing-view'), canvas = make('canvas'), ctx = canvas.getContext('2d'), button = make('button', '', 'Zoom in'),
      controls = make('div'), slider = make('input', 'qh-pick'), stops = make('p', 'wing-stops'), words = make('p'), beside = make('div', 'wing-words');
canvas.setAttribute('role', 'img'); button.type = 'button'; words.setAttribute('role', 'status'); stops.setAttribute('aria-hidden', 'true');
Object.assign(slider, { type: 'range', min: 0, max: last, step: 'any', value: 0 }); slider.setAttribute('aria-label', 'Zoom');
names.forEach((n, i) => { const s = make('span', '', n); s.style.left = 100 * i / last + '%'; s.onclick = () => go(i); stops.append(s); });
view.append(canvas, button); controls.append(slider, stops); beside.append(words, box.querySelector('.focus')); body.append(view, controls, beside); list.before(body);

/* What the view covers at a given zoom, in micrometers around the middle of picture k. Between two pictures it narrows onto the next one's box. */
export function field(z, um, at) {
  const k = Math.min(Math.floor(z), um.length - 2), width = um[k] * (um[k + 1] / um[k]) ** (z - k), part = (um[k] - width) / (um[k] - um[k + 1]);
  return { k, width, x: (at[k][0] - .5) * um[k] * part, y: (at[k][1] - .5) * um[k] * .75 * part };
}
const nice = max => { const p = 10 ** Math.floor(Math.log10(max)); return p * (max / p >= 5 ? 5 : max / p >= 2 ? 2 : 1); };

function draw() {
  const wide = view.clientWidth, sharp = Math.min(2.5, devicePixelRatio || 1), W = Math.round(wide * sharp), H = Math.round(W * .75);
  if (!W) return;
  if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
  const { k, width, x, y } = field(zoom, pictures.map(p => p.um), pictures.map(p => p.at)), scale = W / width;
  ctx.imageSmoothingQuality = 'high'; ctx.fillStyle = '#17352a'; ctx.fillRect(0, 0, W, H);
  for (let i = k, cx = W / 2 - x * scale, cy = H / 2 - y * scale; i <= last; i++) {
    const { img, um, at } = pictures[i], w = um * scale, h = w * .75, l = cx - w / 2, t = cy - h / 2;
    if (w < 3 * sharp) { ctx.fillStyle = '#fff'; ctx.fillRect(cx - 1.5 * sharp, cy - 1.5 * sharp, 3 * sharp, 3 * sharp); break; }      // too small to see: a dot
    if (img.complete && img.naturalWidth) {                                                            // only the part in view, so a phone never scales a huge picture
      const a = Math.max(0, -l), b = Math.max(0, -t), r = Math.min(w, W - l), s = Math.min(h, H - t), q = img.naturalWidth / w, v = img.naturalHeight / h;
      if (r > a && s > b) ctx.drawImage(img, a * q, b * v, (r - a) * q, (s - b) * v, l + a, t + b, r - a, s - b);
    } else { ctx.fillStyle = '#2b4a3d'; ctx.fillRect(l, t, w, h); }
    if (i > k && w < W * .995) { ctx.lineWidth = 3.5 * sharp; ctx.strokeStyle = '#0008'; ctx.strokeRect(l, t, w, h); ctx.lineWidth = 1.75 * sharp; ctx.strokeStyle = '#fff'; ctx.strokeRect(l, t, w, h); }
    cx += (at[0] - .5) * w; cy += (at[1] - .5) * h;
  }
  const um = nice(width * .3), long = um * scale, text = um >= 1000 ? um / 1000 + ' mm' : um + ' µm', m = 12 * sharp;      // the scale bar
  ctx.font = `600 ${13 * sharp}px system-ui, -apple-system, sans-serif`; ctx.textAlign = 'center';
  ctx.fillStyle = '#17352ad9'; ctx.fillRect(m, H - m - 36 * sharp, long + 2 * m, 36 * sharp);
  ctx.fillStyle = '#fff'; ctx.fillRect(2 * m, H - m - 11 * sharp, long, 3 * sharp); ctx.fillText(text, 2 * m + long / 2, H - m - 17 * sharp, long + 1.6 * m);
}
function show(z) {
  zoom = Math.max(0, Math.min(last, z)); slider.value = zoom; draw();
  const i = Math.round(zoom);
  if (i === shown) return;
  shown = i; words.innerHTML = pictures[i].words; canvas.setAttribute('aria-label', pictures[i].img.alt); slider.setAttribute('aria-valuetext', names[i] + ' wide');
  [...stops.children].forEach((s, n) => s.classList.toggle('on', n === i)); view.classList.toggle('end', i === last); button.textContent = i === last ? 'Zoom back out' : 'Zoom in';
}
function go(to) {
  const from = zoom, start = performance.now(), mine = ++move, time = 1100 * Math.max(.4, Math.abs(to - from) ** .6);
  if (still.matches) return show(to);
  requestAnimationFrame(function step(now) {
    if (mine !== move) return;
    const t = Math.min(1, Math.max(0, now - start) / time);
    show(from + (to - from) * t * t * (3 - 2 * t)); if (t < 1) requestAnimationFrame(step);
  });
}
const next = () => go(shown === last ? 0 : Math.min(last, Math.floor(zoom + 1.001)));
canvas.onclick = next; button.onclick = next;
slider.oninput = () => { move++; show(+slider.value); };
slider.onkeydown = e => {
  const to = { ArrowRight: Math.floor(zoom + 1.001), ArrowUp: Math.floor(zoom + 1.001), ArrowLeft: Math.ceil(zoom - 1.001), ArrowDown: Math.ceil(zoom - 1.001) }[e.key];
  if (to !== undefined) { e.preventDefault(); go(Math.max(0, Math.min(last, to))); }
};
pictures.forEach(p => p.img.decode().then(draw, draw));
new ResizeObserver(draw).observe(view);
show(0);
