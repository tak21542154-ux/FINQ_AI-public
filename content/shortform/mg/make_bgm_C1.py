#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""C1 BGM + 효과음 합성 (저작권 이슈 없는 자체 합성음). 이벤트 시각은 C1_fg.jsx 의 프레임(30fps)과 맞춘다.

사용: python -X utf8 make_bgm_C1.py   →  ../assets/C1/C1_bgm_raw.wav (이후 ffmpeg loudnorm I=-16 TP=-1.5 로 C1_bgm.wav)
이벤트: 2.8s X 팝 · 6.83s/8.5s 토글 ON(벨) · 13s 캡처 진입 · 21.83s 키 카드 찢김 · 26s 문구 타격 · 30s 브랜드 카드
"""
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

sr = 48000
DUR = 35.0
N = int(sr * DUR)
rng = np.random.default_rng(7)
L = np.zeros(N)
R = np.zeros(N)
OUT = Path(__file__).resolve().parent.parent / "assets" / "C1" / "C1_bgm_raw.wav"


def tt(n):
    return np.arange(n) / sr


def add(sig, t0, pan=0.0, gain=1.0):
    i = int(t0 * sr)
    if i >= N:
        return
    n = min(len(sig), N - i)
    gl = np.cos((pan + 1) * np.pi / 4) * gain
    gr = np.sin((pan + 1) * np.pi / 4) * gain
    L[i:i + n] += sig[:n] * gl
    R[i:i + n] += sig[:n] * gr


def lp(x, fc, order=2):
    b, a = signal.butter(order, fc / (sr / 2), "low")
    return signal.lfilter(b, a, x)


def hp(x, fc, order=2):
    b, a = signal.butter(order, fc / (sr / 2), "high")
    return signal.lfilter(b, a, x)


def env_ar(n, att, rel):
    e = np.ones(n)
    a, r = int(att * sr), int(rel * sr)
    if a > 0:
        e[:a] = np.linspace(0, 1, a) ** 2
    if r > 0:
        e[-r:] *= np.linspace(1, 0, r) ** 2
    return e


def padvoice(f, dur, det=0.0035):
    t = tt(int(dur * sr))
    x = np.zeros_like(t)
    for d in (-det, 0, det):
        ph = rng.uniform(0, 2 * np.pi)
        for k in range(1, 7):
            x += np.sin(2 * np.pi * f * (1 + d) * k * t + ph * k) / k ** 1.4
    return x / 9.0


def pad(freqs, t0, dur, amp, att=1.6, rel=1.8, fc=1500):
    s = np.zeros(int(dur * sr))
    for f in freqs:
        s += padvoice(f, dur)
    s = lp(s, fc) * env_ar(len(s), att, rel) * amp
    add(s, t0, pan=-0.25)
    add(np.roll(s, int(0.011 * sr)), t0, pan=0.25)


def pluck(f, t0, amp, pan):
    t = tt(int(0.9 * sr))
    x = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * 2 * f * t) + 0.12 * np.sin(2 * np.pi * 3 * f * t)) * np.exp(-t * 7.5)
    add(lp(x, 5000) * amp, t0, pan=pan)


def bell(f, t0, amp, pan=0.0):
    t = tt(int(2.2 * sr))
    x = np.zeros_like(t)
    for r, a, dk in ((1, 1, 2.6), (2.76, 0.45, 3.4), (5.4, 0.22, 5.0), (8.93, 0.1, 7.0)):
        x += a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * dk)
    x *= amp
    x[:int(0.002 * sr)] *= np.linspace(0, 1, int(0.002 * sr))
    add(x, t0, pan=pan)


def thud(t0, amp, f0=70, f1=38, dec=5.5, dur=0.9):
    t = tt(int(dur * sr))
    f = f1 + (f0 - f1) * np.exp(-t * 18)
    x = np.sin(2 * np.pi * np.cumsum(f) / sr) * np.exp(-t * dec)
    x[:int(0.003 * sr)] *= np.linspace(0, 1, int(0.003 * sr))
    add(x * amp, t0)


def tick(t0, amp, f=1800, pan=0.0):
    t = tt(int(0.08 * sr))
    x = np.sin(2 * np.pi * f * t) * np.exp(-t * 90) + 0.3 * hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 120)
    add(x * amp, t0, pan=pan)


def whoosh(t0, dur, amp, f_lo=300, f_hi=5000, rise=True):
    n = int(dur * sr)
    x = rng.standard_normal(n)
    out = np.zeros(n)
    blk = 2048
    for i in range(0, n, blk):
        p = i / n if rise else 1 - i / n
        fc = f_lo * (f_hi / f_lo) ** p
        b, a = signal.butter(2, min(fc, 20000) / (sr / 2), "low")
        out[i:i + blk] = signal.lfilter(b, a, x[i:i + blk])
    out = hp(out, 200)
    out *= np.sin(np.linspace(0, np.pi, n)) ** (2 if rise else 1.2)
    add(out * amp, t0)


def burst(t0, dur, amp, fc=2500):
    n = int(dur * sr)
    add(hp(rng.standard_normal(n), fc) * np.exp(-tt(n) * (6 / dur)), t0, gain=amp)


def ch(*m):
    return [440 * 2 ** ((x - 69) / 12) for x in m]


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


# ---- 배드 (Dm9 → Bbmaj7 → Gm9 → D6/9) ----
pad(ch(50, 57, 60, 64, 69), 0.3, 11.5, 0.17, att=2.2)
pad(ch(46, 53, 57, 62, 65), 9.9, 11.6, 0.17, att=1.8)
pad(ch(43, 50, 53, 57, 60), 19.7, 11.6, 0.18, att=1.8)
pad(ch(50, 57, 62, 66, 69), 29.6, 5.4, 0.19, att=1.6, rel=2.2)
for m, t0, du in ((26, 0.5, 11), (22, 10.0, 11), (19, 19.8, 11), (26, 29.7, 5.2)):
    t = tt(int(du * sr))
    add(np.sin(2 * np.pi * hz(m) * t) * env_ar(len(t), 1.2, 1.5) * 0.20, t0)

# ---- 아르페지오 (92bpm 8분음) ----
step = 60 / 92 / 2
seqs = [(1.5, 10.0, [74, 77, 81, 84, 81, 77, 79, 76]), (10.0, 20.0, [70, 74, 77, 81, 77, 74, 72, 69]),
        (20.0, 30.0, [67, 70, 74, 77, 74, 70, 72, 69]), (30.0, 33.6, [74, 78, 81, 76])]
for a, b, seq in seqs:
    k, t = 0, a
    while t < b - 0.2:
        if not (21.5 < t < 22.4):  # 찢김 순간에는 비운다
            pluck(hz(seq[k % len(seq)]), t, 0.055 * (1.0 if k % 4 == 0 else 0.7), -0.6 if k % 2 == 0 else 0.6)
        k += 1
        t += step

# ---- 장면 동기 효과음 ----
tick(0.12, 0.10)
thud(1.5, 0.55)
tick(2.8, 0.16, f=900)
thud(2.8, 0.22, f0=110, f1=55)
bell(hz(88), 6.83, 0.10, -0.2)
bell(hz(95), 8.5, 0.10, 0.2)
whoosh(12.55, 0.5, 0.10, rise=True)
tick(13.0, 0.10, f=1300)
tick(20.0, 0.10, f=1100)
for k, tk in enumerate(np.arange(21.2, 21.8, 0.06)):
    tick(tk, 0.05, f=700 + 80 * (k % 3), pan=(-1) ** k * 0.3)
burst(21.83, 0.35, 0.30, fc=1800)
whoosh(21.78, 0.8, 0.10, f_lo=800, f_hi=9000, rise=False)
thud(21.83, 0.55, f0=90, f1=40)
thud(26.0, 0.6, f0=80, f1=36, dec=4.0, dur=1.2)
tick(26.0, 0.10, f=600)
bell(hz(86), 30.0, 0.12, -0.2)
bell(hz(93), 30.12, 0.09, 0.2)
bell(hz(98), 30.25, 0.07, 0.0)
whoosh(29.6, 0.5, 0.08, rise=True)

# ---- 리버브 · 마스터 ----
irn = int(2.4 * sr)
ti = tt(irn)
irL = lp(rng.standard_normal(irn), 6000) * np.exp(-ti * 2.2)
irR = lp(rng.standard_normal(irn), 6000) * np.exp(-ti * 2.2)
ramp_in = np.linspace(0, 1, int(0.02 * sr))
irL[:len(ramp_in)] *= ramp_in
irR[:len(ramp_in)] *= ramp_in
mixL = L * 0.82 + signal.fftconvolve(L, irL)[:N] * 0.012
mixR = R * 0.82 + signal.fftconvolve(R, irR)[:N] * 0.012
fade = np.ones(N)
fade[:int(0.05 * sr)] = np.linspace(0, 1, int(0.05 * sr))
fo = int(2.2 * sr)
fade[-fo:] = np.linspace(1, 0, fo) ** 1.5
mixL, mixR = hp(mixL, 30) * fade, hp(mixR, 30) * fade
pk = max(np.abs(mixL).max(), np.abs(mixR).max())
st = np.stack([mixL, mixR], 1) / pk * 0.8
st = np.tanh(st * 1.15) / np.tanh(1.15)
wavfile.write(str(OUT), sr, (st * 32767).astype(np.int16))
print("saved", OUT)
