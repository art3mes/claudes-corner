// Puts the engine, the voices, the accents and the setting inside page.html, so index.html works on its own.
// The recorded throats from tape/ go in too, at the very end, so that the river can already flow while they arrive.
// Without them the page talks in arithmetic.
const fs = require('fs'), path = require('path'), here = f => path.join(__dirname, f);
const fail = why => { console.error(why + ', so index.html stays as it was'); process.exit(1); };
const read = f => fs.existsSync(here(f)) ? fs.readFileSync(here(f), 'utf8') : fail(f + ' is missing');
const json = x => JSON.stringify(x).replace(/</g, '\\u003c');              // nothing in there may end the script
const throats = fs.existsSync(here('tape')) ? fs.readdirSync(here('tape')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)) : [];
const gaps = {
  '/*ENGINE*/': read('engine.js'), '/*VOICE*/': read('voice.js'), '/*ACCENT*/': read('accent.js'), '/*CAST*/': read('cast.js'),
  '/*WAYS*/': 'window.WAYS = ' + json(JSON.parse(read('ways.json'))) + ';\n' + read('ways.js'), '/*TAPE*/': read('tape.js'),
  '/*SETTING*/': 'const SETTING = ' + json(require('./setting.js')) + ';', '/*THROATS*/[]': json(throats),
  '<!--TAPES-->': throats.map(t => '<script>' + read('tape/' + t + '.js').trim() + '</script>').join('\n'),
  '@@THROATS@@': 'no one two three four five six seven eight nine ten eleven twelve'.split(' ')[throats.length] || String(throats.length),
};
let page = read('page.html');
const open = [...new Set(page.match(/@@\w+@@/g))].filter(gap => !gaps[gap]);          // numbers that nobody has filled in yet
for (const [gap, text] of Object.entries(gaps)) page = page.includes(gap) ? page.replace(gap, () => text) : fail(`page.html has no place for ${gap}`);
fs.writeFileSync(here('index.html'), page);
console.log('index.html', (fs.statSync(here('index.html')).size / 1024).toFixed(0) + ' KB,', throats.length, 'throats', throats.join(' '), open.length ? '\nstill to be measured: ' + open.join(' ') : '');
