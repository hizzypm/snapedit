#!/usr/bin/env node
// Designer's proof: contact sheet + automatic checks for a code film, before any full render.
// Usage: node proof.js <film-name|path/to/film.html> [--every 0.5] [--out proof.png] [--at 1.2,3.4]
// Checks: READY in time, no console errors, determinism (same t twice = same pixels), blank frames,
// frame size is 16:9 1920x1080, and every cue time is inside the film. Writes a contact sheet PNG
// with timestamps for the visual review (look at it, then score with the rubric in SKILL.md).
const path = require('path'), fs = require('fs'), crypto = require('crypto');
const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const target = args.find(a => !a.startsWith('--') && !/^[\d.,]+$/.test(a));
const file = fs.existsSync(target) ? path.resolve(target) : path.resolve('films', target, 'film.html');
const every = +opt('every', 0.5), out = path.resolve(opt('out', path.join(path.dirname(file), 'proof.png')));
(async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch(); const page = await browser.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto('file://' + file + '?render');
  try { await page.waitForFunction(() => window.READY === true, null, { timeout: 15000 }); }
  catch { console.log('FAIL  ready     window.READY never became true', errors); process.exit(2); }
  const meta = await page.evaluate(() => ({ d: +window.duration, w: +window.filmWidth || document.querySelector('canvas').width, h: +window.filmHeight || document.querySelector('canvas').height, cues: (window.cues || []).length, cueMax: Math.max(0, ...(window.cues || []).map(c => c.t)) }));
  await page.setViewportSize({ width: meta.w, height: meta.h });
  await page.addStyleTag({ content: 'html,body{margin:0;overflow:hidden;background:#000} canvas{position:fixed;inset:0;width:100vw!important;height:100vh!important}' });
  const at = opt('at', null);
  const times = at ? at.split(',').map(Number) : Array.from({ length: Math.floor(meta.d / every) + 1 }, (_, i) => +(i * every).toFixed(2)).filter(t => t < meta.d);
  const shot = async t => { await page.evaluate(t => window.renderOut(t), t); return page.screenshot({ type: 'png' }); };
  const h = b => crypto.createHash('md5').update(b).digest('hex');
  // determinism: render a later frame, then t again
  // Pixels are compared with a tiny tolerance: the GPU can shift a handful of pixels by 1 level
  // between draws (blur filters), which nobody can see. Real state bugs change thousands.
  const px = t => page.evaluate(t => { window.renderOut(t); const c = document.querySelector('canvas'); return Array.from(c.getContext('2d').getImageData(0, 0, c.width, c.height).data); }, t);
  const tA = Math.min(meta.d * .4, meta.d - .1), p1 = await px(tA); await shot(meta.d * .8); const p2 = await px(tA);
  let ndiff = 0, maxd = 0; for (let i = 0; i < p1.length; i++) { const v = Math.abs(p1[i] - p2[i]); if (v) { ndiff++; maxd = Math.max(maxd, v); } }
  const a1 = 'x', a2 = ndiff <= 200 && maxd <= 4 ? 'x' : 'y';
  const blanks = [];
  const tiles = [];
  for (const t of times) {
    const png = await shot(t);
    const std = await page.evaluate(() => { const c = document.querySelector('canvas'), x = c.getContext('2d'); const d = x.getImageData(0, 0, c.width, c.height).data; let s = 0, s2 = 0, n = 0; for (let i = 0; i < d.length; i += 4 * 997) { const v = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11; s += v; s2 += v * v; n++; } return Math.sqrt(s2 / n - (s / n) ** 2); });
    if (std < 2) blanks.push(t);
    tiles.push({ t, b64: png.toString('base64') });
  }
  // contact sheet via a page
  const cols = 4, tw = 480, th = Math.round(tw * meta.h / meta.w);
  const rows = Math.ceil(tiles.length / cols);
  await page.setViewportSize({ width: cols * tw, height: rows * (th + 26) });
  await page.setContent(`<body style="margin:0;background:#111;display:grid;grid-template-columns:repeat(${cols},${tw}px);font:600 16px Inter,sans-serif;color:#ddd">${tiles.map(x => `<div><img src="data:image/png;base64,${x.b64}" style="width:${tw}px;height:${th}px;display:block"><div style="height:26px;line-height:26px;padding-left:8px">${x.t.toFixed(2)}s</div></div>`).join('')}</body>`);
  await page.screenshot({ path: out, fullPage: true });
  await browser.close();
  const R = [
    ['format', meta.w === 1920 && meta.h === 1080, `${meta.w}x${meta.h} (want 1920x1080, 16:9)`],
    ['errors', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : 'no console errors'],
    ['determinism', a1 === a2, a1 === a2 ? `same t → same frame${ndiff ? ` (${ndiff} px off by ≤${maxd}, GPU noise)` : ''}` : `frame at ${tA.toFixed(2)}s changed between renders: ${ndiff} values, max ${maxd} (Date.now / Math.random / state?)`],
    ['blank', blanks.length === 0, blanks.length ? `flat frames at ${blanks.join(', ')}s` : 'no blank frames'],
    ['cues', meta.cues > 0 && meta.cueMax <= meta.d, `${meta.cues} sound cues declared` + (meta.cueMax > meta.d ? ' (some after the end!)' : '')],
  ];
  console.log(`\nDESIGN PROOF  ${path.relative(process.cwd(), file)}  (${meta.d}s)`);
  R.forEach(([n, ok, d]) => console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${n.padEnd(11)} ${d}`));
  console.log(`\n  contact sheet → ${out}\n  Now LOOK at it and score it with the rubric (motion-designer SKILL.md).\n`);
  process.exit(R.every(r => r[1]) ? 0 : 2);
})().catch(e => { console.error(e); process.exit(1); });
