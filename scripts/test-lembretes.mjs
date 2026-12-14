// node scripts/test-lembretes.mjs
import assert from 'node:assert/strict';
import { planejar, perguntar, entregues, horaBoa } from '../src/lembretes.js';
const d = (dia, h, m = 0) => new Date(2026, 11, dia, h, m);
const p = (o) => planejar({ hora: 19, jogouHoje: true, sequencia: 1, ...o }).map((l) => [l.tipo, l.quando.getDate(), l.quando.getHours()]);
assert.deepEqual(p({ agora: d(14, 12) }), [['amanha', 15, 19], ['volta3', 17, 19], ['volta7', 21, 19]]);
assert.deepEqual(p({ agora: d(14, 12), sequencia: 4 })[0], ['sequencia', 15, 19]);
// abriu e não jogou: ainda dá tempo hoje
assert.deepEqual(p({ agora: d(14, 12), jogouHoje: false, sequencia: 4 })[0], ['sequencia', 14, 19]);
// abriu tarde e não jogou: fica para amanhã, quando a sequência já terá acabado
assert.deepEqual(p({ agora: d(14, 22), jogouHoje: false, sequencia: 4 })[0], ['amanha', 15, 19]);
assert.deepEqual(p({ agora: d(14, 18, 45), jogouHoje: false })[0], ['amanha', 15, 19]);
// hora sempre civilizada
assert.equal(horaBoa(3), 10); assert.equal(horaBoa(23), 21); assert.equal(horaBoa(undefined), 19); assert.equal(horaBoa(15), 15);
for (let h = 0; h < 24; h++) for (const j of [true, false]) for (const l of planejar({ agora: d(14, h, 59), hora: h, jogouHoje: j, sequencia: 3 })) assert(l.quando > d(14, h, 59));
// pergunta: só com 3 partidas, duas vezes, com 7 dias entre elas
assert.equal(perguntar({}, { dia: '2026-12-14', partidas: 2 }), false);
assert.equal(perguntar({}, { dia: '2026-12-14', partidas: 3 }), true);
assert.equal(perguntar({ ligado: false, perguntas: 1, dia: '2026-12-10' }, { dia: '2026-12-14', partidas: 9 }), false);
assert.equal(perguntar({ ligado: false, perguntas: 1, dia: '2026-12-07' }, { dia: '2026-12-14', partidas: 9 }), true);
assert.equal(perguntar({ ligado: false, perguntas: 2, dia: '2026-01-01' }, { dia: '2026-12-14', partidas: 9 }), false);
assert.equal(perguntar({ ligado: true }, { dia: '2026-12-14', partidas: 9 }), false);
assert.equal(entregues([{ quando: 5 }, { quando: 50 }], new Date(10)).length, 1);
assert.deepEqual(entregues(undefined, new Date()), []);
console.log('lembretes: tudo certo');
