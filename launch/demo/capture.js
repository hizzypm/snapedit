// SnapEdit launch demo, step 1: record the real app, frame by frame.
// Drives the editor with Playwright at 2x resolution and writes:
//   <out>/frames/*.jpg   unique screenshots
//   <out>/timeline.json  one entry per output frame (image, cursor, clicks) + named markers with element rects
// Usage: node launch/demo/capture.js <outDir>   (needs the SnapEdit server on PORT, default 7811)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const OUT = path.resolve(process.argv[2] || 'demo-capture');
const PORT = process.env.PORT || 7811;
const WORK = process.env.SNAPEDIT_DIR;            // the server's project folder, for the live-sync moment
const FPS = 30, VW = 1920, VH = 1080, DSF = 2;
fs.mkdirSync(path.join(OUT, 'frames'), { recursive: true });

const sample = JSON.parse(fs.readFileSync(path.join(__dirname, '../../public/samples/sample.json'), 'utf8'));
const WORDS = sample.texts.filter(t => t.auto).flatMap(t => t.words);
// The sample, minus its ready-made captions and notes, so the demo can create them.
const demoSample = { ...sample, texts: sample.texts.filter(t => !t.auto), notes: [] };

// Stand-in for the Whisper worker: the real model can't be downloaded in this sandbox.
// It returns the sample's own word timings, exactly what the real feature produces on this clip.
const MOCK_WORKER = `self.onmessage = async () => {
  const wait = ms => new Promise(r => setTimeout(r, ms));
  self.postMessage({ type: 'status', text: 'Loading speech model…' });
  for (let i = 1; i <= 6; i++) { await wait(140); self.postMessage({ type: 'progress', file: 'model', loaded: i, total: 6 }); }
  self.postMessage({ type: 'status', text: 'Listening to your video…' }); await wait(700);
  self.postMessage({ type: 'done', words: ${JSON.stringify(WORDS)} });
};`;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DSF, acceptDownloads: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.error('page error:', e.message));
  await page.route('**/captions-worker.js', r => r.fulfill({ contentType: 'text/javascript', body: MOCK_WORKER }));
  await page.route('**/samples/sample.json', r => r.fulfill({ contentType: 'application/json', body: JSON.stringify(demoSample) }));

  const frames = [], markers = [];
  let imgN = 0, last = null, cur = { x: VW * 0.62, y: VH * 0.62 }, down = false;

  async function shot() {
    const name = `f${String(imgN++).padStart(5, '0')}.jpg`;
    fs.writeFileSync(path.join(OUT, 'frames', name), await page.screenshot({ type: 'jpeg', quality: 90 }));
    last = name;
  }
  const push = (click = false) => frames.push({ img: last, x: Math.round(cur.x), y: Math.round(cur.y), down, click });
  async function frame(fresh = true, click = false) { if (fresh || !last) await shot(); push(click); }
  async function hold(n) { await frame(true); for (let i = 1; i < n; i++) push(); }
  async function live(ms) { const end = Date.now() + ms; while (Date.now() < end) await frame(true); }
  async function until(fn, max = 15000) { const end = Date.now() + max; while (Date.now() < end) { await frame(true); if (await page.evaluate(fn)) return; } }
  async function rect(sel) { const b = await page.locator(sel).first().boundingBox(); return b && { x: b.x, y: b.y, w: b.width, h: b.height }; }
  async function mark(name, sel, label) { markers.push({ name, frame: frames.length, rect: sel ? await rect(sel) : null, label }); }
  async function move(sel, n = 22, dx = 0.5, dy = 0.5) {
    const b = await rect(sel), tx = b.x + b.w * dx, ty = b.y + b.h * dy, fx = cur.x, fy = cur.y;
    for (let i = 1; i <= n; i++) {
      const k = i / n, e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      cur = { x: fx + (tx - fx) * e, y: fy + (ty - fy) * e };
      if (i === n) await page.mouse.move(cur.x, cur.y);
      await frame(i === n);
    }
  }
  async function click(sel, after = 8) {
    await move(sel);
    down = true; await page.mouse.down(); await frame(true, true); push();
    await page.mouse.up(); down = false;
    for (let i = 0; i < after; i++) await frame(true);
  }
  async function type(text) { for (const ch of text) { await page.keyboard.type(ch); await frame(true); } }
  async function play(seconds) {
    await page.locator('body').click({ position: { x: 5, y: VH - 5 }, force: true }).catch(() => {});
    for (let i = 0; i < seconds * FPS; i++) {
      await page.keyboard.press('ArrowRight');
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await page.waitForTimeout(25);
      await frame(true);
    }
  }

  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('#welcome-dialog[open]');
  await page.waitForTimeout(500);

  // 0. Welcome → sample
  await mark('wide', null, '');
  await hold(20);
  await mark('welcome', '#welcome-dialog', 'Edit reels in your browser');
  await hold(36);
  await click('#welcome-sample', 2);
  await page.waitForFunction(() => document.querySelector('#project-select').value === 'sample' && document.querySelectorAll('.tl-item.clip').length > 0);
  await page.waitForTimeout(900);
  await mark('loaded', null, 'Your video, right in the browser');
  await hold(40);

  // 1. Auto-captions
  await mark('captionsBtn', '.panel.left section:nth-of-type(3)', 'Auto-captions in one click');
  await click('#autocap-btn', 6);
  await mark('captionsDialog', '#autocap-dialog', 'Auto-captions in one click');
  await hold(18);
  await click('#ac-run', 2);
  await until(() => !document.querySelector('#autocap-dialog').open);
  await mark('captionsDone', '#timeline', 'Every word, timed to your voice');
  await hold(45);

  // 2. Play: words light up as they're spoken
  await mark('play', '#canvas-box', 'Words light up as you speak');
  await play(4.2);
  await hold(10);

  // 3. Remove silences
  await mark('silenceBtn', '#silence-btn', 'Cut the awkward pauses');
  await page.keyboard.press('Home');
  await click('#silence-btn', 4);
  await until(() => !document.querySelector('#sil-apply').disabled, 5000);
  await mark('silenceFound', '#timeline', 'Pauses found and marked');
  await hold(50);
  await mark('silenceDialog', '#silence-dialog', 'Cut the awkward pauses');
  await click('#sil-apply', 10);
  await mark('silenceDone', '#timeline', 'Shorter. Captions stay in sync.');
  await hold(50);

  // 4. Notes for Claude
  await mark('notes', '#reel-view .panel.left section.grow', 'Leave notes for Claude as you watch');
  await click('#note-input', 4);
  await type('0:02 make the logo bounce more');
  await page.keyboard.press('Enter'); await hold(14);
  await type('warmer caption color');
  await page.keyboard.press('Enter'); await hold(14);
  await type('2:10-2:40 speed this part up');
  await page.keyboard.press('Enter'); await hold(30);
  await mark('send', '#send-notes', 'Send them all at once');
  await click('#send-notes', 8);
  await mark('claudeDialog', '#claude-dialog', 'Works with Claude on any plan');
  await hold(20);
  await click('#copy-brief', 10);
  await hold(24);
  await page.keyboard.press('Escape'); await hold(8);

  // 5. Claude edits the project on disk; SnapEdit live-syncs and ticks the notes off
  if (WORK) {
    const f = path.join(WORK, 'projects', 'sample', 'project.json');
    const p = JSON.parse(fs.readFileSync(f, 'utf8'));
    p.notes.forEach(n => { n.status = 'done'; });
    p.texts.forEach(t => { if (t.auto) t.hlColor = '#ff9f0a'; });
    fs.writeFileSync(f, JSON.stringify(p, null, 2));
  }
  await mark('claudeWorking', '#reel-view .panel.left section.grow', 'Claude works through the list');
  await until(() => /Claude finished/.test(document.querySelector('#toast').textContent), 8000);
  await mark('claudeDone', '#reel-view .panel.left section.grow', '✓ Claude ticks each note off');
  await hold(30);
  await click('#note-filter button[data-v="all"]', 6);
  await hold(40);

  // 6. Export
  await mark('export', '#export-btn', 'Export an MP4 and post');
  await click('#export-btn', 6);
  await mark('exportDialog', '#export-dialog', 'Export an MP4 and post');
  await hold(12);
  const dl = page.waitForEvent('download', { timeout: 60000 }).catch(() => null);
  await click('#export-start', 2);
  await until(() => /^Done/.test(document.querySelector('#export-status').textContent), 40000);
  await dl;
  await hold(40);
  await mark('outro', null, '');
  await hold(20);

  fs.writeFileSync(path.join(OUT, 'timeline.json'), JSON.stringify({ fps: FPS, width: VW, height: VH, dsf: DSF, frames, markers }, null, 1));
  console.log(`captured ${frames.length} frames (${(frames.length / FPS).toFixed(1)}s), ${imgN} unique images, ${markers.length} markers`);
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
