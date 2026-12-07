// Gera as imagens-fonte do ícone e da tela de abertura em assets/ (o @capacitor/assets cria os tamanhos).
//   node scripts/make-icons.mjs && npm run assets
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

mkdirSync('assets', { recursive: true });
const BG = '#120d1f';

// Personagem do jogo (bolinha com olhos) dentro de uma caverna, com dois fantasmas atrás.
function scene(size, { background = true, pad = 0 } = {}) {
  const s = size, c = s / 2, k = (s - 2 * pad) / 1024;
  const P = (x) => pad + x * k;
  const blob = (x, y, r, fill, alpha) => `
    <g opacity="${alpha}">
      <circle cx="${P(x)}" cy="${P(y)}" r="${r * k}" fill="${fill}"/>
      <circle cx="${P(x + r * 0.27)}" cy="${P(y - r * 0.18)}" r="${r * 0.22 * k}" fill="#1a1230"/>
      <circle cx="${P(x + r * 0.73)}" cy="${P(y - r * 0.18)}" r="${r * 0.22 * k}" fill="#1a1230"/>
    </g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#1b1233"/><stop offset=".5" stop-color="#3a2466"/><stop offset="1" stop-color="#1b1233"/>
      </linearGradient>
    </defs>
    ${background ? `<rect width="${s}" height="${s}" fill="${BG}"/>
    <path d="M0 ${P(250)} L${P(180)} ${P(200)} L${P(330)} ${P(285)} L${P(520)} ${P(180)} L${P(700)} ${P(260)} L${P(860)} ${P(190)} L${s} ${P(240)}
             L${s} ${P(790)} L${P(860)} ${P(830)} L${P(690)} ${P(760)} L${P(520)} ${P(850)} L${P(330)} ${P(770)} L${P(160)} ${P(840)} L0 ${P(780)} Z"
          fill="url(#g)" stroke="#6b4fb0" stroke-width="${14 * k}" stroke-linejoin="round"/>` : ''}
    <path d="M${P(250)} ${P(560)} Q${P(380)} ${P(620)} ${P(470)} ${P(520)}" stroke="#e8f4ff" stroke-opacity=".12" stroke-width="${70 * k}" fill="none" stroke-linecap="round"/>
    ${blob(300, 420, 70, '#ff4fd8', 0.35)}
    ${blob(380, 640, 70, '#7ee35a', 0.35)}
    ${blob(560, 500, 135, '#ffd34d', 1)}
  </svg>`;
}

const png = (svg, file) => sharp(Buffer.from(svg)).png().toFile(`assets/${file}`);

await png(scene(1024), 'icon-only.png');
await png(scene(1024, { background: false, pad: 200 }), 'icon-foreground.png');
await png(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="${BG}"/></svg>`, 'icon-background.png');
// Tela de abertura: só o personagem no meio, fundo da cor do jogo.
const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732"><rect width="2732" height="2732" fill="${BG}"/>
  <g transform="translate(1366 1366)">
    <circle r="150" fill="#ffd34d"/><circle cx="40" cy="-25" r="33" fill="#1a1230"/><circle cx="110" cy="-25" r="33" fill="#1a1230"/>
  </g></svg>`;
await png(splash, 'splash.png');
await png(splash, 'splash-dark.png');
console.log('assets/ pronto');
