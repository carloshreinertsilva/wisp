// Gera as imagens-fonte do ícone e da tela de abertura em assets/ (o @capacitor/assets cria os tamanhos).
//   node scripts/make-icons.mjs && npm run assets
// Também grava loja/icone-512.png (ícone da ficha da Play Store).
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';

mkdirSync('assets', { recursive: true });
mkdirSync('loja', { recursive: true });
const BG = '#120d1f';
const INK = '#140c26';

// o fantasma da logo (o mesmo #logo-ghost do index.html), num quadro de 64x64
const GHOST = 'M32 5C18.7 5 10 14.8 10 27.5v26.3c0 2.2 2.6 3.3 4.2 1.9l4.3-3.8 4.7 4.2c1.1 1 2.7 1 3.8 0L32 52l5 4.1c1.1 1 2.7 1 3.8 0l4.7-4.2 4.3 3.8c1.6 1.4 4.2.3 4.2-1.9V27.5C54 14.8 45.3 5 32 5z';
function ghost(cx, cy, size, { fill = '#fff', face = true, opacity = 1, stroke = INK } = {}) {
  const k = size / 64;
  return `<g transform="translate(${cx - 32 * k} ${cy - 31 * k}) scale(${k})" opacity="${opacity}">
    <path d="${GHOST}" fill="${fill}" stroke="${stroke}" stroke-width="5" stroke-linejoin="round"/>
    ${face ? `<circle cx="25" cy="28" r="4.4" fill="${INK}"/><circle cx="38.5" cy="28" r="4.4" fill="${INK}"/>
    <circle cx="26.3" cy="26.6" r="1.3" fill="#fff"/><circle cx="39.8" cy="26.6" r="1.3" fill="#fff"/>
    <ellipse cx="20" cy="38" rx="4" ry="2.4" fill="#ffb3d9" opacity=".85"/><ellipse cx="44" cy="38" rx="4" ry="2.4" fill="#ffb3d9" opacity=".85"/>` : ''}
  </g>`;
}
const star = (x, y, r, o = 1) => `<path transform="translate(${x} ${y}) scale(${r / 12})" opacity="${o}" fill="#fff6c9"
  d="M0 -11c.6 5.5 5.5 10.4 11 11-5.5.6-10.4 5.5-11 11-.6-5.5-5.5-10.4-11-11 5.5-.6 10.4-5.5 11-11z"/>`;

// Ícone completo: caverna violeta, dois fantasmas de outros jogadores atrás e o fantasma principal brilhando.
function scene(s, { background = true, pad = 0 } = {}) {
  const k = (s - 2 * pad) / 1024, P = (v) => pad + v * k;
  const cave = background ? `
    <rect width="${s}" height="${s}" fill="url(#bg)"/>
    <path d="M0 0H${s}V${P(170)}L${P(900)} ${P(215)}L${P(820)} ${P(330)}L${P(760)} ${P(205)}L${P(610)} ${P(245)}L${P(540)} ${P(160)}
             L${P(400)} ${P(240)}L${P(330)} ${P(350)}L${P(270)} ${P(215)}L${P(130)} ${P(250)}L0 ${P(190)}Z" fill="#0c0817" stroke="#8a6bff" stroke-width="${10 * k}" stroke-linejoin="round"/>
    <path d="M0 ${s}H${s}V${P(840)}L${P(880)} ${P(800)}L${P(800)} ${P(700)}L${P(730)} ${P(815)}L${P(580)} ${P(790)}L${P(470)} ${P(870)}
             L${P(330)} ${P(800)}L${P(250)} ${P(690)}L${P(190)} ${P(810)}L${P(70)} ${P(780)}L0 ${P(830)}Z" fill="#0c0817" stroke="#8a6bff" stroke-width="${10 * k}" stroke-linejoin="round"/>
    ${star(P(820), P(420), 30 * k)}${star(P(170), P(620), 20 * k, 0.8)}${star(P(880), P(640), 16 * k, 0.7)}` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}">
    <defs>
      <radialGradient id="bg" cx=".55" cy=".5" r=".75">
        <stop offset="0" stop-color="#5a3bb0"/><stop offset=".55" stop-color="#2a1a55"/><stop offset="1" stop-color="${BG}"/>
      </radialGradient>
      <radialGradient id="halo" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#e6dcff" stop-opacity=".75"/><stop offset="1" stop-color="#e6dcff" stop-opacity="0"/>
      </radialGradient>
    </defs>
    ${cave}
    ${ghost(P(250), P(560), 190 * k, { fill: '#ff6fe0', opacity: 0.45, face: false, stroke: 'none' })}
    ${ghost(P(330), P(420), 150 * k, { fill: '#7ee35a', opacity: 0.4, face: false, stroke: 'none' })}
    <circle cx="${P(560)}" cy="${P(505)}" r="${330 * k}" fill="url(#halo)"/>
    ${ghost(P(560), P(510), 470 * k)}
  </svg>`;
}

const png = (svg, file, opts = {}) => {
  let img = sharp(Buffer.from(svg));
  if (opts.flatten) img = img.flatten({ background: BG });
  return img.png().toFile(file);
};

await png(scene(1024), 'assets/icon-only.png', { flatten: true });
await png(scene(1024, { background: false, pad: 170 }), 'assets/icon-foreground.png');
await png(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><defs><radialGradient id="bg" cx=".55" cy=".5" r=".75">
  <stop offset="0" stop-color="#5a3bb0"/><stop offset=".55" stop-color="#2a1a55"/><stop offset="1" stop-color="${BG}"/></radialGradient></defs>
  <rect width="1024" height="1024" fill="url(#bg)"/></svg>`, 'assets/icon-background.png');
await png(scene(512), 'loja/icone-512.png', { flatten: true });
// Tela de abertura: o fantasma no meio, fundo da cor do jogo.
const splash = `<svg xmlns="http://www.w3.org/2000/svg" width="2732" height="2732"><rect width="2732" height="2732" fill="${BG}"/>
  ${ghost(1366, 1366, 420)}</svg>`;
await png(splash, 'assets/splash.png');
await png(splash, 'assets/splash-dark.png');
console.log('assets/ e loja/icone-512.png prontos');
