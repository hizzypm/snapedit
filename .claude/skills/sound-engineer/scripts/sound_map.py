#!/usr/bin/env python3
"""Study how a reference video places its sound: every sound event, what kind it is, and what
the picture was doing at that moment. The sound engineer's "ears" for references.

  python3 sound_map.py ref.mov -o outdir [--from 0 --to 30]

Writes:
  outdir/events.json   every event: time, class, length, pitch/brightness, attack, + the visual
                       context (cut? motion starting/peaking? offset to the nearest visual event)
  outdir/map_XX.png    spectrogram strips with the motion curve and event marks (one per 20 s)
  and prints a summary: event classes, density, and the sync habits (does sound lead or lag motion).

Classes (heuristics on the percussive layer, so the music bed is mostly ignored):
  tick      very short (< 40 ms), bright: typing keys, counter digits, clock ticks
  click     short (< 90 ms) mid/bright transient: UI taps, toggles, button presses
  pop       short tonal blip with a pitch move: bubbles, toggles, "bloop"
  droplet   short bright tonal blip with a RISING pitch: water drop / glass plink
  whoosh    longer (> 150 ms) noisy, soft attack: moves, swipes, transitions
  impact    hard attack with strong lows: hits, reveals, logo
  chime     tonal and ringing (> 250 ms): sparkles, glass, notifications
  texture   long noisy sound that is not a sweep (water flow, air, crowd)
"""
import argparse, json, os, subprocess, sys
import numpy as np

SR = 22050; N = 2048; HOP = 256

def decode(path, t0, t1):
    a = ['ffmpeg', '-v', 'error', '-ss', str(t0)] + (['-to', str(t1)] if t1 else []) + ['-i', path, '-vn', '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-']
    return np.frombuffer(subprocess.run(a, capture_output=True).stdout, dtype=np.float32)

def stft(y):
    fr = np.lib.stride_tricks.sliding_window_view(np.pad(y, (N // 2, N // 2)), N)[::HOP] * np.hanning(N)
    return np.abs(np.fft.rfft(fr, axis=1)).T   # (freq, time)

def medfilt(x, k, axis):
    pad = [(0, 0), (0, 0)]; pad[axis] = (k // 2, k // 2)
    xp = np.pad(x, pad, mode='edge')
    w = np.lib.stride_tricks.sliding_window_view(xp, k, axis=axis)
    return np.median(w, axis=-1)

def motion_curve(path, t0, t1, fps=30):
    a = ['ffmpeg', '-v', 'error', '-ss', str(t0)] + (['-to', str(t1)] if t1 else []) + ['-i', path, '-an', '-vf', f'fps={fps},scale=96:54,format=gray', '-f', 'rawvideo', '-']
    raw = np.frombuffer(subprocess.run(a, capture_output=True).stdout, dtype=np.uint8)
    f = raw.reshape(-1, 54, 96).astype(np.float32)
    d = np.abs(np.diff(f, axis=0)).mean(axis=(1, 2))
    return np.concatenate([[0], d]), fps

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('video'); ap.add_argument('-o', '--out', default='soundmap')
    ap.add_argument('--from', dest='t0', type=float, default=0); ap.add_argument('--to', dest='t1', type=float, default=None)
    ap.add_argument('--tick-ratio', type=float, default=3.0, help='high-band flux over its local median to count as a tick')
    ap.add_argument('--min-prom', type=float, default=7, help='dB an event must stand above its 2 s neighbourhood')
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    y = decode(a.video, a.t0, a.t1)
    S = stft(y); freqs = np.fft.rfftfreq(N, 1 / SR); fps_a = SR / HOP
    # harmonic/percussive split (median filtering): SFX transients live mostly in P
    Hm = medfilt(S, 17, 1); Pm = medfilt(S, 17, 0)
    P = S * (Pm ** 2 / (Hm ** 2 + Pm ** 2 + 1e-12))
    logP = np.log1p(30 * P)
    flux = np.maximum(0, np.diff(logP, axis=1)).sum(axis=0); flux = np.concatenate([[0], flux])
    f = flux / (flux.max() + 1e-9)
    win = int(fps_a * 1.0)
    thr = np.array([np.median(f[max(0, i - win):i + win]) for i in range(len(f))]) + 0.06
    peaks = [i for i in range(2, len(f) - 2) if f[i] > thr[i] and f[i] == f[i - 2:i + 3].max()]
    # also catch soft-attack sounds (whooshes) from a slow percussive-energy envelope
    e = (P ** 2).sum(axis=0); edb = 10 * np.log10(e + 1e-12)
    sm = np.convolve(edb, np.ones(9) / 9, 'same')
    rises = [i for i in range(8, len(sm) - 8) if sm[i] - sm[i - 8] > 9 and sm[i] == sm[i - 4:i + 5].max()]
    cand = sorted(set(peaks) | set(rises))
    ev, last = [], -99
    for i in cand:
        if i - last < int(.06 * fps_a): continue
        last = i
        # length: frames until percussive energy falls 18 dB below the event peak
        pk = edb[i]; j = i
        while j < len(edb) - 1 and edb[j] > pk - 18 and j - i < fps_a * 3: j += 1
        k = i
        while k > 0 and edb[k - 1] < edb[k] and i - k < fps_a * .8 and edb[k - 1] > pk - 18: k -= 1
        length, attack = (j - i) / fps_a, (i - k) / fps_a
        bg = np.median(edb[max(0, i - int(fps_a)):i + int(fps_a)])
        prom = pk - bg
        if prom < a.min_prom: continue
        seg = P[:, i:max(i + 1, j)]
        spec = seg.mean(axis=1) + 1e-9
        cent = float((spec * freqs).sum() / spec.sum())
        flat = float(np.exp(np.log(spec).mean()) / spec.mean())          # 0 tonal … 1 noise
        low = float(spec[freqs < 150].sum() / spec.sum())
        pk_track = [freqs[np.argmax(P[20:, c]) + 20] for c in range(i, min(j, i + 12) + 1)]
        glide = float(np.log2((pk_track[-1] + 1) / (pk_track[0] + 1))) if len(pk_track) > 2 else 0.0
        c0 = float((P[:, i] * freqs).sum() / (P[:, i].sum() + 1e-9)); c1 = float((P[:, max(i, j - 1)] * freqs).sum() / (P[:, max(i, j - 1)].sum() + 1e-9))
        if low > .45 and attack < .03 and prom > 10: cls = 'impact'
        elif length < .04 and cent > 2000: cls = 'tick'
        elif length < .14 and flat < .12 and glide > .25 and cent > 900: cls = 'droplet'
        elif length < .14 and flat < .15 and abs(glide) > .15: cls = 'pop'
        elif length < .09: cls = 'click'
        elif flat < .1 and length > .25: cls = 'chime'
        elif length > .15 and flat > .12 and (attack > .04 or abs(c1 - c0) > 600): cls = 'whoosh'
        elif length > .4: cls = 'texture'
        else: cls = 'click'
        ev.append({'t': round(a.t0 + i / fps_a, 3), 'class': cls, 'len': round(length, 3), 'attack': round(attack, 3),
                   'bright_hz': int(cent), 'tonal': round(1 - flat, 2), 'low': round(low, 2), 'glide_oct': round(glide, 2),
                   'level_db': round(float(pk), 1), 'prominence_db': round(float(prom), 1)})
    # second pass: quiet high-band transients (typing, counter ticks, glass plinks) hidden under music
    hb = freqs > 3000
    hp = np.log1p(30 * P[hb]); hflux = np.concatenate([[0], np.maximum(0, np.diff(hp, axis=1)).sum(axis=0)])
    hmed = np.array([np.median(hflux[max(0, i - int(fps_a * .5)):i + int(fps_a * .5)]) for i in range(len(hflux))])
    have = [int((x['t'] - a.t0) * fps_a) for x in ev]
    hl = -99
    for i in range(2, len(hflux) - 2):
        if hflux[i] < hmed[i] * a.tick_ratio or hflux[i] != hflux[i - 2:i + 3].max() or i - hl < int(.035 * fps_a): continue
        hl = i
        if any(abs(i - h) < int(.03 * fps_a) for h in have): continue
        spec = P[:, i:i + 3].mean(axis=1) + 1e-9
        flat = float(np.exp(np.log(spec[hb]).mean()) / spec[hb].mean())
        cent = float((spec * freqs).sum() / spec.sum())
        ev.append({'t': round(a.t0 + i / fps_a, 3), 'class': 'tick' if flat > .25 else 'droplet', 'len': .03, 'attack': 0,
                   'bright_hz': int(cent), 'tonal': round(1 - flat, 2), 'low': 0, 'glide_oct': 0,
                   'level_db': round(float(edb[i]), 1), 'prominence_db': round(float(10 * np.log10(hflux[i] / (hmed[i] + 1e-9))), 1)})
    ev.sort(key=lambda x: x['t'])
    # picture context
    mc, vfps = motion_curve(a.video, a.t0, a.t1)
    mcs = np.convolve(mc, np.ones(3) / 3, 'same')
    base = np.median(mcs) + 1e-6
    cuts = [n for n in range(1, len(mc)) if mc[n] > max(18, 6 * base)]
    starts = [n for n in range(2, len(mcs)) if mcs[n] > 2.5 * base and mcs[n - 2] <= 2.5 * base]
    vis = sorted([(c / vfps + a.t0, 'cut') for c in cuts] + [(s / vfps + a.t0, 'move starts') for s in starts])
    for x in ev:
        n = int((x['t'] - a.t0) * vfps)
        x['motion'] = round(float(mcs[min(n, len(mcs) - 1)] / base), 1) if len(mcs) else 0
        if vis:
            d = [(v[0] - x['t'], v[1]) for v in vis]
            off, kind = min(d, key=lambda z: abs(z[0]))
            x['nearest_visual'] = kind; x['visual_offset_ms'] = int(off * 1000)   # + = picture after sound
    json.dump({'video': a.video, 'events': ev, 'visual': [{'t': round(t, 3), 'kind': k} for t, k in vis]}, open(os.path.join(a.out, 'events.json'), 'w'), indent=1)
    # maps: spectrogram (log freq) + motion curve + event ticks, 20 s per strip
    dur = len(y) / SR; strip = 20
    colors = {'tick': (255, 230, 80), 'click': (255, 140, 40), 'pop': (255, 80, 200), 'droplet': (80, 220, 255), 'whoosh': (120, 255, 120),
              'impact': (255, 40, 40), 'chime': (200, 160, 255), 'texture': (160, 160, 160)}
    logS = 20 * np.log10(S + 1e-6); lo, hi = np.percentile(logS, 5), logS.max()
    fb = np.unique(np.clip(np.round(np.geomspace(3, len(freqs) - 1, 220)).astype(int), 0, len(freqs) - 1))[::-1]
    for si, s0 in enumerate(np.arange(0, dur, strip)):
        c0, c1 = int(s0 * fps_a), int(min(dur, s0 + strip) * fps_a)
        Wd = 1600; cols = np.linspace(c0, c1 - 1, Wd).astype(int)
        spec = np.clip((logS[fb][:, cols] - lo) / (hi - lo), 0, 1)
        img = np.zeros((len(fb) + 110, Wd, 3), np.uint8)
        img[:len(fb)] = (np.stack([spec ** .7, spec ** 1.6, spec ** 3.5], -1) * 255).astype(np.uint8)
        # motion curve
        mt = np.linspace(s0 * vfps, min(dur, s0 + strip) * vfps - 1, Wd).astype(int).clip(0, len(mcs) - 1)
        mv = (mcs[mt] / (np.percentile(mcs, 99) + 1e-6)).clip(0, 1)
        for x_ in range(Wd): img[len(fb) + 100 - int(mv[x_] * 70):len(fb) + 100, x_] = (90, 140, 255)
        for v, k in vis:
            if s0 <= v - a.t0 < s0 + strip: img[len(fb):len(fb) + 110, int((v - a.t0 - s0) / strip * Wd)] = (255, 255, 255) if k == 'cut' else (60, 90, 200)
        for x in ev:
            if s0 <= x['t'] - a.t0 < s0 + strip:
                px = int((x['t'] - a.t0 - s0) / strip * Wd); img[len(fb):len(fb) + 24, max(0, px - 2):px + 3] = colors[x['class']]
        for sec in range(strip + 1): img[len(fb) + 104:, min(Wd - 1, int(sec / strip * Wd))] = (255, 255, 255)
        p = os.path.join(a.out, f'map_{si:02d}.png')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{Wd}x{img.shape[0]}', '-i', '-', p], input=img.tobytes())
    # summary
    from collections import Counter
    cnt = Counter(x['class'] for x in ev)
    print(f"{len(ev)} sound events in {dur:.1f}s ({len(ev) / dur * 10:.1f} per 10 s); {len(cuts)} cuts, {len(starts)} motion starts")
    print('classes:', dict(cnt.most_common()))
    synced = [x for x in ev if abs(x.get('visual_offset_ms', 9999)) <= 100]
    print(f"{len(synced)}/{len(ev)} events within 100 ms of a cut or a move starting")
    for k in cnt:
        offs = [x['visual_offset_ms'] for x in ev if x['class'] == k and abs(x.get('visual_offset_ms', 9999)) <= 400]
        if offs: print(f"  {k:8} median offset {int(np.median(offs)):+5d} ms (+ = sound leads the picture)  n={len(offs)}")
    print('legend: yellow tick, orange click, pink pop, cyan droplet, green whoosh, red impact, violet chime, grey texture;'
          ' white line = cut, blue line = move starts, blue curve = motion')

if __name__ == '__main__':
    main()
