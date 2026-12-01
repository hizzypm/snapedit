#!/usr/bin/env node
// SnapEdit — frame-perfect render of a code film to MP4.
// Usage: node render.js <film-name> [--fps 30] [--from 0] [--to <duration>] [--out out.mp4]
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
  await page.goto('file://' + filmFile);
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

  console.log(`Rendering "${film}" — ${meta.w}×${meta.h}, ${t0}s–${t1}s @ ${fps}fps (${total} frames)`);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out],
    { stdio: ['pipe', 'ignore', 'inherit'] });

  for (let i = 0; i < total; i++) {
    await page.evaluate(t => window.renderOut(t), t0 + i / fps);
    const png = await page.screenshot({ type: 'png' });
    if (!ff.stdin.write(png)) await new Promise(r => ff.stdin.once('drain', r));
    if (i % fps === 0) process.stdout.write(`\r  ${Math.round((i / total) * 100)}%`);
  }
  ff.stdin.end();
  await new Promise(r => ff.on('close', r));
  await browser.close();
  console.log(`\r  100% → ${out}`);
})().catch(e => { console.error(e); process.exit(1); });
