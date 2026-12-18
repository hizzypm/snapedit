#!/usr/bin/env python3
"""Spotting session: turn the film's cues into a cue sheet (sound.json) the mixer can play.

  python3 spot.py film.cues.json --sfx <sfx_dir> --music beat.wav [--vo vo.mp3 --vo-start 0.4] -o sound.json

film.cues.json is written by `node render.js <film>` (window.cues + window.music + duration).
Rules applied (the sound engineer's habits):
  * Every file is measured: leading silence is skipped, whoosh PEAKS land on the cue,
    risers END on it, hits START on it.
  * Risers END on the cue (they lead into a hit).
  * Variants rotate so the same sample never plays twice in a row.
  * Minimum 0.12 s between non-typing SFX; extras are dropped (busy = cheap).
  * Gains per type keep SFX under the music and voice, never on top of them.
"""
import argparse, json, os, random

# type: (gain dB, anchor) anchor = 'start' | 'peak' (fraction of length) | 'end'
RNG, LAST = {}, {}
ALIAS = {'impact': 'boom', 'boom': 'impact', 'swoosh': 'whoosh', 'whoosh': 'swoosh', 'thud': 'boom'}
RULES = {
    'whoosh': (-11, ('peak', 0)), 'swoosh': (-13, ('peak', 0)), 'riser': (-12, ('end', 0)),
    'impact': (-8, ('start', 0)), 'boom': (-9, ('start', 0)), 'click': (-14, ('start', 0)),
    'pop': (-14, ('start', 0)), 'tick': (-18, ('start', 0)), 'type': (-19, ('start', 0)),
    'glitch': (-15, ('start', 0)), 'shimmer': (-16, ('start', 0)), 'drop': (-10, ('start', 0)),
    'logo': (-7, ('start', 0)),
    'droplet': (-15, ('start', 0)), 'swell': (-15, ('start', 0)), 'chime': (-16, ('start', 0)),
    'thud': (-14, ('start', 0)), 'sparkle': (-17, ('start', 0)),
    # from the user's Drive library (drive_kit.py)
    'ratchet': (-17, ('start', 0)), 'notify': (-14, ('start', 0)), 'send': (-14, ('start', 0)),
    'texthit': (-11, ('peak', 0)), 'flash': (-13, ('start', 0)), 'count': (-17, ('start', 0)),
}

_shape = {}
def shape(p):
    """Measure a sound: (onset, peak, end) in seconds. Generated SFX often start with silence
    and peak anywhere, so timing comes from the file, not from assumptions."""
    if p in _shape: return _shape[p]
    import subprocess, numpy as np
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-ac', '1', '-ar', '22050', '-f', 'f32le', '-'], capture_output=True).stdout
    y = np.abs(np.frombuffer(raw, dtype=np.float32))
    hop = 220; env = y[:len(y) // hop * hop].reshape(-1, hop).max(axis=1) if len(y) >= hop else np.array([0.0])
    pk = env.max() + 1e-9; loud = np.where(env > pk * 0.1)[0]
    r = (loud[0] * hop / 22050, int(env.argmax()) * hop / 22050, loud[-1] * hop / 22050) if len(loud) else (0, 0, len(y) / 22050)
    _shape[p] = r
    return r

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cues'); ap.add_argument('--sfx', required=True, action='append',
                    help='kit folder; repeat it: the first folder that has a type wins (user Drive kit, then Ai33pro kit)'); ap.add_argument('--music')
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
        # the first kit with 3+ takes of this type wins; with fewer, the kits' takes are pooled
        # (so a single Drive sound never repeats back to back)
        takes = []
        for kdir in a.sfx:
            here = [os.path.join(kdir, f) for f in sorted(os.listdir(kdir)) if f.startswith(typ + '_') and f.rsplit('.', 1)[-1] in ('mp3', 'wav')]
            takes += here
            if len(here) >= 3 and len(takes) == len(here): break
        if not takes and typ in ALIAS:   # e.g. no 'impact' takes: use the kit's 'boom'
            for kdir in a.sfx:
                takes += [os.path.join(kdir, f) for f in sorted(os.listdir(kdir)) if f.startswith(ALIAS[typ] + '_') and f.rsplit('.', 1)[-1] in ('mp3', 'wav')]
        if not takes: print('missing SFX for', typ, '→ make it: ai33.py sfxkit', a.sfx[-1], '--only', typ); continue
        # typing/ticks: a seeded random take, never the same one twice in a row, so 30 letters or
        # a counter never sound like a loop (the old (n*7+3) stride stuck on one take when a kit had 7).
        # Everything else cycles through every take in order, so all of the user's sounds get played.
        if 'variant' in c: k = c['variant']
        elif typ in ('type', 'tick'):
            r = RNG.setdefault(typ, random.Random(sum(map(ord, typ)) * 7919))
            k = r.randrange(len(takes))
            if len(takes) > 1 and k == LAST.get(typ): k = (k + 1 + r.randrange(len(takes) - 1)) % len(takes)
            LAST[typ] = k
        else: k = n
        path = takes[k % len(takes)]
        gain, (anchor, frac) = RULES[typ]
        onset, peak, end = shape(path)
        start = c['t'] - {'peak': peak, 'end': end, 'start': onset}[anchor]
        sfx.append({'t': round(max(0, start), 3), 'cue': c['t'], 'type': typ, 'src': os.path.abspath(path),
                    'gain_db': round(gain + c.get('gain', 0) + a.sfx_gain, 1), 'pan': c.get('pan', 0)})
        if c.get('dur'): sfx[-1]['dur'] = c['dur']          # beds (count): cut to the action's length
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
