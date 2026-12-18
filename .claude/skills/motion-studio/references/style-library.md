# Style library (from the user's 7 reference videos)

Take each reference's rhythm, energy and devices, never its brand (logo, product name, exact
palette of someone else's brand). Every look below is buildable with `films/_lib/motion.js`.

## A. Glow dark (AI tool / dev tool) — ref: orange-glow "Built with Claude" piece
- Black stage, one flowing light ribbon in the accent colour (`M.bg.ribbon`), vignette, grain.
- Type: white, sentence case, 500–650 weight, words rise out of blur (`M.text`, by word).
- Devices: dark prompt bar that types (`M.prompt dark`), code scrolling past with motion blur,
  a UI card that changes colour when the prompt says so, a glowing mark, sign-off line.
- Rhythm: slow and cinematic, ~80 BPM feel, continuous moves, no hard cuts.
- Sound: soft pads, airy whooshes on each move, keyboard ticks while typing, shimmer on the mark.

## B. Pastel product (consumer app) — ref: shopping app film
- Warm off-white with soft drifting colour blobs (`M.bg.mesh`), real UI on a phone (`M.phone`).
- Headline left, object right; accent word in brand colour ("Unbox the *moment*.").
- Devices: phone screens that live (search typing, map route drawing, status counting down),
  3D-ish object reveal, logo build at the end with a tagline.
- Rhythm: medium (~115 BPM), continuous camera, morphs instead of cuts.
- Sound: bright pop track, UI clicks/pops on every interaction, whoosh on each move, logo sting.

## C. Kinetic type + motion blur (productivity tool) — ref: workspace tool piece
- Pale grey-lavender ground, black type, heavy motion blur on every move.
- Devices: words swap in place, a phrase builds word by word, UI fragments fly through
  blurred, cursor clicks a primary button, app icon to close.
- Rhythm: fast (~90–100 BPM but 2–3 events per beat), almost no holds.
- Sound: tight beat, swooshes on every blur, clicks on cursor, a hit on the final logo.

## D. Dark/light flip with word roller (wallet-type feature list) — ref: wallet piece
- Alternates light grey and charcoal grounds at section changes; cards with real colour.
- Devices: icon opens into a device; feature list as a vertical word roller
  ("Cards → Keys → Tickets", `M.roller`) with matching objects flying in; icon + name lockup.
- Rhythm: fast, 140+ BPM, a change on almost every beat.
- Sound: energetic beat, a hit on each roller step, glossy whooshes on card fly-ins.

## E. Flat editorial illustration — ref: red/black "the mind" piece
- Paper-cream ground, black silhouettes, one red accent; left-aligned two-line statements with
  the key word in red ("The mind *thrives* in clarity.").
- Devices: shapes that grow (sun, plant, flame), objects that burst into geometric confetti,
  a door that opens to the next idea. One metaphor per beat.
- Rhythm: calm, cuts on bars every ~2 s, rising energy across the piece.
- Sound: gentle music building in loudness; organic SFX (pour, strike, pop).

## F. Sky + floating UI (agentic / creator tool) — ref: video-editor agent piece, Google-style piece
- Photographic sky or meadow (user image or AI image) behind floating UI: prompt card,
  laptop, dock of app icons, editor window.
- Devices: "Introducing X" title above a prompt card, a window travelling through the sky,
  chat bubbles ("Fix the volume of the sound effects"), "Just like that" ending, CTA line
  ("Comment X for the link").
- Rhythm: voice-led explainer; music bed under; cuts follow the sentences.
- Sound: voiceover leads, music ducked ~10 dB, subtle whooshes and clicks only.

## G. Hype cut (popular song intro) — ref: 5 s Google/Eleven piece
- Rapid alternation of 2–3 worlds (dark UI list ↔ sky ↔ white product row), one cut per beat
  or half-beat, text flashing letter by letter.
- Use only for the first 5–10 s intro on a known song; cut exactly on the song's beats.
- Sound: the song carries it; add only impacts on the big cuts.

## H. Glass (ONLY when the user asks for "glass" / "glassy") — ref: Sunflower mail app piece
Not a default: use it only when the user says glass/glassy. Everything else above stays the norm.
- Grounds: bright sky with soft drifting clouds (`M.bg.sky`), pastel pink-to-mint mesh
  (`M.bg.mesh`), and a dark contrast section for an "AI answer" moment.
- Glass: frosted panels that really blur and brighten what is behind them (`M.glass`): pills,
  prompt bars, notification cards, phone UI. Glass only reads as glass when something colourful
  moves behind it: glowing light orbs (`M.orbs`), big serif words, photos.
- Liquid lens: a glass orb that magnifies what it rolls over (`M.lens`), e.g. across a row of chips.
- Glass petals/flower as the brand mark (`M.glassFlower`).
- Type: big elegant serif (Instrument Serif, `fam: 'serif'`) for statements and counters
  ("214" → "3"); clean sans (Inter) inside UI.
- Devices: a countdown that drops to the few that matter; glass pills popping in one by one;
  "Ask me anything" glass prompt with humanised typing and a send press; "Thinking…" with a
  spinning flower; streamed answer; tilted floating cards; end line + store CTA.
- Rhythm: calm, every move on a 0.5 s grid (120 BPM).
- Sound: the full soft palette in `sound-engineer/references/sound-placement.md`: ticks per digit,
  a click per letter, rising water blips for glass, chimes on completion, soft thuds.
- Demo: `films/demo-glass/film.html`.

## S. Brand sizzle (DEFAULT for any brand / product / launch film) — ref: Polymarket brand sizzle (8.2 s)
The user's standard for brand films. Use it without being asked; they should never have to resend it.
- **Picture:** one anchor element locked dead-centre (the ref used the logo; we use a story element such
  as a price chip, never a brand's logo). Around it, hard cuts through many contexts: white, a colour
  flash, a nav pill row, a dark order-book/trade UI, a phone frame, a dock, a light chart, a chat, a card
  grid, a dark chart, a dark nav. The anchor pops (1.07 → 1) on every cut.
- **Rhythm:** cuts start fast and slow down: 8 cuts at 0.25 s (8th notes), then 0.5 s, then hold
  (ref: 15 cuts in 3.5 s). No wipes or blur transitions: `M.scenes(..., {handoff: .02, style: 'cut'})`.
- **Roller:** category words step vertically past the anchor, with a gap at the anchor and edge fade;
  steps slow down like a slot machine; one tick per step.
- **End:** rings pulse out from the anchor, the anchor shrinks away, the name resolves on black with a
  blue glow, then holds still at least 2 s.
- **Sound (measured with sound_map.py):** 88 events per 10 s in the sizzle; a click on every cut (median
  -9 ms, i.e. on the frame), ticks on every roller step, a few whooshes, droplets on the rings, a low boom
  tail under the name. **The music is chopped with the picture:** after each cut it plays about 60% of the
  gap and then drops out (sheet `music.chop` = cut times, `chop_on` 0.6). Content scenes between sizzles
  still get a sound on every move and a click on every cut.
- Film: `films/polymarket-concept/film.html` (sSizzle, sCards, sRoller, sRings).

## Measured sound of the references (analyze_audio.py)
| Ref | Loudness | Tempo | Events/s | Cuts on a hit |
|---|---|---|---|---|
| G hype cut | -8.5 LUFS | 123 | 4.2 | 1/1 |
| E editorial | -19 LUFS, builds +12 dB | 103 | 3.2 | 2/4 |
| B pastel product | -15 LUFS | ~118 | 1.7 | continuous |
| D wallet | -16 LUFS | 144 | 3.9 | 1/2 |
| F agent explainer | -23 LUFS (too quiet) | voice | 3.1 | 6/9 |
| C kinetic type | -14.5 LUFS | ~92 | 3.2 | continuous |
| A glow dark | -17.7 LUFS | ~81 | 2.9 | continuous |
| H glass | -14.0 LUFS | 120 (0.5 s grid) | ~3.6 (busy, quiet UI layer) | moves, not cuts |

Lessons: hype pieces put an event on nearly every beat; explainers keep SFX sparse and let
the voice lead; several refs are under-loud — we always master to -14 LUFS.
