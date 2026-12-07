import { CONFIG } from '../config.js';
import {
  Cave, Runner, Ghost, makeBot, meters, GEN_VERSION, H, SEG, R, START_X, FPS, hashStr,
} from './sim.js';
import * as net from './net.js';
import * as ads from './ads.js';

// ---------- dia ----------
const TZ = 'America/Sao_Paulo';
const LAUNCH = '2026-12-06';
const params = new URLSearchParams(location.search);
function todayKey() {
  if (/^\d{4}-\d{2}-\d{2}$/.test(params.get('dia') || '')) return params.get('dia');
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}
const DAY = todayKey();
const DAY_NUM = Math.round((Date.parse(DAY + 'T00:00:00Z') - Date.parse(LAUNCH + 'T00:00:00Z')) / 86400000) + 1;
const COUNTRY = ((navigator.language || '').split('-')[1] || '').toUpperCase() || null;
const COUNTRY_NAME = { BR: 'do Brasil', PT: 'de Portugal', US: 'dos EUA', AR: 'da Argentina', MX: 'do México' };

// ---------- skins ----------
const SKINS = [
  { id: 'classico', name: 'Clássico', color: '#e8f4ff' },
  { id: 'lava', name: 'Lava', color: '#ff7a3d' },
  { id: 'limo', name: 'Limo', color: '#7ee35a' },
  { id: 'neon', name: 'Neon', color: '#ff4fd8' },
  { id: 'ouro', name: 'Ouro', color: '#ffd34d', premium: true },
  { id: 'arco', name: 'Arco-íris', color: 'rainbow', premium: true },
];
const skinById = Object.fromEntries(SKINS.map((s) => [s.id, s]));
function skinColor(id, t) {
  const s = skinById[id] || SKINS[0];
  return s.color === 'rainbow' ? `hsl(${(t * 3) % 360} 90% 65%)` : s.color;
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
if (skinById[skin]?.premium && !localStorage.getItem('fdd:owned:' + skin)) skin = 'classico';

// ---------- elementos ----------
const $ = (id) => document.getElementById(id);
const canvas = $('game');
const ctx = canvas.getContext('2d');
const screens = {};
for (const id of ['start', 'over', 'ad', 'rank', 'stats', 'skinsScr', 'help']) screens[id] = $(id);
let cur = null, prev = null;
function show(name) { cur = name; for (const k in screens) screens[k].classList.toggle('on', k === name); }
// abre uma subtela lembrando de onde veio (menu ou fim de partida)
function go(name) {
  prev = cur;
  show(name);
  if (name === 'rank') openRank();
  if (name === 'stats') renderStats();
  if (name === 'skinsScr') renderSkins();
}
function back() { show(prev && prev !== cur ? prev : 'start'); }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 1800); }

// ---------- estado ----------
const cave = new Cave(DAY);
let pool = [];          // registros de fantasmas (outros jogadores / bots)
let ghosts = [];        // Ghost em reprodução nesta partida
let player, run, state = 'loading', countdownT = 0, sessionPlays = 0;
let particles = [], deathMarks = [], shake = 0, frameT = 0, trail = [];
const input = { down: false };
// nas primeiras partidas a etiqueta "VOCÊ" fica mais tempo na tela
let introRuns = Number(localStorage.getItem('fdd:intro') || 0);

function newRun() {
  player = new Runner(cave);
  run = { inputs: [], revives: [], death_frame: 0, distance: 0, skin, reviveUsed: false, finalized: false };
  const own = store.runs.slice(-5).map((r) => ({ ...r, own: true }));
  const list = pool.slice(0, CONFIG.ghostLimit).concat(own);
  ghosts = list.map((rec) => { const g = new Ghost(cave, rec); g.own = !!rec.own; return g; });
  particles = []; deathMarks = []; shake = 0; trail = [];
}

// ---------- vitrine do menu: os fantasmas de hoje voando no fundo ----------
let attract = null;
function resetAttract() {
  const recs = pool.slice(0, 80);
  attract = { ghosts: recs.map((rec) => new Ghost(cave, rec)), camX: START_X, marks: [], wait: 0 };
}
function stepAttract() {
  if (!attract) return;
  let lead = -1;
  for (const g of attract.ghosts) {
    if (g.step()) { burst(g.r.x, g.r.y, skinColor(g.rec.skin, frameT), 6, 2.2, 0.3); attract.marks.push({ x: g.r.x, y: g.r.y }); }
    if (!g.dead && !g.gone) lead = Math.max(lead, g.r.x);
  }
  if (lead < 0) { if (++attract.wait > 90) resetAttract(); return; }
  // a câmera segue o grupo da frente sem dar trancos
  attract.camX += (lead - 60 - attract.camX) * 0.05;
}

// ---------- carregamento ----------
async function load() {
  $('dayLabel').textContent = `Caverna #${DAY_NUM} · ${DAY.split('-').reverse().join('/')}`;
  let real = [];
  if (net.online()) {
    try { real = await net.fetchGhosts(DAY, GEN_VERSION, CONFIG.ghostLimit); }
    catch (e) { console.warn('Falha ao buscar fantasmas', e); }
  }
  pool = [...real];
  // Modo demo (ou dia com poucos jogadores): completa com bots, que nunca entram no ranking online.
  const want = net.online() ? Math.min(CONFIG.botFill ?? 150, CONFIG.ghostLimit) : CONFIG.ghostLimit;
  const nBots = Math.max(0, want - real.length);
  const botCount = Number(params.get('bots')) || nBots;
  for (let i = 0; i < botCount; i++) pool.push(makeBot(cave, hashStr(DAY) + i * 7919));
  pool.sort(() => Math.random() - 0.5);
  $('ghostLabel').textContent = net.online()
    ? (real.length >= 5 ? `${real.length} fantasmas na caverna hoje` : 'Seja um dos primeiros fantasmas de hoje')
    : `${pool.length} fantasmas (modo demo)`;
  newRun();
  resetAttract();
  state = 'ready';
  $('playBtn').disabled = false;
  updateBest();
  show('start');
}

function updateBest() {
  $('bestLabel').textContent = store.best ? `Seu recorde hoje: ${store.best} m` : '';
}

// ---------- seletor de skins ----------
function renderSkins() {
  const box = $('skins'); box.innerHTML = '';
  for (const s of SKINS) {
    const b = document.createElement('button');
    b.className = 'skin' + (s.id === skin ? ' sel' : '');
    b.title = s.name;
    b.style.background = s.color === 'rainbow'
      ? 'conic-gradient(#ff5a5a,#ffd34d,#7ee35a,#4fc3ff,#b36bff,#ff5a5a)' : s.color;
    if (s.premium && !localStorage.getItem('fdd:owned:' + s.id)) {
      const l = document.createElement('span'); l.className = 'lock'; l.textContent = '🔒'; b.appendChild(l);
    }
    b.onclick = (e) => {
      e.stopPropagation();
      if (s.premium && !localStorage.getItem('fdd:owned:' + s.id)) {
        toast(`${s.name}: em breve na loja — seu fantasma vai brilhar para todo mundo ✨`);
        return;
      }
      skin = s.id; localStorage.setItem('fdd:skin', skin); if (run) run.skin = skin; renderSkins();
    };
    box.appendChild(b);
  }
  $('skinName').textContent = `Usando: ${skinById[skin].name}`;
}

// ---------- ranking ----------
let rankScope = 'all';
const esc = (t) => { const d = document.createElement('span'); d.textContent = t; return d; };

function renderNickBox() {
  const box = $('nickBox'); box.innerHTML = '';
  if (!net.online()) return;
  if (nick && !renderNickBox.editing) {
    box.append('Você aparece como ', Object.assign(document.createElement('b'), { textContent: nick }), ' ');
    const ch = Object.assign(document.createElement('button'), { className: 'link', textContent: 'trocar' });
    ch.onclick = () => { renderNickBox.editing = true; renderNickBox(); };
    box.append(ch);
    return;
  }
  box.append(nick ? 'Novo apelido:' : 'Escolha um apelido para aparecer no ranking:');
  const f = document.createElement('form');
  const inp = Object.assign(document.createElement('input'), { maxLength: 16, placeholder: 'ex.: Morcego_Veloz', value: nick, autocomplete: 'off' });
  const ok = Object.assign(document.createElement('button'), { className: 'primary', type: 'submit', textContent: 'Salvar' });
  f.append(inp, ok);
  f.onsubmit = async (e) => {
    e.preventDefault();
    ok.disabled = true;
    try {
      nick = await net.setNick(PID, inp.value);
      localStorage.setItem('fdd:nick', nick);
      renderNickBox.editing = false;
      toast(`Pronto, ${nick}! 🏆`);
      renderNickBox(); loadRank();
    } catch (err) {
      toast(/impróprio/.test(err.message)
        ? 'Esse apelido não é permitido. Escolha outro 🙂'
        : 'Apelido inválido: use de 3 a 16 letras, números, espaço, ponto, _ ou -');
      ok.disabled = false;
    }
  };
  box.append(f);
}

async function openRank() {
  $('rankDay').textContent = `Caverna #${DAY_NUM} · ${DAY.split('-').reverse().join('/')}`;
  const ct = $('countryTab');
  ct.style.display = COUNTRY ? '' : 'none';
  ct.textContent = COUNTRY === 'BR' ? '🇧🇷 Brasil' : `Meu país (${COUNTRY})`;
  renderNickBox.editing = false;
  renderNickBox();
  // veio do fim de partida: a corrida entra no ranking agora (e o reviver deixa de valer)
  if (state === 'dead') { $('reviveRow').style.display = 'none'; await finalizeRun(); }
  loadRank();
}

async function loadRank() {
  const list = $('rankList'); list.innerHTML = '';
  const msg = (t) => { const li = document.createElement('li'); li.className = 'empty'; li.textContent = t; list.append(li); };
  if (!net.online()) return msg('O ranking precisa do servidor (modo demo).');
  msg('Carregando…');
  let rows;
  try { rows = await net.fetchTop(DAY, GEN_VERSION, PID, rankScope === 'country' ? COUNTRY : null, 50); }
  catch { list.innerHTML = ''; return msg('Não deu para carregar o ranking. Tente de novo.'); }
  list.innerHTML = '';
  if (!rows.length) return msg(nick ? 'Ninguém no ranking ainda. Jogue e seja o primeiro!' : 'Ninguém no ranking ainda.');
  let lastPos = 0;
  for (const r of rows) {
    if (r.pos > lastPos + 1 && lastPos >= 50) { const g = document.createElement('li'); g.className = 'gap'; g.textContent = '⋯'; list.append(g); }
    lastPos = r.pos;
    const li = document.createElement('li'); if (r.me) li.className = 'me';
    const pos = Object.assign(document.createElement('span'), { className: 'pos', textContent: r.pos <= 3 ? ['🥇', '🥈', '🥉'][r.pos - 1] : r.pos });
    const dot = Object.assign(document.createElement('span'), { className: 'dot' });
    const sk = skinById[r.skin] || SKINS[0];
    dot.style.background = sk.color === 'rainbow' ? 'conic-gradient(#ff5a5a,#ffd34d,#7ee35a,#4fc3ff,#b36bff,#ff5a5a)' : sk.color;
    const nm = Object.assign(esc(r.nick + (r.me ? ' (você)' : '')), { className: 'nick' });
    const ds = Object.assign(document.createElement('span'), { className: 'dist', textContent: `${r.distance} m` });
    li.append(pos, dot, nm, ds);
    list.append(li);
  }
  if (!rows.some((r) => r.me) && nick) msg('Você ainda não jogou hoje.');
}

// ---------- seus números (só neste aparelho) ----------
function dayKeyOffset(key, delta) {
  const d = new Date(Date.parse(key + 'T12:00:00Z') + delta * 86400000);
  return d.toISOString().slice(0, 10);
}
function renderStats() {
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
  const keys = Object.keys(days).sort();
  let streak = 0;
  for (let k = days[DAY] ? DAY : dayKeyOffset(DAY, -1); days[k]; k = dayKeyOffset(k, -1)) streak++;
  let bestStreak = 0, run_ = 0, prevK = null;
  for (const k of keys) { run_ = prevK && dayKeyOffset(prevK, 1) === k ? run_ + 1 : 1; bestStreak = Math.max(bestStreak, run_); prevK = k; }
  const total = keys.reduce((a, k) => a + days[k].plays, 0);
  const record = keys.reduce((a, k) => Math.max(a, days[k].best), 0);
  const cells = [
    [`${streak}🔥`, 'sequência atual'], [bestStreak, 'melhor sequência'],
    [keys.length, 'dias jogados'], [total, 'partidas'],
    [`${record} m`, 'recorde de sempre'], [`${days[DAY]?.best ?? 0} m`, 'recorde de hoje'],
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
      Object.assign(document.createElement('span'), { className: 'nick', textContent: `Caverna #${n} · ${k.slice(8)}/${k.slice(5, 7)}${i === 0 ? ' (hoje)' : ''}` }),
      Object.assign(document.createElement('span'), { className: 'dist', textContent: days[k] ? `${days[k].best} m` : '—' }),
    );
    h.append(li);
  }
}

// ---------- fluxo ----------
// JOGAR / Jogar de novo: (anúncio entre partidas, se for a vez) e espera o primeiro toque para decolar.
async function arm() {
  if (state !== 'ready') return;
  sessionPlays++;
  if (ads.interstitialsOn() && sessionPlays > 1 && (sessionPlays - 1) % CONFIG.interstitialEvery === 0) {
    state = 'ad';
    show(null);
    await ads.showInterstitial(fakeAd);
  }
  show(null);
  input.down = false;
  state = 'armed';
}

// primeiro toque: decola já segurando
function launch() {
  if (state !== 'armed') return;
  state = 'playing';
  introRuns++; localStorage.setItem('fdd:intro', String(introRuns));
}

function onDeath() {
  state = 'dead';
  run.crashed = true;
  shake = 14;
  burst(player.x, player.y, skinColor(skin, frameT), 28, 5);
  run.death_frame = player.f;
  run.distance = meters(player.x);
  setTimeout(showOver, 650);
}

function localRank(distance) {
  const real = pool.filter((r) => !r.bot);
  const ref = real.length >= 20 || net.online() ? real : pool;
  if (!ref.length) return null;
  return { total: ref.length, below: ref.filter((r) => r.distance < distance).length };
}

// Barra estilo Wordle: cada quadrado = 10% dos jogadores que você deixou para trás.
function emojiBar(pct) {
  const g = Math.max(0, Math.min(10, Math.floor((pct ?? 0) / 10)));
  return '🟩'.repeat(g) + (g < 10 ? '💥' + '⬛'.repeat(9 - g) : '');
}

let lastShare = null;
function showOver() {
  const d = run.distance;
  const best = Math.max(store.best, d);
  $('overDay').textContent = `Caverna #${DAY_NUM}`;
  $('overDist').textContent = `${d} m`;
  const lr = localRank(d);
  const pct = lr ? Math.round((100 * lr.below) / lr.total) : null;
  const who = net.online() ? 'dos jogadores' : 'dos fantasmas';
  $('overPct').textContent = pct === null ? '' : `Passou ${pct}% ${who}`;
  $('overBar').textContent = emojiBar(pct);
  $('overBest').textContent = d >= store.best && store.plays ? '🏆 Novo recorde do dia!' : `Recorde de hoje: ${best} m`;
  $('reviveRow').style.display = ads.rewardedAvailable() && !run.reviveUsed ? 'flex' : 'none';
  lastShare = { d, pct, who };
  show('over');
  if (net.online()) {
    net.fetchRank(DAY, GEN_VERSION, d, COUNTRY).then((r) => {
      if (!r || !r.total) return;
      let txt, p;
      if (COUNTRY && COUNTRY_NAME[COUNTRY] && r.country_total >= 20) {
        p = Math.round((100 * r.country_below) / r.country_total); txt = `Passou ${p}% ${COUNTRY_NAME[COUNTRY]}`;
        lastShare = { d, pct: p, who: COUNTRY_NAME[COUNTRY] };
      } else {
        p = Math.round((100 * r.below) / r.total); txt = `Passou ${p}% dos jogadores`;
        lastShare = { d, pct: p, who: 'dos jogadores' };
      }
      if (state === 'dead') { $('overPct').textContent = txt; $('overBar').textContent = emojiBar(p); }
    }).catch(() => {});
  }
  if (run.reviveUsed) finalizeRun();
}

function finalizeRun() {
  if (!run || !run.death_frame) return Promise.resolve();
  if (run.finalized) return run.submitP || Promise.resolve();
  run.finalized = true;
  store.plays++;
  store.best = Math.max(store.best, run.distance);
  const rec = { inputs: run.inputs, revives: run.revives, death_frame: run.death_frame, distance: run.distance, skin: run.skin };
  store.runs.push(rec);
  if (store.runs.length > 5) store.runs.shift();
  saveStore();
  run.submitP = net.online()
    ? net.submitGhost(DAY, GEN_VERSION, rec, COUNTRY, PID).catch((e) => console.warn('Falha ao enviar fantasma', e))
    : Promise.resolve();
  return run.submitP;
}

function toMenu() {
  finalizeRun();
  newRun();
  updateBest();
  state = 'ready';
  resetAttract();
  show('start');
}

async function revive() {
  if (run.reviveUsed) return;
  run.reviveUsed = true;
  state = 'ad'; show(null);
  const earned = await ads.showRewarded(fakeAd);
  if (!earned) {
    // fechou o vídeo antes do fim (ou ele não abriu): volta ao fim de partida, sem reviver
    state = 'dead';
    showOver();
    return;
  }
  run.revives.push(player.f);
  player.revive();
  run.crashed = false;
  show(null);
  state = 'countdown'; countdownT = 90;
}

function playAgain() {
  finalizeRun();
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
  const lines = [`Wisp! #${DAY_NUM} 👻`, `Cheguei a ${lastShare.d} m`];
  if (lastShare.pct !== null) lines.push(`Passei ${lastShare.pct}% ${lastShare.who} 👻`);
  lines.push(emojiBar(lastShare.pct), url);
  const text = lines.join('\n');
  const NativeShare = ads.native && window.Capacitor.Plugins.Share;
  if (NativeShare) NativeShare.share({ text }).catch(() => {});
  else if (navigator.share) navigator.share({ text }).catch(() => {});
  else navigator.clipboard?.writeText(text).then(() => toast('Copiado! Cole no WhatsApp 📋'), () => toast(text));
}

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
function tick() {
  if (input.down !== player.hold) { run.inputs.push(player.f); player.hold = input.down; }
  const hit = player.step();
  trail.push({ x: player.x, y: player.y }); if (trail.length > 14) trail.shift();
  for (const g of ghosts) {
    if (g.step()) {
      burst(g.r.x, g.r.y, skinColor(g.rec.skin, frameT), 7, 2.5, 0.35);
      deathMarks.push({ x: g.r.x, y: g.r.y });
    }
  }
  if (hit) onDeath();
}

function burst(x, y, color, n, sp, alpha = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, v = sp * (0.3 + Math.random());
    particles.push({ x, y, vx: Math.cos(a) * v + 2, vy: Math.sin(a) * v, life: 40 + Math.random() * 25, color, alpha });
  }
}

// ---------- desenho ----------
let dpr = 1, cw = 0, ch = 0;
function resize() {
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cw = window.innerWidth; ch = window.innerHeight;
  canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
}
window.addEventListener('resize', resize); resize();

function view() {
  const MIN_W = 380;
  let s = ch / H;
  if (cw / s < MIN_W) s = cw / MIN_W;
  return { s, vw: cw / s, offY: (ch - H * s) / 2 };
}

const FONT = 'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", system-ui, sans-serif';

function render() {
  const { s, vw, offY } = view();
  const showcase = state === 'ready' && attract;
  const gl = showcase ? attract.ghosts : ghosts;
  const marks = showcase ? attract.marks : deathMarks;
  // largada: os fantasmas aparecem aos poucos, depois que o jogador já se achou
  const gFade = showcase ? 1 : Math.max(0, Math.min(1, (player.f - 25) / 50));
  const hue = cave.hue;
  const rock = `hsl(${hue} 30% 14%)`;
  const edge = `hsl(${hue} 45% 32%)`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = rock; ctx.fillRect(0, 0, cw, ch);

  const sx = shake ? (Math.random() - 0.5) * shake : 0, sy = shake ? (Math.random() - 0.5) * shake : 0;
  if (shake) shake *= 0.88; if (shake < 0.5) shake = 0;
  const camX = (showcase ? attract.camX : player.x) - Math.min(vw * 0.3, 90 + vw * 0.08);
  ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (sx - camX * s), dpr * (offY + sy));
  const topY = -offY / s - 20, botY = H + offY / s + 20;

  // interior da caverna
  const i0 = Math.max(0, Math.floor(camX / SEG) - 1), i1 = Math.ceil((camX + vw) / SEG) + 1;
  cave.ensure(i1 + 2);
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, `hsl(${hue} 40% 9%)`); grad.addColorStop(0.5, `hsl(${(hue + 30) % 360} 45% 18%)`); grad.addColorStop(1, `hsl(${hue} 40% 9%)`);
  ctx.beginPath();
  for (let i = i0; i <= i1; i++) ctx.lineTo(i * SEG, cave.top[i]);
  for (let i = i1; i >= i0; i--) ctx.lineTo(i * SEG, cave.bot[i]);
  ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = edge;
  ctx.beginPath(); for (let i = i0; i <= i1; i++) ctx.lineTo(i * SEG, cave.top[i]); ctx.stroke();
  ctx.beginPath(); for (let i = i0; i <= i1; i++) ctx.lineTo(i * SEG, cave.bot[i]); ctx.stroke();

  // marcas de distância
  ctx.font = `bold 14px ${FONT}`; ctx.textAlign = 'center';
  const m0 = Math.max(100, Math.ceil(meters(camX) / 100) * 100);
  for (let m = m0; START_X + m * 20 < camX + vw; m += 100) {
    const x = START_X + m * 20;
    ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.setLineDash([6, 8]);
    ctx.beginPath(); ctx.moveTo(x, cave.topAt(x)); ctx.lineTo(x, cave.botAt(x)); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fillText(`${m} m`, x, cave.botAt(x) - 10);
  }

  // obstáculos
  for (let k = cave.firstObsFrom(camX - 40); k < cave.obs.length; k++) {
    const o = cave.obs[k]; if (o.x > camX + vw) break;
    ctx.fillStyle = rock; ctx.strokeStyle = edge; ctx.lineWidth = 3;
    ctx.beginPath();
    if (o.top) ctx.roundRect(o.x, topY, o.w, o.tip - topY, [0, 0, 10, 10]);
    else ctx.roundRect(o.x, o.tip, o.w, botY - o.tip, [10, 10, 0, 0]);
    ctx.fill(); ctx.stroke();
  }

  // cemitério: onde fantasmas morreram nesta partida
  ctx.strokeStyle = 'rgba(255,120,120,.35)'; ctx.lineWidth = 2;
  for (const d of marks) {
    if (d.x < camX - 20 || d.x > camX + vw + 20) continue;
    ctx.beginPath(); ctx.moveTo(d.x - 4, d.y - 4); ctx.lineTo(d.x + 4, d.y + 4); ctx.moveTo(d.x + 4, d.y - 4); ctx.lineTo(d.x - 4, d.y + 4); ctx.stroke();
  }

  // fantasmas vivos: menores, sem contorno e translúcidos, para o jogador se destacar
  if (gFade > 0) {
    ctx.lineCap = 'round'; ctx.lineWidth = R * 0.9;
    for (const g of gl) {
      if (g.dead || g.gone) continue;
      ctx.globalAlpha = 0.06 * gFade; ctx.strokeStyle = skinColor(g.rec.skin, frameT);
      ctx.beginPath(); ctx.moveTo(g.r.x - 30, g.r.y - g.r.vy * 6); ctx.lineTo(g.r.x, g.r.y); ctx.stroke();
    }
    ctx.lineCap = 'butt';
    for (const g of gl) {
      if (g.dead || g.gone) continue;
      ctx.globalAlpha = (showcase ? 0.5 : g.own ? 0.4 : 0.2) * gFade;
      drawBlob(g.r.x, g.r.y, skinColor(g.rec.skin, frameT), g.r.vy, false, 0.82);
      if (g.own) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(g.r.x, g.r.y, R + 2, 0, 7); ctx.stroke(); ctx.setLineDash([]); }
    }
    ctx.globalAlpha = 1;
  }

  // jogador: rastro de luz, auréola e contorno
  if (!showcase && !run.crashed) {
    const col = skinColor(skin, frameT);
    for (let i = 0; i < trail.length; i++) {
      const t = (i + 1) / trail.length;
      ctx.globalAlpha = 0.28 * t; ctx.fillStyle = col;
      ctx.beginPath(); ctx.arc(trail[i].x, trail[i].y, R * (0.35 + 0.55 * t), 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    const halo = ctx.createRadialGradient(player.x, player.y, R * 0.6, player.x, player.y, R * 3.2);
    halo.addColorStop(0, 'rgba(255,255,255,.32)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(player.x, player.y, R * 3.2, 0, 7); ctx.fill();
    const blink = player.inv > 0 && Math.floor(frameT / 4) % 2;
    if (!blink) drawBlob(player.x, player.y, col, player.vy, true);
    drawYou(s);
  }

  // partículas
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / 60) * p.alpha;
    ctx.fillStyle = p.color; ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
  }
  ctx.globalAlpha = 1;

  // HUD (coordenadas de tela)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (state === 'playing' || state === 'countdown' || state === 'dead') {
    const alive = ghosts.filter((g) => !g.dead && !g.gone).length;
    const top = Math.max(14, offY * 0.5 - 30);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff';
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 12;
    ctx.font = `900 42px ${FONT}`; ctx.fillText(`${meters(player.x)} m`, cw / 2, top + 38);
    ctx.shadowBlur = 0;
    ctx.font = `700 14px ${FONT}`; ctx.fillStyle = 'rgba(255,255,255,.65)';
    ctx.fillText(`${alive} fantasmas no ar · ${deathMarks.length} já bateram`, cw / 2, top + 62);
  }
  if (state === 'armed') {
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = `800 22px ${FONT}`;
    ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(frameT / 20));
    ctx.fillText('Segure para voar', cw / 2, ch / 2 + 80); ctx.globalAlpha = 1;
  }
  if (state === 'countdown') {
    ctx.font = `900 80px ${FONT}`; ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
    ctx.fillText(String(Math.ceil(countdownT / 30)), cw / 2, ch / 2 + 28);
  }
}

// etiqueta "VOCÊ" com setinha sobre o jogador, no começo da partida
function drawYou(s) {
  const hold = introRuns <= 3 ? 240 : 110;
  let a = 1;
  if (state === 'playing' || state === 'dead') a = Math.max(0, Math.min(1, (hold - player.f) / 30));
  else if (state !== 'armed') a = 0;
  if (a <= 0) return;
  const k = 1 / s; // tamanho fixo na tela, independente do zoom do mundo
  const bob = Math.sin(frameT / 9) * 3 * k;
  const x = player.x, y = player.y - R - 14 * k + bob;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = `900 ${13 * k}px ${FONT}`; ctx.textAlign = 'center';
  const w = ctx.measureText('VOCÊ').width + 16 * k, h = 22 * k;
  ctx.fillStyle = '#ffd34d';
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h - 7 * k, w, h, 11 * k); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 6 * k, y - 8 * k); ctx.lineTo(x + 6 * k, y - 8 * k); ctx.lineTo(x, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#1a1230'; ctx.fillText('VOCÊ', x, y - 13.5 * k);
  if (state === 'armed') {
    // anel pulsando enquanto espera o primeiro toque
    const p = (frameT % 60) / 60;
    ctx.globalAlpha = a * (1 - p); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 2.5 * k;
    ctx.beginPath(); ctx.arc(x, player.y, R + 4 + p * 22, 0, 7); ctx.stroke();
  }
  ctx.restore();
}

function drawBlob(x, y, color, vy, isPlayer, scale = 1) {
  const r = R * scale;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  if (isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.stroke(); }
  const ey = y - 2 * scale + Math.max(-2, Math.min(2, vy * 0.4));
  ctx.fillStyle = '#1a1230';
  ctx.beginPath(); ctx.arc(x + 3 * scale, ey, 2.4 * scale, 0, 7); ctx.arc(x + 8 * scale, ey, 2.4 * scale, 0, 7); ctx.fill();
}

// ---------- laço principal ----------
let last = performance.now(), acc = 0;
const STEP = 1000 / FPS;
function loop(now) {
  const dt = Math.min(100, now - last); last = now;
  frameT++;
  if (state === 'playing') {
    acc += dt;
    while (acc >= STEP) { tick(); acc -= STEP; if (state !== 'playing') { acc = 0; break; } }
  } else if (state === 'countdown') {
    countdownT -= dt / STEP;
    if (countdownT <= 0) { countdownT = 0; state = 'playing'; acc = 0; }
  } else if (state === 'ready') {
    acc += dt;
    while (acc >= STEP) { stepAttract(); acc -= STEP; }
  }
  for (const p of particles) { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life--; }
  particles = particles.filter((p) => p.life > 0);
  if (player) render();
  requestAnimationFrame(loop);
}

// ---------- entrada ----------
canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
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
  input.down = true;
  if (state === 'ready' && cur === 'start') arm();
  else if (state === 'armed') launch();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space' || e.code === 'ArrowUp') input.down = false; });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { input.down = false; if (state === 'dead') finalizeRun(); }
});
window.addEventListener('pagehide', () => { if (state === 'dead') finalizeRun(); });

$('playBtn').onclick = (e) => { e.stopPropagation(); arm(); };
$('againBtn').onclick = () => { input.down = false; playAgain(); };
$('shareBtn').onclick = share;
$('reviveBtn').onclick = revive;
$('menuBtn').onclick = toMenu;
document.querySelectorAll('[data-go]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); go(b.dataset.go); }; });
document.querySelectorAll('[data-back]').forEach((b) => { b.onclick = back; });
document.querySelectorAll('.tab').forEach((t) => {
  t.onclick = () => {
    rankScope = t.dataset.scope;
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('on', x === t));
    loadRank();
  };
});

renderSkins();
requestAnimationFrame(loop);
load();

// ---------- app (Android/iOS) ----------
ads.initAds().then(async () => {
  if (await ads.privacyOptionsRequired()) $('adPrivacy').hidden = false;
});
$('adPrivacy').onclick = (e) => { e.stopPropagation(); ads.showPrivacyOptions(); };
const CapApp = ads.native && window.Capacitor.Plugins.App;
if (CapApp) {
  // botão voltar do Android: fecha a subtela; no menu, sai do app; durante a partida, não faz nada
  CapApp.addListener('backButton', () => {
    if (['rank', 'stats', 'skinsScr', 'help'].includes(cur)) back();
    else if (cur === 'over') toMenu();
    else if (cur === 'start') CapApp.exitApp();
  });
}

// depuração: ?debug expõe o estado para testes automáticos
if (params.has('debug')) window.__fdd = { cave, input, get player() { return player; }, get run() { return run; }, get state() { return state; }, get ghosts() { return ghosts; } };
