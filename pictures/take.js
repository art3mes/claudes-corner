// Takes the pictures for the README. It opens the pages in a browser that nobody sees (Edge, which comes
// with Windows, or Chrome), lets them run, and writes PNG and GIF files next to this one.
//   node pictures/take.js                all of them
//   node pictures/take.js misheard       only these
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), { pathToFileURL } = require('url');
const wait = ms => new Promise(r => setTimeout(r, ms)), here = f => path.join(__dirname, f), page = f => pathToFileURL(path.join(__dirname, '..', f)).href;

// ---------------------------------------------------------------- a browser

// Parts of the browser outlive its window for a moment and hold on to their files, so look whether it worked.
async function gone(folder) {
  for (let i = 0; i < 40 && fs.existsSync(folder); i++) { await wait(250); try { fs.rmSync(folder, { recursive: true, force: true }); } catch { /* not yet */ } }
  if (fs.existsSync(folder)) console.log('could not delete', folder);
}
async function browser() {
  const { env } = process, places = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean).flatMap(p => [path.join(p, 'Microsoft/Edge/Application/msedge.exe'), path.join(p, 'Google/Chrome/Application/chrome.exe')]);
  const exe = env.BROWSER_EXE || places.find(p => fs.existsSync(p)), port = 9300 + Math.floor(Math.random() * 600), home = fs.mkdtempSync(path.join(os.tmpdir(), 'pictures-'));
  if (!exe) throw Error('no Edge and no Chrome: say where one is with BROWSER_EXE');
  const child = spawn(exe, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${home}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--mute-audio', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let tab; for (let i = 0; i < 80 && !tab; i++) { await wait(200); try { tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page'); } catch { /* not up yet */ } }
  const ws = new WebSocket(tab.webSocketDebuggerUrl), open = new Map(); let id = 0;
  await new Promise(r => ws.onopen = r);
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { open.get(d.id)(d); open.delete(d.id); } };
  const send = (method, params = {}) => new Promise((ok, no) => { open.set(++id, d => d.error ? no(Error(d.error.message)) : ok(d.result)); ws.send(JSON.stringify({ id, method, params })); });
  const run = async code => { const r = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  return {
    run,
    async open(url, width, height, scale = 1) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      await send('Page.enable'); await send('Page.navigate', { url });
      for (let i = 0; i < 100 && !await run('return document.readyState === "complete" && location.protocol !== "about:"').catch(() => false); i++) await wait(100);
      await run('await document.fonts.ready');
    },
    async shot(clip) { return Buffer.from((await send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, ...clip && { clip: { scale: 1, ...clip } } })).data, 'base64'); },
    // It often hangs up before it answers, so wait for its end and not for its answer.
    async close() { const end = new Promise(r => child.on('exit', r)); send('Browser.close').catch(() => {}); await Promise.race([end, wait(4000)]); child.kill(); await gone(home); },
  };
}

// ---------------------------------------------------------------- pictures

function unpng(b) {                                                   // the browser writes 8 bits a colour, not interlaced
  let at = 8, w, h, n; const data = [];
  while (at < b.length) { const size = b.readUInt32BE(at), kind = b.toString('latin1', at + 4, at + 8), body = b.subarray(at + 8, at + 8 + size); if (kind === 'IHDR') { w = body.readUInt32BE(0); h = body.readUInt32BE(4); n = body[9] === 6 ? 4 : 3; } if (kind === 'IDAT') data.push(body); at += 12 + size; }
  const raw = zlib.inflateSync(Buffer.concat(data)), row = w * n, x = Buffer.alloc(row * h), rgb = new Uint32Array(w * h);
  for (let y = 0; y < h; y++) {
    const how = raw[y * (row + 1)], src = y * (row + 1) + 1, to = y * row;
    for (let i = 0; i < row; i++) {
      const a = i >= n ? x[to + i - n] : 0, u = y ? x[to + i - row] : 0, c = y && i >= n ? x[to + i - row - n] : 0, p = a + u - c, da = Math.abs(p - a), du = Math.abs(p - u), dc = Math.abs(p - c);
      x[to + i] = raw[src + i] + (how === 1 ? a : how === 2 ? u : how === 3 ? a + u >> 1 : how === 4 ? da <= du && da <= dc ? a : du <= dc ? u : c : 0);
    }
  }
  for (let i = 0; i < w * h; i++) rgb[i] = x[i * n] << 16 | x[i * n + 1] << 8 | x[i * n + 2];
  return { w, h, rgb };
}

// The colours that all frames share: split the box with the widest spread until there are enough of them.
function palette(frames, many) {
  const count = new Map(); for (const { rgb } of frames) for (const c of rgb) count.set(c, (count.get(c) || 0) + 1);
  const part = (c, k) => c >> 16 - 8 * k & 255, box = list => { let best = [0, 0]; for (let k = 0; k < 3; k++) { let n = 0, s = 0, q = 0; for (const [c, m] of list) { const v = part(c, k), z = Math.sqrt(m); n += z; s += z * v; q += z * v * v; } best = [Math.max(best[0], q - s * s / n), q - s * s / n >= best[0] ? k : best[1]]; } return { list, spread: best[0], k: best[1] }; };
  const boxes = [box([...count])];
  while (boxes.length < many) {
    boxes.sort((a, b) => b.spread - a.spread); const { list, spread, k } = boxes[0]; if (spread < 1) break;
    let n = 0, s = 0; for (const [c, m] of list) { const z = Math.sqrt(m); n += z; s += z * part(c, k); }
    const low = list.filter(([c]) => part(c, k) <= s / n), high = list.filter(([c]) => part(c, k) > s / n); boxes.splice(0, 1, box(low), box(high));
  }
  return boxes.map(({ list }) => { const top = list.reduce((a, b) => b[1] > a[1] ? b : a), all = list.reduce((s, x) => s + x[1], 0); if (top[1] > all / 2) return top[0]; const mid = k => Math.round(list.reduce((s, [c, m]) => s + part(c, k) * m, 0) / all); return mid(0) << 16 | mid(1) << 8 | mid(2); });
}
function lzw(pixels, bits) {
  const out = [], clear = 1 << bits, end = clear + 1; let size = bits + 1, next = end + 1, table = new Map(), hold = 0, held = 0, now = pixels[0];
  const put = code => { hold |= code << held; held += size; while (held >= 8) { out.push(hold & 255); hold >>>= 8; held -= 8; } };
  put(clear);
  for (let i = 1; i < pixels.length; i++) {
    const key = now << 8 | pixels[i], known = table.get(key);
    if (known !== undefined) { now = known; continue; }
    put(now); now = pixels[i];
    if (next < 4096) { table.set(key, next); if (next++ === 1 << size) size++; } else { put(clear); table = new Map(); size = bits + 1; next = end + 1; }
  }
  put(now); put(end); if (held) out.push(hold & 255);
  const blocks = [Buffer.from([bits])]; for (let i = 0; i < out.length; i += 255) { const b = out.slice(i, i + 255); blocks.push(Buffer.from([b.length, ...b])); }
  return Buffer.concat([...blocks, Buffer.from([0])]);
}
// Each frame is [png, how long in hundredths of a second]. Only what changed since the frame before is written.
function gif(file, shots, colours = 128) {
  const frames = shots.map(([png, time]) => ({ ...unpng(png), time })), { w, h } = frames[0], bits = Math.ceil(Math.log2(colours)), pal = palette(frames, colours - 1), none = pal.length, near = new Map(), short = n => [n & 255, n >> 8];
  const index = c => { let i = near.get(c); if (i === undefined) { let best = Infinity; pal.forEach((p, k) => { const d = 3 * ((c >> 16) - (p >> 16)) ** 2 + 4 * ((c >> 8 & 255) - (p >> 8 & 255)) ** 2 + 2 * ((c & 255) - (p & 255)) ** 2; if (d < best) { best = d; i = k; } }); near.set(c, i); } return i; };
  const table = Buffer.alloc(3 << bits); pal.forEach((c, i) => table.writeUIntBE(c, i * 3, 3));
  const out = [Buffer.from('GIF89a'), Buffer.from([...short(w), ...short(h), 0xf0 | bits - 1, 0, 0]), table, Buffer.from([0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0])];
  let seen = null; const write = (x0, y0, x1, y1, px, time) => out.push(Buffer.from([0x21, 0xf9, 4, 1 << 2 | 1, ...short(time), none, 0, 0x2c, ...short(x0), ...short(y0), ...short(x1 - x0 + 1), ...short(y1 - y0 + 1), 0]), lzw(px, bits));
  const later = []; for (const { rgb, time } of frames) {
    const now = Uint8Array.from(rgb, index); let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let i = 0; i < now.length; i++) if (!seen || now[i] !== seen[i]) { const x = i % w, y = i / w | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) { later[later.length - 1].time += time; continue; }
    const px = []; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * w + x; px.push(seen && now[i] === seen[i] ? none : now[i]); }
    later.push({ x0, y0, x1, y1, px, time }); seen = now;
  }
  for (const f of later) write(f.x0, f.y0, f.x1, f.y1, f.px, f.time);
  out.push(Buffer.from([0x3b])); fs.writeFileSync(here(file), Buffer.concat(out));
  console.log(`${file}: ${w} x ${h}, ${later.length} frames, ${(later.reduce((s, f) => s + f.time, 0) / 100).toFixed(0)} seconds, ${(fs.statSync(here(file)).size / 1024).toFixed(0)} KB`);
}

// ---------------------------------------------------------------- scenes

// Goes from year to year and takes a picture each time. The first and the last are held a little longer.
async function film(b, file, years, set, clip, colours) {
  const shots = [];
  for (const y of years) { await b.run(`${set(y)}; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`); shots.push([await b.shot(clip), 10]); }
  shots[0][1] = 120; shots[shots.length - 1][1] = 320; gif(file, shots, colours);
}
const still = (file, png) => { fs.writeFileSync(here(file), png); console.log(`${file}: ${(png.length / 1024).toFixed(0)} KB`); };
const steps = (from, to, by) => { const out = []; for (let y = from; y < to; y += by) out.push(y); return [...out, to]; };
async function people(b, width = 1140, height = 740, scale = .75) {
  await b.open(page('people/index.html'), width, height, scale);
  while (await b.run('return document.getElementById("pass").textContent') !== 'Let time pass') await wait(200);
}
const WIDE = { x: 14, y: 12, width: 1112, height: 724 };
const SCENES = {
  async rivers(b) { await b.open(page('index.html'), 1700, 1040, .75); await wait(500); still('rivers.png', await b.shot()); },
  // Down to the islands, where the words change most.
  async wolta(b) {
    await b.open(page('delta/index.html'), 1040, 790, .8);
    await b.run(`[...document.querySelectorAll('#places button')].find(x => /islands/.test(x.textContent)).click()`); await wait(300);
    await film(b, 'wolta.gif', steps(0, 3000, 40), y => `const s = document.getElementById('year'); s.value = ${y}; s.dispatchEvent(new Event('input'))`, { x: 0, y: 0, width: 1040, height: 790 }, 64);
  },
  async misheard(b) { await people(b); await film(b, 'misheard.gif', steps(0, 2000, 20), y => `year = ${y}; show(true)`, WIDE); },
  // In 344 a child doesn't hear the h in the word for the sea.
  async ripple(b) {
    await people(b); await b.run(`word = S.WORDS.findIndex(w => w.gloss === 'sea'); $('word').value = word; study(word); visit(2357, 344); await meddle({ word, to: 'amat' }); stop(); hush(); scrollTo(0, 0)`);
    await film(b, 'ripple.gif', steps(340, 2000, 20), y => `year = ${y}; show(true)`, WIDE);
  },
  // The child who needed a new word for stones. On a narrow page whoever was tapped gets the whole width.
  async temba(b) {
    await people(b, 856, 2600, 1);
    const [top, bottom] = await b.run(`visit(11404, 1292); scrollTo(0, 0); await new Promise(r => setTimeout(r, 500)); const at = x => x.getBoundingClientRect(), all = [...$('person').children]; return [at(all[0]).top, at(all[all.findIndex(x => /^What if/.test(x.textContent)) + 1]).bottom]`);
    still('temba.png', await b.shot({ x: 11, y: top - 14, width: 530, height: Math.ceil(bottom - top + 34) }));
  },
};
if (require.main === module) Promise.all((process.argv.length > 2 ? process.argv.slice(2) : Object.keys(SCENES)).map(async name => { const b = await browser(); try { await SCENES[name](b); } finally { await b.close(); } })).catch(e => { console.error(e); process.exitCode = 1; });
else module.exports = { browser, unpng, gif, page, wait };
