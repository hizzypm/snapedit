"""Tiny synth toolkit (numpy only) shared by sfx.py and beat.py. 44.1 kHz float mono/stereo."""
import wave
import numpy as np

SR = 44100

def t_axis(dur):
    return np.arange(int(dur * SR)) / SR

def rng(seed):
    return np.random.default_rng(seed)

def env_exp(dur, decay, attack=0.002):
    t = t_axis(dur)
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-t / max(decay, 1e-4))

def adsr(n, a=.01, d=.1, s=.7, r=.2):
    t = np.arange(n) / SR; dur = n / SR
    e = np.where(t < a, t / a, np.where(t < a + d, 1 - (1 - s) * (t - a) / d, s))
    rel = np.clip((dur - t) / r, 0, 1)
    return e * rel

def sine_glide(dur, f0, f1, curve='exp'):
    t = t_axis(dur)
    if curve == 'exp':
        f = f0 * (f1 / f0) ** (t / dur)
    else:
        f = f0 + (f1 - f0) * (t / dur)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)

def saw(freq, n, detune=0.0, harmonics=24):
    t = np.arange(n) / SR
    out = np.zeros(n)
    f = freq * (1 + detune)
    for k in range(1, harmonics + 1):
        if f * k > SR / 2.2: break
        out += np.sin(2 * np.pi * f * k * t) / k
    return out * 0.55

def fft_filter(x, lo=None, hi=None, slope=4):
    """Static band filter in the frequency domain (smooth roll-off)."""
    n = len(x)
    if n == 0: return x
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(n, 1 / SR) + 1e-6
    g = np.ones_like(f)
    if lo: g *= 1 / (1 + (lo / f) ** slope)
    if hi: g *= 1 / (1 + (f / hi) ** slope)
    return np.fft.irfft(X * g, n)

def shaped_noise(dur, band_fn, seed=1, frame=1024):
    """Noise whose spectrum follows band_fn(k in 0..1) -> (center_hz, width_octaves, gain). STFT overlap-add."""
    n = int(dur * SR); hop = frame // 4
    r = rng(seed)
    out = np.zeros(n + frame)
    win = np.hanning(frame)
    freqs = np.fft.rfftfreq(frame, 1 / SR) + 1e-6
    for start in range(0, n, hop):
        k = start / max(n, 1)
        c, w, gain = band_fn(k)
        oct_ = np.log2(freqs / c)
        mag = np.exp(-0.5 * (oct_ / w) ** 2) * gain
        spec = mag * np.exp(1j * r.uniform(0, 2 * np.pi, len(freqs)))
        out[start:start + frame] += np.fft.irfft(spec, frame) * win
    out = out[:n]
    return out / (np.abs(out).max() + 1e-9)

def reverb(x, size=1.2, mix=0.25, seed=7, damp=5000):
    n = int(size * SR)
    ir = rng(seed).standard_normal(n) * np.exp(-np.arange(n) / SR * (6.9 / size))
    ir = fft_filter(ir, hi=damp)
    ir /= np.sqrt((ir ** 2).sum()) + 1e-9
    L = len(x) + n
    wet = np.fft.irfft(np.fft.rfft(x, L) * np.fft.rfft(ir, L), L)
    dry = np.concatenate([x, np.zeros(n)])
    return dry * (1 - mix) + wet * mix * 1.6

def norm(x, peak=0.89):
    m = np.abs(x).max()
    return x * (peak / m) if m > 0 else x

def fade(x, fin=0.003, fout=0.01):
    a, b = int(fin * SR), int(fout * SR)
    x = x.copy()
    if a: x[:a] *= np.linspace(0, 1, a)
    if b: x[-b:] *= np.linspace(1, 0, b)
    return x

def stereo(x, width=0.0, seed=3):
    """Mono → stereo; width adds a short decorrelated delay on one side."""
    if x.ndim == 2: return x
    if width <= 0: return np.stack([x, x], 1)
    d = int(0.011 * SR * width)
    r = np.concatenate([np.zeros(d), x])[:len(x)]
    return np.stack([x * (1 - width * .2) + r * width * .2, r * (1 - width * .2) + x * width * .2], 1)

def pan(x, p):
    """x mono, p -1..1"""
    l, r = np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)
    return np.stack([x * l, x * r], 1) * 1.41

def write_wav(path, x):
    x = np.asarray(x, dtype=np.float64)
    if x.ndim == 1: x = np.stack([x, x], 1)
    pcm = (np.clip(x, -1, 1) * 32767).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes(pcm.tobytes())

def read_wav(path):
    with wave.open(path, 'rb') as w:
        ch, sw, sr = w.getnchannels(), w.getsampwidth(), w.getframerate()
        a = np.frombuffer(w.readframes(w.getnframes()), dtype='<i2').astype(np.float64) / 32768
    a = a.reshape(-1, ch)
    return a if ch == 2 else np.repeat(a, 2, 1)
