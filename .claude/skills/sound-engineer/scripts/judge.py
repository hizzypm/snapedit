#!/usr/bin/env python3
"""The sound engineer's review. Scores a finished video's sound and lists what to fix.

  python3 judge.py final.mp4 --sheet sound.json [--grid beat.json] [--kind hype|explainer|film]

Checks (each pass/warn/fail, weighted into a 0–100 score):
  loudness     integrated -14 LUFS ±1 (X and YouTube normalise there), true peak ≤ -1 dBTP
  voice        voice sits ≥ 12 dB over the bed while it speaks (from the sheet's stems)
  sync         every visual cut has an SFX or a musical hit within 80 ms
  grid         cuts land on the music's beat grid (±60 ms) when a grid is given
  density      SFX per 10 s fits the kind (hype 6–22, explainer 2–10, film 3–14)
  repetition   no identical sample twice in a row inside 1.5 s
  air          no dead silence > 0.7 s in the middle
  ending       the last second fades or rings out, no chopped tail
Ship at ≥ 85 with no fail.
"""
import argparse, json, os, re, subprocess, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from analyze_audio import loudness, cuts, decode, spectral_flux, pick_hits, SR as ASR, HOP
import mix as mixer

def verdict(ok, warn=False): return 'PASS' if ok else ('WARN' if warn else 'FAIL')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('video'); ap.add_argument('--sheet'); ap.add_argument('--grid')
    ap.add_argument('--kind', default='hype', choices=['hype', 'explainer', 'film'])
    a = ap.parse_args()
    R = []  # (name, status, detail, weight)
    L = loudness(a.video)
    lu_ok = abs(L['lufs'] + 14) <= 1; tp_ok = L['true_peak_db'] <= -0.9
    R.append(('loudness', verdict(lu_ok and tp_ok, abs(L['lufs'] + 14) <= 2.5 and L['true_peak_db'] <= 0),
              f"{L['lufs']} LUFS, true peak {L['true_peak_db']} dBTP (target -14 / ≤ -1)", 20))
    y = decode(a.video); dur = len(y) / ASR
    S = json.load(open(a.sheet)) if a.sheet else None

    # voice clarity from stems
    if S and S.get('vo'):
        n = int((S.get('duration') or dur) * mixer.SR)
        vo = np.zeros((n, 2)); bed = np.zeros((n, 2))
        v = S['vo']; mixer.place(vo, mixer.load(v['src']), v.get('start', 0), mixer.db(v.get('gain_db', 0)))
        if S.get('music'):
            m = S['music']; mixer.place(bed, mixer.load(m['src'])[int(m.get('in', 0) * mixer.SR):], m.get('start', 0), mixer.db(m.get('gain_db', -4)))
            e = mixer.envelope(vo)[:n]; e = np.pad(e, (0, n - len(e)))
            bed *= (1 - e * (1 - mixer.db(-m.get('duck_db', 10))))[:, None]
        act = mixer.envelope(vo)[:n] > .5
        if act.any():
            rv = np.sqrt((vo[:len(act)][act] ** 2).mean()); rb = np.sqrt((bed[:len(act)][act] ** 2).mean()) + 1e-9
            ratio = 20 * np.log10(rv / rb)
            R.append(('voice', verdict(ratio >= 12, ratio >= 8), f"voice {ratio:.1f} dB over the bed while speaking (want ≥ 12)", 20))

    # sync: cuts vs SFX anchors and hits
    c = cuts(a.video, .3)
    anchors = []
    if S: anchors = [s.get('cue', s['t']) for s in S.get('sfx', [])]
    flux = spectral_flux(y)[0]; hits = [h[0] for h in pick_hits(flux)]
    marks = np.array(sorted(anchors + hits)) if (anchors or hits) else np.array([])
    if c:
        scored = [t for t in c if marks.size and np.abs(marks - t).min() <= .08]
        miss = [t for t in c if t not in scored]
        r = len(scored) / len(c)
        R.append(('sync', verdict(r >= .8, r >= .5), f"{len(scored)}/{len(c)} cuts have a sound on them" + (f"; silent cuts at {miss[:8]}" if miss else ''), 20))
    else:
        R.append(('sync', 'PASS', 'no hard cuts (continuous transitions); check that transitions carry whooshes', 10))
    if a.grid and c:
        g = json.load(open(a.grid)); beats = np.array(g['beats'])
        on = [t for t in c if np.abs(beats - t).min() <= .06]
        R.append(('grid', verdict(len(on) / len(c) >= .7, len(on) / len(c) >= .4), f"{len(on)}/{len(c)} cuts on the beat grid ({g['bpm']} BPM)", 10))

    # density & repetition
    if S:
        sf = S.get('sfx', []); nonty = [s for s in sf if s.get('type') not in ('type', 'tick')]
        per10 = len(nonty) / max(dur, .1) * 10
        lo, hi = {'hype': (6, 22), 'explainer': (2, 10), 'film': (3, 14)}[a.kind]
        R.append(('density', verdict(lo <= per10 <= hi, lo * .5 <= per10 <= hi * 1.4), f"{per10:.1f} SFX per 10 s (want {lo}–{hi} for {a.kind})", 10))
        reps = [(x['t'], y_['t']) for x, y_ in zip(sf, sf[1:]) if x['src'] == y_['src'] and y_['t'] - x['t'] < 1.5 and x.get('type') not in ('type', 'tick')]
        R.append(('repetition', verdict(not reps, len(reps) <= 1), f"{len(reps)} back-to-back repeats" + (f" at {reps[:4]}" if reps else ''), 5))

    # dead air & ending
    rms = np.sqrt(np.convolve(y ** 2, np.ones(1024) / 1024, 'same'))
    db_ = 20 * np.log10(rms + 1e-9)
    silent = db_ < -50; gaps, start = [], None
    for i, s in enumerate(silent[int(.5 * ASR):int(max(0, dur - 1) * ASR)]):
        if s and start is None: start = i
        if not s and start is not None:
            if (i - start) / ASR > .7: gaps.append(round((start + .5 * ASR) / ASR, 2))
            start = None
    R.append(('air', verdict(not gaps, len(gaps) <= 1), f"{len(gaps)} dead gaps > 0.7 s" + (f" at {gaps}" if gaps else ''), 5))
    last = db_[-int(.15 * ASR):].mean(); before = db_[-int(1.2 * ASR):-int(.6 * ASR)].mean()
    R.append(('ending', verdict(last < before - 6 or last < -45, last < before - 2), f"last 0.15 s at {last:.0f} dB vs {before:.0f} dB before", 10))

    W = sum(r[3] for r in R); score = sum(r[3] * {'PASS': 1, 'WARN': .5, 'FAIL': 0}[r[1]] for r in R) / W * 100
    print(f"\nSOUND REVIEW  {os.path.basename(a.video)}  ({dur:.1f}s, {a.kind})")
    for name, st, det, _ in R: print(f"  {st:4}  {name:10}  {det}")
    ship = score >= 85 and not any(r[1] == 'FAIL' for r in R)
    print(f"\n  SCORE {score:.0f}/100  → {'SHIP IT' if ship else 'FIX AND RE-MIX'}\n")
    sys.exit(0 if ship else 2)

if __name__ == '__main__':
    main()
