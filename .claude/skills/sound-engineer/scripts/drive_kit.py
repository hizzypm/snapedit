#!/usr/bin/env python3
"""Build a spot-ready SFX kit from the user's own sound library (Google Drive).

Claude downloads the files listed in references/drive-kit.json with the Google Drive connector
(download_file_content), and copies each one to <src>/<drive_id>.<ext>. Then:

    python3 drive_kit.py <src> <kit_dir>            # writes <type>_<n>.wav takes + kit.json

Per file, by its manifest mode:
  one    a single hit: trimmed to its sound (10 ms pre-roll, tail kept until it dies), peak -3 dBFS
  slice  a run of hits (typing, clock): cut into single hits (one keystroke each), loudest kept
  bed    a loop that plays under an action (a money counter): trimmed of silence, kept whole
Every take is levelled, so spot.py's per-type gains mean the same thing for every file.
"""
import argparse, glob, json, os, subprocess, sys
import numpy as np

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
MANIFEST = os.path.join(HERE, '..', 'references', 'drive-kit.json')


def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(np.float64)


def save(path, y):
    y = np.clip(y, -1, 1)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f64le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'pcm_s16le', path],
                   input=y.astype(np.float64).tobytes(), check=True)


def env_of(y, hop=128):
    m = np.abs(y).max(axis=1)
    n = len(m) // hop * hop
    return m[:n].reshape(-1, hop).max(axis=1), hop


def level(y, peak_db=-3.0):
    pk = np.abs(y).max()
    return y * (10 ** (peak_db / 20) / pk) if pk > 1e-6 else y


def fade(y, ms_in=2, ms_out=30):
    y = y.copy(); a = min(len(y), int(SR * ms_in / 1000)); b = min(len(y), int(SR * ms_out / 1000))
    if a: y[:a] *= np.linspace(0, 1, a)[:, None]
    if b: y[-b:] *= np.linspace(1, 0, b)[:, None]
    return y


def trim(y, floor_db=-45, pre=0.010, tail=0.25):
    env, hop = env_of(y)
    pk = env.max() + 1e-12
    on = np.where(env > pk * 10 ** (-30 / 20))[0]
    live = np.where(env > pk * 10 ** (floor_db / 20))[0]
    if not len(on): return y
    s = max(0, on[0] * hop - int(pre * SR)); e = min(len(y), live[-1] * hop + int(tail * SR))
    return y[s:e]


def slices(y, min_gap=0.045, length=0.14, keep=24):
    """Single hits out of a run: onsets where the 3 ms envelope jumps, each cut to the next onset."""
    env, hop = env_of(y, 128)
    db = 20 * np.log10(env + 1e-9)
    base = np.maximum.accumulate(db)  # loudness so far, to ignore jumps far below the run
    jump = np.r_[0, np.diff(db)]
    cand = np.where((jump > 8) & (db > db.max() - 28))[0]
    on = []
    for c in cand:
        if not on or (c - on[-1]) * hop / SR >= min_gap: on.append(c)
    cuts = []
    for k, c in enumerate(on):
        s = max(0, c * hop - int(0.004 * SR))
        nxt = on[k + 1] * hop - int(0.004 * SR) if k + 1 < len(on) else len(y)
        e = min(len(y), s + int(length * SR), nxt)
        if e - s > int(0.03 * SR): cuts.append(y[s:e])
    cuts.sort(key=lambda z: -np.sqrt((z ** 2).mean()))   # loudest, clearest hits first
    return cuts[:keep]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src', help='folder holding the downloaded files, named <drive_id>.<ext>')
    ap.add_argument('kit', help='output kit folder (spot.py --sfx)')
    ap.add_argument('--manifest', default=MANIFEST)
    a = ap.parse_args()
    man = json.load(open(a.manifest))
    os.makedirs(a.kit, exist_ok=True)
    count, rows, missing = {}, [], []
    for f in man['files']:
        hits = glob.glob(os.path.join(a.src, f['id'] + '.*'))
        if not hits: missing.append(f['title']); continue
        y = load(hits[0])
        takes = slices(trim(y, tail=0.05)) if f['mode'] == 'slice' else [trim(y, tail=0.6 if f['mode'] == 'bed' else 0.25)]
        for z in takes:
            n = count.get(f['type'], 0); count[f['type']] = n + 1
            out = os.path.join(a.kit, f"{f['type']}_{n:02d}.wav")
            save(out, fade(level(z, -3.0 if f['type'] not in ('type', 'tick') else -6.0)))
            rows.append({'take': os.path.basename(out), 'type': f['type'], 'from': f['title'], 'seconds': round(len(z) / SR, 3)})
    json.dump({'source': 'drive', 'takes': rows}, open(os.path.join(a.kit, 'kit.json'), 'w'), indent=1)
    print('kit →', a.kit, ' '.join(f'{k}:{v}' for k, v in sorted(count.items())))
    if missing: print('not downloaded yet:', ', '.join(missing), file=sys.stderr)


if __name__ == '__main__':
    main()
