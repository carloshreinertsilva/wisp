// Refaz uma corrida a partir dos toques gravados e conta metros, cristais e moedas,
// do mesmo jeito que o jogo (src/main.js: tick e collectItems). Usado pelo servidor
// (supabase/functions/verify-run) para não confiar nos números que o aparelho manda.
// Só depende de sim.js: roda igual no navegador, no Node e no Deno.
import { Cave, Runner, Items, Powers, R, ITEM_R, ITEM_XP, GEM_COINS, MINI_K, meters, genVersion, RUN_VERSION } from './sim.js';

export const MAG_F = 480, MAG_REACH = 130;   // ímã: duração (quadros) e alcance
const MAX_F = 60 * 60 * 20;

// version = regra da corrida: a atual (RUN_VERSION) ou a do dia, para quem ainda não atualizou o app.
// rec = {inputs, revives, death_frame}; devolve {ok, why?, distance, xp, coins, frames}
export function verifyRun(dayKey, rec, version = RUN_VERSION) {
  const bad = (why) => ({ ok: false, why, distance: 0, xp: 0, coins: 0, frames: 0 });
  const ins = rec && rec.inputs, rv = (rec && rec.revives) || [], end = rec && rec.death_frame;
  if (!Array.isArray(ins) || !Array.isArray(rv) || !Number.isInteger(end) || end < 1 || end > MAX_F) return bad('registro inválido');
  if (version !== RUN_VERSION && version !== genVersion(dayKey)) return bad('versão');
  for (let i = 1; i < ins.length; i++) if (!(ins[i] > ins[i - 1])) return bad('toques fora de ordem');
  const cave = new Cave(dayKey, version), powers = new Powers(cave, dayKey), items = new Items(cave, dayKey);
  const r = new Runner(cave, powers), got = new Set();
  let k = 0, mag = 0, xp = 0, coins = 0, used = 0;
  for (;;) {
    while (k < ins.length && ins[k] === r.f) { r.hold = !r.hold; k++; }
    const hit = r.step();
    if (mag > 0) mag--;
    if (r.ev === 'magnet') mag = MAG_F;
    // coleta (igual ao collectItems do jogo), inclusive no quadro da batida
    items.ensure(r.x + 2400);
    const reach = mag > 0 ? MAG_REACH : (r.mini > 0 ? R * MINI_K : R) + ITEM_R, L = items.list;
    for (let j = items.from(r.x - reach); j < L.length; j++) {
      const it = L[j];
      if (it.x > r.x + reach) break;
      if (got.has(j)) continue;
      const dx = it.x - r.x, dy = it.y - r.y;
      if (dx * dx + dy * dy > reach * reach) continue;
      got.add(j);
      if (it.kind !== 'xp') coins++; else if (version >= 3) coins += GEM_COINS; else xp += ITEM_XP;
    }
    if (hit) {
      if (used < rv.length && rv[used] === r.f) { used++; r.revive(); continue; }
      if (r.f !== end) return bad('a batida não confere');
      return { ok: true, distance: meters(r.x), xp, coins, frames: r.f };
    }
    if (r.f >= end) return bad('a corrida não termina numa batida');
  }
}
