// Testa a regra do convite "outros jogos" (src/mais.js): node scripts/test-mais.mjs
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { JOGOS, jogosDaLoja, linkDaLoja, escolherConvite, aoMostrar, aoRecusar, aoTocar } from '../src/mais.js';

const jogos = jogosDaLoja(false);
const [A, B, C] = jogos.map((j) => j.id);
const ok = { dia: '2026-12-20', dias: 2, partidas: 5, recorde: true, pct: null, video: false };
const pick = (log, s) => escolherConvite(jogos, log, { ...ok, ...s })?.id ?? null;

assert.equal(pick({}), A);
// quem acabou de chegar não vê
assert.equal(pick({}, { dias: 1 }), null);
assert.equal(pick({}, { partidas: 4 }), null);
// só depois de recorde ou boa partida, e nunca junto com anúncio
assert.equal(pick({}, { recorde: false }), null);
assert.equal(pick({}, { recorde: false, pct: 69 }), null);
assert.equal(pick({}, { recorde: false, pct: 70 }), A);
assert.equal(pick({}, { video: true }), null);
// no máximo 1 por dia, em rodízio
let log = aoMostrar({}, A, '2026-12-20');
assert.equal(pick(log), null);
assert.equal(pick(log, { dia: '2026-12-21' }), B);
log = aoMostrar(log, B, '2026-12-21');
assert.equal(pick(log, { dia: '2026-12-22' }), C);
log = aoMostrar(log, C, '2026-12-22');
assert.equal(pick(log, { dia: '2026-12-23' }), A);
// "Agora não": volta só em 7 dias (aqui, virando o ano)
log = aoRecusar(aoMostrar({}, A, '2026-12-28'), '2026-12-28');
assert.equal(pick(log, { dia: '2027-01-03' }), null);
assert.equal(pick(log, { dia: '2027-01-04' }), B);
// quem tocou em um jogo não vê mais o convite dele; com todos tocados, nenhum
log = aoTocar({}, A);
assert.equal(pick(log), B);
log = aoTocar(log, B);
assert.equal(pick(aoMostrar(log, C, '2026-12-19')), C);
assert.equal(pick(aoTocar(log, C)), null);
// lojas: o próprio jogo fora; no iPhone, só App Store
assert.deepEqual(jogos.map((j) => j.id), ['capiblocks', 'capifind', 'capihard']);
assert.deepEqual(jogosDaLoja(true).map((j) => linkDaLoja(j, true)),
  ['https://apps.apple.com/app/id6845125037', 'https://apps.apple.com/app/id6845837345']);
assert.equal(escolherConvite(jogosDaLoja(true), {}, ok).id, 'capifind');
assert.equal(linkDaLoja(jogos[0], false),
  'https://play.google.com/store/apps/details?id=com.capiblocks.app&referrer=utm_source%3Dcapiwisp%26utm_medium%3Dapp%26utm_campaign%3Dmais_jogos');
for (const j of JOGOS) assert.ok(existsSync(`icons/jogos/${j.id}.webp`), j.id);
console.log('convite: tudo certo');
