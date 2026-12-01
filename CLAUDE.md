# SnapEdit: notes for Claude

SnapEdit is a zero-dependency reel editor (`server.js` + `public/app.js`). Users ask Claude to change their videos in two ways.

## 1. Reels: edit `projects/<name>/project.json`

The running editor polls this file and reloads the preview on every save, so edit it in place and keep it valid JSON.

```jsonc
{
  "version": 1,
  "name": "my-reel",
  "aspect": "9:16",            // 9:16 | 4:5 | 1:1 | 16:9 (width/height follow from it)
  "fps": 30,
  "background": "#0a0a0a",
  "clips": [                    // played back to back, in order
    { "id": "a1", "kind": "video", "src": "media/beach.mp4", "name": "beach.mp4",
      "in": 1.2, "out": 4.0,     // source seconds used
      "duration": 12.3, "volume": 1, "fit": "cover" }   // fit: cover | contain
  ],
  "texts": [                    // captions drawn on top
    { "id": "t1", "text": "Day 1 in Lisbon", "start": 0, "end": 2.5,   // seconds on the final video
      "x": 0.5, "y": 0.72,       // 0–1, center of the text block
      "size": 64, "font": "sans", "weight": 800, "color": "#ffffff",
      "align": "center", "bg": "none", "bgColor": "#0a0a0a",
      "stroke": 6, "strokeColor": "#000000", "shadow": false, "caps": false,
      "anim": "pop",             // none | fade | pop | slide | type | words | karaoke
      "auto": true, "hlColor": "#ffd60a",              // auto-captions only
      "words": [ { "w": "Day", "s": 0.1, "e": 0.4 } ] } // karaoke word timings (seconds on the final video)
  ],
  "music": { "src": "media/song.mp3", "name": "song.mp3", "start": 0, "in": 0, "volume": 0.8 },
  "notes": [                    // the user's to-do list for Claude
    { "id": "n1", "time": 2.3, "end": null, "x": 0.45, "y": 0.6, "text": "make this bigger", "status": "open" },
    { "id": "n2", "time": null, "end": null, "x": null, "y": null, "text": "use warmer colors", "status": "open" } // general
  ]
}
```

Rules:
- The timeline position of a clip is the sum of the earlier clips' `out - in`.
- Never invent `src` files. Only reference files that exist in `projects/<name>/media/`.
- Keep `id`s stable. New items need a new short unique id.
- Fonts: sans | display | serif | rounded | mono. Weights: 400 | 700 | 900. `size` is in pixels on the project's frame width.
- In 9:16, keep important text between y = 0.1 and y = 0.8, away from the app UI.
- Auto-captions (`"auto": true`) carry `words`. If you change a caption's `text`, update its `words` to match, or the highlight turns off for that caption.
- `notes` are the user's requests: `time` (and optional `end` for a range) in seconds on the final video, or `null` for the whole video; `x`/`y` when they pointed at a spot. When you finish one, set its `status` to `"done"`. Don't delete notes; the user checks them off in the app, which announces how many you finished.
- `clips[].src` may be `samples/<name>` (bundled sample media in `public/samples/`).

## 2. Code films: edit `films/<name>/film.html`

A film is a web page with a `<canvas>` that exposes `window.duration`, optional `window.fps`, a deterministic `window.renderOut(t)` and `window.READY = true`. `renderOut(t)` must draw the same frame for the same `t`: no `Date.now()`, no unseeded randomness, no CSS animations. Notes arrive as `- 2.3s — circle at (45%, 60%) — "text"`.

## Working on SnapEdit itself

- No build step and no npm dependencies. Keep it that way so `npm start` works anywhere with Node 18+.
- `public/` must keep working as a static site (no server): every `api/` call needs a fallback.
- UI tokens live at the top of `public/app.css` (cream `#f6f2ea` / ink `#0a0a0a`, and pure-black dark mode).
