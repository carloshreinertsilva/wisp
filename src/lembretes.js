// Lembretes do app (notificações locais, sem servidor): no máximo um por dia, e nenhum depois de 7 dias fora.
// Aqui só há contas puras, para poder testar: node scripts/test-lembretes.mjs. O plugin e as frases ficam no main.js.

export const IDS = { amanha: 101, sequencia: 102, volta3: 103, volta7: 104 };
export const HORA_PADRAO = 19, HORA_MIN = 10, HORA_MAX = 21;

// Hora em que a pessoa costuma jogar (a última partida), dentro do horário em que não incomoda.
export const horaBoa = (h) => (Number.isInteger(h) ? Math.min(HORA_MAX, Math.max(HORA_MIN, h)) : HORA_PADRAO);

const naHora = (agora, dias, hora) => new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + dias, hora, 0, 0, 0);

// Quais lembretes agendar agora. Tudo é refeito a cada abertura e a cada partida, então só
// chega lembrete a quem ficou sem jogar.
//   agora: Date; hora: 0 a 23; jogouHoje: bool; sequencia: dias seguidos (com ou sem hoje)
export function planejar({ agora, hora, jogouHoje, sequencia }) {
  const h = horaBoa(hora), out = [];
  // dia base: amanhã para quem já jogou; hoje para quem abriu e ainda não jogou (se a hora não passou)
  let base = jogouHoje ? 1 : 0;
  const perde = sequencia >= 2;   // a sequência só ainda vale no dia base se ele for hoje ou o dia seguinte ao último jogo
  if (naHora(agora, base, h) <= new Date(agora.getTime() + 30 * 60000)) base++;
  const vale = perde && base <= (jogouHoje ? 1 : 0);
  out.push({ tipo: vale ? 'sequencia' : 'amanha', quando: naHora(agora, base, h) });
  out.push({ tipo: 'volta3', quando: naHora(agora, base + 2, h) });
  out.push({ tipo: 'volta7', quando: naHora(agora, base + 6, h) });
  return out.map((l) => ({ ...l, id: IDS[l.tipo] }));
}

// Perguntar agora se a pessoa quer lembretes? Só depois de ela já ter gostado do jogo, e no máximo duas vezes.
//   log: { ligado: bool|undefined, perguntas: n, dia: 'AAAA-MM-DD' da última pergunta }
export const MIN_PARTIDAS = 3, PAUSA_DIAS = 7;
export function perguntar(log, { dia, partidas }) {
  if (log.ligado !== undefined && log.ligado !== false) return false;
  if ((log.perguntas || 0) >= 2 || partidas < MIN_PARTIDAS) return false;
  if (!log.dia) return true;
  return (Date.parse(dia) - Date.parse(log.dia)) / 86400000 >= PAUSA_DIAS;
}

// Da agenda gravada, quais lembretes já chegaram (a hora passou) desde a última vez.
export const entregues = (agenda, agora) => (agenda || []).filter((l) => l.quando <= agora.getTime());
