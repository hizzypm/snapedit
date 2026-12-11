#!/usr/bin/env python3
"""Spotting session: turn the film's cues into a cue sheet (sound.json) the mixer can play.

  python3 spot.py film.cues.json --sfx <sfx_dir> --music beat.wav [--vo vo.mp3 --vo-start 0.4] -o sound.json

film.cues.json is written by `node render.js <film>` (window.cues + window.music + duration).
Rules applied (the sound engineer's habits):
  * Whooshes and swooshes are placed so their PEAK lands on the cue, not their start.
  * Risers END on the cue (they lead into a hit).
  * Variants rotate so the same sample never plays twice in a row.
  * Minimum 0.12 s between non-typing SFX; extras are dropped (busy = cheap).
  * Gains per type keep SFX under the music and voice, never on top of them.
"""
import argparse, json, os, wave

# type: (gain dB, anchor) anchor = 'start' | 'peak' (fraction of length) | 'end'
RULES = {
    'whoosh': (-11, ('peak', .55)), 'swoosh': (-13, ('peak', .45)), 'riser': (-12, ('end', 1)),
    'impact': (-8, ('start', 0)), 'boom': (-9, ('start', 0)), 'click': (-14, ('start', 0)),
    'pop': (-14, ('start', 0)), 'tick': (-18, ('start', 0)), 'type': (-19, ('start', 0)),
    'glitch': (-15, ('start', 0)), 'shimmer': (-16, ('start', 0)), 'drop': (-10, ('start', 0)),
    'logo': (-7, ('start', 0)),
}

def wav_len(p):
    with wave.open(p) as w: return w.getnframes() / w.getframerate()

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cues'); ap.add_argument('--sfx', required=True); ap.add_argument('--music')
    ap.add_argument('--music-gain', type=float, default=-4); ap.add_argument('--music-in', type=float, default=0)
    ap.add_argument('--vo'); ap.add_argument('--vo-start', type=float, default=0.3)
    ap.add_argument('--video'); ap.add_argument('-o', '--out', default='sound.json')
    ap.add_argument('--sfx-gain', type=float, default=0, help='trim all SFX by this many dB')
    a = ap.parse_args()
    film = json.load(open(a.cues))
    cues = sorted(film.get('cues', []), key=lambda c: c['t'])
    used, last_t, sfx = {}, -9, []
    for c in cues:
        typ = c['type']
        if typ not in RULES: print('skip unknown cue type', typ); continue
        if typ not in ('type', 'tick') and c['t'] - last_t < .12: continue
        n = used.get(typ, 0); used[typ] = n + 1
        path = os.path.join(a.sfx, f"{typ}_{c.get('variant', n % 3)}.wav")
        if not os.path.exists(path): print('missing', path); continue
        gain, (anchor, frac) = RULES[typ]
        L = wav_len(path)
        start = c['t'] - (L * frac if anchor in ('peak', 'end') else 0)
        sfx.append({'t': round(max(0, start), 3), 'cue': c['t'], 'type': typ, 'src': os.path.abspath(path),
                    'gain_db': round(gain + c.get('gain', 0) + a.sfx_gain, 1), 'pan': c.get('pan', 0)})
        if typ not in ('type', 'tick'): last_t = c['t']
    sheet = {'duration': film.get('duration'), 'target_lufs': -14, 'true_peak': -1, 'sfx': sfx}
    if a.video: sheet['video'] = os.path.abspath(a.video)
    if a.music:
        sheet['music'] = {'src': os.path.abspath(a.music), 'start': 0, 'in': a.music_in, 'gain_db': a.music_gain,
                          'fade_in': 0.05, 'fade_out': 1.2, 'duck_db': 10}
    if a.vo:
        sheet['vo'] = {'src': os.path.abspath(a.vo), 'start': a.vo_start, 'gain_db': 0}
    json.dump(sheet, open(a.out, 'w'), indent=1)
    print(f"{len(sfx)} SFX spotted from {len(cues)} cues → {a.out}")

if __name__ == '__main__':
    main()
