"""Cuts the recording of one throat into pieces from which the page can join any word.

    python tape.py raw/af_heart cut/af_heart            add `check` to see how well it went

raw/af_heart.wav    somebody says all kinds of syllables, all on one note
raw/af_heart.json   which sounds those are, and when Kokoro was told to make them

cut/af_heart.wav    the same, but every period of the voice is now exactly equally long. Two pieces then fit
                    together wave on wave, wherever they come from
cut/af_heart.json   the pieces, counted in periods. One runs from the middle of a consonant, over a vowel, to the
                    middle of the next consonant: "m a r": [from, vowel begins, vowel ends, to]. From consonant to
                    consonant, and from and to silence (#), there are links: "l ɡ": [from, edge, to]

Vowels that creak or are only whispered are left out. If that leaves a vowel without any ending, one is made from the
inside of a word and added at the end of the sound.

Kokoro does not make a sound when it is told to, but up to an eighth of a second earlier. So the edges are found by
listening: first with a rough idea of what a stop, a hiss or a vowel looks like, then again and again with what this
throat's own sounds turned out to look like.
"""
import sys, os, json, wave
import numpy as np

RATE = 24000
VOWELS = set('aeiouøyəɑæɔɛɪʊɯAO')
KIND = {c: kind for kind, letters in {'stop': 'ptkʈ', 'soft stop': 'bdɡɖ', 'chop': 'ʧ', 'soft chop': 'ʤ', 'hiss': 'sʂʃ', 'breath': 'fθhx', 'buzz': 'zʒvðβɣ', 'scrape': 'ʁ', 'nose': 'mnŋɳ', 'flow': 'lɹ', 'tap': 'ɾr', 'glide': 'wj'}.items() for c in letters}
kind = lambda s: 'quiet' if s == '#' else 'vowel' if s[0] in VOWELS else KIND[s[0]]
SHUTS = ('stop', 'soft stop', 'chop', 'soft chop')


# ---------------------------------------------------------------- one note, exactly

def folds(x, order=26, hop=240, size=720):
    """The sound with the mouth taken away. What is left are mostly the claps of the vocal folds."""
    y = np.append(x[0], x[1:] - .97 * x[:-1]).astype(np.float64); n = len(y) // hop + 1; out = np.zeros(n * hop)
    pad = np.pad(y, (size, size + hop)); views = np.lib.stride_tricks.sliding_window_view(pad, size); window = np.hanning(size); index = abs(np.arange(order)[:, None] - np.arange(order))
    behind = np.lib.stride_tricks.sliding_window_view(pad, order + 1)
    for a in range(0, n, 400):
        at = np.arange(a, min(n, a + 400)) * hop; part = views[at + size + hop // 2 - size // 2] * window
        r = np.fft.irfft(abs(np.fft.rfft(part, 2048, axis=1)) ** 2, axis=1)[:, :order + 1]; r[:, 0] = r[:, 0] * 1.0005 + 1e-6
        c = np.linalg.solve(r[:, index], r[:, 1:, None])[:, :, 0]            # what the last few samples say about the next one
        rows = behind[(at[:, None] + np.arange(hop) + size - order)]
        out[(at[:, None] + np.arange(hop)).ravel()] = (rows[:, :, -1] - np.einsum('fsk,fk->fs', rows[:, :, -2::-1], c)).ravel()
    return out[:len(x)]


def widest(x, half):
    """The largest value within `half` samples on either side."""
    n = 2 * half + 1; pad = np.pad(x, (half, half + n)); m = len(pad) // n * n; b = pad[:m].reshape(-1, n)
    left, right = np.maximum.accumulate(b, axis=1).ravel(), np.maximum.accumulate(b[:, ::-1], axis=1)[:, ::-1].ravel()
    return np.maximum(right[:len(x)], left[n - 1:n - 1 + len(x)])


def blur(x, n):
    """The mean of the n samples around each sample."""
    s = np.cumsum(np.pad(x, (n // 2 + 1, n - n // 2 - 1))); return (s[n:] - s[:-n]) / n


def claps(x, period, slack=.045):
    """One mark for every period, on the clap of the folds. Where nothing hums the marks go on at the same pace."""
    x = x.astype(np.float64); r = folds(x); loud = np.sqrt(np.maximum(blur(x ** 2, period), 0)); high = np.percentile(loud, 95); some = loud > .1 * high
    r *= np.sign((r[some] ** 3).sum()) or 1                                  # which way up is this recording?
    y = np.convolve(np.maximum(r, 0), np.hanning(11) / 5, 'same'); y /= widest(y, period * 3 // 4) + 1e-9
    a, b = x[:-period], x[period:]; same = np.append(blur(a * b, 2 * period) / (np.sqrt(np.maximum(blur(a * a, 2 * period) * blur(b * b, 2 * period), 0)) + 1e-6), np.zeros(period)); hums = np.clip(same * 1.4 - .3, 0, 1) * np.clip(loud / (.03 * high), 0, 1)
    turn = np.exp(2j * np.pi * np.arange(len(x)) / period); wave = blur(blur(x * turn.conj(), period), period) * turn; wave /= abs(wave) + 1e-9      # the slow wave underneath
    peak = np.nonzero((y > .97) & (hums > .9) & (loud > .4 * high))[0]; home = (wave[peak]).sum(); near = (1 + (wave * home.conj()).real / (abs(home) + 1e-9)) / 2
    g = hums * near ** 2 * (.25 + .75 * y)                                   # in m, n and l the claps are faint, but the slow wave still says where they are
    give = max(2, round(slack * period)); steps = np.arange(-give, give + 1); price = .02 * (steps * 120 / period) ** 2
    best, came, block = np.zeros(len(x)), np.zeros(len(x), np.int16), period - give
    best[:period + give] = g[:period + give]
    for t in range(period + give, len(x), block):
        at = np.arange(t, min(len(x), t + block)); before = best[at[:, None] - period - steps] - price; k = before.argmax(1)
        best[at], came[at] = g[at] + before[np.arange(len(at)), k], steps[k]
    t = len(x) - period + int(best[-period:].argmax()); marks = [t]
    while t >= period + give: t -= period + int(came[t]); marks.append(t)
    return agree(x, np.array(marks[::-1], float), period)


def agree(x, marks, period, rounds=3):
    """No voice is perfectly regular. Moves every mark a few samples, until each period looks as much as possible like the
    ones beside it. The odd marks and the even ones take turns, so that they don't run after each other."""
    far = max(4, period // 20); off = 3 * period; y = np.pad(x, off).astype(np.float32); w = np.hanning(2 * period + 1).astype(np.float32); near, wide = np.arange(-period, period + 1), np.arange(-period - far, period + far + 1)
    for part in (0, 1) * rounds:
        at = np.arange(4 + part, len(marks) - 4, 2); whole = np.round(marks).astype(int); X = y[whole[:, None] + off + near]; X /= np.sqrt((X ** 2 * w).sum(1) + 1e-6)[:, None]
        others = (X[at - 1] + X[at + 1] + .5 * (X[at - 3] + X[at + 3])) * w; Y = y[whole[at, None] + off + wide]
        fit = np.stack([(Y[:, r:r + 2 * period + 1] * others).sum(1) / np.sqrt((Y[:, r:r + 2 * period + 1] ** 2 * w).sum(1) + 1e-6) for r in range(2 * far + 1)], 1) - .1 * (np.arange(-far, far + 1) / far) ** 2
        j = fit.argmax(1); i = np.clip(j, 1, 2 * far - 1); a, b, c = (fit[np.arange(len(at)), i + d] for d in (-1, 0, 1)); marks[at] = whole[at] + j - far + np.where(j == i, np.clip(.5 * (a - c) / (a - 2 * b + c - 1e-9), -.5, .5), 0)
    return marks


def even(x, marks, period, half=12, fine=512):
    """Moves time a little, so that mark k comes to lie on sample k * period."""
    at = np.clip(np.interp(np.arange((len(marks) - 1) * period + 1), np.arange(len(marks)) * period, marks), 0, len(x) - 1); first = np.floor(at).astype(np.int64); t = np.round((at - first) * fine).astype(np.int64); y = np.pad(x.astype(np.float64), half + 1); out = np.zeros(len(at))
    for d in range(1 - half, half + 1): u = np.arange(fine + 1) / fine - d; out += y[first + d + half + 1] * (np.sinc(u) * (.5 + .5 * np.cos(np.pi * np.clip(u / half, -1, 1))))[t]
    return out


# ---------------------------------------------------------------- listening, once for every period

BANDS = 14
def listen(y, period):
    """For every period: how loud it is in each of 14 bands (dB), how loud altogether, how much it hisses, how much it hums."""
    n, size = len(y) // period, max(384, int(2.6 * period)); views = np.lib.stride_tricks.sliding_window_view(np.pad(y, size), size)[np.arange(n) * period + size - size // 2]
    mel = lambda f: 1127 * np.log(1 + f / 700); hz = np.fft.rfftfreq(1024, 1 / RATE); edge = np.linspace(mel(80), mel(11000), BANDS + 2); up = (mel(hz)[None] - edge[:-2, None]) / np.diff(edge)[:-1, None]; down = (edge[2:, None] - mel(hz)[None]) / np.diff(edge)[1:, None]; tri = np.maximum(0, np.minimum(up, down))
    power = np.concatenate([abs(np.fft.rfft(views[a:a + 2000] * np.hanning(size), 1024, axis=1)) ** 2 for a in range(0, n, 2000)])
    level = 10 * np.log10(power.sum(1) + 1e-9); top = np.percentile(level, 90); bands = np.maximum(10 * np.log10(power @ tri.T + 1e-9) - top, -70); level = np.maximum(level - top, -70)
    hiss = 10 * np.log10(power[:, hz > 3800].sum(1) + 1e-7) - 10 * np.log10(power[:, (hz > 80) & (hz < 1500)].sum(1) + 1e-7)
    pad = np.pad(y, period * 2); a = np.lib.stride_tricks.sliding_window_view(pad, 2 * period)[np.arange(n) * period + period // 2]; b = np.lib.stride_tricks.sliding_window_view(pad, 2 * period)[np.arange(n) * period + 3 * period // 2]
    hum = np.clip((a * b).sum(1) / (np.sqrt((a * a).sum(1) * (b * b).sum(1)) + 1e-4), 0, 1) * (level > -45)
    return bands, level, hiss, hum


def turns(bands, reach):
    """How much the sound changes at every period, comparing a little while before with a little while after."""
    s = np.cumsum(np.pad(np.maximum(bands, -55), ((reach + 1, reach), (0, 0)), 'edge'), axis=0); before, after = (s[reach:-reach] - s[:-2 * reach]) / reach, (s[2 * reach:] - s[reach:-reach]) / reach
    return np.sqrt(((after - before) ** 2).mean(1))[:len(bands)]


def rough(state, level, hiss, hum):
    """A first idea of what each kind of sound looks like. Small means: this could be it."""
    what, part = state; q = lambda v, low, high, unit: (np.maximum(0, np.maximum(low - v, v - high)) / unit) ** 2
    if what == 'quiet' or part == 'shut' and what in ('stop', 'chop'): return q(level, -99, -30, 6)
    if part == 'shut': return q(level, -45, -13, 5) + q(hiss, -99, -18, 8)
    if part == 'go': return q(level, -40, -8, 6) + q(hiss, -12, 40, 9) + q(hum, 0, .8, .2)
    if what == 'hiss': return q(level, -28, 6, 5) + q(hiss, 6, 60, 6) + q(hum, 0, .6, .2)
    if what == 'breath': return q(level, -40, -8, 5) + q(hiss, -15, 40, 8) + q(hum, 0, .7, .2)
    if what == 'scrape': return q(level, -30, -3, 5) + q(hiss, -14, 12, 8) + q(hum, 0, .9, .2)
    if what == 'buzz': return q(level, -30, -3, 5) + q(hum, .3, 1, .2)
    if what in ('nose', 'flow', 'glide', 'tap'): return q(level, -22, -1.5, 4) + q(hiss, -99, -14, 7) + q(hum, .6, 1, .2)
    return q(level, -9, 9, 4) + q(hiss, -99, -8, 7) + q(hum, .7, 1, .2)


# ---------------------------------------------------------------- where every sound begins and ends

def edges(phones, told, period, bands, level, hiss, hum, rounds=6):
    """The edges of all sounds, in periods. `told` holds the times Kokoro was given, in periods too."""
    ms = RATE / 1000 / period; n = len(level); change = turns(bands, max(2, round(12 * ms)))
    states, guess, long = [], [], []                                         # a stop is two things: shut, and then the way out
    for (s, *_), a, b in zip(phones, told[:-1], told[1:]):
        k = kind(s); early = (60 if k == 'vowel' else 95) * ms
        if k in SHUTS: puff = .55 if 'ʰ' in s or 'chop' in k else .35; cut = a + (b - a) * (1 - puff); states += [(s, k, 'shut'), (s, k, 'go')]; guess += [a - early, cut - early * .9]; long += [cut - a, b - cut]
        else: states.append((s, k, '')); guess.append(a - (early if k != 'quiet' else 60 * ms)); long.append(b - a)
    guess, long, S = np.maximum.accumulate(np.clip(np.array(guess + [told[-1]]), 0, n)), np.array(long), len(states); reach = int(110 * ms)
    seen = np.concatenate([bands / 7, level[:, None] / 5, np.clip(hiss, -40, 30)[:, None] / 8, hum[:, None] / .2], axis=1)
    least = np.array([max(1, round({'vowel': 45, 'quiet': 5}.get(k, 18 if part != 'go' else 5) * ms)) for _, k, part in states]); at = np.round(guess).astype(int)
    for turn in range(rounds):
        if turn:                                                             # what did they look like last time?
            by = {}
            for i, (s, k, part) in enumerate(states):
                if at[i + 1] > at[i]: by.setdefault((s, part), []).append(i)
            groups = {}
            for (s, part), who in by.items(): groups.setdefault((kind(s), part), []).extend(who)
            frames = lambda who: np.concatenate([seen[at[i]:at[i + 1]] for i in who])
            whole = {g: (f.mean(0), f.var(0) + .15, len(f)) for g, f in ((g, frames(w)) for g, w in groups.items())}; model = {}
            for (s, part), who in by.items():
                f, (m, v, _) = frames(who), whole[kind(s), part]; w = len(f) / (len(f) + 40)       # a sound that is rare here borrows from its relatives
                own = f.mean(0); model[s, part] = w * own + (1 - w) * m, w * (f.var(0) + .15) + (1 - w) * v
        cost = np.zeros(1); low = np.array([0]); back = []
        for i, (s, k, part) in enumerate(states):
            a, b = low[0], min(n, int(guess[i + 1]) + reach); span = slice(a, b)
            c = np.minimum(rough((k, part), level[span], hiss[span], hum[span]), 25)
            if turn and (s, part) in model: m, v = model[s, part]; c = .5 * c + .5 * ((np.clip((seen[span] - m) ** 2 / v, 0, 12)) + np.log(v)).sum(1) * .35
            run = np.concatenate([[0], np.cumsum(c)])
            new = np.arange(max(low[0] + 1, int(guess[i + 1]) - reach), b + 1) if i < S - 1 else np.array([n]); new = new[new >= low[0] + least[i]] if i < S - 1 else new
            if not len(new): new = np.array([min(n, low[0] + least[i])])
            length = new[:, None] - low[None]; prior = 1.5 * (np.log(np.maximum(length, 1) / max(1, long[i])) / .5) ** 2 if k != 'quiet' else 0 * length
            total = cost[None] + run[np.minimum(new - a, len(run) - 1)][:, None] - run[np.minimum(low - a, len(run) - 1)][None] + prior + np.where(length < least[i], 1e6, 0)
            j = total.argmin(1); back.append((low, new, j)); near = np.minimum(new, n - 1)
            cost, low = total[np.arange(len(new)), j] - 1.1 * np.minimum(change[near], 14), new
        ends = [n]; j = int(cost.argmin()) if S else 0
        for low_, new_, choice in reversed(back): j = choice[j]; ends.append(int(low_[j]))
        at = np.array(ends[::-1])
    out, i = [], 0
    for (s, *_) in phones:                                                   # begins, opens (only what was shut), ends
        two = kind(s) in SHUTS; out.append((at[i], at[i + 1] if two else at[i], at[i + 2] if two else at[i + 1])); i += 2 if two else 1
    return out, change


# ---------------------------------------------------------------- the pieces

def middle(s, a, opens, b, level, ms):
    """Where a consonant can be cut without anybody noticing: while the mouth is shut, or where it is most itself."""
    k = kind(s)
    if k in SHUTS: return max((a + opens) // 2, opens - round(40 * ms))      # after a pause nobody hears when the mouth was shut
    if k == 'tap': return a + int(level[a:max(b, a + 1)].argmin())
    return (a + b) // 2


def settle(y, period, phones, found, mid, hum, rounds=4):
    """Two pieces meet in the middle of the same sound, so there the waves should look alike. For every sound: how far its
    wave has to move to lie on the average of all its namesakes. Gives that for every period, in samples."""
    far, half = period * 3 // 8, period * 3 // 2; spots, moves = [], []; by = {}
    for i, (p, (a, _, b)) in enumerate(zip(phones, found)):
        at = (a + b) // 2 if kind(p[0]) == 'vowel' else mid[i]
        if p[0] != '#' and hum[max(0, at - 1):at + 2].mean() > .6 and at * period > half + far and (at + 2) * period + far < len(y): by.setdefault(p[0], []).append(at)
    for who in by.values():
        if len(who) < 2: continue
        at = np.array(who) * period; views = np.stack([y[t - half - far:t + half + far + 1] for t in at]).astype(np.float32); lags = np.zeros(len(at), int); w = np.hanning(2 * half + 1).astype(np.float32)
        tiles = np.lib.stride_tricks.sliding_window_view(views, 2 * half + 1, axis=1); size = np.sqrt((tiles ** 2 * w).sum(2)) + 1e-6             # who, how far, sample
        for _ in range(rounds):
            now = tiles[np.arange(len(at)), lags + far]; now = now / (np.sqrt((now ** 2 * w).sum(1)) + 1e-6)[:, None]; mean = np.median(now, axis=0) if len(at) > 4 else now.mean(0)
            fit = (tiles * (mean * w)).sum(2) / size - .15 * (np.arange(-far, far + 1) / far) ** 2; lags = fit.argmax(1) - far
        lags = lags - int(np.median(lags)); spots += who; moves += list(lags)
    if not spots: return np.zeros(len(y) // period + 1)
    order = np.argsort(spots); return np.interp(np.arange(len(y) // period + 1), np.array(spots)[order], np.array(moves)[order])


def cut(phones, found, mid, change, level, hum, on, period):
    """The pieces and the links. Also which vowels came out badly: whispered, swallowed or creaking. Those are left out,
    the page then makes them from two halves."""
    ms = RATE / 1000 / period; pieces, links, clear, bad = {}, {}, {}, {}; n = len(level)
    def keep(box, key, numbers, sure):
        if sure > clear.get(key, -1e9): clear[key] = sure; box[key] = [int(v) for v in numbers]
    def fades(b, most):                                                      # until when can a last sound still be heard?
        e = b
        while e < min(n - 1, b + most) and level[e] > -42: e += 1
        return e
    for i in range(1, len(phones) - 1):
        (s, *_), (a, opens, b) = phones[i], found[i]; l, r = phones[i - 1][0], phones[i + 1][0]
        if kind(s) == 'vowel':
            if kind(l) == 'vowel' or kind(r) == 'vowel': continue
            if r == '#':                                                      # a last vowel fades: it ends where it is no longer a vowel to speak of
                strong = np.nonzero(level[a:b] > np.median(level[a:(a + b) // 2 + 1]) - 9)[0]; b = a + int(strong[-1]) + 1 if len(strong) else b
            start = mid[i - 1] if l != '#' else max(found[i - 1][0], a - round(25 * ms)); stop = mid[i + 1] if r != '#' else min(found[i + 1][2], fades(b, round(130 * ms)))
            if b - a < 4 or on[a:b].mean() < .7 or np.median(level[a:b]) < -15: bad[f'{l} {s} {r}'] = [int(v) for v in (start, a, b, stop)]; continue
            keep(pieces, f'{l} {s} {r}', (start, a, b, stop), change[a] + change[min(b, n - 1)] + 20 * hum[a:b].mean() - abs(np.log((b - a) / (125 * ms))) * 6)
        if kind(s) != 'vowel' and s != '#':
            if l == '#': keep(links, f'# {s}', (max(found[i - 1][0], a - round(25 * ms)), a, mid[i]), change[a])
            if r == '#': keep(links, f'{s} #', (mid[i], b, min(found[i + 1][2], fades(b, round(100 * ms)))), change[min(b, len(change) - 1)])
            elif kind(r) != 'vowel': keep(links, f'{s} {r}', (mid[i], b, mid[i + 1]), change[min(b, len(change) - 1)])
    return pieces, links, {k: v for k, v in bad.items() if k not in pieces}


def endings(y, on, pieces, hum, period):
    """At the end of a word these voices like to creak, and then no good ending is left for some vowels. For those one is
    made: the vowel from the inside of a word, best before an h, fading away. It is added at the end of the sound."""
    ms = RATE / 1000 / period; have = {k.split()[1] for k in pieces if k[-1] == '#'}; best, made = {}, {}
    for key, (a, b, c, d) in pieces.items():
        l, s, r = key.split(); like = {'breath': 5, 'stop': 2, 'chop': 0, 'soft stop': 0, 'hiss': 0}.get(kind(r), -6)
        if s in have or '#' in (l, r) or a < 4: continue
        score = like + 20 * hum[b:c].mean() + 8 * min(1.2, (c - b) / (125 * ms))
        if score > best.get(s, (0,))[0]: best[s] = score, l, a, b, c
    n = len(y) // period; sound, sings = [y[:n * period]], [on[:n]]
    for s, (_, l, a, b, c) in best.items():
        part = y[(a - 4) * period:c * period].copy(); half = (c - b) * period // 2; part[-half:] *= np.cos(np.linspace(0, np.pi / 2, half)) ** 2; part[:3 * period] *= np.linspace(0, 1, 3 * period)
        made[f'{l} {s} #'] = [n + 4, n + 4 + b - a, n + 4 + c - a, n + 6 + c - a]; sound += [part, np.zeros(4 * period)]; sings += [on[a - 4:c], np.zeros(4, bool)]; n += c - a + 8
    return np.concatenate(sound), np.concatenate(sings), made


def brightness(x, bands=(300, 700, 1200, 2000, 3000, 4000, 5500, 7500, 10000)):
    """How strong the loud humming is in each band, in dB next to the first one."""
    f = np.lib.stride_tricks.sliding_window_view(x, 720)[::240] * np.hanning(720); power = abs(np.fft.rfft(f, 1024, axis=1)) ** 2; hz = np.fft.rfftfreq(1024, 1 / RATE); loud = power.sum(1)
    hums = (loud > .03 * np.percentile(loud, 95)) & (power[:, hz < 1500].sum(1) > 4 * power[:, hz >= 3000].sum(1)); mean = np.log(power[hums] + 1e-9).mean(0)
    out = np.array([np.exp(mean[(hz >= a) & (hz < b)]).mean() for a, b in zip(bands, bands[1:])]); return 10 * np.log10(out / out[0]), np.sqrt(np.multiply(bands[:-1], bands[1:]))


def lift(y, on, free, period):
    """Held to one note a voice gets dull. `free` is the same throat with a melody of its own: hum as brightly as that."""
    (want, hz), (have, _) = brightness(free), brightness(y); more = np.clip(want - have, -3, 10); more = np.convolve(np.pad(more, 1, 'edge'), [.25, .5, .25], 'valid')
    curve = 10 ** (np.interp(np.log(np.maximum(np.fft.rfftfreq(512, 1 / RATE), 1)), np.log(hz), more) / 20); fir = np.roll(np.fft.irfft(curve), 256)[1:] * np.hanning(513)[1:-1]
    share = np.convolve(np.pad(np.repeat(on[:len(y) // period + 1].astype(float), period), (period // 2, period))[:len(y) + period], np.ones(period) / period, 'same')[:len(y)]
    return y + share * (np.convolve(y, fir, 'same') - y), more


def runs(on):
    """Which periods hum, as lengths: so many that don't, so many that do, and so on."""
    out, now, count = [], False, 0
    for v in on:
        if v == now: count += 1
        else: out.append(count); now, count = v, 1
    return [int(v) for v in out + [count]]


def read(path):
    with wave.open(path) as w: assert w.getframerate() == RATE and w.getnchannels() == 1; return np.frombuffer(w.readframes(w.getnframes()), '<i2') / 32768


def make(source, target=None):
    x, told = read(source + '.wav'), json.load(open(source + '.json', encoding='utf8')); period, phones = told['period'], [list(p) for p in told['phones']]
    if phones[0][0] != '#': phones.insert(0, ['#', False, 0, phones[0][2]])
    if phones[-1][0] != '#': phones.append(['#', False, phones[-1][3], len(x)])
    marks = claps(x, period); y = even(x, marks, period); bands, level, hiss, hum = listen(y, period)
    times = np.interp([p[2] for p in phones] + [phones[-1][3]], marks, np.arange(len(marks)))
    found, change = edges(phones, times, period, bands, level, hiss, hum); mid = [middle(p[0], *f, level, RATE / 1000 / period) for p, f in zip(phones, found)]
    marks = marks + settle(y, period, phones, found, mid, hum)[:len(marks)]; y = even(x, marks, period)
    on = np.convolve(np.pad(((hum > .55) & (level > -38)).astype(int), 1, 'edge'), np.ones(3, int), 'valid') > 1; pieces, links, bad = cut(phones, found, mid, change, level, hum, on, period)
    size = np.sqrt(np.mean([(y[a * period:b * period] ** 2).mean() for p, (a, _, b) in zip(phones, found) if kind(p[0]) == 'vowel' and b > a]))
    if os.path.exists(source + '.free.wav'): y, more = lift(y, on, read(source + '.free.wav'), period); print('brighter by', ' '.join('%.0f' % m for m in more), 'dB')
    y, sings, made = endings(y * min(.12 / size, .97 / abs(y).max()), on, pieces, hum, period)
    if target:
        with wave.open(target + '.wav', 'wb') as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((np.clip(y, -1, 1) * 32767).round().astype('<i2').tobytes())
        with open(target + '.json', 'w', encoding='utf8') as f: json.dump({'period': period, 'voiced': runs(sings), 'pieces': {**pieces, **made}, 'links': links}, f, ensure_ascii=False, separators=(',', ':'))
    return dict(x=x, y=y, marks=marks, period=period, phones=phones, told=times, found=found, change=change, bands=bands, level=level, hiss=hiss, hum=hum, on=on, pieces=pieces, links=links, bad=bad, made=made)


# ---------------------------------------------------------------- how well did it go?

def tune(y, period, where, most=4000):
    """How far the distance between two periods is from what it should be, as a share of the period."""
    where = where[(where > 3) & (where < len(y) // period - 4)]; at = where[::max(1, len(where) // most)] * period; near, far = np.arange(-period, period), period // 12
    a = y[at[:, None] - period // 2 + near]; fit = np.stack([(a * b).sum(1) / np.sqrt((b * b).sum(1) + 1e-9) for b in (y[at[:, None] + period - period // 2 + near + d] for d in range(-far, far + 1))], 1)
    return (fit.argmax(1) - far) / period


def check(m):
    ms = RATE / 1000 / m['period']; level, hiss, hum, change = m['level'], m['hiss'], m['hum'], m['change']; rows = {}
    note = lambda name, off: rows.setdefault(name, []).append(off / ms)
    for i, (p, (a, opens, b)) in enumerate(zip(m['phones'], m['found'])):
        k, w = kind(p[0]), round(60 * ms)
        if k in ('stop', 'chop') and i + 1 < len(m['phones']) and m['phones'][i + 1][0] != '#':                    # the bang after the silence is easy to see
            s = np.arange(max(1, opens - w), min(len(level) - 1, opens + w)); hi = m['bands'][:, 9:].max(1); note('a stop opens', opens - s[(hi[s] - hi[s - 1]).argmax()])
        if k == 'hiss':
            s = np.arange(max(1, a - w), min(len(level) - 1, a + w)); note('an s begins', a - s[(hiss[s] - hiss[s - 1]).argmax()])
    print('%d sounds, %d pieces, %d links, %.0f s' % (len(m['phones']), len(m['pieces']), len(m['links']), len(m['y']) / RATE))
    for name, off in rows.items(): off = np.array(off); print('  %-14s %4d times, within 25 ms of the clearest jump: %3.0f%%, middle error %+.0f ms' % (name, len(off), 100 * (abs(off) <= 25).mean(), np.median(off)))
    gaps = np.diff(m['marks']) / m['period'] - 1; on = m['on'][:len(gaps)]; after = tune(m['y'], m['period'], np.nonzero(on)[0]); print('  hums %.0f%% of the time; one period to the next was off the note by %.2f%% (typical), %.1f%% (worst in ten); now by %.2f%% and %.1f%%' % (100 * m['on'].mean(), 100 * np.median(abs(gaps[on])), 100 * np.percentile(abs(gaps[on]), 90), 100 * np.median(abs(after)), 100 * np.percentile(abs(after), 90)))
    late = [(t - f[0]) / ms for t, p, f in zip(m['told'], m['phones'], m['found']) if p[0] != '#']; print('  heard earlier than told by %.0f ms (typical), from %.0f to %.0f' % (np.median(late), np.percentile(late, 5), np.percentile(late, 95)))
    odd = [(key, v) for key, v in m['pieces'].items() if not v[0] < v[1] < v[2] <= v[3] or v[2] - v[1] < 3 or (v[2] - v[1]) / ms < 45 or (v[2] - v[1]) / ms > 260 or m['on'][v[1]:v[2]].mean() < .7 or np.median(level[v[1]:v[2]]) < -14]
    print('  suspicious: %d of %d  %s' % (len(odd), len(m['pieces']), '  '.join('%s %s' % (k, v) for k, v in odd[:25])))
    print('  endings made from the inside of a word: %s' % '  '.join(m['made']))
    print('  left out: %d  %s' % (len(m['bad']), '  '.join('%s %s' % (k, v) for k, v in list(m['bad'].items())[:25])))
    return odd


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf8')
    done = make(sys.argv[1], sys.argv[2])
    if 'check' in sys.argv: check(done)
