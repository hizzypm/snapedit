#!/usr/bin/env python3
"""Sound-design library, synthesized (original, no licence issues).

  python3 sfx.py <out_dir>                 # whole library, 3 variants each
  python3 sfx.py <out_dir> whoosh riser    # only these types

Types match the film cue types (M.cue): whoosh swoosh riser impact boom click pop tick type
glitch shimmer drop logo. Each file: <type>_<variant>.wav, peak -1 dBFS, stereo 44.1k.
"""
import os, sys
import numpy as np
from sndlib import *

def whoosh(v=0, dur=0.7):
    r = rng(10 + v)
    peak = 0.55 + r.uniform(-.08, .08)
    def band(k):
        rise = np.clip(k / peak, 0, 1); fall = np.clip((k - peak) / (1 - peak), 0, 1)
        c = 300 + 2600 * (rise ** 1.5) * (1 - 0.6 * fall)
        g = (rise ** 2.2) * (1 - fall) ** 1.6
        return c, 0.9, g
    x = shaped_noise(dur, band, seed=20 + v)
    x = reverb(x, .6, .18)
    return stereo(norm(fade(x, .001, .05)), .9)

def swoosh(v=0):
    r = rng(30 + v)
    dur = 0.32 + r.uniform(0, .08)
    def band(k):
        g = np.sin(np.pi * min(1, k * 1.05)) ** 1.5
        return 2200 + 4000 * k, 0.7, g
    return stereo(norm(fade(shaped_noise(dur, band, seed=40 + v), .001, .02)), .8)

def riser(v=0, dur=2.2):
    t = t_axis(dur); k = t / dur
    n = shaped_noise(dur, lambda q: (400 + 7000 * q ** 2, 1.1, q ** 2.5), seed=50 + v)
    tone = sine_glide(dur, 110 * (1 + v * .12), 880 * (1 + v * .12)) * k ** 3 * .35
    tone += sine_glide(dur, 220, 1760) * k ** 4 * .15
    x = n * .8 + tone
    x *= np.minimum(1, (1 - k) * 60)
    return stereo(norm(reverb(x, 1.0, .2)[:len(x)]), .9)

def impact(v=0, dur=1.6):
    t = t_axis(dur)
    sub = sine_glide(dur, 90 + v * 8, 38) * np.exp(-t / .38)
    body = fft_filter(rng(60 + v).standard_normal(len(t)), lo=60, hi=1800) * np.exp(-t / .07) * .7
    crack = fft_filter(rng(70 + v).standard_normal(len(t)), lo=2500) * np.exp(-t / .012) * .5
    x = np.tanh((sub * 1.2 + body + crack) * 1.4)
    x = reverb(x, 1.4, .22)[:len(t)]
    return stereo(norm(fade(x, .0005, .2)), .5)

def boom(v=0, dur=3.0):
    t = t_axis(dur)
    sub = sine_glide(dur, 70 + v * 5, 28) * np.exp(-t / .9)
    rum = fft_filter(rng(80 + v).standard_normal(len(t)), hi=220) * np.exp(-t / .6) * 2.5
    x = np.tanh((sub + rum) * 1.3)
    return stereo(norm(fade(reverb(x, 2.0, .3)[:len(t)], .002, .4)), .4)

def click(v=0):
    dur = 0.06; t = t_axis(dur)
    f = [3200, 2600, 4100][v % 3]
    x = np.sin(2 * np.pi * f * t) * np.exp(-t / .006) * .6
    x += fft_filter(rng(90 + v).standard_normal(len(t)), lo=1500, hi=9000) * np.exp(-t / .003) * .5
    return stereo(norm(fade(x, .0002, .01)))

def pop(v=0):
    dur = 0.14; t = t_axis(dur)
    x = sine_glide(dur, 900 + v * 120, 260) * np.exp(-t / .045)
    return stereo(norm(fade(x, .0005, .02)))

def tick(v=0):
    dur = 0.03; t = t_axis(dur)
    x = fft_filter(rng(100 + v).standard_normal(len(t)), lo=3000, hi=11000) * np.exp(-t / .004)
    return stereo(norm(fade(x, .0002, .005)) * .9)

def type_(v=0):
    """Soft keyboard key: thock + tick."""
    dur = 0.08; t = t_axis(dur); r = rng(110 + v)
    thock = fft_filter(r.standard_normal(len(t)), lo=200, hi=1800) * np.exp(-t / .012)
    tk = fft_filter(r.standard_normal(len(t)), lo=3500) * np.exp(-t / .003) * .6
    return stereo(norm(fade(thock + tk, .0003, .01)) * (0.7 + .1 * (v % 3)))

def glitch(v=0):
    r = rng(120 + v); dur = 0.35; n = int(dur * SR)
    x = np.zeros(n); pos = 0
    while pos < n:
        seg = int(r.uniform(.008, .04) * SR)
        f = r.choice([180, 440, 880, 1760, 3520]) * r.uniform(.9, 1.1)
        tt = np.arange(min(seg, n - pos)) / SR
        x[pos:pos + seg] = np.sign(np.sin(2 * np.pi * f * tt)) * r.uniform(.2, 1) * (r.random() > .25)
        pos += seg
    return stereo(norm(fade(fft_filter(x, hi=9000), .001, .02)) * .8, .6)

def shimmer(v=0, dur=1.6):
    t = t_axis(dur); x = np.zeros(len(t))
    notes = [[1318.5, 1567.98, 1975.53, 2637.02], [1174.66, 1479.98, 1760, 2349.32], [1046.5, 1318.5, 1567.98, 2093]][v % 3]
    for i, f in enumerate(notes):
        st = int(i * .06 * SR); tt = t[:len(t) - st]
        x[st:] += np.sin(2 * np.pi * f * tt) * np.exp(-tt / .5) * (1 + .5 * np.sin(2 * np.pi * 6 * tt))
    return stereo(norm(reverb(x, 1.6, .45)[:len(t)]), .9)

def drop(v=0, dur=1.0):
    t = t_axis(dur)
    x = sine_glide(dur, 140 + v * 10, 32) * np.exp(-t / .5)
    return stereo(norm(fade(np.tanh(x * 1.5), .002, .15)))

def logo(v=0):
    a, b = impact(v), shimmer(v, 2.0)
    n = max(len(a), len(b)); out = np.zeros((n, 2))
    out[:len(a)] += a * .9; out[:len(b)] += b * .45
    return norm(out)

GEN = {'whoosh': whoosh, 'swoosh': swoosh, 'riser': riser, 'impact': impact, 'boom': boom, 'click': click, 'pop': pop,
       'tick': tick, 'type': type_, 'glitch': glitch, 'shimmer': shimmer, 'drop': drop, 'logo': logo}

if __name__ == '__main__':
    if len(sys.argv) < 2: print(__doc__); sys.exit(1)
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    kinds = sys.argv[2:] or list(GEN)
    for k in kinds:
        for v in range(3):
            write_wav(os.path.join(out, f'{k}_{v}.wav'), GEN[k](v) * 0.89)
    print(f'wrote {len(kinds) * 3} sounds to {out}')
