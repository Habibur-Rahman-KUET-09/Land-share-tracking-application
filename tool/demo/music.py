"""Original background music for the demo videos, made from scratch here
(nothing sampled or borrowed), so it is free to publish with them.

    make(path, length, bpm, style, start=…, outro=…, whooshes=[…])

"promo": bright pads, plucked arpeggio, bass and a light beat that starts
after the title card and drops out for the end card, with a whoosh before
each cut. "tutorial": the same chords, slower and softer, pads and a gentle
arpeggio only, to sit under a voice.
"""
import wave

import numpy as np

SR = 44100
# I–V–vi–IV in C: C, G, Am, F. MIDI notes, one chord a bar.
CHORDS = [(48, [60, 64, 67, 72]), (43, [59, 62, 67, 71]), (45, [57, 60, 64, 69]), (41, [57, 60, 65, 69])]


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env(n, a, r, sustain=1.0):
    """Attack in samples, then hold, then an exponential release tail."""
    e = np.ones(n) * sustain
    a = max(1, min(a, n))
    e[:a] = np.linspace(0, sustain, a)
    tail = np.exp(-np.arange(n - a) / max(r, 1)) * sustain
    e[a:] = tail
    return e


def tone(f, n, harmonics, decay=None, detune=0.0):
    t = np.arange(n) / SR
    out = np.zeros(n)
    for k, amp in enumerate(harmonics, 1):
        for d in ((-detune, detune) if detune else (0.0,)):
            out += amp * np.sin(2 * np.pi * f * k * (1 + d) * t + k)
            if decay:
                pass
    if decay:
        out *= np.exp(-t * decay)
    return out


def add(buf, start, x):
    i = int(start * SR)
    if i >= len(buf):
        return
    x = x[: len(buf) - i]
    buf[i:i + len(x)] += x


def reverb(x, seconds=1.6, mix=0.25, seed=1):
    rng = np.random.default_rng(seed)
    n = int(seconds * SR)
    ir = rng.standard_normal(n) * np.exp(-np.arange(n) / (n / 5.5))
    ir[:int(0.012 * SR)] = 0
    ir /= np.sqrt((ir ** 2).sum())
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[: len(x)]
    return x * (1 - mix) + wet * mix * 3


def make(path, length, bpm, style, start=0.0, outro=None, whooshes=()):
    n = int(length * SR) + SR
    beat = 60 / bpm
    bar = beat * 4
    outro = length if outro is None else outro
    soft = style == "tutorial"
    pad = np.zeros(n); pluck = np.zeros(n); bass = np.zeros(n); drums = np.zeros(n); fx = np.zeros(n)
    rng = np.random.default_rng(7)

    nbars = int(np.ceil(length / bar)) + 1
    for b in range(nbars):
        t0 = b * bar
        if t0 > length:
            break
        root, notes = CHORDS[b % 4]
        last = t0 >= outro - 1e-6
        dur = (length - t0 + 1.5) if last else bar
        m = int((dur + 0.6) * SR)
        # Pads: soft detuned stack, slow swell.
        p = sum(tone(hz(x), m, [1, 0.35, 0.18, 0.08], detune=0.003) for x in notes[:3])
        p *= env(m, int(0.35 * SR), int((dur + 0.3) * SR * (3 if last else 0.9)))
        add(pad, t0, p * 0.05)
        if last:
            add(bass, t0, tone(hz(root), m, [1, 0.3], decay=0.6) * 0.18)
            break
        # Arpeggio: eighth notes (tutorial: quarter notes), plucked.
        step = beat / (1 if soft else 2)
        pattern = [0, 1, 2, 3, 2, 1, 2, 3] if not soft else [0, 2, 1, 3]
        for i, k in enumerate(pattern):
            when = t0 + i * step
            if when >= outro:
                break
            f = hz(notes[k] + 12)
            ln = int(0.9 * SR)
            v = (0.9 if i % 2 == 0 else 0.6) * (0.55 if soft else 1.0)
            add(pluck, when, tone(f, ln, [1, 0.5, 0.25, 0.12, 0.06], decay=5.5 if not soft else 3.5) * env(ln, 60, ln) * 0.06 * v)
        if not soft and t0 + 1e-6 >= start:
            # Bass: root on eighth notes, pumping.
            for i in range(8):
                when = t0 + i * beat / 2
                if when >= outro:
                    break
                ln = int(beat / 2 * SR)
                note = root + (12 if i in (3, 7) else 0)
                add(bass, when, tone(hz(note), ln, [1, 0.45, 0.2], decay=4) * env(ln, 80, ln) * 0.16)
            # Beat: kick on every beat, clap on 2 and 4, hats on the off-beats.
            for i in range(4):
                when = t0 + i * beat
                if when >= outro:
                    break
                kn = int(0.35 * SR)
                tt = np.arange(kn) / SR
                kick = np.sin(2 * np.pi * (45 * tt + 90 * (1 - np.exp(-tt * 30)) / 30)) * np.exp(-tt * 9)
                add(drums, when, kick * 0.42)
                if i in (1, 3):
                    cn = int(0.18 * SR)
                    clap = rng.standard_normal(cn) * np.exp(-np.arange(cn) / (0.035 * SR))
                    clap = np.convolve(clap, [1, -0.9], "same")
                    add(drums, when, clap * 0.07)
                hn = int(0.05 * SR)
                hat = np.diff(rng.standard_normal(hn + 1)) * np.exp(-np.arange(hn) / (0.012 * SR))
                add(drums, when + beat / 2, hat * 0.045)
        elif soft and t0 + 1e-6 >= start:
            ln = int(bar * SR)
            add(bass, t0, tone(hz(root), ln, [1, 0.2]) * env(ln, int(0.2 * SR), ln * 0.5) * 0.07)

    # Duck the pads and bass with the kick, so the beat breathes.
    if not soft:
        pump = np.ones(n)
        for b in range(nbars * 4):
            when = b * beat
            if when < start or when >= outro:
                continue
            i = int(when * SR); ln = int(beat * SR)
            seg = 1 - 0.45 * np.exp(-np.arange(ln) / (0.09 * SR))
            pump[i:i + ln] = seg[: max(0, min(ln, n - i))]
        pad *= pump; bass *= pump
    for w in whooshes:
        ln = int(0.7 * SR)
        noise = rng.standard_normal(ln)
        sweep = np.linspace(0, 1, ln) ** 2
        # Crude rising filter: mix of smoothed and raw noise.
        smooth = np.convolve(noise, np.ones(24) / 24, "same")
        x = (smooth * (1 - sweep) + noise * sweep * 0.35) * np.sin(np.pi * np.linspace(0, 1, ln)) ** 2
        add(fx, max(0, w - 0.45), x * 0.09)

    mix = reverb(pad + pluck * 0.9, mix=0.3) + bass + reverb(drums, 0.6, 0.1, 3) + reverb(fx, 1.0, 0.3, 5)
    left = mix + reverb(pluck, 0.9, 0.2, 11) * 0.15
    right = mix + reverb(pluck, 0.9, 0.2, 13) * 0.15
    st = np.stack([left, right], 1)[: int(length * SR)]
    fade = int(1.2 * SR)
    st[-fade:] *= np.linspace(1, 0, fade)[:, None]
    st[: int(0.05 * SR)] *= np.linspace(0, 1, int(0.05 * SR))[:, None]
    st /= max(1e-9, np.abs(st).max()) / 0.89
    with wave.open(path, "wb") as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR)
        f.writeframes((st * 32767).astype("<i2").tobytes())


if __name__ == "__main__":
    make("promo-test.wav", 40, 120, "promo", start=2.0, outro=36.0, whooshes=[6, 10, 14])
    make("tutorial-test.wav", 30, 90, "tutorial", start=2.6, outro=26.0)
