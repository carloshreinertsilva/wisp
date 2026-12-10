// Acesso ao Supabase via REST (PostgREST), sem dependências.
import { CONFIG } from '../config.js';

export const online = () => !!(CONFIG.supabaseUrl && CONFIG.supabaseAnonKey);

async function rpc(name, body) {
  const res = await fetch(`${CONFIG.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: CONFIG.supabaseAnonKey,   // chaves sb_publishable_ vão só no apikey (não são JWT)
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    // erros levantados nas funções (raise exception) chegam como {message: '...'}
    const msg = await res.json().then((j) => j && j.message, () => null);
    throw new Error(msg || `${name}: ${res.status}`);
  }
  return res.status === 204 ? null : res.json();
}

export async function fetchGhosts(day, version, limit) {
  const rows = await rpc('ghost_sample', { p_day: day, p_version: version, p_limit: limit });
  return rows.map((r) => ({
    inputs: r.inputs, revives: r.revives || [], death_frame: r.death_frame,
    distance: r.distance, skin: r.skin, survived: false,
  }));
}

export async function submitGhost(day, version, rec, country, player) {
  const body = {
    p_day: day, p_version: version, p_inputs: rec.inputs, p_revives: rec.revives,
    p_death_frame: rec.death_frame, p_distance: rec.distance, p_skin: rec.skin, p_country: country,
    p_player: player,
  };
  if (!rec.xp) return rpc('submit_ghost', body);
  try { return await rpc('submit_ghost', { ...body, p_xp: rec.xp }); }
  catch (e) {
    // servidor ainda sem a migração 006 (função com p_xp não existe): envia só a distância
    if (/function|p_xp|schema cache/i.test(e.message)) return rpc('submit_ghost', body);
    throw e;
  }
}

// devolve o apelido como ficou salvo (espaços normalizados); lança erro se for inválido
export function setNick(player, nick) {
  return rpc('set_nick', { p_player: player, p_nick: nick });
}

// [{pos, nick, distance, skin, country, me}]
export function fetchTop(day, version, player, country, limit = 50) {
  return rpc('day_top', { p_day: day, p_version: version, p_player: player, p_country: country, p_limit: limit });
}

// {total, below, country_total, country_below}
export async function fetchRank(day, version, distance, country) {
  const rows = await rpc('day_rank', { p_day: day, p_version: version, p_distance: distance, p_country: country });
  return Array.isArray(rows) ? rows[0] : rows;
}

// Onde a corrida (score = metros até a 1ª batida) fica contra a melhor marca de cada outro jogador do dia.
// {others, below, ahead, country_others, country_below}
export async function fetchStanding(day, version, player, score, country) {
  const rows = await rpc('day_standing', { p_day: day, p_version: version, p_player: player, p_score: score, p_country: country });
  return Array.isArray(rows) ? rows[0] : rows;
}

// Melhores marcas dos outros jogadores do dia, em ordem (ou amostra delas): {others, scores}
export async function fetchCurve(day, version, player) {
  const rows = await rpc('day_curve', { p_day: day, p_version: version, p_player: player });
  const r = Array.isArray(rows) ? rows[0] : rows;
  return { others: Number(r?.others || 0), scores: r?.scores || [] };
}

// ---------- temporadas (migração 007) ----------
// Semana / temporada: [{pos, nick, pts, days, skin, me}]
export function fetchWeek(day, player, limit = 50) {
  return rpc('week_top', { p_day: day, p_player: player, p_limit: limit });
}
export function fetchSeason(day, player, limit = 50) {
  return rpc('season_top', { p_day: day, p_player: player, p_limit: limit });
}
// Recordes de todos os tempos: [{pos, nick, score, day, skin, me}]
export function fetchRecords(player, limit = 50) {
  return rpc('record_top', { p_player: player, p_limit: limit });
}
// Temporadas encerradas em que o jogador ficou no pódio: [{season: 'AAAA-MM-01', pos}]
export function fetchPodium(player) {
  return rpc('season_podium', { p_player: player });
}

// ---------- líderes e estilo (migração 008) ----------
// Melhor corrida de hoje dos 10 primeiros da temporada, com apelido e estilo
export async function fetchLeaderGhosts(day, version) {
  const rows = await rpc('leader_ghosts', { p_day: day, p_version: version });
  return rows.map((r) => ({
    inputs: r.inputs, revives: r.revives || [], death_frame: r.death_frame,
    distance: r.distance, skin: r.skin, survived: false,
    nick: r.nick, seasonPos: Number(r.season_pos), trail: r.trail, nameColor: r.name_color, badge: r.badge,
  }));
}
// ranking do dia com cor do nome, emblema e posição na temporada (cai no antigo se o servidor não tiver)
export async function fetchTopStyled(day, version, player, country, limit = 50) {
  try { return await rpc('day_top_style', { p_day: day, p_version: version, p_player: player, p_country: country, p_limit: limit }); }
  catch (e) {
    if (/function|schema cache/i.test(e.message)) return fetchTop(day, version, player, country, limit);
    throw e;
  }
}
export function setStyle(player, trail, color, badge) {
  return rpc('set_style', { p_player: player, p_trail: trail, p_color: color, p_badge: badge });
}

// ---------- carteira no servidor (migração 009) ----------
// função ainda não criada no servidor: o app segue com as moedas só no aparelho
export const missingFn = (e) => /function|schema cache|Could not find/i.test(String(e && e.message));
export const walletState = (player) => rpc('wallet_state', { p_player: player });
export const walletMigrate = (player, coins, owned) => rpc('wallet_migrate', { p_player: player, p_coins: coins, p_owned: owned });
export const walletDouble = (player, run) => rpc('wallet_double', { p_player: player, p_run: run });
export const walletAd = (player) => rpc('wallet_ad', { p_player: player });
export const walletOffline = (player, coins) => rpc('wallet_offline', { p_player: player, p_coins: coins });
export const walletBuy = (player, kind, item) => rpc('wallet_buy', { p_player: player, p_kind: kind, p_item: item });
export const claimPrizes = (player) => rpc('claim_prizes', { p_player: player });
// grava a corrida e credita as moedas dela; devolve {run, credited, coins}
export function submitRun(day, version, rec, country, player) {
  return rpc('submit_run', {
    p_day: day, p_version: version, p_inputs: rec.inputs, p_revives: rec.revives,
    p_death_frame: rec.death_frame, p_distance: rec.distance, p_skin: rec.skin, p_country: country,
    p_xp: rec.xp || 0, p_coins: rec.coins || 0, p_player: player,
  });
}
// corrida conferida no servidor (Edge Function verify-run): ele refaz a corrida e credita o que contou.
// Devolve null se a função ainda não foi publicada (aí o app usa submit_run).
export async function verifyRunServer(day, version, rec, country, player) {
  const res = await fetch(`${CONFIG.supabaseUrl}/functions/v1/verify-run`, {
    method: 'POST',
    headers: { apikey: CONFIG.supabaseAnonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ day, version, rec: { inputs: rec.inputs, revives: rec.revives, death_frame: rec.death_frame, skin: rec.skin }, country, player }),
  });
  if (res.status === 404) return null;
  const j = await res.json().catch(() => null);
  if (!res.ok) { const e = new Error((j && j.message) || `verify-run: ${res.status}`); e.status = res.status; throw e; }
  return j;
}
