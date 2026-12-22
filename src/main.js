import './compat.js';
import { CONFIG } from '../config.js';
import {
  Cave, Runner, Ghost, makeBot, meters, RUN_VERSION, PROT_M, H, SEG, R, START_X, FPS, hashStr, Items, GEM_COINS, ITEM_R,
  Powers, POWER_R, MINI_F, MINI_K,
} from './sim.js';
import * as net from './net.js';
import { MAG_F, MAG_REACH } from './verify.js';
import * as ads from './ads.js';
import { PORTAL, carregou } from './portal.js';
import { criarCompras, PRODUTO } from './compras.js';
import { initAnalytics, track, screen, setProps, trocarEquipe } from './analytics.js';
import { planejar, perguntar, entregues } from './lembretes.js';
import { drawCave, drawObstacle, paletteAt, phaseIndex, phaseOf, usePhases } from './art.js';
import { drawLagoon, drawLagoonObstacle, addWake, drawWakes, LAGOA_PHASES, LAGOA_STYLES } from './lagoa.js';
import { sfx, unlock, isMuted, setMuted } from './sfx.js';
import { musicUpdate, musicPause, musicOn, setMusicOn } from './music.js';
import { t, capi, CAPI, tn, LANG, LANGS, LOCALE, setLang, translateDom, ordinal, flag, countryName, fmtDay } from './i18n.js';
import { drawCapi, capiLogo } from './capi.js';
import { REDES, jogosDaLoja, linkDaLoja, escolherConvite, aoMostrar, aoRecusar, aoTocar } from './mais.js';

translateDom();

// ---------- dia ----------
const TZ = 'America/Sao_Paulo';
const LAUNCH = '2026-12-06';
const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');
// CapiWisp!: capivara-fantasma, filhotes e lagoa (src/capi.js, src/lagoa.js). ?classico mostra o Wisp! original.
if (CAPI) usePhases(LAGOA_PHASES);
// Dois jeitos de jogar, à escolha do jogador (botão no menu, lembrado no aparelho):
// em pé: o jogador sobe pela caverna e "segurar" leva para a direita;
// deitado (padrão): o modo original, da esquerda para a direita, e "segurar" sobe.
// Só a câmera muda; a simulação é a mesma, então fantasmas e ranking valem nos dois.
// ?horizontal / ?vertical forçam um modo (testes).
const ORIENT_KEY = 'fdd:orient';
let VERT = params.has('horizontal') ? false : params.has('vertical') ? true : localStorage.getItem(ORIENT_KEY) === 'v';
// direção "para cima" na tela, em coordenadas do mundo (para almas, confete e gravidade das partículas)
let UPX = VERT ? 1 : 0, UPY = VERT ? 0 : -1;
// desempenho: quantos fantasmas são desenhados (todos continuam simulados e contados)
const DRAW_GHOSTS = 40, MENU_GHOSTS = 30, MAX_PARTICLES = 350;
// os fantasmas largam um pouco depois do jogador: passam pelos mesmos pontos ~0,3 s atrás,
// então nunca ficam lado a lado com ele (e continuam batendo exatamente nos obstáculos)
const GHOST_LAG = 18;
if (params.has('anuncios') && !PORTAL) CONFIG.adsDemo = true;
function todayKey() {
  if (/^\d{4}-\d{2}-\d{2}$/.test(params.get('dia') || '')) return params.get('dia');
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const DAY = todayKey();
const GEN_VERSION = RUN_VERSION;   // regra da corrida (src/sim.js); o desenho da caverna continua seguindo o dia
const DAY_NUM = Math.round((Date.parse(DAY + 'T00:00:00Z') - Date.parse(LAUNCH + 'T00:00:00Z')) / 86400000) + 1;
const COUNTRY = ((navigator.language || '').split('-')[1] || '').toUpperCase() || null;

// ---------- skins ----------
// price 0 = de graça. season: n = prêmio de quem termina a semana em n-ésimo (ou melhor) — não se compra. As compradas ficam em fdd:owned:<id> (mesma chave das antigas premium).
// A skin vai junto com o fantasma para o servidor (só letras minúsculas); quem tiver uma versão
// antiga do app vê uma skin desconhecida como Clássico.
const SKINS = [
  { id: 'classico', name: 'Clássico', color: '#e8f4ff', price: 0 },
  { id: 'lava', name: 'Lava', color: '#ff7a3d', price: 0 },
  { id: 'limo', name: 'Limo', color: '#7ee35a', price: 0 },
  { id: 'neon', name: 'Neon', color: '#ff4fd8', price: 0 },
  { id: 'gelo', name: 'Gelo', color: '#8fe3ff', price: 600 },
  { id: 'rubi', name: 'Rubi', color: '#ff3d5e', price: 600 },
  { id: 'ametista', name: 'Ametista', color: '#a77bff', price: 1200 },
  { id: 'ouro', name: 'Ouro', color: '#ffd34d', price: 2500 },
  { id: 'brasa', name: 'Brasa', color: 'ember', season: 3 },
  { id: 'aurora', name: 'Aurora', color: 'aurora', season: 2 },
  { id: 'arco', name: 'Arco-íris', color: 'rainbow', season: 1 },
];
const skinById = Object.fromEntries(SKINS.map((s) => [s.id, s]));
// cores animadas; q = passo do tom (os fantasmas usam passos maiores, para caber no cache de desenhos)
function animColor(c, t, q = 1) {
  const h = (v) => Math.round(v / q) * q;
  if (c === 'rainbow') return `hsl(${h((t * 3) % 360)} 90% 65%)`;
  if (c === 'aurora') return `hsl(${h(225 + 75 * Math.sin(t / 45))} 85% 68%)`;
  if (c === 'ember') return `hsl(${h(18 + 16 * Math.sin(t / 7))} 100% ${58 + (q > 1 ? 0 : Math.round(6 * Math.sin(t / 3)))}%)`;
  return c;
}
function skinColor(id, t) {
  const s = skinById[id] || SKINS[0];
  return animColor(s.color, t);
}
function swatchBg(c) {
  if (c === 'rainbow') return 'conic-gradient(#ff5a5a,#ffd34d,#7ee35a,#4fc3ff,#b36bff,#ff5a5a)';
  if (c === 'aurora') return 'linear-gradient(135deg,#5cf0c8,#7b8bff 55%,#e07bff)';
  if (c === 'ember') return 'radial-gradient(circle at 40% 35%,#fff2a8,#ff7a3d 45%,#c4261d)';
  return c;
}
// rastros: só aparecem no seu Wisp (por enquanto não vão para o servidor)
const TRAILS = [
  { id: 'luz', name: 'Luz', price: 0 },
  { id: 'faisca', name: 'Faíscas', price: 500 },
  { id: 'bolhas', name: 'Bolhas', price: 1000 },
  { id: 'estrelas', name: 'Estrelas', price: 1800 },
  { id: 'fogo', name: 'Fogo', price: 3500 },
  { id: 'arco', name: 'Arco-íris', season: 1 },
  { id: 'cometa', name: 'Cometa', price: 6000 },
];
const trailById = Object.fromEntries(TRAILS.map((s) => [s.id, s]));
const TRAIL_N = 28;
// destaque no ranking: cor do nome e emblema (vão para o servidor e aparecem para todo mundo).
// A coroa não se compra: é do 1º da semana (2º e 3º ganham medalha).
const NAME_COLORS = [
  { id: 'branco', name: 'Branco', color: '#ffffff', price: 0 },
  { id: 'ciano', name: 'Ciano', color: '#6fd3ff', price: 800 },
  { id: 'menta', name: 'Menta', color: '#5cf0a8', price: 800 },
  { id: 'rosa', name: 'Rosa', color: '#ff7ae0', price: 800 },
  { id: 'laranja', name: 'Laranja', color: '#ff9a3d', price: 1500 },
  { id: 'dourado', name: 'Dourado', color: '#ffd34d', price: 3000 },
];
const BADGES = [
  { id: 'nenhum', name: 'Nenhum', icon: '', price: 0 },
  { id: 'fantasma', name: 'Fantasma', icon: '👻', price: 600 },
  { id: 'raio', name: 'Raio', icon: '⚡', price: 1200 },
  { id: 'fogo', name: 'Fogo', icon: '🔥', price: 1200 },
  { id: 'lua', name: 'Lua', icon: '🌙', price: 2000 },
  { id: 'caveira', name: 'Caveira', icon: '💀', price: 2500 },
  { id: 'diamante', name: 'Diamante', icon: '💎', price: 5000 },
];
const colorById = Object.fromEntries(NAME_COLORS.map((s) => [s.id, s]));
const badgeById = Object.fromEntries(BADGES.map((s) => [s.id, s]));
const nameColorOf = (id) => (colorById[id] || NAME_COLORS[0]).color;
const badgeOf = (id) => (badgeById[id] || BADGES[0]).icon;
const SEASON_MARK = ['', '👑', '🥈', '🥉'];

// ---------- carteira ----------
// 'server': moedas e itens valem pelo servidor (o aparelho guarda uma cópia);
// 'local': servidor sem a carteira ainda, ou ?debug: tudo só no aparelho, como antes;
// 'offline': sem conexão agora: dá para jogar, mas comprar espera a internet voltar.
let walletMode = net.online() && !DEBUG ? 'offline' : 'local';
const PEND_KEY = 'fdd:coins:pend';   // moedas de corridas que não chegaram ao servidor
function localOwnedList() {
  const out = [];
  for (const kind of Object.keys(OWN_PREFIX)) for (const id of Object.keys(catalog(kind)))
    if (catalog(kind)[id].price > 0 && localStorage.getItem(ownKey(kind, id))) out.push(`${kind}:${id}`);
  return out;
}
function applyWallet(st) {
  setCoins(Number(st.coins) || 0);
  const mine = new Set(st.owned || []);
  for (const kind of Object.keys(OWN_PREFIX)) for (const id of Object.keys(catalog(kind))) {
    const it = catalog(kind)[id];
    if (it.price === 0) continue;
    if (mine.has(`${kind}:${id}`)) localStorage.setItem(ownKey(kind, id), '1');
    else localStorage.removeItem(ownKey(kind, id));
  }
  if (st.ads != null) localStorage.setItem(shopAdKey(), String(st.ads));
  // usando algo que não é mais seu: volta para o grátis
  for (const [tab, free] of [['skins', 'classico'], ['trails', 'luz'], ['colors', 'branco'], ['badges', 'nenhum']]) {
    const tb = TABS[tab];
    if (tb && !owned(tb.kind, tb.get())) tb.set(free);
  }
}
async function syncWallet() {
  if (!net.online() || DEBUG) return;
  try {
    let st = await net.walletState(PID);
    if (!st.migrated) st = await net.walletMigrate(PID, coins, localOwnedList());
    const pend = Number(localStorage.getItem(PEND_KEY) || 0);
    if (pend > 0) {
      const r = await net.walletOffline(PID, pend);
      localStorage.removeItem(PEND_KEY);
      st.coins = r.coins;
    }
    walletMode = 'server';
    applyWallet(st);
  } catch (e) {
    walletMode = net.missingFn(e) ? 'local' : 'offline';
    if (walletMode === 'offline') console.warn('carteira indisponível', e);
  }
  if (cur === 'skinsScr') renderSkins();
}

const OWN_PREFIX = { skin: 'fdd:owned:', trail: 'fdd:owned:rastro:', color: 'fdd:owned:cor:', badge: 'fdd:owned:emblema:' };
const ownKey = (kind, id) => OWN_PREFIX[kind] + id;
const catalog = (kind) => ({ skin: skinById, trail: trailById, color: colorById, badge: badgeById })[kind];
function owned(kind, id) {
  const it = catalog(kind)[id];
  return !!it && (it.price === 0 || !!localStorage.getItem(ownKey(kind, id)));
}
const seasonText = (it) => t('Prêmio do {n}º lugar da semana', { n: it.season });
let trailId = localStorage.getItem('fdd:rastro') || 'luz';
if (!owned('trail', trailId)) trailId = 'luz';
let colorId = localStorage.getItem('fdd:cor') || 'branco';
if (!owned('color', colorId)) colorId = 'branco';
let badgeId = localStorage.getItem('fdd:emblema') || 'nenhum';
if (!owned('badge', badgeId)) badgeId = 'nenhum';

// desenha o rastro a partir das últimas posições (pts, do mais velho ao mais novo); k = escala do Wisp
function drawTrail(g, pts, id, col, t, k = 1) {
  const n = pts.length;
  if (!n) return;
  const rnd = (i) => { const v = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return v - Math.floor(v); };
  g.save();
  if (id === 'cometa') {
    g.lineCap = 'round';
    for (let i = 1; i < n; i++) {
      const tt = i / n;
      g.globalAlpha = 0.55 * tt; g.strokeStyle = col; g.lineWidth = R * 1.7 * tt * k;
      g.beginPath(); g.moveTo(pts[i - 1].x, pts[i - 1].y); g.lineTo(pts[i].x, pts[i].y); g.stroke();
      g.globalAlpha = 0.7 * tt; g.strokeStyle = '#fff'; g.lineWidth = R * 0.6 * tt * k;
      g.beginPath(); g.moveTo(pts[i - 1].x, pts[i - 1].y); g.lineTo(pts[i].x, pts[i].y); g.stroke();
    }
  } else if (id === 'fogo') {
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < n; i++) {
      const tt = (i + 1) / n, fl = Math.sin(t * 0.6 + i * 1.7) * 3 * (1 - tt);
      g.globalAlpha = 0.45 * tt;
      g.fillStyle = tt > 0.75 ? '#fff2a8' : tt > 0.4 ? '#ff9a3d' : '#ff3d3d';
      g.beginPath(); g.arc(pts[i].x, pts[i].y + fl, R * (0.2 + 0.8 * tt) * k, 0, 7); g.fill();
    }
  } else if (id === 'arco') {
    for (let i = 0; i < n; i++) {
      const tt = (i + 1) / n;
      g.globalAlpha = 0.5 * tt;
      bola(g, pts[i].x, pts[i].y, R * (0.25 + 0.6 * tt) * k, `hsl(${Math.round(i * 14 + t * 4) % 360 & ~3} 95% 62%)`);
    }
  } else {
    // luz (padrão) e a base dos outros
    const m = Math.min(16, n), base = id === 'luz' ? 0.22 : 0.13;
    for (let i = n - m; i < n; i++) {
      const tt = (i - (n - m) + 1) / m;
      g.globalAlpha = base * tt;
      bola(g, pts[i].x, pts[i].y, R * (0.3 + 0.55 * tt) * k, col);
    }
    if (id === 'faisca') {
      g.lineCap = 'round'; g.lineWidth = 1.6;
      for (let i = 0; i < n; i += 2) {
        const tt = (i + 1) / n, seed = i + Math.floor(t / 4) * 31, s = (1.5 + 3.5 * tt) * k;
        const x = pts[i].x + (rnd(seed) - 0.5) * 14, y = pts[i].y + (rnd(seed + 7) - 0.5) * 18;
        g.globalAlpha = 0.9 * tt; g.strokeStyle = i % 4 ? '#fff' : col;
        g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s); g.stroke();
      }
    } else if (id === 'bolhas') {
      g.lineWidth = 1.6;
      for (let i = 0; i < n; i += 3) {
        const tt = (i + 1) / n, off = Math.sin(i * 0.9 + t / 9) * 6;
        g.globalAlpha = 0.75 * tt; g.strokeStyle = '#dff8ff';
        g.beginPath(); g.arc(pts[i].x, pts[i].y + off, (2 + 6 * (1 - tt)) * k, 0, 7); g.stroke();
      }
    } else if (id === 'estrelas') {
      for (let i = 1; i < n; i += 4) {
        const tt = (i + 1) / n, s = (2.5 + 4 * tt) * k, rot = t / 12 + i;
        g.globalAlpha = 0.95 * tt; g.fillStyle = i % 8 === 1 ? '#fff3a0' : col;
        g.beginPath();
        for (let j = 0; j < 10; j++) {
          const a = rot + (j * Math.PI) / 5, r = j % 2 ? s * 0.45 : s;
          g.lineTo(pts[i].x + Math.cos(a) * r, pts[i].y + Math.sin(a) * r);
        }
        g.closePath(); g.fill();
      }
    }
  }
  g.restore();
}

// ---------- armazenamento local ----------
const LS_KEY = `fdd:v${GEN_VERSION}:${DAY}`;
const store = Object.assign({ best: 0, plays: 0, runs: [] }, JSON.parse(localStorage.getItem(LS_KEY) || '{}'));
const saveStore = () => localStorage.setItem(LS_KEY, JSON.stringify(store));
let skin = localStorage.getItem('fdd:skin') || 'classico';
// identidade anônima do aparelho (para o ranking) e apelido escolhido
function makeId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
let PID = localStorage.getItem('fdd:pid');
if (!PID) { PID = makeId(); localStorage.setItem('fdd:pid', PID); }
let nick = localStorage.getItem('fdd:nick') || '';
// moedas juntadas nas cavernas (gastas na loja)
// ---------- objetivo do dia: três estrelas (a terceira é a chegada) ----------
const STARS = [200, 400, 800];
const starsOf = (m) => STARS.filter((s) => m >= s).length;
const starText = (n) => '★'.repeat(n) + '☆'.repeat(STARS.length - n);
// o guia "segure / solte" acompanha a largada até o jogador conquistar a primeira estrela da vida
let guia = !localStorage.getItem('fdd:guia');
let coins = Number(localStorage.getItem('fdd:coins') || 0);
const addCoins = (n) => { coins += n; localStorage.setItem('fdd:coins', String(coins)); };
const setCoins = (n) => { coins = n; localStorage.setItem('fdd:coins', String(coins)); };
if (!owned('skin', skin)) skin = 'classico';

// ---------- elementos ----------
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d', { alpha: false });   // opaco: a tela não precisa ser misturada com o fundo da página
const mainCtx = ctx;
const screens = {};
for (const id of ['start', 'over', 'cont', 'ad', 'rank', 'stats', 'skinsScr', 'help', 'mais', 'semAds']) screens[id] = $(id);
let cur = null, prev = null;
function show(name) { cur = name; for (const k in screens) screens[k].classList.toggle('on', k === name); if (name && name !== 'ad') screen(name); }
// abre uma subtela lembrando de onde veio (menu ou fim de partida)
function go(name) {
  prev = cur;
  if (name === 'semAds') track('compra_vista', { onde: cur === 'start' ? 'menu' : 'loja' });
  show(name);
  if (name === 'rank') openRank();
  if (name === 'stats') renderStats();
  if (name === 'skinsScr') { renderSkins(); if (!$('shopAdBtn').hidden) track('ad_offer', { onde: 'loja' }); }
  if (name === 'mais') track('mais_jogos_visto', { jogo: 'todos', onde: 'menu' });
}
function back() { show(prev && prev !== cur ? prev : 'start'); }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1800); }

// ---------- estado ----------
const cave = new Cave(DAY);
const items = new Items(cave, DAY);   // moedas e cristais do dia
const powers = new Powers(cave, DAY); // poderes especiais do dia
let pool = [];          // registros de fantasmas (outros jogadores / bots)
let ghosts = [];        // Ghost em reprodução nesta partida
let player, run, state = 'loading', countdownT = 0, sessionPlays = 0;
let particles = [], deathMarks = [], shake = 0, frameT = 0, trail = [];
const input = { down: false };
// nas primeiras partidas a etiqueta "VOCÊ" fica mais tempo na tela
let introRuns = Number(localStorage.getItem('fdd:intro') || 0);

function newRun() {
  player = new Runner(cave, powers);
  run = { inputs: [], revives: [], death_frame: 0, distance: 0, skin, finalized: false, coins: 0, stars: 0, bumps: 0, got: new Set(), slow: 0, mag: 0, powers: 0 };
  const own = store.runs.slice(-5).map((r) => ({ ...r, own: true }));
  const list = pool.slice(0, CONFIG.ghostLimit).concat(own);
  // todos são simulados (contagem e estatística), mas só uma amostra é desenhada: as suas sempre aparecem
  ghosts = list.map((rec, i) => { const g = new Ghost(cave, rec, powers); g.own = !!rec.own; g.show = g.own || i < DRAW_GHOSTS; return g; });
  particles = []; deathMarks = []; shake = 0; trail = []; resetFx();
  aquecerSprites(ghosts);
}

// ---------- vitrine do menu: os fantasmas de hoje voando no fundo ----------
let attract = null;
function resetAttract() {
  const recs = pool.slice(0, MENU_GHOSTS);
  attract = { ghosts: recs.map((rec) => new Ghost(cave, rec, powers)), camX: START_X, camY: H / 2, marks: [], wait: 0 };
}
function stepAttract() {
  if (!attract) return;
  let lead = -1, leadY = H / 2;
  attract.px = attract.camX; attract.py = attract.camY;
  for (const g of attract.ghosts) {
    g.r.px = g.r.x; g.r.py = g.r.y;
    if (g.rec.nick) leaderHist(g);
    if (g.step()) { burst(g.r.x, g.r.y, ghostColor(g.rec.skin, frameT), 6, 2.2, 0.3); attract.marks.push({ x: g.r.x, y: g.r.y }); }
    if (!g.dead && !g.gone && g.r.x > lead) { lead = g.r.x; leadY = g.r.y; }
  }
  if (lead < 0) { if (++attract.wait > 90) resetAttract(); return; }
  // a câmera segue o grupo da frente sem dar trancos
  attract.camX += (lead - 60 - attract.camX) * 0.05;
  attract.camY += (leadY - attract.camY) * 0.03;
}

// ---------- carregamento ----------
// a tela de abertura fica pelo menos um instante, até as fontes chegarem
const bootT0 = performance.now();
const bootDone = Promise.all([
  document.fonts ? Promise.all([document.fonts.load('40px "Lilita One"'), document.fonts.load('600 16px Fredoka')]).catch(() => {}) : null,
]).then(() => new Promise((r) => setTimeout(r, Math.max(0, 1100 - (performance.now() - bootT0)))));
// os primeiros quadros da lagoa são os mais pesados (blocos e carimbos ainda por desenhar):
// saem por trás da tela de abertura, que só some depois de alguns quadros seguidos em dia (ou 0,7 s)
const assentar = () => new Promise((ok) => {
  const t0 = performance.now(); let ant = t0, bons = 0;
  const f = (n) => { bons = n - ant < 25 ? bons + 1 : 0; ant = n; if (bons >= 8 || performance.now() - t0 > 700) ok(); else requestAnimationFrame(f); };
  requestAnimationFrame(f);
  setTimeout(ok, 900);   // app em segundo plano: sem quadros, segue assim mesmo
});
function hideLoading() {
  carregou();
  const l = $('loading'); if (!l) return;
  l.classList.add('done');
  setTimeout(() => l.remove(), 700);
}
// versão de portal: só lê os filhotes do dia, e não espera mais que 3 s por eles (os bots completam)
const filhotesDoPortal = () => Promise.race([
  net.fetchGhosts(DAY, GEN_VERSION, CONFIG.ghostLimit).catch((e) => { console.warn('Falha ao buscar fantasmas', e); return []; }),
  new Promise((ok) => setTimeout(ok, 3000, [])),
]);
async function load() {
  $('dayLabel').textContent = `${t('Caverna #{n}', { n: DAY_NUM })} · ${fmtDay(DAY)}`;
  // líderes da semana: a melhor corrida de hoje de cada um, sempre na caverna e com nome
  const [real, leaders] = net.online() ? await Promise.all([
    net.fetchGhosts(DAY, GEN_VERSION, CONFIG.ghostLimit).catch((e) => { console.warn('Falha ao buscar fantasmas', e); return []; }),
    net.fetchLeaderGhosts(DAY, GEN_VERSION).catch((e) => { console.warn('Sem fantasmas dos líderes', e); return []; }),
  ]) : [PORTAL ? await filhotesDoPortal() : [], []];
  const lk = (r) => `${r.death_frame}:${r.inputs.length}:${r.distance}`, lset = new Set(leaders.map(lk));
  pool = real.filter((r) => !lset.has(lk(r)));
  // Modo demo (ou dia com poucos jogadores): completa com bots, que nunca entram no ranking online.
  const want = net.online() ? Math.min(CONFIG.botFill ?? 150, CONFIG.ghostLimit) : CONFIG.ghostLimit;
  const nBots = Math.max(0, want - real.length);
  const botCount = Number(params.get('bots')) || nBots;
  // em fatias curtas, para a tela de abertura não congelar
  let fatia = performance.now();
  for (let i = 0; i < botCount; i++) {
    pool.push(makeBot(cave, hashStr(DAY) + i * 7919));
    if (performance.now() - fatia > 6) { await new Promise((ok) => setTimeout(ok)); fatia = performance.now(); }
  }
  pool.sort(() => Math.random() - 0.5);
  pool.unshift(...leaders);   // na frente: entram sempre e são desenhados
  if (PORTAL) $('ghostLabel').textContent = real.length >= 5 ? t('{n} fantasmas na caverna hoje', { n: real.length }) : '';
  else $('ghostLabel').textContent = net.online()
    ? (real.length >= 5 ? t('{n} fantasmas na caverna hoje', { n: real.length }) : t('Seja um dos primeiros fantasmas de hoje'))
      + (leaders.length ? ' · ' + tn(leaders.length, '{n} líder da semana', '{n} líderes da semana') : '')
    : t('{n} fantasmas (modo demo)', { n: pool.length });
  newRun();
  resetAttract();
  state = 'ready';
  $('playBtn').disabled = false;
  updateBest();
  refreshCurve();
  await bootDone;
  await assentar();
  if (PORTAL && !introRuns) arm();   // no portal, quem nunca jogou cai direto na lagoa, com o guia na tela
  else show('start');
  hideLoading();
}

function updateBest() {
  $('bestLabel').textContent = store.best ? t('Seu recorde hoje: {m} m', { m: store.best }) : '';
  paintStars($('starsToday'), starsOf(store.best));
  // sequência de dias: acesa se já jogou hoje, apagada (mas visível) se ainda falta jogar para não perder
  const st = streakInfo();
  const el = $('streakPill');
  el.hidden = st.current < 1;
  el.classList.toggle('cold', !st.today);
  el.title = st.today ? tn(st.current, '{n} dia seguido', '{n} dias seguidos') : t('Jogue hoje para manter a sequência de {n}', { n: st.current });
  $('streakNum').textContent = st.current;
}

// as três estrelas, com a distância de cada uma; n = quantas já são do jogador
function paintStars(box, n) {
  box.replaceChildren(...STARS.map((m, i) => {
    const s = Object.assign(document.createElement('span'), { className: i < n ? 'on' : '' });
    s.append(Object.assign(document.createElement('i'), { textContent: '★' }), `${m} m`);
    return s;
  }));
  box.setAttribute('aria-label', t('{n} de 3 estrelas hoje', { n }));
}

// ---------- loja ----------
// Toque num item para ver na prévia; o botão embaixo usa ou compra.
let shopTab = 'skins', shopSel = null;
const SHOP_AD_COINS = 50, SHOP_AD_MAX = 3;
const shopAdKey = () => `fdd:shopad:${DAY}`;
const TABS = {
  skins: { kind: 'skin', list: SKINS, get: () => skin, set: (id) => { skin = id; localStorage.setItem('fdd:skin', id); if (run && !run.finalized && state !== 'playing') run.skin = id; } },
  trails: { kind: 'trail', list: TRAILS, get: () => trailId, set: (id) => { trailId = id; localStorage.setItem('fdd:rastro', id); syncStyle(); } },
  colors: { kind: 'color', list: NAME_COLORS, get: () => colorId, set: (id) => { colorId = id; localStorage.setItem('fdd:cor', id); syncStyle(); } },
  badges: { kind: 'badge', list: BADGES, get: () => badgeId, set: (id) => { badgeId = id; localStorage.setItem('fdd:emblema', id); syncStyle(); } },
};
const SHOP_NOTES = {
  skin: 'Sua skin aparece no seu fantasma para todo mundo que joga depois de você.',
  trail: 'O rastro aparece atrás do seu Wisp e, se você estiver entre os líderes da semana, no seu fantasma.',
  color: 'A cor do seu nome no ranking e no seu fantasma, para todo mundo ver.',
  badge: 'O emblema aparece ao lado do seu nome no ranking. A coroa 👑 é só do 1º da semana!',
};
function renderSkins() {
  const tab = TABS[shopTab], kind = tab.kind, using = tab.get();
  const list = PORTAL ? tab.list.filter((s) => !s.season) : tab.list;   // no portal não há ranking, nem prêmio dele
  if (!shopSel || shopSel.kind !== kind) shopSel = { kind, id: using };
  for (const b of document.querySelectorAll('#shopTabs .tab')) b.classList.toggle('on', b.dataset.tab === shopTab);
  $('shopCoins').textContent = coins;
  const box = $('skins'); box.innerHTML = '';
  for (const s of list) {
    const wrap = document.createElement('div'); wrap.className = 'item';
    const b = document.createElement('button');
    b.className = 'skin' + (s.id === shopSel.id ? ' sel' : '') + (kind !== 'skin' ? ' trailsw' : '');
    b.title = t(s.name);
    if (kind === 'skin') b.style.background = swatchBg(s.color);
    else if (kind === 'trail') {
      const c = document.createElement('canvas'); c.width = 92; c.height = 92; b.appendChild(c);
      const g = c.getContext('2d'); g.scale(2, 2);
      const pts = []; for (let i = 0; i < TRAIL_N; i++) pts.push({ x: 2 + i * 1.3, y: 23 + Math.sin(i / 4) * 6 });
      drawTrail(g, pts, s.id, skinColor(skin, 0), 40, 0.75);
    } else if (kind === 'color') {
      b.innerHTML = `<span class="swtxt" style="color:${s.color}">Aa</span>`;
    } else {
      b.innerHTML = `<span class="swtxt">${s.icon || '—'}</span>`;
    }
    const tag = document.createElement('span'); tag.className = 'price';
    if (s.id === using) tag.textContent = '✓';
    else if (owned(kind, s.id)) tag.textContent = '';
    else if (s.season) { tag.textContent = `🏆 ${s.season}º`; tag.classList.add('season'); }
    else { tag.innerHTML = `<i class="coin"></i>${s.price}`; if (coins < s.price) tag.classList.add('poor'); }
    b.onclick = (e) => { e.stopPropagation(); shopSel = { kind, id: s.id }; track('shop_view', { kind, id: s.id }); renderSkins(); };
    wrap.append(b, tag); box.appendChild(wrap);
  }
  // linha de compra
  const it = catalog(kind)[shopSel.id];
  const btn = $('buyBtn'), has = owned(kind, it.id);
  $('skinName').textContent = t(it.name);
  btn.disabled = false; btn.className = 'buy';
  if (it.id === using) { btn.textContent = t('Em uso'); btn.disabled = true; }
  else if (has) btn.textContent = t('Usar');
  else if (it.season) { btn.textContent = t('Só no pódio'); btn.disabled = true; }
  else if (coins >= it.price) { btn.textContent = t('Comprar · {n} moedas', { n: it.price }); btn.className = 'buy gold'; }
  else { btn.textContent = t('Faltam {n} moedas', { n: it.price - coins }); btn.disabled = true; }
  $('shopNote').textContent = it.season && !has ? seasonText(it) + ' — ' + t('não está à venda.') : PORTAL ? '' : t(SHOP_NOTES[kind]);
  if ((kind === 'color' || kind === 'badge') && !nick) $('shopNote').textContent += ' ' + t('(Escolha um apelido no Ranking para aparecer.)');
  // vídeo por moedas (poucas vezes por dia)
  const used = Number(localStorage.getItem(shopAdKey()) || 0);
  $('shopAdBtn').hidden = !ads.rewardedAvailable() || used >= SHOP_AD_MAX;
  $('shopAdBtn').textContent = t('▶ +{n} moedas (vídeo) · {l}/{m}', { n: SHOP_AD_COINS, l: SHOP_AD_MAX - used, m: SHOP_AD_MAX });
  startShopPreview();
}
let buying = false;
async function shopBuyOrUse() {
  const kind = shopSel.kind, it = catalog(kind)[shopSel.id];
  if (!owned(kind, it.id)) {
    if (it.season || coins < it.price || buying) return;
    if (walletMode === 'offline') { toast(t('Precisa de internet para comprar.')); syncWallet(); return; }
    if (walletMode === 'server') {
      buying = true; $('buyBtn').disabled = true;
      try { applyWallet(await net.walletBuy(PID, kind, it.id)); }
      catch (e) {
        buying = false;
        toast(/insuficiente/.test(e.message) ? t('Moedas insuficientes.') : t('Não deu para comprar agora. Tente de novo.'));
        syncWallet().then(renderSkins); return;
      }
      buying = false;
      if (!owned(kind, it.id)) { renderSkins(); return; }
    } else {
      addCoins(-it.price);
      localStorage.setItem(ownKey(kind, it.id), '1');
    }
    track('shop_buy', { kind, id: it.id, price: it.price, coins_left: coins });
    sfx('record');
    toast(t('{item} é seu! ✨', { item: t(it.name) }));
  } else track('shop_use', { kind, id: it.id });
  TABS[shopTab].set(it.id);
  renderSkins();
}
// manda rastro, cor do nome e emblema para o servidor (só quem tem apelido aparece)
function syncStyle() {
  if (!net.online() || DEBUG || !nick) return;
  net.setStyle(PID, trailId === 'luz' ? null : trailId, colorId === 'branco' ? null : colorId, badgeId === 'nenhum' ? null : badgeId)
    .catch((e) => console.warn('estilo não salvo', e));
}
async function shopAd() {
  const used = Number(localStorage.getItem(shopAdKey()) || 0);
  if (used >= SHOP_AD_MAX || !ads.rewardedAvailable()) return;
  show(null);
  let earned = false;
  try { earned = await withAdAudio(() => ads.showRewarded(fakeAd, 'loja')); } catch (e) { console.warn('vídeo falhou', e); }
  noteAdShown();
  track('shop_coins_ad', { earned });
  if (earned && walletMode === 'server') {
    try {
      const r = await net.walletAd(PID);
      setCoins(r.coins); localStorage.setItem(shopAdKey(), String(r.ads));
      sfx('coin'); toast(t('+{n} moedas!', { n: SHOP_AD_COINS }));
    } catch (e) { console.warn('vídeo da loja', e); toast(t('Não deu para registrar as moedas agora.')); }
  } else if (earned) { localStorage.setItem(shopAdKey(), String(used + 1)); addCoins(SHOP_AD_COINS); sfx('coin'); toast(t('+{n} moedas!', { n: SHOP_AD_COINS })); }
  show('skinsScr'); renderSkins();
}
// prévia animada: o Wisp voando com a skin e o rastro escolhidos
let previewOn = false;
function startShopPreview() {
  if (previewOn) return;
  previewOn = true;
  const c = $('shopPrev'), g = c.getContext('2d'), pts = [];
  let t0 = 0;
  const step = () => {
    if (cur !== 'skinsScr') { previewOn = false; return; }
    const W = c.clientWidth, Hh = c.clientHeight, k = Math.min(2, window.devicePixelRatio || 1);
    if (c.width !== Math.round(W * k)) { c.width = Math.round(W * k); c.height = Math.round(Hh * k); }
    g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, Hh);
    t0++;
    if (shopSel && (shopSel.kind === 'color' || shopSel.kind === 'badge')) {
      // plaquinha do ranking com o nome
      const col = shopSel.kind === 'color' ? nameColorOf(shopSel.id) : nameColorOf(colorId);
      const bd = shopSel.kind === 'badge' ? badgeOf(shopSel.id) : badgeOf(badgeId);
      drawWisp(W * 0.18, Hh / 2 + Math.sin(t0 / 22) * 6, skinColor(skin, t0), 0, true, 1.6, t0, g);
      g.font = `26px ${DISPLAY}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      const txt = `${bd ? bd + ' ' : ''}${nick || t('Você')}`;
      g.strokeStyle = '#1a1230'; g.lineWidth = 5; g.strokeText(txt, W * 0.32, Hh / 2);
      g.fillStyle = col; g.fillText(txt, W * 0.32, Hh / 2);
      requestAnimationFrame(step);
      return;
    }
    const sk = shopSel && shopSel.kind === 'skin' ? shopSel.id : skin;
    const tr = shopSel && shopSel.kind === 'trail' ? shopSel.id : trailId;
    const col = skinColor(sk, t0), sc = 1.7, cx = W * 0.62, cy = Hh / 2 + Math.sin(t0 / 22) * Hh * 0.22;
    // o mundo anda para a esquerda: os pontos antigos escorregam
    for (const p of pts) p.x -= 3.2;
    pts.push({ x: cx / sc, y: cy / sc }); if (pts.length > TRAIL_N) pts.shift();
    g.save(); g.scale(sc, sc); drawTrail(g, pts, tr, col, t0, 1); g.restore();
    const vy = Math.cos(t0 / 22) * 2.5;
    drawWisp(cx, cy, col, vy, true, sc, t0, g);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- ranking ----------
const esc = (t) => { const d = document.createElement('span'); d.textContent = t; return d; };

function renderNickBox() {
  const box = $('nickBox'); box.innerHTML = '';
  if (!net.online()) return;
  if (nick && !renderNickBox.editing) {
    box.append(t('Você aparece como') + ' ', Object.assign(document.createElement('b'), { textContent: nick }), ' ');
    const ch = Object.assign(document.createElement('button'), { className: 'link', textContent: t('trocar') });
    ch.onclick = () => { renderNickBox.editing = true; renderNickBox(); };
    box.append(ch);
    return;
  }
  box.append(nick ? t('Novo apelido:') : t('Você entra no ranking ao jogar. Se quiser, já escolha seu apelido:'));
  const f = document.createElement('form');
  const inp = Object.assign(document.createElement('input'), { maxLength: 16, placeholder: t('ex.: Morcego_Veloz'), value: nick, autocomplete: 'off' });
  const ok = Object.assign(document.createElement('button'), { className: 'primary', type: 'submit', textContent: t('Salvar') });
  f.append(inp, ok);
  f.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    try {
      nick = await net.setNick(PID, inp.value);
      localStorage.setItem('fdd:nick', nick);
      syncStyle();
      track('nick_set');
      renderNickBox.editing = false;
      toast(t('Pronto, {nick}! 🏆', { nick }));
      renderNickBox(); loadRank();
    } catch (err) {
      toast(/impróprio/.test(err.message)
        ? t('Esse apelido não é permitido. Escolha outro 🙂')
        : t('Apelido inválido: use de 3 a 16 letras, números, espaço, ponto, _ ou -'));
      ok.disabled = false;
    }
  };
  box.append(f);
}

// datas da semana (segunda a domingo) que contém o dia de hoje
function periodInfo() {
  const d = new Date(DAY + 'T12:00:00Z'), dow = (d.getUTCDay() + 6) % 7;   // 0 = segunda
  const add = (n) => new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10);
  return { weekStart: add(-dow), weekEnd: add(6 - dow), weekLeft: 6 - dow };
}
const leftText = (n) => (n === 0 ? t('termina hoje') : tn(n, 'termina amanhã', 'termina em {n} dias'));
// a partir desta semana os itens exclusivos saem para o pódio semanal (antes, para a temporada de dezembro)
const WEEK_PRIZES_FROM = '2026-12-28';
let rankPeriod = 'week';

async function openRank() {
  renderNickBox.editing = false;
  renderNickBox();
  // veio do fim de partida: a corrida entra no ranking agora (e o reviver deixa de valer)
  if (state === 'dead') { $('reviveRow').style.display = 'none'; await finalizeRun(); if (cur === 'rank') renderNickBox(); }
  loadRank();
}

function paintRankHead() {
  const P = periodInfo(), info = $('seasonInfo');
  for (const b of document.querySelectorAll('#periodTabs .tab')) b.classList.toggle('on', b.dataset.period === rankPeriod);
  $('rankTitle').textContent = rankPeriod === 'week' ? t('Ranking da semana') : t('Ranking geral');
  info.hidden = rankPeriod !== 'week';
  if (rankPeriod === 'week') {
    $('rankDay').textContent = `${fmtDay(P.weekStart, true)} – ${fmtDay(P.weekEnd, true)} · ${leftText(P.weekLeft)}`;
    info.innerHTML = P.weekStart >= WEEK_PRIZES_FROM
      ? t('O pódio da semana ganha skins exclusivas: <b>1º Arco-íris</b> · <b>2º Aurora</b> · <b>3º Brasa</b>')
      : t('Vale a sua maior distância da semana. Os prêmios da temporada de dezembro saem em 1º de janeiro.');
  } else $('rankDay').textContent = t('A maior distância de cada jogador, de todos os tempos');
}

async function loadRank() {
  paintRankHead();
  const period = rankPeriod;
  const list = $('rankList'); list.innerHTML = '';
  const msg = (t) => { const li = document.createElement('li'); li.className = 'empty'; li.textContent = t; list.append(li); };
  if (!net.online()) return msg(t('O ranking precisa do servidor (modo demo).'));
  msg(t('Carregando…'));
  let rows;
  try {
    rows = await net.fetchRanking(period === 'week' ? DAY : null, PID, 50);
  } catch (e) {
    if (period !== rankPeriod) return;
    list.innerHTML = '';
    return msg(/function|schema cache/i.test(e.message) ? t('Em breve! Este ranking está chegando.') : t('Não deu para carregar o ranking. Tente de novo.'));
  }
  if (period !== rankPeriod) return;   // trocou de aba enquanto carregava
  list.innerHTML = '';
  if (!rows.length) return msg(t('Ninguém no ranking ainda. Jogue e seja o primeiro!'));
  let lastPos = 0;
  for (const r of rows) {
    if (r.pos > lastPos + 1 && lastPos >= 50) { const g = document.createElement('li'); g.className = 'gap'; g.textContent = '⋯'; list.append(g); }
    lastPos = r.pos;
    const li = document.createElement('li'); if (r.me) li.className = 'me';
    const pos = Object.assign(document.createElement('span'), { className: 'pos', textContent: r.pos <= 3 ? ['🥇', '🥈', '🥉'][r.pos - 1] : r.pos });
    const dot = Object.assign(document.createElement('span'), { className: 'dot' });
    dot.style.background = swatchBg((skinById[r.skin] || SKINS[0]).color);
    const bd = badgeOf(r.badge);
    const nm = Object.assign(esc((bd ? bd + ' ' : '') + r.nick + (r.me ? ` (${t('você')})` : '')), { className: 'nick' });
    if (r.name_color) nm.style.color = nameColorOf(r.name_color);
    const ds = Object.assign(document.createElement('span'), { className: 'dist' });
    ds.textContent = `${r.distance} m`;
    if (r.day) nm.append(Object.assign(document.createElement('span'), { className: 'days', textContent: fmtDay(r.day, true) }));
    li.append(pos, dot, nm, ds);
    list.append(li);
  }
  if (!rows.some((r) => r.me)) msg(t('Jogue uma partida para entrar no ranking.'));
}

// prêmios do pódio: ao abrir o jogo, libera as skins das semanas encerradas (e das temporadas até dezembro/2026) em que você ficou no pódio
async function checkPrizes() {
  if (!net.online() || DEBUG || !nick) return;
  let rows;
  await walletReady;
  try {
    if (walletMode === 'server') { rows = await net.claimPrizes(PID); if (rows && rows.length) applyWallet(await net.walletState(PID)); }
    else rows = await net.fetchPodium(PID);
  } catch { return; }
  for (const r of rows || []) {
    const key = `fdd:premio:${r.season}`;
    if (localStorage.getItem(key)) continue;
    const got = [];
    for (const s of SKINS) if (s.season && s.season >= r.pos) { localStorage.setItem(ownKey('skin', s.id), '1'); got.push(t(s.name)); }
    for (const s of TRAILS) if (s.season && s.season >= r.pos) localStorage.setItem(ownKey('trail', s.id), '1');
    localStorage.setItem(key, String(r.pos));
    track('season_prize', { season: r.season, pos: r.pos });
    sfx('record');
    toast(t('🏆 {p}º lugar no ranking! Liberado: {itens}', { p: r.pos, itens: got.join(', ') }));
  }
}

// ---------- seus números (só neste aparelho) ----------
function dayKeyOffset(key, delta) {
  const d = new Date(Date.parse(key + 'T12:00:00Z') + delta * 86400000);
  return d.toISOString().slice(0, 10);
}
// dias jogados neste aparelho; assumeToday conta hoje mesmo antes de a corrida ser gravada
function streakInfo(assumeToday = false) {
  const days = playedDays();
  if (assumeToday && !days[DAY]) days[DAY] = { best: 0, plays: 1 };
  const keys = Object.keys(days).sort();
  let current = 0;
  for (let k = days[DAY] ? DAY : dayKeyOffset(DAY, -1); days[k]; k = dayKeyOffset(k, -1)) current++;
  let best = 0, run_ = 0, prevK = null;
  for (const k of keys) { run_ = prevK && dayKeyOffset(prevK, 1) === k ? run_ + 1 : 1; best = Math.max(best, run_); prevK = k; }
  return { days, keys, current, best, today: !!days[DAY] };
}
function playedDays() {
  const days = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i), m = /^fdd:v\d+:(\d{4}-\d{2}-\d{2})$/.exec(k);
    if (!m) continue;
    try {
      const v = JSON.parse(localStorage.getItem(k));
      if (v.plays > 0) {
        const o = days[m[1]] || { best: 0, plays: 0 };
        days[m[1]] = { best: Math.max(o.best, v.best || 0), plays: o.plays + v.plays };
      }
    } catch { /* ignora registro corrompido */ }
  }
  return days;
}
function renderStats() {
  const { days, keys, current: streak, best: bestStreak } = streakInfo();
  const total = keys.reduce((a, k) => a + days[k].plays, 0);
  const record = keys.reduce((a, k) => Math.max(a, days[k].best), 0);
  const cells = [
    [`${streak}🔥`, t('sequência atual')], [bestStreak, t('melhor sequência')],
    [keys.length, t('dias jogados')], [total, t('partidas')],
    [`${record} m`, t('recorde de sempre')], [`${days[DAY]?.best ?? 0} m`, t('recorde de hoje')],
  ];
  const g = $('statGrid'); g.innerHTML = '';
  for (const [v, l] of cells) {
    const d = document.createElement('div'); d.className = 'stat';
    d.append(Object.assign(document.createElement('b'), { textContent: v }), Object.assign(document.createElement('span'), { textContent: l }));
    g.append(d);
  }
  const h = $('history'); h.innerHTML = '';
  for (let i = 0; i < 7; i++) {
    const k = dayKeyOffset(DAY, -i);
    const n = DAY_NUM - i;
    if (n < 1) break;
    const li = document.createElement('li');
    li.append(
      Object.assign(document.createElement('span'), { className: 'nick', textContent: `${t('Caverna #{n}', { n })} · ${fmtDay(k, true)}${i === 0 ? ` (${t('hoje')})` : ''}` }),
      Object.assign(document.createElement('span'), { className: 'dist', textContent: days[k] ? `${starText(starsOf(days[k].best))}  ${days[k].best} m` : '—' }),
    );
    h.append(li);
  }
}

// ---------- fluxo ----------
// JOGAR / Jogar de novo: espera o primeiro toque para decolar (o anúncio, quando há, vem na saída do resultado).
function arm() {
  if (state !== 'ready') return;
  sessionPlays++;
  track('run_start', { cave: DAY_NUM, attempt: store.plays + 1, session_play: sessionPlays, mode: VERT ? 'vertical' : 'horizontal' });
  show(null);
  input.down = false;
  state = 'armed';
}

// ---------- regras do intersticial ----------
// A partir da 3ª corrida do dia e depois a cada 2 corridas, com no mínimo 60 s desde o último anúncio (de qualquer tipo),
// nunca depois de um vídeo de reviver na mesma corrida, no máximo 10 por dia. Só na saída da tela de resultado.
const adLog = (() => {
  const v = JSON.parse(localStorage.getItem('fdd:ads') || '{}');
  return v.day === DAY ? v : { day: DAY, n: 0, last: 0, since: 0 };
})();
const saveAdLog = () => localStorage.setItem('fdd:ads', JSON.stringify(adLog));
function noteAdShown() { adLog.last = Date.now(); adLog.since = 0; saveAdLog(); }
async function maybeInterstitial(rewardedThisRun) {
  adLog.since++; saveAdLog();
  if (compras.semAnuncios()) return;
  if (!ads.interstitialsOn() || rewardedThisRun || run.convite) return;   // nunca convite e anúncio juntos: fica para a próxima
  if (!PORTAL && (store.plays < 3 || adLog.n >= 10 || adLog.since < 2 || Date.now() - adLog.last < 60000)) return;   // no portal, quem controla o intervalo é o SDK
  adLog.n++; noteAdShown();
  track('interstitial_show', { attempt: store.plays, today_n: adLog.n });
  state = 'ad'; show(null);
  try { await withAdAudio(() => ads.showInterstitial(fakeAd)); } catch (e) { console.warn("intersticial falhou", e); }
}

// primeiro toque: decola já segurando
function launch() {
  if (state !== 'armed') return;
  state = 'playing';
  ads.partida(true);
  introRuns++; localStorage.setItem('fdd:intro', String(introRuns));
  // marcos do jogador novo: cada um acontece uma vez na vida (o Google Ads pode otimizar por eles)
  if (introRuns === 1) track('primeira_partida', { seconds: Math.round(performance.now() / 1000) });
}

function onDeath() {
  state = 'dead';
  ads.partida(false);
  run.crashed = true;
  shake = 16; flash = 0.55;
  const col = skinColor(skin, frameT);
  burst(player.x, player.y, col, 36, 5.5);
  burst(player.x, player.y, '#ffffff', 14, 3.5, 0.9);
  particles.push({ kind: 'ring', x: player.x, y: player.y, r: R, life: 28, max: 28, color: col, alpha: 1, vx: 0, vy: 0 });
  particles.push({ kind: 'soul', x: player.x, y: player.y, vx: 0.3 + UPX * 1.1, vy: UPY * 1.1, life: 90, color: col, alpha: 0.8 });
  sfx('crash');
  if (navigator.vibrate) navigator.vibrate(60);
  run.death_frame = player.f;
  run.distance = meters(player.x);
  track('crash', { touches: run.inputs.length, seconds: Math.round(player.f / 60), cave: DAY_NUM, distance: run.distance, coins: run.coins, estrelas: run.stars, quiques: run.bumps, phase: phaseIndex(player.x) + 1, revives: run.revives.length, attempt: store.plays + 1 });
  setTimeout(afterDeath, 650);
}

// ---------- continuar com vídeo ----------
// Ao bater, oferece continuar assistindo a um vídeo premiado (até MAX_REVIVES por corrida).
// O ranking vale a distância total, revives incluídos.
const MAX_REVIVES = 3, OFFER_SECS = 6;
let offerTimer = 0, offerTick = 0;
const canRevive = () => ads.rewardedAvailable() && run.revives.length < MAX_REVIVES && !run.finalized;
function afterDeath() {
  if (state !== 'dead') return;
  if (canRevive()) offerRevive(); else showOver();
}
function stopOffer() { clearTimeout(offerTimer); clearInterval(offerTick); offerTimer = offerTick = 0; }
function offerRevive() {
  stopOffer();
  const left = MAX_REVIVES - run.revives.length;
  $('contDist').innerHTML = `${run.distance}<small>m</small>`;
  $('contSub').textContent = left === 1 ? t('Última chance de continuar nesta corrida!') : t('Assista a um vídeo e continue de onde bateu');
  $('contLeft').textContent = t('Revives restantes: {l} de {n}', { l: left, n: MAX_REVIVES });
  const bar = $('contBar');
  bar.classList.remove('run'); void bar.offsetWidth;
  bar.style.setProperty('--t', OFFER_SECS + 's'); bar.classList.add('run');
  show('cont');
  track('revive_offer', { distance: run.distance, revives_left: left });
  track('ad_offer', { onde: 'continuar' });
  offerTick = setInterval(() => sfx('tick', 40), 1000);
  offerTimer = setTimeout(() => declineRevive('timeout'), OFFER_SECS * 1000);
}
function declineRevive(how = 'button') {
  stopOffer();
  if (state === 'dead' && cur === 'cont') { track('revive_decline', { how, distance: run.distance }); showOver(); }
}

// ---------- posição no dia ----------
// Curva = melhores marcas dos OUTROS jogadores (do servidor). Sem servidor, usa os fantasmas da partida.
const FEW = 30; // abaixo disso não mostramos percentil, e sim "3º de 4"
let curve = null;
async function refreshCurve() {
  if (!net.online()) return;
  try { const c = await net.fetchCurve(DAY, GEN_VERSION, PID); curve = { ...c, who: 'jogadores' }; }
  catch (e) { console.warn('Falha ao buscar a curva do dia', e); }
}
let curvaLocal = null, curvaDe = null, curvaN = -1;
function localCurve() {
  // chamada a cada metro quando o servidor não respondeu: guarda a conta (era filtrar e ordenar 300 marcas toda vez)
  if (curvaDe !== pool || curvaN !== pool.length) { curvaDe = pool; curvaN = pool.length; curvaLocal = contaCurvaLocal(); }
  return curvaLocal;
}
function contaCurvaLocal() {
  const real = pool.filter((r) => !r.bot);
  const ref = real.length >= 20 || net.online() ? real : pool;
  if (!ref.length) return null;
  return { others: ref.length, scores: ref.map((r) => r.distance).sort((a, b) => a - b), who: net.online() ? 'jogadores' : 'fantasmas' };
}
// {others, below, ahead, pct, few, who}
function standingAt(m) {
  const c = curve || localCurve();
  if (!c || !c.others || !c.scores.length) return null;
  const a = c.scores, n = a.length, k = c.others / n;
  let lo = 0, hi = n;
  while (lo < hi) { const md = (lo + hi) >> 1; if (a[md] < m) lo = md + 1; else hi = md; }
  const lt = lo; hi = n;
  while (lo < hi) { const md = (lo + hi) >> 1; if (a[md] <= m) lo = md + 1; else hi = md; }
  const below = Math.round(lt * k), ahead = Math.round((n - lo) * k);
  return { others: c.others, below, ahead, pct: Math.round((100 * below) / c.others), few: c.others + 1 < FEW, who: c.who };
}

let lastShare = null;
// distância contando até o valor final
function countUp(el, d, unit = 'm') {
  const t0 = performance.now(), dur = Math.min(900, 300 + d * 3);
  let lastV = -1;
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur), v = Math.round(d * (1 - (1 - k) ** 3));
    if (v !== lastV) { el.innerHTML = `${v}<small>${unit}</small>`; if (v % 7 === 0) sfx('tick', 40); lastV = v; }
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
// quanto falta para a próxima estrela do dia (a distância é a desta corrida)
function goalText(d, n) {
  if (n >= STARS.length) return t('As 3 estrelas de hoje são suas!');
  return t('Faltaram {m} m para a {n}ª estrela', { m: STARS[n] - d, n: n + 1 });
}
let overT0 = 0;
function showOver() {
  const d = run.distance, best = Math.max(store.best, d), stars = starsOf(best);
  const sk = streakInfo(true).current;
  $('overDay').textContent = t('Caverna #{n}', { n: DAY_NUM });
  $('overStreak').textContent = sk >= 2 ? t('{n} dias seguidos', { n: sk }) : '';
  $('overStreak').style.display = sk >= 2 ? '' : 'none';
  countUp($('overDist'), d, 'm');
  paintStars($('overStars'), stars);
  $('overGoal').textContent = goalText(d, stars);
  $('overWeek').textContent = '';
  paintCoins();
  lastShare = { d, stars, pos: 0, of: 0, streak: sk };
  $('overNote').textContent = run.revives.length ? tn(run.revives.length, 'Com {n} reviver', 'Com {n} revives') : '';
  $('overBest').textContent = d >= store.best && store.plays ? t('Novo recorde do dia!') : t('Recorde de hoje: {m} m', { m: best });
  $('overBest').classList.toggle('rec', d >= store.best && !!store.plays);
  $('reviveBtn').textContent = t('▶ Reviver (vídeo) · restam {l}', { l: MAX_REVIVES - run.revives.length });
  $('reviveRow').style.display = canRevive() ? 'flex' : 'none';
  mostrarConvite(d);
  mostrarPergunta();
  show('over'); overT0 = performance.now();
  if (!run.ofertas) {   // uma vez por corrida
    run.ofertas = true;
    if (canRevive()) track('ad_offer', { onde: 'resultado' });
    if ($('doubleRow').style.display !== 'none') track('ad_offer', { onde: 'dobrar' });
  }
  if (net.online()) {
    const mine = run;
    net.fetchWeekStanding(DAY, PID, d).then((r) => {
      if (!r || run !== mine || state !== 'dead' || run.distance !== d) return;
      const pos = Number(r.pos), of = Number(r.total);
      Object.assign(lastShare, { pos, of });
      $('overWeek').innerHTML = pos === 1 ? t('Você é o <b>1º</b> da semana!')
        : t('Você está em <b>{pos}</b> na semana. Faltam {m} m para subir.', { pos: ordinal(pos), m: r.ahead - r.best + 1 });
    }).catch((e) => console.warn('posição na semana', e));
  }
  if (run.revives.length && !canRevive()) finalizeRun();
}

// ---------- medidas do jogador (docs/estatisticas.md) ----------
const LS_N = (k) => Number(localStorage.getItem(k) || 0);
// total de partidas na vida e primeiro dia de jogo (quem já jogava antes destas medidas: pelos dias gravados)
let totalPartidas = LS_N('fdd:partidas') || Object.values(playedDays()).reduce((a, d) => a + d.plays, 0);
if (!localStorage.getItem('fdd:inicio')) localStorage.setItem('fdd:inicio', [...Object.keys(playedDays()), DAY].sort()[0]);
const diasDeJogo = () => Math.max(0, Math.round((Date.parse(DAY) - Date.parse(localStorage.getItem('fdd:inicio'))) / 86400000));
const faixa = (n) => (n <= 2 ? String(n) : n < 10 ? '3-9' : n < 30 ? '10-29' : '30+');
let tJogo = 0, tTela = 0;   // ms jogando e ms com o jogo na tela, desde o último envio
function mandarTempo() {
  if (tTela < 1000) return;
  track('tempo', { jogando_s: Math.round(tJogo / 1000), tela_s: Math.round(tTela / 1000), runs: sessionPlays });
  tJogo = tTela = 0;
}
// nome de cada botão nos relatórios: o id, ou o que ele abre
function nomeBotao(b) {
  const d = b.dataset;
  return b.id || (d.go ? 'abrir_' + d.go : 'back' in d ? 'voltar' : d.tab ? 'aba_' + d.tab : d.period ? 'periodo_' + d.period : d.scope ? 'escopo_' + d.scope
    : b.closest('#skins') ? 'item_loja' : b.closest('#langs') ? 'idioma' : b.closest('#nickBox') ? 'apelido' : b.tagName === 'A' ? 'link' : 'outro');
}
// marcos de uma vez por aparelho: ações que o Google Ads pode buscar em vez da instalação
function marco(nome) {
  const k = 'fdd:marco:' + nome;
  if (localStorage.getItem(k)) return;
  localStorage.setItem(k, DAY); track(nome, { dias: diasDeJogo() });
}
let nErros = 0;
const erro = (m, onde) => { if (nErros++ < 5) track('erro_js', { msg: m, onde }); };
window.addEventListener('error', (e) => erro(e.message, `${String(e.filename || '').split('/').pop()}:${e.lineno}`));
window.addEventListener('unhandledrejection', (e) => erro(e.reason?.message || e.reason, 'promessa'));

// ---------- remover anúncios (compra de verdade, só no app) ----------
const compras = criarCompras({ plugin: ads.native ? window.Capacitor.Plugins.NativePurchases : DEBUG ? window.__NP : null, mudou: pintarCompra });
const compraApple = ads.native ? window.Capacitor.getPlatform() === 'ios' : DEBUG && !!window.__NP?.restorePurchases;
// Sem o produto na loja (site, por exemplo) nada aparece; já comprado, some do menu e fica o aviso na loja.
function pintarCompra() {
  const tem = compras.semAnuncios(), preco = compras.preco();
  $('semAdsMenu').hidden = tem || !preco;
  $('semAdsLoja').hidden = !tem && !preco;
  $('semAdsLoja').classList.toggle('tem', tem);
  $('semAdsTxt').textContent = tem ? t('Anúncios removidos ✓') : t('Remover anúncios');
  $('semAdsPreco').textContent = tem ? '' : preco;
  $('semAdsBtn').textContent = tem ? t('Anúncios removidos ✓') : t('Comprar por {p}', { p: preco });
  $('semAdsBtn').disabled = tem;
  $('semAdsRestaurar').hidden = tem || !compraApple;
}
$('semAdsBtn').onclick = async (e) => {
  e.stopPropagation();
  $('semAdsBtn').disabled = true;
  track('compra_inicio', { id: PRODUTO });
  const r = await compras.comprar();
  track('compra_fim', { id: PRODUTO, resultado: r });   // o valor da venda vem do próprio Firebase (in_app_purchase)
  if (r === 'ok') setProps({ sem_anuncios: 'sim' });
  if (r !== 'cancelou') toast(r === 'ok' ? t('Pronto, sem anúncios entre partidas!') : r === 'pendente' ? t('Pagamento em análise. Libera assim que for aprovado.') : t('A compra não foi concluída. Tente de novo.'));
  pintarCompra();
};
$('semAdsRestaurar').onclick = async (e) => {
  e.stopPropagation();
  $('semAdsRestaurar').disabled = true;
  const r = await compras.restaurar();
  $('semAdsRestaurar').disabled = false;
  track('compra_restaurar', { id: PRODUTO, resultado: r });
  if (r === 'ok') setProps({ sem_anuncios: 'sim' });
  if (r !== 'cancelou') toast(r === 'ok' ? t('Compra restaurada!') : r === 'nada' ? t('Nenhuma compra encontrada nesta conta.') : t('Não deu para restaurar. Tente de novo.'));
  pintarCompra();
};
pintarCompra();
compras.iniciar();
// voltou ao app: um pagamento pendente pode ter sido aprovado
document.addEventListener('visibilitychange', () => { if (!document.hidden && compras.preco() && cur !== 'semAds') compras.conferir(); });

// ---------- lembretes (só no app) ----------
// Notificações locais: a regra de quando e quantas está em src/lembretes.js.
const LN = ads.native ? window.Capacitor.Plugins.LocalNotifications : DEBUG ? window.__LN : null;
const LEMBRA_KEY = 'fdd:lembretes';
const lembra = (() => { try { return JSON.parse(localStorage.getItem(LEMBRA_KEY)) || {}; } catch { return {}; } })();
const salvarLembra = () => localStorage.setItem(LEMBRA_KEY, JSON.stringify(lembra));
const textoLembrete = (tipo, n) => ({
  amanha: [t('A lagoa nova já abriu 🦫'), t('Outro caminho e ranking zerado. Até onde você vai hoje?')],
  sequencia: [t('Sua sequência de {n} dias acaba hoje 🔥', { n }), t('Uma partida rápida e ela continua.')],
  volta3: [t('A capi sentiu sua falta'), t('Tem lagoa nova todo dia. Venha dar um mergulho!')],
  volta7: [t('Faz uma semana, hein?'), t('Uma partida leva menos de um minuto.')],
})[tipo];
async function agendarLembretes() {
  if (!LN || !lembra.ligado) return;
  try {
    const sk = streakInfo(), h = localStorage.getItem('fdd:hora');
    const plano = planejar({ agora: new Date(), hora: h === null ? undefined : Number(h), jogouHoje: !!sk.today, sequencia: sk.current });
    await LN.cancel({ notifications: plano.map((l) => ({ id: l.id })).concat([{ id: 101 }, { id: 102 }]) });
    await LN.createChannel?.({ id: 'lembretes', name: t('Lembretes'), importance: 3 })?.catch?.(() => {});
    await LN.schedule({ notifications: plano.map((l) => {
      const [title, body] = textoLembrete(l.tipo, sk.current);
      return { id: l.id, title, body, channelId: 'lembretes', isExactNotification: false, smallIcon: 'ic_lembrete', iconColor: '#cd7828', schedule: { at: l.quando }, extra: { tipo: l.tipo } };
    }) });
    lembra.agenda = plano.map((l) => ({ tipo: l.tipo, quando: l.quando.getTime() })); salvarLembra();
  } catch (e) { console.warn('lembretes', e); }
}
async function ligarLembretes(origem) {
  let ok = false;
  try { ok = (await LN.requestPermissions()).display === 'granted'; } catch (e) { console.warn('lembretes', e); }
  lembra.ligado = ok; salvarLembra();
  track('lembretes', { ligado: ok, origem });
  setProps({ lembretes: ok ? 'sim' : 'nao' });
  if (ok) { await agendarLembretes(); toast(t('Lembretes ligados')); }
  else toast(t('Para receber, permita as notificações nos ajustes do celular.'));
  pintarLembretes();
}
async function desligarLembretes() {
  lembra.ligado = false; lembra.perguntas = 2; lembra.agenda = []; salvarLembra();   // desligou: não pergunta de novo
  try { await LN.cancel({ notifications: [101, 102, 103, 104].map((id) => ({ id })) }); } catch { /* sem problema */ }
  track('lembretes', { ligado: false, origem: 'ajuda' });
  setProps({ lembretes: 'nao' });
  toast(t('Lembretes desligados')); pintarLembretes();
}
function pintarLembretes() {
  $('lembraBtn').hidden = !LN;
  $('lembraBtn').textContent = lembra.ligado ? t('Lembretes: ligados') : t('Lembretes: desligados');
}
function mostrarPergunta() {
  if (run.pergunta === undefined) {
    run.pergunta = !!LN && !run.convite && !run.video && perguntar(lembra, { dia: DAY, partidas: totalPartidas + (run.finalized ? 0 : 1) });
    if (run.pergunta) { lembra.perguntas = (lembra.perguntas || 0) + 1; lembra.dia = DAY; salvarLembra(); track('lembretes_pergunta', { n: lembra.perguntas }); }
  } else if (run.video) run.pergunta = false;
  $('lembra').hidden = !run.pergunta;
}
$('lembraSim').onclick = () => { run.pergunta = false; $('lembra').hidden = true; ligarLembretes('resultado'); };
$('lembraNao').onclick = () => { run.pergunta = false; $('lembra').hidden = true; track('lembretes', { ligado: false, origem: 'resultado' }); };
$('lembraBtn').onclick = (e) => { e.stopPropagation(); if (lembra.ligado) desligarLembretes(); else ligarLembretes('ajuda'); };
pintarLembretes();
if (LN) {
  // tocou no lembrete: conta como lido; os que chegaram e não foram tocados contam como ignorados
  const tocados = new Set();
  LN.addListener('localNotificationActionPerformed', (a) => {
    const tipo = a?.notification?.extra?.tipo; tocados.add(tipo);
    track('lembrete_aberto', { tipo, dias: diasDeJogo() });
  });
  const chegaram = entregues(lembra.agenda, new Date());
  setTimeout(() => {
    for (const l of chegaram) if (!tocados.has(l.tipo)) track('lembrete_ignorado', { tipo: l.tipo, dias: diasDeJogo() });
    agendarLembretes();
  }, 3000);
}

// ---------- nossos outros jogos ----------
// Botão fixo no menu e, de vez em quando, um convite no resultado (a regra está em src/mais.js).
const IOS = ads.native ? window.Capacitor.getPlatform() === 'ios'
  : /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const OUTROS = PORTAL ? [] : jogosDaLoja(IOS);   // portais não deixam divulgar outros jogos nem lojas
const FRASES = {
  capiblocks: t('Encaixe blocos, faça combos e desafie os amigos'),
  capifind: t('Ache as capivaras usando só a lógica'),
  capihard: t('200 fases de desviar. Até qual você chega?'),
};
const MAIS_KEY = 'fdd:mais';
const maisLog = () => { try { return JSON.parse(localStorage.getItem(MAIS_KEY)) || {}; } catch { return {}; } };
const salvarMais = (v) => localStorage.setItem(MAIS_KEY, JSON.stringify(v));
function linkFora(texto, url, aria, aoClicar) {
  const a = Object.assign(document.createElement('a'), { className: 'btn', textContent: texto, href: url, target: '_blank', rel: 'noopener' });
  a.setAttribute('aria-label', aria);
  a.addEventListener('click', () => { sfx('click'); aoClicar(); });
  return a;
}
function cartaoJogo(j, onde, botao) {
  const d = Object.assign(document.createElement('div'), { className: 'jogo' });
  const txt = Object.assign(document.createElement('div'), { className: 'txt', textContent: FRASES[j.id] });
  txt.prepend(Object.assign(document.createElement('b'), { textContent: j.name }));
  const a = linkFora(botao, linkDaLoja(j, IOS), `${botao}: ${j.name}`, () => {
    track('mais_jogos_toque', { jogo: j.id, onde });
    salvarMais(aoTocar(maisLog(), j.id));
    if (onde === 'resultado') $('convite').hidden = true;
  });
  a.classList.add('primary');
  d.append(Object.assign(document.createElement('img'), { src: `icons/jogos/${j.id}.webp`, alt: '' }), txt, a);
  return d;
}
$('maisLista').append(...OUTROS.map((j) => cartaoJogo(j, 'menu', t('Baixar'))));
if (!PORTAL) $('maisRedes').append(...REDES.map((r) => linkFora(r.name, r.url, `${t('Siga o Capi')}: ${r.name}`, () => track('mais_jogos_toque', { jogo: r.id, onde: 'menu' }))));
if (!OUTROS.length) {   // nenhum jogo nesta loja: só as redes
  $('maisBtn').textContent = $('maisTitulo').textContent = t('Siga o Capi');
  $('maisSiga').hidden = true;
}
function mostrarConvite(sc) {
  if (run.convite === undefined) {
    const { days, keys } = streakInfo(true);
    // streakInfo conta as partidas gravadas; esta ainda não foi, a não ser que os revives tenham acabado
    const partidas = keys.reduce((a, k) => a + (k === DAY ? store.plays : days[k].plays), 0) + (run.finalized ? 0 : 1);
    const j = escolherConvite(OUTROS, maisLog(), {
      dia: DAY, dias: keys.length, partidas, recorde: store.plays > 0 && sc > store.best, pct: standingAt(sc)?.pct, video: !!run.video,
    });
    run.convite = j;
    if (j) {
      $('conviteJogo').replaceChildren(cartaoJogo(j, 'resultado', t('Conhecer')));
      salvarMais(aoMostrar(maisLog(), j.id, DAY));
      track('mais_jogos_visto', { jogo: j.id, onde: 'resultado' });
    }
    $('convite').hidden = !j;
  } else if (run.video) $('convite').hidden = true;
}
$('conviteNao').onclick = () => {
  track('mais_jogos_nao', { jogo: run.convite?.id, onde: 'resultado' });
  salvarMais(aoRecusar(maisLog(), DAY));
  $('convite').hidden = true;
};

function finalizeRun() {
  if (!run || !run.death_frame) return Promise.resolve();
  if (run.finalized) return run.submitP || Promise.resolve();
  run.finalized = true;
  store.plays++;
  const sc = run.distance;
  track('run_end', { seconds: Math.round(run.death_frame / 60), phase: phaseIndex(player.x) + 1, touches: run.inputs.length, powers: run.powers, dias: diasDeJogo(), cave: DAY_NUM, distance: run.distance, coins: run.coins, estrelas: run.stars, quiques: run.bumps, revives: run.revives.length, attempt: store.plays, record: sc > store.best ? 1 : 0, skin: run.skin });
  store.best = Math.max(store.best, sc);
  if (guia && sc >= STARS[0]) { guia = false; localStorage.setItem('fdd:guia', DAY); }
  addCoins(run.coins);
  const rec = { inputs: run.inputs, revives: run.revives, death_frame: run.death_frame, distance: run.distance, skin: run.skin };
  store.runs.push(rec);
  if (store.runs.length > 5) store.runs.shift();
  saveStore();
  totalPartidas++; localStorage.setItem('fdd:partidas', String(totalPartidas));
  if ([3, 5, 10].includes(totalPartidas)) track(`jogou_${totalPartidas}`, { dias: diasDeJogo() });
  const seguidos = streakInfo().current;
  if (seguidos >= 2) marco('seguidos_2'); if (seguidos >= 3) marco('seguidos_3');
  setProps({ partidas: faixa(totalPartidas), streak: streakInfo().current });
  localStorage.setItem('fdd:hora', String(new Date().getHours()));
  agendarLembretes();
  const mine = run;
  run.submitP = net.online() && !DEBUG // no modo de teste (?debug) nada vai para o servidor
    ? walletReady.then(() => submitRunServer(mine, rec))
    : Promise.resolve();
  return run.submitP;
}

// corrida para o servidor: com a carteira, as moedas são creditadas lá; se a conexão falhar,
// ficam pendentes e entram (com teto) na próxima vez que o app abrir
async function submitRunServer(r, rec) {
  if (walletMode === 'server') {
    try {
      // primeiro a conferência no servidor; sem ela publicada, o envio direto (com teto)
      const res = (await net.verifyRunServer(DAY, GEN_VERSION, rec, COUNTRY, PID))
        || (await net.submitRun(DAY, GEN_VERSION, { ...rec, coins: r.coins }, COUNTRY, PID));
      if (res.credited !== r.coins) console.warn('moedas conferidas', res.credited, 'no aparelho', r.coins);
      r.serverId = res.run;
      // quem ainda não escolheu apelido entra no ranking com o nome provisório que o servidor criou
      if (res.nick && !nick) { nick = res.nick; localStorage.setItem('fdd:nick', nick); syncStyle(); }
      // o saldo do servidor já tem as moedas desta corrida; o dobro (se houver) vai em seguida
      setCoins(res.coins + (r.coinsX2 && !r.doubleSent ? r.coins : 0));
      if (r.coinsX2) await sendDouble(r);
      return;
    } catch (e) {
      if (!net.missingFn(e) && !/inválid|confere/i.test(e.message) && !(e.status >= 400 && e.status < 500)) {
        localStorage.setItem(PEND_KEY, String(Number(localStorage.getItem(PEND_KEY) || 0) + r.coins * (r.coinsX2 ? 2 : 1)));
      }
      console.warn('Falha ao enviar corrida', e);
      return;
    }
  }
  if (walletMode === 'offline') localStorage.setItem(PEND_KEY, String(Number(localStorage.getItem(PEND_KEY) || 0) + r.coins * (r.coinsX2 ? 2 : 1)));
  return net.submitGhost(DAY, GEN_VERSION, rec, COUNTRY, PID).catch((e) => console.warn('Falha ao enviar fantasma', e));
}
async function sendDouble(r) {
  if (r.doubleSent || !r.serverId) return;
  r.doubleSent = true;
  try { setCoins((await net.walletDouble(PID, r.serverId)).coins); }
  catch (e) { console.warn('dobro não registrado', e); }
}

async function toMenu() {
  if (state !== 'dead') return;
  finalizeRun();
  if (!PORTAL) await maybeInterstitial(run.revives.length > 0);   // a CrazyGames não aceita anúncio em botão de menu
  refreshCurve();
  newRun();
  updateBest();
  state = 'ready';
  resetAttract();
  show('start');
}

async function revive() {
  stopOffer();
  if (state !== 'dead') return;
  if (!canRevive()) { showOver(); return; }
  const from = cur === 'cont' ? 'offer' : 'result';
  state = 'ad'; show(null);
  let earned = false;
  try { earned = await withAdAudio(() => ads.showRewarded(fakeAd, from === 'offer' ? 'continuar' : 'resultado')); } catch (e) { console.warn("vídeo falhou", e); }
  noteAdShown(); run.video = true;
  track('revive_ad', { earned, from, distance: run.distance, n: run.revives.length + 1 });
  if (!earned) {
    // fechou o vídeo antes do fim (ou ele não abriu): volta ao fim de partida, sem reviver
    state = 'dead';
    showOver();
    return;
  }
  run.revives.push(player.f);
  player.revive(); sfx('revive');
  run.crashed = false;
  show(null);
  state = 'countdown'; countdownT = 90;
  ads.partida(true);
}

// moedas do fim de partida, com a oferta de dobrar assistindo a um vídeo
function paintCoins() {
  const got = run.coins * (run.coinsX2 ? 2 : 1), total = coins + (run.finalized ? 0 : run.coins);
  $('overCoins').innerHTML = `<i class="coin"></i><b>+${got}</b> <span>${t('moedas · total {n}', { n: total })}</span>`;
  $('doubleRow').style.display = ads.rewardedAvailable() && run.coins > 0 && !run.coinsX2 ? 'flex' : 'none';
}
async function doubleCoins() {
  if (state !== 'dead' || run.coinsX2 || !run.coins || !ads.rewardedAvailable()) return;
  stopOffer();
  // dobrar encerra a corrida: ela entra no ranking agora e não dá mais para reviver
  $('reviveRow').style.display = 'none';
  finalizeRun();
  state = 'ad'; show(null);
  let earned = false;
  try { earned = await withAdAudio(() => ads.showRewarded(fakeAd, 'dobrar')); } catch (e) { console.warn('vídeo falhou', e); }
  noteAdShown(); run.video = true; $('convite').hidden = true;
  track('coins_double_ad', { earned, coins: run.coins });
  state = 'dead';
  if (earned) {
    run.coinsX2 = true; addCoins(run.coins); sfx('record'); toast(t('Moedas dobradas! +{n}', { n: run.coins }));
    if (run.serverId) sendDouble(run);   // senão, vai junto quando a corrida terminar de chegar ao servidor
  }
  show('over');
  paintCoins();
}

async function playAgain() {
  if (state !== 'dead') return;
  finalizeRun();
  await maybeInterstitial(run.revives.length > 0);
  refreshCurve();
  newRun();
  updateBest();
  state = 'ready';
  arm();
}

function share() {
  if (!lastShare) return;
  finalizeRun();
  $('reviveRow').style.display = 'none';
  const url = CONFIG.shareUrl || location.origin + location.pathname;
  const L = lastShare;
  const lines = [CAPI ? `CapiWisp! #${DAY_NUM} 🦫` : `Wisp! #${DAY_NUM} 👻`, `${t('Nadei {m} m', { m: L.d })} ${'⭐'.repeat(L.stars)}`.trim()];
  if (L.pos) lines.push(t('Estou em {pos} na semana', { pos: ordinal(L.pos) }));
  if (L.streak >= 2) lines.push(`🔥 ${t('{n} dias seguidos', { n: L.streak })}`);
  lines.push(url);
  const text = lines.join('\n');
  const NativeShare = ads.native && window.Capacitor.Plugins.Share;
  track('share', { distance: L.d, method: NativeShare ? 'native' : navigator.share ? 'web' : 'clipboard' });
  if (NativeShare) NativeShare.share({ text }).catch(() => {});
  else if (navigator.share) navigator.share({ text }).catch(() => {});
  else navigator.clipboard?.writeText(text).then(() => toast(t('Copiado! Cole no WhatsApp 📋')), () => toast(text));
}

// anúncio tem som próprio: a música para enquanto ele passa
async function withAdAudio(fn) { if (PORTAL) return fn(); musicPause(true); try { return await fn(); } finally { musicPause(false); } }
function fakeAd(seconds, why) {
  return new Promise((resolve) => {
    $('adWhy').textContent = why;
    show('ad');
    let n = seconds; $('adCount').textContent = n;
    const h = setInterval(() => {
      n--; $('adCount').textContent = n;
      if (n <= 0) { clearInterval(h); show(null); resolve(); }
    }, 1000);
  });
}

// ---------- simulação por quadro ----------
let banners = [], flash = 0, lastMeter = 0, curPhase = 0, recordShown = false, ghostDeaths = 0;
let live = null, liveM = -1, pctMark = 0, pops = [];
function resetFx() { pops = []; banners = []; flash = 0; lastMeter = 0; curPhase = 0; recordShown = false; ghostDeaths = 0; live = null; liveM = -1; pctMark = 0; }
const PCT_MARKS = [50, 75, 90, 99];

function tick() {
  if (input.down !== player.hold) {
    run.inputs.push(player.f); player.hold = input.down;
    if (input.down) sfx('tap', 90);
  }
  // posições do quadro anterior (para suavizar o desenho na câmera lenta)
  player.px = player.x; player.py = player.y;
  for (let i = 0; i < ghosts.length; i++) { const r = ghosts[i].r; r.px = r.x; r.py = r.y; }
  const hit = player.step();
  if (run.slow > 0) run.slow--;
  if (run.mag > 0) run.mag--;
  if (player.ev) gotPower(player.ev);
  if (player.bump) quicou(player.bump);
  { const p = trail.length >= TRAIL_N ? trail.shift() : {}; p.x = player.x; p.y = player.y; trail.push(p); }
  if (player.f % 3 === 0) spark(player.x - R, player.y + (Math.random() - 0.5) * R, ghostColor(skin, frameT, 10));
  collectItems();
  for (let i = 0; i < ghosts.length; i++) {
    const g = ghosts[i];
    if (player.f <= GHOST_LAG) break;
    if (g.rec.nick) leaderHist(g);
    if (g.step()) {
      ghostDeaths++;
      if (!g.show) continue;   // fantasma não desenhado: conta, mas não solta efeito
      burst(g.r.x, g.r.y, ghostColor(g.rec.skin, frameT), 7, 2.5, 0.35);
      particles.push({ kind: 'soul', x: g.r.x, y: g.r.y, vx: 0.4 + UPX * 0.9, vy: UPY * 0.9, life: 70, color: ghostColor(g.rec.skin, frameT), alpha: 0.5 });
      deathMarks.push({ x: g.r.x, y: g.r.y });
      sfx('ghost', 70);
    }
  }
  // marcos: a cada 100 m, a cada fase e ao passar o recorde
  const m = meters(player.x), sc = m;
  if (m >= lastMeter + 100) {
    lastMeter = m - (m % 100);
    if (lastMeter === PROT_M) { banners.push({ kind: 'meter', text: t('Agora é pra valer!'), t: 0 }); sfx('meter'); }
    else if (!STARS.includes(lastMeter)) { banners.push({ kind: 'meter', text: `${lastMeter} m`, t: 0 }); sfx('meter'); }
  }
  if (m >= STARS[run.stars]) {
    run.stars++;
    const nova = run.stars > starsOf(store.best), fim = run.stars === STARS.length;
    banners.push({ kind: 'star', n: run.stars, text: fim ? t('Chegada!') : t('{n}ª estrela!', { n: run.stars }), sub: fim ? t('Siga nadando pelo ranking') : t('Próxima em {m} m', { m: STARS[run.stars] }), t: 0 });
    if (nova) { confetti(player.x, player.y); track('estrela', { n: run.stars, distance: m }); if (fim) marco('chegada_1'); }
    sfx('record');
  }
  const ph = phaseIndex(player.x);
  if (ph > curPhase) { curPhase = ph; banners.push({ kind: 'phase', text: t('Fase {n}', { n: ph + 1 }), sub: t(phaseOf(ph).name) + (cave.v >= 2 ? ' · ' + t(CAPI ? LAGOA_STYLES[cave.styleAt(player.x).id] || '' : cave.styleAt(player.x).name) : ''), t: 0 }); sfx('phase'); track('phase_reach', { phase: ph + 1, revives: run.revives.length }); if (ph + 1 >= 5) marco('fase_5'); if (ph + 1 >= 10) marco('fase_10'); }
  if (!recordShown && store.best >= 20 && sc > store.best) {
    recordShown = true;
    banners.push({ kind: 'record', text: t('Novo recorde!'), t: 0 });
    confetti(player.x, player.y);
    sfx('record');
  }
  // percentil ao vivo (continua contando depois de reviver)
  if (sc !== liveM) {
    liveM = sc; live = standingAt(sc);
    if (live && !live.few) {
      const next = PCT_MARKS.find((p) => p > pctMark && live.pct >= p);
      if (next) {
        pctMark = PCT_MARKS.filter((p) => p <= live.pct).pop();
        if (sc > 5) { banners.push({ kind: 'pct', text: t('À frente de {p}%!', { p: pctMark }), t: 0 }); sfx('meter'); }
      }
    }
  }
  if (hit) onDeath();
}

// moedas e cristais que o jogador encosta
function collectItems() {
  items.ensure(player.x + 2400);
  const reach = run.mag > 0 ? MAG_REACH : (player.mini > 0 ? R * MINI_K : R) + ITEM_R, L = items.list;
  for (let k = items.from(player.x - reach); k < L.length; k++) {
    const it = L[k];
    if (it.x > player.x + reach) break;
    if (run.got.has(k)) continue;
    const dx = it.x - player.x, dy = it.y - player.y;
    if (dx * dx + dy * dy > reach * reach) continue;
    run.got.add(k);
    // com o ímã, o item voa até o jogador antes de estourar
    if (run.mag > 0 && dx * dx + dy * dy > (R + ITEM_R) ** 2) particles.push({ kind: 'fly', item: it.kind, x: it.x, y: it.y, life: 14, max: 14, alpha: 1 });
    if (it.kind === 'xp') {
      run.coins += GEM_COINS;
      burst(it.x, it.y, '#e08cff', 14, 3, 0.9);
      pops.push({ x: it.x, y: it.y, text: `+${GEM_COINS}`, color: '#ffe28a', t: 0 });
      sfx('gem');
    } else {
      run.coins++;
      burst(it.x, it.y, '#ffd34d', 5, 1.8, 0.8);
      sfx('coin', 40);
    }
  }
}

// encostou na margem (1) ou num obstáculo (2) no trecho protegido
function quicou(tipo) {
  run.bumps++;
  burst(player.x, player.y, '#dff8ff', tipo === 2 ? 14 : 6, 2.6, 0.8);
  if (tipo === 2) shake = Math.max(shake, 5);
  sfx('bump', 70);
}

// rastro dos fantasmas dos líderes (últimas posições)
function leaderHist(g) {
  const h = (g.hist = g.hist || []), p = h.length >= TRAIL_N ? h.shift() : {};
  p.x = g.r.x; p.y = g.r.y; h.push(p);
}

// ---------- poderes ----------
const SLOW_F = 120;   // ímã: MAG_F e MAG_REACH vêm de verify.js (o servidor conta igual)
const POWER_INFO = {
  slow: { name: 'CÂMERA LENTA', color: '#9fb4ff' },
  mini: { name: 'ENCOLHER', color: '#5cf0a8' },
  magnet: { name: 'ÍMÃ', color: '#ff6b6b' },
};
function gotPower(kind) {
  run.powers++;
  const info = POWER_INFO[kind];
  if (kind === 'slow') run.slow = SLOW_F;
  if (kind === 'magnet') run.mag = MAG_F;
  burst(player.x, player.y, info.color, 26, 4, 1);
  particles.push({ kind: 'ring', x: player.x, y: player.y, r: 10, life: 24, max: 24, color: info.color, alpha: 1 });
  banners.push({ kind: 'power', text: t(info.name), color: info.color, t: 0 });
  flash = 0.35; shake = Math.max(shake, 4);
  sfx('record');
  track('power_get', { kind, distance: meters(player.x) });
}
// poder ativo agora (para a barra na tela): [tipo, fração que falta]
function activePower() {
  if (run.slow > 0) return ['slow', run.slow / SLOW_F];
  if (player.mini > 0) return ['mini', player.mini / MINI_F];
  if (run.mag > 0) return ['magnet', run.mag / MAG_F];
  return null;
}
// velocidade do relógio do jogo: cai para ~45% na câmera lenta, entrando e saindo suave
function timeScale() {
  if (!run || run.slow <= 0 || state !== 'playing') return 1;
  const k = Math.min(1, (SLOW_F - run.slow) / 12, run.slow / 24);
  return 1 - 0.55 * k;
}
function drawPowerOrb(p) {
  const info = POWER_INFO[p.kind], g = ctx, pulse = 1 + Math.sin(frameT / 7) * 0.08;
  g.save(); g.translate(p.x, p.y);
  if (VERT) g.rotate(-Math.PI / 2);   // ícone sempre de pé na tela
  g.scale(pulse, pulse);
  const halo = g.createRadialGradient(0, 0, 4, 0, 0, 34);
  halo.addColorStop(0, info.color); halo.addColorStop(1, 'rgba(0,0,0,0)');
  g.globalAlpha = 0.55; g.fillStyle = halo; g.beginPath(); g.arc(0, 0, 34, 0, 7); g.fill(); g.globalAlpha = 1;
  g.rotate(frameT / 40);
  g.strokeStyle = '#fff'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.arc(0, 0, POWER_R + 4, 0, 7); g.stroke(); g.setLineDash([]);
  g.rotate(-frameT / 40);
  g.fillStyle = info.color; g.strokeStyle = '#1a1230'; g.lineWidth = 3;
  g.beginPath(); g.arc(0, 0, POWER_R, 0, 7); g.fill(); g.stroke();
  drawPowerIcon(g, p.kind, 1);
  g.restore();
}
// ícones desenhados à mão (iguais em qualquer aparelho)
function drawPowerIcon(g, kind, k) {
  g.save(); g.scale(k, k);
  g.strokeStyle = '#1a1230'; g.fillStyle = '#fff'; g.lineWidth = 2.4; g.lineCap = 'round'; g.lineJoin = 'round';
  if (kind === 'slow') {
    // ampulheta
    g.beginPath(); g.moveTo(-6, -8); g.lineTo(6, -8); g.lineTo(0, 0); g.lineTo(6, 8); g.lineTo(-6, 8); g.lineTo(0, 0); g.closePath(); g.fill(); g.stroke();
  } else if (kind === 'mini') {
    // setas para dentro
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 9, 0); g.lineTo(s * 2, 0); g.moveTo(s * 5, -4); g.lineTo(s * 2, 0); g.lineTo(s * 5, 4); g.stroke(); }
    g.beginPath(); g.arc(0, 0, 1.6, 0, 7); g.fill();
  } else {
    // ímã em U
    g.lineWidth = 6; g.strokeStyle = '#1a1230'; g.beginPath(); g.arc(0, -1, 5.5, Math.PI, 0, true); g.lineTo(5.5, -7); g.moveTo(-5.5, -1); g.lineTo(-5.5, -7); g.stroke();
    g.lineWidth = 3; g.strokeStyle = '#fff'; g.beginPath(); g.arc(0, -1, 5.5, Math.PI, 0, true); g.lineTo(5.5, -7); g.moveTo(-5.5, -1); g.lineTo(-5.5, -7); g.stroke();
  }
  g.restore();
}
// barra do poder ativo, embaixo dos contadores
function hudPower(cx, y) {
  const a = run && !run.crashed && activePower();
  if (!a) return;
  const [kind, f] = a, info = POWER_INFO[kind], w = 150;
  ctx.save();
  ctx.translate(cx - w / 2 - 6, y); drawPowerIconBadge(kind, info.color); ctx.restore();
  ctx.fillStyle = 'rgba(20,12,38,.75)'; roundRect(cx - w / 2 + 12, y - 5, w, 10, 5); ctx.fill();
  ctx.fillStyle = info.color; roundRect(cx - w / 2 + 12, y - 5, Math.max(10, w * f), 10, 5); ctx.fill();
}
function drawPowerIconBadge(kind, color) {
  ctx.fillStyle = color; ctx.strokeStyle = '#1a1230'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(0, 0, 12, 0, 7); ctx.fill(); ctx.stroke();
  drawPowerIcon(ctx, kind, 0.75);
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function burst(x, y, color, n, sp, alpha = 1) {
  n = Math.min(n, MAX_PARTICLES - particles.length);   // teto: muitas mortes juntas não derrubam o FPS
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * v + 2, vy: Math.sin(a) * v, life: 40 + Math.random() * 25, color, alpha, size: 2 + Math.random() * 3 });
  }
}
function spark(x, y, color) {
  particles.push({ kind: 'spark', x, y, vx: -0.6 - Math.random() * 0.8, vy: (Math.random() - 0.5) * 0.6, life: 26 + Math.random() * 14, color, alpha: 0.8, size: 1.5 + Math.random() * 1.5, nograv: true });
}
function confetti(x, y) {
  const cols = ['#ffd34d', '#ff4fd8', '#5cf0a8', '#6fd3ff', '#ff7a3d', '#ffffff'];
  for (let i = 0; i < 60; i++) {
    const a = Math.atan2(UPY, UPX) + (Math.random() - 0.5) * 2.4, v = 3 + Math.random() * 5;
    particles.push({ kind: 'confetti', x, y, vx: Math.cos(a) * v + 3, vy: Math.sin(a) * v, life: 80 + Math.random() * 40, color: cols[i % cols.length], alpha: 1, size: 3 + Math.random() * 3, rot: Math.random() * 6 });
  }
}

// ---------- desenho ----------
let dpr = 1, cw = 0, ch = 0;
function resize() {
  // no app Android a resolução fica em 1,5x: quase não se nota e alivia bastante a placa de vídeo
  dpr = Math.min(window.devicePixelRatio || 1, ads.native && window.Capacitor.getPlatform() === 'android' ? 1.5 : 2);
  cw = window.innerWidth; ch = window.innerHeight;
  // só quando muda de verdade: atribuir o mesmo tamanho também apaga e recria a tela
  const w = Math.round(cw * dpr), h = Math.round(ch * dpr);
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}
window.addEventListener('resize', resize); resize();

function view() {
  if (VERT) {
    // em pé: a largura da tela mostra ~460 do mundo (que tem 600) e a câmera acompanha para os lados.
    // Em tela larga (computador), o limite pela altura deixa a caverna inteira no meio, com rocha dos lados.
    const s = Math.min(cw / 460, ch / 860);
    return { s, vw: ch / s, offY: 0 };
  }
  const MIN_W = 380;
  let s = ch / H;
  if (cw / s < MIN_W) s = cw / MIN_W;
  return { s, vw: cw / s, offY: (ch - H * s) / 2 };
}

// câmera do quadro atual: mundo -> tela (usada para textos e etiquetas que ficam sempre de pé)
const cam = { s: 1, camX: 0, camY: H / 2, offY: 0, sx: 0, sy: 0 };
let camYv = H / 2;   // posição lateral suavizada da câmera no modo em pé
// (as duas de baixo dão o mesmo que toScreen, sem criar uma lista a cada chamada)
const telaX = (x, y) => (VERT ? cw / 2 - (y - cam.camY) * cam.s + cam.sx : (x - cam.camX) * cam.s + cam.sx);
const telaY = (x, y) => (VERT ? ch - (x - cam.camX) * cam.s + cam.sy : y * cam.s + cam.offY + cam.sy);
function toScreen(x, y) {
  if (VERT) return [cw / 2 - (y - cam.camY) * cam.s + cam.sx, ch - (x - cam.camX) * cam.s + cam.sy];
  return [(x - cam.camX) * cam.s + cam.sx, y * cam.s + cam.offY + cam.sy];
}

const DISPLAY = '"Lilita One", ui-rounded, system-ui, sans-serif';
const BODY = 'Fredoka, ui-rounded, system-ui, sans-serif';
// objetos reaproveitados a cada quadro (criar e largar dezenas deles por quadro acordava o coletor de lixo no meio da partida)
const vistaLagoa = {}, marcas = [], nomesUsados = [];
let nNomes = 0;
// "350 m": o texto de cada número é montado uma vez
const textosM = [];
const textoM = (m) => textosM[m] || (textosM[m] = `${m} m`);
const F_MARCA = `16px ${DISPLAY}`, F_POP = `20px ${DISPLAY}`, F_NOME = `600 12px ${BODY}`, F_SUB = `600 15px ${BODY}`, F_CONTA = `17px ${DISPLAY}`;

function render() {
  const { s, vw, offY } = view();
  const showcase = state === 'ready' && attract;
  const gl = showcase ? attract.ghosts : ghosts;
  const marks = showcase ? attract.marks : deathMarks;
  // largada: os fantasmas aparecem aos poucos, depois que o jogador já se achou
  const gFade = showcase ? 1 : Math.max(0, Math.min(1, (player.f - GHOST_LAG - 10) / 40));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  if (shake) shake *= 0.88 ** dF; if (shake < 0.5) shake = 0;
  const focusX = DEBUG && window.__camX != null ? window.__camX : showcase ? attract.camX : player.x;
  let camX, topY, botY, world;   // world(): põe o desenho em coordenadas do mundo
  if (VERT) {
    // sobe pela tela: o jogador fica a ~30% do rodapé e o resto da tela, acima dele, é o que vem pela frente.
    // camX é o ponto do mundo na borda de baixo da tela. No menu o enxame passa entre a logo e o texto.
    const below = showcase ? 0.5 : 0.3;
    camX = focusX - (ch * below) / s;
    const half = cw / 2 / s;
    const want = half >= H / 2 ? H / 2 : Math.max(half - 30, Math.min(H - half + 30, showcase ? attract.camY : player.y));
    camYv += (want - camYv) * (state === 'ready' || state === 'armed' ? 1 : 1 - 0.92 ** dF);
    topY = camYv - half - 40; botY = camYv + half + 40;
    cam.s = s; cam.camX = camX; cam.camY = camYv; cam.offY = 0; cam.sx = sx; cam.sy = sy;
    if (!CAPI) { ctx.fillStyle = paletteAt(camX + vw / 2).rock; ctx.fillRect(0, 0, cw, ch); }
    // o avanço (x) sobe pela tela; segurar (y menor) vai para a direita
    world = () => ctx.setTransform(0, -dpr * s, -dpr * s, 0, dpr * (cw / 2 + camYv * s + sx), dpr * (ch + camX * s + sy));
  } else {
    // no menu o enxame passa rente à esquerda, longe da logo e do botão
    const lead = showcase ? vw * 0.1 : Math.min(vw * 0.3, 90 + vw * 0.08);
    camX = focusX - lead;
    cam.s = s; cam.camX = camX; cam.camY = H / 2; cam.offY = offY; cam.sx = sx; cam.sy = sy;
    if (!CAPI) { ctx.fillStyle = paletteAt(camX + vw / 2).rock; ctx.fillRect(0, 0, cw, ch); }
    world = () => ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (sx - camX * s), dpr * (offY + sy));
    topY = -offY / s - 20; botY = H + offY / s + 20;
  }

  world();
  // faixa lateral do mundo que a câmera alcança (a lagoa é desenhada em blocos dessa altura)
  const half = cw / 2 / s;
  const lo = !VERT ? topY : half >= H / 2 ? H / 2 - half - 24 : -54, hi = !VERT ? botY : half >= H / 2 ? H / 2 + half + 24 : H + 54;
  if (CAPI) {
    const v = vistaLagoa;
    v.s = s; v.camX = camX; v.camY = camYv; v.offY = offY; v.sx = sx; v.sy = sy; v.dpr = dpr; v.cw = cw; v.ch = ch; v.vw = vw;
    v.vert = VERT; v.lo = lo; v.hi = hi; v.topY = topY; v.botY = botY; v.world = world;
    drawLagoon(ctx, cave, v, frameT);
    if (frameT !== wakeT) {
      wakeT = frameT;
      if (state === 'playing' && frameT % 5 === 0) addWake(player.x, player.y, frameT);
      let nw = 0;
      if (frameT % 9 === 0) for (const g of gl) if (!g.dead && !g.gone && (showcase || g.show) && g.r.x > camX && g.r.x < camX + vw && nw++ < 14) addWake(g.r.x, g.r.y, frameT, 0.55);
    }
    drawWakes(ctx, frameT);
  } else drawCave(ctx, cave, camX, vw, topY, botY, frameT);

  // marcas de distância (o número é escrito depois, de pé, em coordenadas de tela)
  const labels = marcas; let nMarcas = 0;
  const m0 = Math.max(100, Math.ceil(meters(camX) / 100) * 100);
  for (let m = m0; START_X + m * 20 < camX + vw; m += 100) {
    const x = START_X + m * 20;
    ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 2; ctx.setLineDash([2, 10]); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, cave.topAt(x)); ctx.lineTo(x, cave.botAt(x)); ctx.stroke(); ctx.setLineDash([]); ctx.lineCap = 'butt';
    labels[nMarcas++] = m;
  }
  // chegada do dia (3ª estrela): faixa quadriculada de margem a margem
  { const x = START_X + STARS[2] * 20;
    if (x > camX - 30 && x < camX + vw + 30) {
      ctx.globalAlpha = 0.85;
      for (let y = cave.topAt(x), i = 0; y < cave.botAt(x); y += 12, i++) {
        const h = Math.min(12, cave.botAt(x) - y);
        ctx.fillStyle = i % 2 ? '#fff' : '#1a1230'; ctx.fillRect(x - 12, y, 12, h);
        ctx.fillStyle = i % 2 ? '#1a1230' : '#fff'; ctx.fillRect(x, y, 12, h);
      }
      ctx.globalAlpha = 1;
    } }

  // obstáculos
  for (let k = cave.firstObsFrom(camX - 40); k < cave.obs.length; k++) {
    const o = cave.obs[k]; if (o.x > camX + vw) break;
    if (CAPI) drawLagoonObstacle(ctx, o, lo, hi, frameT); else drawObstacle(ctx, o, topY, botY);
  }

  // cemitério: onde fantasmas morreram nesta partida
  ctx.strokeStyle = 'rgba(255,140,140,.4)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < marks.length; i++) {
    const d = marks[i];
    if (d.x < camX - 20 || d.x > camX + vw + 20) continue;
    ctx.beginPath(); ctx.moveTo(d.x - 4, d.y - 4); ctx.lineTo(d.x + 4, d.y + 4); ctx.moveTo(d.x + 4, d.y - 4); ctx.lineTo(d.x - 4, d.y + 4); ctx.stroke();
  }
  ctx.lineCap = 'butt';

  // moedas e cristais
  items.ensure(camX + vw + 60);
  const got = showcase ? null : run.got;
  for (let k = items.from(camX - 20); k < items.list.length; k++) {
    const it = items.list[k];
    if (it.x > camX + vw + 20) break;
    if (got && got.has(k)) continue;
    if (it.kind === 'xp') drawGem(it.x, it.y + Math.sin(frameT / 14 + it.x) * 2, 1, 0.5 + 0.5 * Math.sin(frameT / 11 + it.x) || 0.01);
    else drawCoin(it.x, it.y, Math.cos(frameT / 9 + it.x * 0.05));
  }
  // poderes especiais
  powers.ensure(camX + vw + 60);
  for (let k = 0; k < powers.list.length; k++) {
    const p = powers.list[k];
    if (p.x < camX - 60) continue;
    if (p.x > camX + vw + 60) break;
    if (!showcase && player.took.includes(k)) continue;
    drawPowerOrb(p);
  }

  // fantasmas vivos: menores, sem contorno e translúcidos, para o jogador se destacar
  if (gFade > 0) {
    for (let i = 0; i < gl.length; i++) {
      const g = gl[i];
      if (g.dead || g.gone || (!showcase && !g.show)) continue;
      if (g.r.x < camX - 40 || g.r.x > camX + vw + 40) continue;
      if (g.rec.nick) {
        // líder da semana: mais visível e com o rastro dele
        ctx.globalAlpha = (showcase ? 0.75 : 0.5) * gFade;
        if (g.hist) drawTrail(ctx, g.hist, g.rec.trail || 'luz', ghostColor(g.rec.skin, frameT), frameT, 0.82);
        ctx.globalAlpha = (showcase ? 0.8 : 0.55) * gFade;
      } else ctx.globalAlpha = (showcase ? 0.55 : g.own ? 0.42 : 0.22) * gFade;
      drawWispFast(g.r.x, g.r.y, ghostColor(g.rec.skin, frameT), g.r.vy, GHOST_K, g.r.f);
      if (g.own) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(g.r.x, g.r.y, R + 2, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.globalAlpha = 1;
  }

  // jogador: rastro de luz, auréola e contorno
  if (!showcase && !run.crashed) {
    const col = skinColor(skin, frameT);
    // encolhido: diminui rápido e volta piscando no fim
    const mk = player.mini > 0 ? (player.mini < 50 && Math.floor(frameT / 5) % 2 ? 0.8 : MINI_K + 0.1) : 1;
    drawTrail(ctx, trail, trailId, ghostColor(skin, frameT, 10), frameT, mk);
    ctx.globalAlpha = 1;
    if (run.mag > 0) {
      ctx.strokeStyle = 'rgba(255,107,107,.35)'; ctx.lineWidth = 2; ctx.setLineDash([4, 6]);
      ctx.beginPath(); ctx.arc(player.x, player.y, MAG_REACH * (0.55 + 0.45 * ((frameT % 40) / 40)), 0, 7); ctx.stroke(); ctx.setLineDash([]);
    }
    const halo = carimbo(player.mini > 0 ? 'halo-mini' : 'halo', R * 7, (g) => {
      const gr = g.createRadialGradient(0, 0, R * 0.6, 0, 0, R * 3.4);
      gr.addColorStop(0, player.mini > 0 ? 'rgba(92,240,168,.45)' : 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(0, 0, R * 3.4, 0, 7); g.fill();
    });
    ctx.drawImage(halo, player.x - R * 3.5, player.y - R * 3.5, R * 7, R * 7);
    // bolha do trecho protegido: pisca nos últimos metros
    if (player.isProtected() && (state === 'playing' || state === 'armed')) {
      const falta = PROT_M - meters(player.x);
      if (falta > 20 || Math.floor(frameT / 6) % 2) {
        const rb = R * 2.1 + Math.sin(frameT / 10) * 1.2;
        ctx.fillStyle = 'rgba(190,240,255,.2)'; ctx.strokeStyle = 'rgba(235,252,255,.9)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(player.x, player.y, rb, 0, 7); ctx.fill(); ctx.stroke();
      }
    }
    const blink = player.inv > 0 && Math.floor(frameT / 4) % 2;
    if (!blink) drawWisp(player.x, player.y, col, player.vy, true, mk, frameT);
  }

  // partículas
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    const a = Math.max(0, Math.min(1, p.life / 40)) * p.alpha;
    if (a <= 0) continue;
    ctx.globalAlpha = a; ctx.fillStyle = p.color;
    if (p.kind === 'soul') {
      const sw = Math.sin(p.life / 8) * 3;
      drawWispFast(p.x + (VERT ? 0 : sw), p.y + (VERT ? sw : 0), p.color, 0, SOUL_K, p.life);
    } else if (p.kind === 'ring') {
      ctx.strokeStyle = p.color; ctx.lineWidth = 3 * (p.life / p.max);
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.stroke();
    } else if (p.kind === 'confetti') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 2); ctx.restore();
    } else if (p.kind === 'fly') {
      ctx.globalAlpha = 1;
      if (p.item === 'xp') drawGem(p.x, p.y, 0.8); else drawCoin(p.x, p.y, 1, 0.8);
    } else {
      bola(ctx, p.x, p.y, p.size || 2, p.color);
    }
  }
  ctx.globalAlpha = 1;

  // ---------- tela ----------
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // números das marcas de distância, sempre de pé
  ctx.font = F_MARCA; ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.textAlign = VERT ? 'left' : 'center';
  for (let i = 0; i < nMarcas; i++) {
    const m = labels[i], x = START_X + m * 20, yy = cave.botAt(x) - 12;
    ctx.fillText(textoM(m), telaX(x, yy), VERT ? telaY(x, yy) - 6 : telaY(x, yy));
  }
  // estrelas no caminho, sempre de pé, junto da margem
  if (!showcase) for (let i = 0; i < STARS.length; i++) {
    const x = START_X + STARS[i] * 20;
    if (x < camX - 20 || x > camX + vw + 20) continue;
    const y = cave.topAt(x) + 30;
    drawStar(telaX(x, y), telaY(x, y), 15, i < run.stars);
  }
  for (let i = 0; i < pops.length; i++) pops[i].t += dF;
  enxuga(pops, popVivo);
  for (let i = 0; i < pops.length; i++) {
    const p = pops[i], px = telaX(p.x, p.y), py = telaY(p.x, p.y);
    ctx.globalAlpha = Math.min(1, (50 - p.t) / 15);
    ctx.font = F_POP; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1a1230'; ctx.lineWidth = 4; ctx.strokeText(p.text, px, py - 18 - p.t * 0.8);
    ctx.fillStyle = p.color; ctx.fillText(p.text, px, py - 18 - p.t * 0.8);
  }
  ctx.globalAlpha = 1;
  // nomes dos líderes da semana sobre os fantasmas deles
  // (a lista dos que têm nome, do 1º para baixo, é refeita de vez em quando, não a cada quadro)
  if (gFade > 0) {
    if (!gl.comNome || frameT - gl.comNomeT > 30 || frameT < gl.comNomeT) {
      gl.comNome = gl.filter((g) => g.rec.nick).sort((a, b) => a.rec.seasonPos - b.rec.seasonPos); gl.comNomeT = frameT;
    }
    // um nome que encostaria em outro sobe uma linha ou fica de fora
    const used = nomesUsados; nNomes = 0;   // x, y, w de cada nome já posto
    for (let i = 0; i < gl.comNome.length; i++) {
      const g = gl.comNome[i];
      if (g.dead || g.gone || !(g.r.x > camX - 40 && g.r.x < camX + vw + 40)) continue;
      const lx = telaX(g.r.x, g.r.y), ly = telaY(g.r.x, g.r.y);
      const e = etiqueta(g);
      if (!e) continue;
      const w = e.w;
      let y = ly - 20 * cam.s - 6;
      if (!livre(lx, y, w)) { if (livre(lx, y - 15, w)) y -= 15; else if (livre(lx, y - 30, w)) y -= 30; else continue; }
      used[nNomes] = lx; used[nNomes + 1] = y; used[nNomes + 2] = w; nNomes += 3;
      ctx.globalAlpha = 0.9 * gFade;
      // em pixels inteiros da tela, para a imagem não borrar
      ctx.setTransform(1, 0, 0, 1, Math.round(lx * dpr - e.c.width / 2), Math.round((y - ETIQ_BASE) * dpr));
      ctx.drawImage(e.c, 0, 0);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }
  if (!showcase && !run.crashed) drawYou(s);
  // vinheta
  ctx.drawImage(vinheta(), 0, 0, cw, ch);
  if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, cw, ch); flash *= 0.85 ** dF; if (flash < 0.02) flash = 0; }

  const top = Math.max(14, offY * 0.5 - 34);
  if (state === 'playing' || state === 'countdown' || state === 'dead') {
    drawHud(top);
    hudPower(cw / 2, top + 118);
  }
  drawBanners(top);
  if (state === 'armed' || (guia && state === 'playing' && player.isProtected())) drawGuia(offY + H * s);
  if (state === 'countdown') {
    const n = Math.ceil(countdownT / 30), f = (countdownT % 30) / 30;
    ctx.textAlign = 'center';
    ctx.save(); ctx.translate(cw / 2, ch / 2); ctx.scale(1 + f * 0.4, 1 + f * 0.4);
    hudText(String(n), 0, 30, 90); ctx.restore();
  }
}

// guia da largada: as duas ações, com a que o dedo está fazendo acesa
const F_GUIA = `19px ${DISPLAY}`;
function drawGuia(baseY) {
  const linhas = VERT ? [t('Segure para ir à direita'), t('Solte para ir à esquerda')] : [t('Segure para subir'), t('Solte para descer')];
  const armado = state === 'armed', ativa = armado ? Math.floor(frameT / 55) % 2 : input.down ? 0 : 1;
  const falta = PROT_M - meters(player.x);
  ctx.font = F_GUIA; ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  const w = Math.min(cw - 24, Math.max(ctx.measureText(linhas[0]).width, ctx.measureText(linhas[1]).width) + 58), h = 36;
  // de lado cabe pouco: as duas ficam lado a lado, embaixo
  const lado = !VERT && ch < 520, y0 = lado ? ch - 50 : VERT ? ch - 128 : Math.min(baseY + 28, ch - 104);
  for (let i = 0; i < 2; i++) {
    const on = i === ativa, x = lado ? cw / 2 + (i ? 1 : -1) * (w / 2 + 6) : cw / 2, y = lado ? y0 : y0 + i * (h + 8);
    ctx.globalAlpha = (on ? 1 : 0.55) * Math.min(1, falta / 10);
    ctx.fillStyle = '#1a1230'; ctx.beginPath(); ctx.roundRect(x - w / 2 - 3, y - 3, w + 6, h + 8, 20); ctx.fill();
    ctx.fillStyle = on ? '#ffd34d' : '#4a3a6e'; ctx.beginPath(); ctx.roundRect(x - w / 2, y, w, h, 17); ctx.fill();
    ctx.fillStyle = on ? '#2a1a00' : '#fff';
    ctx.fillText(linhas[i], x + 11, y + 25);
    // seta para onde a capi vai (em pé: direita e esquerda)
    ctx.save(); ctx.translate(x - w / 2 + 22, y + h / 2); ctx.rotate((VERT ? [1, -1][i] : [0, 2][i]) * Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(8, 6); ctx.lineTo(-8, 6); ctx.closePath(); ctx.fill(); ctx.restore();
  }
  ctx.globalAlpha = 1;
}
function drawStar(x, y, r, cheia) {
  ctx.beginPath();
  for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + (j * Math.PI) / 5, q = j % 2 ? r * 0.48 : r; ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  ctx.closePath(); ctx.lineJoin = 'round';
  ctx.strokeStyle = '#1a1230'; ctx.lineWidth = 5; ctx.stroke();
  ctx.fillStyle = cheia ? '#ffd34d' : 'rgba(255,255,255,.85)'; ctx.fill();
}

// placar do alto: metros, próxima estrela (ou posição) e moedas
const hudSub = { live: undefined, vivos: -2, txt: '' }, hudMeta = { m: -1, txt: '' }, hudMoedas = { n: -1, txt: '' };
function drawHud(top) {
  const g = ctx;
  g.textAlign = 'center';
  hudText(textoM(meters(player.x)), cw / 2, top + 44, 46);
  // a frase de baixo só é montada de novo quando o que ela diz muda (era traduzida e montada em todo quadro)
  let vivos = -1;
  if (!live) { vivos = 0; for (let i = 0; i < ghosts.length; i++) { const f = ghosts[i]; if (!f.dead && !f.gone) vivos++; } }
  if (hudSub.live !== live || hudSub.vivos !== vivos) {
    hudSub.live = live; hudSub.vivos = vivos;
    const gh = live && live.who === 'fantasmas';
    if (live && live.few) hudSub.txt = t(gh ? 'Passou {b} de {n} fantasmas' : 'Passou {b} de {n} jogadores', { b: live.below, n: live.others });
    else if (live) hudSub.txt = t(gh ? 'À frente de {p}% dos fantasmas' : 'À frente de {p}% dos jogadores', { p: live.pct });
    else hudSub.txt = t('{n} fantasmas no ar', { n: vivos });
  }
  // até a chegada, o que vale é a próxima estrela
  const falta = run.stars < STARS.length ? STARS[run.stars] - meters(player.x) : 0;
  if (falta > 0 && hudMeta.m !== falta) { hudMeta.m = falta; hudMeta.txt = t('{n}ª estrela em {m} m', { n: run.stars + 1, m: falta }); }
  const sub = falta > 0 ? hudMeta.txt : hudSub.txt;
  g.font = F_SUB; g.lineJoin = 'round';
  g.strokeStyle = 'rgba(20,12,38,.85)'; g.lineWidth = 4; g.strokeText(sub, cw / 2, top + 69);
  g.fillStyle = falta > 0 ? '#ffe28a' : live && !live.few ? '#b8ffdc' : 'rgba(255,255,255,.85)';
  g.fillText(sub, cw / 2, top + 69);
  hudCounts(cw / 2, top + 94, g);
}
// moedas da corrida
function hudCounts(cx, y, g) {
  if (hudMoedas.n !== run.coins) { hudMoedas.n = run.coins; hudMoedas.txt = String(run.coins); }
  const b = hudMoedas.txt;
  g.font = F_CONTA; g.lineJoin = 'round';
  let x = cx - (18 + g.measureText(b).width) / 2;
  g.save(); g.translate(x + 7, y - 6); drawCoin(0, 0, 1, 0.9, g); g.restore();
  x += 18; g.textAlign = 'left';
  g.strokeStyle = '#1a1230'; g.lineWidth = 4; g.strokeText(b, x, y); g.fillStyle = '#ffe28a'; g.fillText(b, x, y);
}
// o nome cabe em (lx, yy) sem encostar nos que já foram postos neste quadro?
function livre(lx, yy, w) {
  const u = nomesUsados;
  for (let i = 0; i < nNomes; i += 3) if (Math.abs(u[i] - lx) < (u[i + 2] + w) / 2 && Math.abs(u[i + 1] - yy) < 15) return false;
  return true;
}
// nome de um líder sobre o filhote dele: imagem feita uma vez (por tamanho de tela)
const ETIQ_BASE = 15, ETIQ_H = 22;   // linha de base do texto e altura da imagem
// Fica guardada no registro do líder (o mesmo no menu e na partida). Criar a imagem custa mais que um quadro
// de texto, então nasce no máximo uma por quadro: quem ainda não tem aparece um instante depois.
let etiqT = -1;
const etiquetas = new WeakMap();   // registro do líder -> imagem do nome
function etiqueta(g) {
  let e = etiquetas.get(g.rec);
  if (e && e.dpr === dpr && e.nick === g.rec.nick && e.pos === g.rec.seasonPos) return e;
  if (etiqT === frameT) return null;
  etiqT = frameT;
  const sp = g.rec.seasonPos, mark = sp <= 3 ? SEASON_MARK[sp] : `${sp}º`, bd = badgeOf(g.rec.badge);
  const txt = `${mark} ${bd ? bd + ' ' : ''}${g.rec.nick}`;
  ctx.font = F_NOME;
  const tw = ctx.measureText(txt).width;
  const c = document.createElement('canvas'); c.width = Math.ceil((tw + 14) * dpr); c.height = Math.ceil(ETIQ_H * dpr);
  const q = c.getContext('2d'); q.setTransform(dpr, 0, 0, dpr, c.width / 2, ETIQ_BASE * dpr);
  q.font = F_NOME; q.textAlign = 'center'; q.lineJoin = 'round';
  q.strokeStyle = 'rgba(20,12,38,.85)'; q.lineWidth = 3.5; q.strokeText(txt, 0, 0);
  q.fillStyle = g.rec.nameColor ? nameColorOf(g.rec.nameColor) : '#fff'; q.fillText(txt, 0, 0);
  e = { c, w: tw + 6, dpr, nick: g.rec.nick, pos: sp };
  etiquetas.set(g.rec, e);
  return e;
}
// cristal (vale moedas): as águas vão do azul ao verde, ao laranja e ao roxo, então ele não depende só da cor:
// violeta vivo, contorno branco grosso, borda escura por fora e um brilho que pulsa
const GEM_W = 48;
function drawGem(x, y, k = 1, pulso = 0, vert = VERT, ctx = mainCtx) {   // vert: o desenho está com o mundo girado
  const w = GEM_W * k;
  if (pulso) {
    const a0 = ctx.globalAlpha, q = w * (0.9 + 0.2 * pulso);
    ctx.globalAlpha = a0 * (0.6 + 0.4 * pulso);
    ctx.drawImage(carimbo('cristal-brilho', GEM_W, paintGemGlow), x - q / 2, y - q / 2, q, q);
    ctx.globalAlpha = a0;
  }
  ctx.drawImage(carimbo(vert ? 'cristal-v' : 'cristal', GEM_W, vert ? paintGemV : paintGemH), x - w / 2, y - w / 2, w, w);
}
const paintGemV = (g) => paintGem(g, true), paintGemH = (g) => paintGem(g, false);
function paintGemGlow(g) {
  const gr = g.createRadialGradient(0, 0, 6, 0, 0, 23);
  gr.addColorStop(0, 'rgba(255,255,255,.85)'); gr.addColorStop(0.45, 'rgba(255,225,255,.4)'); gr.addColorStop(1, 'rgba(255,225,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 23, 0, 7); g.fill();
}
function paintGem(g, vert) {
  if (vert) g.rotate(-Math.PI / 2);   // em pé na tela nos dois modos
  const losango = () => { g.beginPath(); g.moveTo(0, -11); g.lineTo(8.5, 0); g.lineTo(0, 11); g.lineTo(-8.5, 0); g.closePath(); };
  g.lineJoin = 'round';
  losango(); g.strokeStyle = '#2a0f45'; g.lineWidth = 8; g.stroke();
  g.strokeStyle = '#fff'; g.lineWidth = 4.5; g.stroke();
  g.fillStyle = '#c43cff'; g.fill();
  // facetas
  g.fillStyle = '#f2b5ff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(0, 0); g.lineTo(-8.5, 0); g.closePath(); g.fill();
  g.fillStyle = '#dd7bff'; g.beginPath(); g.moveTo(0, -11); g.lineTo(8.5, 0); g.lineTo(0, 0); g.closePath(); g.fill();
  g.fillStyle = '#8f1fd0'; g.beginPath(); g.moveTo(0, 11); g.lineTo(8.5, 0); g.lineTo(0, 0); g.closePath(); g.fill();
}
function drawCoin(x, y, spin = 1, k = 1, ctx = mainCtx) {
  const sx = Math.max(0.25, Math.abs(spin)), w = 18 * k * (VERT ? 1 : sx), h = 18 * k * (VERT ? sx : 1);
  ctx.drawImage(carimbo('moeda', 18, paintCoin), x - w / 2, y - h / 2, w, h);
}
function paintCoin(g) {
  g.beginPath(); g.arc(0, 0, 7.5, 0, 7);
  g.fillStyle = '#ffd34d'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#a8740a'; g.stroke();
  g.beginPath(); g.arc(-1.5, -1.5, 2.4, 0, 7); g.fillStyle = 'rgba(255,255,255,.7)'; g.fill();
}

// texto grande com contorno e relevo, no estilo da logo
const fontes = {};
function hudText(t, x, y, size, ctx = mainCtx) {
  ctx.font = fontes[size] || (fontes[size] = `${size}px ${DISPLAY}`);
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#4f37c4'; ctx.fillText(t, x, y + size * 0.08);
  ctx.strokeStyle = '#1a1230'; ctx.lineWidth = size * 0.14; ctx.strokeText(t, x, y);
  ctx.fillStyle = '#fff'; ctx.fillText(t, x, y);
}

function drawBanners(top) {
  for (const b of banners) b.t += dF;
  const short = bannerCurto;
  enxuga(banners, bannerVivo);
  for (const b of banners) {
    const dur = short(b) ? 70 : 130;
    const pin = Math.min(1, b.t / 10), pout = Math.max(0, (b.t - dur + 20) / 20);
    const pop = pin < 1 ? 0.6 + 0.4 * easeOutBack(pin) : 1;
    ctx.save();
    ctx.globalAlpha = 1 - pout;
    ctx.textAlign = 'center';
    if (short(b)) {
      ctx.translate(cw / 2, top + (b.kind === 'pct' ? 180 : 152) - pout * 10); ctx.scale(pop, pop);
      ctx.font = F_FAIXA; ctx.fillStyle = b.kind === 'pct' ? '#5cf0a8' : '#ffd34d';
      ctx.strokeStyle = '#1a1230'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.strokeText(b.text, 0, 0); ctx.fillText(b.text, 0, 0);
    } else {
      ctx.translate(cw / 2, (VERT ? ch * 0.42 : ch * 0.3) + (b.kind === 'power' ? 78 : 0)); ctx.scale(pop, pop);
      const ouro = b.kind === 'record' || b.kind === 'star', col = ouro ? '#ffd34d' : b.kind === 'power' ? b.color : '#fff';
      ctx.font = F_FAIXAO; ctx.lineJoin = 'round';
      ctx.fillStyle = ouro ? '#d9a514' : b.kind === 'power' ? '#1a1230' : '#4f37c4'; ctx.fillText(b.text, 0, 4);
      ctx.strokeStyle = '#1a1230'; ctx.lineWidth = 7; ctx.strokeText(b.text, 0, 0);
      ctx.fillStyle = col; ctx.fillText(b.text, 0, 0);
      if (b.sub) { ctx.font = F_FAIXA_SUB; ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(b.sub, 0, 30); }
    }
    ctx.restore();
  }
}
const F_FAIXA = `22px ${DISPLAY}`, F_FAIXAO = `44px ${DISPLAY}`, F_FAIXA_SUB = `600 17px ${BODY}`;
const easeOutBack = (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2;

// etiqueta "VOCÊ" com setinha sobre o jogador, no começo da partida
function drawYou(s) {
  const hold = introRuns <= 3 ? 240 : 110;
  let a = 1;
  if (state === 'playing' || state === 'dead') a = Math.max(0, Math.min(1, (hold - player.f) / 30));
  else if (state !== 'armed') a = 0;
  if (a <= 0) return;
  // desenhado em coordenadas de tela (já de pé), logo acima do jogador
  const k = 1;
  const bob = Math.sin(frameT / 9) * 3;
  const [x, py] = toScreen(player.x, player.y);
  const y = py - R * s - 16 + bob;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = `${14 * k}px ${DISPLAY}`; ctx.textAlign = 'center';
  const w = ctx.measureText(t('VOCÊ')).width + 18 * k, h = 24 * k;
  ctx.fillStyle = '#d9a514';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h - 5 * k, w, h, 12 * k); ctx.fill();
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h - 8 * k, w, h, 12 * k); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 6 * k, y - 9 * k); ctx.lineTo(x + 6 * k, y - 9 * k); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#2a1a00'; ctx.fillText(t('VOCÊ'), x, y - 15 * k);
  if (state === 'armed') {
    // anel pulsando enquanto espera o primeiro toque
    const p = (frameT % 60) / 60;
    ctx.globalAlpha = a * (1 - p); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2.5 * k;
    ctx.beginPath(); ctx.arc(x, py, (R + 4 + p * 24) * s, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

// o "wisp": cabeça redonda (é ela que colide), cauda de chama e olhos que piscam
function drawWisp(x, y, color, vy, isPlayer, scale = 1, t = 0, ctx = mainCtx) {
  const r = R * scale;
  const st = Math.max(-0.18, Math.min(0.18, vy * 0.035)); // estica ao cair, achata ao subir
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.max(-0.35, Math.min(0.35, vy * 0.05)));
  ctx.scale(1 - st * 0.5, 1 + st);
  if (CAPI) { drawCapi(ctx, color, r, isPlayer, t, VERT); ctx.restore(); return; }
  // cauda
  const wob = Math.sin(t / 5) * r * 0.25;
  ctx.fillStyle = color;
  const a0 = ctx.globalAlpha;
  ctx.globalAlpha = a0 * 0.75;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.quadraticCurveTo(-r * 1.5, -r * 0.9 + wob, -r * 2.5, wob * 1.4);
  ctx.quadraticCurveTo(-r * 1.5, r * 0.9 + wob, 0, r);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = a0;
  // cabeça
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  if (isPlayer) {
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-r * 0.35, -r * 0.45, r * 0.28, r * 0.16, -0.5, 0, 7); ctx.fill();
  }
  // olhos
  const closed = isPlayer && (t % 190) < 7;
  ctx.fillStyle = '#1a1230';
  if (VERT) {
    // em pé o mundo está girado: os olhos ficam lado a lado na tela, olhando para cima (para onde ele vai)
    const ex = 4.5 * scale, ey = 2.8 * scale;
    if (closed) { ctx.fillRect(ex - 0.7 * scale, -ey - 1.6 * scale, 1.4 * scale, 3.2 * scale); ctx.fillRect(ex - 0.7 * scale, ey - 1.6 * scale, 1.4 * scale, 3.2 * scale); }
    else { ctx.beginPath(); ctx.arc(ex, -ey, 2.4 * scale, 0, 7); ctx.arc(ex, ey, 2.4 * scale, 0, 7); ctx.fill(); }
  } else {
    const ey = -2 * scale;
    if (closed) { ctx.fillRect(1.5 * scale, ey, 3.2 * scale, 1.4 * scale); ctx.fillRect(6.5 * scale, ey, 3.2 * scale, 1.4 * scale); }
    else { ctx.beginPath(); ctx.arc(3 * scale, ey, 2.4 * scale, 0, 7); ctx.arc(8 * scale, ey, 2.4 * scale, 0, 7); ctx.fill(); }
  }
  ctx.restore();
}


// ---------- sprites dos fantasmas ----------
// Desenhar o wisp com caminhos e transparência é caro no Safari do iPhone; com 40 fantasmas
// juntos no começo da partida o FPS caía. Cada fantasma vira uma imagem pequena, desenhada
// uma vez (por cor, tamanho e fase da cauda) e depois só carimbada com drawImage.
const sprites = new Map();   // cor -> Map(tamanho e fase -> desenho): achar o desenho não cria texto nenhum
let spriteK = 0, spriteN = 0;
const TAIL_PHASES = 6;
// tamanho dos filhotes na tela. No CapiWisp! a "alma" que sobe quando um filhote some usa o mesmo tamanho
// (era 0,60 contra 0,62): assim aproveita os desenhos prontos, em vez de criar 6 novos por cor no meio da partida.
const GHOST_K = CAPI ? 0.62 : 0.82, SOUL_K = CAPI ? GHOST_K : 0.6;
function wispSprite(color, scale, phase) {
  const K = dpr * cam.s;                       // pixels do aparelho por unidade do mundo
  if (K !== spriteK || spriteN > 600) { sprites.clear(); spriteK = K; spriteN = 0; }
  let porCor = sprites.get(color);
  if (!porCor) sprites.set(color, porCor = new Map());
  const key = Math.round(scale * 1000) * 8 + phase;
  let sp = porCor.get(key);
  if (sp) return sp;
  spriteN++;
  const r = R * scale;
  const ax = Math.ceil(2.9 * r * K) + 2, ay = Math.ceil(1.3 * r * K) + 2;
  const c = document.createElement('canvas');
  c.width = ax + Math.ceil((CAPI ? 1.45 : 1.1) * r * K) + 2; c.height = ay * 2;
  const g = c.getContext('2d');
  g.setTransform(K, 0, 0, K, ax, ay);
  // t escolhido para a cauda ficar na fase pedida (o balanço é sin(t / 5))
  drawWisp(0, 0, color, 0, false, scale, (phase / TAIL_PHASES) * Math.PI * 10, g);
  sp = { c, ax: ax / K, ay: ay / K, w: c.width / K, h: c.height / K };
  porCor.set(key, sp);
  return sp;
}
// Aquecimento: os desenhos dos filhotes desta partida (cada cor em 6 fases da cauda) ficam prontos antes,
// um por quadro, enquanto o jogo está parado no menu ou esperando o primeiro toque. Sem isso cada cor
// nova que aparecia (e cada tom do arco-íris) era desenhada na hora, no meio da partida.
const aquecer = [];
function coresDe(id, out) {
  const s = skinById[id] || SKINS[0];
  if (s.color.startsWith('#')) { out.add(s.color); return; }
  for (let t = 0; t < 600; t += 2) out.add(ghostColor(id, t));   // cores animadas: todos os tons por onde passam
}
function aquecerSprites(lista) {
  const cores = new Set();
  for (const g of lista) if (g.show !== false) coresDe(g.rec.skin, cores);
  aquecer.length = 0;
  for (const c of cores) for (let ph = 0; ph < TAIL_PHASES; ph++) { aquecer.push(c, GHOST_K, ph); if (SOUL_K !== GHOST_K) aquecer.push(c, SOUL_K, ph); }
}
function aquecerUm() {
  if (!aquecer.length || state === 'playing' || state === 'countdown' || state === 'loading') return;
  const ph = aquecer.pop(), k = aquecer.pop(), c = aquecer.pop();
  wispSprite(c, k, ph);
}
// figuras pequenas e repetidas (moeda, cristal, bolinhas): desenhadas uma vez e carimbadas
const carimbos = new Map();
let carimboK = 0;
function carimbo(key, w, draw) {
  const K = dpr * cam.s;
  if (K !== carimboK || carimbos.size > 400) { carimbos.clear(); carimboK = K; }
  let c = carimbos.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = Math.ceil(w * K);
    const g = c.getContext('2d'); g.setTransform(c.width / w, 0, 0, c.width / w, c.width / 2, c.width / 2);
    draw(g); carimbos.set(key, c);
  }
  return c;
}
// bolinhas (partículas e rastros, centenas por quadro): guardadas direto pela cor
const bolas = new Map();
let bolaK = 0;
function bolaDe(color) {
  const K = dpr * cam.s;
  if (K !== bolaK || bolas.size > 300) { bolas.clear(); bolaK = K; }
  let c = bolas.get(color);
  if (!c) {
    c = document.createElement('canvas'); c.width = c.height = Math.ceil(24 * K);
    const b = c.getContext('2d'); b.setTransform(c.width / 24, 0, 0, c.width / 24, c.width / 2, c.width / 2);
    b.fillStyle = color; b.beginPath(); b.arc(0, 0, 11, 0, 7); b.fill();
    bolas.set(color, c);
  }
  return c;
}
// bolinha lisa; fora da tela do jogo (prévia da loja) desenha direto
function bola(g, x, y, r, color) {
  if (g !== ctx) { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); return; }
  const c = bolaDe(color);
  const w = (24 / 11) * r;
  g.drawImage(c, x - w / 2, y - w / 2, w, w);
}
// escurecido das beiradas da tela: uma imagem pequena esticada, em vez de um degradê refeito em todo quadro
let vinhetaC = null;
function vinheta() {
  const w = Math.ceil(cw / 4), h = Math.ceil(ch / 4);
  if (vinhetaC && vinhetaC.width === w && vinhetaC.height === h) return vinhetaC;
  vinhetaC = document.createElement('canvas'); vinhetaC.width = w; vinhetaC.height = h;
  const g = vinhetaC.getContext('2d'), vg = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.45)');
  g.fillStyle = vg; g.fillRect(0, 0, w, h);
  return vinhetaC;
}
// cor do fantasma: o arco-íris anda em 12 tons, para caber no cache
function ghostColor(id, t, q = 30) {
  const s = skinById[id] || SKINS[0];
  return animColor(s.color, t, q);
}
function drawWispFast(x, y, color, vy, scale, t) {
  const phase = Math.floor(((t / 5) / (Math.PI * 2)) * TAIL_PHASES) % TAIL_PHASES;
  const sp = wispSprite(color, scale, phase);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.max(-0.35, Math.min(0.35, vy * 0.05)));
  ctx.drawImage(sp.c, -sp.ax, -sp.ay, sp.w, sp.h);
  ctx.restore();
}

// ---------- laço principal ----------
// A simulação anda sempre em passos de 1/60 s (o ranking depende disso), mas a tela pode ser de 60, 90
// ou 120 Hz. Entre um passo e outro o desenho adianta cada um pela última velocidade: sem isso, numa
// tela de 90 Hz o canal andava dois quadros e parava um, e parecia engasgado.
let last = performance.now(), acc = 0, fxAcc = 0, wakeT = -1;
const STEP = 1000 / FPS;
let dF = 1;   // tempo deste quadro, em passos de 1/60 s (efeitos que não são da simulação)
// quem foi adiantado neste quadro e onde estava (listas reaproveitadas: só o contador volta a zero)
const adiQuem = [], adiX = [], adiY = [];
let adiN = 0;
function adianta(o, a) {
  const dx = o.x - o.px, dy = o.y - o.py;
  if (!(Math.abs(dx) < 12 && Math.abs(dy) < 12)) return;   // sem posição anterior, ou acabou de reviver
  adiQuem[adiN] = o; adiX[adiN] = o.x; adiY[adiN] = o.y; adiN++;
  o.x += dx * a; o.y += dy * a;
}
// devolve todo mundo à posição da simulação (sempre, mesmo se o desenho falhar: o ranking depende dela)
function volta() {
  for (let i = 0; i < adiN; i++) { const o = adiQuem[i]; o.x = adiX[i]; o.y = adiY[i]; }
  adiN = 0;
}
// tira do lugar os itens que acabaram, sem criar outra lista (era um filter por quadro)
function enxuga(arr, vivo) {
  let n = 0;
  for (let i = 0; i < arr.length; i++) { const v = arr[i]; if (vivo(v)) arr[n++] = v; }
  if (arr.length !== n) arr.length = n;
}
const pVivo = (p) => p.life > 0, popVivo = (p) => p.t < 50;
const bannerCurto = (b) => b.kind === 'meter' || b.kind === 'pct', bannerVivo = (b) => b.t < (bannerCurto(b) ? 70 : 130);
const musica = { mode: 'off', intensity: 0, key: 0, slow: false, duck: false };
function loop(now) {
  // já pede o próximo quadro: se algo falhar no meio deste, o jogo não congela para sempre
  requestAnimationFrame(loop);
  let dt = Math.min(100, Math.max(0, now - last)); last = now;
  if (Math.abs(dt - STEP) < 0.4) dt = STEP;   // tela de 60 Hz: um passo certinho por quadro
  dF = dt / STEP; tTela += dt;
  fxAcc += dF;
  const fx = Math.floor(fxAcc + 1e-6); fxAcc -= fx; frameT += fx;
  if (DEBUG && window.__paused) { acc = 0; } else if (state === 'playing') {
    tJogo += dt; acc += dt * timeScale();
    while (acc >= STEP - 1e-6) { tick(); acc -= STEP; if (state !== 'playing') { acc = 0; break; } }
  } else if (state === 'countdown') {
    const before = Math.ceil(countdownT / 30);
    countdownT -= dF;
    if (Math.ceil(countdownT / 30) !== before && countdownT > 0) sfx('count');
    if (countdownT <= 0) { countdownT = 0; state = 'playing'; acc = 0; }
  } else if (state === 'ready') {
    acc += dt;
    while (acc >= STEP - 1e-6) { stepAttract(); acc -= STEP; }
  }
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.life -= dF;
    if (p.kind === 'fly') { const k = 1 - Math.max(0, p.life) / p.max, q = 1 - (0.75 - 0.5 * k) ** dF; p.x += (player.x - p.x) * q; p.y += (player.y - p.y) * q; continue; }
    p.x += (p.vx || 0) * dF; p.y += (p.vy || 0) * dF;
    // gravidade das partículas aponta para baixo NA TELA (no modo em pé, isso é +x no mundo)
    if (p.kind === 'soul') { if (VERT) p.vx *= 0.99 ** dF; else p.vy *= 0.99 ** dF; }
    else if (p.kind === 'ring') { p.r += ((p.max - p.life) * 0.12 + 1.5) * dF; }
    else if (p.kind === 'confetti') { p.vx -= UPX * 0.15 * dF; p.vy -= UPY * 0.15 * dF; if (VERT) p.vy *= 0.98 ** dF; else p.vx *= 0.98 ** dF; p.rot += 0.2 * dF; }
    else if (!p.nograv) { p.vx -= UPX * 0.12 * dF; p.vy -= UPY * 0.12 * dF; }
  }
  enxuga(particles, pVivo);
  if (particles.length > 700) particles.splice(0, particles.length - 700);
  if (soundReady) {
    const gm = state === 'playing' || state === 'countdown' || state === 'armed' || state === 'dead';
    musica.mode = state === 'loading' || (state === 'ad' && !PORTAL) ? 'off' : gm ? 'game' : 'menu';
    musica.intensity = player && gm ? Math.min(1, meters(player.x) / 1500) : 0;
    musica.key = player && gm ? phaseIndex(player.x) : 0;
    musica.slow = !!(run && run.slow > 0 && state === 'playing');
    musica.duck = state === 'dead';
    musicUpdate(musica);
  }
  if (player) {
    const a = Math.max(0, acc / STEP);
    if (state === 'playing') {
      adianta(player, a);
      for (let i = 0; i < ghosts.length; i++) { const g = ghosts[i]; if (g.show && !g.dead && !g.gone) adianta(g.r, a); }
      try { render(); } finally { volta(); }
    } else if (state === 'ready' && attract) {
      const at = attract, cx = at.camX, cy = at.camY;
      for (const g of at.ghosts) if (!g.dead && !g.gone) adianta(g.r, a);
      if (at.px !== undefined) { at.camX += (cx - at.px) * a; at.camY += (cy - at.py) * a; }
      try { render(); } finally { volta(); at.camX = cx; at.camY = cy; }
    } else render();
    aquecerUm();
  }
}

// ---------- entrada ----------
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (PORTAL) window.focus();   // dentro do iframe, sem o foco o teclado não chega ao jogo
  input.down = true;
  if (state === 'armed') launch();
});
const up = () => { input.down = false; };
window.addEventListener('pointerup', up);
window.addEventListener('pointercancel', up);
window.addEventListener('blur', up);
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.code !== 'ArrowUp') return;
  if (e.target && e.target.tagName === 'INPUT') return;
  e.preventDefault();
  if (e.repeat) return;
  if (PORTAL && state === 'dead' && cur === 'over') { if (performance.now() - overT0 > 700) $('againBtn').click(); return; }   // teclado: joga de novo
  input.down = true;
  if (state === 'ready' && cur === 'start') arm();
  else if (state === 'armed') launch();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') input.down = false; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { mandarTempo(); input.down = false; if (state === 'dead') finalizeRun(); }
  else { last = performance.now(); acc = 0; }   // voltou: o relógio recomeça daqui, sem um salto de vários passos de uma vez
});
window.addEventListener('pagehide', () => { if (state === 'dead') finalizeRun(); });

// som: o navegador só libera depois do primeiro toque; todo botão faz um clique
let soundReady = false;   // o navegador só deixa tocar depois do primeiro toque
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { unlock(); soundReady = true; }, { capture: true });
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('button');
  const el = b || (e.target.closest && e.target.closest('a'));
  if (el) track('clique', { botao: nomeBotao(el), tela: cur || state });
  if (b && b.id !== 'playBtn' && b.id !== 'againBtn') sfx('click');
}, { capture: true });
// som: tudo ligado -> só efeitos (sem música) -> tudo desligado -> tudo ligado
function paintMute() {
  const b = $('muteBtn');
  b.classList.toggle('off', isMuted()); b.classList.toggle('nomusic', !isMuted() && !musicOn());
  b.setAttribute('aria-label', isMuted() ? t('Ligar som') : !musicOn() ? t('Desligar som') : t('Desligar música'));
}
$('muteBtn').onclick = (e) => {
  e.stopPropagation();
  if (isMuted()) { setMuted(false); setMusicOn(true); toast(t('Som e música ligados')); }
  else if (musicOn()) { setMusicOn(false); toast(t('Música desligada (efeitos ligados)')); }
  else { setMuted(true); toast(t('Som desligado')); }
  track('sound_mode', { mode: isMuted() ? 'off' : musicOn() ? 'all' : 'sfx' });
  paintMute();
};
paintMute();

// em pé / deitado: troca só no menu (a câmera e os textos de controle acompanham)
const HELP_V = '<b>Segure</b> para ir à direita, <b>solte</b> para ir à esquerda. Você é o bonequinho com contorno branco e a etiqueta <b>VOCÊ</b>.';
const HELP_H = '<b>Segure</b> para subir, <b>solte</b> para descer. Você é o bonequinho com contorno branco e a etiqueta <b>VOCÊ</b>.';
function paintOrient() {
  $('orientBtn').classList.toggle('off', !VERT);
  $('orientBtn').setAttribute('aria-label', VERT ? t('Jogar deitado') : t('Jogar em pé'));
  $('helpCtl').innerHTML = t(VERT ? HELP_V : HELP_H);
}
$('orientBtn').onclick = (e) => {
  e.stopPropagation();
  if (state !== 'ready') return;
  VERT = !VERT; UPX = VERT ? 1 : 0; UPY = VERT ? 0 : -1;
  localStorage.setItem(ORIENT_KEY, VERT ? 'v' : 'h');
  sprites.clear(); spriteK = 0; camYv = H / 2;   // os olhos do sprite mudam com o modo
  resetAttract();
  paintOrient();
  toast(VERT ? t('Modo em pé') : t('Modo deitado'));
  track('orientation', { mode: VERT ? 'vertical' : 'horizontal' });
};
paintOrient();

$('playBtn').onclick = (e) => { e.stopPropagation(); sfx('play'); arm(); };
$('againBtn').onclick = () => { input.down = false; sfx('play'); playAgain(); };
$('shareBtn').onclick = share;
// idiomas (na tela de ajuda)
function renderLangs() {
  const box = $('langs'); box.innerHTML = '';
  for (const [code, name] of LANGS) {
    const b = Object.assign(document.createElement('button'), { className: 'tab' + (code === LANG ? ' on' : ''), textContent: name });
    b.onclick = (e) => { e.stopPropagation(); if (code !== LANG) setLang(code); };
    box.append(b);
  }
}
renderLangs();
// aparelho da equipe (fora das estatísticas do painel): 7 toques seguidos no título da ajuda, sem 1 s de pausa
let toquesEquipe = 0, ultimoToqueEquipe = 0;
$('helpTitulo').onclick = (e) => {
  e.stopPropagation();
  const agora = performance.now();
  toquesEquipe = agora - ultimoToqueEquipe < 1000 ? toquesEquipe + 1 : 1; ultimoToqueEquipe = agora;
  if (toquesEquipe < 7) return;
  toquesEquipe = 0;
  toast(trocarEquipe() ? t('Aparelho da equipe: ligado') : t('Aparelho da equipe: desligado'));
};
$('reviveBtn').onclick = revive;
$('buyBtn').onclick = (e) => { e.stopPropagation(); shopBuyOrUse(); };
$('shopAdBtn').onclick = (e) => { e.stopPropagation(); shopAd(); };
for (const b of document.querySelectorAll('#shopTabs .tab')) b.onclick = (e) => { e.stopPropagation(); shopTab = b.dataset.tab; shopSel = null; renderSkins(); };
$('doubleBtn').onclick = doubleCoins;
$('contBtn').onclick = revive;
$('contNo').onclick = () => declineRevive('button');
$('menuBtn').onclick = toMenu;
document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); go(b.dataset.go); }; });
document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = back; });
document.querySelectorAll('#periodTabs .tab').forEach((b) => {
  b.onclick = () => { rankPeriod = b.dataset.period; track('rank_tab', { period: rankPeriod }); loadRank(); };
});
const walletReady = syncWallet();
renderSkins();
setTimeout(checkPrizes, 2500);
setTimeout(syncStyle, 4000);
requestAnimationFrame(loop);
initAnalytics({ lang: LANG, streak: streakInfo().current, partidas: faixa(totalPartidas), dias: faixa(diasDeJogo()), lembretes: lembra.ligado ? 'sim' : 'nao', sem_anuncios: compras.semAnuncios() ? 'sim' : 'nao' });
load().then(() => track('abertura', { ms: Math.round(performance.now()), primeira: introRuns === 0, dias: diasDeJogo(), streak: streakInfo().current, online: net.online() && navigator.onLine }));
if (diasDeJogo() >= 1 && !localStorage.getItem('fdd:voltou')) { localStorage.setItem('fdd:voltou', DAY); track('voltou', { dias: diasDeJogo() }); }

// ---------- app (Android/iOS) ----------
ads.initAds().then(async () => {
  if (await ads.privacyOptionsRequired()) $('adPrivacy').hidden = false;
});
$('adPrivacy').onclick = (e) => { e.stopPropagation(); ads.showPrivacyOptions(); };
const CapApp = ads.native && window.Capacitor.Plugins.App;
if (CapApp) {
  // botão voltar do Android: fecha a subtela; no menu, sai do app; durante a partida, não faz nada
  CapApp.addListener('backButton', () => {
    if (['rank', 'stats', 'skinsScr', 'help', 'mais', 'semAds'].includes(cur)) back();
    else if (cur === 'over') toMenu();
    else if (cur === 'cont') declineRevive('back');
    else if (cur === 'start') CapApp.exitApp();
  });
}

// depuração: ?debug expõe o estado para testes automáticos
if (params.has('debug')) window.__fdd = { cam, cave, items, powers, input, get player() { return player; }, get run() { return run; }, get state() { return state; }, get ghosts() { return ghosts; }, get curve() { return curve; }, set curve(v) { curve = v; }, standingAt, streakInfo, get live() { return live; }, get attract() { return attract; },
  // avança n quadros de jogo na hora (testes com a aba em segundo plano)
  advance(n, pilot) { for (let i = 0; i < n && state === 'playing'; i++) { if (pilot) pilot(player, input); tick(); frameT++; } render(); } };

// CapiWisp!: troca logo e frase do menu
if (CAPI) {
  const logo = capiLogo(160);
  document.title = 'CapiWisp!';
  document.querySelectorAll('.word').forEach((w) => {
    w.setAttribute('aria-label', 'CapiWisp!');
    w.querySelector('.back').textContent = 'CapiWisp!';
    w.querySelectorAll('.mid, .front').forEach((s) => { s.innerHTML = 'CapiWisp<span class="bang">!</span>'; });
  });
  document.querySelectorAll('svg.wisp').forEach((sv) => {
    const img = document.createElement('img');
    img.src = logo; img.className = sv.getAttribute('class'); img.alt = '';
    img.style.width = '84px'; img.style.left = '-44px'; img.style.top = '-58px';
    sv.replaceWith(img);
  });
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (n.parentElement && /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue;
    const v = capi(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v;
  }
  const tag = document.querySelector('.tagline');
  if (tag) { tag.removeAttribute('data-t'); tag.textContent = t('Uma lagoa nova por dia. Você nada com a capi, e os filhotes de quem já jogou vêm atrás.'); }
}
