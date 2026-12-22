// Regras da largada protegida (src/sim.js, regra 3), sem navegador:  node scripts/test-largada.mjs
//  - ninguém bate antes de PROT_M metros, toque como tocar, e ninguém fica preso num obstáculo;
//  - a corrida gravada se repete igual no verificador do servidor (metros e moedas);
//  - quem ainda usa o app antigo (regras 1 e 2) continua batendo e sendo aceito como antes.
import assert from 'node:assert/strict';
import { Cave, Runner, Items, Powers, Ghost, makeBot, meters, genVersion, RUN_VERSION, PROT_M, FPS } from '../src/sim.js';
import { verifyRun } from '../src/verify.js';

const jeitos = {
  segura: () => true, solta: () => false, toques: (f) => f % 30 < 9, rapido: (f) => f % 18 < 6, metade: (f) => f % 60 < 30, lento: (f) => f % 160 < 80,
};
const dias = Array.from({ length: 60 }, (_, i) => new Date(Date.UTC(2026, 11, 10 + i)).toISOString().slice(0, 10));
const joga = (dia, tocar, regra) => {
  const c = new Cave(dia, regra), r = new Runner(c, new Powers(c, dia)), inputs = [];
  let quicou = 0, desviou = 0, em100 = 0;
  while (r.f < 60 * FPS) {
    const h = tocar(r.f); if (h !== r.hold) { inputs.push(r.f); r.hold = h; }
    const hit = r.step();
    if (r.bump === 1) quicou++; if (r.bump === 2) desviou++;
    if (!em100 && meters(r.x) >= PROT_M) em100 = r.f;
    if (hit) return { inputs, revives: [], death_frame: r.f, m: meters(r.x), quicou, desviou, em100 };
  }
  return { m: meters(r.x), viva: true, em100 };
};
let maxT = 0, minT = 1e9, desvios = 0, n = 0;
for (const dia of dias) for (const [nome, tocar] of Object.entries(jeitos)) {
  const a = joga(dia, tocar);
  assert.ok(a.m >= PROT_M, `${dia} ${nome}: bateu com ${a.m} m`);
  maxT = Math.max(maxT, a.em100); minT = Math.min(minT, a.em100); desvios += a.desviou || 0; n++;
  if (!a.viva) { const v = verifyRun(dia, a); assert.ok(v.ok, v.why); assert.equal(v.distance, a.m); assert.equal(v.xp, 0); }
  // app antigo no mesmo dia
  const g = genVersion(dia), velho = joga(dia, tocar, g);
  if (!velho.viva) { const v = verifyRun(dia, velho, g); assert.ok(v.ok, v.why); assert.equal(v.distance, velho.m); }
  if (nome === 'segura') assert.equal(velho.m, 7);
}
assert.ok(maxT < 14 * FPS, `alguém ficou preso: ${maxT / FPS} s até ${PROT_M} m`);
assert.ok(desvios > 0, 'nenhum obstáculo testado no trecho protegido');
// filhotes (bots) da regra 3 se repetem sem divergência
for (const dia of dias.slice(0, 8)) {
  const c = new Cave(dia);
  for (let i = 0; i < 20; i++) { const g = new Ghost(c, makeBot(c, i * 7919 + 1)); while (!g.dead && !g.gone) g.step(); assert.equal(g.invalid, false); }
}
assert.equal(verifyRun('2026-12-22', { inputs: [], revives: [], death_frame: 10 }, 2).why, 'versão');
console.log(`largada: tudo certo (${n} partidas, ${desvios} desvios, ${PROT_M} m em ${(minT / FPS).toFixed(1)} a ${(maxT / FPS).toFixed(1)} s)`);
