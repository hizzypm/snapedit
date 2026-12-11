#!/usr/bin/env python3
"""Original beat / music bed generator: energetic tracks you own.

  python3 beat.py out.wav --style hype --bpm 124 --plan intro:2,build:2,drop:4,outro:1 [--key A --seed 3]
  python3 beat.py out.wav --style chill --bpm 96 --seconds 120      # long bed under a voiceover

Styles:
  hype       launch/intro: four-on-the-floor kick, claps, pumping bass, supersaw chords, plucks, riser into drop
  chill      explainer bed: soft kick, rimshot, warm keys, sub bass, lots of room for voice
  cinematic  product film: pulses, pads, booms on section starts, no drums until the lift

Writes out.wav (stereo 44.1k) and out.json with the beat grid: beats, bars, section starts, drop time.
Use the grid to time cuts: cut on bar lines, hit the drop on the hero reveal.
"""
import argparse, json
import numpy as np
from sndlib import *

NOTES = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
def hz(midi): return 440 * 2 ** ((midi - 69) / 12)

# minor-key progressions as (root degree in semitones from tonic, chord quality)
PROGS = {
    'hype': [(0, 'm'), (8, 'M'), (3, 'M'), (10, 'M')],       # i  VI  III VII
    'chill': [(0, 'm7'), (5, 'm7'), (8, 'M7'), (7, 'm7')],   # i7 iv7 VImaj7 v7
    'cinematic': [(0, 'm'), (8, 'M'), (5, 'm'), (10, 'M')],
}
QUAL = {'m': [0, 3, 7], 'M': [0, 4, 7], 'm7': [0, 3, 7, 10], 'M7': [0, 4, 7, 11]}

# ---------- instruments ----------
def kick(soft=False):
    d = .45; t = t_axis(d)
    x = sine_glide(d, 160 if not soft else 120, 42) * np.exp(-t / (.16 if not soft else .12))
    x += fft_filter(rng(1).standard_normal(len(t)), lo=2000) * np.exp(-t / .004) * (.25 if not soft else .1)
    return np.tanh(x * 1.6)

def clap():
    d = .35; t = t_axis(d); n = fft_filter(rng(2).standard_normal(len(t)), lo=900, hi=6000)
    e = np.zeros(len(t))
    for i, off in enumerate([0, .011, .022]):
        s = int(off * SR); e[s:] += np.exp(-(t[:len(t) - s]) / (.008 if i < 2 else .09))
    return n * e * .9

def snare():
    d = .25; t = t_axis(d)
    body = np.sin(2 * np.pi * 190 * t) * np.exp(-t / .05)
    n = fft_filter(rng(3).standard_normal(len(t)), lo=1200, hi=9000) * np.exp(-t / .07)
    return body * .6 + n * .8

def rim():
    d = .08; t = t_axis(d)
    return (np.sin(2 * np.pi * 1700 * t) * .5 + fft_filter(rng(4).standard_normal(len(t)), lo=2000) * .4) * np.exp(-t / .012)

def hat(open_=False, seed=5):
    d = .25 if open_ else .05; t = t_axis(d)
    return fft_filter(rng(seed).standard_normal(len(t)), lo=7000) * np.exp(-t / (.08 if open_ else .012)) * .5

def bass_note(f, dur, style):
    n = int(dur * SR)
    if style == 'chill':
        x = np.sin(2 * np.pi * f * np.arange(n) / SR) + .15 * np.sin(4 * np.pi * f * np.arange(n) / SR)
    else:
        x = fft_filter(saw(f, n, harmonics=12), hi=700 if style == 'hype' else 400)
    return x * adsr(n, .005, .08, .8, .05)

def pad_chord(freqs, dur, style, bright=1.0):
    n = int(dur * SR); x = np.zeros(n)
    for f in freqs:
        if style == 'chill':
            tt = np.arange(n) / SR
            x += (np.sin(2 * np.pi * f * tt) + .3 * np.sin(4 * np.pi * f * tt)) * np.exp(-tt / 1.4)
        else:
            for dt in (-.006, 0, .007):
                x += saw(f, n, detune=dt, harmonics=10)
    x = fft_filter(x, hi=1500 + 4000 * bright)
    return x * adsr(n, .02 if style != 'cinematic' else .6, .3, .7, .25) / len(freqs)

def pluck(f, dur=.22):
    n = int(dur * SR); tt = np.arange(n) / SR
    x = saw(f, n, harmonics=16) * np.exp(-tt / .07)
    return fft_filter(x, hi=5000)

# ---------- arrangement ----------
def build(style, bpm, plan, key, seed):
    beat = 60 / bpm; bar = 4 * beat
    bars_total = sum(b for _, b in plan)
    total = bars_total * bar + 2.5
    L = np.zeros((int(total * SR), 2)); side = np.ones(len(L))   # sidechain gain curve
    tonic = 45 + NOTES[key]   # A2 = 45
    prog = PROGS[style]
    def put(sig, at, gain=1.0, p=0.0, bus=L):
        s = int(at * SR)
        if s >= len(bus): return
        sig = sig if sig.ndim == 2 else pan(sig, p)
        e = min(len(bus), s + len(sig)); bus[s:e] += sig[:e - s] * gain
    sections, cursor, drop_t = [], 0.0, None
    K, C, S, H = kick(style == 'chill'), clap(), snare(), hat()
    HO = hat(True, 6)
    music = np.zeros_like(L)
    r = rng(seed)
    for name, nb in plan:
        sections.append({'name': name, 'start': round(cursor, 3), 'bars': nb})
        if name == 'drop' and drop_t is None: drop_t = cursor
        for b in range(nb):
            t0 = cursor + b * bar
            ci = (len([1 for s in sections for _ in range(1)]) + b) % len(prog)
            root, q = prog[b % len(prog)]
            chord = [hz(tonic + 12 + root + iv) for iv in QUAL[q]]
            energy = {'intro': .35, 'build': .6, 'drop': 1.0, 'outro': .4, 'verse': .7, 'bed': .55}.get(name, .7)
            # pads / chords
            put(pad_chord(chord, bar + .3, style, bright=energy), t0, .22 if style != 'chill' else .3, bus=music)
            # bass
            if name in ('drop', 'verse', 'bed') or (style == 'cinematic' and name != 'intro'):
                bf = hz(tonic - 12 + root)
                if style == 'hype':
                    for i in range(8): put(bass_note(bf, beat / 2 * .9, style), t0 + i * beat / 2, .38, bus=music)
                elif style == 'cinematic':
                    for i in range(16): put(bass_note(bf, beat / 4 * .8, style), t0 + i * beat / 4, .22, bus=music)
                else:
                    for i in (0, 2.5): put(bass_note(bf, beat * 1.4, style), t0 + i * beat, .45, bus=music)
            # plucks (hype drop / chill keys)
            if (style == 'hype' and name == 'drop') or (style == 'chill' and name in ('bed', 'verse')):
                arp = chord + [chord[0] * 2]
                step = beat / 2 if style == 'hype' else beat
                for i in range(int(bar / step)):
                    if style == 'chill' and r.random() < .35: continue
                    put(pluck(arp[(i * 3) % len(arp)] * (2 if style == 'hype' else 1)), t0 + i * step, .14, p=(-.4 if i % 2 else .4), bus=music)
            # drums
            if style == 'hype':
                if name in ('drop', 'verse') or (name == 'outro' and b == 0):
                    for i in range(4):
                        put(K, t0 + i * beat, .9); side_dip(side, t0 + i * beat, beat)
                        if i % 2: put(C, t0 + i * beat, .55, .05)
                        put(H, t0 + i * beat + beat / 2, .35, .3); put(H, t0 + i * beat + beat / 4 * 3, .18, -.3)
                    put(HO, t0 + 3.5 * beat, .25, .2)
                elif name == 'build':
                    hits = 4 * (2 ** b) if b < 3 else 16
                    for i in range(min(hits, 16)):
                        put(S, t0 + i * bar / min(hits, 16), .25 + .35 * (b + i / 16) / nb)
                elif name == 'intro':
                    for i in range(8): put(H, t0 + i * beat / 2, .12 + .05 * (i % 2))
            elif style == 'chill':
                if name != 'intro':
                    for i in range(4):
                        if i in (0, 2) or (i == 3 and b % 2): put(K, t0 + i * beat + (beat * .5 if i == 3 else 0), .6); side_dip(side, t0 + i * beat, beat, .25)
                        if i in (1, 3): put(rim(), t0 + i * beat, .35)
                        put(H, t0 + i * beat + beat / 2 + .012, .14)
            else:  # cinematic
                if name == 'drop':
                    for i in range(4):
                        put(K, t0 + i * beat, .7); side_dip(side, t0 + i * beat, beat, .35)
                        if i == 2: put(S, t0 + i * beat, .35)
        cursor += nb * bar
    L += music * side[:, None]
    # risers into each drop / boom on section starts (cinematic)
    from sfx import riser, impact, boom
    for i, s in enumerate(sections):
        if s['name'] == 'drop' and i > 0:
            rz = riser(0, dur=min(4 * beat * 2, 4.0)); put(rz, s['start'] - len(rz) / SR, .35)
            put(impact(0), s['start'], .5)
        if style == 'cinematic' and s['name'] in ('build', 'drop', 'outro'):
            put(boom(1), s['start'], .45)
    # gentle master: glue, ending tail
    L = np.tanh(L * 1.1) * .9
    end = int((cursor + 2.0) * SR); L = L[:end]
    fl = int(1.5 * SR); L[-fl:] *= np.linspace(1, 0, fl)[:, None]
    beats = [round(i * beat, 3) for i in range(int(cursor / beat) + 1)]
    bars = [round(i * bar, 3) for i in range(bars_total + 1)]
    return norm(L, .89), {'bpm': bpm, 'beat': beat, 'bar': bar, 'beats': beats, 'bars': bars, 'sections': sections,
                         'drop': drop_t, 'duration': round(len(L) / SR, 3), 'music_ends': round(cursor, 3)}

def side_dip(side, at, beat, depth=.55):
    s = int(at * SR); n = int(beat * .9 * SR)
    if s >= len(side): return
    curve = 1 - depth * np.exp(-np.arange(n) / SR / (beat * .22))
    e = min(len(side), s + n); side[s:e] = np.minimum(side[s:e], curve[:e - s])

def default_plan(style, bars):
    if style == 'hype':
        return [('intro', 2), ('build', 2), ('drop', max(2, bars - 5)), ('outro', 1)]
    if style == 'cinematic':
        return [('intro', 2), ('build', 2), ('drop', max(2, bars - 6)), ('outro', 2)]
    return [('intro', 1), ('bed', max(2, bars - 2)), ('outro', 1)]

if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('out'); ap.add_argument('--style', default='hype', choices=list(PROGS))
    ap.add_argument('--bpm', type=float, default=None); ap.add_argument('--plan', default=None)
    ap.add_argument('--seconds', type=float, default=None); ap.add_argument('--key', default='A'); ap.add_argument('--seed', type=int, default=1)
    a = ap.parse_args()
    bpm = a.bpm or {'hype': 124, 'chill': 94, 'cinematic': 110}[a.style]
    if a.plan:
        plan = [(p.split(':')[0], int(p.split(':')[1])) for p in a.plan.split(',')]
    else:
        bars = int(np.ceil((a.seconds or 16) / (240 / bpm)))
        plan = default_plan(a.style, bars)
    audio, grid = build(a.style, bpm, plan, a.key, a.seed)
    write_wav(a.out, audio)
    json.dump(grid, open(a.out.rsplit('.', 1)[0] + '.json', 'w'), indent=1)
    print(json.dumps({k: grid[k] for k in ('bpm', 'drop', 'duration', 'sections')}, indent=1))
