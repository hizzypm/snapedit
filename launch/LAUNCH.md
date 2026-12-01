# SnapEdit launch kit

> **Next up:** the 60-second flagship promo. Brief, script, assets and a step-by-step plan are in [`promo60/HANDOFF.md`](promo60/HANDOFF.md).

Launch videos in two styles and two formats, plus copy for X/Twitter.

| File | Format | Use it for |
|---|---|---|
| `snapedit-demo-16x9.mp4` | 1920×1080, ~45s | **Main launch post.** Real dashboard recording with smooth camera zooms |
| `snapedit-demo-9x16.mp4` | 1080×1920, ~45s | Reels, TikTok, Shorts, X on mobile |
| `snapedit-launch-16x9.mp4` | 1920×1080, 26s | X/Twitter timeline, YouTube, LinkedIn, the README |
| `snapedit-launch-9x16.mp4` | 1080×1920, 26s | Reels, TikTok, Shorts, X on mobile |

Both are rendered from code: `films/launch/launch.js` draws every frame and lays itself out for whatever canvas size it gets. To change a word or a timing, open SnapEdit → **Code film → launch-landscape** (or `launch-vertical`), pin notes for Claude, then re-render:

```bash
npm run render -- launch-landscape --out launch/landscape-silent.mp4
npm run render -- launch-vertical  --out launch/vertical-silent.mp4
# then add the soundtrack (see "Sound" below)
```

## The demo (screen-recording style)

The motion-design hook and snap logo open, then the real SnapEdit dashboard plays as a screen recording. The camera glides in on each thing as it happens, then the end card closes.

| Beat | Camera | Label |
|---|---|---|
| Welcome screen → Try the sample | dialog, then the whole dashboard | Edit reels in your browser |
| Auto-captions → Generate | Text panel → dialog → timeline as caption bars land | Auto-captions in one click · Every word, timed to your voice |
| Playback | tight on the preview, words lighting up | Words light up as you speak |
| Remove silences | button → striped pauses on the timeline → shorter timeline | Pauses found and marked · Shorter. Captions stay in sync. |
| Claude notes | notes panel while three notes are typed → Send → Claude dialog | Leave notes for Claude as you watch · Works with Claude on any plan |
| Live sync | notes panel as Claude's edit lands and every note ticks off | ✓ Claude ticks each note off |
| Export | Export button → render dialog → done | Export an MP4 and post |

How it's made (`launch/demo/`):
1. `capture.js` drives the real app with Playwright at 2× resolution, frame by frame, and logs the cursor, clicks and a marker (with the element's on-screen box) for every beat.
2. `compose.py` is the camera. A critically damped spring eases the camera between markers with no jumps, then adds a slow push-in once each move settles. It also draws the cursor and click ripples, the rounded window on cream and the labels. 16:9 frames the whole dashboard; 9:16 crops tighter and puts big headlines on top.
3. `build.sh` runs it all: recording → camera → hook and end card from the launch film → soundtrack with a click on every real click → crossfaded final cut.

```bash
launch/demo/build.sh            # rebuilds both videos into launch/
```

To change the story, edit the steps in `capture.js` (each `mark()` is a camera beat with its label). To change how the camera moves, edit `target_for()` in `compose.py`.

Note: in this recording the speech-to-text step uses the sample's own word timings, because the build machine can't download the speech model. The captions it shows are what the real feature produces for that clip.

## Storyboard: motion-design film (both formats, 26s)

| Time | Scene | On screen |
|---|---|---|
| 0.0–3.2 | Hook | "Editing a reel shouldn't take **all night.**" Strike-through → "**a snap.**" in a yellow block |
| 3.2–5.6 | Logo | Black circle wipe, snap-hand logo pops in with three burst lines, "SnapEdit: the reel editor that works with Claude." |
| 5.6–9.4 | 01 Drop in a video | Cursor drags `sunset.mp4` into the editor; the clip lands on the timeline |
| 9.4–13.2 | 02 Auto-captions | "THIS IS / SO MUCH / FASTER" with the spoken word in yellow; caption bars fill the timeline |
| 13.2–16.6 | 03 Remove silences | Waveform, pauses striped in rust, then squeezed out: 0:42 → 0:31 |
| 16.6–20.6 | 04 Notes for Claude | Three notes stack up → "Send 3 notes to Claude" → each ticks off → "✓ Claude finished 3 notes" |
| 20.6–21.6 | 05 Export. Post. | Render bar fills, "ready ✓" |
| 21.6–26.0 | End card | Logo, "Edit reels in your browser.", URL pill, "Free · Private · No sign-up" |

Landscape puts the words on the left and the product on the right. Vertical puts the words on top and the product below, inside the 9:16 safe zone.

## Sound

The soundtrack is synthesized with ffmpeg (royalty-free, no samples): a soft pulse under the hook, the beat dropping on the logo snap, and click sounds on the logo, drop, squeeze, button press, three ticks and toast. To swap in your own track, keep the drop at **3.2s**.

## Option B: record it in your own voice (converts better)

Screen-record the live site at https://hizzypm.github.io/snapedit/ (QuickTime: File → New Screen Recording; or OBS) and talk over it. Target 30–40 seconds. Record landscape at 1920×1080. For vertical, record the browser at phone width (DevTools → device toolbar → iPhone 14 Pro), or crop the landscape take around the preview.

**Shot list and voiceover** (your words; adjust freely)

1. **Face or screen, 0–3s:** "I used to spend a whole evening captioning one reel."
2. **Welcome screen → Try the sample, 3–6s:** "So we built SnapEdit. It runs in your browser."
3. **Auto-captions → Generate, 6–12s:** "One click and the captions write themselves, and the words light up as you speak. Nothing gets uploaded."
4. **Remove silences → Normal → Remove pauses, 12–17s:** "This cuts every awkward pause. Fifteen seconds becomes ten."
5. **Notes: type `0:02 make the logo bounce more`, then two more → Send to Claude, 17–25s:** "When something's off, I just leave a note at that timestamp. They pile up, and Claude fixes them all at once and ticks them off."
6. **Export with end card, 25–30s:** "Export, post. Free, private, no sign-up. Link's below."

Tips: start talking in the first frame, keep the cursor slow, and run the export with the end card on, so the last frame shows the URL.

## Posts for X/Twitter

**Post 1: launch (attach `snapedit-demo-16x9.mp4`)**

> I used to lose whole evenings to captioning a single reel. Typing every word, nudging every timestamp, cutting every "um" by hand.
>
> In 1657, Blaise Pascal ended a letter with an apology: "I have made this longer than usual because I have not had time to make it shorter." Three and a half centuries later, every creator knows the feeling. Short takes the longest.
>
> So we built SnapEdit: auto-captions, one-click silence removal, and notes you pile up for Claude to fix. It all runs in your browser.
>
> Try it free → hizzypm.github.io/snapedit

**Post 2: the Claude angle (attach `snapedit-demo-9x16.mp4` or the 26s motion film)**

> I edit with a running list of fixes in my head. "Cut that pause at 1:23." "Speed up 2:10 to 2:40." Most of it gets forgotten by the time I'm back at the timeline.
>
> In 1939, Antoine de Saint-Exupéry, writing about aircraft design in *Wind, Sand and Stars*, said perfection comes "not when there is nothing more to add, but when there is nothing left to take away." Editing is that, one note at a time.
>
> SnapEdit lets those notes pile up on the timeline. Then Claude works through them and ticks each one off.
>
> Leave your first note → hizzypm.github.io/snapedit

**Reply to pin under the launch post**

> How it works: speech-to-text runs on your device, so your clips never leave your computer. No account, no watermark unless you want the end card. Works with Claude on any plan. Code: github.com/hizzypm/snapedit

**Before posting**
- Paste the link into a draft and check the large preview card shows up.
- Run auto-captions once on a real clip of yourself on the live site.
- Post the 16:9 video natively (upload it; don't link to it) and pin the reply.
