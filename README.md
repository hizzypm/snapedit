<p align="center"><img src="public/icons/logo-512.png" width="140" alt="SnapEdit logo"></p>

# SnapEdit

**Edit reels in your browser, preview every frame before you render, and hand edits to Claude.**

SnapEdit is a small, dependency-free video editor for short-form video (Reels, TikTok, Shorts) that is built to work *with* Claude:

- **Reel editor:** drop in videos, photos and music, then trim, split and reorder clips. Add animated captions (pop, fade, slide, typewriter, word-by-word), drag them right on the video, and export 9:16, 4:5, 1:1 or 16:9.
- **Preview before render:** the preview *is* the renderer. Export records exactly what you watched, so there are no surprises.
- **Auto-captions:** speech-to-text runs privately in your browser (Whisper). Words light up as they're spoken, in four styles.
- **Remove silences:** finds the pauses in your talking and cuts them. Captions and notes stay in sync.
- **Claude notes:** while you watch, type fixes as they come up ("1:23 cut the um", "2:10-2:40 speed this up", or point at a spot on the frame). They pile up as a to-do list, and you send them all to Claude at once. It works with long videos too. Claude ticks each note off as it's done. Works with Claude on any plan (Free, Pro, Max, Team, Desktop or Code). Paste Claude's reply back and it applies, with undo.
- **Live sync with Claude Code:** projects are plain JSON on disk. When Claude Code edits `projects/<name>/project.json`, the preview updates by itself.
- **Code films:** Claude can also write whole videos as web pages (`films/<name>/film.html`). Scrub them frame by frame, circle problems, and render.

## Run it

You need [Node.js 18+](https://nodejs.org). Nothing to install.

```bash
git clone https://github.com/hizzypm/snapedit.git
cd snapedit
npm start            # → http://localhost:7788
```

| Command | What it does |
|---|---|
| `npm start` | Editor on your computer, with projects saved to `./projects` |
| `npm run share` | Same, but reachable from your phone on the same Wi-Fi (`http://<your-computer-ip>:7788`) |
| `PORT=8080 npm start` | Use another port |
| `npm run render -- example` | Frame-perfect MP4 of a code film (needs ffmpeg and `npm i -D playwright`) |

**With ffmpeg installed**, every export is converted to H.264 MP4, which Instagram, TikTok, YouTube and iPhone all accept. Without it, the browser records MP4 where it can (Chrome 126+, Safari) and WebM otherwise.

### No install: the browser-only version

The `public/` folder is a complete static app. Host it anywhere (GitHub Pages, Netlify, Vercel or any web server) and share the link. In this mode your media never leaves your device, projects save in the browser, and the Claude hand-off works by copy and paste. Live at **https://hizzypm.github.io/snapedit/**. It updates automatically on every push to `main` (see `.github/workflows/pages.yml`).

## Working with Claude

1. Watch your video. Whenever something needs fixing, press **N** and type it. The playhead time is attached, or start with your own time or range: `1:23 …`, `1:02:10-1:02:40 …`. **Shift+N** lets you point at a spot on the frame.
2. Click **Send N notes to Claude → Copy brief**. Paste it into any Claude chat.
3. Paste Claude's JSON reply into **Paste Claude's reply → Apply**. Claude marks the notes it finished as done. Press ⌘/Ctrl+Z if you don't like a change.

With **Claude Code**, skip step 3: open Claude Code in this folder and say *"apply my SnapEdit notes in projects/my-reel"*. The preview refreshes as soon as the file is saved. `CLAUDE.md` explains the project format to Claude.

## Keyboard

`Space` play · `←/→` one frame · `Shift+←/→` one second · `S` split · `T` caption · `N` note for Claude · `Shift+N` point at frame · `⌫` delete · `⌘/Ctrl+Z` undo · `⌘/Ctrl+Shift+Z` redo · `⌘/Ctrl+D` duplicate

## Launch films

`films/launch-landscape` (16:9) and `films/launch-vertical` (9:16) are SnapEdit's own launch video, written as code. One script (`films/launch/launch.js`) lays itself out for any canvas size, so motion designs work in both formats. The rendered videos and posting copy are in [`launch/`](launch/LAUNCH.md).

## Code film contract

```js
window.duration = 8;            // seconds
window.fps = 30;                // optional
window.renderOut = (t) => {};   // draw frame at time t (deterministic)
window.READY = true;
```

Put a `<canvas>` in the page. Its size is the output size.

## Project layout

```
server.js        zero-dependency local server (projects, media, live sync, MP4 convert)
render.js        headless frame-by-frame renderer for code films
public/          the app (index.html, app.css, app.js): works standalone
films/           code films written by Claude
projects/        your reels (git-ignored): project.json + media/
```

MIT licensed.
