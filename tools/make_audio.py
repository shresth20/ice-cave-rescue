"""Synthesize all game sound effects + ambience as small mono WAV files (no external assets).

Usage: python3 tools/make_audio.py   -> assets/audio/*.wav
"""
import os
import wave
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'assets', 'audio')
SR = 22050
rng = np.random.default_rng(7)


def t(d):
    return np.arange(int(SR * d)) / SR


def env(n, a=0.005, d=0.2):
    x = np.arange(n) / SR
    e = np.minimum(1, x / max(a, 1e-4)) * np.exp(-x / max(d, 1e-4))
    return e


def lowpass(x, cut):
    rc = 1 / (2 * np.pi * cut)
    al = (1 / SR) / (rc + 1 / SR)
    y = np.zeros_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += al * (v - acc)
        y[i] = acc
    return y


def bandnoise(n, lo, hi):
    w = rng.standard_normal(n)
    return lowpass(w, hi) - lowpass(w, lo)


def bell(f, d, decay=0.6, partials=((1, 1), (2.76, .4), (5.4, .2), (8.9, .08))):
    x = t(d)
    s = sum(a * np.sin(2 * np.pi * f * r * x) * np.exp(-x / (decay / (1 + r * 0.6))) for r, a in partials)
    return s * np.minimum(1, x / 0.003)


def save(name, x, gain=0.9):
    x = np.asarray(x, np.float64)
    peak = np.max(np.abs(x)) or 1
    x = x / peak * gain
    data = (x * 32767).astype('<i2').tobytes()
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(data)
    print(name, round(len(x) / SR, 2), 's')


def mix(length, *parts):
    out = np.zeros(int(SR * length))
    for start, sig in parts:
        i = int(start * SR)
        seg = sig[:max(0, len(out) - i)]
        out[i:i + len(seg)] += seg
    return out


def main():
    os.makedirs(OUT, exist_ok=True)
    # metal carabiner/ring clink
    x = t(0.45)
    clink = (np.sin(2 * np.pi * 2350 * x) * np.exp(-x / 0.09) + 0.6 * np.sin(2 * np.pi * 3710 * x) * np.exp(-x / 0.06)
             + 0.35 * np.sin(2 * np.pi * 5230 * x) * np.exp(-x / 0.04))
    click = bandnoise(len(x), 2000, 8000) * env(len(x), 0.0005, 0.008)
    save('clink', clink + click * 1.5, 0.7)
    # rope pull / hand-over-hand grab: soft creak
    n = int(SR * 0.22)
    save('pull', bandnoise(n, 300, 1600) * env(n, 0.03, 0.06) + 0.3 * np.sin(2 * np.pi * 140 * t(0.22)) * env(n, 0.01, 0.05), 0.45)
    # snow step
    n = int(SR * 0.16)
    save('step', bandnoise(n, 500, 4000) * env(n, 0.004, 0.035) * (0.6 + 0.4 * rng.random(n)), 0.4)
    # rope goes taut: twang
    x = t(0.5)
    f = 180 * np.exp(-x * 1.2)
    save('snap', np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x / 0.16) + bandnoise(len(x), 800, 5000) * env(len(x), 0.001, 0.02), 0.6)
    # whoosh (rope throw / camera move)
    n = int(SR * 0.6)
    w = bandnoise(n, 400, 2500)
    e = np.sin(np.linspace(0, np.pi, n)) ** 2
    save('whoosh', w * e, 0.45)
    # slide / slip down the ice
    x = t(0.9)
    f = 900 * np.exp(-x * 1.6) + 200
    save('slip', 0.5 * np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-x / 0.5) + bandnoise(len(x), 1500, 6000) * env(len(x), 0.05, 0.4), 0.55)
    # thud into snow
    x = t(0.35)
    save('thud', np.sin(2 * np.pi * 70 * x) * np.exp(-x / 0.08) + bandnoise(len(x), 200, 1500) * env(len(x), 0.002, 0.06), 0.7)
    # UI click
    x = t(0.08)
    save('ui', np.sin(2 * np.pi * 1200 * x) * np.exp(-x / 0.015) + 0.5 * np.sin(2 * np.pi * 1800 * x) * np.exp(-x / 0.01), 0.5)
    # rope coil pick
    save('pick', mix(0.4, (0, bell(784, 0.35, 0.25)), (0.06, bell(1175, 0.3, 0.2))), 0.5)
    # sparkle
    parts = [(i * 0.05, bell(f, 0.5, 0.25) * 0.6) for i, f in enumerate([2093, 2637, 3136, 3951, 3520])]
    save('sparkle', mix(0.8, *parts), 0.4)
    # star pop
    save('star', mix(0.6, (0, bell(1046, 0.5, 0.3)), (0.05, bell(1568, 0.5, 0.3)), (0, bandnoise(int(SR * .05), 500, 3000) * env(int(SR * .05), .001, .01))), 0.6)
    # success fanfare
    notes = [523, 659, 784, 1046]
    parts = [(i * 0.13, bell(f, 1.2, 0.7)) for i, f in enumerate(notes)] + [(0.52, bell(1318, 1.4, 0.9) * 0.8), (0.52, bell(784, 1.4, 0.9) * 0.5)]
    save('success', mix(2.0, *parts), 0.75)
    # fail: two falling tones
    x = t(0.5)
    def wah(f0, f1):
        f = np.linspace(f0, f1, len(x))
        tri = 2 * np.abs(2 * ((np.cumsum(f) / SR) % 1) - 1) - 1
        return tri * np.sin(np.linspace(0, np.pi, len(x))) ** 0.6
    save('fail', mix(1.2, (0, wah(392, 370)), (0.45, wah(330, 262))), 0.5)
    # tick (measure hint / counter)
    x = t(0.06)
    save('tick', np.sin(2 * np.pi * 1600 * x) * np.exp(-x / 0.012), 0.35)
    # red alert ring
    save('alert', mix(0.5, (0, bell(440, 0.4, 0.15)), (0.12, bell(415, 0.4, 0.15))), 0.4)

    # ambient wind loop (seamless: crossfaded)
    d = 8.0
    n = int(SR * d)
    w = bandnoise(n + SR, 120, 900)
    lfo = 0.55 + 0.45 * np.sin(2 * np.pi * np.arange(n + SR) / SR / 4.0) ** 2
    w = w * lfo
    fade = np.linspace(0, 1, SR)
    loop = w[:n].copy()
    loop[:SR] = w[:SR] * fade + w[n:n + SR] * (1 - fade)
    save('wind', loop, 0.35)

    # gentle music loop: pentatonic plucks over a soft pad, 16 bars-ish, 16 s
    d = 16.0
    out = np.zeros(int(SR * d))
    pad_ch = [[262, 330, 392], [220, 262, 330], [175, 220, 262], [196, 247, 294]]
    for i, ch in enumerate(pad_ch):
        x = t(4.0)
        pad = sum(np.sin(2 * np.pi * f * x) + 0.3 * np.sin(2 * np.pi * 2 * f * x) for f in ch)
        pad *= np.sin(np.linspace(0, np.pi, len(x))) ** 0.8 * 0.18
        out[i * len(x):(i + 1) * len(x)] += pad
    scale = [523, 587, 659, 784, 880, 1046, 1175]
    melody = [0, 2, 4, 2, 3, 2, 1, 0, 5, 4, 2, 4, 3, 1, 2, -1,
              0, 2, 4, 5, 4, 2, 3, 4, 1, 2, 0, 1, 2, 4, 0, -1]
    step = d / len(melody)
    for i, m in enumerate(melody):
        if m < 0:
            continue
        b = bell(scale[m], 1.2, 0.45, ((1, 1), (2, .25), (3, .08))) * 0.32
        s = int(i * step * SR)
        seg = b[:len(out) - s]
        out[s:s + len(seg)] += seg
    tail = int(SR * 1.2)
    out[:tail] += out[-tail:] * 0  # loop point is silent-ish by construction
    out[-tail:] *= np.linspace(1, 0.0, tail)
    out[:int(SR * 0.05)] *= np.linspace(0, 1, int(SR * 0.05))
    save('music', out, 0.5)


if __name__ == '__main__':
    main()
