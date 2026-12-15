// Confere se todo texto do jogo tem tradução em inglês e espanhol.
//   node scripts/check-i18n.mjs          lista o que falta (sai com erro se faltar algo)
//   node scripts/check-i18n.mjs --keys   imprime todas as chaves em JSON
// Chaves: o 1º argumento (string literal) de t() e tn() em src/*.js, os nomes de skins e fases,
// e o conteúdo dos elementos com data-t / os atributos com data-t-aria no index.html.
import { readFileSync, readdirSync } from 'node:fs';
import { en } from '../src/i18n/en.js';
import { es } from '../src/i18n/es.js';
import { LAGOA_STYLES } from '../src/lagoa.js';

const keys = new Set();
const lit = `'((?:[^'\\\\]|\\\\.)*)'`;
for (const f of readdirSync('src').filter((f) => f.endsWith('.js'))) {
  const src = readFileSync(`src/${f}`, 'utf8');
  for (const m of src.matchAll(new RegExp(`\\bt\\(\\s*${lit}`, 'g'))) keys.add(m[1]);
  for (const m of src.matchAll(new RegExp(`\\bt\\(\\s*\\w+\\s*\\?\\s*${lit}\\s*:\\s*${lit}`, 'g'))) { keys.add(m[1]); keys.add(m[2]); }
  for (const m of src.matchAll(new RegExp(`\\btn\\([^,]+,\\s*${lit}\\s*,\\s*${lit}`, 'g'))) { keys.add(m[1]); keys.add(m[2]); }
  if (['main.js', 'art.js', 'lagoa.js'].includes(f)) for (const m of src.matchAll(new RegExp(`\\bname:\\s*${lit}`, 'g'))) keys.add(m[1]);
}
for (const n of Object.values(LAGOA_STYLES)) keys.add(n);
const html = readFileSync('index.html', 'utf8');
// conteúdo de cada elemento com data-t, respeitando tags do mesmo nome aninhadas
for (const m of html.matchAll(/<(\w+)\b[^>]*\sdata-t(?=[\s>])[^>]*>/g)) {
  const tag = m[1], start = m.index + m[0].length;
  const re = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
  re.lastIndex = start;
  let depth = 1, end = -1, x;
  while ((x = re.exec(html))) { depth += x[1] ? -1 : 1; if (!depth) { end = x.index; break; } }
  if (end > 0) keys.add(html.slice(start, end).replace(/\s+/g, ' ').trim());
}
for (const m of html.matchAll(/aria-label="([^"]+)"[^>]*data-t-aria/g)) keys.add(m[1]);

const all = [...keys].map((k) => k.replace(/\\'/g, "'")).sort();
if (process.argv.includes('--keys')) { console.log(JSON.stringify(all, null, 1)); process.exit(0); }
const missEn = all.filter((k) => !(k in en)), missEs = all.filter((k) => !(k in es));
const extra = [...new Set([...Object.keys(en), ...Object.keys(es)])].filter((k) => !all.includes(k));
console.log(`${all.length} textos · faltam ${missEn.length} em inglês e ${missEs.length} em espanhol`);
for (const k of missEn) console.log('  en:', k);
for (const k of missEs) console.log('  es:', k);
if (extra.length) console.log('Traduções sem uso:', extra);
// marcadores {x} precisam ser os mesmos em todas as línguas
const marks = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
let bad = 0;
for (const k of all) for (const [l, d] of [['en', en], ['es', es]]) if (k in d && marks(d[k]) !== marks(k)) { bad++; console.log(`  marcadores diferentes (${l}):`, k); }
process.exit(missEn.length || missEs.length || bad ? 1 : 0);
