// Protótipo CapiWisp!: uma capivara-fantasma no lugar do wisp e filhotes no lugar dos fantasmas.
// Só o desenho muda; caverna, física, colisão (raio R da cabeça) e ranking são os mesmos.
// Ligado com ?capi na URL.

const CLASSIC = '#e8f4ff';
const CARAMELO = '#d9a46a';
const ESCURO = 'rgba(70,35,10,.38)';
const OLHO = '#2a1606';

// Desenha no sistema local do wisp: origem no centro da cabeça, +x é para onde ela vai.
// vert = jogo em pé (vista de cima, rosto simétrico); senão, de perfil (cima da tela = -y).
export function drawCapi(ctx, color, r, isPlayer, t, vert) {
  if (color === CLASSIC) color = CARAMELO;
  const pup = !isPlayer;
  const a0 = ctx.globalAlpha;
  const wob = Math.sin(t / 5) * r * 0.25;
  const hk = pup ? 1.12 : 1;          // filhote: cabeça maior em relação ao corpo
  const bk = pup ? 0.8 : 1;

  // corpo de fantasma: barriga gorda de capivara que se desfaz numa cauda ondulada
  ctx.fillStyle = color;
  ctx.globalAlpha = a0 * 0.72;
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, -r * 0.95 * bk);
  ctx.bezierCurveTo(-r * 1.3 * bk, -r * 1.2 * bk, -r * 1.9 * bk, -r * 0.7 * bk + wob, -r * 2.7 * bk, wob * 1.5);
  ctx.quadraticCurveTo(-r * 2.15 * bk, r * 0.15 + wob, -r * 2.2 * bk, r * 0.5 * bk + wob * 0.8);   // onda da barra
  ctx.quadraticCurveTo(-r * 1.75 * bk, r * 0.45 * bk, -r * 1.55 * bk, r * 0.95 * bk + wob * 0.5);
  ctx.bezierCurveTo(-r * 1.1 * bk, r * 1.25 * bk, -r * 0.5, r * 1.05 * bk, -r * 0.2, r * 0.95 * bk);
  ctx.closePath(); ctx.fill();
  ctx.globalAlpha = a0;

  // cabeça: crânio redondo + focinho quadradão (o jeitão de capivara)
  const hr = r * hk;
  // orelhinhas (atrás da cabeça)
  if (vert) { orelha(ctx, color, -hr * 0.5, -hr * 0.78, hr); orelha(ctx, color, -hr * 0.5, hr * 0.78, hr); }
  else orelha(ctx, color, -hr * 0.42, -hr * 0.8, hr);
  // cabeça: crânio redondo + focinho quadradão (o jeitão de capivara), traçada direto na tela
  // (antes era um Path2D novo a cada desenho; a capi do jogador é desenhada em todo quadro)
  ctx.beginPath();
  ctx.ellipse(-hr * 0.05, 0, hr * 0.92, hr * 0.84, 0, 0, Math.PI * 2);
  if (vert) ctx.roundRect(hr * 0.1, -hr * 0.6, hr * 1.0, hr * 1.2, hr * 0.5);
  else ctx.roundRect(hr * 0.05, -hr * 0.5, hr * 1.05, hr * 1.12, [hr * 0.35, hr * 0.5, hr * 0.5, hr * 0.35]);
  // contorno branco só por fora (traço largo por baixo, preenchimento por cima)
  if (isPlayer) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineJoin = 'round'; ctx.stroke(); }
  ctx.fillStyle = color; ctx.fill();
  if (isPlayer) {
    ctx.fillStyle = 'rgba(255,255,255,.45)';
    ctx.beginPath(); ctx.ellipse(-hr * 0.4, vert ? -hr * 0.35 : -hr * 0.45, hr * 0.26, hr * 0.14, -0.5, 0, 7); ctx.fill();
  }

  // ponta do focinho mais escura, narinas, olhos e bochechas
  const closed = isPlayer && (t % 190) < 7;
  if (vert) {
    ctx.fillStyle = ESCURO; ctx.beginPath(); ctx.ellipse(hr * 0.92, 0, hr * 0.2, hr * 0.48, 0, 0, 7); ctx.fill();
    ctx.fillStyle = OLHO;
    ctx.beginPath(); ctx.ellipse(hr * 0.98, -hr * 0.2, hr * 0.06, hr * 0.1, 0, 0, 7); ctx.ellipse(hr * 0.98, hr * 0.2, hr * 0.06, hr * 0.1, 0, 0, 7); ctx.fill();
    eye(ctx, hr * 0.28, -hr * 0.46, hr, closed, true);
    eye(ctx, hr * 0.28, hr * 0.46, hr, closed, true);
    ctx.fillStyle = 'rgba(255,140,170,.5)';
    ctx.beginPath(); ctx.ellipse(hr * 0.5, -hr * 0.62, hr * 0.16, hr * 0.1, 0, 0, 7); ctx.ellipse(hr * 0.5, hr * 0.62, hr * 0.16, hr * 0.1, 0, 0, 7); ctx.fill();
  } else {
    ctx.fillStyle = ESCURO; ctx.beginPath(); ctx.ellipse(hr * 0.98, hr * 0.02, hr * 0.14, hr * 0.42, 0, 0, 7); ctx.fill();
    ctx.fillStyle = OLHO;
    ctx.beginPath(); ctx.ellipse(hr * 0.98, -hr * 0.2, hr * 0.06, hr * 0.09, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = OLHO; ctx.lineWidth = Math.max(1, hr * 0.07); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hr * 0.78, hr * 0.32); ctx.quadraticCurveTo(hr * 0.86, hr * 0.4, hr * 0.96, hr * 0.33); ctx.stroke();
    eye(ctx, hr * 0.32, -hr * 0.28, hr, closed, false);
    ctx.fillStyle = 'rgba(255,140,170,.5)';
    ctx.beginPath(); ctx.ellipse(hr * 0.42, hr * 0.12, hr * 0.17, hr * 0.1, 0, 0, 7); ctx.fill();
  }
}

function orelha(ctx, color, ex, ey, hr) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(ex, ey, hr * 0.27, 0, 7); ctx.fill();
  ctx.fillStyle = ESCURO; ctx.beginPath(); ctx.arc(ex, ey, hr * 0.14, 0, 7); ctx.fill();
}

function eye(ctx, x, y, hr, closed, vert) {
  ctx.fillStyle = OLHO;
  if (closed) {
    if (vert) ctx.fillRect(x - hr * 0.04, y - hr * 0.13, hr * 0.08, hr * 0.26);
    else ctx.fillRect(x - hr * 0.13, y - hr * 0.04, hr * 0.26, hr * 0.08);
    return;
  }
  ctx.beginPath(); ctx.arc(x, y, hr * 0.15, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(x + hr * 0.05, y - hr * 0.05, hr * 0.055, 0, 7); ctx.fill();
}

// logo do menu: a capi-fantasma em pé, de perfil, como imagem
export function capiLogo(size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });   // na memória comum: trazer de volta da placa de vídeo travava a abertura
  const r = size * 0.2;
  g.translate(size * 0.62, size * 0.42);
  g.rotate(-0.35);
  g.lineJoin = 'round';
  drawCapi(g, CARAMELO, r, true, 20, false);
  return c.toDataURL();
}
