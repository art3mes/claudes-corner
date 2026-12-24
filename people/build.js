// Puts the engine, the voices, the accents and the setting inside page.html, so index.html works on its own.
const fs = require('fs'), path = require('path'), here = f => path.join(__dirname, f);
const page = fs.readFileSync(here('page.html'), 'utf8');
fs.writeFileSync(here('index.html'), page
  .replace('/*ENGINE*/', () => fs.readFileSync(here('engine.js'), 'utf8'))
  .replace('/*VOICE*/', () => fs.readFileSync(here('voice.js'), 'utf8'))
  .replace('/*ACCENT*/', () => fs.readFileSync(here('accent.js'), 'utf8'))
  .replace('/*SETTING*/', () => 'const SETTING = ' + JSON.stringify(require('./setting.js')) + ';'));
console.log('index.html', (fs.statSync(here('index.html')).size / 1024).toFixed(0) + ' KB');
