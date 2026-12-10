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
