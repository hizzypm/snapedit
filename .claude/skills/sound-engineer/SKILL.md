---
name: sound-engineer
description: The sound half of motion-studio. Generates music (Suno), sound effects (ElevenLabs SFX v3) and voiceover (TTS v3) through Ai33pro, cuts the music so the drop lands on the reveal, spots SFX from the film's cues, mixes with ducking to -14 LUFS and judges the result. Use for any music, SFX, voice or mix work on a video.
---

# Sound engineer

All audio comes from **Ai33pro** (`scripts/ai33.py`) or from files the user supplies (their
songs, their recorded voice, their Drive). No code-synthesized music or SFX.

The API key is injected by the session's network proxy for `api.ai33.pro`; files download from
`cdn.ai33.pro` and `cdn1/cdn2.suno.ai` (all allowed in the environment). Never print the key.

## Tools (all in `scripts/`)
| Script | Job |
|---|---|
| `ai33.py credits` | balance (check once per session) |
| `ai33.py music out.mp3 --tags "..." --title X` | Suno song, 2 takes (`out.mp3`, `out_b.mp3`), ≈ 3,600 credits |
| `ai33.py sfx out.mp3 --text "..." --seconds 1` | one SFX, 60 credits/s |
| `ai33.py sfxkit <dir> [--only a,b]` | the house kit: 18 cue types × 3 takes (incl. the soft/glass palette: droplet, swell, chime, thud, sparkle). Reuse it! |
| `ai33.py voices --provider elevenlabs --search ...` | find a voice id (`elevenlabs_...`) |
| `ai33.py tts out.mp3 --voice <id> --text "..." --srt` | voiceover + SRT timings for captions |
| `ai33.py fetch <task_id> out.mp3` | re-download a finished job, no new charge |
| `analyze_audio.py file [--cuts]` | loudness, tempo, hits, energy curve, cut sync |
| `sound_map.py ref.mp4 -o dir` | map every SFX in a reference (tick, click, pop, droplet, whoosh, impact, chime) against what moves on screen; writes `events.json` + timeline PNGs |
| `pick_section.py song.mp3 --drop-at T --length L` | tempo + in-point so the first big drop lands at T |
| `spot.py video.cues.json --sfx kit --music song.mp3 --music-in X [--vo vo.mp3]` | cue sheet |
| `mix.py sound.json -o mix.wav --mux video.mp4 final.mp4` | mix, duck, -14 LUFS, mux |
| `judge.py final.mp4 --sheet sound.json --grid grid.json --kind hype\|explainer\|film` | the review |

Keep the SFX kit and generated songs in a persistent place (ask the user for a Drive folder or
keep `work/audio/` locally), so the same kit is reused across videos and credits are not spent twice.

## Music
- **Hype intro**: Suno custom mode with tags like `energetic electro pop, tech launch, punchy
  drums, big synth drop, 124 bpm, instrumental, no vocals`. Then
  `pick_section.py --drop-at <film's B(4)> --length <film duration>` and give the film the
  reported BPM so its bars match the song (`B(n) = n * 4 * 60 / bpm`).
- **Explainer bed**: `lofi / soft electronic, warm keys, light drums, 90 bpm, instrumental,
  no vocals, calm, background music`. Start it from a quiet bar; it ducks under the voice.
- **The user's popular song**: analyze it with `pick_section.py` exactly like a Suno track.

## Voice
1. Write for the ear (director's script). 2. `ai33.py tts ... --srt`. 3. The SRT gives sentence
times: the film's beats follow the sentences (a visual change at each new idea), captions use
the same timings. 4. Leave 0.3 s of air before the first word.

## Placement (read `references/sound-placement.md`)
The user's standard is the glass reference: every move makes a quiet sound, one tick per counter
change, one click per typed letter (same schedule as the picture), rising water blips for glass,
chime on completion, soft thuds for UI, all on the grid. Applies to every style.

## Mix rules (the habits that make it sound pro)
- Master to **-14 LUFS integrated, true peak ≤ -1 dBTP** (X/YouTube).
- Voice sits **≥ 12 dB over the bed** while speaking (music ducks 10 dB, SFX duck 4 dB).
- Every hard cut and every big move gets a sound; whoosh **peaks** on the cut, risers **end** on
  the hit, hits **start** on it (`spot.py` measures every file to do this).
- Density: hype 6–22 SFX per 10 s; explainer 2–10; product film 3–14. Busy is cheap.
- Never the same sample twice in a row; rotate the 3 takes.
- UI sounds quiet (-14 to -19 dB), whooshes mid (-11), impacts/logo loudest (-7 to -8).
- The ending rings out or fades; never chop a tail.

## The gate
`judge.py` must say **SHIP IT** (score ≥ 85, no FAIL). If not, fix what it lists (gain trims in
sound.json, a missing cue in the film, the music in-point) and re-mix. Report the score line.
