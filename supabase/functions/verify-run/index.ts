// Edge Function verify-run: recebe a corrida (os toques gravados), refaz no servidor com a mesma
// simulação do jogo e grava com os números que ELE contou (metros, XP e moedas), não os do aparelho.
// Publicar com "Verify JWT" DESLIGADO: o app manda só a chave publishable, que não é um JWT.
// sim.js e verify.js são cópias de src/ (node scripts/sync-edge.mjs).
import { verifyRun } from './verify.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const isInts = (a: unknown, max: number) => Array.isArray(a) && a.length <= max && a.every((n) => Number.isInteger(n));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ message: 'use POST' }, 405);
  let b: any;
  try { b = await req.json(); } catch { return json({ message: 'pedido inválido' }, 400); }
  const { day, version, rec, country, player } = b || {};
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isInteger(version) || !rec
    || !isInts(rec.inputs, 50000) || !isInts(rec.revives || [], 3) || !Number.isInteger(rec.death_frame)
    || typeof player !== 'string' || !/^[0-9a-f-]{36}$/i.test(player)
    || typeof rec.skin !== 'string' || !/^[a-z]{2,20}$/.test(rec.skin)) {
    return json({ message: 'pedido inválido' }, 400);
  }
  const v = verifyRun(day, rec, version);
  if (!v.ok) return json({ message: `corrida não confere: ${v.why}` }, 422);

  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) return json({ message: 'servidor sem configuração' }, 500);
  const res = await fetch(`${url}/rest/v1/rpc/submit_run_verified`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      p_day: day, p_version: version, p_inputs: rec.inputs, p_revives: rec.revives || [],
      p_death_frame: rec.death_frame, p_distance: v.distance, p_skin: rec.skin,
      p_country: typeof country === 'string' ? country.slice(0, 2) : null,
      p_xp: v.xp, p_coins: v.coins, p_player: player,
    }),
  });
  const out = await res.json().catch(() => null);
  if (!res.ok) return json({ message: (out && out.message) || 'falha ao gravar' }, res.status >= 500 ? 502 : 400);
  return json({ ...out, distance: v.distance, xp: v.xp });
});
