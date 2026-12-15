// node scripts/test-compras.mjs
import assert from 'node:assert/strict';
import { criarCompras, valida, PRODUTO } from '../src/compras.js';
const guarda = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const erro = (code) => Object.assign(new Error(code), { code });
const compra = (o) => ({ productIdentifier: PRODUTO, purchaseState: '1', isAcknowledged: true, purchaseToken: 't', ...o });
const loja = (o = {}) => { const p = { lista: [], acks: 0,
  getPurchases: async () => { if (p.cai) throw erro('QUERY_PURCHASES_FAILED'); return { purchases: p.lista }; },
  getProducts: async () => ({ products: [{ priceString: 'R$ 29,90', price: 29.9, currencyCode: 'BRL' }] }),
  purchaseProduct: async () => { const c = compra(); p.lista = [c]; return c; },
  acknowledgePurchase: async () => { p.acks++; }, ...o }; return p; };

assert.equal(valida(compra({ purchaseState: '2' })), false);
assert.equal(valida(compra({ revocationDate: 'x' })), false);
assert.equal(valida(compra({ productIdentifier: 'outro' })), false);
{ // compra normal, e devolução tira o benefício
  const p = loja(); let n = 0; const c = criarCompras({ plugin: p, guarda: guarda(), mudou: () => n++ });
  assert.equal(await c.comprar(), 'erro');   // sem preço carregado não abre a compra
  await c.iniciar(); assert.equal(c.preco(), 'R$ 29,90'); assert.equal(c.semAnuncios(), false);
  assert.equal(await c.comprar(), 'ok'); assert.equal(c.semAnuncios(), true); assert.equal(n, 2);
  p.cai = true; await c.conferir(); assert.equal(c.semAnuncios(), true);   // sem internet continua valendo
  p.cai = false; p.lista = []; await c.conferir(); assert.equal(c.semAnuncios(), false);
}
{ // reinstalou: volta sozinha; e confirma o pagamento que caiu com o jogo fechado
  const p = loja({ lista: [compra({ isAcknowledged: false })] }); const c = criarCompras({ plugin: p, guarda: guarda() });
  await c.iniciar(); assert.equal(c.semAnuncios(), true); assert.equal(p.acks, 1);
}
for (const [code, r] of [['USER_CANCELED', 'cancelou'], ['PURCHASE_PENDING', 'pendente'], ['ERROR', 'erro'], ['ITEM_ALREADY_OWNED', 'erro']]) {
  const c = criarCompras({ plugin: loja({ purchaseProduct: async () => { throw erro(code); } }), guarda: guarda() });
  await c.iniciar(); assert.equal(await c.comprar(), r); assert.equal(c.semAnuncios(), false);
}
{ // já era dono, ou a resposta se perdeu com a compra feita
  for (const code of ['ITEM_ALREADY_OWNED', 'ERROR']) {
    const p = loja(); p.purchaseProduct = async () => { p.lista = [compra()]; throw erro(code); };
    const c = criarCompras({ plugin: p, guarda: guarda() }); await c.iniciar(); assert.equal(await c.comprar(), 'ok');
  }
}
{ // restaurar (iPhone): acha, não acha, desistiu, falhou
  const p = loja(); p.restorePurchases = async () => {}; const c = criarCompras({ plugin: p, guarda: guarda() }); await c.iniciar();
  assert.equal(await c.restaurar(), 'nada');
  p.restorePurchases = async () => { p.lista = [compra({ purchaseState: undefined })]; }; assert.equal(await c.restaurar(), 'ok'); assert.equal(c.semAnuncios(), true);
  p.restorePurchases = async () => { throw new Error('User cancelled'); }; assert.equal(await c.restaurar(), 'cancelou');
  p.restorePurchases = async () => { throw new Error('rede'); }; assert.equal(await c.restaurar(), 'erro');
}
{ const c = criarCompras({ plugin: null, guarda: guarda() }); await c.iniciar(); assert.equal(c.preco(), ''); }
console.log('compras: tudo certo');
