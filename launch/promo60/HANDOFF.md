# SnapEdit 60-second promo: handoff for the next session

Start here. This file carries everything the cloud session learned, so a **local Claude Code session on the Mac** (with access to the music, the sound-effect folders and the AI33 Pro key) can finish the 60-second flagship promo without re-deriving anything.

- **The brief:** [`SPEC.md`](SPEC.md), written by the founder. It's the source of truth for motion, timing and the bug list. Read it in full first.
- **The wallpapers:** [`wallpapers/`](wallpapers/), the three images the founder picked.
- **The pipeline that already works:** [`../demo/`](../demo/). It records the real app and runs a spring camera pass. The 45s cut it produced, `launch/snapedit-demo-16x9.mp4`, is "very good" per the founder, and this promo is its upgrade.

---

## 1. What to deliver

| File | Spec |
|---|---|
| `launch/snapedit-promo-60s-16x9.mp4` | 1920×1080, **exactly 60.0s**, 30fps (1800 frames) or 60fps (3600 frames), H.264 + AAC |
| `launch/snapedit-promo-60s-9x16.mp4` | 1080×1920 version of the same film (the founder wants every motion design in both formats) |

Sound: **one music track for the whole film**, a **crisp male voiceover from AI33 Pro**, and the founder's own sound effects on every UI action. **Do not use vidIQ voices.** The founder said no explicitly.

---

## 2. Assets and where they live

### Music: on the Mac
- Folder: **`FREE MUSIC FROM MIXKIT AND PIXABAY`**. The founder also mentioned a **SubSound** music folder under Videos. Ask which track if it isn't obvious. Use **one track throughout** ("like we did in the drive video").
- Duck it under the voice: about −16 dB under speech, back up in the gaps, with a gentle swell on the logo reveal and the outro.

### Voice: AI33 Pro, crisp male
- The founder has an AI33 Pro account and thinks the API key is somewhere in the **`STILL BECOMING FILMS`** folder. Ask the founder to point at it or paste it into an env var. **Never print the key, commit it or write it into a file in the repo.** Read it from an environment variable at call time.
- Pick a **crisp, calm male** voice (an Apple-keynote feel: unhurried, warm, precise). Generate 2–3 short samples of line 1 and let the founder choose before rendering the full script.
- Generate **one audio file per line** (section 4), so each line can be placed exactly on its scene.

### Sound effects: on the Mac and in Google Drive
The same library is in the founder's Drive folder (`https://drive.google.com/drive/folders/149yF5QhD_EO9GmQ_ANlePOmjzlEUHW1H`) and on the Mac under the free sound effects folder (`Clicks`, `Whoosh`, `Notification`, `Text`, …). Suggested picks, by file name:

| Moment | File |
|---|---|
| Every UI click | `floraphonic-minimal-pop-click-ui-3-198303.mp3` (soft) or `soundshelfstudio-ui-click-deep-512211.mp3` (deeper) |
| Camera moves / scene changes | `mixkit-fast-small-sweep-transition-166.wav`, `ksjsbwuil-whoosh3-481204 2.mp3` |
| Window rising into frame | `soundreality-whoosh-end-384629.mp3` |
| Strike-through and "Just a snap." (0:03.2) | `Text hit .mp3`, plus `211772_Short, Deep, Dry_cut(0002-0003).mp3` for weight |
| Logo reveal riser (0:04–0:05) | `creatorshome-sharp-riser-327342.mp3` or `riser metallic.mp3` |
| Typing notes | `Typing fast .mp3` / `text typing 2.mp3` (trim to the typing frames) |
| Captions landing / toast pops | `Reveal pop.mp3`, `universfield-bubble-pop-05-323639.mp3` |
| Silence counter dropping (15.1s → 10.1s) | `Phil Michalski - UI - Glitchy Counter.wav` |
| "Claude finished 3 notes" | `universfield-new-notification-012-363675.mp3` or `son_duquotidient-message-envoye-iphone-apple-391098.mp3` |
| Export done | `CAMERA FLASH SFX 2.mp4` (audio only) or `Clinking Chimes Notification.wav`, used quietly |

Keep SFX subtle (around −18 to −24 LUFS short-term). They should feel tactile, not cartoonish. Don't use the Vine Boom.

### Wallpapers: `wallpapers/` (small source files, 735 px wide)
| File | Use |
|---|---|
| `sky-halftone.jpg` (blue halftone clouds) | **Scenes 1–2**, the hook and logo: airy and calm, the "fresh start" |
| `glass-green.jpg` (green fluted glass, soft flowers) | **Scenes 3–5**, the desktop wallpaper behind the app window while it works |
| `glass-ember.jpg` (red/orange fluted glass) | **Scenes 6–8**, the Claude payoff and outro: warm, "it's done", and it echoes the warmer caption colour Claude applies |

They're low resolution, so **use them soft**: upscale with Lanczos, add a light Gaussian blur (8–20 px at 1080p), and give them a slow parallax drift (scale 1.04 → 1.08 over a scene). Cross-dissolve between wallpapers on scene changes (about 600ms). The cream app window floats over them like a Mac window over a desktop: rounded corners, layered soft shadow, and the 3D tilt from SPEC §2D. Headlines that sit on a wallpaper need ≥4.5:1 contrast. Use white text plus a soft dark scrim on the ember and green images, and ink text on the sky.

---

## 3. Story: the founder's brief for the script

Apple-promo voice. Open with a **relatable creator problem**: rendering again and again is slow; every render means waiting, fans spinning and gigabytes written to your Mac's disk. Then SnapEdit fixes it: **see every change before you render, then render once.** It should feel natural and real, not like a sales pitch. Keep claims honest: say "gigabytes written to your drive" (true) and **not** "renders damage your SSD".

## 4. Voiceover script (≈130 words, timed to SPEC §3)

| Start | Line | Picture (SPEC scene) |
|---|---|---|
| 0:00.3 | Every creator knows the loop. Edit. Render. Wait. Find one tiny mistake… and render it all again. | S1 hook: "Editing a reel shouldn't take all night." → strike → **"Just a snap."** |
| 0:05.2 | Hours of exports. Fans spinning. Gigabytes written to your drive, every single time. | S2: logo rises out of the blur over the sky wallpaper |
| 0:08.2 | Meet SnapEdit. The reel editor that works with Claude. | S2 lockup → window rises in 3D |
| 0:10.8 | It runs right in your browser. Nothing to install. Nothing to upload. | S3 welcome modal → Try the sample |
| 0:14.6 | Drop in your video, and see every frame before you ever hit render. | S3 full workspace, playhead moving |
| 0:18.3 | One click, and every word is captioned, timed to your voice. | S4 auto-captions → caption pills cascade |
| 0:24.2 | Watch them light up as you speak. | S4 preview, karaoke highlight |
| 0:28.3 | Awkward pauses? Gone. And your captions stay perfectly in sync. | S5 remove silences, gaps collapse |
| 0:36.3 | When something's off, just leave a note, right on the moment. | S6 typing three notes |
| 0:41.4 | Send them all to Claude, on any plan. | S6 Edit with Claude modal |
| 0:44.2 | Claude makes the changes. You watch them happen, live. | S6 ticks → **push into the preview: warmer captions, bouncing logo** |
| 0:49.3 | Then render once. Just once. | S7 export → progress → done |
| 0:55.4 | SnapEdit. Edit reels in your browser. Free, and private. | S8 outro lockup + URL pill |

If a line runs long in the chosen voice, nudge the scene timing (keep the 60.0s total) rather than speeding up the voice.

---

## 5. What exists and how it works

```
films/launch/launch.js        motion-design film (hook, logo, end card); one script lays out for any canvas size
films/launch-landscape|vertical/film.html   16:9 / 9:16 shells
render.js                     node render.js <film> [--from s] [--to s] --out x.mp4   (Playwright + ffmpeg, frame-exact)
launch/demo/capture.js        drives the REAL app at 2x with Playwright, frame by frame; logs cursor, clicks and
                              named markers {frame, element rect, label}; writes frames/*.jpg + timeline.json
launch/demo/compose.py        camera pass (Pillow): spring camera toward each marker's rect, push-in, cursor and
                              click ripples, labels, rounded window on cream; modes: land | vert
launch/demo/build.sh          capture → compose (both) → intro/outro from the launch film → soundtrack → xfade cut
                              RESUME=1 launch/demo/build.sh <workDir> skips recording and the camera pass
```

Key facts:
- The app runs from `npm start` (zero dependencies). `capture.js` expects it on `PORT` (default 7811) with `SNAPEDIT_DIR` pointing at a scratch folder, so live sync works when the script edits `projects/sample/project.json`.
- **Auto-captions in the capture are stubbed**: `capture.js` routes `captions-worker.js` to a stand-in that returns the sample's real word timings. On the Mac with internet you could let real Whisper run instead, but the stub is deterministic and gives identical captions.
- The sample clip is `public/samples/demo.{mp4,webm}`. Playwright's bundled Chromium can't decode H.264, so the app picks the WebM version automatically.
- **Lessons learned:** (1) In `build.sh`, `wait` must name the compose PID; a bare `wait` also waits on the background server forever (now fixed). (2) **Never edit `build.sh` while it's running.** Bash reads scripts as it goes, and an edit corrupts the run.

## 6. What to change for the 60s promo (mapping SPEC to code)

1. **Intro copy bug (SPEC §1.1):** in `films/launch/launch.js` → `sceneHook`. Strike through "shouldn't take all night." and replace the whole line with **"Just a snap."** (yellow `#FFD426` pill, micro-bounce). The sentence must never read "shouldn't take a snap".
2. **Logo (SPEC §1.2, S2):** remove the black circle wipe in `sceneLogo`. Do a depth-of-field reveal instead (blur 16→0 px, scale 0.85→1, specular sweep across the icon). The tagline needs high contrast, and the lockup must be **fully cleared** before the window rises. Canvas 2D supports `ctx.filter = 'blur(16px)'` in Chromium, so use it for the optical text entrances (blur 14→0, translateY 24→0, 40ms word stagger).
3. **Predictive camera (SPEC §1.3, §2B), the big one:** in `compose.py` the camera targets a marker's rect starting at the marker's frame. That's why modals opened half off-screen while the camera was still zoomed on the button. Fix it:
   - In `capture.js`, record each modal's rect **as soon as it opens** (`mark()` right after the click), and add a `lead` (in frames) to markers that open centred modals.
   - In `compose.py`, start moving toward a marker `lead` frames (5–6 at 30fps, i.e. 150–200ms) **before** its frame, and fit the camera to the **modal's** rect, so it lands centred.
   - Retune the spring to the spec: mass 0.8, stiffness 180, damping 24, which settles in about 350–550ms. The current `K = 0.022` per frame is far too floaty. Convert with a per-frame integration at dt = 1/fps.
4. **Zero idle (SPEC §1.4, §2E):** no frame static for more than 0.8s. Keep the push-in drift running (1.00 → 1.025), and during reading beats nudge the playhead (`ArrowRight` steps in `capture.js`) so the timeline is always alive. Trim the long `hold()`s.
5. **Payoff (SPEC §1.5):** after "Claude finished 3 notes", push the camera into the preview canvas and **play 2–3s** (`play()` in capture). The live-sync edit already turns the highlight orange (`hlColor` → `#ff9f0a`). Also make "make the logo bounce more" visible: give the sample's `title` text an animated `pop` with a bigger size, or add a short bounce in the same live-sync write.
6. **3D glass stage (SPEC §2D):** in `compose.py`, after cropping, apply a perspective warp to the window (Pillow `Image.transform(..., Image.PERSPECTIVE, coeffs)`). Use rotateX 0–3° and rotateY ±3°, driven by camera pan velocity, plus 8° → 0° on the window's entrance. Add a layered shadow (two blurs) so the window separates from the wallpaper.
7. **Wallpapers:** replace the flat cream `bg` in `compose.py` with the wallpaper of the current scene (section 2), with drift and crossfades.
8. **Cursor (SPEC §2A):** move along quadratic Bézier arcs instead of straight lines (`move()` in `capture.js`), with click compression 1.0 → 0.85 → 1.0 over 120ms (`compose.py` already shrinks the cursor while `down`; make it follow that curve).
9. **Modals:** scale 0.94 → 1 with fade over 220–280ms. The app's own `<dialog>` has no open animation. Add a small CSS `@keyframes` to `.dialog[open]` in `public/app.css`. It's a nice product polish anyway, and it's a real change to the app, so commit it.
10. **Timing:** lay scenes out to the SPEC §3 timestamps and the voice lines in section 4. Total exactly 60.0s.
11. **Audio mix** (extend `build.sh` or add a `mix.py`): music bed (one track, ducked under the voice), AI33 Pro lines placed at their start times, SFX on every `click` frame from `demo-*.mp4.json` plus the named moments in section 2, and a loudness target of about −14 LUFS integrated for social. Use ffmpeg `loudnorm`, `sidechaincompress` for ducking, and `adelay` + `amix` for placement.
12. **9:16:** the same pipeline with `compose.py vert` (tighter crops, big headlines on top). Check that no modal is clipped in vertical either.

**Definition of done:** both MP4s are exactly 60.0s; no modal is ever cut off; nothing sits still for more than 0.8s; the hook reads correctly; the logo never bleeds into the app scenes; the warmer captions and logo bounce are visibly shown after Claude finishes; one music track, the AI33 Pro voice and the founder's SFX are all in sync. Then send both files to the founder for review **before** posting.

## 7. Posting

Copy lives in [`../LAUNCH.md`](../LAUNCH.md). The founder's post style: personal, first-person and reflective. Open with a personal admission, bring in a quote with its historical context, and end with a short, punchy call to action. Never use "Not the smartest. Not the most funded."-style contrast lines. Live site: https://hizzypm.github.io/snapedit/ (Pages publishes from `main` → `gh-pages` automatically).
