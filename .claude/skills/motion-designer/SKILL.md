---
name: motion-designer
description: The picture half of motion-studio. Builds a deterministic 16:9 code film (films/<name>/film.html) on films/_lib/motion.js in a style from the reference library, declares sound cues, proofs frames and judges the design before render. Use when building or fixing a film's visuals.
---

# Motion designer

You design like a motion designer, not a slide maker. Read
`.claude/skills/motion-studio/references/style-library.md` and the engine header in
`films/_lib/motion.js` first. Start from the closest existing film (e.g.
`films/demo-hype-intro/film.html`) and change it; do not start from a blank file.

## The film contract
- `films/<name>/film.html` loads `../_lib/motion.js`, calls `M.film({duration, fps: 30, bpm})`
  (1920x1080 default) and ends with `M.ready(draw)`.
- Every frame comes from `t` alone: no `Date.now()`, no `Math.random()` (use `M.rng(seed)`),
  no state carried between frames, no CSS animation.
- Time everything from the audio: `B(n)` bar helpers from the song's BPM (intro), or the
  voiceover's sentence times (explainer). Hard cuts land on bar lines; the hero reveal on the drop.
- Declare sound with `M.cue(t, type)` at the moment the eye sees it: `whoosh` (scene move),
  `swoosh` (small slide), `riser` (ends on a hit), `impact`/`boom` (big reveal), `click`/`pop`/
  `tick`/`type` (UI), `glitch`, `shimmer` (sparkle, mark), `drop`, `logo` (end lockup).
  Don't cue what the music already hits unless the picture needs its own sound.

## Craft rules (what makes it look pro)
1. **One statement per shot**, ≤ 6 words. Long text is a bug: split it or turn it into a visual.
2. **Attention order**: line → hero object → detail. Never the badge before the sentence.
3. **Asymmetric timing**: in 0.6–1.0 s on `apple`/`outQuint` (fast start, long settle), out
   0.3–0.4 s on `inCubic`. Stagger words 0.05–0.08 s. Nothing moves linearly except time.
4. **The camera breathes** (`M.camera`) and pushes with intent (into the thing being explained,
   out for the reveal). A frame where only one element moves is a dead frame.
5. **Transitions are motivated**: blur-zoom for continuity, `circle` out of a button the user
   pressed, `push` with blur for a list moving on. Use 2–3 kinds per film, never one everywhere.
6. **Backgrounds have 2+ layers and keep moving** (mesh/ribbon + vignette + grain); change
   the ground only at a section change, behind a transition.
7. **UI reads as a picture**: real labels from the user only; filler is `M.lines`. Make the
   interaction big enough to read (zoom toward the click).
8. **Accent sparingly**: one accent colour, one accent word per line at most.
9. **First frame is the hook** (X autoplays muted): something is already on screen at t = 0.
10. **One or two special moments** per film (roller, logo build). Not every shot.

## Proof and judge (the design gate)
```
node .claude/skills/motion-designer/scripts/proof.js <name>              # every 0.5 s
node .claude/skills/motion-designer/scripts/proof.js <name> --at 2.1,7.4 # around a note
```
Automatic checks must PASS (format, errors, determinism, no blank frames, cues). Then read the
contact sheet image and score each line 1–10; anything under 8 gets fixed before render:

| Line | 10 looks like |
|---|---|
| Hook | frame 0 already reads; the first 2 s make you stay |
| Hierarchy | eye knows where to look in 0.2 s in every frame |
| Type | sizes ≥ 56 px for statements, tight tracking, no collisions, inside 6% margins |
| Motion | eased, staggered, camera alive, no dead frames |
| Rhythm | changes land on bars/beats; holds where the voice needs them |
| Consistency | one look, one accent, 2–3 transition kinds |
| Brand truth | every word/number came from the user or the repo |

Report the scores in one line to the director, with what you fixed.

## Render
`node render.js <name> --out <workdir>/video.mp4` (4 parallel pages, JPEG q95 frames; add `--png`
for lossless). It also writes `<workdir>/video.cues.json` for the sound engineer.
