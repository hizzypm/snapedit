/* SnapEdit — reel editor + code-film reviewer. No build step, no dependencies. */
(() => {
'use strict';

// ======================================================================
// Helpers
// ======================================================================
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); const r = s - m * 60; return `${m}:${r.toFixed(2).padStart(5, '0')}`; };
const slug = s => String(s).toLowerCase().trim().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const store = {
  get(k, d) { try { const v = localStorage.getItem('snapedit:' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('snapedit:' + k, JSON.stringify(v)); } catch {} }
};

function toast(msg, ms = 2400) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

function ask(title, value = '', okLabel = 'Save') {
  const d = $('#ask-dialog'), input = $('#ask-input');
  $('#ask-title').textContent = title; $('#ask-ok').textContent = okLabel; input.value = value;
  d.showModal(); setTimeout(() => { input.focus(); input.select(); }, 30);
  return new Promise(res => {
    const onKey = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); d.close('ok'); } };
    input.addEventListener('keydown', onKey);
    d.addEventListener('close', () => {
      input.removeEventListener('keydown', onKey);
      res(d.returnValue === 'ok' ? input.value.trim() : null);
    }, { once: true });
  });
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta);
    ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok;
  }
}

// ======================================================================
// Environment: local server (projects on disk + live sync) or static (any host)
// ======================================================================
let SERVER = false, FFMPEG = false;
const localMedia = new Map(); // 'local:xyz' -> blob: URL (static mode)
const CAN_MP4 = !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E, mp4a.40.2"');
const SITE_URL = 'hizzypm.github.io/snapedit';

// ======================================================================
// Theme
// ======================================================================
const root = document.documentElement;
root.dataset.theme = store.get('theme', 'light');
$('#theme-btn').onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  store.set('theme', root.dataset.theme);
};

// ======================================================================
// Project model
// ======================================================================
const ASPECTS = { '9:16': [1080, 1920], '4:5': [1080, 1350], '1:1': [1080, 1080], '16:9': [1920, 1080] };
const FONTS = {
  sans: 'Inter, "Helvetica Neue", Arial, system-ui, sans-serif',
  display: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Arial Black", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, Menlo, Consolas, monospace',
  rounded: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", system-ui, sans-serif'
};
const SWATCHES = ['#ffffff', '#0a0a0a', '#f6f2ea', '#ffd60a', '#ff453a', '#30d158', '#0a84ff', '#bf5af2'];

const TEXT_DEFAULTS = {
  text: 'Text', start: 0, end: 3, x: 0.5, y: 0.5, size: 72, font: 'sans', weight: 800, color: '#ffffff',
  align: 'center', bg: 'none', bgColor: '#0a0a0a', stroke: 0, strokeColor: '#000000', shadow: false,
  caps: false, anim: 'pop', hlColor: '#ffd60a'
};
const PRESETS = {
  caption: { text: 'Your caption here', size: 64, weight: 800, stroke: 6, y: 0.72, anim: 'pop' },
  title: { text: 'Big title', size: 128, weight: 900, caps: true, shadow: true, y: 0.3, anim: 'slide' },
  box: { text: 'Boxed text', size: 60, weight: 700, color: '#0a0a0a', bg: 'box', bgColor: '#f6f2ea', y: 0.5, anim: 'fade' },
  hook: { text: 'Wait for it…', size: 96, weight: 900, font: 'display', caps: true, color: '#ffd60a', stroke: 8, y: 0.2, anim: 'words' }
};

function sortNotes(list) { return list.sort((a, b) => (a.time == null ? -1 : a.time) - (b.time == null ? -1 : b.time)); }
function newProject(name) {
  return { version: 1, name, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#0a0a0a',
    clips: [], texts: [], music: null, notes: [] };
}

function normalize(p, name) {
  p = p && typeof p === 'object' ? p : {};
  const out = Object.assign(newProject(name || p.name || 'untitled'), p);
  if (!ASPECTS[out.aspect]) out.aspect = '9:16';
  [out.width, out.height] = ASPECTS[out.aspect];
  out.fps = [24, 25, 30, 60].includes(+out.fps) ? +out.fps : 30;
  out.clips = (Array.isArray(out.clips) ? out.clips : []).map(c => ({
    id: c.id || uid(), kind: c.kind === 'image' ? 'image' : 'video', src: c.src || '', name: c.name || 'clip',
    in: +c.in || 0, out: +c.out > (+c.in || 0) ? +c.out : (+c.in || 0) + 3, duration: +c.duration || null,
    volume: c.volume == null ? 1 : clamp(+c.volume, 0, 1), fit: c.fit === 'contain' ? 'contain' : 'cover'
  }));
  out.texts = (Array.isArray(out.texts) ? out.texts : []).map(t => {
    const x = Object.assign({}, TEXT_DEFAULTS, t, { id: t.id || uid() });
    x.start = Math.max(0, +x.start || 0); x.end = Math.max(x.start + 0.1, +x.end || x.start + 3);
    if (Array.isArray(x.words)) x.words = x.words.filter(w => w && w.w).map(w => ({ w: String(w.w), s: +w.s || 0, e: +w.e || 0 }));
    else delete x.words;
    return x;
  });
  const optNum = v => (v == null || v === '' || isNaN(+v) ? null : +v);
  out.notes = (Array.isArray(out.notes) ? out.notes : []).map(n => ({ id: n.id || uid(), time: optNum(n.time), end: optNum(n.end),
    x: optNum(n.x), y: optNum(n.y), text: String(n.text || ''), status: n.status === 'done' ? 'done' : 'open' }));
  sortNotes(out.notes);
  if (out.music && out.music.src) {
    out.music = Object.assign({ name: 'music', start: 0, in: 0, volume: 0.8, duration: null }, out.music);
  } else out.music = null;
  return out;
}

let P = normalize(null, 'my-first-reel');
let projectName = P.name;
let sel = null; // { kind: 'clip'|'text'|'music'|'note', id }

const cdur = c => Math.max(0.05, c.out - c.in);
function layout() { let s = 0; return P.clips.map(c => { const r = { c, start: s, end: s + cdur(c) }; s = r.end; return r; }); }
function videoLength() { return P.clips.reduce((s, c) => s + cdur(c), 0); }
function duration() {
  const v = videoLength();
  const tx = P.texts.reduce((m, t) => Math.max(m, t.end), 0);
  return Math.max(v, tx) || 5;
}
function activeAt(t) {
  const L = layout();
  for (const r of L) if (t >= r.start && t < r.end) return r;
  const last = L[L.length - 1];
  return last && t >= last.end - 1e-6 && t <= last.end + 0.05 ? last : null;
}
function mediaUrl(src) {
  if (!src) return '';
  if (src.startsWith('local:')) return localMedia.get(src) || '';
  if (/^(https?:|blob:|data:)/.test(src)) return src;
  if (src.startsWith('samples/')) return /\.\w+$/.test(src) ? src : src + (CAN_MP4 ? '.mp4' : '.webm');
  return `projects/${encodeURIComponent(projectName)}/${src.split('/').map(encodeURIComponent).join('/')}`;
}
const findText = id => P.texts.find(t => t.id === id);
const findClip = id => P.clips.find(c => c.id === id);
const selected = () => !sel ? null : sel.kind === 'text' ? findText(sel.id) : sel.kind === 'clip' ? findClip(sel.id)
  : sel.kind === 'music' ? P.music : null;

// ======================================================================
// History (undo / redo)
// ======================================================================
const undoStack = [], redoStack = [];
let lastKey = null, lastKeyTime = 0;
const serialize = () => JSON.stringify(P, (k, v) => (k.startsWith('_') ? undefined : v), 2);
function checkpoint(key) {
  const now = Date.now();
  if (key && key === lastKey && now - lastKeyTime < 900) { lastKeyTime = now; return; }
  lastKey = key; lastKeyTime = now;
  undoStack.push(serialize()); if (undoStack.length > 150) undoStack.shift();
  redoStack.length = 0;
}
function restore(json) { P = normalize(JSON.parse(json), projectName); if (sel && !selected()) sel = null; changed(true); }
function undo() { if (!undoStack.length) return toast('Nothing to undo'); redoStack.push(serialize()); restore(undoStack.pop()); lastKey = null; }
function redo() { if (!redoStack.length) return toast('Nothing to redo'); undoStack.push(serialize()); restore(redoStack.pop()); lastKey = null; }

// ======================================================================
// Persistence + live sync with Claude Code
// ======================================================================
let saveTimer = null, saving = false, lastMtime = 0;
function save() { clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 350); }
async function saveNow() {
  clearTimeout(saveTimer); saveTimer = null;
  const json = serialize();
  if (SERVER) {
    saving = true;
    try {
      const r = await fetch(`api/projects/${encodeURIComponent(projectName)}`, { method: 'PUT', body: json });
      const j = await r.json(); if (j.mtime) lastMtime = j.mtime;
    } catch { setStatus('Save failed', false); }
    saving = false;
  } else {
    const all = store.get('projects', {}); all[projectName] = json; store.set('projects', all);
  }
}

async function pollDisk() {
  if (!SERVER || saving || saveTimer || exporting) return;
  try {
    const r = await fetch(`api/projects/${encodeURIComponent(projectName)}/version`);
    const { mtime } = await r.json();
    if (mtime && lastMtime && mtime > lastMtime + 1) {
      const pr = await fetch(`api/projects/${encodeURIComponent(projectName)}`);
      const text = await pr.text();
      lastMtime = mtime;
      try {
        const next = normalize(JSON.parse(text), projectName);
        checkpoint();
        const before = openNotes().length;
        P = next; if (sel && !selected()) sel = null;
        changed(true, false);
        const fixed = before - openNotes().length;
        toast(fixed > 0 ? `✓ Claude finished ${fixed} note${fixed > 1 ? 's' : ''} — preview updated` : 'Updated from project.json — preview refreshed');
      } catch { toast('project.json changed but is not valid JSON yet'); }
    }
  } catch {}
}

async function listProjects() {
  if (SERVER) { try { return await (await fetch('api/projects')).json(); } catch { return []; } }
  return Object.keys(store.get('projects', {})).sort();
}

async function openProject(name) {
  pause();
  let data = null;
  if (SERVER) {
    const r = await fetch(`api/projects/${encodeURIComponent(name)}`);
    if (r.ok) { data = await r.json(); const v = await (await fetch(`api/projects/${encodeURIComponent(name)}/version`)).json(); lastMtime = v.mtime; }
  } else {
    const all = store.get('projects', {}); if (all[name]) data = JSON.parse(all[name]);
  }
  projectName = name;
  P = normalize(data, name); P.name = name;
  undoStack.length = redoStack.length = 0; sel = null; T = 0;
  store.set('last', name);
  if (!data) await saveNow();
  await refreshProjectSelect();
  changed(true, false);
  const missing = P.clips.filter(c => c.src.startsWith('local:') && !localMedia.has(c.src)).length;
  if (missing) toast(`${missing} clip(s) need their media re-added (browser-only mode keeps media in memory)`, 4200);
}

async function refreshProjectSelect() {
  const names = await listProjects();
  if (!names.includes(projectName)) names.push(projectName);
  $('#project-select').innerHTML = names.sort().map(n => `<option ${n === projectName ? 'selected' : ''}>${esc(n)}</option>`).join('');
}

function setStatus(text, live) { const s = $('#sync-status'); s.textContent = text; s.classList.toggle('live', !!live); }

// ======================================================================
// Media elements + audio graph
// ======================================================================
const els = new Map();
let musicEl = null;
let actx = null, audioDest = null;

function prepVideo(url) {
  const v = document.createElement('video');
  v.playsInline = true; v.preload = 'auto'; v.src = url;
  v.addEventListener('seeked', requestDraw); v.addEventListener('loadeddata', requestDraw);
  return v;
}
function getEl(c) {
  const url = mediaUrl(c.src);
  let e = els.get(c.id);
  if (e && e._url === url) return e;
  if (e && e.pause) e.pause();
  if (c.kind === 'image') { e = new Image(); e.onload = requestDraw; e.src = url; }
  else e = prepVideo(url);
  e._url = url; els.set(c.id, e); routeAudio(e);
  return e;
}
function getMusic() {
  if (!P.music) return null;
  const url = mediaUrl(P.music.src);
  if (musicEl && musicEl._url === url) return musicEl;
  if (musicEl) musicEl.pause();
  musicEl = new Audio(); musicEl.preload = 'auto'; musicEl.src = url; musicEl._url = url; routeAudio(musicEl);
  return musicEl;
}
function gcEls() {
  const ids = new Set(P.clips.map(c => c.id));
  for (const [id, e] of els) if (!ids.has(id)) { if (e.pause) e.pause(); els.delete(id); }
  if (!P.music && musicEl) { musicEl.pause(); musicEl = null; }
}
function ensureAudio() {
  if (!actx) {
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); audioDest = actx.createMediaStreamDestination(); }
    catch { return; }
  }
  if (actx.state === 'suspended') actx.resume();
  for (const e of els.values()) routeAudio(e);
  if (musicEl) routeAudio(musicEl);
}
function routeAudio(e) {
  if (!actx || e._routed || !(e instanceof HTMLMediaElement)) return;
  try { const s = actx.createMediaElementSource(e); s.connect(actx.destination); s.connect(audioDest); e._routed = true; } catch {}
}
function seekEl(e, t) {
  if (e.readyState >= 1) { if (Math.abs(e.currentTime - t) > 0.001) e.currentTime = t; }
  else e.addEventListener('loadedmetadata', () => { e.currentTime = t; }, { once: true });
}
function probe(url, kind) {
  return new Promise(res => {
    if (kind === 'image') { const i = new Image(); i.onload = () => res({ duration: null, w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => res({}); i.src = url; return; }
    const m = document.createElement(kind === 'audio' ? 'audio' : 'video');
    m.preload = 'metadata'; m.muted = true;
    m.onloadedmetadata = () => {
      if (isFinite(m.duration)) return res({ duration: m.duration, w: m.videoWidth, h: m.videoHeight });
      m.currentTime = 1e7; m.ontimeupdate = () => { m.ontimeupdate = null; res({ duration: isFinite(m.duration) ? m.duration : 10, w: m.videoWidth, h: m.videoHeight }); };
    };
    m.onerror = () => res({});
    m.src = url;
  });
}

function syncMedia() {
  const L = layout(), a = activeAt(T);
  for (const r of L) {
    if (r.c.kind !== 'video') continue;
    const e = getEl(r.c);
    if (a && r === a) {
      const local = clamp(r.c.in + (T - r.start), r.c.in, r.c.out - 0.001);
      e.volume = clamp(r.c.volume, 0, 1);
      if (playing) {
        if (e.paused) { seekEl(e, local); e.play().catch(() => {}); }
        else if (Math.abs(e.currentTime - local) > 0.3) e.currentTime = local;
      } else {
        if (!e.paused) e.pause();
        if (Math.abs(e.currentTime - local) > 0.02) seekEl(e, local);
      }
    } else {
      if (!e.paused) e.pause();
      // Pre-seek the next clip so cuts are seamless.
      if (a && r.start >= a.end - 1e-6 && r.start - T < 1.2 && !e.seeking && Math.abs(e.currentTime - r.c.in) > 0.05) seekEl(e, r.c.in);
    }
  }
  const m = getMusic();
  if (m) {
    const local = P.music.in + (T - P.music.start);
    const len = m.duration || P.music.duration || Infinity;
    m.volume = clamp(P.music.volume, 0, 1);
    const inRange = local >= 0 && local < len && T < duration();
    if (playing && inRange) {
      if (m.paused) { seekEl(m, local); m.play().catch(() => {}); }
      else if (Math.abs(m.currentTime - local) > 0.3) m.currentTime = local;
    } else { if (!m.paused) m.pause(); if (inRange) seekEl(m, local); }
  }
}

// ======================================================================
// Rendering
// ======================================================================
const canvas = $('#canvas'), ctx = canvas.getContext('2d');
const overlay = $('#overlay'), octx = overlay.getContext('2d');
let T = 0, playing = false, lastNow = 0, drawQueued = false;

function requestDraw() {
  if (playing || drawQueued) return;
  drawQueued = true;
  requestAnimationFrame(() => { drawQueued = false; draw(); });
}

function sizeCanvas() {
  if (canvas.width !== P.width || canvas.height !== P.height) {
    canvas.width = overlay.width = P.width; canvas.height = overlay.height = P.height;
  }
  fitBox($('#stage'), $('#canvas-box'), P.width, P.height);
}
function fitBox(stage, box, w, h) {
  const cs = getComputedStyle(stage);
  const aw = stage.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ah = stage.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  const s = Math.max(0.05, Math.min(aw / w, ah / h));
  box.style.width = Math.floor(w * s) + 'px'; box.style.height = Math.floor(h * s) + 'px';
}

function draw() {
  const W = P.width, H = P.height;
  if (exporting && T > duration()) { drawEndCard(T - duration()); return; }
  ctx.globalAlpha = 1; ctx.fillStyle = P.background; ctx.fillRect(0, 0, W, H);
  const a = activeAt(T);
  if (a) drawMedia(getEl(a.c), a.c, W, H);
  for (const t of P.texts) { t._box = null; if (T >= t.start && T < t.end) drawText(t, W, H); }
  drawOverlay();
  $('#empty-hint').hidden = P.clips.length > 0 || P.texts.length > 0;
}

function drawMedia(e, c, W, H) {
  const iw = e.videoWidth || e.naturalWidth, ih = e.videoHeight || e.naturalHeight;
  if (!iw || !ih) return;
  const s = c.fit === 'contain' ? Math.min(W / iw, H / ih) : Math.max(W / iw, H / ih);
  const dw = iw * s, dh = ih * s;
  try { ctx.drawImage(e, (W - dw) / 2, (H - dh) / 2, dw, dh); } catch {}
}

const easeOutCubic = k => 1 - (1 - k) ** 3;
const easeOutBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2; };

function wrapLines(c, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    const words = para.split(/\s+/).filter(Boolean); let line = '';
    if (!words.length) { out.push(''); continue; }
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (line && c.measureText(test).width > maxW) { out.push(line); line = w; } else line = test;
    }
    out.push(line);
  }
  return out;
}

function drawText(L, W, H) {
  const age = T - L.start, rem = L.end - T, inD = 0.35, outD = 0.25;
  let alpha = 1, scale = 1, dy = 0, reveal = Infinity, revealWords = Infinity;
  const fadeOut = clamp(rem / outD, 0, 1);
  switch (L.anim) {
    case 'fade': alpha = Math.min(clamp(age / inD, 0, 1), fadeOut); break;
    case 'pop': scale = age < inD ? Math.max(0.01, easeOutBack(clamp(age / inD, 0, 1))) : 1; alpha = Math.min(clamp(age / 0.12, 0, 1), fadeOut); break;
    case 'slide': { const k = easeOutCubic(clamp(age / 0.45, 0, 1)); dy = (1 - k) * H * 0.04; alpha = Math.min(k, fadeOut); break; }
    case 'type': reveal = Math.floor(age * 28); break;
    case 'words': revealWords = Math.floor(age * 3.2) + 1; break;
  }
  const text = L.caps ? String(L.text).toUpperCase() : String(L.text);
  ctx.save();
  ctx.font = `${L.weight} ${L.size}px ${FONTS[L.font] || FONTS.sans}`;
  ctx.textBaseline = 'middle';
  // Karaoke: word-level timings highlight the word being spoken (only while the text still matches the words).
  const kara = L.anim === 'karaoke' && Array.isArray(L.words) && L.words.length &&
    L.words.map(w => w.w).join(' ') === String(L.text).trim();
  if (L.anim === 'karaoke') alpha = Math.min(clamp(age / 0.1, 0, 1), 1);
  let lines, lineIdx = null;
  if (kara) {
    const ws = L.words.map(w => (L.caps ? w.w.toUpperCase() : w.w));
    lineIdx = []; let cur = [];
    ws.forEach((w, i) => {
      const test = [...cur.map(j => ws[j]), w].join(' ');
      if (cur.length && ctx.measureText(test).width > W * 0.86) { lineIdx.push(cur); cur = []; }
      cur.push(i);
    });
    if (cur.length) lineIdx.push(cur);
    lines = lineIdx.map(ix => ix.map(i => ws[i]).join(' '));
  } else lines = wrapLines(ctx, text, W * 0.86);
  const lh = L.size * 1.18, pad = L.size * 0.32;
  const widths = lines.map(l => ctx.measureText(l).width);
  const bw = Math.max(...widths, 1) + pad * 2, bh = lines.length * lh + pad * 1.2;
  const cx = L.x * W, cy = L.y * H + dy;
  const left = L.align === 'left' ? cx - pad : L.align === 'right' ? cx - bw + pad : cx - bw / 2;
  L._box = { x0: left, y0: cy - bh / 2, x1: left + bw, y1: cy + bh / 2 };

  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy); ctx.scale(scale, scale); ctx.translate(-cx, -cy);

  if (L.bg !== 'none') {
    ctx.fillStyle = L.bgColor;
    const r = L.bg === 'pill' ? bh / 2 : L.size * 0.18;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(left, cy - bh / 2, bw, bh, Math.min(r, bh / 2)); else ctx.rect(left, cy - bh / 2, bw, bh);
    ctx.fill();
  }
  ctx.textAlign = L.align;
  if (L.shadow) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = L.size * 0.3; ctx.shadowOffsetY = L.size * 0.06; }

  if (kara) {
    let active = -1;
    L.words.forEach((w, i) => { if (T >= w.s - 0.02) active = i; });
    lineIdx.forEach((ix, li) => {
      const y = cy - ((lines.length - 1) * lh) / 2 + li * lh;
      const lw = ctx.measureText(lines[li]).width, space = ctx.measureText(' ').width;
      let x = L.align === 'left' ? cx : L.align === 'right' ? cx - lw : cx - lw / 2;
      ctx.textAlign = 'left';
      for (const i of ix) {
        const word = L.caps ? L.words[i].w.toUpperCase() : L.words[i].w;
        const ww = ctx.measureText(word).width, on = i === active;
        ctx.save();
        if (on) { const k = 1 + 0.08 * clamp(1 - (T - L.words[i].s) / 0.15, 0, 1); ctx.translate(x + ww / 2, y); ctx.scale(k, k); ctx.translate(-(x + ww / 2), -y); }
        if (L.stroke > 0) {
          ctx.save(); ctx.shadowColor = 'transparent'; ctx.lineJoin = 'round';
          ctx.lineWidth = L.stroke * 2; ctx.strokeStyle = L.strokeColor; ctx.strokeText(word, x, y); ctx.restore();
        }
        ctx.fillStyle = on ? L.hlColor : L.color; ctx.fillText(word, x, y);
        ctx.restore();
        x += ww + space;
      }
    });
    ctx.restore();
    return;
  }

  let charsLeft = reveal, wordsLeft = revealWords;
  lines.forEach((line, i) => {
    let shown = line;
    if (reveal !== Infinity) { shown = line.slice(0, Math.max(0, charsLeft)); charsLeft -= line.length + 1; }
    if (revealWords !== Infinity) { const w = line.split(' '); shown = w.slice(0, Math.max(0, wordsLeft)).join(' '); wordsLeft -= w.length; }
    if (!shown) return;
    const y = cy - ((lines.length - 1) * lh) / 2 + i * lh;
    if (L.stroke > 0) {
      ctx.save(); ctx.shadowColor = 'transparent';
      ctx.lineJoin = 'round'; ctx.lineWidth = L.stroke * 2; ctx.strokeStyle = L.strokeColor; ctx.strokeText(shown, cx, y);
      ctx.restore();
    }
    ctx.fillStyle = L.color; ctx.fillText(shown, cx, y);
  });
  ctx.restore();
}

let dragging = null; // canvas drag state
function drawOverlay() {
  const W = overlay.width, H = overlay.height, u = W / 400;
  octx.clearRect(0, 0, W, H);
  if (exporting) return;
  if (dragging && P.aspect === '9:16') {
    // Reels/TikTok UI covers the bottom ~20% and right edge: show the safe zone while dragging.
    octx.fillStyle = 'rgba(246,242,234,.10)';
    octx.fillRect(0, H * 0.8, W, H * 0.2); octx.fillRect(W * 0.86, H * 0.45, W * 0.14, H * 0.35);
    octx.strokeStyle = 'rgba(246,242,234,.5)'; octx.setLineDash([6 * u, 6 * u]); octx.lineWidth = u;
    octx.beginPath(); octx.moveTo(W / 2, 0); octx.lineTo(W / 2, H); octx.moveTo(0, H / 2); octx.lineTo(W, H / 2); octx.stroke();
    octx.setLineDash([]);
  }
  if (sel && sel.kind === 'text') {
    const t = findText(sel.id);
    if (t && t._box) {
      const b = t._box;
      octx.strokeStyle = '#f6f2ea'; octx.lineWidth = 1.5 * u; octx.setLineDash([5 * u, 4 * u]);
      octx.strokeRect(b.x0, b.y0, b.x1 - b.x0, b.y1 - b.y0); octx.setLineDash([]);
    }
  }
  for (const n of P.notes) {
    if (n.x == null || n.time == null || n.status === 'done' || T < n.time - 0.35 || T > (n.end ?? n.time) + 0.35) continue;
    const x = n.x * W, y = n.y * H, r = 22 * u / 2;
    octx.lineWidth = 2.5 * u; octx.strokeStyle = '#b4532a'; octx.fillStyle = 'rgba(180,83,42,.18)';
    octx.beginPath(); octx.arc(x, y, r * 2.4, 0, Math.PI * 2); octx.fill(); octx.stroke();
  }
}

// ======================================================================
// Playback
// ======================================================================
function setTime(t) {
  T = clamp(t, 0, duration());
  syncMedia(); draw(); updateClock();
}
function play() {
  if (playing) return;
  if (T >= duration() - 0.01) T = 0;
  ensureAudio();
  playing = true; lastNow = performance.now();
  $('#play-btn').textContent = '❚❚';
  syncMedia();
  requestAnimationFrame(tick);
}
function pause() {
  if (!playing) return;
  playing = false; $('#play-btn').textContent = '▶';
  syncMedia(); draw(); updateClock();
}
function tick(now) {
  if (!playing) return;
  T += Math.min(0.1, (now - lastNow) / 1000); lastNow = now;
  const D = exporting ? exportDur : duration();
  if (T >= D) { T = D; draw(); updateClock(); pause(); if (exporting) finishExport(); return; }
  syncMedia(); draw(); updateClock();
  if (exporting) setExportProgress(T / D);
  requestAnimationFrame(tick);
}
function updateClock() {
  $('#time-display').textContent = `${fmt(T)} / ${fmt(duration())}`;
  if (attachTime) { const c = $('#note-time'), v = '@ ' + fmtNote(T); if (c.textContent !== v) c.textContent = v; }
  $('#tl-playhead').style.left = T * pps + 'px';
  if (playing) {
    const sc = $('#tl-scroll'), x = T * pps;
    if (x > sc.scrollLeft + sc.clientWidth - 40) sc.scrollLeft = x - 60;
  }
}

// ======================================================================
// Timeline
// ======================================================================
let pps = 60, silencePreview = [];
function renderTimeline() {
  const D = duration(), sc = $('#tl-scroll');
  pps = Math.max(30, (sc.clientWidth - 24) / Math.max(D, 1));
  $('#tl-content').style.width = Math.max(sc.clientWidth, D * pps + 24) + 'px';

  const steps = [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60];
  const step = steps.find(s => s * pps >= 56) || 60;
  let ticks = '';
  for (let s = 0; s <= D + 1e-6; s += step) ticks += `<div class="tl-tick" style="left:${s * pps}px">${s >= 60 ? fmt(s).replace(/\.\d+$/, '') : round(s, 2) + 's'}</div>`;
  for (const n of P.notes) if (n.time != null) ticks += `<div class="tl-note ${n.status === 'done' ? 'done' : ''}" style="left:${n.time * pps}px" title="${esc(n.text)}"></div>`;
  $('#tl-ruler').innerHTML = ticks;

  $('#track-video').innerHTML = layout().map(r => item('clip', r.c.id, r.start, r.end, (r.c.kind === 'image' ? '▣ ' : '▶ ') + r.c.name)).join('') +
    silencePreview.map(([a, b]) => `<div class="tl-cut" style="left:${a * pps}px;width:${Math.max(2, (b - a) * pps)}px"></div>`).join('');

  // Text lanes so overlapping captions stay visible.
  const lanes = [];
  const sorted = [...P.texts].sort((a, b) => a.start - b.start);
  const laneOf = {};
  for (const t of sorted) {
    let i = lanes.findIndex(end => end <= t.start + 1e-6);
    if (i < 0) { i = lanes.length; lanes.push(0); }
    lanes[i] = t.end; laneOf[t.id] = i;
  }
  const laneH = 34, n = Math.max(1, lanes.length), trackH = Math.max(40, n * laneH + 6);
  const tt = $('#track-text'); tt.style.height = trackH + 'px'; $('#text-label').style.height = trackH + 'px';
  tt.innerHTML = P.texts.map(t => item('text', t.id, t.start, t.end, 'T  ' + t.text.replace(/\n/g, ' '), 3 + laneOf[t.id] * laneH)).join('');
  $('.timeline').style.height = 24 + 40 + trackH + 40 + 2 + 'px';

  $('#track-music').innerHTML = P.music
    ? item('music', 'music', P.music.start, P.music.start + Math.max(0.1, Math.min((P.music.duration || D) - P.music.in, D - P.music.start)), '♪ ' + P.music.name)
    : '';
  updateClock();
}
function item(kind, id, start, end, label, top) {
  const on = sel && sel.kind === kind && sel.id === id ? ' selected' : '';
  const handles = kind === 'music' ? '' : '<span class="handle l" data-edge="l"></span><span class="handle r" data-edge="r"></span>';
  return `<div class="tl-item ${kind}${on}" data-kind="${kind}" data-id="${id}" style="left:${start * pps}px;width:${Math.max(6, (end - start) * pps)}px;${top != null ? `top:${top}px;height:28px` : ''}">${handles}<span class="label">${esc(label)}</span></div>`;
}

$('#tl-content').addEventListener('pointerdown', e => {
  const content = $('#tl-content');
  const x0 = e.clientX, rect = content.getBoundingClientRect();
  const timeAt = cx => clamp((cx - rect.left) / pps, 0, duration());
  const it = e.target.closest('.tl-item');
  content.setPointerCapture(e.pointerId);

  if (!it) {
    pause(); select(null); setTime(timeAt(e.clientX));
    const mv = ev => setTime(timeAt(ev.clientX));
    const up = () => { content.removeEventListener('pointermove', mv); content.removeEventListener('pointerup', up); };
    content.addEventListener('pointermove', mv); content.addEventListener('pointerup', up);
    return;
  }

  const kind = it.dataset.kind, id = it.dataset.id, edge = e.target.dataset.edge;
  select({ kind, id });
  const obj = kind === 'music' ? P.music : kind === 'text' ? findText(id) : findClip(id);
  if (!obj) return;
  const orig = { ...obj };
  let moved = false;
  checkpoint();
  const mv = ev => {
    const dx = (ev.clientX - x0) / pps;
    if (Math.abs(ev.clientX - x0) > 3) moved = true;
    if (!moved) return;
    if (kind === 'text') {
      const len = orig.end - orig.start;
      if (edge === 'l') obj.start = clamp(round(orig.start + dx, 2), 0, orig.end - 0.1);
      else if (edge === 'r') obj.end = Math.max(orig.start + 0.1, round(orig.end + dx, 2));
      else { obj.start = Math.max(0, round(orig.start + dx, 2)); obj.end = round(obj.start + len, 2); }
    } else if (kind === 'clip') {
      const maxOut = obj.kind === 'image' ? 600 : (obj.duration || Infinity);
      if (edge === 'l') obj.in = clamp(round(orig.in + dx, 2), 0, orig.out - 0.1);
      else if (edge === 'r') obj.out = clamp(round(orig.out + dx, 2), orig.in + 0.1, maxOut);
      else it.style.transform = `translateX(${ev.clientX - x0}px)`;
    } else if (kind === 'music') {
      obj.start = Math.max(0, round(orig.start + dx, 2));
    }
    if (!(kind === 'clip' && !edge)) { renderTimeline(); setTime(T); renderInspector(); }
  };
  const up = ev => {
    content.removeEventListener('pointermove', mv); content.removeEventListener('pointerup', up);
    if (kind === 'clip' && !edge && moved) {
      // Reorder clip by drop position.
      const t = timeAt(ev.clientX), from = P.clips.indexOf(obj);
      P.clips.splice(from, 1);
      let to = 0; for (const r of layout()) if (t > (r.start + r.end) / 2) to++;
      P.clips.splice(to, 0, obj);
    }
    if (moved) changed(true); else { undoStack.pop(); if (kind === 'text' || kind === 'clip') { const r = kind === 'clip' ? layout().find(r => r.c === obj) : obj; if (r && (T < r.start || T >= r.end)) setTime(r.start); } }
  };
  content.addEventListener('pointermove', mv); content.addEventListener('pointerup', up);
});

// ======================================================================
// Canvas interactions: drag text, pin notes
// ======================================================================
let noteMode = false;
function setNoteMode(on) {
  noteMode = on; $('#note-mode').classList.toggle('on', on);
  $('#note-mode').textContent = on ? 'Click the video…' : '⌖ Point';
  $('#canvas-box').classList.toggle('note-mode', on);
}
$('#note-mode').onclick = () => { pause(); setNoteMode(!noteMode); };

function canvasPoint(e) {
  const r = overlay.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * P.width, y: (e.clientY - r.top) / r.height * P.height, nx: (e.clientX - r.left) / r.width, ny: (e.clientY - r.top) / r.height };
}
overlay.addEventListener('pointerdown', async e => {
  const p = canvasPoint(e);
  if (noteMode) {
    pause(); setNoteMode(false);
    const typed = $('#note-input').value.trim();
    const text = typed || await ask(`What should Claude change here? (${fmtNote(T)})`, '', 'Add note');
    if (text) { addNote(text, { x: round(p.nx, 3), y: round(p.ny, 3), forceTime: true }); $('#note-input').value = ''; }
    return;
  }
  const hit = [...P.texts].reverse().find(t => t._box && p.x >= t._box.x0 && p.x <= t._box.x1 && p.y >= t._box.y0 && p.y <= t._box.y1);
  if (!hit) { select(null); return; }
  pause(); select({ kind: 'text', id: hit.id });
  const ox = hit.x, oy = hit.y; let moved = false;
  overlay.setPointerCapture(e.pointerId);
  const mv = ev => {
    const q = canvasPoint(ev);
    if (!moved) { checkpoint(); moved = true; dragging = true; }
    let nx = ox + (q.x - p.x) / P.width, ny = oy + (q.y - p.y) / P.height;
    if (Math.abs(nx - 0.5) < 0.012) nx = 0.5; if (Math.abs(ny - 0.5) < 0.008) ny = 0.5; // snap to center
    hit.x = round(clamp(nx, 0, 1), 3); hit.y = round(clamp(ny, 0, 1), 3); draw();
  };
  const up = () => {
    overlay.removeEventListener('pointermove', mv); overlay.removeEventListener('pointerup', up);
    dragging = false; if (moved) changed(false); else draw();
  };
  overlay.addEventListener('pointermove', mv); overlay.addEventListener('pointerup', up);
});
overlay.addEventListener('dblclick', () => { const ta = $('#inspector textarea'); if (ta) { ta.focus(); ta.select(); } });

// ======================================================================
// Selection + inspector
// ======================================================================
function select(s) {
  sel = s;
  $$('.tl-item').forEach(el => el.classList.toggle('selected', !!s && el.dataset.kind === s.kind && el.dataset.id === s.id));
  renderInspector(); requestDraw();
}

const field = (label, html) => `<label class="field"><span>${label}</span>${html}</label>`;
const num = (k, p, v, step = 0.1, min = '', max = '') => `<input type="number" data-k="${k}" data-p="${p}" value="${v}" step="${step}" min="${min}" max="${max}">`;
const seg = (k, p, cur, opts) => `<div class="seg">${opts.map(([v, l]) => `<button type="button" data-k="${k}" data-p="${p}" data-v="${v}" class="${String(cur) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
const swatches = (k, p, cur) => `<div class="swatches">${SWATCHES.map(c => `<button type="button" class="swatch ${cur.toLowerCase() === c ? 'on' : ''}" style="background:${c}" data-k="${k}" data-p="${p}" data-v="${c}" title="${c}"></button>`).join('')}<input type="color" data-k="${k}" data-p="${p}" value="${cur}"></div>`;
const select_ = (k, p, cur, opts) => `<select data-k="${k}" data-p="${p}">${opts.map(([v, l]) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;

function renderInspector() {
  const box = $('#inspector'), o = selected();
  let h = '';
  if (sel && sel.kind === 'text' && o) {
    h = `<h4>Text</h4>
      ${field('Content', `<textarea data-k="text" data-p="text" rows="3">${esc(o.text)}</textarea>`)}
      <div class="field-row">
        ${field('Font', select_('text', 'font', o.font, [['sans', 'Sans'], ['display', 'Display'], ['serif', 'Serif'], ['rounded', 'Rounded'], ['mono', 'Mono']]))}
        ${field('Size', num('text', 'size', o.size, 2, 12, 400))}
      </div>
      ${field('Weight', seg('text', 'weight', o.weight, [[400, 'Regular'], [700, 'Bold'], [900, 'Black']]))}
      ${field('Color', swatches('text', 'color', o.color))}
      ${field('Background', seg('text', 'bg', o.bg, [['none', 'None'], ['box', 'Box'], ['pill', 'Pill']]))}
      ${o.bg !== 'none' ? field('Background color', swatches('text', 'bgColor', o.bgColor)) : ''}
      <div class="field-row">
        ${field('Outline', num('text', 'stroke', o.stroke, 1, 0, 30))}
        ${field('Align', seg('text', 'align', o.align, [['left', 'L'], ['center', 'C'], ['right', 'R']]))}
      </div>
      <div class="field-row">
        <label class="row small"><input type="checkbox" data-k="text" data-p="caps" ${o.caps ? 'checked' : ''}> ALL CAPS</label>
        <label class="row small"><input type="checkbox" data-k="text" data-p="shadow" ${o.shadow ? 'checked' : ''}> Shadow</label>
      </div>
      ${field('Animation', select_('text', 'anim', o.anim, [['none', 'None'], ['fade', 'Fade'], ['pop', 'Pop'], ['slide', 'Slide up'], ['type', 'Typewriter'], ['words', 'Word by word'], ...(o.words ? [['karaoke', 'Highlight spoken word']] : [])]))}
      ${o.anim === 'karaoke' ? field('Highlight color', swatches('text', 'hlColor', o.hlColor || '#ffd60a')) : ''}
      ${o.anim === 'karaoke' && o.words && o.words.map(w => w.w).join(' ') !== o.text.trim() ? '<p class="muted small">Text was edited, so word highlighting is off for this caption.</p>' : ''}
      <div class="field-row">
        ${field('Start (s)', num('text', 'start', o.start, 0.05, 0))}
        ${field('End (s)', num('text', 'end', o.end, 0.05, 0))}
      </div>
      <div class="btn-row">
        <button type="button" class="btn" data-act="text-in">Start here</button>
        <button type="button" class="btn" data-act="text-out">End here</button>
      </div>
      <div class="field-row">
        ${field('X %', num('text', 'xp', round(o.x * 100, 1), 0.5, 0, 100))}
        ${field('Y %', num('text', 'yp', round(o.y * 100, 1), 0.5, 0, 100))}
      </div>
      <div class="btn-row">
        <button type="button" class="btn" data-act="dup">Duplicate</button>
        <button type="button" class="btn danger" data-act="delete">Delete</button>
      </div>`;
  } else if (sel && sel.kind === 'clip' && o) {
    const i = P.clips.indexOf(o);
    h = `<h4>${esc(o.name)}</h4>
      <p class="muted small">${o.kind === 'image' ? 'Photo' : 'Video'} · clip ${i + 1} of ${P.clips.length}${o.duration ? ` · source ${round(o.duration, 2)}s` : ''}</p>
      <div class="field-row">
        ${field(o.kind === 'image' ? 'Start' : 'Trim in (s)', num('clip', 'in', o.in, 0.05, 0))}
        ${field(o.kind === 'image' ? 'Length end' : 'Trim out (s)', num('clip', 'out', o.out, 0.05, 0))}
      </div>
      ${field('Fit', seg('clip', 'fit', o.fit, [['cover', 'Fill frame'], ['contain', 'Fit inside']]))}
      ${o.kind === 'video' ? field(`Volume · ${Math.round(o.volume * 100)}%`, `<input type="range" min="0" max="1" step="0.01" data-k="clip" data-p="volume" value="${o.volume}">`) : ''}
      <div class="btn-row">
        <button type="button" class="btn" data-act="left" ${i === 0 ? 'disabled' : ''}>← Earlier</button>
        <button type="button" class="btn" data-act="right" ${i === P.clips.length - 1 ? 'disabled' : ''}>Later →</button>
      </div>
      <div class="btn-row">
        <button type="button" class="btn" data-act="split">Split at playhead</button>
        <button type="button" class="btn danger" data-act="delete">Delete</button>
      </div>`;
  } else if (sel && sel.kind === 'music' && o) {
    h = `<h4>♪ ${esc(o.name)}</h4>
      ${field(`Volume · ${Math.round(o.volume * 100)}%`, `<input type="range" min="0" max="1" step="0.01" data-k="music" data-p="volume" value="${o.volume}">`)}
      <div class="field-row">
        ${field('Starts at (s)', num('music', 'start', o.start, 0.1, 0))}
        ${field('Skip intro (s)', num('music', 'in', o.in, 0.1, 0))}
      </div>
      <div class="btn-row"><button type="button" class="btn danger" data-act="delete">Remove music</button></div>`;
  } else {
    h = `<h4>${esc(projectName)}</h4>
      <p class="muted small">${P.aspect} · ${P.width}×${P.height} · ${round(duration(), 2)}s · ${P.clips.length} clip(s), ${P.texts.length} text layer(s)</p>
      ${field('Background', swatches('project', 'background', P.background))}
      ${field('Frame rate', seg('project', 'fps', P.fps, [[24, '24'], [30, '30'], [60, '60']]))}
      <div class="kbd-help">
        <kbd>Space</kbd> play · <kbd>←</kbd><kbd>→</kbd> frame · <kbd>⇧</kbd>+arrows 1s<br>
        <kbd>S</kbd> split · <kbd>T</kbd> caption · <kbd>N</kbd> note for Claude · <kbd>⇧N</kbd> point at frame<br>
        <kbd>⌫</kbd> delete · <kbd>⌘/Ctrl</kbd>+<kbd>Z</kbd> undo · <kbd>⌘/Ctrl</kbd>+<kbd>D</kbd> duplicate
      </div>
      <p class="muted small">Select a clip or caption on the timeline or preview to edit it. Drag captions right on the video.</p>`;
  }
  box.innerHTML = `<div class="inspector-body">${h}</div>`;
}

function targetFor(k) { return k === 'project' ? P : k === 'music' ? P.music : k === 'text' ? findText(sel?.id) : k === 'clip' ? findClip(sel?.id) : null; }
function applyProp(k, p, raw, el) {
  const o = targetFor(k); if (!o) return;
  checkpoint(`${k}:${sel?.id}:${p}`);
  let v = raw;
  if (el && el.type === 'checkbox') v = el.checked;
  else if (el && (el.type === 'number' || el.type === 'range')) { v = parseFloat(raw); if (isNaN(v)) return; }
  else if (['weight', 'fps'].includes(p)) v = +raw;
  if (p === 'xp') { o.x = clamp(v / 100, 0, 1); }
  else if (p === 'yp') { o.y = clamp(v / 100, 0, 1); }
  else o[p] = v;
  if (k === 'text' && (p === 'start' || p === 'end')) { o.start = Math.max(0, o.start); if (o.end <= o.start) o.end = o.start + 0.1; }
  if (k === 'clip' && (p === 'in' || p === 'out')) {
    o.in = Math.max(0, o.in); if (o.duration && o.kind === 'video') o.out = Math.min(o.out, o.duration);
    if (o.out <= o.in) o.out = o.in + 0.1;
  }
  const timing = ['start', 'end', 'in', 'out', 'text'].includes(p);
  changed(timing, !el || el.tagName !== 'TEXTAREA' && el.type !== 'number' && el.type !== 'range' && el.type !== 'color');
  if (el && el.type === 'range') { const lab = el.closest('.field')?.querySelector('span'); if (lab) lab.textContent = lab.textContent.replace(/\d+%/, Math.round(v * 100) + '%'); }
}
$('#inspector').addEventListener('input', e => { const el = e.target; if (el.dataset.p) applyProp(el.dataset.k, el.dataset.p, el.value, el); });
$('#inspector').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.v != null && b.dataset.p) return applyProp(b.dataset.k, b.dataset.p, b.dataset.v, null);
  const act = b.dataset.act, o = selected();
  if (act === 'delete') return deleteSelected();
  if (act === 'dup') return duplicateSelected();
  if (act === 'split') return splitAtPlayhead();
  if (act === 'text-in' && o) { checkpoint(); o.start = round(T, 2); if (o.end <= o.start) o.end = o.start + 2; changed(true); }
  if (act === 'text-out' && o) { checkpoint(); o.end = Math.max(o.start + 0.1, round(T, 2)); changed(true); }
  if ((act === 'left' || act === 'right') && o) {
    const i = P.clips.indexOf(o), j = act === 'left' ? i - 1 : i + 1;
    if (j < 0 || j >= P.clips.length) return;
    checkpoint(); [P.clips[i], P.clips[j]] = [P.clips[j], P.clips[i]]; changed(true);
  }
});

// ======================================================================
// Editing operations
// ======================================================================
function changed(structure = true, rerenderInspector = true) {
  save(); gcEls();
  if (structure) renderTimeline();
  if (rerenderInspector) renderInspector();
  renderNotes();
  T = clamp(T, 0, duration());
  sizeCanvas(); syncMedia(); draw(); updateClock();
  $('#aspect-select').value = P.aspect;
}

function addText(preset = 'caption') {
  checkpoint();
  const t = Object.assign({}, TEXT_DEFAULTS, PRESETS[preset] || {}, { id: uid(), start: round(T, 2) });
  t.end = round(t.start + 3, 2);
  P.texts.push(t);
  sel = { kind: 'text', id: t.id }; changed(true);
  setTimeout(() => { const ta = $('#inspector textarea'); if (ta) { ta.focus(); ta.select(); } }, 0);
}
$$('.preset').forEach(b => b.onclick = () => addText(b.dataset.preset));

function deleteSelected() {
  if (!sel) return;
  checkpoint();
  if (sel.kind === 'text') P.texts = P.texts.filter(t => t.id !== sel.id);
  else if (sel.kind === 'clip') P.clips = P.clips.filter(c => c.id !== sel.id);
  else if (sel.kind === 'music') P.music = null;
  sel = null; changed(true);
}
function duplicateSelected() {
  const o = selected(); if (!o || sel.kind === 'music') return;
  checkpoint();
  const copy = { ...o, id: uid() };
  if (sel.kind === 'text') { const len = o.end - o.start; copy.start = round(o.end, 2); copy.end = round(o.end + len, 2); P.texts.push(copy); }
  else P.clips.splice(P.clips.indexOf(o) + 1, 0, copy);
  sel = { kind: sel.kind, id: copy.id }; changed(true);
}
function splitAtPlayhead() {
  const a = activeAt(T);
  if (!a || T - a.start < 0.05 || a.end - T < 0.05) return toast('Move the playhead inside a clip to split it');
  checkpoint();
  const cut = round(a.c.in + (T - a.start), 3);
  const second = { ...a.c, id: uid(), in: cut };
  a.c.out = cut;
  P.clips.splice(P.clips.indexOf(a.c) + 1, 0, second);
  sel = { kind: 'clip', id: second.id }; changed(true);
}

// ======================================================================
// Claude notes: a to-do list of changes, each tied to a time, a range or the whole video
// ======================================================================
let noteFilter = 'open', attachTime = true;
function fmtNote(t) {
  if (t == null) return 'General';
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
  const ss = (sec < 10 ? '0' : '') + (Math.round(sec * 10) / 10).toFixed(sec % 1 ? 1 : 0);
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
const fmtRange = n => (n.time == null ? 'General' : fmtNote(n.time) + (n.end != null ? '–' + fmtNote(n.end) : ''));
function parseTs(str) {
  str = str.replace(/^@/, '').trim();
  if (/s$/i.test(str)) return parseFloat(str);
  return str.split(':').reduce((acc, p) => acc * 60 + parseFloat(p), 0);
}
// "1:23 cut this", "1:02:03-1:02:30 tighten", "@45s louder", "12.5s–14s remove"
const TS = String.raw`@?(?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d+)?|@?\d+(?:\.\d+)?s`;
const TS_RE = new RegExp(`^\\s*(${TS})(?:\\s*(?:-|–|to)\\s*(${TS}))?[\\s,:—-]+`, 'i');
function addNote(raw, { x = null, y = null, forceTime = false } = {}) {
  let text = raw.trim(), time = null, end = null;
  const m = text.match(TS_RE);
  if (m) { time = parseTs(m[1]); end = m[2] ? parseTs(m[2]) : null; text = text.slice(m[0].length).trim(); }
  else if (attachTime || forceTime) time = round(T, 2);
  if (!text) return;
  if (end != null && end < time) [time, end] = [end, time];
  checkpoint();
  P.notes.push({ id: uid(), time, end, x, y, text, status: 'open' });
  sortNotes(P.notes);
  if (noteFilter === 'done') noteFilter = 'open';
  changed(true, false);
  toast(`Note added${time != null ? ' at ' + fmtNote(time) : ''} · ${openNotes().length} open for Claude`);
}
const openNotes = () => P.notes.filter(n => n.status !== 'done');
function renderNotes() {
  const list = $('#notes-list');
  const open = openNotes().length, done = P.notes.length - open;
  $('#notes-count').textContent = P.notes.length ? `${open} open · ${done} done` : '';
  $$('#note-filter button').forEach(b => b.classList.toggle('on', b.dataset.v === noteFilter));
  $('#send-notes').textContent = open ? `Send ${open} note${open > 1 ? 's' : ''} to Claude` : 'Send to Claude';
  $('#claude-btn').textContent = open ? `Claude · ${open}` : 'Claude';
  if (mode === 'film') $('#claude-btn').textContent = 'Copy notes for Claude';
  const shown = P.notes.filter(n => noteFilter === 'all' || (noteFilter === 'done') === (n.status === 'done'));
  if (!shown.length) {
    list.innerHTML = `<div class="empty-list">${noteFilter === 'done' ? 'Nothing checked off yet.' : P.notes.length ? 'All caught up ✓' :
      'Watch your video and write down every fix as you go. Each note keeps its timestamp (or type one: 1:23, 1:23-1:40). Send them all to Claude at once.'}</div>`;
    return;
  }
  list.innerHTML = shown.map(n => `<div class="note ${n.status === 'done' ? 'done' : ''}" data-id="${n.id}">
      <button class="check" data-toggle="${n.id}" title="${n.status === 'done' ? 'Reopen' : 'Mark done'}">✓</button>
      <span class="main"><span class="t ${n.time == null ? 'general' : ''}">${fmtRange(n)}${n.x != null ? '<span class="pin" title="Points at a spot on the frame"> ⌖</span>' : ''}</span>
      <span class="body">${esc(n.text)}</span></span>
      <button class="x" data-del="${n.id}" title="Delete">✕</button></div>`).join('');
}
$('#notes-list').addEventListener('click', e => {
  const del = e.target.closest('[data-del]');
  if (del) { checkpoint(); P.notes = P.notes.filter(n => n.id !== del.dataset.del); changed(true, false); return; }
  const tog = e.target.closest('[data-toggle]');
  if (tog) { const n = P.notes.find(x => x.id === tog.dataset.toggle); if (n) { checkpoint(); n.status = n.status === 'done' ? 'open' : 'done'; changed(true, false); } return; }
  const el = e.target.closest('.note'); if (!el) return;
  const note = P.notes.find(x => x.id === el.dataset.id); if (note && note.time != null) { pause(); setTime(note.time); }
});
$('#notes-list').addEventListener('dblclick', async e => {
  const el = e.target.closest('.note'); if (!el) return;
  const note = P.notes.find(x => x.id === el.dataset.id); if (!note) return;
  const text = await ask('Edit note', note.text, 'Save');
  if (text) { checkpoint(); note.text = text; changed(false, false); }
});
$('#note-filter').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { noteFilter = b.dataset.v; renderNotes(); } });
$('#note-add').onclick = () => { const v = $('#note-input').value; if (v.trim()) { addNote(v); $('#note-input').value = ''; } else $('#note-input').focus(); };
$('#note-input').addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#note-add').click(); }
  if (e.key === 'Escape') e.target.blur();
});
$('#note-time').onclick = () => { attachTime = !attachTime; updateNoteChip(); };
function updateNoteChip() {
  const c = $('#note-time'); c.classList.toggle('on', attachTime);
  c.textContent = attachTime ? '@ ' + fmtNote(T) : 'No time';
}
$('#send-notes').onclick = () => $('#claude-btn').click();

// ======================================================================
// Uploads
// ======================================================================
async function addFiles(files) {
  files = [...files].filter(f => /^(video|image|audio)\//.test(f.type));
  if (!files.length) return toast('Drop video, image or audio files');
  const prog = $('#upload-progress');
  for (const f of files) {
    const kind = f.type.split('/')[0];
    prog.textContent = `Adding ${f.name}…`;
    let src;
    try {
      if (SERVER) {
        const r = await fetch(`api/projects/${encodeURIComponent(projectName)}/media?file=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
        if (!r.ok) throw new Error('upload failed');
        src = (await r.json()).src;
      } else { src = 'local:' + uid(); localMedia.set(src, URL.createObjectURL(f)); }
    } catch { toast(`Couldn't add ${f.name}`); continue; }
    const info = await probe(mediaUrl(src), kind);
    checkpoint();
    if (kind === 'audio') {
      P.music = { src, name: f.name, start: 0, in: 0, volume: 0.8, duration: info.duration ? round(info.duration, 3) : null };
      sel = { kind: 'music', id: 'music' };
    } else {
      const d = kind === 'image' ? 3 : (info.duration || 5);
      const c = { id: uid(), kind: kind === 'image' ? 'image' : 'video', src, name: f.name, in: 0, out: round(d, 3),
        duration: kind === 'image' ? null : round(d, 3), volume: 1, fit: 'cover' };
      P.clips.push(c); sel = { kind: 'clip', id: c.id };
    }
    changed(true);
  }
  prog.textContent = '';
}
$('#file-input').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
let dragDepth = 0;
window.addEventListener('dragenter', e => { e.preventDefault(); dragDepth++; $('#dropzone').classList.add('over'); });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('#dropzone').classList.remove('over'); } });
window.addEventListener('dragover', e => e.preventDefault());
window.addEventListener('drop', e => {
  e.preventDefault(); dragDepth = 0; $('#dropzone').classList.remove('over');
  if (mode === 'reel' && e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
});

// ======================================================================
// Claude hand-off (works with any Claude plan: chat, Desktop, Code)
// ======================================================================
function reelBrief() {
  const open = openNotes();
  const notes = open.length
    ? open.map(n => `- [${n.id}] ${fmtRange(n)}${n.x != null ? ` (at ${Math.round(n.x * 100)}% across, ${Math.round(n.y * 100)}% down)` : ''} → ${n.text}`).join('\n')
    : '- (write what you want changed here)';
  return `I'm editing a short video in SnapEdit. Please apply my notes.

Project "${projectName}" — ${P.aspect}, ${P.width}×${P.height}, ${round(duration(), 2)}s long.
${SERVER ? `If you can edit files (Claude Code), edit projects/${projectName}/project.json in the SnapEdit folder directly — the preview reloads on save. Otherwise, ` : ''}Reply with the complete updated project JSON in one \`\`\`json block.

My notes (${open.length} open; time on the final video as m:ss, a range, or General → what to change):
${notes}

How the JSON works:
- clips[] play back to back. Each clip shows source seconds in → out. Keep every id and src as they are; don't invent media files.
- texts[] are captions on top: start/end are seconds on the final video; x/y are 0–1 (center of the text); size is pixels on a ${P.width}px-wide frame.
- texts[].anim: none | fade | pop | slide | type | words | karaoke. bg: none | box | pill.
- Auto-captions have "auto": true and "words": [{w, s, e}] (word + its start/end seconds). karaoke highlights the spoken word in hlColor; if you edit a caption's text, update its words to match. font: sans | display | serif | rounded | mono. weight: 400 | 700 | 900.
- In 9:16, keep important text above y = 0.8 (app buttons cover the bottom).
- When you finish a note, set its "status" to "done" in notes[] (don't delete it) so I can check your work. Leave notes you couldn't do as "open" and tell me why.

Current project JSON:
\`\`\`json
${serialize()}
\`\`\``;
}

$('#claude-btn').onclick = () => {
  if (mode === 'film') return copyFilmNotes();
  $('#claude-mode-text').textContent = SERVER
    ? 'Live sync is on: Claude Code can edit this project file and the preview updates by itself.'
    : 'Browser-only mode: copy the brief into any Claude chat, then paste Claude\'s JSON back here.';
  $('#project-path').textContent = `projects/${projectName}/project.json`;
  $('#claude-paste').value = '';
  $('#claude-dialog').showModal();
};
$('#copy-brief').onclick = async () => { await copyText(reelBrief()); toast('Brief copied — paste it into Claude'); };
$('#apply-paste').onclick = () => {
  const raw = $('#claude-paste').value;
  const m = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  let text = m ? m[1] : raw;
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b < a) return toast('No JSON found in what you pasted');
  try {
    const next = normalize(JSON.parse(text.slice(a, b + 1)), projectName);
    checkpoint(); P = next; sel = null; changed(true);
    $('#claude-dialog').close(); toast('Claude\'s edit applied — ⌘/Ctrl+Z to undo');
  } catch (err) { toast('That JSON has an error: ' + err.message, 4000); }
};

// ======================================================================
// Auto-captions (Whisper in a Web Worker, fully in the browser)
// ======================================================================
const AC_STYLES = {
  karaoke: { anim: 'karaoke', size: 76, weight: 900, color: '#ffffff', hlColor: '#ffd60a', stroke: 8, caps: true, bg: 'none' },
  bold: { anim: 'pop', size: 76, weight: 900, color: '#ffffff', stroke: 8, caps: true, bg: 'none' },
  box: { anim: 'pop', size: 58, weight: 800, color: '#0a0a0a', bg: 'box', bgColor: '#f6f2ea', stroke: 0 },
  clean: { anim: 'fade', size: 48, weight: 700, color: '#ffffff', bg: 'box', bgColor: 'rgba(0,0,0,0.6)', stroke: 0 }
};
let acWorker = null, acBusy = false;
const acSeg = id => $(`#${id} .on`).dataset.v;
['ac-style', 'ac-pos'].forEach(id => $(`#${id}`).addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$(`#${id} button`).forEach(x => x.classList.toggle('on', x === b));
}));
$('#autocap-btn').onclick = () => {
  $('#ac-bar').style.width = '0%';
  $('#ac-status').textContent = P.texts.some(t => t.auto) ? 'Generating again replaces the current auto-captions. Undo with ⌘/Ctrl+Z.' : 'Your captions appear on the timeline when done. Undo with ⌘/Ctrl+Z.';
  $('#autocap-dialog').showModal();
};
$('#autocap-dialog').addEventListener('cancel', e => { if (acBusy) e.preventDefault(); });
$('#autocap-close').onclick = e => { if (acBusy) { e.preventDefault(); toast('Still listening… one moment'); } };
$('#ac-clear').onclick = () => {
  if (!P.texts.some(t => t.auto)) return toast('No auto-captions to remove');
  checkpoint(); P.texts = P.texts.filter(t => !t.auto); sel = null; changed(true); toast('Auto-captions removed');
};

// Mix the timeline's clip audio into one 16 kHz mono track, aligned to the final video's time.
async function timelineAudio(onStep) {
  const SR = 16000, L = layout().filter(r => r.c.kind === 'video' && r.c.volume > 0);
  const total = videoLength();
  const out = new Float32Array(Math.ceil(total * SR));
  const cache = new Map();
  let i = 0, heard = false; const covered = [];
  for (const r of L) {
    onStep(++i, L.length);
    let buf = cache.get(r.c.src);
    if (buf === undefined) {
      try {
        const data = await (await fetch(mediaUrl(r.c.src))).arrayBuffer();
        buf = await new OfflineAudioContext(1, 1, 44100).decodeAudioData(data);
      } catch { buf = null; }
      cache.set(r.c.src, buf);
    }
    if (!buf) continue;
    const len = Math.max(1, Math.round((r.end - r.start) * SR));
    const oc = new OfflineAudioContext(1, len, SR);
    const node = oc.createBufferSource(); node.buffer = buf; node.connect(oc.destination);
    node.start(0, r.c.in, r.end - r.start);
    const rendered = (await oc.startRendering()).getChannelData(0);
    out.set(rendered.subarray(0, Math.min(rendered.length, out.length - Math.round(r.start * SR))), Math.round(r.start * SR));
    heard = true; covered.push([r.start, r.end]);
  }
  timelineAudio.covered = covered;
  return heard ? out : null;
}

// Group words into short captions: break on word count, length, pauses and sentence ends.
function groupWords(words, maxWords) {
  const maxChars = maxWords <= 1 ? 99 : maxWords * 7;
  const groups = []; let cur = [];
  for (const w of words) {
    const prev = cur[cur.length - 1];
    const len = cur.map(x => x.w).join(' ').length + 1 + w.w.length;
    if (cur.length && (cur.length >= maxWords || len > maxChars || w.s - prev.e > 0.6 || /[.!?…]$/.test(prev.w))) { groups.push(cur); cur = []; }
    cur.push(w);
  }
  if (cur.length) groups.push(cur);
  return groups.map((g, i) => {
    const next = groups[i + 1];
    const start = g[0].s;
    let end = g[g.length - 1].e + 0.25;
    if (next) end = Math.min(end, next[0].s);
    return { start: round(start, 3), end: round(Math.max(end, start + 0.2), 3), words: g };
  });
}

function applyCaptions(words, opts) {
  const style = AC_STYLES[opts.style] || AC_STYLES.karaoke;
  const clean = words.map(w => ({ w: w.w.replace(/\s+/g, ' ').trim(), s: round(w.s, 3), e: round(Math.max(w.e, w.s + 0.05), 3) })).filter(w => w.w);
  const caps = groupWords(clean, opts.maxWords);
  checkpoint();
  P.texts = P.texts.filter(t => !t.auto);
  for (const c of caps) {
    P.texts.push(Object.assign({}, TEXT_DEFAULTS, style, {
      id: uid(), auto: true, text: c.words.map(w => w.w).join(' '), start: c.start, end: c.end, x: 0.5, y: opts.y,
      words: opts.style === 'karaoke' ? c.words : undefined
    }));
  }
  sel = null; changed(true);
  return caps.length;
}

function runWhisper(audio, model, language) {
  return new Promise((resolve, reject) => {
    if (!acWorker) acWorker = new Worker('captions-worker.js', { type: 'module' });
    const files = {};
    acWorker.onmessage = e => {
      const m = e.data;
      if (m.type === 'progress') {
        files[m.file] = [m.loaded, m.total];
        const [l, t] = Object.values(files).reduce((a, [x, y]) => [a[0] + x, a[1] + y], [0, 0]);
        $('#ac-bar').style.width = Math.round(10 + 50 * l / t) + '%';
        $('#ac-status').textContent = `Downloading speech model (first time only)… ${Math.round(100 * l / t)}%`;
      } else if (m.type === 'status') {
        $('#ac-status').textContent = m.text;
        if (m.text.startsWith('Listening')) $('#ac-bar').style.width = '70%';
      } else if (m.type === 'done') resolve(m.words);
      else if (m.type === 'error') reject(new Error(m.message));
    };
    acWorker.onerror = e => { reject(new Error(e.message || 'The caption engine could not start. Check your internet connection.')); acWorker = null; };
    acWorker.postMessage({ audio, model, language }, [audio.buffer]);
  });
}

$('#ac-run').onclick = async () => {
  if (acBusy) return;
  if (!P.clips.some(c => c.kind === 'video')) return ($('#ac-status').textContent = 'Add a video with someone talking first.');
  const lang = $('#ac-lang').value;
  const model = lang === 'en-fast' ? 'Xenova/whisper-tiny.en' : lang === 'en' ? 'Xenova/whisper-base.en' : 'Xenova/whisper-base';
  const language = ['en-fast', 'en', 'auto'].includes(lang) ? null : lang;
  const opts = { style: acSeg('ac-style'), y: +acSeg('ac-pos'), maxWords: +$('#ac-words').value };
  acBusy = true; pause();
  $('#ac-run').disabled = $('#ac-clear').disabled = true;
  try {
    const audio = await timelineAudio((i, n) => { $('#ac-status').textContent = `Reading audio from clip ${i} of ${n}…`; $('#ac-bar').style.width = Math.round(10 * i / n) + '%'; });
    if (!audio) throw new Error('Couldn\'t read any audio from your clips.');
    const words = await runWhisper(audio, model, language);
    if (!words.length) throw new Error('No speech found in your clips.');
    const n = applyCaptions(words, opts);
    $('#ac-bar').style.width = '100%';
    $('#ac-status').textContent = `Done: ${n} captions from ${words.length} words. Click any caption to fix a word.`;
    toast(`✦ ${n} captions added`);
    setTimeout(() => $('#autocap-dialog').open && $('#autocap-dialog').close(), 900);
  } catch (err) {
    $('#ac-status').textContent = err.message;
  } finally {
    acBusy = false; $('#ac-run').disabled = $('#ac-clear').disabled = false;
  }
};

// ======================================================================
// Remove silences: detect quiet pauses in the timeline audio and cut them out
// ======================================================================
const SIL_LEVELS = { gentle: { db: -45, min: 0.9, pad: 0.18 }, normal: { db: -38, min: 0.6, pad: 0.12 }, tight: { db: -32, min: 0.35, pad: 0.07 } };
let silAudio = null, silCuts = [];
function findSilences(audio, covered, { db, min, pad }) {
  const SR = 16000, win = 320, thr = Math.pow(10, db / 20), cuts = [], total = audio.length / SR;
  let runStart = null;
  const n = Math.floor(audio.length / win);
  for (let w = 0; w <= n; w++) {
    let quiet = false;
    if (w < n) { let sum = 0; for (let i = w * win; i < (w + 1) * win; i++) sum += audio[i] * audio[i]; quiet = Math.sqrt(sum / win) < thr; }
    if (quiet && runStart == null) runStart = w;
    if (!quiet && runStart != null) {
      const a = runStart * win / SR, b = w * win / SR; runStart = null;
      if (b - a < min) continue;
      for (const [cs, ce] of covered) {
        // Keep a little breathing room around speech, except at the very start and end of the video.
        const s0 = Math.max(a, cs) + (a <= 1e-3 ? 0 : pad), e0 = Math.min(b, ce) - (b >= total - 1e-3 ? 0 : pad);
        if (e0 - s0 >= 0.1) cuts.push([round(s0, 3), round(e0, 3)]);
      }
    }
  }
  return cuts;
}
function mapTime(t, cuts) { let d = 0; for (const [a, b] of cuts) { if (t >= b) d += b - a; else if (t > a) d += t - a; } return t - d; }
function inCut(t, cuts) { return cuts.some(([a, b]) => t > a && t < b); }
function applyCuts(cuts) {
  checkpoint();
  const clips = [];
  for (const r of layout()) {
    let pieces = [[r.start, r.end]];
    for (const [a, b] of cuts) pieces = pieces.flatMap(([s, e]) => (b <= s || a >= e ? [[s, e]] : [[s, a], [b, e]].filter(([x, y]) => y - x > 0.05)));
    pieces.forEach(([s, e], i) => clips.push({ ...r.c, id: i ? uid() : r.c.id, in: round(r.c.in + (s - r.start), 3), out: round(r.c.in + (e - r.start), 3) }));
  }
  P.clips = clips;
  P.texts = P.texts.flatMap(t => {
    if (t.words) {
      const words = t.words.filter(w => !inCut((w.s + w.e) / 2, cuts)).map(w => ({ ...w, s: round(mapTime(w.s, cuts), 3), e: round(mapTime(w.e, cuts), 3) }));
      if (!words.length) return [];
      const matched = t.words.map(w => w.w).join(' ') === t.text.trim();
      return [{ ...t, words, text: matched ? words.map(w => w.w).join(' ') : t.text, start: round(mapTime(t.start, cuts), 3), end: round(mapTime(t.end, cuts), 3) }];
    }
    const start = round(mapTime(t.start, cuts), 3), end = round(mapTime(t.end, cuts), 3);
    return end - start < 0.05 ? [] : [{ ...t, start, end }];
  });
  P.notes.forEach(n => { if (n.time != null) n.time = round(mapTime(n.time, cuts), 2); if (n.end != null) n.end = round(mapTime(n.end, cuts), 2); });
  if (P.music) P.music.start = round(mapTime(P.music.start, cuts), 3);
  sel = null; T = mapTime(T, cuts); changed(true);
}
async function analyzeSilences() {
  const lvl = SIL_LEVELS[$('#sil-level .on').dataset.v];
  if (!silAudio) {
    $('#sil-status').textContent = 'Listening for pauses…';
    silAudio = await timelineAudio((i, n) => ($('#sil-status').textContent = `Reading audio from clip ${i} of ${n}…`));
    silAudio = silAudio ? { audio: silAudio, covered: timelineAudio.covered } : { audio: null };
  }
  if (!silAudio.audio) { $('#sil-status').textContent = 'No audio found in your clips.'; return; }
  silCuts = findSilences(silAudio.audio, silAudio.covered, lvl);
  silencePreview = silCuts; renderTimeline();
  const saved = silCuts.reduce((s, [a, b]) => s + b - a, 0);
  $('#sil-apply').disabled = !silCuts.length;
  $('#sil-status').textContent = silCuts.length
    ? `Found ${silCuts.length} pause${silCuts.length > 1 ? 's' : ''} (striped on the timeline). Cutting them saves ${saved.toFixed(1)}s: ${fmtNote(round(duration(), 1))} → ${fmtNote(round(duration() - saved, 1))}.`
    : 'No long pauses found. Try “Tight” to catch shorter ones.';
}
function closeSilence() { silencePreview = []; silAudio = null; renderTimeline(); if ($('#silence-dialog').open) $('#silence-dialog').close(); }
$('#silence-btn').onclick = () => {
  if (!P.clips.some(c => c.kind === 'video')) return toast('Add a video with talking first');
  pause(); silAudio = null; $('#sil-apply').disabled = true;
  $('#silence-dialog').showModal(); analyzeSilences();
};
$('#sil-level').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  $$('#sil-level button').forEach(x => x.classList.toggle('on', x === b)); analyzeSilences();
});
$('#sil-cancel').onclick = closeSilence;
$('#silence-dialog').addEventListener('close', () => { silencePreview = []; renderTimeline(); });
$('#sil-apply').onclick = () => {
  const n = silCuts.length, saved = silCuts.reduce((s, [a, b]) => s + b - a, 0);
  applyCuts(silCuts); closeSilence();
  toast(`✂ Removed ${n} pause${n > 1 ? 's' : ''} · ${saved.toFixed(1)}s shorter (⌘/Ctrl+Z to undo)`);
};

// ======================================================================
// Welcome + sample project
// ======================================================================
async function writeProject(name, json) {
  if (SERVER) await fetch(`api/projects/${encodeURIComponent(name)}`, { method: 'PUT', body: json });
  else { const all = store.get('projects', {}); all[name] = json; store.set('projects', all); }
}
async function openSample() {
  const names = await listProjects();
  if (!names.includes('sample')) {
    const data = await (await fetch('samples/sample.json')).text();
    await writeProject('sample', data);
  }
  await saveNow(); await openProject('sample');
  toast('Sample loaded — press Space to play');
}
$('#welcome-sample').onclick = async () => { $('#welcome-dialog').close(); store.set('welcomed', true); await openSample(); };
$('#welcome-upload').onclick = () => { $('#welcome-dialog').close(); store.set('welcomed', true); $('#file-input').click(); };
$('#welcome-dialog').addEventListener('close', () => store.set('welcomed', true));
$('#brand').onclick = () => $('#welcome-dialog').showModal();
$('#brand').onkeydown = e => { if (e.key === 'Enter') $('#welcome-dialog').showModal(); };

// ======================================================================
// Export (records the real preview, so what you saw is what you get)
// ======================================================================
let exporting = false, recorder = null, chunks = [], exportMime = '', exportDur = 0;
const END_CARD = 1.5;
const logoImg = new Image(); logoImg.src = 'icons/logo-512.png';
$('#endcard').checked = store.get('endcard', false);
$('#endcard').onchange = e => store.set('endcard', e.target.checked);
function drawEndCard(k) {
  const W = P.width, H = P.height, a = clamp(k / 0.3, 0, 1);
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = '#f6f2ea'; ctx.fillRect(0, 0, W, H);
  const s = Math.min(W, H) * 0.26, x = (W - s) / 2, y = H * 0.42 - s / 2 + (1 - easeOutCubic(a)) * 30;
  ctx.save(); ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, s, s, s * 0.22) : ctx.rect(x, y, s, s); ctx.clip();
  if (logoImg.complete && logoImg.naturalWidth) ctx.drawImage(logoImg, x, y, s, s); else { ctx.fillStyle = '#0a0a0a'; ctx.fill(); }
  ctx.restore();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#0a0a0a';
  ctx.font = `800 ${Math.round(W * 0.06)}px ${FONTS.sans}`; ctx.fillText('Made with SnapEdit', W / 2, y + s + W * 0.1);
  ctx.fillStyle = '#8a847a'; ctx.font = `500 ${Math.round(W * 0.032)}px ${FONTS.sans}`; ctx.fillText(SITE_URL, W / 2, y + s + W * 0.17);
  ctx.restore();
}
function pickMime() {
  // Prefer H.264 MP4 (plays everywhere). Otherwise WebM, which the local server converts to MP4 when ffmpeg exists.
  const c = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2',
    'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
  return window.MediaRecorder ? c.find(m => MediaRecorder.isTypeSupported(m)) || '' : '';
}
function setExportProgress(k) { $('#export-bar').style.width = Math.round(clamp(k, 0, 1) * 100) + '%'; }
function exportStatus(t) { $('#export-status').textContent = t; }

$('#export-btn').onclick = () => {
  const mime = pickMime();
  const what = mode === 'film' ? `film "${currentFilm || ''}"` : `${P.aspect} · ${P.width}×${P.height} · ${round(duration(), 1)}s`;
  $('#export-info').textContent = `${what}. Rendering plays the video once in real time — keep this tab open and visible. ` +
    (mime.includes('avc1') ? 'Output: MP4.' : FFMPEG ? 'Output: MP4 (converted with ffmpeg).' : 'Output: WebM (most apps accept it; Chrome/Safari 18+ give MP4).');
  $('#export-json').hidden = mode === 'film';
  setExportProgress(0); exportStatus('Ready.'); $('#export-start').disabled = !mime;
  if (!mime) exportStatus('This browser cannot record video. Try Chrome, Edge, Safari or Firefox.');
  $('#export-dialog').showModal();
};
$('#export-json').onclick = () => download(new Blob([serialize()], { type: 'application/json' }), `${projectName}.snapedit.json`);
$('#export-start').onclick = () => (mode === 'film' ? exportFilm() : exportReel());
$('#export-dialog').addEventListener('cancel', e => { if (exporting) e.preventDefault(); });
$('#export-close').onclick = e => { if (exporting) { e.preventDefault(); toast('Rendering… wait for it to finish'); } };

async function exportReel() {
  if (!P.clips.length && !P.texts.length) return exportStatus('Nothing to render yet — add a clip or a caption.');
  pause(); select(null); setNoteMode(false);
  ensureAudio();
  exportMime = pickMime();
  const stream = canvas.captureStream(P.fps);
  if (audioDest) audioDest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  chunks = [];
  recorder = new MediaRecorder(stream, { mimeType: exportMime, videoBitsPerSecond: P.width * P.height > 2e6 ? 14e6 : 8e6 });
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  $('#export-start').disabled = true;
  exportStatus('Getting the first frame ready…');
  setTime(0);
  const first = activeAt(0);
  if (first && first.c.kind === 'video') {
    const e = getEl(first.c);
    await new Promise(r => { if (e.readyState >= 2 && !e.seeking) r(); else { e.addEventListener('seeked', r, { once: true }); e.addEventListener('loadeddata', r, { once: true }); setTimeout(r, 3000); } });
  }
  exportDur = duration() + ($('#endcard').checked ? END_CARD : 0);
  exporting = true; drawOverlay();
  recorder.start(250);
  exportStatus('Rendering…');
  play();
}
async function finishExport() {
  if (!recorder) return;
  const done = new Promise(r => (recorder.onstop = r));
  recorder.stop(); await done;
  exporting = false; recorder = null; drawOverlay();
  let blob = new Blob(chunks, { type: exportMime.split(';')[0] });
  await deliver(blob, mode === 'film' ? (currentFilm || 'film') : projectName);
}
async function deliver(blob, base) {
  let ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
  if (ext === 'webm' && FFMPEG) {
    exportStatus('Converting to MP4…');
    try {
      const r = await fetch('api/convert', { method: 'POST', body: blob });
      if (r.ok) { blob = await r.blob(); ext = 'mp4'; }
    } catch {}
  }
  setExportProgress(1);
  const name = `${base}.${ext}`;
  download(blob, name);
  exportStatus(`Done — ${name} (${(blob.size / 1e6).toFixed(1)} MB) downloaded.`);
  $('#export-start').disabled = false;
  // On phones, offer the share sheet (Instagram, TikTok, WhatsApp…).
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn'; btn.textContent = 'Share…';
    btn.onclick = () => navigator.share({ files: [file], title: base }).catch(() => {});
    $('#export-dialog .dialog-actions').prepend(btn);
  }
}

// ======================================================================
// Code film mode (films written by Claude as web pages)
// ======================================================================
let mode = 'reel', currentFilm = null, filmWin = null, fT = 0, fDur = 10, fPlaying = false, fLast = 0;
let filmNotes = [];
const fFrame = $('#film-frame'), fOverlay = $('#film-overlay'), fctx = fOverlay.getContext('2d');

function setMode(m) {
  mode = m;
  $$('.tab').forEach(t => t.classList.toggle('active', t.dataset.mode === m));
  $('#reel-view').hidden = m !== 'reel'; $('#film-view').hidden = m !== 'film';
  $('#claude-btn').textContent = m === 'film' ? 'Copy notes for Claude' : 'Claude';
  if (m === 'film') { pause(); loadFilmList(); } else { filmPause(); onResize(); renderNotes(); }
}
$$('.tab').forEach(t => t.onclick = () => setMode(t.dataset.mode));

async function loadFilmList() {
  const s = $('#film-select');
  if (!SERVER) { s.innerHTML = '<option>Run the local server to use films</option>'; s.disabled = true; return; }
  const films = await (await fetch('api/films')).json();
  s.innerHTML = films.map(f => `<option ${f === currentFilm ? 'selected' : ''}>${esc(f)}</option>`).join('') || '<option>No films yet</option>';
  if (!currentFilm && films.length) loadFilm(films[0]); else filmResize();
}
$('#film-select').onchange = e => loadFilm(e.target.value);

function loadFilm(name) {
  currentFilm = name; filmPause(); fT = 0;
  filmNotes = store.get('film-notes:' + name, []);
  fFrame.src = `films/${encodeURIComponent(name)}/film.html`;
  renderFilmNotes();
}
fFrame.addEventListener('load', () => {
  filmWin = fFrame.contentWindow;
  const ready = () => {
    try {
      if (!filmWin.renderOut) return setTimeout(ready, 100);
      fDur = +filmWin.duration || 10; $('#f-scrub').max = fDur;
      const c = filmWin.document.querySelector('canvas');
      const w = +filmWin.filmWidth || (c && c.width) || 1920, h = +filmWin.filmHeight || (c && c.height) || 1080;
      fFrame.dataset.w = w; fFrame.dataset.h = h;
      // Make the film fill the iframe so the preview matches the render.
      filmWin.document.documentElement.style.cssText += ';margin:0;overflow:hidden;background:#000';
      filmWin.document.body.style.cssText += ';margin:0;height:100vh;display:flex;align-items:center;justify-content:center;background:#000;overflow:hidden';
      if (c) c.style.cssText += ';width:100%;height:100%;object-fit:contain';
      filmResize(); filmSeek(0);
    } catch { toast('Film must be served from the same SnapEdit server'); }
  };
  ready();
});
function filmResize() {
  const w = +fFrame.dataset.w || 1920, h = +fFrame.dataset.h || 1080;
  fitBox($('#film-stage'), $('#film-box'), w, h);
  fOverlay.width = w; fOverlay.height = h; drawFilmOverlay();
}
function filmSeek(t) {
  fT = clamp(t, 0, fDur);
  try { filmWin && filmWin.renderOut && filmWin.renderOut(fT); } catch {}
  $('#f-time').textContent = `${fmt(fT)} / ${fmt(fDur)}`; $('#f-scrub').value = fT; drawFilmOverlay();
}
function filmPlay() { if (fPlaying) return; if (fT >= fDur) fT = 0; fPlaying = true; fLast = performance.now(); $('#f-play').textContent = '❚❚'; requestAnimationFrame(filmTick); }
function filmPause() { fPlaying = false; $('#f-play').textContent = '▶'; }
function filmTick(now) {
  if (!fPlaying) return;
  fT += (now - fLast) / 1000; fLast = now;
  if (fT >= fDur) { filmSeek(fDur); return filmPause(); }
  filmSeek(fT); requestAnimationFrame(filmTick);
}
function drawFilmOverlay() {
  const W = fOverlay.width, H = fOverlay.height, u = W / 400;
  fctx.clearRect(0, 0, W, H);
  for (const n of filmNotes) {
    if (Math.abs(n.time - fT) > 0.35) continue;
    fctx.lineWidth = 2.5 * u; fctx.strokeStyle = '#b4532a'; fctx.fillStyle = 'rgba(180,83,42,.18)';
    fctx.beginPath(); fctx.arc(n.x * W, n.y * H, 26 * u, 0, Math.PI * 2); fctx.fill(); fctx.stroke();
  }
}
$('#f-play').onclick = () => (fPlaying ? filmPause() : filmPlay());
$('#f-back').onclick = () => { filmPause(); filmSeek(fT - 1 / 30); };
$('#f-fwd').onclick = () => { filmPause(); filmSeek(fT + 1 / 30); };
$('#f-scrub').oninput = e => { filmPause(); filmSeek(+e.target.value); };
fOverlay.addEventListener('click', async e => {
  if (!currentFilm) return;
  filmPause();
  const r = fOverlay.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
  const text = await ask(`Note at ${fmt(fT)}`, '', 'Pin note');
  if (!text) return;
  filmNotes.push({ time: round(fT, 2), x: round(x, 3), y: round(y, 3), text });
  filmNotes.sort((a, b) => a.time - b.time);
  store.set('film-notes:' + currentFilm, filmNotes); renderFilmNotes(); drawFilmOverlay();
});
function renderFilmNotes() {
  const l = $('#film-notes');
  l.innerHTML = filmNotes.length
    ? filmNotes.map((n, i) => `<div class="note" data-i="${i}"><span class="t">${fmt(n.time)}</span><span class="body">${esc(n.text)}</span><button class="x" data-del="${i}">✕</button></div>`).join('')
    : '<div class="empty-list">Click on the preview to circle something and leave a note.</div>';
}
$('#film-notes').addEventListener('click', e => {
  const d = e.target.closest('[data-del]');
  if (d) { filmNotes.splice(+d.dataset.del, 1); store.set('film-notes:' + currentFilm, filmNotes); renderFilmNotes(); drawFilmOverlay(); return; }
  const n = e.target.closest('.note'); if (n) { filmPause(); filmSeek(filmNotes[+n.dataset.i].time); }
});
async function copyFilmNotes() {
  if (!filmNotes.length) return toast('No notes yet — click the preview to add one');
  const msg = `Video notes on film "${currentFilm}" (films/${currentFilm}/film.html):\n` + filmNotes.map(n =>
    `- ${n.time.toFixed(1)}s — circle at (${Math.round(n.x * 100)}%, ${Math.round(n.y * 100)}%) — "${n.text}"`).join('\n') +
    `\n\nPlease update the film so window.renderOut(t) draws these changes. Keep window.duration and window.READY.`;
  await copyText(msg); toast('Notes copied — paste them into Claude');
}
$('#film-copy').onclick = copyFilmNotes;

async function exportFilm() {
  if (!filmWin || !filmWin.renderOut) return exportStatus('Load a film first.');
  const src = filmWin.document.querySelector('canvas');
  if (!src) return exportStatus('This film has no <canvas>. Use the command line instead: node render.js ' + currentFilm);
  filmPause();
  const fps = +filmWin.fps || 30, total = Math.ceil(fDur * fps);
  const rc = document.createElement('canvas'); rc.width = src.width; rc.height = src.height;
  const rx = rc.getContext('2d');
  const stream = rc.captureStream(0), track = stream.getVideoTracks()[0];
  exportMime = pickMime();
  chunks = []; recorder = new MediaRecorder(stream, { mimeType: exportMime, videoBitsPerSecond: 10e6 });
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  $('#export-start').disabled = true; exporting = true;
  recorder.start(250);
  const t0 = performance.now();
  for (let i = 0; i <= total; i++) {
    const t = Math.min(fDur, i / fps);
    try { filmWin.renderOut(t); } catch {}
    rx.drawImage(src, 0, 0); track.requestFrame && track.requestFrame();
    setExportProgress(i / total); exportStatus(`Rendering frame ${i} of ${total}…`);
    const wait = t0 + (i + 1) * 1000 / fps - performance.now();
    await new Promise(r => setTimeout(r, Math.max(0, wait)));
  }
  await finishExport();
  filmSeek(fT);
}

// ======================================================================
// Keyboard
// ======================================================================
document.addEventListener('keydown', e => {
  const tag = e.target.tagName;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || e.target.isContentEditable || document.querySelector('dialog[open]')) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mode === 'film') {
    if (e.code === 'Space') { e.preventDefault(); fPlaying ? filmPause() : filmPlay(); }
    if (e.key === 'ArrowLeft') { filmPause(); filmSeek(fT - (e.shiftKey ? 1 : 1 / 30)); }
    if (e.key === 'ArrowRight') { filmPause(); filmSeek(fT + (e.shiftKey ? 1 : 1 / 30)); }
    return;
  }
  if (exporting) return;
  if (e.code === 'Space') { e.preventDefault(); playing ? pause() : play(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); pause(); setTime(T - (e.shiftKey ? 1 : 1 / P.fps)); }
  else if (e.key === 'ArrowRight') { e.preventDefault(); pause(); setTime(T + (e.shiftKey ? 1 : 1 / P.fps)); }
  else if (e.key === 'Home') { pause(); setTime(0); }
  else if (e.key === 'End') { pause(); setTime(duration()); }
  else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
  else if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); }
  else if (mod) return;
  else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected(); }
  else if (e.key.toLowerCase() === 's') splitAtPlayhead();
  else if (e.key.toLowerCase() === 't') addText('caption');
  else if (e.key.toLowerCase() === 'n' && e.shiftKey) { pause(); setNoteMode(!noteMode); }
  else if (e.key.toLowerCase() === 'n') { e.preventDefault(); pause(); $('#note-input').focus(); }
  else if (e.key === 'Escape') { setNoteMode(false); select(null); }
});

// ======================================================================
// Wiring + boot
// ======================================================================
$('#play-btn').onclick = () => (playing ? pause() : play());
$('#to-start').onclick = () => { pause(); setTime(0); };
$('#step-back').onclick = () => { pause(); setTime(T - 1 / P.fps); };
$('#step-fwd').onclick = () => { pause(); setTime(T + 1 / P.fps); };
$('#split-btn').onclick = splitAtPlayhead;
$('#undo-btn').onclick = undo;
$('#redo-btn').onclick = redo;
$('#aspect-select').onchange = e => { checkpoint(); P.aspect = e.target.value; [P.width, P.height] = ASPECTS[P.aspect]; changed(true); };
$('#project-select').onchange = async e => { await saveNow(); openProject(e.target.value); };
$('#new-project').onclick = async () => {
  const n = await ask('New project name', 'my-reel', 'Create');
  if (!n) return;
  const name = slug(n) || 'untitled';
  if ((await listProjects()).includes(name)) return toast('A project with that name already exists');
  await saveNow(); openProject(name);
};

function onResize() { if (mode === 'reel') { sizeCanvas(); renderTimeline(); draw(); } else filmResize(); }
new ResizeObserver(onResize).observe($('#stage'));
new ResizeObserver(() => mode === 'film' && filmResize()).observe($('#film-stage'));
window.addEventListener('beforeunload', () => { if (saveTimer) saveNow(); });

(async function boot() {
  try {
    const r = await fetch('api/info', { cache: 'no-store' });
    if (r.ok) { const j = await r.json(); SERVER = !!j.server; FFMPEG = !!j.ffmpeg; }
  } catch {}
  setStatus(SERVER ? 'Live sync on' : 'Browser only', SERVER);
  $('#sync-status').title = SERVER
    ? 'Projects are saved to disk. Claude Code can edit them and the preview updates live.'
    : 'Running without the local server: projects save in this browser and media stays on your device.';
  const names = await listProjects();
  const last = store.get('last', null);
  await openProject(names.includes(last) ? last : names[0] || 'my-first-reel');
  if (SERVER) setInterval(pollDisk, 1200);
  if (!store.get('welcomed', false)) $('#welcome-dialog').showModal();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();

})();
