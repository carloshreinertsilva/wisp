// "Nossos outros jogos": lista, links e a regra de quando o cartão de convite aparece no resultado.
// Só dados e contas puras (sem DOM nem armazenamento), para poder testar: node scripts/test-mais.mjs
// As frases de cada jogo ficam no main.js, junto com as outras traduções.

const AQUI = 'capiwisp';
// android: pacote já publicado na Play Store; ios: id na App Store.
// null = ainda não está naquela loja, e o jogo não aparece nela.
export const JOGOS = [
  { id: 'capiblocks', name: 'CapiBlocks', android: 'com.capiblocks.app', ios: null },
  { id: 'capifind', name: 'CapiFind!', android: 'com.capifind.app', ios: null },
  { id: 'capihard', name: 'CapiHard', android: null, ios: null }, // com.capihard.app, quando sair na Play Store
];
export const REDES = [
  { id: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/playcapigames/' },
  { id: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com/@playcapigames' },
];

// No iPhone nunca entra nada da Play Store (a Apple recusa).
export const jogosDaLoja = (ios) => JOGOS.filter((j) => (ios ? j.ios : j.android));
export function linkDaLoja(j, ios) {
  if (ios) return `https://apps.apple.com/app/id${j.ios}`;
  const ref = encodeURIComponent(`utm_source=${AQUI}&utm_medium=app&utm_campaign=mais_jogos`);
  return `https://play.google.com/store/apps/details?id=${j.android}&referrer=${ref}`;
}

export const MIN_PARTIDAS = 5, PAUSA_DIAS = 7, BOA_PARTIDA = 70;
const diaMais = (dia, n) => new Date(Date.parse(dia + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

// Qual jogo convidar agora, ou null.
//   log: o que o aparelho guarda { visto: dia, ultimo: id, pausa: dia em que volta, tocados: [ids] }
//   s: { dia, dias (dias de uso, com hoje), partidas (com esta), recorde, pct, video (viu anúncio nesta partida) }
export function escolherConvite(jogos, log, s) {
  if (s.video) return null;
  if (!s.recorde && !(s.pct >= BOA_PARTIDA)) return null;
  if (s.dias < 2 || s.partidas < MIN_PARTIDAS) return null;
  if (log.visto === s.dia || (log.pausa && s.dia < log.pausa)) return null;
  const i = jogos.findIndex((j) => j.id === log.ultimo);
  const fila = [...jogos.slice(i + 1), ...jogos.slice(0, i + 1)];
  return fila.find((j) => !(log.tocados || []).includes(j.id)) || null;
}
export const aoMostrar = (log, id, dia) => ({ ...log, visto: dia, ultimo: id });
export const aoRecusar = (log, dia) => ({ ...log, pausa: diaMais(dia, PAUSA_DIAS) });
export const aoTocar = (log, id) => ({ ...log, tocados: [...new Set([...(log.tocados || []), id])] });
