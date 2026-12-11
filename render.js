#!/usr/bin/env node
// SnapEdit — frame-perfect render of a code film to MP4.
// Usage: node render.js <film-name> [--fps 30] [--from 0] [--to <duration>] [--out out.mp4] [--audio mix.wav]
// Also writes <out>.cues.json (window.cues, window.music, duration) for the sound engineer's spot.py.
// Needs: ffmpeg, plus Playwright or Puppeteer (npm i -D playwright && npx playwright install chromium).
// The browser export (Export → Render video) needs neither; use this for exact, offline renders.

const path = require('path');
const fs = require('fs');
const { spawn, spawnSync } = require('child_process');

const args = process.argv.slice(2);
const film = args.find(a => !a.startsWith('--')) || 'example';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const fpsArg = Number(opt('fps', 0));
const fromArg = Number(opt('from', 0)), toArg = opt('to', null);
const out = path.resolve(opt('out', `${film}.mp4`));
const audio = opt('audio', null);

const filmFile = [path.join(process.cwd(), 'films', film, 'film.html'), path.join(__dirname, 'films', film, 'film.html')]
  .find(f => fs.existsSync(f));
if (!filmFile) { console.error(`No film found at films/${film}/film.html`); process.exit(1); }
if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) {
  console.error('ffmpeg is required: https://ffmpeg.org/download.html'); process.exit(1);
}

async function launch() {
  try { const { chromium } = require('playwright'); return { browser: await chromium.launch(), kind: 'playwright' }; } catch {}
  try { const p = require('puppeteer'); return { browser: await p.launch({ headless: 'new' }), kind: 'puppeteer' }; } catch {}
  console.error('Install a headless browser first:  npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

(async () => {
  const { browser } = await launch();
  const page = await browser.newPage();
  await page.goto('file://' + filmFile + '?render');
  await page.waitForFunction(() => window.READY === true && typeof window.renderOut === 'function', null, { timeout: 15000 });
  const meta = await page.evaluate(() => {
    const c = document.querySelector('canvas');
    return { duration: +window.duration || 10, fps: +window.fps || 30,
      w: +window.filmWidth || (c && c.width) || 1920, h: +window.filmHeight || (c && c.height) || 1080 };
  });
  const fps = fpsArg || meta.fps;
  const t0 = Math.max(0, fromArg), t1 = Math.min(meta.duration, toArg == null ? meta.duration : Number(toArg));
  const total = Math.ceil((t1 - t0) * fps);
  await (page.setViewportSize ? page.setViewportSize({ width: meta.w, height: meta.h }) : page.setViewport({ width: meta.w, height: meta.h }));
  await page.addStyleTag({ content: 'html,body{margin:0!important;overflow:hidden!important;background:#000} canvas{position:fixed;inset:0;width:100vw!important;height:100vh!important}' });

  const cueData = await page.evaluate(() => ({ duration: +window.duration, fps: +window.fps || 30, cues: window.cues || [], music: window.music || null }));
  fs.writeFileSync(out.replace(/\.mp4$/, '') + '.cues.json', JSON.stringify(cueData, null, 1));
  console.log(`Rendering "${film}" — ${meta.w}×${meta.h}, ${t0}s–${t1}s @ ${fps}fps (${total} frames)`);
  const audioArgs = audio ? ['-i', path.resolve(audio), '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '256k', '-shortest'] : [];
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', ...audioArgs,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
    { stdio: ['pipe', 'ignore', 'inherit'] });

  for (let i = 0; i < total; i++) {
    // Read pixels straight from the canvas (fast, no compositor); fall back to a screenshot.
    const b64 = await page.evaluate(t => {
      window.renderOut(t);
      try { return document.querySelector('canvas').toDataURL('image/png').split(',')[1]; } catch { return null; }
    }, t0 + i / fps);
    const png = b64 ? Buffer.from(b64, 'base64') : await page.screenshot({ type: 'png' });
    if (!ff.stdin.write(png)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % fps === 0) process.stdout.write(`\r  ${Math.round((i / total) * 100)}%`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
  console.log(`\r  100% → ${out}`);
})().catch(e => { console.error(e); process.exit(1); });
