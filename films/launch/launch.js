// SnapEdit launch film: motion design that lays itself out for any canvas (16:9, 9:16, 1:1…).
// Deterministic: renderOut(t) always draws the same frame for the same t.
(function () {
  const canvas = document.getElementById('c');
  const x = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height, LAND = W / H > 1.2;
  const U = Math.min(W, H) / 1080;
  window.duration = 26;
  window.fps = 30;

  const C = { cream: '#f6f2ea', paper: '#fffdf8', ink: '#0a0a0a', ink2: '#3a3733', muted: '#8a847a', line: '#e4ddd0',
    sand: '#d9cdb4', sand2: '#efe8da', yellow: '#ffd60a', rust: '#b4532a' };
  const SANS = 'Inter, "Inter Display", Helvetica, Arial, sans-serif';
  const MONO = '"DejaVu Sans Mono", ui-monospace, Menlo, monospace';

  // ---------- math ----------
  const cl = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const pr = (t, a, b) => cl((t - a) / (b - a));
  const eo = k => 1 - Math.pow(1 - cl(k), 3);
  const eio = k => { k = cl(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
  const back = k => { k = cl(k); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  const lerp = (a, b, k) => a + (b - a) * k;
  const hash = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

  // ---------- drawing helpers ----------
  function rr(px, py, w, h, r) { x.beginPath(); x.roundRect ? x.roundRect(px, py, w, h, Math.min(r, w / 2, h / 2)) : x.rect(px, py, w, h); }
  function font(size, weight = 800, fam = SANS) { x.font = `${weight} ${size}px ${fam}`; }
  function fit(text, maxW, size, weight) { font(size, weight); const w = x.measureText(text).width; return w > maxW ? size * maxW / w : size; }
  function text(str, px, py, size, { weight = 800, color = C.ink, align = 'left', alpha = 1, fam = SANS, base = 'middle' } = {}) {
    x.save(); x.globalAlpha *= alpha; font(size, weight, fam); x.fillStyle = color; x.textAlign = align; x.textBaseline = base;
    x.fillText(str, px, py); x.restore();
  }
  // Words fly up one after another.
  function kinetic(str, px, py, size, t0, t, { weight = 900, color = C.ink, align = 'left', stagger = 0.08, maxW = Infinity } = {}) {
    size = fit(str, maxW, size, weight);
    font(size, weight);
    const words = str.split(' '), space = x.measureText(' ').width;
    const total = x.measureText(str).width;
    let cx = align === 'center' ? px - total / 2 : align === 'right' ? px - total : px;
    words.forEach((w, i) => {
      const k = eo(pr(t, t0 + i * stagger, t0 + i * stagger + 0.45));
      text(w, cx, py + (1 - k) * size * 0.6, size, { weight, color, alpha: k });
      font(size, weight); cx += x.measureText(w).width + space;
    });
    return size;
  }

  let logo = null;
  function drawLogo(cx, cy, s, alpha = 1) {
    x.save(); x.globalAlpha *= alpha;
    rr(cx - s / 2, cy - s / 2, s, s, s * 0.22); x.save(); x.clip();
    if (logo && logo.complete) x.drawImage(logo, cx - s / 2, cy - s / 2, s, s); else { x.fillStyle = C.ink; x.fill(); }
    x.restore(); x.restore();
  }
  function cursor(px, py, press = 0) {
    const s = 34 * U * (1 - press * 0.15);
    x.save(); x.translate(px, py);
    x.beginPath(); x.moveTo(0, 0); x.lineTo(0, s); x.lineTo(s * 0.28, s * 0.74); x.lineTo(s * 0.5, s * 1.12); x.lineTo(s * 0.64, s * 1.05);
    x.lineTo(s * 0.44, s * 0.68); x.lineTo(s * 0.8, s * 0.68); x.closePath();
    x.fillStyle = C.ink; x.strokeStyle = '#fff'; x.lineWidth = 3 * U; x.lineJoin = 'round'; x.stroke(); x.fill();
    if (press > 0) { x.globalAlpha = press * 0.5; x.strokeStyle = C.rust; x.lineWidth = 3 * U; x.beginPath(); x.arc(0, 0, 30 * U * (1 + press), 0, Math.PI * 2); x.stroke(); }
    x.restore();
  }

  // ---------- layout ----------
  // Landscape: words on the left, product on the right. Vertical: words on top, product below.
  const HEAD = LAND ? { x: W * 0.07, y: H * 0.38, w: W * 0.36, size: 96 * U } : { x: W * 0.08, y: H * 0.115, w: W * 0.84, size: 104 * U };
  const MOCK = LAND ? { x: W * 0.47, y: H * 0.1, w: W * 0.46, h: H * 0.8 } : { x: W * 0.07, y: H * 0.255, w: W * 0.86, h: H * 0.69 };

  function headline(step, title, sub, t0, t1, t) {
    const out = eio(pr(t, t1 - 0.3, t1));
    x.save(); x.globalAlpha = 1 - out; x.translate(0, -out * 30 * U);
    const k = eo(pr(t, t0, t0 + 0.4));
    text(step, HEAD.x, HEAD.y - HEAD.size * 0.95, 30 * U, { weight: 700, color: C.rust, fam: MONO, alpha: k });
    const size = kinetic(title, HEAD.x, HEAD.y, HEAD.size, t0 + 0.05, t, { maxW: HEAD.w });
    text(sub, HEAD.x, HEAD.y + size * 0.85, 36 * U, { weight: 500, color: C.muted, alpha: eo(pr(t, t0 + 0.35, t0 + 0.8)) });
    x.restore();
  }

  // The editor window that carries scenes 3–7.
  function mockFrame(t, enter, leave) {
    const k = back(pr(t, enter, enter + 0.7)), o = eio(pr(t, leave - 0.4, leave));
    const m = MOCK;
    x.save();
    x.globalAlpha = cl(pr(t, enter, enter + 0.3)) * (1 - o);
    const cx = m.x + m.w / 2, cy = m.y + m.h / 2, s = lerp(0.9, 1, k) * lerp(1, 0.94, o);
    x.translate(cx, cy + (1 - k) * 80 * U); x.scale(s, s); x.translate(-cx, -cy);
    x.shadowColor = 'rgba(40,30,10,.18)'; x.shadowBlur = 60 * U; x.shadowOffsetY = 24 * U;
    rr(m.x, m.y, m.w, m.h, 28 * U); x.fillStyle = C.paper; x.fill();
    x.shadowColor = 'transparent'; x.strokeStyle = C.line; x.lineWidth = 2 * U; x.stroke();
    // title bar
    const bar = 64 * U;
    x.beginPath(); x.moveTo(m.x, m.y + bar); x.lineTo(m.x + m.w, m.y + bar); x.stroke();
    ['#e4ddd0', '#e4ddd0', '#e4ddd0'].forEach((c, i) => { x.beginPath(); x.arc(m.x + 34 * U + i * 24 * U, m.y + bar / 2, 7 * U, 0, Math.PI * 2); x.fillStyle = c; x.fill(); });
    drawLogo(m.x + m.w / 2 - 74 * U, m.y + bar / 2, 30 * U);
    text('SnapEdit', m.x + m.w / 2 - 50 * U, m.y + bar / 2, 24 * U, { weight: 800 });
    return { body: { x: m.x + 24 * U, y: m.y + bar + 24 * U, w: m.w - 48 * U, h: m.h - bar - 48 * U } };
  }

  // A stylised sunset clip, drawn procedurally so the film stays deterministic.
  function sunset(r, t) {
    x.save(); rr(r.x, r.y, r.w, r.h, 14 * U); x.clip();
    const g = x.createLinearGradient(0, r.y, 0, r.y + r.h * 0.62);
    g.addColorStop(0, '#f2b880'); g.addColorStop(1, '#f8e3c2');
    x.fillStyle = g; x.fillRect(r.x, r.y, r.w, r.h);
    x.fillStyle = '#ff8f4f'; x.beginPath(); x.arc(r.x + r.w * 0.5, r.y + r.h * (0.6 - 0.02 * Math.sin(t * 0.8)), r.w * 0.16, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#24404f'; x.fillRect(r.x, r.y + r.h * 0.6, r.w, r.h * 0.4);
    x.strokeStyle = 'rgba(246,242,234,.35)'; x.lineWidth = 3 * U;
    for (let i = 0; i < 9; i++) {
      const yy = r.y + r.h * (0.64 + i * 0.04), ph = t * 1.6 + i;
      x.beginPath();
      for (let j = 0; j <= 24; j++) { const xx = r.x + r.w * j / 24; const yo = Math.sin(j * 0.9 + ph) * 4 * U; j ? x.lineTo(xx, yy + yo) : x.moveTo(xx, yy + yo); }
      x.stroke();
    }
    x.restore();
  }

  // Inside the window: preview on top, timeline below.
  function editorLayout(b) {
    const tlH = b.h * 0.26, stH = b.h - tlH - 20 * U;
    const sw = Math.min(stH * 9 / 16, b.w * 0.9), sh = sw * 16 / 9;
    return { stage: { x: b.x + (b.w - sw) / 2, y: b.y + (stH - sh) / 2, w: sw, h: sh }, tl: { x: b.x, y: b.y + stH + 20 * U, w: b.w, h: tlH } };
  }
  function timeline(r, t, { clip = 1, texts = 0, playhead = 0 } = {}) {
    rr(r.x, r.y, r.w, r.h, 14 * U); x.fillStyle = C.cream; x.fill();
    const pad = 16 * U, tw = r.w - pad * 2, rowH = (r.h - pad * 2) / 2;
    for (let i = 0; i <= 8; i++) { x.fillStyle = C.line; x.fillRect(r.x + pad + tw * i / 8, r.y + pad * 0.5, 1.5 * U, 8 * U); }
    if (clip > 0) { rr(r.x + pad, r.y + pad + 12 * U, tw * clip, rowH - 14 * U, 9 * U); x.fillStyle = C.ink; x.fill();
      text('▶ sunset.mp4', r.x + pad + 14 * U, r.y + pad + 12 * U + (rowH - 14 * U) / 2, 20 * U, { weight: 700, color: C.cream, alpha: cl(clip * 3 - 2) }); }
    for (let i = 0; i < 4; i++) {
      const k = eo(cl(texts * 4 - i));
      if (k <= 0) continue;
      rr(r.x + pad + tw * (0.02 + i * 0.245), r.y + pad + rowH + 6 * U, tw * 0.23 * k, rowH - 14 * U, 9 * U); x.fillStyle = C.sand; x.fill();
    }
    if (playhead > 0) { const px = r.x + pad + tw * playhead; x.fillStyle = C.rust; x.fillRect(px - 1.5 * U, r.y + 6 * U, 3 * U, r.h - 12 * U); }
  }

  // ---------- scenes ----------
  function sceneHook(t) {
    const cx = W / 2, size = (LAND ? 132 : 112) * U, lh = size * 1.12;
    const lines = ['Editing a reel', 'shouldn’t take'];
    const y0 = H / 2 - lh * 1.1;
    const out = eio(pr(t, 2.9, 3.25));
    x.save(); x.globalAlpha = 1 - out;
    lines.forEach((l, i) => kinetic(l, cx, y0 + i * lh, size, 0.15 + i * 0.35, t, { align: 'center', maxW: W * 0.86 }));
    // "all night." gets struck through and replaced by "a snap."
    const y3 = y0 + 2 * lh, k1 = eo(pr(t, 0.9, 1.3));
    font(size, 900); const w1 = x.measureText('all night.').width;
    const swap = eio(pr(t, 1.95, 2.3));
    text('all night.', cx, y3 + (1 - k1) * 40 * U - swap * lh * 0.5, size, { weight: 900, color: C.muted, align: 'center', alpha: k1 * (1 - swap) });
    const strike = eo(pr(t, 1.45, 1.8));
    if (strike > 0 && swap < 1) { x.save(); x.globalAlpha = 1 - swap; x.fillStyle = C.rust; x.fillRect(cx - w1 / 2 - 10 * U, y3 - 4 * U - swap * lh * 0.5, (w1 + 20 * U) * strike, 12 * U); x.restore(); }
    if (swap > 0) {
      const p = back(pr(t, 2.1, 2.55)); font(size, 900); const w2 = x.measureText('a snap.').width;
      x.save(); x.translate(cx, y3); x.scale(p, p);
      rr(-w2 / 2 - 24 * U, -size * 0.62, w2 + 48 * U, size * 1.24, 18 * U); x.fillStyle = C.yellow; x.fill();
      text('a snap.', 0, 0, size, { weight: 900, align: 'center' });
      x.restore();
    }
    x.restore();
  }

  function sceneLogo(t) {
    // Ink circle wipes in from the centre, logo snaps in with three burst lines, wordmark follows.
    const t0 = 3.2, k = eio(pr(t, t0, t0 + 0.55));
    const R = Math.hypot(W, H) / 2 * k;
    x.save(); x.beginPath(); x.arc(W / 2, H / 2, R, 0, Math.PI * 2); x.fillStyle = C.ink; x.fill(); x.restore();
    const s = (LAND ? 300 : 340) * U, p = back(pr(t, t0 + 0.35, t0 + 0.85));
    const lx = LAND ? W / 2 - 230 * U : W / 2, ly = LAND ? H / 2 : H / 2 - 120 * U;
    x.save(); x.translate(lx, ly); x.scale(p, p); x.rotate((1 - p) * -0.25); drawLogo(0, 0, s); x.restore();
    const burst = pr(t, t0 + 0.7, t0 + 1.1);
    if (burst > 0 && burst < 1) {
      x.save(); x.strokeStyle = C.cream; x.lineCap = 'round'; x.lineWidth = 12 * U; x.globalAlpha = 1 - burst;
      [-0.9, -0.5, -0.1].forEach(a => {
        const r0 = s * (0.62 + burst * 0.25), r1 = s * (0.8 + burst * 0.35);
        const ang = a - Math.PI / 4;
        x.beginPath(); x.moveTo(lx + Math.cos(ang) * r0, ly + Math.sin(ang) * r0); x.lineTo(lx + Math.cos(ang) * r1, ly + Math.sin(ang) * r1); x.stroke();
      });
      x.restore();
    }
    const wk = eo(pr(t, t0 + 0.8, t0 + 1.3));
    if (LAND) text('SnapEdit', lx + s * 0.75 + (1 - wk) * 40 * U, ly, 150 * U, { weight: 900, color: C.cream, alpha: wk });
    else text('SnapEdit', W / 2, ly + s * 0.85 + (1 - wk) * 40 * U, 140 * U, { weight: 900, color: C.cream, alpha: wk, align: 'center' });
    const tk = eo(pr(t, t0 + 1.2, t0 + 1.6));
    const tag = 'The reel editor that works with Claude.';
    if (LAND) text(tag, lx + s * 0.75, ly + 105 * U, 40 * U, { weight: 500, color: '#b9b2a6', alpha: tk });
    else text(tag, W / 2, ly + s * 0.85 + 120 * U, fit(tag, W * 0.84, 42 * U, 500), { weight: 500, color: '#b9b2a6', alpha: tk, align: 'center' });
    // Wipe back to cream.
    const back2 = eio(pr(t, 5.3, 5.75));
    if (back2 > 0) { x.save(); x.beginPath(); x.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * back2, 0, Math.PI * 2); x.fillStyle = C.cream; x.fill(); x.restore(); }
  }

  const CAPS = [['THIS', 'IS'], ['SO', 'MUCH'], ['FASTER']];
  function sceneEditor(t) {
    const { body } = mockFrame(t, 5.6, 21.2);
    x.save(); x.globalAlpha *= cl(pr(t, 5.6, 5.9)) * (1 - eio(pr(t, 20.8, 21.2)));
    const L = editorLayout(body);

    if (t < 13.2) {
      // 01 drop a video in, 02 captions appear
      const drop = eo(pr(t, 6.6, 7.4));
      rr(L.stage.x, L.stage.y, L.stage.w, L.stage.h, 14 * U); x.fillStyle = C.sand2; x.fill();
      if (drop < 1) {
        x.setLineDash([10 * U, 8 * U]); x.strokeStyle = C.sand; x.lineWidth = 3 * U; x.stroke(); x.setLineDash([]);
        text('Drop a video', L.stage.x + L.stage.w / 2, L.stage.y + L.stage.h / 2, 26 * U, { weight: 700, color: C.muted, align: 'center', alpha: 1 - drop });
      }
      if (drop > 0) { x.save(); x.globalAlpha *= drop; sunset(L.stage, t); x.restore(); }
      // captions with the spoken word highlighted
      if (t > 9.6) {
        const ct = t - 9.9, idx = Math.floor(cl(ct / 1.0, 0, 2.999));
        const words = CAPS[idx];
        if (ct > 0) {
          const local = ct - idx * 1.0, size = L.stage.w * 0.13;
          font(size, 900); const sp = x.measureText(' ').width;
          const tw = words.reduce((s, w) => s + x.measureText(w).width, 0) + sp * (words.length - 1);
          let px = L.stage.x + (L.stage.w - tw) / 2; const py = L.stage.y + L.stage.h * 0.7;
          const pop = back(pr(local, 0, 0.2));
          x.save(); x.translate(L.stage.x + L.stage.w / 2, py); x.scale(pop, pop); x.translate(-(L.stage.x + L.stage.w / 2), -py);
          words.forEach((w, i) => {
            const on = local >= i * 0.4;
            const isActive = on && (i === words.length - 1 || local < (i + 1) * 0.4);
            x.save(); font(size, 900); x.lineJoin = 'round'; x.lineWidth = size * 0.16; x.strokeStyle = '#000'; x.textBaseline = 'middle';
            x.strokeText(w, px, py); x.fillStyle = isActive ? C.yellow : '#fff'; x.fillText(w, px, py); x.restore();
            font(size, 900); px += x.measureText(w).width + sp;
          });
          x.restore();
        }
      }
      // cursor drags a file in
      if (t < 7.6) {
        const k = eio(pr(t, 5.9, 6.8));
        const fx = lerp(body.x + body.w * (LAND ? 1.05 : 0.95), L.stage.x + L.stage.w / 2, k), fy = lerp(body.y + body.h * 0.9, L.stage.y + L.stage.h * 0.45, k);
        const fa = 1 - eo(pr(t, 6.8, 7.2));
        x.save(); x.globalAlpha *= fa; x.translate(fx, fy); x.rotate((1 - k) * 0.12);
        rr(-110 * U, -70 * U, 220 * U, 140 * U, 14 * U); x.fillStyle = C.paper; x.shadowColor = 'rgba(0,0,0,.2)'; x.shadowBlur = 30 * U; x.fill(); x.shadowColor = 'transparent';
        sunset({ x: -100 * U, y: -60 * U, w: 200 * U, h: 90 * U }, t);
        text('sunset.mp4', 0, 50 * U, 20 * U, { weight: 700, align: 'center' });
        x.restore();
        cursor(fx + 70 * U, fy + 40 * U, pr(t, 6.75, 6.85) * (1 - pr(t, 6.85, 7.0)));
      }
      const cap = pr(t, 9.7, 12.0);
      timeline(L.tl, t, { clip: eo(pr(t, 7.0, 7.6)), texts: cap, playhead: t > 7.4 ? cl((t - 7.4) / 5.8) : 0 });
      // "runs in your browser" badge
      const bk = eo(pr(t, 10.2, 10.6)) * (1 - eo(pr(t, 12.8, 13.1)));
      if (bk > 0) {
        const label = '✦ Runs privately in your browser';
        font(22 * U, 700); const bw = x.measureText(label).width + 40 * U;
        x.save(); x.globalAlpha *= bk; rr(L.stage.x + L.stage.w / 2 - bw / 2, L.stage.y + 20 * U, bw, 46 * U, 23 * U); x.fillStyle = C.ink; x.fill();
        text(label, L.stage.x + L.stage.w / 2, L.stage.y + 43 * U, 22 * U, { weight: 700, color: C.cream, align: 'center' }); x.restore();
      }
    } else if (t < 16.6) {
      // 03 remove silences: a waveform with pauses striped, then squeezed out
      const p = { x: body.x, y: body.y + body.h * 0.18, w: body.w, h: body.h * 0.46 };
      const gaps = [[13, 19], [31, 38], [49, 54]], N = 64;
      const stripe = eo(pr(t, 14.0, 14.4)), squeeze = eio(pr(t, 14.9, 15.7));
      const isGap = i => gaps.some(([a, b]) => i >= a && i <= b);
      const widths = []; for (let i = 0; i < N; i++) widths.push(isGap(i) ? 1 - squeeze : 1);
      const bw0 = p.w / N, sum = widths.reduce((a, b) => a + b, 0);
      const startX = p.x + (p.w - sum * bw0) / 2;
      let px = startX;
      for (let i = 0; i < N; i++) {
        const bw = widths[i] * bw0, amp = isGap(i) ? 0.04 : 0.25 + 0.75 * hash(i) * (0.6 + 0.4 * Math.sin(i * 0.5));
        const bh = p.h * amp * (0.9 + 0.1 * Math.sin(t * 6 + i));
        if (bw > 0.5) { rr(px + bw * 0.15, p.y + p.h / 2 - bh / 2, Math.max(1, bw * 0.7), bh, 4 * U); x.fillStyle = isGap(i) ? C.sand : C.ink; x.fill(); }
        px += bw;
      }
      // stripes over the pauses
      if (stripe > 0 && squeeze < 1) {
        let gx = startX;
        for (let i = 0; i < N; i++) {
          const bw = widths[i] * bw0;
          if (isGap(i) && (i === 0 || !isGap(i - 1))) {
            const gap = gaps.find(([a]) => a === i); let gw = 0; for (let j = gap[0]; j <= gap[1]; j++) gw += widths[j] * bw0;
            x.save(); x.globalAlpha = stripe * (1 - squeeze); rr(gx, p.y, gw, p.h, 10 * U); x.clip();
            x.fillStyle = 'rgba(180,83,42,.25)'; x.fillRect(gx, p.y, gw, p.h);
            x.strokeStyle = 'rgba(180,83,42,.6)'; x.lineWidth = 6 * U;
            for (let s = -p.h; s < gw + p.h; s += 18 * U) { x.beginPath(); x.moveTo(gx + s, p.y + p.h); x.lineTo(gx + s + p.h, p.y); x.stroke(); }
            x.restore();
          }
          gx += bw;
        }
      }
      const secs = Math.round(lerp(42, 31, squeeze));
      text(`0:${secs}`, body.x + body.w / 2, body.y + body.h * 0.8, 92 * U, { weight: 900, align: 'center', fam: SANS });
      text(squeeze > 0.98 ? '11 seconds of silence, gone.' : 'Pauses found: 3', body.x + body.w / 2, body.y + body.h * 0.9, 30 * U, { weight: 600, color: C.muted, align: 'center' });
    } else if (t < 20.6) {
      // 04 notes for Claude pile up, get sent, get ticked off
      const notes = [['1:23', 'cut the “um” here'], ['2:10–2:40', 'speed this part up'], ['General', 'warmer caption color']];
      const ch = Math.min(110 * U, body.h * 0.16), gap = 18 * U, y0 = body.y + body.h * 0.08;
      notes.forEach(([tm, tx], i) => {
        const k = back(pr(t, 16.8 + i * 0.3, 17.3 + i * 0.3));
        if (k <= 0) return;
        const done = pr(t, 18.9 + i * 0.3, 19.1 + i * 0.3) > 0;
        const cy = y0 + i * (ch + gap);
        x.save(); x.globalAlpha *= cl(k); x.translate(0, (1 - k) * -40 * U);
        rr(body.x, cy, body.w, ch, 18 * U); x.fillStyle = C.cream; x.fill(); x.strokeStyle = C.line; x.lineWidth = 2 * U; x.stroke();
        const r = ch * 0.17; x.beginPath(); x.arc(body.x + 26 * U + r, cy + ch / 2, r, 0, Math.PI * 2);
        x.fillStyle = done ? C.ink : C.paper; x.fill(); x.strokeStyle = done ? C.ink : C.sand; x.stroke();
        if (done) text('✓', body.x + 26 * U + r, cy + ch / 2 + 1 * U, r * 1.3, { weight: 800, color: C.cream, align: 'center' });
        const tx0 = body.x + 26 * U + r * 2 + 22 * U;
        text(tm, tx0, cy + ch * 0.32, ch * 0.2, { weight: 700, color: tm === 'General' ? C.muted : C.rust, fam: MONO });
        const ts = fit(tx, body.w - (tx0 - body.x) - 30 * U, ch * 0.3, 700);
        text(tx, tx0, cy + ch * 0.66, ts, { weight: 700, color: done ? C.muted : C.ink });
        if (done) { font(ts, 700); const lw = x.measureText(tx).width * eo(pr(t, 18.9 + i * 0.3, 19.2 + i * 0.3)); x.fillStyle = C.muted; x.fillRect(tx0, cy + ch * 0.66, lw, 3 * U); }
        x.restore();
      });
      // send button
      const by = y0 + 3 * (ch + gap) + 10 * U, bh = 76 * U, press = pr(t, 18.25, 18.35) * (1 - pr(t, 18.35, 18.55));
      const bk = eo(pr(t, 17.8, 18.1));
      x.save(); x.globalAlpha *= bk; const bs = 1 - press * 0.04; x.translate(body.x + body.w / 2, by + bh / 2); x.scale(bs, bs);
      rr(-body.w / 2, -bh / 2, body.w, bh, bh / 2); x.fillStyle = C.ink; x.fill();
      text('Send 3 notes to Claude', 0, 0, 30 * U, { weight: 800, color: C.cream, align: 'center' }); x.restore();
      if (t > 17.7 && t < 18.9) {
        const k = eio(pr(t, 17.7, 18.2));
        cursor(lerp(body.x + body.w * 0.95, body.x + body.w * 0.62, k), lerp(body.y + body.h * 0.98, by + bh * 0.55, k), press);
      }
      // toast
      const tk = back(pr(t, 19.8, 20.2)) * (1 - eio(pr(t, 20.4, 20.6)));
      if (tk > 0) {
        const label = '✓ Claude finished 3 notes'; font(30 * U, 800); const tw = x.measureText(label).width + 60 * U;
        const ty = by + bh + 50 * U;
        x.save(); x.translate(body.x + body.w / 2, ty); x.scale(tk, tk);
        rr(-tw / 2, -32 * U, tw, 64 * U, 32 * U); x.fillStyle = C.yellow; x.fill();
        text(label, 0, 0, 30 * U, { weight: 800, align: 'center' }); x.restore();
      }
    } else {
      // 05 export
      sunset(L.stage, t);
      const k = eio(pr(t, 20.6, 20.75));
      const pb = { x: body.x + body.w * 0.1, y: L.tl.y + L.tl.h * 0.35, w: body.w * 0.8, h: 18 * U };
      x.save(); x.globalAlpha *= k;
      rr(pb.x, pb.y, pb.w, pb.h, 9 * U); x.fillStyle = C.sand2; x.fill();
      rr(pb.x, pb.y, pb.w * eio(pr(t, 20.65, 20.95)), pb.h, 9 * U); x.fillStyle = C.ink; x.fill();
      text(t < 21 ? 'Rendering…' : 'sunset.mp4 · 1080×1920 · ready ✓', body.x + body.w / 2, pb.y + 60 * U, 28 * U, { weight: 700, align: 'center' });
      x.restore();
    }
    x.restore();
    x.restore(); // closes the save() opened by mockFrame
  }

  function sceneEnd(t) {
    const t0 = 21.6, k = back(pr(t, t0, t0 + 0.6));
    const s = (LAND ? 220 : 280) * U;
    const cy = LAND ? H * 0.36 : H * 0.36;
    x.save(); x.translate(W / 2, cy); x.scale(k, k); drawLogo(0, 0, s); x.restore();
    kinetic('Edit reels in your browser.', W / 2, cy + s * 0.5 + 110 * U, (LAND ? 104 : 92) * U, t0 + 0.4, t, { align: 'center', maxW: W * 0.86 });
    text('Auto-captions · Remove silences · Notes for Claude', W / 2, cy + s * 0.5 + 210 * U,
      fit('Auto-captions · Remove silences · Notes for Claude', W * 0.84, 38 * U, 600), { weight: 600, color: C.muted, align: 'center', alpha: eo(pr(t, t0 + 1.0, t0 + 1.4)) });
    const uk = back(pr(t, t0 + 1.4, t0 + 1.9));
    if (uk > 0) {
      const url = 'hizzypm.github.io/snapedit'; font(40 * U, 800); const uw = x.measureText(url).width + 70 * U;
      const uy = cy + s * 0.5 + 320 * U;
      x.save(); x.translate(W / 2, uy); x.scale(uk, uk); rr(-uw / 2, -42 * U, uw, 84 * U, 42 * U); x.fillStyle = C.ink; x.fill();
      text(url, 0, 0, 40 * U, { weight: 800, color: C.cream, align: 'center' }); x.restore();
      text('Free · Private · No sign-up', W / 2, uy + 90 * U, 32 * U, { weight: 600, color: C.muted, align: 'center', alpha: eo(pr(t, t0 + 1.9, t0 + 2.3)) });
    }
  }

  window.renderOut = function (t) {
    t = cl(t, 0, window.duration);
    x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.shadowColor = 'transparent';
    x.fillStyle = C.cream; x.fillRect(0, 0, W, H);
    // faint grain-free paper texture: two soft blobs
    const g = x.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, Math.max(W, H) * 0.7);
    g.addColorStop(0, 'rgba(255,253,248,.9)'); g.addColorStop(1, 'rgba(246,242,234,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);

    if (t < 3.3) sceneHook(t);
    if (t >= 3.2 && t < 5.8) sceneLogo(t);
    if (t >= 5.6 && t < 21.3) {
      sceneEditor(t);
      if (t < 9.4) headline('01', 'Drop in a video', 'Any phone clip. Nothing uploads.', 5.8, 9.4, t);
      else if (t < 13.2) headline('02', 'Auto-captions', 'Words light up as you speak.', 9.4, 13.2, t);
      else if (t < 16.6) headline('03', 'Remove silences', 'One click. Captions stay in sync.', 13.2, 16.6, t);
      else if (t < 20.6) headline('04', 'Notes for Claude', 'Pile up fixes. Claude ticks them off.', 16.6, 20.6, t);
      else headline('05', 'Export. Post.', 'MP4 for Reels, TikTok, Shorts.', 20.6, 21.6, t);
    }
    if (t >= 21.6) sceneEnd(t);
  };

  logo = new Image();
  logo.onload = () => { window.READY = true; window.renderOut(0); };
  logo.onerror = () => { logo = null; window.READY = true; window.renderOut(0); };
  logo.src = '../launch/logo.png';
})();
