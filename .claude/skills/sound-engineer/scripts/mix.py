#!/usr/bin/env python3
"""Mixer: cue sheet → finished soundtrack (and optionally the finished video).

  python3 mix.py sound.json -o mix.wav [--mux video.mp4 final.mp4]

sound.json:
{
  "duration": 15,                       # seconds of the final video
  "target_lufs": -14, "true_peak": -1,  # X and YouTube both normalise around -14 LUFS
  "music": {"src": "beat.wav", "start": 0, "in": 0, "gain_db": -4, "fade_in": .05, "fade_out": 1.2, "duck_db": 10},
  "vo":    {"src": "vo.mp3", "start": 0.4, "gain_db": 0},
  "sfx":   [{"t": 1.2, "src": "sfx/whoosh_0.wav", "gain_db": -11, "pan": 0}]
}
Music ducks by duck_db wherever the voice speaks (50 ms attack, 350 ms release), the bus is
glued with a soft limiter, and the result is loudness-normalised (two-pass ffmpeg loudnorm).
"""
import argparse, json, os, subprocess, sys, tempfile
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from sndlib import SR, write_wav

def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-vn', '-ac', '2', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)

db = lambda d: 10 ** (d / 20)

def place(bus, sig, at, gain=1.0, pan=0.0):
    s = int(round(at * SR))
    if s < 0: sig = sig[-s:]; s = 0
    if s >= len(bus) or len(sig) == 0: return
    if pan:
        sig = sig * np.array([min(1, 1 - pan), min(1, 1 + pan)])
    e = min(len(bus), s + len(sig)); bus[s:e] += sig[:e - s] * gain

def envelope(x, attack=.05, release=.35, floor_db=-42):
    m = np.abs(x).max(axis=1)
    hop = 256; frames = m[:len(m) // hop * hop].reshape(-1, hop).max(axis=1)
    lvl = 20 * np.log10(frames + 1e-9)
    act = (lvl > floor_db).astype(float)
    a, r = np.exp(-hop / SR / attack), np.exp(-hop / SR / release)
    out = np.zeros_like(act); v = 0
    for i, x_ in enumerate(act):
        v = x_ + (v - x_) * (a if x_ > v else r); out[i] = v
    return np.repeat(out, hop)

def loudnorm(inp, outp, I, TP):
    f = f'loudnorm=I={I}:TP={TP}:LRA=9'
    err = subprocess.run(['ffmpeg', '-hide_banner', '-i', inp, '-af', f + ':print_format=json', '-f', 'null', '-'],
                         capture_output=True, text=True).stderr
    j = json.loads(err[err.rfind('{'):err.rfind('}') + 1])
    f2 = (f + f":measured_I={j['input_i']}:measured_TP={j['input_tp']}:measured_LRA={j['input_lra']}"
          f":measured_thresh={j['input_thresh']}:offset={j['target_offset']}:linear=true")
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', inp, '-af', f2, '-ar', str(SR), outp], check=True)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('-o', '--out', default='mix.wav')
    ap.add_argument('--mux', nargs=2, metavar=('VIDEO', 'OUT'))
    a = ap.parse_args()
    S = json.load(open(a.sheet))
    dur = S.get('duration') or 30
    n = int(dur * SR)
    music_bus, vo_bus, sfx_bus = np.zeros((n, 2)), np.zeros((n, 2)), np.zeros((n, 2))
    if S.get('vo'):
        v = S['vo']; place(vo_bus, load(v['src']), v.get('start', 0), db(v.get('gain_db', 0)))
    if S.get('music'):
        m = S['music']; sig = load(m['src'])[int(m.get('in', 0) * SR):]
        place(music_bus, sig, m.get('start', 0), db(m.get('gain_db', -4)))
        fi, fo = int(m.get('fade_in', .05) * SR), int(m.get('fade_out', 1.2) * SR)
        if fi: music_bus[:fi] *= np.linspace(0, 1, fi)[:, None]
        if fo: music_bus[-fo:] *= np.linspace(1, 0, fo)[:, None]
        # stutter: the music is chopped with the picture (brand-sizzle reference). 'chop' lists cut
        # times; after each cut the music plays for 'chop_on' of the gap, then drops out until the next.
        chop = sorted(m.get('chop', []))
        for c0, c1 in zip(chop, chop[1:]):
            g0, g1 = int((c0 + (c1 - c0) * m.get('chop_on', .6)) * SR), int(c1 * SR)
            f = int(.006 * SR)
            if g1 - g0 > 2 * f:
                music_bus[g0:g0 + f] *= np.linspace(1, 0, f)[:, None]; music_bus[g0 + f:g1 - f] = 0
                music_bus[g1 - f:g1] *= np.linspace(0, 1, f)[:, None]
        if S.get('vo') and m.get('duck_db', 10):
            e = envelope(vo_bus)[:n]; e = np.pad(e, (0, n - len(e)))
            music_bus *= (1 - e * (1 - db(-m['duck_db'])))[:, None]
    cache = {}
    for s in S.get('sfx', []):
        if s['src'] not in cache: cache[s['src']] = load(s['src'])
        sig = cache[s['src']]
        if s.get('dur'):                                   # a bed cut to its action, with a short fade
            k = min(len(sig), int(s['dur'] * SR)); f = min(k, int(.08 * SR)); sig = sig[:k].copy()
            if f: sig[-f:] = sig[-f:] * np.linspace(1, 0, f)[:, None] if sig.ndim == 2 else sig[-f:] * np.linspace(1, 0, f)
        place(sfx_bus, sig, s['t'], db(s.get('gain_db', -10)), s.get('pan', 0))
    if S.get('vo'):  # keep SFX out of the way of words too (lighter duck)
        e = envelope(vo_bus)[:n]; e = np.pad(e, (0, n - len(e)))
        sfx_bus *= (1 - e * (1 - db(-4)))[:, None]
    mix = music_bus + vo_bus + sfx_bus
    mix = np.tanh(mix * 1.05) / 1.05            # soft glue limiter
    tail = int(.02 * SR); mix[-tail:] *= np.linspace(1, 0, tail)[:, None]
    with tempfile.TemporaryDirectory() as td:
        raw = os.path.join(td, 'raw.wav'); write_wav(raw, mix)
        loudnorm(raw, a.out, S.get('target_lufs', -14), S.get('true_peak', -1))
    print('mixed →', a.out)
    if a.mux:
        vid, out = a.mux
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', vid, '-i', a.out, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy',
                        '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', out], check=True)
        print('video →', out)

if __name__ == '__main__':
    main()
