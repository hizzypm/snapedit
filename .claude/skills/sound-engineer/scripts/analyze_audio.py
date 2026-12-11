#!/usr/bin/env python3
"""Sound engineer's ears: analyze the audio of a video or audio file.

Usage: python3 analyze_audio.py <file> [--json out.json] [--cuts]
Prints loudness (LUFS / true peak), tempo estimate, hit (transient) times,
energy curve per second, and with --cuts the visual cut times so you can see
whether hits land on cuts. Needs only ffmpeg + numpy.
"""
import json, re, subprocess, sys
import numpy as np

SR = 22050
HOP = 512

def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)

def loudness(path):
    err = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    tail = err[err.rfind('Summary:'):]
    g = lambda k: (re.search(k + r':\s+(-?[\d.]+)', tail) or [None, None])[1]
    return {'lufs': float(g('I') or 'nan'), 'lra': float(g('LRA') or 'nan'), 'true_peak_db': float(g('Peak') or 'nan')}

def spectral_flux(y):
    n = 2048
    if len(y) < n: return np.zeros(1), np.zeros(1)
    frames = np.lib.stride_tricks.sliding_window_view(y, n)[::HOP] * np.hanning(n)
    mag = np.abs(np.fft.rfft(frames, axis=1))
    logm = np.log1p(10 * mag)
    flux = np.maximum(0, np.diff(logm, axis=0)).sum(axis=1)
    flux = np.concatenate([[0], flux])
    rms = np.sqrt((frames ** 2).mean(axis=1))
    freqs = np.fft.rfftfreq(n, 1 / SR)
    centroid = (mag * freqs).sum(axis=1) / (mag.sum(axis=1) + 1e-9)
    return flux, rms, centroid

def pick_hits(flux, min_gap=0.12):
    if flux.max() <= 0: return []
    f = flux / flux.max()
    w = int(0.5 * SR / HOP)
    thr = np.array([np.median(f[max(0, i - w):i + w]) + 0.12 for i in range(len(f))])
    hits, last = [], -1
    for i in range(1, len(f) - 1):
        if f[i] > thr[i] and f[i] >= f[i - 1] and f[i] >= f[i + 1]:
            t = i * HOP / SR
            if t - last >= min_gap:
                hits.append((round(t, 3), round(float(f[i]), 2))); last = t
    return hits

def tempo(flux):
    f = flux - flux.mean()
    ac = np.correlate(f, f, 'full')[len(f) - 1:]
    fps = SR / HOP
    lo, hi = int(fps * 60 / 180), int(fps * 60 / 70)
    if hi >= len(ac): return None
    lag = lo + int(np.argmax(ac[lo:hi]))
    strength = ac[lag] / (ac[0] + 1e-9)
    return {'bpm': round(60 * fps / lag, 1), 'confidence': round(float(strength), 2)}

def cuts(path, thresh=0.3):
    err = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-an', '-vf', f"select='gt(scene,{thresh})',showinfo", '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    return [round(float(m), 3) for m in re.findall(r'pts_time:([\d.]+)', err)]

def main():
    if len(sys.argv) < 2: print(__doc__); sys.exit(1)
    path = sys.argv[1]
    y = decode(path)
    out = {'file': path, 'duration': round(len(y) / SR, 2)}
    if len(y) == 0 or np.abs(y).max() < 1e-4:
        out['silent'] = True
    else:
        out.update(loudness(path))
        flux, rms, cent = spectral_flux(y)
        out['tempo'] = tempo(flux)
        hits = pick_hits(flux)
        out['hits'] = hits
        out['hits_per_sec'] = round(len(hits) / max(out['duration'], 0.1), 2)
        per = int(SR / HOP)
        db = 20 * np.log10(rms + 1e-9)
        out['energy_db_per_sec'] = [round(float(db[i:i + per].mean()), 1) for i in range(0, len(db), per)]
        out['brightness_hz_per_sec'] = [int(cent[i:i + per].mean()) for i in range(0, len(cent), per)]
    if '--cuts' in sys.argv:
        c = cuts(path); out['cuts'] = c
        if out.get('hits'):
            ht = np.array([h[0] for h in out['hits']])
            out['cuts_with_hit_within_80ms'] = sum(1 for t in c if np.abs(ht - t).min() <= 0.08)
    if '--json' in sys.argv:
        json.dump(out, open(sys.argv[sys.argv.index('--json') + 1], 'w'), indent=1)
    s = dict(out); s['hits'] = f"{len(out.get('hits', []))} hits: " + ' '.join(f"{t}" for t, _ in out.get('hits', [])[:40])
    print(json.dumps(s, indent=1))

if __name__ == '__main__':
    main()
