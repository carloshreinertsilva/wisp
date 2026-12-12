// Protótipo CapiWisp!: a caverna vira uma lagoa. Só desenho: a forma do canal, os obstáculos
// e a colisão são os mesmos da caverna (a água é o "dentro", as margens são as "paredes").
import { SEG } from './sim.js';
import { paletteAt, rgba } from './art.js';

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

function bankPath(ctx, arr, a, b) { ctx.beginPath(); for (let i = a; i <= b; i++) ctx.lineTo(i * SEG, arr[i]); }

export function drawLagoon(ctx, cave, camX, vw, topY, botY, t) {
  const i0 = Math.max(0, Math.floor(camX / SEG) - 1), i1 = Math.ceil((camX + vw) / SEG) + 1;
  cave.ensure(i1 + 3);
  const p = paletteAt(camX + vw * 0.5);

  // grama
  ctx.fillStyle = p.rock;
  ctx.fillRect(camX - 50, topY - 50, vw + 100, botY - topY + 100);
  drawLand(ctx, cave, camX, vw, topY, botY, p, t);

  // areia da beira (metade fica por baixo da água)
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const arr of [cave.top, cave.bot]) {
    bankPath(ctx, arr, i0, i1);
    ctx.strokeStyle = rgba('#000000', 0.12); ctx.lineWidth = 30; ctx.stroke();
    ctx.strokeStyle = p.sand; ctx.lineWidth = 22; ctx.stroke();
  }

  // água
  const water = new Path2D();
  for (let i = i0; i <= i1; i++) water.lineTo(i * SEG, cave.top[i]);
  for (let i = i1; i >= i0; i--) water.lineTo(i * SEG, cave.bot[i]);
  water.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, 600);
  g.addColorStop(0, p.deep); g.addColorStop(0.5, p.mid); g.addColorStop(1, p.deep);
  ctx.fillStyle = g; ctx.fill(water);

  ctx.save();
  ctx.clip(water);
  // rasinho claro perto da margem
  for (const arr of [cave.top, cave.bot]) {
    bankPath(ctx, arr, i0, i1);
    ctx.strokeStyle = rgba(p.sand, 0.28); ctx.lineWidth = 34; ctx.stroke();
    ctx.strokeStyle = rgba(p.mid, 0.35); ctx.lineWidth = 58; ctx.stroke();
  }
  drawFish(ctx, cave, camX, vw, t);
  drawRipples(ctx, cave, camX, vw, t);
  drawPads(ctx, cave, camX, vw, p, t);
  ctx.restore();

  // espuma batendo na margem
  for (const arr of [cave.top, cave.bot]) {
    bankPath(ctx, arr, i0, i1);
    ctx.strokeStyle = rgba('#ffffff', 0.3); ctx.lineWidth = 6; ctx.stroke();
    ctx.setLineDash([9, 8]); ctx.lineDashOffset = -t * 0.5;
    ctx.strokeStyle = rgba('#ffffff', 0.75); ctx.lineWidth = 2.2; ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.lineCap = 'butt';
  drawReeds(ctx, cave, i0, i1, t);
}

// tufos de grama, flores e moitas nas margens
function drawLand(ctx, cave, camX, vw, topY, botY, p, t) {
  const C = 26;
  const c0 = Math.floor((camX - 20) / C), c1 = Math.ceil((camX + vw + 20) / C);
  const r0 = Math.floor(topY / C), r1 = Math.ceil(botY / C);
  ctx.lineCap = 'round';
  for (let c = c0; c <= c1; c++) {
    for (let r = r0; r <= r1; r++) {
      const k = c * 7919 + r * 104729;
      const a = h1(k), b = h1(k + 1);
      const x = c * C + a * C, y = r * C + b * C;
      const top = cave.topAt(x), bot = cave.botAt(x);
      const d = y < top ? top - y : y > bot ? y - bot : -1;
      if (d < 14) continue;
      const kind = h1(k + 2);
      if (kind < 0.07 && d > 34) {
        // moita
        ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, 11, 0, 7); ctx.fill();
        ctx.fillStyle = rgba('#1f5a22', 0.55);
        ctx.beginPath(); ctx.arc(x - 6, y, 7, 0, 7); ctx.arc(x + 5, y - 2, 8, 0, 7); ctx.arc(x, y + 5, 7, 0, 7); ctx.fill();
        ctx.fillStyle = rgba('#ffffff', 0.18); ctx.beginPath(); ctx.arc(x + 3, y - 5, 3, 0, 7); ctx.fill();
      } else if (kind < 0.17) {
        // florzinha
        const sway = Math.sin(t / 40 + c) * 0.4;
        ctx.fillStyle = p.glow;
        for (let q = 0; q < 5; q++) { const an = q * 1.2566 + sway; ctx.beginPath(); ctx.arc(x + Math.cos(an) * 3, y + Math.sin(an) * 3, 2.2, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#fff6d6'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, 7); ctx.fill();
      } else if (kind < 0.62) {
        // tufo de grama
        ctx.strokeStyle = 'rgba(0,40,0,.22)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y - 5); ctx.moveTo(x, y); ctx.lineTo(x + 1, y - 6); ctx.moveTo(x, y); ctx.lineTo(x + 5, y - 4); ctx.stroke();
      }
    }
  }
  // vagalumes / borboletinhas sobre tudo
  const CF = 110, f0 = Math.floor((camX * 0.8) / CF) - 1, f1 = Math.ceil((camX * 0.8 + vw) / CF) + 1;
  for (let c = f0; c <= f1; c++) {
    const r = h1(c * 101 + 7), r2 = h1(c * 57 + 3);
    if (r > 0.6) continue;
    const x = camX + (c * CF - camX * 0.8) + r2 * CF + Math.sin(t / 45 + c) * 10;
    const y = topY + r * (botY - topY) + Math.sin(t / 33 + c * 2) * 12;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t / 40 + c * 1.7));
    ctx.fillStyle = p.glow;
    ctx.globalAlpha = 0.18 * tw; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
    ctx.globalAlpha = 0.9 * tw; ctx.beginPath(); ctx.arc(x, y, 1.7, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// marolinhas descendo o rio (a capi nada contra a correnteza)
function drawRipples(ctx, cave, camX, vw, t) {
  const C = 64, drift = t * 0.35;
  const ox = camX + drift;
  const c0 = Math.floor(ox / C) - 1, c1 = Math.ceil((ox + vw) / C) + 1;
  ctx.lineCap = 'round'; ctx.lineWidth = 1.8;
  for (let c = c0; c <= c1; c++) {
    for (let j = 0; j < 3; j++) {
      const r = h1(c * 31 + j * 977), r2 = h1(c * 17 + j * 331 + 5);
      const x = c * C + r * C - drift;
      const top = cave.topAt(x), bot = cave.botAt(x);
      const y = top + 12 + r2 * Math.max(0, bot - top - 24);
      const tw = 0.5 + 0.5 * Math.sin(t / 30 + c + j * 2);
      ctx.strokeStyle = `rgba(255,255,255,${0.12 + 0.22 * tw})`;
      ctx.beginPath();
      ctx.moveTo(x, y - 7); ctx.quadraticCurveTo(x - 3, y - 3.5, x, y); ctx.quadraticCurveTo(x + 3, y + 3.5, x, y + 7);
      ctx.stroke();
    }
  }
}

// sombras de peixinhos
function drawFish(ctx, cave, camX, vw, t) {
  const C = 230;
  const c0 = Math.floor(camX / C) - 1, c1 = Math.ceil((camX + vw) / C) + 1;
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
function drawPads(ctx, cave, camX, vw, p, t) {
  const C = 48;
  const c0 = Math.floor(camX / C) - 1, c1 = Math.ceil((camX + vw) / C) + 1;
  for (let c = c0; c <= c1; c++) {
    const r = h1(c * 61 + 11);
    if (r > 0.42) continue;
    const up = h1(c * 23 + 4) < 0.5;
    const x = c * C + h1(c * 3 + 1) * C;
    const bank = up ? cave.topAt(x) : cave.botAt(x);
    const y = bank + (up ? 1 : -1) * (13 + h1(c * 5 + 2) * 16);
    const rad = 7 + h1(c * 9 + 3) * 6;
    const rot = h1(c * 2 + 7) * 6.28 + Math.sin(t / 80 + c) * 0.15;
    const bob = Math.sin(t / 50 + c) * 0.8;
    ctx.save(); ctx.translate(x, y + bob); ctx.rotate(rot);
    ctx.fillStyle = 'rgba(0,30,20,.18)'; ctx.beginPath(); ctx.arc(1.5, 2, rad, 0, 7); ctx.fill();
    ctx.fillStyle = '#4fb54a';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, rad, 0.35, Math.PI * 2 - 0.05); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(20,80,20,.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); for (let q = 1; q < 6; q++) { const an = 0.35 + q * 1.0; ctx.moveTo(0, 0); ctx.lineTo(Math.cos(an) * rad * 0.85, Math.sin(an) * rad * 0.85); } ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.arc(-rad * 0.3, -rad * 0.35, rad * 0.3, 0, 7); ctx.fill();
    if (h1(c * 29 + 5) < 0.3) {
      // flor de lótus
      ctx.fillStyle = p.glow === '#ffd84d' || p.glow === '#ffd34d' ? '#ff8fc7' : p.glow;
      for (let q = 0; q < 6; q++) { const an = q * 1.047; ctx.beginPath(); ctx.ellipse(Math.cos(an) * 3, Math.sin(an) * 3, 3.2, 1.8, an, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff3b0'; ctx.beginPath(); ctx.arc(0, 0, 2, 0, 7); ctx.fill();
    }
    ctx.restore();
  }
}

// taboas na beira
function drawReeds(ctx, cave, i0, i1, t) {
  ctx.lineCap = 'round';
  for (let i = i0; i <= i1; i++) {
    if (h1(i * 19 + 8) > 0.22) continue;
    const up = h1(i * 11 + 6) < 0.5;
    const x = i * SEG + h1(i) * SEG, bank = up ? cave.topAt(x) : cave.botAt(x);
    const dir = up ? -1 : 1;                 // para dentro da terra
    const sway = Math.sin(t / 35 + i) * 2;
    for (let q = -1; q <= 1; q++) {
      const bx = x + q * 4, by = bank + dir * 4;
      const tx = bx + q * 3 + sway, ty = by + dir * (14 + h1(i * 3 + q + 5) * 8);
      ctx.strokeStyle = '#2f7a2a'; ctx.lineWidth = 1.8;
      ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(tx, ty); ctx.stroke();
      if (q !== 0) continue;
      ctx.fillStyle = '#7a4a22';
      ctx.beginPath(); ctx.ellipse(tx - sway * 0.2, ty - dir * 3, 2.2, 4.5, 0, 0, 7); ctx.fill();
    }
  }
}

// obstáculos: trapiches de madeira e troncos caídos
export function drawLagoonObstacle(ctx, o, topY, botY, t) {
  const y0 = o.top ? topY : o.tip, y1 = o.top ? o.tip : botY;
  const cx = o.x + o.w / 2;
  const log = h1(Math.floor(o.x) * 3 + 1) < 0.45;
  ctx.save();
  // espuma em volta da ponta
  const fo = 0.5 + 0.5 * Math.sin(t / 12 + o.x);
  ctx.fillStyle = `rgba(255,255,255,${0.35 + 0.2 * fo})`;
  ctx.beginPath(); ctx.ellipse(cx, o.tip, o.w / 2 + 6 + fo * 2, 8 + fo * 2, 0, 0, 7); ctx.fill();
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
export function addWake(x, y, t, s = 1) { wakes.push({ x, y, t, s }); if (wakes.length > 140) wakes.shift(); }
export function clearWakes() { wakes = []; }
export function drawWakes(ctx, t) {
  const L = 55;
  wakes = wakes.filter((w) => t - w.t < L && t >= w.t);
  ctx.lineWidth = 1.6;
  for (const w of wakes) {
    const k = (t - w.t) / L;
    ctx.strokeStyle = `rgba(255,255,255,${0.45 * (1 - k) * w.s})`;
    const ry = (4 + k * 22) * w.s, rx = ry * 0.55;
    ctx.beginPath(); ctx.ellipse(w.x - k * 10, w.y, rx, ry, 0, 0, 7); ctx.stroke();
  }
}
