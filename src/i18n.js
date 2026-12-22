// Idiomas do jogo, no mesmo modelo do CapiBlocks: o português é o original e cada texto em português
// é a própria chave da tradução (src/i18n/en.js e src/i18n/es.js). Texto sem tradução cai no inglês e
// depois no português. Marcadores {nome} recebem os valores de args.
import { en } from './i18n/en.js';
import { es } from './i18n/es.js';
import { PORTAL } from './portal.js';

export const LANGS = [['pt', 'Português'], ['en', 'English'], ['es', 'Español']];
const KEY = 'fdd:lang';
const valid = (l) => LANGS.some(([c]) => c === l);

// ?lang= (capturas da loja) > escolha do jogador > idioma do aparelho (o que não for pt/es vira inglês)
function detect() {
  const q = new URLSearchParams(location.search).get('lang');
  if (valid(q)) return q;
  const saved = localStorage.getItem(KEY);
  if (valid(saved)) return saved;
  // no portal vale o idioma que ele informa; sem isso, inglês
  const dev = String(PORTAL ? PORTAL.locale || 'en' : (navigator.languages && navigator.languages[0]) || navigator.language || 'en').toLowerCase().slice(0, 2);
  return dev === 'pt' ? 'pt' : dev === 'es' ? 'es' : 'en';
}

export const LANG = detect();
export const LOCALE = { pt: 'pt-BR', en: 'en-US', es: 'es' }[LANG];

// CapiWisp!: a caverna virou lagoa e os fantasmas viraram filhotes. As chaves continuam as do
// Wisp! original (e o modo ?classico mostra os textos antigos); a troca é feita na saída.
export const CAPI = !new URLSearchParams(location.search).has('classico');
const SKIN_NAMES = new Set(['Fantasma', 'Ghost']); // nome de skin da loja: fica como está
const CAPI_RULES = {
  pt: [[/ACENDENDO A CAVERNA/g, 'ENCHENDO A LAGOA'], [/CAVERNA/g, 'LAGOA'], [/Caverna/g, 'Lagoa'], [/caverna/g, 'lagoa'],
    [/Fantasmas/g, 'Filhotes'], [/fantasmas/g, 'filhotes'], [/Fantasma/g, 'Filhote'], [/fantasma/g, 'filhote'], [/ no ar$/, ' na água'], [/para voar$/, 'para subir']],
  en: [[/LIGHTING UP THE CAVE/g, 'FILLING THE POND'], [/CAVES/g, 'PONDS'], [/CAVE/g, 'POND'], [/Caves/g, 'Ponds'], [/Cave/g, 'Pond'], [/caves/g, 'ponds'], [/cave/g, 'pond'],
    [/little ghost/g, 'little capy'], [/Ghosts/g, 'Pups'], [/ghosts/g, 'pups'], [/Ghost/g, 'Pup'], [/ghost/g, 'pup'], [/ in the air$/, ' in the water'], [/Hold to fly$/, 'Hold to go up']],
  es: [[/ENCENDIENDO LA CUEVA/g, 'LLENANDO LA LAGUNA'], [/CUEVA/g, 'LAGUNA'], [/Cuevas/g, 'Lagunas'], [/Cueva/g, 'Laguna'], [/cuevas/g, 'lagunas'], [/cueva/g, 'laguna'],
    [/Fantasmas/g, 'Cachorros'], [/fantasmas/g, 'cachorros'], [/Fantasma/g, 'Cachorro'], [/fantasma/g, 'cachorro'], [/ en el aire$/, ' en el agua'], [/para volar$/, 'para subir']],
};
export function capi(s) {
  if (!CAPI || typeof s !== 'string' || SKIN_NAMES.has(s)) return s;
  for (const [re, to] of CAPI_RULES[LANG]) s = s.replace(re, to);
  return s.replace(/(?<!Capi)Wisp\b/g, 'CapiWisp');
}

export function t(pt, args) {
  let s = LANG === 'pt' ? pt : LANG === 'en' ? en[pt] ?? pt : es[pt] ?? en[pt] ?? pt;
  s = capi(s);
  if (args) for (const k in args) s = s.split(`{${k}}`).join(String(args[k]));
  return s;
}
// singular ou plural: as duas formas em português são chaves próprias
export const tn = (n, um, varios, args) => t(n === 1 ? um : varios, { n, ...args });

export function setLang(l) {
  if (!valid(l)) return;
  localStorage.setItem(KEY, l);
  location.reload();
}

// textos fixos do index.html: elementos com data-t (o conteúdo em português é a chave)
// e data-t-aria / data-t-title para atributos
export function translateDom(root = document) {
  document.documentElement.lang = LOCALE;
  if (LANG === 'pt') return;
  root.querySelectorAll('[data-t]').forEach((el) => { el.innerHTML = t(el.innerHTML.replace(/\s+/g, ' ').trim()); });
  for (const a of ['aria-label', 'title', 'placeholder']) {
    root.querySelectorAll(`[data-t-${a === 'aria-label' ? 'aria' : a}]`).forEach((el) => el.setAttribute(a, t(el.getAttribute(a))));
  }
}

// 1º / 1st / 1º
export function ordinal(n) {
  if (LANG !== 'en') return `${n}º`;
  const v = n % 100, s = ['th', 'st', 'nd', 'rd'];
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// bandeira em emoji a partir do código do país (BR → 🇧🇷)
export const flag = (cc) => (/^[A-Z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map((c) => 127397 + c.charCodeAt(0))) : '');
export function countryName(cc) {
  try { return new Intl.DisplayNames([LOCALE], { type: 'region' }).of(cc) || cc; } catch { return cc; }
}
// data do dia (AAAA-MM-DD) no formato do idioma; short = sem o ano
export function fmtDay(key, short = false) {
  const opts = short ? { day: '2-digit', month: '2-digit', timeZone: 'UTC' } : { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' };
  try { return new Intl.DateTimeFormat(LOCALE, opts).format(new Date(key + 'T12:00:00Z')); } catch { return key; }
}
