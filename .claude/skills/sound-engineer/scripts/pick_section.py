#!/usr/bin/env python3
"""Find the part of a song to use, and the beat grid to cut the film on.

  python3 pick_section.py song.mp3 --drop-at 7.74 --length 16.4 [-o section.json]

Finds the song's tempo and beat phase, scores every bar line for "drop-ness" (energy jump vs
the two bars before it), and picks the in-point so the strongest drop lands exactly at the
film's --drop-at second (the hero reveal). Prints the in-point plus the beat grid inside the
excerpt, so the film can be retimed to the song: set the film's BPM to `bpm` and offset its
bars by `first_downbeat`.
"""
import argparse, json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from analyze_audio import decode, spectral_flux, SR, HOP

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('song'); ap.add_argument('--drop-at', type=float, required=True)
    ap.add_argument('--length', type=float, required=True); ap.add_argument('-o', '--out')
    a = ap.parse_args()
    y = decode(a.song); dur = len(y) / SR
    flux, rms, _ = spectral_flux(y)
    fps = SR / HOP
    f = flux - flux.mean()
    ac = np.correlate(f, f, 'full')[len(f) - 1:]
    # Comb score: a true tempo repeats at 1, 2 and 4 beats (the bar). Scoring the single best lag
    # alone locks onto syncopation (e.g. 161.5 for a 120 BPM song: a dotted-eighth pattern).
    def at(L):
        i = int(L); fr = L - i
        return ac[i] * (1 - fr) + ac[i + 1] * fr if i + 1 < len(ac) else 0
    cands = np.arange(75, 175, 0.05)
    score = [at(fps * 60 / b) + .7 * at(2 * fps * 60 / b) + .5 * at(4 * fps * 60 / b) for b in cands]
    bpm = float(cands[int(np.argmax(score))])
    if bpm < 90: bpm *= 2
    # fine pass: the tempo whose beat grid, at its best phase, lands on the most onset energy
    # across the whole song (small tempo errors add up over minutes, so this is precise to ~0.05)
    def grid(b):
        per = 60 / b; offs = np.arange(0, per, 1 / fps); n = np.arange(0, dur - per, per)
        return max(flux[np.clip(((o + n) * fps).astype(int), 0, len(flux) - 1)].sum() for o in offs)
    fine = np.arange(bpm - 2.5, bpm + 2.5, 0.05)
    bpm = float(fine[int(np.argmax([grid(b) for b in fine]))])
    period = 60 / bpm
    # beat phase: offset whose comb of beats collects the most onset energy
    offs = np.arange(0, period, 1 / fps)
    score = [flux[np.clip(((o + np.arange(0, dur, period)) * fps).astype(int), 0, len(flux) - 1)].sum() for o in offs]
    phase = offs[int(np.argmax(score))]
    beats = np.arange(phase, dur, period)
    db = 20 * np.log10(rms + 1e-9)
    def energy(t0, t1):
        i0, i1 = int(t0 * fps), max(int(t0 * fps) + 1, int(t1 * fps))
        return db[i0:i1].mean()
    bar = 4 * period
    best = None
    for b in beats[::1]:
        t = b
        if t < a.drop_at or t + (a.length - a.drop_at) > dur: continue
        jump = energy(t, t + bar) - energy(t - 2 * bar, t)
        lvl = energy(t, t + bar)
        s = jump + 0.15 * lvl
        if t > 0.8 * dur: s -= 4          # endings and outros are not drops
        s -= 0.004 * t                    # tie-break toward the first big drop
        if best is None or s > best[0]: best = (s, t, jump)
    if best is None:
        sys.exit('song is too short for that length/drop')
    _, drop_song, jump = best
    in_pt = drop_song - a.drop_at
    grid = [round(b - in_pt, 3) for b in beats if in_pt <= b <= in_pt + a.length]
    # downbeat = the drop's bar line, projected back into the excerpt
    first_db = round((a.drop_at) % bar, 3)
    out = {'song': os.path.abspath(a.song), 'bpm': round(bpm, 2), 'beat': round(period, 4), 'bar': round(bar, 4),
           'in': round(in_pt, 3), 'drop_in_song': round(drop_song, 3), 'drop_at': a.drop_at, 'drop_jump_db': round(float(jump), 1),
           'first_downbeat': first_db, 'beats': grid}
    if a.out: json.dump(out, open(a.out, 'w'), indent=1)
    print(json.dumps({k: v for k, v in out.items() if k != 'beats'}, indent=1))

if __name__ == '__main__':
    main()
