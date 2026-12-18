// SnapEdit motion engine: the shared toolkit for code films.
// Load it with <script src="../_lib/motion.js"></script>; everything lives on window.M.
// Rules it keeps for you: every frame comes from t alone (deterministic), 1920x1080 by default,
// and the film declares its sound cues so the sound engineer can score it (window.cues).
(function () {
  const M = {};
  const LIB = (document.currentScript && document.currentScript.src || '').replace(/[^/]*$/, '');
  // Bundled fonts (OFL): Instrument Serif for the soft editorial look (glass style, captions).
  const bundled = [['Instrument Serif', 'fonts/InstrumentSerif-Regular.woff2', {}], ['Instrument Serif', 'fonts/InstrumentSerif-Italic.woff2', { style: 'italic' }]];
  M._fontLoads = typeof FontFace === 'undefined' ? [] : bundled.map(([fam, file, d]) => {
    const f = new FontFace(fam, `url(${LIB}${file})`, d); document.fonts.add(f); return f.load().catch(() => null);
  });
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, k) => a + (b - a) * k;
  M.clamp = clamp; M.lerp = lerp;

  // ---------- easing ----------
  const E = {
    linear: k => k,
    inCubic: k => k * k * k,
    outCubic: k => 1 - Math.pow(1 - k, 3),
    inOutCubic: k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2,
    outQuint: k => 1 - Math.pow(1 - k, 5),
    inQuint: k => k ** 5,
    inOutQuint: k => k < .5 ? 16 * k ** 5 : 1 - Math.pow(-2 * k + 2, 5) / 2,
    outExpo: k => k >= 1 ? 1 : 1 - Math.pow(2, -10 * k),
    inExpo: k => k <= 0 ? 0 : Math.pow(2, 10 * k - 10),
    inOutExpo: k => k <= 0 ? 0 : k >= 1 ? 1 : k < .5 ? Math.pow(2, 20 * k - 10) / 2 : (2 - Math.pow(2, -20 * k + 10)) / 2,
    outBack: k => { const c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
    // Apple-style: fast start, long soft settle. The default for UI and type.
    apple: k => 1 - Math.pow(1 - k, 4.2),
  };
  // Damped spring from 0 to 1 over "seconds since start". bounce 0 = no overshoot.
  E.spring = (s, { freq = 2.2, bounce = 0.18 } = {}) => {
    if (s <= 0) return 0;
    const zeta = 1 - clamp(bounce, 0, .95), w = 2 * Math.PI * freq;
    if (zeta >= 1) return 1 - (1 + w * s) * Math.exp(-w * s);
    const wd = w * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * w * s) * (Math.cos(wd * s) + (zeta * w / wd) * Math.sin(wd * s));
  };
  M.ease = E;

  // Progress of t through [a, a+dur], eased. The workhorse: M.seg(t, 1.2, .6, 'apple').
  M.seg = (t, a, dur, ease = 'apple') => {
    const k = clamp((t - a) / dur);
    return (typeof ease === 'function' ? ease : E[ease])(k);
  };
  // In-hold-out envelope: 0 → 1 (in) → hold → 0 (out). Asymmetric by default: slow in, quick out.
  M.env = (t, a, b, inDur = .6, outDur = .35, easeIn = 'apple', easeOut = 'inCubic') =>
    Math.min(M.seg(t, a, inDur, easeIn), 1 - M.seg(t, b - outDur, outDur, easeOut));

  // Seeded random: same seed, same numbers, every render.
  M.rng = seed => { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; };
  M.noise1 = (x, seed = 1) => { // smooth 1D value noise
    const h = i => { const r = Math.sin(i * 127.1 + seed * 311.7) * 43758.5453; return r - Math.floor(r); };
    const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
    return lerp(h(i), h(i + 1), u) * 2 - 1;
  };

  // ---------- colour ----------
  const hex = c => { c = c.replace('#', ''); if (c.length === 3) c = [...c].map(x => x + x).join(''); return [0, 2, 4].map(i => parseInt(c.substr(i, 2), 16)); };
  M.mixColor = (a, b, k) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], k))).join(',')})`; };
  M.rgba = (c, a) => { const [r, g, b] = hex(c); return `rgba(${r},${g},${b},${a})`; };

  // ---------- setup ----------
  // const { ctx, W, H } = M.film({ duration: 12, fps: 30, w: 1920, h: 1080, bpm: 120 });
  M.film = ({ duration, fps = 30, w = 1920, h = 1080, bpm = null, canvas = null } = {}) => {
    const c = canvas || document.querySelector('canvas') || document.body.appendChild(document.createElement('canvas'));
    c.width = w; c.height = h;
    window.duration = duration; window.fps = fps; window.filmWidth = w; window.filmHeight = h;
    window.cues = window.cues || [];
    if (bpm) window.music = Object.assign(window.music || {}, { bpm });
    M.W = w; M.H = h; M.ctx = c.getContext('2d'); M.beat = bpm ? 60 / bpm : .5;
    M.fontsReady = document.fonts ? document.fonts.ready : Promise.resolve();
    return { ctx: M.ctx, W: w, H: h, canvas: c, beat: M.beat };
  };
  // Sound cue: the film says WHAT happens WHEN; the sound engineer picks the sound.
  // types: whoosh | swoosh | riser | impact | boom | click | pop | tick | type | glitch | shimmer | drop | logo
  M.cue = (t, type, opts = {}) => { window.cues.push(Object.assign({ t: +t.toFixed(3), type }, opts)); return t; };
  // Call last. Waits for fonts and images, then marks the film ready.
  M.ready = async (draw, assets = []) => {
    await Promise.all([M.fontsReady, ...M._fontLoads, ...assets]);
    window.renderOut = t => { const { ctx } = M; ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.filter = 'none'; ctx.globalAlpha = 1; draw(t); ctx.restore(); };
    window.renderOut(0);
    window.READY = true;
    // Live preview when opened directly (no ?render): plays in real time, loops.
    if (!/render/.test(location.search) && !window.__noAutoplay) {
      const t0 = performance.now();
      const loop = () => { window.renderOut(((performance.now() - t0) / 1000) % window.duration); requestAnimationFrame(loop); };
      if (!navigator.webdriver) requestAnimationFrame(loop);
    }
  };
  M.image = src => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });

  // ---------- layers & camera ----------
  // Draw fn inside a transformed, faded, blurred layer around (ox, oy).
  M.layer = (o, fn) => {
    const { ctx } = M;
    const { x = 0, y = 0, scale = 1, sx = scale, sy = scale, rot = 0, alpha = 1, blur = 0, ox = M.W / 2, oy = M.H / 2 } = o;
    if (alpha <= 0.001) return;
    ctx.save();
    ctx.globalAlpha *= clamp(alpha);
    if (blur > 0.3) ctx.filter = `blur(${blur.toFixed(1)}px)`;
    ctx.translate(ox + x, oy + y); ctx.rotate(rot); ctx.scale(sx, sy); ctx.translate(-ox, -oy);
    fn();
    ctx.restore();
  };
  // A camera that always breathes a little; push/pan on top of that.
  M.camera = (t, { zoom = 1, x = 0, y = 0, rot = 0, breathe = 0.012 } = {}, fn) => {
    const b = 1 + breathe * (0.5 + 0.5 * Math.sin(t * 0.6));
    M.layer({ scale: zoom * b, x: x + M.noise1(t * .25, 3) * 6, y: y + M.noise1(t * .2, 7) * 4, rot }, fn);
  };

  // ---------- backgrounds ----------
  M.bg = {
    solid(c) { M.ctx.fillStyle = c; M.ctx.fillRect(0, 0, M.W, M.H); },
    linear(stops, angle = 90) {
      const { ctx, W, H } = M, a = angle * Math.PI / 180, r = Math.hypot(W, H) / 2;
      const g = ctx.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
      stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
    // Soft drifting colour blobs (pastel product films). blobs: [{c, x, y, r}] in 0..1 units.
    mesh(t, base, blobs, { drift = 0.04, speed = 0.15 } = {}) {
      const { ctx, W, H } = M, q = 4;   // soft gradients: drawn at 1/4 resolution, scaled up
      if (!M._mesh) { M._mesh = document.createElement('canvas'); M._mesh.width = W / q; M._mesh.height = H / q; }
      const c = M._mesh.getContext('2d'), w = W / q, h = H / q;
      c.fillStyle = base; c.fillRect(0, 0, w, h);
      blobs.forEach((b, i) => {
        const x = (b.x + M.noise1(t * speed + i * 9, i + 1) * drift) * w, y = (b.y + M.noise1(t * speed + i * 4, i + 5) * drift) * h;
        const r = b.r * w, g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, M.rgba(b.c, b.a ?? .55)); g.addColorStop(1, M.rgba(b.c, 0));
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      });
      ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(M._mesh, 0, 0, W, H); ctx.restore();
    },
    // Dark stage with a flowing light ribbon (premium AI / dev-tool look).
    // Drawn at 1/4 resolution then scaled up: it is all blur, so it looks identical at ~1/16 the cost.
    ribbon(t, { base = '#050505', color = '#ff8a1f', hot = '#ffd27a', x = .5, intensity = 1 } = {}) {
      const { ctx, W, H } = M, q = 4;
      if (!M._rib) { M._rib = document.createElement('canvas'); M._rib.width = W / q; M._rib.height = H / q; }
      const g = M._rib.getContext('2d'), w = W / q, h = H / q;
      g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.fillStyle = base; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        const ph = t * .35 + i * 1.7, off = (i - 1) * w * .07;
        for (let s = 0; s <= 40; s++) {
          const v = s / 40, yy = -h * .1 + v * h * 1.2;
          const xx = w * x + off + Math.sin(v * 3.2 + ph) * w * .12 + (v - .5) * w * .35;
          s ? g.lineTo(xx, yy) : g.moveTo(xx, yy);
        }
        g.lineWidth = w * (.09 - i * .025);
        g.strokeStyle = M.rgba(i === 2 ? hot : color, .22 * intensity);
        g.filter = `blur(${(60 - i * 15) / q}px)`;
        g.stroke();
      }
      ctx.save(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(M._rib, 0, 0, W, H); ctx.restore();
    },
    // Bright sky with soft drifting clouds (glass style opener). Drawn at 1/4 res.
    sky(t, { top = '#7fb2ec', bottom = '#dbeafb', clouds = 1, seed = 5, drift = 8 } = {}) {
      const { ctx, W, H } = M, q = 4, w = W / q, h = H / q;
      if (!M._sky) { M._sky = document.createElement('canvas'); M._sky.width = w; M._sky.height = h; }
      const c = M._sky.getContext('2d');
      const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bottom); c.filter = 'none'; c.fillStyle = g; c.fillRect(0, 0, w, h);
      const r = M.rng(seed); c.filter = 'blur(6px)';
      for (let i = 0; i < 26 * clouds; i++) {
        const band = r() < .5 ? .1 + r() * .2 : .75 + r() * .25;
        const x = ((r() * 1.4 - .2) * w + t * drift * (0.5 + r())) % (w * 1.4) - w * .2, y = band * h;
        c.fillStyle = `rgba(255,255,255,${.25 + r() * .45})`;
        c.beginPath(); c.ellipse(x, y, w * (.08 + r() * .14), h * (.03 + r() * .06), 0, 0, 7); c.fill();
      }
      ctx.drawImage(M._sky, 0, 0, W, H);
    },
    // Spotlight vignette on top of whatever is drawn.
    vignette(strength = .55, c = '#000000') {
      const { ctx, W, H } = M, g = ctx.createRadialGradient(W / 2, H / 2, H * .35, W / 2, H / 2, H * .95);
      g.addColorStop(0, M.rgba(c, 0)); g.addColorStop(1, M.rgba(c, strength));
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    },
    // Fine film grain, seeded by frame so it is identical per render.
    grain(t, amount = .05) {
      const { ctx, W, H } = M;
      if (!M._grain) {
        const c = document.createElement('canvas'); c.width = c.height = 256;
        const g = c.getContext('2d'), d = g.createImageData(256, 256), r = M.rng(42);
        for (let i = 0; i < d.data.length; i += 4) { const v = r() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
        g.putImageData(d, 0, 0); M._grain = c;
      }
      const f = Math.floor(t * 24), r = M.rng(f + 1);
      ctx.save(); ctx.globalAlpha = amount; ctx.globalCompositeOperation = 'overlay';
      ctx.translate(-r() * 256, -r() * 256);
      ctx.fillStyle = ctx.createPattern(M._grain, 'repeat'); ctx.fillRect(0, 0, W + 256, H + 256);
      ctx.restore();
    },
    // Fine dot grid (tech / tool look).
    dots(c = '#ffffff', a = .07, gap = 36) {
      const { ctx, W, H } = M; ctx.fillStyle = M.rgba(c, a);
      for (let y = gap / 2; y < H; y += gap) for (let x = gap / 2; x < W; x += gap) ctx.fillRect(x, y, 2, 2);
    },
  };

  // ---------- type ----------
  M.fonts = {
    display: '"Inter Display", Inter, "SF Pro Display", -apple-system, "Helvetica Neue", Arial, sans-serif',
    text: 'Inter, "SF Pro Text", -apple-system, "Helvetica Neue", Arial, sans-serif',
    mono: '"JetBrains Mono", "SF Mono", ui-monospace, Menlo, monospace',
    serif: '"Instrument Serif", "Playfair Display", Georgia, serif',
  };
  const font = (size, weight = 600, fam = 'display') => `${weight} ${size}px ${M.fonts[fam] || fam}`;
  M.font = font;
  // Split text into words with x offsets. Accent words: wrap in *stars* to colour them.
  const layoutWords = (str, size, weight, fam, tracking) => {
    const { ctx } = M; ctx.font = font(size, weight, fam);
    const parts = str.split(' ').map(w => ({ w: w.replace(/\*/g, ''), accent: /^\*.*\*[.,!?]*$/.test(w) || /^\*/.test(w) }));
    const space = ctx.measureText(' ').width;
    let x = 0;
    parts.forEach(p => { p.width = ctx.measureText(p.w).width + tracking * size * p.w.length; p.x = x; x += p.width + space; });
    return { parts, width: x - space };
  };
  // Kinetic type, the signature move of the references: each word (or char) rises out of blur.
  // M.text('Meet *Agent* Two', { t, at: 1, x: W/2, y: H/2, size: 120 })
  M.text = (str, o) => {
    const { ctx } = M;
    const { t, at = 0, x = M.W / 2, y = M.H / 2, size = 96, weight = 600, fam = 'display', color = '#111111', accent = '#ff6a00',
      align = 'center', by = 'word', stagger = .06, dur = .7, blur = 18, rise = .35, out = null, outDur = .35,
      tracking = -0.025, ease = 'apple', alpha = 1, shadow = null, scaleIn = 0 } = o;
    const { parts, width } = layoutWords(str, size, weight, fam, tracking);
    let x0 = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
    const base = ctx.globalAlpha;                         // respect the layer/transition we are drawn in
    ctx.save(); ctx.font = font(size, weight, fam); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
    if ('letterSpacing' in ctx) ctx.letterSpacing = `${tracking * size}px`;
    if (shadow) { ctx.shadowColor = shadow; ctx.shadowBlur = size * .35; }
    let i = 0;
    parts.forEach(p => {
      const units = by === 'char' ? [...p.w].map((ch, j) => ({ ch, dx: ctx.measureText(p.w.slice(0, j)).width })) : [{ ch: p.w, dx: 0 }];
      units.forEach(u => {
        const s = at + i * stagger, k = M.seg(t, s, dur, ease);
        const ko = out != null ? M.seg(t, out + i * stagger * .4, outDur, 'inCubic') : 0;
        const a = k * (1 - ko) * alpha;
        if (a > .002) {
          ctx.globalAlpha = a * base;
          const bl = blur * (1 - k) + blur * ko;
          ctx.filter = bl > .3 ? `blur(${bl.toFixed(1)}px)` : 'none';
          ctx.fillStyle = p.accent ? accent : color;
          const yy = y + (1 - k) * size * rise - ko * size * rise * .6;
          const sc = 1 + scaleIn * (1 - k);
          ctx.save(); ctx.translate(x0 + p.x + u.dx, yy); ctx.scale(sc, sc); ctx.fillText(u.ch, 0, 0); ctx.restore();
        }
        i++;
      });
    });
    ctx.restore();
    return { width, x0 };
  };
  // Typewriter with caret, for prompts and code. Returns caret x.
  // Humanized typing: per-character times with seeded jitter, pauses after spaces/punctuation.
  // Use the SAME schedule for the picture (M.typed {schedule}) and the sound (M.cueTyping).
  M.typingSchedule = (str, at, cps = 14, seed = 7) => {
    const r = M.rng(seed), out = []; let t = at;
    for (let i = 0; i < str.length; i++) {
      out.push(+t.toFixed(3));
      const ch = str[i], base = 1 / cps;
      t += base * (0.6 + r() * 0.8) + (ch === ' ' ? base * .5 : 0) + (/[.,!?]/.test(ch) ? base * 2.5 : 0);
    }
    return out;
  };
  M.cueTyping = (str, schedule, opts = {}) => schedule.forEach((t, i) => { if (str[i] !== ' ') M.cue(t, 'type', Object.assign({ gain: (i * 7919 % 5) - 3 }, opts)); });
  // A counter that ticks: returns the value at t and cues one tick per value change.
  M.countSchedule = (from, to, at, dur, ease = 'inOutCubic') => {
    const steps = Math.abs(to - from), out = [];
    for (let k = 1; k <= steps; k++) {
      // invert the ease numerically: time when value reaches step k
      let lo = 0, hi = 1; for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2; (E[ease](m) * steps < k ? lo = m : hi = m); }
      out.push(+(at + hi * dur).toFixed(3));
    }
    return out;
  };
  M.typed = (str, o) => {
    const { ctx } = M;
    const { t, at = 0, cps = 28, x, y, size = 40, weight = 450, fam = 'text', color = '#111', caret = true, caretColor = color, align = 'left', schedule = null } = o;
    const n = schedule ? schedule.filter(v => v <= t).length : clamp(Math.floor((t - at) * cps), 0, str.length);
    const shown = str.slice(0, n);
    ctx.save(); ctx.font = font(size, weight, fam); ctx.textBaseline = 'middle'; ctx.fillStyle = color; ctx.textAlign = 'left';
    const w = ctx.measureText(shown).width, full = ctx.measureText(str).width;
    const x0 = align === 'center' ? x - full / 2 : x;
    ctx.fillText(shown, x0, y);
    const typing = t >= (schedule ? schedule[0] : at) && n < str.length;
    if (caret && t >= at - .5 && (typing || Math.floor(t * 2.2) % 2 === 0)) { ctx.fillStyle = caretColor; ctx.fillRect(x0 + w + 3, y - size * .6, Math.max(2, size * .07), size * 1.2); }
    ctx.restore();
    return { done: n >= str.length, n, caretX: x0 + w, typingEndsAt: schedule ? schedule[schedule.length - 1] : at + str.length / cps };
  };
  // Word carousel: words roll up through a fixed slot (Cards → Keys → Tickets).
  M.roller = (words, o) => {
    const { ctx } = M;
    const { t, at = 0, every = .8, x, y, size = 120, weight = 650, color = '#fff', fam = 'display', align = 'left', gap = 1.25, ghost = .28 } = o;
    const pos = Math.max(0, (t - at) / every), i = Math.floor(pos), f = E.inOutQuint(clamp((pos - i - .55) / .45));
    const base = ctx.globalAlpha;
    ctx.save(); ctx.font = font(size, weight, fam); ctx.textBaseline = 'middle'; ctx.textAlign = align;
    for (let d = -2; d <= 2; d++) {
      const idx = i + d; if (idx < 0 || idx >= words.length) continue;
      const off = (d - f) * size * gap, dist = Math.abs(d - f);
      const a = dist < .5 ? 1 - dist * (1 - ghost) * 2 : ghost * Math.max(0, 1.6 - dist);
      ctx.globalAlpha = clamp(a) * base; ctx.filter = dist > .3 ? `blur(${Math.min(8, dist * 6).toFixed(1)}px)` : 'none';
      ctx.fillStyle = color;
      ctx.save(); ctx.translate(x, y + off); const sc = dist < 1 ? 1 : .6; ctx.scale(lerp(1, sc, clamp(dist)), lerp(1, sc, clamp(dist))); ctx.fillText(words[idx], 0, 0); ctx.restore();
    }
    ctx.restore();
  };
  // Number counter with tabular digits.
  M.counter = (from, to, o) => {
    const { t, at = 0, dur = 1.2, fmt = v => Math.round(v).toLocaleString('en-US') } = o;
    const v = lerp(from, to, M.seg(t, at, dur, 'outExpo'));
    return M.text(fmt(v), Object.assign({}, o, { at: -9, blur: 0 }));
  };

  // ---------- UI primitives ----------
  M.rr = (x, y, w, h, r) => { const { ctx } = M; r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
  // Card with soft layered shadow (the "premium" shadow is two shadows: tight + wide).
  M.card = ({ x, y, w, h, r = 28, fill = '#ffffff', stroke = null, shadow = .18, glow = null }) => {
    const { ctx } = M;
    ctx.save();
    if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 80; M.rr(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill(); }
    if (shadow) {
      ctx.shadowColor = `rgba(0,0,0,${shadow})`; ctx.shadowBlur = 60; ctx.shadowOffsetY = 24; M.rr(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
      ctx.shadowColor = `rgba(0,0,0,${shadow * .6})`; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2; ctx.fill();
    }
    ctx.shadowColor = 'transparent'; M.rr(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.5; ctx.stroke(); }
    ctx.restore();
  };
  // AI prompt bar: the recurring motif for AI tools. Types its text, then the send button pulses.
  M.prompt = ({ t, at = 0, x, y, w = 900, h = 150, text = '', placeholder = 'Ask anything…', dark = false, cps = 30, sendAt = null, chips = [], accent = '#ff6a00', size = 32 }) => {
    const { ctx } = M;
    const fill = dark ? '#161616' : '#ffffff', ink = dark ? '#f2f2f2' : '#141414', mute = dark ? '#6b6b6b' : '#a3a3a3';
    M.card({ x, y, w, h, r: 30, fill, stroke: dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.06)', shadow: dark ? .5 : .12 });
    const tx = x + 36, ty = y + 50;
    if (t < at) { ctx.font = font(size, 450, 'text'); ctx.fillStyle = mute; ctx.textBaseline = 'middle'; ctx.fillText(placeholder, tx, ty); }
    const r = M.typed(text, { t, at, cps, x: tx, y: ty, size, color: ink, caretColor: accent });
    // bottom row: + and chips, send button right
    ctx.save(); ctx.strokeStyle = mute; ctx.lineWidth = 2.5; const py = y + h - 40;
    ctx.beginPath(); ctx.moveTo(tx, py); ctx.lineTo(tx + 22, py); ctx.moveTo(tx + 11, py - 11); ctx.lineTo(tx + 11, py + 11); ctx.stroke();
    let cx = tx + 50; ctx.font = font(22, 500, 'text'); ctx.textBaseline = 'middle';
    chips.forEach(c => { const cw = ctx.measureText(c).width + 32; M.rr(cx, py - 18, cw, 36, 18); ctx.fillStyle = dark ? '#262626' : '#f1f1f1'; ctx.fill(); ctx.fillStyle = ink; ctx.fillText(c, cx + 16, py); cx += cw + 10; });
    const send = sendAt != null ? M.seg(t, sendAt, .25, 'outBack') - M.seg(t, sendAt + .25, .3) : 0;
    const bx = x + w - 62, by = py, br = 24 * (1 + send * .25);
    ctx.beginPath(); ctx.arc(bx, by, br, 0, 7); ctx.fillStyle = r.done ? accent : (dark ? '#333' : '#d9d9d9'); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(bx, by + 10); ctx.lineTo(bx, by - 10); ctx.moveTo(bx - 9, by - 2); ctx.lineTo(bx, by - 11); ctx.lineTo(bx + 9, by - 2); ctx.stroke();
    ctx.restore();
    return r;
  };
  // Pill button with label.
  M.pill = ({ x, y, label, size = 30, fill = '#111', ink = '#fff', pad = 34, icon = null, scale = 1 }) => {
    const { ctx } = M; ctx.save(); ctx.font = font(size, 600, 'text');
    const w = ctx.measureText(label).width + pad * 2 + (icon ? size : 0), h = size * 2.1;
    ctx.translate(x, y); ctx.scale(scale, scale);
    M.card({ x: -w / 2, y: -h / 2, w, h, r: h / 2, fill, shadow: .2 });
    ctx.fillStyle = ink; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; ctx.fillText(label + (icon ? '  ' + icon : ''), 0, 1);
    ctx.restore(); return { w, h };
  };
  // macOS-like pointer; press = 0..1 squeeze; ripple ring at click.
  M.cursor = ({ x, y, press = 0, ripple = 0, size = 1.4, hand = false }) => {
    const { ctx } = M;
    if (ripple > 0 && ripple < 1) { ctx.save(); ctx.globalAlpha = (1 - ripple) * .5; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 10 + ripple * 46, 0, 7); ctx.stroke(); ctx.restore(); }
    ctx.save(); ctx.translate(x, y); ctx.scale(size * (1 - press * .15), size * (1 - press * .15));
    ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 30); ctx.lineTo(7.5, 23); ctx.lineTo(12.5, 34); ctx.lineTo(17, 32); ctx.lineTo(12, 21.5); ctx.lineTo(22, 21.5); ctx.closePath();
    ctx.fillStyle = '#000'; ctx.fill(); ctx.shadowColor = 'transparent'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
  };
  // Cursor path helper: moves between points with eased arcs; clicks at given times. Returns {x,y,press,ripple}.
  // path: [{t, x, y, click?}]
  M.cursorAt = (t, path) => {
    let p = path[0];
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i], b = path[i + 1];
      if (t >= a.t && t <= b.t) { const k = E.inOutCubic((t - a.t) / (b.t - a.t)); p = { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k) - Math.sin(k * Math.PI) * 30 }; break; }
      if (t > b.t) p = b;
    }
    let press = 0, ripple = 0;
    path.forEach(q => { if (q.click) { press = Math.max(press, M.seg(t, q.t, .08, 'linear') - M.seg(t, q.t + .1, .12, 'linear')); if (t >= q.t && t < q.t + .5) ripple = (t - q.t) / .5; } });
    return { x: p.x, y: p.y, press, ripple };
  };
  // App window with traffic lights. Returns content rect.
  M.window = ({ x, y, w, h, title = '', dark = false, r = 22 }) => {
    const { ctx } = M;
    M.card({ x, y, w, h, r, fill: dark ? '#141414' : '#ffffff', shadow: dark ? .55 : .16, stroke: dark ? 'rgba(255,255,255,.08)' : 'rgba(0,0,0,.08)' });
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { ctx.beginPath(); ctx.arc(x + 30 + i * 26, y + 30, 8, 0, 7); ctx.fillStyle = c; ctx.fill(); });
    if (title) { ctx.font = font(20, 600, 'text'); ctx.fillStyle = dark ? '#8a8a8a' : '#777'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(title, x + w / 2, y + 30); ctx.textAlign = 'left'; }
    ctx.fillStyle = dark ? 'rgba(255,255,255,.06)' : 'rgba(0,0,0,.06)'; ctx.fillRect(x, y + 58, w, 1.5);
    return { x: x + 24, y: y + 76, w: w - 48, h: h - 100 };
  };
  // Phone mockup. Returns screen rect; draw the screen inside M.clipRect(screen, fn).
  M.phone = ({ cx, cy, h = 820, dark = true }) => {
    const { ctx } = M, w = h * .49, x = cx - w / 2, y = cy - h / 2;
    M.card({ x, y, w, h, r: h * .13, fill: dark ? '#0d0d0d' : '#e9e9ea', shadow: .35 });
    const s = { x: x + h * .022, y: y + h * .022, w: w - h * .044, h: h - h * .044, r: h * .11 };
    M.rr(s.x, s.y, s.w, s.h, s.r); ctx.fillStyle = '#000'; ctx.fill();
    return s;
  };
  M.island = s => { const { ctx } = M; M.rr(s.x + s.w / 2 - s.w * .17, s.y + s.w * .045, s.w * .34, s.w * .095, s.w * .05); ctx.fillStyle = '#000'; ctx.fill(); };
  M.clipRect = (r, fn) => { const { ctx } = M; ctx.save(); M.rr(r.x, r.y, r.w, r.h, r.r || 0); ctx.clip(); fn(); ctx.restore(); };
  // Grey placeholder lines (UI that reads as a picture, not as copy).
  M.lines = ({ x, y, w, rows = 3, gap = 26, h = 12, c = 'rgba(0,0,0,.1)', seed = 3 }) => {
    const r = M.rng(seed), { ctx } = M; ctx.fillStyle = c;
    for (let i = 0; i < rows; i++) { M.rr(x, y + i * gap, w * (i === rows - 1 ? .55 : .8 + r() * .2), h, h / 2); ctx.fill(); }
  };
  // Rounded app icon with gradient and glyph text.
  M.appIcon = ({ cx, cy, size = 220, colors = ['#2b2b2b', '#111'], glyph = '', glyphColor = '#fff', image = null }) => {
    const { ctx } = M, x = cx - size / 2, y = cy - size / 2;
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.28)'; ctx.shadowBlur = size * .25; ctx.shadowOffsetY = size * .08;
    M.rr(x, y, size, size, size * .225);
    const g = ctx.createLinearGradient(x, y, x, y + size); g.addColorStop(0, colors[0]); g.addColorStop(1, colors[1]); ctx.fillStyle = g; ctx.fill();
    ctx.shadowColor = 'transparent';
    if (image) { ctx.clip(); ctx.drawImage(image, x, y, size, size); }
    else if (glyph) { ctx.fillStyle = glyphColor; ctx.font = font(size * .48, 800); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(glyph, cx, cy + size * .03); }
    ctx.restore();
  };
  // Sparkle/asterisk mark (generic, not any brand's logo).
  M.spark = ({ cx, cy, r = 60, rays = 10, color = '#ff8a3d', rot = 0, glow = true, k = 1 }) => {
    const { ctx } = M; ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot);
    if (glow) { ctx.shadowColor = color; ctx.shadowBlur = r * .8; }
    ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.lineWidth = r * .16;
    for (let i = 0; i < rays; i++) { const a = i / rays * Math.PI * 2, l = r * (i % 2 ? .78 : 1) * k; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * .12, Math.sin(a) * r * .12); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); ctx.stroke(); }
    ctx.restore();
  };


  // ---------- glass (on request: "glass style") ----------
  // Copy the device-space pixels under a path so glass can blur / magnify what is behind it.
  const snap = (bx, by, bw, bh) => {
    const c = M._snapC || (M._snapC = document.createElement('canvas'));
    bw = Math.max(1, Math.ceil(bw)); bh = Math.max(1, Math.ceil(bh));
    // exact size every time: a blur filter samples past the source rect, so leftovers would leak in
    if (c.width !== bw || c.height !== bh) { c.width = bw; c.height = bh; }
    const g = c.getContext('2d'); g.clearRect(0, 0, bw, bh); g.drawImage(M.ctx.canvas, bx, by, bw, bh, 0, 0, bw, bh);
    return c;
  };
  const devBox = (x, y, w, h, pad) => {
    const m = M.ctx.getTransform(), pts = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].map(([a, b]) => [m.a * a + m.c * b + m.e, m.b * a + m.d * b + m.f]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const bx = Math.max(0, Math.floor(Math.min(...xs) - pad)), by = Math.max(0, Math.floor(Math.min(...ys) - pad));
    return { bx, by, bw: Math.min(M.W, Math.ceil(Math.max(...xs) + pad)) - bx, bh: Math.min(M.H, Math.ceil(Math.max(...ys) + pad)) - by, scale: Math.hypot(m.a, m.b) };
  };
  // Frosted glass panel: blurs and brightens what is behind it, with a lit edge and soft shadow.
  M.glass = ({ x, y, w, h, r = 28, blur = 22, tint = 'rgba(255,255,255,0.30)', dark = false, edge = 1, shadow = .10, sheen = .35 }) => {
    const { ctx } = M;
    if (w <= 1 || h <= 1) return;
    const d = devBox(x, y, w, h, blur * 2);
    const img = snap(d.bx, d.by, d.bw, d.bh);
    ctx.save();
    if (shadow) { ctx.shadowColor = `rgba(0,0,0,${shadow})`; ctx.shadowBlur = 50; ctx.shadowOffsetY = 18; M.rr(x, y, w, h, r); ctx.fillStyle = 'rgba(0,0,0,0.01)'; ctx.fill(); ctx.shadowColor = 'transparent'; }
    M.rr(x, y, w, h, r); ctx.clip();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.filter = `blur(${(blur * d.scale).toFixed(1)}px) saturate(1.5) brightness(${dark ? .8 : 1.08})`;
    ctx.drawImage(img, 0, 0, d.bw, d.bh, d.bx, d.by, d.bw, d.bh);
    ctx.restore();
    ctx.fillStyle = dark ? 'rgba(20,20,28,0.42)' : tint; ctx.fillRect(x, y, w, h);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, `rgba(255,255,255,${sheen * (dark ? .25 : 1)})`); g.addColorStop(.45, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
    ctx.restore();
    if (edge) {
      ctx.save(); M.rr(x + .75, y + .75, w - 1.5, h - 1.5, r);
      const e = ctx.createLinearGradient(x, y, x + w * .6, y + h);
      e.addColorStop(0, `rgba(255,255,255,${.95 * edge})`); e.addColorStop(.5, `rgba(255,255,255,${.18 * edge})`); e.addColorStop(1, `rgba(255,255,255,${.5 * edge})`);
      ctx.strokeStyle = e; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
    }
  };
  // Liquid-glass orb: magnifies what is under it, rim light, specular highlight, soft shadow.
  M.lens = ({ cx, cy, r, mag = 1.35, tint = 'rgba(255,255,255,0.06)', shadow = .22, alpha = 1 }) => {
    const { ctx } = M;
    if (r < 1 || alpha <= 0) return;
    const d = devBox(cx - r, cy - r, 2 * r, 2 * r, 4);
    const img = snap(d.bx, d.by, d.bw, d.bh);
    ctx.save(); ctx.globalAlpha *= alpha;
    if (shadow) { ctx.save(); ctx.shadowColor = `rgba(0,0,0,${shadow})`; ctx.shadowBlur = r * .6; ctx.shadowOffsetY = r * .18; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fillStyle = 'rgba(0,0,0,0.01)'; ctx.fill(); ctx.restore(); }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.clip();
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    const dcx = d.bx + d.bw / 2, dcy = d.by + d.bh / 2;
    ctx.translate(dcx, dcy); ctx.scale(mag, mag); ctx.translate(-dcx, -dcy);
    ctx.drawImage(img, 0, 0, d.bw, d.bh, d.bx, d.by, d.bw, d.bh);
    ctx.restore();
    ctx.fillStyle = tint; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    const inner = ctx.createRadialGradient(cx, cy, r * .55, cx, cy, r);
    inner.addColorStop(0, 'rgba(255,255,255,0)'); inner.addColorStop(.85, 'rgba(255,255,255,0.10)'); inner.addColorStop(1, 'rgba(255,255,255,0.55)');
    ctx.fillStyle = inner; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    const dk = ctx.createRadialGradient(cx + r * .25, cy + r * .35, r * .2, cx, cy, r * 1.05);
    dk.addColorStop(0, 'rgba(0,0,0,0)'); dk.addColorStop(1, 'rgba(0,0,0,0.18)'); ctx.fillStyle = dk; ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.filter = `blur(${(r * .06).toFixed(1)}px)`; ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(cx - r * .38, cy - r * .45, r * .28, r * .13, -.6, 0, 7); ctx.fill();
    ctx.restore();
    ctx.save(); ctx.globalAlpha *= alpha; ctx.beginPath(); ctx.arc(cx, cy, r - .75, 0, 7); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.restore();
  };
  // Glowing light orbs that drift behind glass (so the frost has colour to bend).
  // M.orbs(t, [{c:'#ff7ab0', x:.3, y:.5, r:120}], {k})
  M.orbs = (t, list, { k = 1, drift = 30 } = {}) => {
    const { ctx } = M; if (k <= 0) return;
    list.forEach((o, i) => {
      const s = E.outBack(clamp(k * 1.2 - i * .08)), r = (o.r || 120) * s;
      if (r <= 1) return;
      const x = o.x * M.W + M.noise1(t * .3 + i * 3, i + 2) * drift, y = o.y * M.H + M.noise1(t * .25 + i * 5, i + 9) * drift;
      const g = ctx.createRadialGradient(x - r * .3, y - r * .35, r * .05, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(.35, o.c); g.addColorStop(1, M.rgba(o.c, .0));
      ctx.save(); ctx.globalAlpha *= o.a ?? .95; ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.restore();
    });
  };
  // Translucent glass flower (petals with lit edges). k 0..1 grows it.
  M.glassFlower = ({ cx, cy, r = 160, petals = 18, k = 1, rot = 0, core = '#ffffff', alpha = 1 }) => {
    const { ctx } = M; if (k <= 0) return;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(cx, cy); ctx.rotate(rot);
    for (let i = 0; i < petals; i++) {
      const kk = clamp(k * 1.3 - i / petals * .3);
      if (kk <= 0) continue;
      ctx.save(); ctx.rotate(i / petals * Math.PI * 2);
      const L = r * E.outBack(kk), W2 = r * .2 * kk;
      const g = ctx.createLinearGradient(0, -r * .3, 0, -L);
      g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0.85)');
      ctx.beginPath(); ctx.ellipse(0, -r * .3 - L * .4, W2, L * .45, 0, 0, 7);
      ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.95)'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, r * .3 * E.outBack(clamp(k * 1.2)), 0, 7); ctx.fillStyle = core; ctx.fill();
    ctx.restore();
  };

  // ---------- transitions ----------
  // Blur-zoom handoff between two scenes. k 0→1. The default motion-designer cut.
  M.tx = {
    blurZoom(k, drawA, drawB, { zoom = .08, blur = 26 } = {}) {
      if (k < 1) M.layer({ scale: 1 + zoom * E.inCubic(k), alpha: 1 - E.inOutCubic(k), blur: blur * E.inCubic(k) }, drawA);
      if (k > 0) M.layer({ scale: 1 - zoom * (1 - E.outCubic(k)), alpha: E.inOutCubic(k), blur: blur * (1 - E.outCubic(k)) }, drawB);
    },
    // Circle mask reveal from a point (ref: the lens bubble). k 0→1.
    circle(k, drawA, drawB, { x = M.W / 2, y = M.H / 2 } = {}) {
      drawA();
      if (k <= 0) return;
      const { ctx } = M, r = E.inOutQuint(k) * Math.hypot(M.W, M.H);
      ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip(); drawB(); ctx.restore();
    },
    // Hard cut at the handoff's midpoint (brand-sizzle style: every cut gets a click).
    cut(k, drawA, drawB) { (k < .5 ? drawA : drawB)(); },
    // Directional push with motion blur.
    push(k, drawA, drawB, { dir = -1, blur = 30 } = {}) {
      const e = E.inOutQuint(k), b = Math.sin(k * Math.PI) * blur;
      M.layer({ x: dir * e * M.W, blur: b }, drawA);
      M.layer({ x: dir * (e - 1) * M.W, blur: b }, drawB);
    },
  };
  // Scene runner: [{at, dur, draw(t local, k)}] with handoffs; returns active scenes for t.
  M.scenes = (t, list, { handoff = .5, style = 'blurZoom' } = {}) => {
    const i = list.findIndex(s => t < s.at + s.dur);
    const cur = list[i < 0 ? list.length - 1 : i], next = list[i + 1];
    const dA = () => cur.draw(t - cur.at, t), k = next ? clamp((t - (next.at - handoff / 2)) / handoff) : 0;
    if (next && k > 0) M.tx[next.tx || style](k, dA, () => next.draw(t - next.at, t), next.txOpts || {});
    else dA();
  };

  window.M = M;
})();
