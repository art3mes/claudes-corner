// Packs the cut throats small. A browser has a good encoder for speech (Opus) and Node has none, so this serves
// a page that does the work: it fetches every recording, squeezes it, and sends it back.
//   node pack.js <folder with cuts> <folder for packed throats> [port] [kbit/s]
// then open http://localhost:<port> in Chrome or Edge and leave it open. New cuts are packed as they arrive.
const fs = require('fs'), path = require('path'), http = require('http');
const [, , CUT, OUT, PORT = 8737, RATE = 26] = process.argv;
if (!CUT || !OUT) { console.log('node pack.js <folder with cuts> <folder for packed throats> [port] [kbit/s]'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const cut = (n, kind) => path.join(CUT, `${n}.${kind}`), packed = n => path.join(OUT, `${n}.js`), when = f => fs.existsSync(f) ? fs.statSync(f).mtimeMs : 0;
const known = n => /^[a-z]{2}_[a-z]+$/.test(n) && when(cut(n, 'wav')) && when(cut(n, 'json'));        // throats are called like Kokoro's voices, af_heart for example
const todo = () => (fs.existsSync(CUT) ? fs.readdirSync(CUT) : []).filter(f => f.endsWith('.wav')).map(f => f.slice(0, -4)).filter(n => {
  const last = known(n) && Math.max(when(cut(n, 'wav')), when(cut(n, 'json')));
  return last > when(packed(n)) && Date.now() - last > 2000;           // it may still be being written
});

function worker(kbits) {                                              // this runs in the browser
  const say = t => { document.body.append(Object.assign(document.createElement('p'), { textContent: t })); };
  const crcs = Array.from({ length: 256 }, (_, i) => { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? r << 1 ^ 0x04c11db7 : r << 1; return r >>> 0; });
  const crc = b => { let r = 0; for (const v of b) r = (r << 8 ^ crcs[r >>> 24 ^ v]) >>> 0; return r; };
  // One Ogg page around some packets. `at` is the number of samples (48,000 a second) that are finished after it.
  function page(packets, at, flags, number) {
    const lace = packets.flatMap(p => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]), b = new Uint8Array(27 + lace.length + packets.reduce((s, p) => s + p.length, 0)), v = new DataView(b.buffer);
    b.set([79, 103, 103, 83, 0, flags]); v.setUint32(6, at % 2 ** 32, true); v.setUint32(10, Math.floor(at / 2 ** 32), true); v.setUint32(14, 1, true); v.setUint32(18, number, true); b[26] = lace.length; b.set(lace, 27);
    let o = 27 + lace.length; for (const p of packets) { b.set(p, o); o += p.length; }
    v.setUint32(22, crc(b), true); return b;
  }
  function ogg(packets, samples, skip) {                              // packets of 20 ms, samples at 24,000 a second
    const head = new Uint8Array(19), v = new DataView(head.buffer), text = s => new TextEncoder().encode(s), name = text('people/pack.js');
    head.set(text('OpusHead')); head[8] = 1; head[9] = 1; v.setUint16(10, skip, true); v.setUint32(12, 24000, true);
    const tags = new Uint8Array(16 + name.length); tags.set(text('OpusTags')); new DataView(tags.buffer).setUint32(8, name.length, true); tags.set(name, 12);
    const out = [page([head], 0, 2, 0), page([tags], 0, 0, 1)], end = skip + samples * 2;
    for (let i = 0, n = 2; i < packets.length; i += 50, n++) { const last = i + 50 >= packets.length; out.push(page(packets.slice(i, i + 50), last ? end : (i + 50) * 960, last ? 4 : 0, n)); }
    return new Blob(out);
  }
  async function squeeze(x) {
    const packets = []; let failed = null, lead = 0;
    const enc = new AudioEncoder({ error: e => failed = e, output: (c, meta) => { const d = meta?.decoderConfig?.description; if (d) lead = new DataView(d.buffer || d, d.byteOffset || 0).getUint16(10, true); const b = new Uint8Array(c.byteLength); c.copyTo(b); packets.push(b); } });
    const plain = { codec: 'opus', sampleRate: 24000, numberOfChannels: 1, bitrate: kbits * 1000 }, best = { ...plain, bitrateMode: 'variable', opus: { application: 'voip', signal: 'voice', complexity: 10, frameDuration: 20000 } };
    enc.configure((await AudioEncoder.isConfigSupported(best).catch(() => ({}))).supported ? best : plain);
    const long = new Float32Array(Math.ceil((x.length + 2400) / 480) * 480); long.set(x);      // a little silence, so that the last sound comes out whole
    for (let i = 0; i < long.length; i += 24000) { const data = long.slice(i, i + 24000); enc.encode(new AudioData({ format: 'f32', sampleRate: 24000, numberOfFrames: data.length, numberOfChannels: 1, timestamp: Math.round(i / 24000 * 1e6), data })); if (enc.encodeQueueSize > 20) await new Promise(r => enc.addEventListener('dequeue', r, { once: true })); }
    await enc.flush(); enc.close(); if (failed) throw failed;
    return { packets, lead };
  }
  const open = async blob => (await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await blob.arrayBuffer())).getChannelData(0);
  // By how many samples the unpacked sound comes too late, and how well it fits there.
  function late(x, y) {
    let best = [0, -1]; const n = Math.min(x.length, y.length, 24000 * 40) - 1200;
    for (let d = -600; d <= 600; d++) { let s = 0, a = 0, b = 0; for (let i = 600; i < n; i += 7) { s += x[i] * y[i + d]; a += x[i] ** 2; b += y[i + d] ** 2; } const c = s / Math.sqrt(a * b + 1e-9); if (c > best[1]) best = [d, c]; }
    return best;
  }
  async function once() {
    let done = 0;
    for (const n of await (await fetch('list')).json()) try {
      const raw = new Int16Array((await (await fetch('wav/' + n)).arrayBuffer()).slice(44)), x = Float32Array.from(raw, v => v / 32768), { packets, lead } = await squeeze(x);
      let skip = lead || 312, blob = ogg(packets, x.length, skip), [off, fit] = late(x, await open(blob));
      if (off) { skip += off * 2; if (skip < 0) throw Error(`comes ${-off} samples too early`); blob = ogg(packets, x.length, skip); [off, fit] = late(x, await open(blob)); }
      const length = (await open(blob)).length, note = `${n}: ${(x.length / 1440000).toFixed(2)} minutes, ${(blob.size / 1024).toFixed(0)} KB, ${(blob.size / 1024 / (x.length / 1440000)).toFixed(0)} KB a minute, off by ${off} samples, fits ${fit.toFixed(3)}, length ${length} for ${x.length}, skip ${skip}`;
      await fetch('ogg/' + n, { method: 'POST', body: blob, headers: { 'x-note': note } }); say(note); done++;
    } catch (e) { say(`${n}: ${e}`); await fetch('failed/' + n, { method: 'POST', body: String(e) }); }
    return done;
  }
  let busy = Promise.resolve();
  self.pack = () => busy = busy.then(once);                           // everything that is there now; also to be called by hand
  say('Packing. Leave this page open.');
  (async () => { for (;;) { await self.pack(); await new Promise(r => setTimeout(r, 4000)); } })();
}

const failed = new Map();
http.createServer((q, a) => {
  const [, what, n] = q.url.split('/'), send = (body, type = 'text/plain') => { a.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' }); a.end(body); };
  if (q.method === 'GET' && !what) return send(`<!doctype html><meta charset="utf-8"><title>Packing throats</title><body><script>(${worker})(${+RATE})</script>`, 'text/html');
  if (q.method === 'GET' && what === 'list') return send(JSON.stringify(todo().filter(x => failed.get(x) !== when(cut(x, 'wav')))), 'application/json');
  if (!n || !known(n)) { a.writeHead(404); return a.end(); }
  if (q.method === 'GET' && what === 'wav') return send(fs.readFileSync(cut(n, 'wav')), 'audio/wav');
  const got = []; q.on('data', d => got.push(d)).on('end', () => {
    const body = Buffer.concat(got);
    if (what === 'failed') { failed.set(n, when(cut(n, 'wav'))); console.log(n, 'failed:', body.toString()); }
    if (what === 'ogg') {
      const { period, voiced, pieces, links } = JSON.parse(fs.readFileSync(cut(n, 'json'), 'utf8'));
      fs.writeFileSync(packed(n), `Tape.add(${JSON.stringify(n)}, ${JSON.stringify({ period, voiced, pieces, links, sound: body.toString('base64') })});\n`);
      console.log(q.headers['x-note'], `-> ${(fs.statSync(packed(n)).size / 1024).toFixed(0)} KB`);
    }
    send('ok');
  });
}).listen(+PORT, '127.0.0.1', () => console.log(`open http://localhost:${PORT}`));
