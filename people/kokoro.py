"""Kokoro, taken apart so that somebody can step in halfway.

Kokoro (https://huggingface.co/hexgrad/Kokoro-82M, Apache 2.0) is a free speech model. It learnt to talk
from a few hundred hours of speech, by people and by other machines. It wants sounds, not spelling, so it
can say words that nobody has ever written down. As it comes, it goes from sounds to a voice in one go.
Here it stops twice:

    timing   how long does every sound last?
    melody   how high and how loud is the voice, 80 times a second?
    sound    what does this throat make of that?

A voice is two lists of 128 numbers. The first is the throat and only `sound` looks at it. The second is
the manner of talking and only `timing` and `melody` look at it. So a throat from one person can talk in
the manner of another, and that is all an accent on this river needs.

The model lives in ../voicebox, which is not in this repository. See the README for where to get it.
"""
import os
import numpy as np

RATE, FRAME = 24000, 600                             # samples a second, samples in one step of the timing (25 ms)
BOX = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'voicebox', 'kokoro')

# Every sound it knows, and the number it knows it by.
_TABLE = '1; 2: 3, 4. 5! 6? 9— 10… 11" 12( 13) 14“ 15” 17\u0303 18ʣ 19ʥ 20ʦ 21ʨ 22ᵝ 23ꭧ 24A 25I 31O 33Q 35S 36T 39W 41Y 42ᵊ 43a 44b 45c 46d 47e 48f 50h 51i 52j 53k 54l 55m 56n 57o 58p 59q 60r 61s 62t 63u 64v 65w 66x 67y 68z 69ɑ 70ɐ 71ɒ 72æ 75β 76ɔ 77ɕ 78ç 80ɖ 81ð 82ʤ 83ə 85ɚ 86ɛ 87ɜ 90ɟ 92ɡ 99ɥ 101ɨ 102ɪ 103ʝ 110ɯ 111ɰ 112ŋ 113ɳ 114ɲ 115ɴ 116ø 118ɸ 119θ 120œ 123ɹ 125ɾ 126ɻ 128ʁ 129ɽ 130ʂ 131ʃ 132ʈ 133ʧ 135ʊ 136ʋ 138ʌ 139ɣ 140ɤ 142χ 143ʎ 147ʒ 148ʔ 156ˈ 157ˌ 158ː 162ʰ 164ʲ 169↓ 171→ 172↗ 173↘ 177ᵻ'
NUMBER = {t[len(t.rstrip(t.lstrip('0123456789'))):]: int(t.rstrip(t.lstrip('0123456789'))) for t in _TABLE.split(' ')}
NUMBER[' '] = 16

# ---------------------------------------------------------------- taking it apart
#
# The file is a list of 2490 steps in the ONNX format, which is Protocol Buffers: every item is a number that
# says what it is, then a length, then the bytes. That is little enough to read without any library.

_TIMES, _KNOWN, _HEARD, _BY_TIME, _BY_TIME_2, _HEIGHT, _FORCE = ('/encoder/Div_output_0', '/encoder/Transpose_output_0', '/encoder/text_encoder/Transpose_2_output_0',
    '/encoder/MatMul_output_0', '/encoder/MatMul_1_output_0', '/encoder/Reshape_output_0', '/encoder/Reshape_1_output_0')
PARTS = {'timing': (['input_ids', 'style', 'speed'], [_TIMES, _KNOWN, _HEARD]), 'melody': ([_BY_TIME, 'style'], [_HEIGHT, _FORCE]), 'sound': ([_BY_TIME_2, _HEIGHT, _FORCE, 'style'], ['waveform'])}
HALF, FULL, WHOLE = 10, 1, 7                         # ONNX's names for 16-bit, 32-bit and whole numbers


def _varint(b, i):
    r = s = 0
    while True:
        c = b[i]; i += 1; r |= (c & 127) << s; s += 7
        if c < 128: return r, i


def _items(b):
    i = 0
    while i < len(b):
        key, i = _varint(b, i)
        if key & 7 == 0: v, i = _varint(b, i)
        else:
            if key & 7 == 2: n, i = _varint(b, i)
            else: n = {1: 8, 5: 4}[key & 7]
            v = b[i:i + n]; i += n
        yield key >> 3, key & 7, v


def _number(n):
    out = bytearray()
    while n > 127: out.append(n & 127 | 128); n >>= 7
    out.append(n)
    return bytes(out)


def _item(field, kind, v):
    if kind == 0: return _number(field << 3) + _number(v)
    if isinstance(v, str): v = v.encode()
    return _number(field << 3 | kind) + (_number(len(v)) if kind == 2 else b'') + bytes(v)


def _numbers(b):                                     # a stored block of numbers, with 16-bit ones written out in 32
    items = list(_items(b))
    if not any(f == 2 and v == HALF for f, _, v in items): return bytes(b)
    out = []
    for f, kind, v in items:
        if f == 2: out.append(_item(2, 0, FULL))
        elif f == 9: out.append(_item(9, 2, np.frombuffer(v, '<f2').astype('<f4').tobytes()))
        elif f == 5:
            bits, i = [], 0
            if kind == 0: bits = [v]
            else:
                while i < len(v): n, i = _varint(v, i); bits.append(n)
            out.append(_item(4, 2, np.array(bits, '<u2').view('<f2').astype('<f4').tobytes()))
        else: out.append(_item(f, kind, v))
    return b''.join(out)


def _step(b, op):                                    # one step, with any order to round to 16 bits taken out
    out = []
    for f, kind, v in _items(b):
        if f == 5:
            parts = list(_items(v)); name = next(bytes(x).decode() for g, _, x in parts if g == 1)
            v = b''.join(_item(g, k, FULL if op == 'Cast' and name == 'to' and g == 3 and x == HALF else _numbers(x) if g == 5 else x) for g, k, x in parts)
        out.append(_item(f, kind, v))
    return b''.join(out)


def take_apart(source=None, target=BOX):
    """Writes timing.onnx, melody.onnx and sound.onnx next to the model. Needed once."""
    with open(source or os.path.join(BOX, 'model_fp16.onnx'), 'rb') as f: whole = memoryview(f.read())
    top = list(_items(whole)); graph = next(v for f, _, v in top if f == 7)
    steps, store = [], {}
    for f, _, v in _items(graph):
        if f == 1:
            s = {1: [], 2: [], 4: ['']}
            for g, _, x in _items(v):
                if g in s: s[g].append(bytes(x).decode())
            steps.append((s[1], s[2], s[4][-1], v))
        elif f == 5: store[next(bytes(x).decode() for g, _, x in _items(v) if g == 8)] = v
    maker = {name: i for i, s in enumerate(steps) for name in s[1]}
    kind = lambda name, number: _item(1, 2, name) + _item(2, 2, _item(1, 2, _item(1, 0, number)))
    for part, (gets, gives) in PARTS.items():
        need, todo, held = set(), list(gives), set()
        while todo:                                  # walk back from what it gives to what it gets
            name = todo.pop()
            if name in gets or not name: continue
            if name in store: held.add(name)
            elif maker[name] not in need: need.add(maker[name]); todo.extend(steps[maker[name]][0])
        body = [_item(1, 2, _step(steps[i][3], steps[i][2])) for i in sorted(need)] + [_item(2, 2, part)] + [_item(5, 2, _numbers(store[n])) for n in sorted(held)]
        body += [_item(11, 2, kind(n, WHOLE if n == 'input_ids' else FULL)) for n in gets] + [_item(12, 2, kind(n, FULL)) for n in gives]
        with open(os.path.join(target, part + '.onnx'), 'wb') as f:
            for g, k, v in top: f.write(_item(g, k, b''.join(body) if g == 7 else v))


# ---------------------------------------------------------------- putting it to work

class Kokoro:
    def __init__(self, threads=4, box=BOX):
        import onnxruntime as ort
        ort.disable_telemetry_events()               # Microsoft's runner reports to Windows unless it is told not to
        if not all(os.path.exists(os.path.join(box, p + '.onnx')) for p in PARTS): take_apart(target=box)
        o = ort.SessionOptions(); o.intra_op_num_threads = threads; o.log_severity_level = 3
        self.run = {p: ort.InferenceSession(os.path.join(box, p + '.onnx'), o, providers=['CPUExecutionProvider']) for p in PARTS}
        self.voices = {f[:-4]: np.fromfile(os.path.join(box, 'voices', f), np.float32).reshape(-1, 256) for f in sorted(os.listdir(os.path.join(box, 'voices')))}

    def mix(self, recipe, length):
        """The 256 numbers for a mixture such as {'af_heart': .7, 'hf_alpha': .3}, for a text of `length` sounds."""
        total = sum(recipe.values())
        return sum(w / total * self.voices[name][min(length, 510) - 1] for name, w in recipe.items())[None].astype(np.float32)

    def timing(self, text, voice, speed=1.):
        ids = np.array([[0, *(NUMBER[c] for c in text), 0]], np.int64)
        times, known, heard = self.run['timing'].run(None, {'input_ids': ids, 'style': voice, 'speed': np.array([speed], np.float32)})
        return times.reshape(-1), known, heard       # in steps, not yet whole; one more at each end, for the silence around it

    def melody(self, times, known, voice):
        height, force = self.run['melody'].run(None, {_BY_TIME: np.repeat(known, times, axis=2), 'style': voice})
        return height.reshape(-1), force.reshape(-1)       # in Hz (0 where nothing hums) and in its own idea of loudness, two for every step

    def sound(self, times, heard, height, force, voice, start=0, stop=None):
        """The slow part. With `start` and `stop`, counted in steps, only that stretch is made."""
        part, notes = slice(start, stop), slice(start * 2, None if stop is None else stop * 2)
        return self.run['sound'].run(None, {_BY_TIME_2: np.repeat(heard, times, axis=2)[:, :, part], _HEIGHT: height[None, notes].astype(np.float32), _FORCE: force[None, notes].astype(np.float32), 'style': voice})[0].reshape(-1)

    def say(self, text, throat, manner=None, speed=1.):
        """Straight through, the way the model was meant to be used."""
        t, m = self.mix(throat, len(text)), self.mix(manner or throat, len(text))
        times, known, heard = self.timing(text, m, speed)
        times = np.maximum(1, np.round(times)).astype(int)
        return self.sound(times, heard, *self.melody(times, known, m), t)
