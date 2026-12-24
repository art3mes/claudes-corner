"""Reads who says what, writes a sound file. human.js decides, this does the talking.

    python human.py out.wav < jobs.json          (node human.js calls it with the Python in ../voicebox)

and prints how many samples each job took, with the beginning and end of each of its sentences.

A job is one person saying one text:

    text      the sounds, with a mark before every vowel that is leaned on: "wˈolta kˈelo tˈa."
    throat    whose throats she got, and how much of each: {"af_heart": .6, "if_sara": .4}
    manner    whose way of talking is nearest to her village's, in the same form
    hz        how high she talks, in the middle
    small     how small her mouth is next to that throat's: 1.25 is a child
    pace      1 is the manner's own pace, more is faster
    lively, late, end, drawl, swing      her accent, from -1 to 1, see `HABITS` in voice.js
    old       from 0 to 1
    rest      how long the breaks between sentences are: 1 is about a third of a second
    keep      only these of the texts between full stops, counted from 0 (all of them if left out)
    gap       seconds of silence afterwards
"""
import sys, json, wave
import numpy as np
from kokoro import Kokoro, RATE, FRAME

VOWELS, NOTE = 'aeiouøyəɑɐɒæɔɛɜɨɪɯʊʌœɤAIOQWYᵊᵻ', FRAME // 2          # a note is one step of the melody: 12.5 ms
EARLY = 5                                             # you hear a word start about five steps before the timing says so
semitones = lambda x: 12 * np.log2(x)


def shrink(x, k):
    """Plays it k times as fast, which makes the mouth smaller and the voice higher by the same amount."""
    if abs(k - 1) < .004: return x
    n, half, cut = int(len(x) / k), 24, min(1, 1 / k) * .97
    at = np.arange(n) * k; first = np.floor(at).astype(int); out = np.zeros(n)
    y = np.pad(x.astype(np.float64), half + 1)
    for d in range(-half, half + 1):
        t = at - first - d
        out += y[first + d + half + 1] * np.sinc(t * cut) * cut * (.5 + .5 * np.cos(np.pi * np.clip(t / (half + 1), -1, 1)))
    return out.astype(np.float32)


def rhythm(text, times, job):
    """How long every sound lasts. The manner already decided; the accent leans on it a little."""
    t, vowels = times.astype(np.float64).copy(), [i for i, c in enumerate(text) if c in VOWELS]
    for i in vowels:
        hit = text[i - 1] in 'ˈˌ' if i else False
        t[i + 1] *= (1 + .28 * job.get('drawl', 0) + .1 * job.get('swing', 0)) if hit else (1 - .24 * job.get('swing', 0) + .06 * job.get('drawl', 0))
    for i, c in enumerate(text[:-1]):                                   # time to breathe, and for you to hear what was said
        if c in '.?!,': need = (8 if c == ',' else 15) * job.get('rest', 1); t[i + 1] = max(t[i + 1], need - (t[i + 2] if text[i + 1] == ' ' else 0))
    whole, over = np.ones(len(t), int), 0.
    for i, v in enumerate(t): whole[i] = max(1, int(np.floor(v + over + .5))); over = np.clip(over + v - whole[i], -1, 1)
    return whole


def tune(text, times, height, job, dice):
    """The manner's melody, moved to where this person talks, with the accent's own habits on top."""
    hz, small, old = job['hz'], job.get('small', 1), job.get('old', 0)
    n, sings = len(height), height > 45
    if sings.sum() < 4: return height
    middle = np.median(height[sings]); firm = height > .62 * middle
    where, line = np.arange(n), semitones(np.maximum(height, 1) / middle)
    smooth = np.interp(where, where[firm], line[firm])                 # the melody without the holes
    want = np.interp(where - .055 * job.get('late', 0) * RATE / NOTE, where, smooth) * np.exp(.32 * job.get('lively', 0))
    ends, starts = np.cumsum(times) * 2, (np.cumsum(times) - times) * 2
    last = None
    for i, c in enumerate(text):                                        # what happens to the last beat of every sentence
        if c in VOWELS: last = i
        elif c in '.?!' and last is not None:
            a, b = starts[last + 1] - EARLY, ends[i] - EARLY           # vowels start less early than words: half as much
            climb = np.clip((where - a) / max(1, b - a), 0, 1) * (where < ends[i + 1])
            lift = job.get('end', 0); want += climb * (lift * (7.5 if lift > 0 else 3.4) if c != '?' else 1.5 * lift)
            last = None
    seconds = where * NOTE / RATE
    if old > 0: want += old * (.42 * np.sin(2 * np.pi * 5.3 * seconds * (1 + .06 * np.sin(1.1 * seconds)) + dice.uniform(0, 6)) + .5 * np.interp(where, where[::9], dice.normal(size=len(where[::9]))))
    want = np.clip(want, -13, 13)
    return height * 2 ** ((want - smooth) / 12) * hz / small / middle


def hush(text, begins, height, force):
    """Between two sentences people are quiet. Left to itself, it hums or hisses its way to the next word."""
    for i, c in [(-1, '.'), *enumerate(text)]:                          # -1 is the silence before the first word
        if c not in ',.?!': continue
        after = next((k for k in range(i + 1, len(text)) if text[k] not in ' ,.?!'), None)
        early = EARLY - 1 if after is not None and text[after] not in VOWELS + 'ˈˌ' else 2
        a, b = (begins[i + 1] + 1) * 2 if i >= 0 else 0, begins[-1] * 2 if after is None else (begins[after + 1] - early) * 2
        if b - a < 2: continue
        fade = min(6, b - a) if i >= 0 else 0; before = min(force[a - 1], 5)
        force[a:b] = -9.6; force[a:a + fade] = np.linspace(before, -9.6, fade); height[a + fade:b] = 0


def speak(kokoro, job):
    """One job, as samples. Also says where in them every sentence begins and ends."""
    text, small, dice = job['text'], job.get('small', 1), np.random.default_rng(job.get('seed', 0))
    throat, manner = kokoro.mix(job['throat'], len(text)), kokoro.mix(job['manner'], len(text))
    times, known, heard = kokoro.timing(text, manner, job.get('pace', 1) / small)
    times = rhythm(text, times, job)
    height, force = kokoro.melody(times, known, manner); height = tune(text, times, height, job, dice)
    begins, starts, a = np.concatenate([[0], np.cumsum(times)]), [], 0     # begins is in steps; [0] is the silence before, [i + 1] is sound i
    hush(text, begins, height, force)
    for i, c in enumerate(text):
        if c not in ' .?!' and a is not None: starts.append(max(0, begins[i + 1] - EARLY)); a = None
        elif c in '.?!': a = i
    parts = list(zip(starts, starts[1:] + [begins[-1]]))
    if job.get('keep') is None: x = kokoro.sound(times, heard, height, force, throat)
    else:
        found, parts, at = [], [parts[k] for k in job['keep']], 0
        for k, (a, b) in enumerate(parts):                             # a little more is made than needed, because a throat takes a moment to settle
            more = max(4, (48 - (b - a) + 1) // 2); start, stop = max(0, a - more), min(begins[-1], b + more)
            found.append(edges(kokoro.sound(times, heard, height, force, throat, start, stop)[(a - start) * FRAME:(b - start) * FRAME])); parts[k] = at, at + b - a; at += b - a
        x = np.concatenate(found)
    x, cut = quiet_ends(shrink(x, small))
    return loud(soften(x)), [[int(np.clip(v * FRAME / small - cut, 0, len(x))) for v in p] for p in parts]


def edges(x, ms=8):
    n = int(RATE * ms / 1000); x = x.copy(); ramp = np.linspace(0, 1, n); x[:n] *= ramp; x[-n:] *= ramp[::-1]; return x


def quiet_ends(x):
    step = RATE // 100; level = np.sqrt(np.convolve(x ** 2, np.ones(step) / step, 'same')); on = np.nonzero(level > .02 * level.max())[0]
    first = max(0, on[0] - step * 4); return edges(x[first:on[-1] + step * 9]), int(first)


def soften(x, most=-5):
    """An s from one person's throat, said with another one's force, can sting. No hiss comes closer to the vowels than this, in dB."""
    n = RATE // 50; frames = np.lib.stride_tricks.sliding_window_view(np.pad(x, n // 2), n)[::n // 2]
    power, hz = np.abs(np.fft.rfft(frames * np.hanning(n), axis=1)) ** 2, np.fft.rfftfreq(n, 1 / RATE)
    level, middle = 10 * np.log10(power.sum(1) + 1e-9), (power * hz).sum(1) / (power.sum(1) + 1e-9)
    vowels = level[(middle < 2000) & (level > level.max() - 35)]
    if len(vowels) < 4: return x
    over = np.where(middle > 4000, np.maximum(0, level - np.percentile(vowels, 75) - most), 0)
    return x * 10 ** (-np.interp(np.arange(len(x)), np.arange(len(over)) * (n // 2), over) / 20).astype(np.float32)


def loud(x, aim=.095):
    step = RATE // 50; level = np.sqrt(np.convolve(x ** 2, np.ones(step) / step, 'same')); x = x * aim / np.sqrt((level[level > .15 * level.max()] ** 2).mean())
    top = np.abs(x).max(); return np.tanh(x / .82) * .82 if top > .82 else x


def save(path, x):
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((np.clip(x, -1, 1) * 32767).astype('<i2').tobytes())


if __name__ == '__main__':
    jobs, out, where, kokoro = json.loads(sys.stdin.buffer.read().decode('utf8')), [], [], Kokoro(int(sys.argv[2]) if len(sys.argv) > 2 else 4)
    for job in jobs: x, parts = speak(kokoro, job); out += [x, np.zeros(int(RATE * job.get('gap', .5)), np.float32)]; where.append([len(out[-2]) + len(out[-1]), parts])
    save(sys.argv[1], np.concatenate(out)); print(json.dumps(where))
