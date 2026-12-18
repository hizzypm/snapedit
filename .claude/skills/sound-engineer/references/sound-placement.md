# Sound placement: how a pro piece spots its effects

Measured with `sound_map.py` on the user's glass reference (102 s, "Sunflower" mail app), which
the user named as the standard for sound design. These rules apply to **every** video, glassy or
not. Run `sound_map.py ref.mp4 -o dir` on any new reference to measure it the same way.

## The rules
1. **Everything that moves makes a sound, quietly.** Counters tick, letters click, glass blips,
   cards swish, items thud. The SFX bus is busy but low (UI sounds -15 to -19 dB under the music).
2. **One tick per change.** A counter ticks once per digit change, not on a timer: as the count
   speeds up the ticks speed up with it (in the ref the ticks land 0–60 ms from the digit change).
   In the film: `M.countSchedule(from, to, at, dur)` gives the change times; cue a `tick` on each
   (thin to ≥ 60 ms apart).
3. **One click per keystroke, humanised.** Typing is ~9 keys/s with uneven gaps, longer after
   spaces and punctuation, and the sound matches each letter appearing. In the film:
   `const s = M.typingSchedule(text, at, cps, seed)`, draw with `M.typed(text, {schedule: s})`,
   cue with `M.cueTyping(text, s)`. Same schedule = exact sync.
4. **Whooshes sit on the motion start** (median +11 ms), not after it; falling pitch when things
   dissolve away, rising when things arrive.
5. **Glass and water = rising "bloop".** Glass pills appearing, an orb rolling, a bubble: a
   short tonal blip that glides up (1.5–3 octaves). Cue type `droplet` (single) or `swell`
   (longer bloom for a big glass move).
6. **Pop on appear, chime on complete.** An icon popping in gets a `pop`; the sentence or step
   finishing gets a soft `chime` about a beat later.
7. **Soft thuds, not booms, for UI.** Checking an item or a card landing is a low muffled `thud`
   (~300 Hz), not a cinematic boom. Booms only for real reveals.
8. **It all sits on the grid.** Moves and their sounds land on a 0.5 s grid (120 BPM) for the
   whole piece, so even busy sections feel calm and intended. Build the film on `beat` steps.
9. **Clicks for touch.** Every on-screen press (send button, chip, cursor) gets a `click` exactly
   when it squashes.

## Cue types for the soft / glass palette
| Cue | Sound | Use |
|---|---|---|
| `tick` | tiny tick | counters, timers, list steps |
| `type` | keystroke | each typed letter (`M.cueTyping`) |
| `droplet` | rising water blip | glass appears, bubble, toggle |
| `swell` | airy tonal bloom | lens / big glass move, scene opening |
| `pop` | soft pop | icon or badge appears |
| `chime` | glass bell tap | line or task complete, end card |
| `thud` | soft low tap | item checked, card lands |
| `sparkle` | crystal tap | small highlight, star, cursor sparkle |
| `whoosh` / `swoosh` | air | transitions, dissolves, slides |

All come from Ai33pro (`ai33.py sfxkit <dir> --only droplet,swell,chime,thud,sparkle`), never from code.

## Brand sizzle (ref: Polymarket sizzle, 8.2 s) — see style S
- A click on every hard cut, on the frame. Ticks on every roller step. 70–90 events per 10 s in the sizzle.
- Chop the music with the cuts: `"chop": [cut times], "chop_on": .6` in the sheet's music block (mix.py).
- Use every sound in the user's Drive folders across a film: each type cycles through all of its takes, so
  give a type at least as many cues as it has takes (7 clicks → 7+ click cues).
