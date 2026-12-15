// Protótipo CapiWisp!: a caverna vira uma lagoa. Só desenho: a forma do canal, os obstáculos
// e a colisão são os mesmos da caverna (a água é o "dentro", as margens são as "paredes").
import { SEG, START_X } from './sim.js';
import { paletteAt, phaseOf, phaseIndex, phaseT, rgba } from './art.js';

// fases da lagoa (rock = grama da margem, deep/mid = água, edge = espuma, glow = flores)
export const LAGOA_PHASES = [
  { name: 'Lagoa da Manhã', rock: '#5fb64a', deep: '#1f7fa8', mid: '#4fc3d9', edge: '#eafcff', glow: '#ffd84d', sand: '#e8cf8a' },
  { name: 'Brejo Verde', rock: '#3f9a3c', deep: '#1d6e5c', mid: '#3fb08f', edge: '#e6fff4', glow: '#ff8fc7', sand: '#c9b36d' },
  { name: 'Rio do Pôr do Sol', rock: '#8a9a3a', deep: '#7a3f78', mid: '#f08a6c', edge: '#fff0e0', glow: '#ffd34d', sand: '#e9b77a' },
  { name: 'Lagoa Noturna', rock: '#1f4a3a', deep: '#0d2547', mid: '#23508a', edge: '#cfe8ff', glow: '#fff6a8', sand: '#8f8460' },
  { name: 'Pantanal Florido', rock: '#6cbf5a', deep: '#2a8fb0', mid: '#7fd8e0', edge: '#ffffff', glow: '#ff6fae', sand: '#efd99a' },
  { name: 'Remanso Dourado', rock: '#9bbf3f', deep: '#2f7f86', mid: '#8fd6a8', edge: '#fffbe6', glow: '#ffb43d', sand: '#f2d07a' },
];

// nomes dos estilos de caverna, versão lagoa
export const LAGOA_STYLES = {
  classica: 'Lagoa', serpente: 'Rio sinuoso', saloes: 'Remansos', estreita: 'Canal apertado', espinhos: 'Taboal', respiro: 'Lagoa aberta',
};

function h1(i) { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }

// ---------- cenário em blocos ----------
// Margem, areia, água e espuma não mudam de um quadro para o outro: redesenhar tudo 60 vezes por
// segundo (centenas de traços grossos e um recorte) derrubava o FPS em celulares simples. Cada pedaço
// de TW unidades do canal vira uma imagem, desenhada uma vez, e o quadro só carimba as ~6 visíveis.
// O que se mexe de verdade (peixes, marolinhas, vitórias-régias, taboas) é desenhado por cima.
const TW = SEG * 10;
const tiles = new Map();      // índice do bloco -> canvas
let livres = [];
let tK = 0, tVert = null, tLo = 0, tHi = 0, tI0 = NaN, tI1 = NaN;   // para quem os blocos guardados valem
// Bloco que vem pela frente: pintado em etapas, uma por quadro. Pintar um bloco inteiro de uma vez
// (grama, areia, água recortada, espuma) custava um quadro perdido a cada ~12 m em celular simples.
let obra = null;              // {i, c, g, etapa}
const A = (arr, i) => arr[i < 0 ? 0 : i];

// v: {s, camX, camY, offY, sx, sy, dpr, cw, ch, vert, vw, lo, hi}; lo..hi = faixa lateral do mundo que a câmera alcança
function drawTiles(ctx, cave, v) {
  const K = v.dpr * v.s;
  if (K !== tK || v.vert !== tVert || v.lo !== tLo || v.hi !== tHi) { tiles.clear(); livres = []; obra = null; tK = K; tVert = v.vert; tLo = v.lo; tHi = v.hi; tI0 = NaN; }
  const i0 = Math.floor((v.camX - 8) / TW), i1 = Math.floor((v.camX + v.vw + 8) / TW);
  if (i0 !== tI0 || i1 !== tI1) {   // só quando a câmera passa de um bloco para outro
    tI0 = i0; tI1 = i1;
    // a largada fica guardada: toda partida (e a vitrine do menu) recomeça nela, sem engasgo
    const fixos = Math.floor((START_X + v.vw) / TW);
    for (const [i, c] of tiles) if ((i < i0 - 1 || i > i1 + 2) && i > fixos) { tiles.delete(i); livres.push(c); }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const ox = v.vert ? Math.round((v.cw / 2 + v.camY * v.s + v.sx) * v.dpr - v.hi * K) : Math.round((v.sx - v.camX * v.s) * v.dpr);
  const oy = v.vert ? Math.round((v.ch + v.camX * v.s + v.sy) * v.dpr) : Math.round((v.offY + v.lo * v.s + v.sy) * v.dpr);
  for (let i = i0; i <= i1; i++) {
    const c = tiles.get(i) || makeTile(cave, i, K, v);
    // posições inteiras em pixels: um bloco encosta no outro sem risco entre eles
    if (v.vert) ctx.drawImage(c, ox, oy - Math.floor((i + 1) * TW * K));
    else ctx.drawImage(c, ox + Math.floor(i * TW * K), oy);
  }
  // adianta o próximo bloco antes de ele aparecer: uma etapa da pintura por quadro
  for (let i = i1 + 1; i <= i1 + 2; i++) if (!tiles.has(i)) { makeTile(cave, i, K, v, 1); break; }
}

// etapas = quantas etapas da pintura fazer agora (sem dizer: todas, o bloco é para já)
function makeTile(cave, i, K, v, etapas = ETAPAS) {
  if (!obra || obra.i !== i) {
    const X0 = Math.floor(i * TW * K), X1 = Math.floor((i + 1) * TW * K), L = Math.ceil((v.hi - v.lo) * K);
    const c = (obra && obra.c) || livres.pop() || document.createElement('canvas');   // obra largada pela metade: aproveita a tela dela
    const w = v.vert ? L : X1 - X0, h = v.vert ? X1 - X0 : L;
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const g = c.getContext('2d', { alpha: false });
    if (v.vert) g.setTransform(0, -K, -K, 0, v.hi * K, X1); else g.setTransform(K, 0, 0, K, -X0, -v.lo * K);
    obra = { i, c, g, etapa: 0 };
  }
  const o = obra;
  for (; etapas > 0 && o.etapa < ETAPAS; etapas--) paintTile(o.g, cave, i * TW - 2, (i + 1) * TW + 2, v.lo, v.hi, o.etapa++);
  if (o.etapa < ETAPAS) return null;
  obra = null;
  tiles.set(i, o.c);
  return o.c;
}

// cor ao longo do canal: lisa dentro da fase, em degradê no trecho em que uma fase vira a outra
function alongX(g, x0, x1, key, a = 1) {
  if (paletteAt(x0).t >= 1 && paletteAt(x1).k === paletteAt(x0).k) return rgba(paletteAt(x0)[key], a);
  const gr = g.createLinearGradient(x0, 0, x1, 0);
  for (let q = 0; q <= 10; q++) gr.addColorStop(q / 10, rgba(paletteAt(x0 + ((x1 - x0) * q) / 10)[key], a));
  return gr;
}

// A pintura de um bloco, em ETAPAS partes que dão o mesmo desenho de antes quando feitas em ordem:
// 0 grama e enfeites da margem · 1 areia · 2 água · 3 rasinho claro · 4 espuma
const ETAPAS = 5;
function paintTile(g, cave, x0, x1, lo, hi, etapa) {
  const i0 = Math.floor(x0 / SEG) - 2, i1 = Math.ceil(x1 / SEG) + 2;
  cave.ensure(Math.max(0, i1) + 4);
  const bank = (arr) => { g.beginPath(); for (let i = i0; i <= i1; i++) g.lineTo(i * SEG, A(arr, i)); };
  const recorte = () => {   // só dentro da água
    g.save();
    g.beginPath();
    for (let i = i0; i <= i1; i++) g.lineTo(i * SEG, A(cave.top, i));
    for (let i = i1; i >= i0; i--) g.lineTo(i * SEG, A(cave.bot, i));
    g.closePath(); g.clip();
  };
  g.lineJoin = 'round'; g.lineCap = 'round';

  if (etapa === 0) {
    // grama
    g.fillStyle = alongX(g, x0, x1, 'rock');
    g.fillRect(x0, lo - 2, x1 - x0, hi - lo + 4);
    drawLand(g, cave, x0, x1, lo, hi);
  } else if (etapa === 1) {
    // areia da beira (metade fica por baixo da água)
    for (const arr of [cave.top, cave.bot]) {
      bank(arr);
      g.strokeStyle = 'rgba(0,0,0,.12)'; g.lineWidth = 30; g.stroke();
      g.strokeStyle = alongX(g, x0, x1, 'sand'); g.lineWidth = 22; g.stroke();
    }
  } else if (etapa === 2) {
    // água
    recorte();
    const liso = paletteAt(x0).t >= 1 && paletteAt(x1).k === paletteAt(x0).k, passo = liso ? x1 - x0 : 8;
    for (let x = x0; x < x1; x += passo) {
      const p = paletteAt(x), gr = g.createLinearGradient(0, 0, 0, 600);
      gr.addColorStop(0, p.deep); gr.addColorStop(0.5, p.mid); gr.addColorStop(1, p.deep);
      // na troca de fase são ~30 faixas: cada uma pinta só a sua largura (e 1 a mais, para emendar),
      // em vez de ir até o fim do bloco e ser coberta pelas seguintes
      g.fillStyle = gr; g.fillRect(x, 0, Math.min(passo + 1, x1 - x), 600);
    }
    g.restore();
  } else if (etapa === 3) {
    // rasinho claro perto da margem
    recorte();
    for (const arr of [cave.top, cave.bot]) {
      bank(arr);
      g.strokeStyle = alongX(g, x0, x1, 'sand', 0.28); g.lineWidth = 34; g.stroke();
      g.strokeStyle = alongX(g, x0, x1, 'mid', 0.35); g.lineWidth = 58; g.stroke();
    }
    g.restore();
  } else {
    // espuma batendo na margem (tracinhos presos a cada segmento: casam entre um bloco e outro)
    for (const arr of [cave.top, cave.bot]) {
      bank(arr);
      g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 6; g.stroke();
      g.beginPath();
      for (let i = i0; i < i1; i++) {
        const a = A(arr, i), d = A(arr, i + 1) - a;
        g.moveTo((i + 0.1) * SEG, a + d * 0.1); g.lineTo((i + 0.4) * SEG, a + d * 0.4);
        g.moveTo((i + 0.6) * SEG, a + d * 0.6); g.lineTo((i + 0.9) * SEG, a + d * 0.9);
      }
      g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 2.2; g.stroke();
    }
  }
}

// ---------- carimbos ----------
// figuras pequenas e repetidas, desenhadas uma vez em K pixels por unidade do mundo
const stamps = new Map();
let stampK = 0;
function stamp(key, w, h, draw) {
  let c = stamps.get(key);
  if (!c) {
    c = document.createElement('canvas'); c.width = Math.ceil(w * stampK); c.height = Math.ceil(h * stampK);
    const g = c.getContext('2d'); g.setTransform(stampK, 0, 0, stampK, (w * stampK) / 2, (h * stampK) / 2);
    draw(g); stamps.set(key, c);
  }
  return c;
}

export function drawLagoon(ctx, cave, v, t) {
  const K = v.dpr * v.s;
  if (K !== stampK) { stamps.clear(); obsCache.clear(); obsLivres.length = 0; marolas.length = 0; stampK = K; }
  drawTiles(ctx, cave, v);
  v.world();
  drawFish(ctx, cave, v.camX, v.vw, t);
  drawRipples(ctx, cave, v.camX, v.vw, t);
  drawPads(ctx, cave, v.camX, v.vw, t);
  drawReeds(ctx, cave, v.camX, v.vw, t);
  drawFireflies(ctx, cave, v.camX, v.vw, v.topY, v.botY, t);
}

// cor viva da fase (flores): sem mistura, cada flor fica com a de uma das duas fases
const glowAt = (x) => { const k = phaseIndex(x); return phaseOf(phaseT(x) < 0.5 ? k - 1 : k).glow; };

// tufos de grama, flores e moitas nas margens
function drawLand(ctx, cave, x0, x1, lo, hi) {
  const C = 26;
  const c0 = Math.floor((x0 - 20) / C) - 1, c1 = Math.ceil((x1 + 20) / C);
  const r0 = Math.floor(lo / C) - 1, r1 = Math.ceil(hi / C);
  ctx.lineCap = 'round';
  const tufos = new Path2D(), altos = [];
  for (let c = c0; c <= c1; c++) {
    for (let r = r0; r <= r1; r++) {
      const k = c * 7919 + r * 104729;
      const a = h1(k), b = h1(k + 1);
      const x = c * C + a * C, y = r * C + b * C;
      const top = cave.topAt(Math.max(0, x)), bot = cave.botAt(Math.max(0, x));
      const d = y < top ? top - y : y > bot ? y - bot : -1;
      if (d < 14) continue;
      const kind = h1(k + 2);
      if (kind < 0.07 && d > 34) altos.push([0, x, y]);
      else if (kind < 0.17) altos.push([1, x, y]);
      else if (kind < 0.62) { tufos.moveTo(x, y); tufos.lineTo(x - 4, y - 5); tufos.moveTo(x, y); tufos.lineTo(x + 1, y - 6); tufos.moveTo(x, y); tufos.lineTo(x + 5, y - 4); }
    }
  }
  ctx.strokeStyle = 'rgba(0,40,0,.22)'; ctx.lineWidth = 1.6; ctx.stroke(tufos);
  for (const [flor, x, y] of altos) {
    if (!flor) {
      // moita
      ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, 11, 0, 7); ctx.fill();
      ctx.fillStyle = rgba('#1f5a22', 0.55);
      ctx.beginPath(); ctx.arc(x - 6, y, 7, 0, 7); ctx.arc(x + 5, y - 2, 8, 0, 7); ctx.arc(x, y + 5, 7, 0, 7); ctx.fill();
      ctx.fillStyle = rgba('#ffffff', 0.18); ctx.beginPath(); ctx.arc(x + 3, y - 5, 3, 0, 7); ctx.fill();
    } else {
      // florzinha
      ctx.fillStyle = glowAt(x);
      for (let q = 0; q < 5; q++) { const an = q * 1.2566 + x; ctx.beginPath(); ctx.arc(x + Math.cos(an) * 3, y + Math.sin(an) * 3, 2.2, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff6d6'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill();
    }
  }
}

// vagalumes / borboletinhas, só sobre a terra
function drawFireflies(ctx, cave, camX, vw, topY, botY, t) {
  const CF = 110, f0 = Math.floor((camX * 0.8) / CF) - 1, f1 = Math.ceil((camX * 0.8 + vw) / CF) + 1;
  for (let c = f0; c <= f1; c++) {
    const r = h1(c * 101 + 7), r2 = h1(c * 57 + 3);
    if (r > 0.6) continue;
    const x = camX + (c * CF - camX * 0.8) + r2 * CF + Math.sin(t / 45 + c) * 10;
    const y = topY + r * (botY - topY) + Math.sin(t / 33 + c * 2) * 12, px = Math.max(0, x);
    if (y > cave.topAt(px) - 8 && y < cave.botAt(px) + 8) continue;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t / 40 + c * 1.7));
    ctx.fillStyle = glowAt(x);
    ctx.globalAlpha = 0.18 * tw; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.9 * tw; ctx.beginPath(); ctx.arc(x, y, 1.7, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// marolinhas descendo o rio (a capi nada contra a correnteza), juntas em 4 níveis de transparência
function drawRipples(ctx, cave, camX, vw, t) {
  const C = 64, drift = t * 0.35;
  const ox = camX + drift;
  const c0 = Math.floor(ox / C) - 1, c1 = Math.ceil((ox + vw) / C) + 1;
  NIVEL_N[0] = NIVEL_N[1] = NIVEL_N[2] = NIVEL_N[3] = 0;
  for (let c = c0; c <= c1; c++) {
    for (let j = 0; j < 3; j++) {
      const r = h1(c * 31 + j * 977), r2 = h1(c * 17 + j * 331 + 5);
      const x = c * C + r * C - drift;
      if (x < camX - 8 || x > camX + vw + 8) continue;
      const px = Math.max(0, x), top = cave.topAt(px), bot = cave.botAt(px);
      const y = top + 12 + r2 * Math.max(0, bot - top - 24);
      const tw = 0.5 + 0.5 * Math.sin(t / 30 + c + j * 2);
      const nv = Math.min(3, Math.floor(tw * 4)), p = NIVEIS[nv], n = NIVEL_N[nv];
      p[n] = x; p[n + 1] = y; NIVEL_N[nv] = n + 2;
    }
  }
  ctx.lineCap = 'round'; ctx.lineWidth = 1.8;
  for (let i = 0; i < 4; i++) {
    const p = NIVEIS[i], n = NIVEL_N[i];
    if (!n) continue;
    ctx.strokeStyle = NIVEL_COR[i]; ctx.beginPath();
    for (let q = 0; q < n; q += 2) {
      const x = p[q], y = p[q + 1];
      ctx.moveTo(x, y - 7); ctx.quadraticCurveTo(x - 3, y - 3.5, x, y); ctx.quadraticCurveTo(x + 3, y + 3.5, x, y + 7);
    }
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}
// listas reaproveitadas (x, y de cada marolinha, por nível de transparência) e as 4 cores prontas
// (a lista nunca é esvaziada, só o contador volta a zero: esvaziar faria o motor jogar fora a memória dela)
const NIVEIS = [[], [], [], []], NIVEL_N = [0, 0, 0, 0];
const NIVEL_COR = [0, 1, 2, 3].map((i) => `rgba(255,255,255,${0.12 + 0.22 * ((i + 0.5) / 4)})`);

// sombras de peixinhos
function drawFish(ctx, cave, camX, vw, t) {
  const C = 230;
  const c0 = Math.max(0, Math.floor(camX / C) - 1), c1 = Math.ceil((camX + vw) / C) + 1;
  ctx.fillStyle = 'rgba(0,20,40,.16)';
  for (let c = c0; c <= c1; c++) {
    if (h1(c * 13 + 2) > 0.7) continue;
    const r = h1(c * 41 + 9);
    const bx = c * C + r * C, sw = Math.sin(t / 70 + c * 3);
    const x = bx + sw * 40;
    const top = cave.topAt(x), bot = cave.botAt(x);
    const y = top + (bot - top) * (0.25 + 0.5 * h1(c * 7 + 1)) + Math.cos(t / 90 + c) * 14;
    const dir = Math.cos(t / 70 + c * 3) >= 0 ? 1 : -1;
    const wig = Math.sin(t / 6 + c) * 0.25;
    ctx.save(); ctx.translate(x, y); ctx.rotate(wig * 0.3); ctx.scale(dir, 1);
    ctx.beginPath(); ctx.ellipse(0, 0, 9, 3.6, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-7, 0); ctx.lineTo(-13, -4 + wig * 6); ctx.lineTo(-13, 4 + wig * 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

// vitórias-régias perto das margens
function drawPads(ctx, cave, camX, vw, t) {
  const C = 48;
  const c0 = Math.max(0, Math.floor(camX / C) - 1), c1 = Math.ceil((camX + vw) / C) + 1;
  for (let c = c0; c <= c1; c++) {
    const r = h1(c * 61 + 11);
    if (r > 0.42) continue;
    const up = h1(c * 23 + 4) < 0.5;
    const x = c * C + h1(c * 3 + 1) * C;
    const bank = up ? cave.topAt(x) : cave.botAt(x);
    const y = bank + (up ? 1 : -1) * (13 + h1(c * 5 + 2) * 16);
    const k = (7 + h1(c * 9 + 3) * 6) / 13;
    const rot = h1(c * 2 + 7) * 6.28 + Math.sin(t / 80 + c) * 0.15;
    const bob = Math.sin(t / 50 + c) * 0.8;
    let flor = '';
    if (h1(c * 29 + 5) < 0.3) { const gl = glowAt(x); flor = gl === '#ffd84d' || gl === '#ffd34d' ? '#ff8fc7' : gl; }
    const im = stamps.get(flor) || stamp(flor, 32, 32, (g) => paintPad(g, 13, flor));   // chave = cor da flor ('' sem flor)
    ctx.save(); ctx.translate(x, y + bob); ctx.rotate(rot);
    ctx.drawImage(im, -16 * k, -16 * k, 32 * k, 32 * k);
    ctx.restore();
  }
}
function paintPad(g, rad, flor) {
  g.fillStyle = 'rgba(0,30,20,.18)'; g.beginPath(); g.arc(1.5, 2, rad, 0, 7); g.fill();
  g.fillStyle = '#4fb54a';
  g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, rad, 0.35, Math.PI * 2 - 0.05); g.closePath(); g.fill();
  g.strokeStyle = 'rgba(20,80,20,.45)'; g.lineWidth = 1.3;
  g.beginPath(); for (let q = 1; q < 6; q++) { const an = 0.35 + q * 1.0; g.moveTo(0, 0); g.lineTo(Math.cos(an) * rad * 0.85, Math.sin(an) * rad * 0.85); } g.stroke();
  g.fillStyle = 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(-rad * 0.3, -rad * 0.35, rad * 0.3, 0, 7); g.fill();
  if (!flor) return;
  // flor de lótus
  g.fillStyle = flor;
  for (let q = 0; q < 6; q++) { const an = q * 1.047; g.beginPath(); g.ellipse(Math.cos(an) * 4, Math.sin(an) * 4, 4.2, 2.4, an, 0, 7); g.fill(); }
  g.fillStyle = '#fff3b0'; g.beginPath(); g.arc(0, 0, 2.7, 0, 7); g.fill();
}

// taboas na beira: 4 moitas prontas, que só balançam
function drawReeds(ctx, cave, camX, vw, t) {
  const i0 = Math.max(0, Math.floor(camX / SEG) - 1), i1 = Math.ceil((camX + vw) / SEG) + 1;
  for (let i = i0; i <= i1; i++) {
    if (h1(i * 19 + 8) > 0.22) continue;
    const up = h1(i * 11 + 6) < 0.5, m = Math.floor(h1(i * 3 + 5) * 4);
    const x = i * SEG + h1(i) * SEG, bank = up ? cave.topAt(x) : cave.botAt(x);
    const dir = up ? -1 : 1;                 // para dentro da terra
    const im = stamps.get(TABOA[m]) || stamp(TABOA[m], 28, 64, (g) => paintReed(g, m));
    ctx.save(); ctx.translate(x, bank + dir * 4); ctx.scale(1, dir); ctx.rotate(-Math.sin(t / 35 + i) * 0.1);
    ctx.drawImage(im, -14, -32, 28, 64);
    ctx.restore();
  }
}
const TABOA = ['taboa0', 'taboa1', 'taboa2', 'taboa3'];
function paintReed(g, m) {
  g.lineCap = 'round';
  for (let q = -1; q <= 1; q++) {
    const bx = q * 4, tx = bx + q * 3, ty = 14 + h1(m * 3 + q + 5) * 8;
    g.strokeStyle = '#2f7a2a'; g.lineWidth = 1.8;
    g.beginPath(); g.moveTo(bx, 0); g.lineTo(tx, ty); g.stroke();
    if (q !== 0) continue;
    g.fillStyle = '#7a4a22';
    g.beginPath(); g.ellipse(tx, ty - 3, 2.2, 4.5, 0, 0, 7); g.fill();
  }
}

// obstáculos: trapiches de madeira e troncos caídos
const obsCache = new Map(), obsLivres = [];
export function drawLagoonObstacle(ctx, o, lo, hi, t) {
  // espuma em volta da ponta
  const fo = 0.5 + 0.5 * Math.sin(t / 12 + o.x);
  ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.35 + 0.2 * fo;
  ctx.beginPath(); ctx.ellipse(o.x + o.w / 2, o.tip, o.w / 2 + 6 + fo * 2, 8 + fo * 2, 0, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;
  const y0 = (o.top ? lo : o.tip) - 5, w = o.w + 10, h = (o.top ? o.tip - lo : hi - o.tip) + 10;
  let c = obsCache.get(o);
  if (!c || c.lo !== lo) {
    // quem sai da lista cede a tela para o próximo (criar uma tela nova a cada obstáculo dava trabalho ao coletor de lixo)
    if (obsCache.size > 12) { const k = obsCache.keys().next().value; obsLivres.push(obsCache.get(k)); obsCache.delete(k); }
    if (c) obsCache.delete(o);
    c = c || obsLivres.pop() || document.createElement('canvas'); c.lo = lo; c.width = Math.ceil(w * stampK); c.height = Math.ceil(h * stampK);   // mudar o tamanho já limpa a tela
    const g = c.getContext('2d'); g.setTransform(stampK, 0, 0, stampK, (5 - o.x) * stampK, -y0 * stampK);
    paintObstacle(g, o, lo, hi); obsCache.set(o, c);
  }
  ctx.drawImage(c, o.x - 5, y0, c.width / stampK, c.height / stampK);
}
function paintObstacle(ctx, o, lo, hi) {
  const y0 = o.top ? lo : o.tip, y1 = o.top ? o.tip : hi;
  const cx = o.x + o.w / 2;
  const log = h1(Math.floor(o.x) * 3 + 1) < 0.45;
  ctx.save();
  // sombra
  ctx.fillStyle = 'rgba(0,20,30,.25)';
  ctx.beginPath(); ctx.roundRect(o.x + 3, y0 + 3, o.w, y1 - y0, 8); ctx.fill();
  if (log) {
    ctx.fillStyle = '#7d4f2a';
    ctx.beginPath(); ctx.roundRect(o.x, y0, o.w, y1 - y0, o.w / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(40,20,5,.35)'; ctx.lineWidth = 1.5;
    for (let k = 1; k < 4; k++) {
      const lx = o.x + (o.w * k) / 4;
      ctx.beginPath(); ctx.moveTo(lx, y0); ctx.lineTo(lx + Math.sin(k) * 2, y1); ctx.stroke();
    }
    ctx.strokeStyle = '#4a2c12'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(o.x, y0, o.w, y1 - y0, o.w / 2); ctx.stroke();
    // ponta cortada com anéis
    const ey = o.tip + (o.top ? -o.w * 0.28 : o.w * 0.28);
    ctx.fillStyle = '#e0b07a'; ctx.beginPath(); ctx.ellipse(cx, ey, o.w / 2 - 1, o.w * 0.28, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#a8703c'; ctx.lineWidth = 1.2;
    for (const k of [0.66, 0.36]) { ctx.beginPath(); ctx.ellipse(cx, ey, (o.w / 2 - 1) * k, o.w * 0.28 * k, 0, 0, 7); ctx.stroke(); }
    // brotinho
    ctx.fillStyle = '#5cc24f';
    ctx.beginPath(); ctx.ellipse(o.x + o.w * 0.25, (y0 + y1) / 2, 3, 6, 0.6, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = '#c08550';
    ctx.beginPath(); ctx.roundRect(o.x, y0, o.w, y1 - y0, 5); ctx.fill();
    ctx.strokeStyle = 'rgba(70,35,10,.45)'; ctx.lineWidth = 1.4;
    const step = 9;
    ctx.beginPath();
    for (let y = (o.top ? y1 : y0) + (o.top ? -step : step); o.top ? y > y0 : y < y1; y += o.top ? -step : step) { ctx.moveTo(o.x + 2, y); ctx.lineTo(o.x + o.w - 2, y); }
    ctx.stroke();
    ctx.strokeStyle = '#6b3e1a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(o.x, y0, o.w, y1 - y0, 5); ctx.stroke();
    // estacas
    ctx.fillStyle = '#5a3414';
    const py = o.tip + (o.top ? -4 : 4);
    ctx.beginPath(); ctx.arc(o.x + 3, py, 3.6, 0, 7); ctx.arc(o.x + o.w - 3, py, 3.6, 0, 7); ctx.fill();
  }
  ctx.restore();
}

// marolas que a capi e os filhotes deixam ao nadar
let wakes = [];
const marolas = [];   // carimbo de cada tamanho de marola (índice = tamanho); esvaziada quando a escala muda
export function addWake(x, y, t, s = 1) { wakes.push({ x, y, t, s }); if (wakes.length > 140) wakes.shift(); }
export function clearWakes() { wakes = []; }
export function drawWakes(ctx, t) {
  const L = 55;
  let n = 0;
  for (let i = 0; i < wakes.length; i++) { const w = wakes[i]; if (t - w.t < L && t >= w.t) wakes[n++] = w; }
  if (wakes.length !== n) wakes.length = n;
  for (let i = 0; i < n; i++) {
    const w = wakes[i], k = (t - w.t) / L;
    const ry = (4 + k * 22) * w.s;
    // um carimbo por faixa de tamanho, para o traço não engrossar nem sumir
    const m = Math.max(2, Math.ceil(ry / 3) * 3), q = ry / m;
    const im = marolas[m] || (marolas[m] = stamp('marola' + m, m * 1.1 + 4, m * 2 + 4, (g) => { g.strokeStyle = '#fff'; g.lineWidth = 1.6; g.beginPath(); g.ellipse(0, 0, m * 0.55, m, 0, 0, 7); g.stroke(); }));
    const W = (m * 1.1 + 4) * q, Hh = (m * 2 + 4) * q;
    ctx.globalAlpha = 0.45 * (1 - k) * w.s;
    ctx.drawImage(im, w.x - k * 10 - W / 2, w.y - Hh / 2, W, Hh);
  }
  ctx.globalAlpha = 1;
}
