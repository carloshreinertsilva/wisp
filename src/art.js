// Arte da caverna: fases de cor, fundo em camadas, cristais e vagalumes.
// Só desenho: nada aqui mexe na simulação (os fantasmas continuam determinísticos).
import { SEG, START_X } from './sim.js';

export const PHASE_M = 150;                 // metros por fase
const PHASE_W = PHASE_M * 20;              // largura de uma fase no mundo
const BLEND = 360;                         // transição suave entre fases (unidades do mundo)

export const PHASES = [
  { name: 'Gruta Ametista', rock: '#170e2b', deep: '#1b1136', mid: '#3d2777', edge: '#9a78ff', glow: '#d3c2ff' },
  { name: 'Mina Esmeralda', rock: '#08201a', deep: '#0b2520', mid: '#156048', edge: '#3fe0a0', glow: '#b0ffe0' },
  { name: 'Fenda de Lava', rock: '#230c08', deep: '#290e0a', mid: '#74270f', edge: '#ff7a3d', glow: '#ffc979' },
  { name: 'Glaciar Azul', rock: '#08182a', deep: '#0b1f33', mid: '#1c5482', edge: '#6fd3ff', glow: '#dcf6ff' },
  { name: 'Recife Neon', rock: '#1f0923', deep: '#250a2a', mid: '#5f1668', edge: '#ff4fd8', glow: '#ffbdf3' },
  { name: 'Abismo Dourado', rock: '#1c1507', deep: '#221a08', mid: '#5e4612', edge: '#ffd34d', glow: '#fff2b8' },
];

// troca o conjunto de fases (protótipo CapiWisp!: lagoa no lugar da caverna)
export function usePhases(list) { PHASES.splice(0, PHASES.length, ...list); lisas.length = 0; }

export const phaseIndex = (x) => Math.max(0, Math.floor((x - START_X) / PHASE_W));
export const phaseOf = (k) => PHASES[k % PHASES.length];

// ---------- cores ----------
const rgbCache = new Map();
function rgb(hex) {
  let v = rgbCache.get(hex);
  if (!v) { if (rgbCache.size > 600) rgbCache.clear(); const n = parseInt(hex.slice(1), 16); v = [n >> 16, (n >> 8) & 255, n & 255]; rgbCache.set(hex, v); }
  return v;
}
function mix(a, b, t) {
  const A = rgb(a), B = rgb(b);
  // sempre em hexadecimal: rgba() não entende "rgb(...)" e devolvia preto (a borda da lagoa escurecia na troca de fase)
  const c = (i) => Math.round(A[i] + (B[i] - A[i]) * t);
  return '#' + ((1 << 24) | (c(0) << 16) | (c(1) << 8) | c(2)).toString(16).slice(1);
}
export function rgba(hex, a) { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; }

// paleta no ponto x do mundo, já misturada na transição entre fases
// (fora da transição devolve sempre o mesmo objeto da fase: é chamada muitas vezes por quadro. Só leia.)
const lisas = [];
// quanto da fase nova já entrou no ponto x: 1 fora da transição
export function phaseT(x) {
  const k = phaseIndex(x), into = x - (START_X + k * PHASE_W);
  return k === 0 || into >= BLEND ? 1 : into / BLEND;
}
export function paletteAt(x) {
  const k = phaseIndex(x);
  const into = x - (START_X + k * PHASE_W);
  const cur = phaseOf(k);
  if (k === 0 || into >= BLEND) return lisas[k] || (lisas[k] = { ...cur, k, t: 1 });
  const prev = phaseOf(k - 1), t = into / BLEND;
  const out = { k, t, name: cur.name };
  for (const key of cur.sand ? ['rock', 'deep', 'mid', 'edge', 'glow', 'sand'] : ['rock', 'deep', 'mid', 'edge', 'glow']) out[key] = mix(prev[key], cur[key], t);
  return out;
}

// ruído determinístico simples para posicionar enfeites
function h1(i) { let x = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); x ^= x >>> 16; return (x >>> 0) / 4294967296; }

// ---------- caverna ----------
export function drawCave(ctx, cave, camX, vw, topY, botY, frameT) {
  const i0 = Math.max(0, Math.floor(camX / SEG) - 1), i1 = Math.ceil((camX + vw) / SEG) + 1;
  cave.ensure(i1 + 3);
  const center = paletteAt(camX + vw * 0.5);

  // rocha (fora da caverna)
  ctx.fillStyle = center.rock;
  ctx.fillRect(camX - 50, topY - 50, vw + 100, botY - topY + 100);

  // interior em faixas verticais, cada uma com a cor da sua fase
  // fora da transição: um polígono por fase; na transição: faixas de meio segmento
  let a = i0;
  while (a < i1) {
    const pa = paletteAt(a * SEG + SEG / 2);
    let b = a + 1;
    if (pa.t >= 1) { while (b < i1 && paletteAt(b * SEG + SEG / 2).t >= 1 && phaseIndex(b * SEG + SEG / 2) === pa.k) b++; }
    const sub = pa.t >= 1 ? 1 : 2;
    for (let q = 0; q < sub; q++) {
      const xa = a * SEG + (q * (b - a) * SEG) / sub, xb = a * SEG + ((q + 1) * (b - a) * SEG) / sub;
      const p = pa.t >= 1 ? pa : paletteAt((xa + xb) / 2);
      const g = ctx.createLinearGradient(0, 0, 0, 600);
      g.addColorStop(0, p.deep); g.addColorStop(0.5, p.mid); g.addColorStop(1, p.deep);
      ctx.beginPath();
      ctx.moveTo(xa - 0.8, cave.topAt(xa));
      for (let i = a + 1; i <= b; i++) if (i * SEG > xa && i * SEG < xb) ctx.lineTo(i * SEG, cave.top[i]);
      ctx.lineTo(xb + 0.8, cave.topAt(xb));
      ctx.lineTo(xb + 0.8, cave.botAt(xb));
      for (let i = b; i >= a + 1; i--) if (i * SEG > xa && i * SEG < xb) ctx.lineTo(i * SEG, cave.bot[i]);
      ctx.lineTo(xa - 0.8, cave.botAt(xa));
      ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    }
    a = b;
  }

  // camadas de fundo, recortadas pelo interior
  ctx.save();
  ctx.beginPath();
  for (let i = i0; i <= i1; i++) ctx.lineTo(i * SEG, cave.top[i]);
  for (let i = i1; i >= i0; i--) ctx.lineTo(i * SEG, cave.bot[i]);
  ctx.closePath(); ctx.clip();
  drawParallax(ctx, camX, vw, center, frameT);
  ctx.restore();

  // paredes: sombra interna, brilho e borda
  for (let a = i0; a < i1; a += 6) {
    const b = Math.min(i1, a + 6);
    const p = paletteAt(((a + b) / 2) * SEG);
    for (const arr of [cave.top, cave.bot]) {
      ctx.beginPath(); for (let i = a; i <= b; i++) ctx.lineTo(i * SEG, arr[i]);
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 22; ctx.stroke();
      ctx.strokeStyle = p.edge; ctx.globalAlpha = 0.22; ctx.lineWidth = 9; ctx.stroke();
      ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.stroke();
    }
  }

  // cristais presos nas paredes
  for (let i = i0; i <= i1; i++) {
    const r = h1(i * 7 + 3);
    if (r > 0.16) continue;
    const up = h1(i * 13 + 1) < 0.5;
    const x = i * SEG + 6, y = up ? cave.top[i] : cave.bot[i];
    const p = paletteAt(x);
    const pulse = 0.55 + 0.45 * Math.sin(frameT / 28 + i);
    drawCrystal(ctx, x, y, up ? 1 : -1, 10 + r * 90, p, pulse);
  }
}

function drawCrystal(ctx, x, y, dir, size, p, pulse) {
  const s = 0.6 + (size % 1) + size / 40;
  ctx.save();
  ctx.translate(x, y);
  ctx.globalAlpha = 0.18 * pulse;
  ctx.fillStyle = p.glow;
  ctx.beginPath(); ctx.arc(0, dir * 6 * s, 16 * s, 0, 7); ctx.fill();
  const shards = [[-5, 14, -0.35], [0, 22, 0], [6, 12, 0.4]];
  for (const [ox, len, ang] of shards) {
    ctx.save(); ctx.translate(ox * s, 0); ctx.rotate(ang * dir);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = p.edge;
    ctx.beginPath(); ctx.moveTo(-3.2 * s, 0); ctx.lineTo(0, dir * len * s); ctx.lineTo(3.2 * s, 0); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.5 + 0.5 * pulse; ctx.fillStyle = p.glow;
    ctx.beginPath(); ctx.moveTo(-1, 0); ctx.lineTo(0, dir * len * s * 0.85); ctx.lineTo(1.4 * s, 0); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

// estalactites distantes (parallax) e vagalumes
function drawParallax(ctx, camX, vw, pal, frameT) {
  // camada distante: anda a 35% da velocidade
  const PX = 0.35, CELL = 140;
  const ox = camX * PX;
  const c0 = Math.floor(ox / CELL) - 1, c1 = Math.ceil((ox + vw) / CELL) + 1;
  ctx.fillStyle = 'rgba(0,0,0,.22)';
  for (let c = c0; c <= c1; c++) {
    const r = h1(c * 31 + 5), r2 = h1(c * 17 + 9);
    const x = camX + (c * CELL - ox) + r * 60;
    const w = 26 + r2 * 50, hTop = 60 + r * 150, hBot = 50 + r2 * 140;
    ctx.beginPath(); ctx.moveTo(x - w, -40); ctx.quadraticCurveTo(x - w * 0.2, hTop * 0.6, x, hTop); ctx.quadraticCurveTo(x + w * 0.2, hTop * 0.6, x + w, -40); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 40 - w, 640); ctx.quadraticCurveTo(x + 40, 600 - hBot * 0.7, x + 40, 600 - hBot); ctx.quadraticCurveTo(x + 40, 600 - hBot * 0.7, x + 40 + w, 640); ctx.fill();
  }
  // névoa clara no meio
  const fog = ctx.createLinearGradient(0, 180, 0, 420);
  fog.addColorStop(0, 'rgba(255,255,255,0)'); fog.addColorStop(0.5, rgba('#ffffff', 0.035)); fog.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = fog; ctx.fillRect(camX - 10, 150, vw + 20, 300);

  // vagalumes: anda a 70%, flutuam devagar
  const PF = 0.7, CF = 90;
  const of = camX * PF;
  const f0 = Math.floor(of / CF) - 1, f1 = Math.ceil((of + vw) / CF) + 1;
  for (let c = f0; c <= f1; c++) {
    const r = h1(c * 101 + 7), r2 = h1(c * 57 + 3);
    if (r > 0.7) continue;
    const x = camX + (c * CF - of) + r2 * CF + Math.sin(frameT / 50 + c) * 6;
    const y = 80 + r * 440 + Math.sin(frameT / 37 + c * 2) * 10;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(frameT / 40 + c * 1.7));
    ctx.fillStyle = pal.glow;
    ctx.globalAlpha = 0.12 * tw; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.8 * tw; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// obstáculos com a cor da fase
export function drawObstacle(ctx, o, topY, botY) {
  const p = paletteAt(o.x + o.w / 2);
  ctx.save();
  ctx.beginPath();
  if (o.top) ctx.roundRect(o.x, topY, o.w, o.tip - topY, [0, 0, 12, 12]);
  else ctx.roundRect(o.x, o.tip, o.w, botY - o.tip, [12, 12, 0, 0]);
  const g = ctx.createLinearGradient(o.x, 0, o.x + o.w, 0);
  g.addColorStop(0, p.rock); g.addColorStop(0.5, p.deep); g.addColorStop(1, p.rock);
  ctx.fillStyle = g; ctx.fill();
  ctx.strokeStyle = p.edge; ctx.globalAlpha = 0.25; ctx.lineWidth = 9; ctx.stroke();
  ctx.globalAlpha = 1; ctx.lineWidth = 2.5; ctx.stroke();
  // ponta acesa
  const ty = o.tip;
  ctx.fillStyle = p.glow; ctx.globalAlpha = 0.9;
  ctx.beginPath(); ctx.arc(o.x + o.w / 2, ty + (o.top ? -7 : 7), 3, 0, 7); ctx.fill();
  ctx.restore();
}
