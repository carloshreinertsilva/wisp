// Compra única "Remover anúncios" (Google Play e App Store).
// Tira só o anúncio de tela cheia entre partidas. Os vídeos opcionais (reviver, moedas) continuam,
// porque é a pessoa que escolhe assistir. A loja é quem diz se a compra vale: a cada abertura o jogo
// pergunta de novo, o que também devolve a compra a quem troca de celular ou reinstala.
// Na Apple o código é único na conta inteira, e 'remover_anuncios' já pertence a outro app nosso.
export const PRODUTO = globalThis.Capacitor?.getPlatform?.() === 'ios' ? 'wisp_remover_anuncios' : 'remover_anuncios';
const CHAVE = 'fdd:semads';

// Comprada de verdade? Pendente (boleto, Pix esperando) ainda não vale; devolvida deixa de valer.
export const valida = (c) => !!c && c.productIdentifier === PRODUTO && !c.revocationDate
  && (c.purchaseState === undefined || c.purchaseState === null || String(c.purchaseState) === '1');

export function criarCompras({ plugin, guarda = localStorage, mudou = () => {} }) {
  let produto = null, comprando = false;
  const tem = () => guarda.getItem(CHAVE) === '1';
  const marcar = (sim) => {
    if (sim === tem()) return;
    if (sim) guarda.setItem(CHAVE, '1'); else guarda.removeItem(CHAVE);
    mudou();
  };

  // O que a loja diz que esta conta comprou. Se a consulta falhar (sem internet), fica como estava.
  async function conferir() {
    if (!plugin) return tem();
    let lista;
    try { lista = (await plugin.getPurchases({ productType: 'inapp' })).purchases || []; }
    catch (e) { console.log('[compras] consulta falhou', e?.message); return tem(); }
    const c = lista.find(valida);
    marcar(!!c);
    // Pagamento que caiu com o jogo fechado: sem esta confirmação o Google devolve o dinheiro em 3 dias.
    if (c && c.isAcknowledged === false && c.purchaseToken) {
      try { await plugin.acknowledgePurchase({ purchaseToken: c.purchaseToken }); } catch (e) { console.log('[compras] confirmação falhou', e?.message); }
    }
    return tem();
  }

  // Uma consulta por vez: o plugin usa uma conexão só com a loja.
  async function iniciar() {
    if (!plugin) return;
    await conferir();
    await buscarPreco();
  }
  async function buscarPreco() {
    if (!plugin || produto) return;
    try { produto = (await plugin.getProducts({ productIdentifiers: [PRODUTO], productType: 'inapp' })).products?.[0] || null; }
    catch (e) { console.log('[compras] produto indisponível', e?.message); }
    if (produto) mudou();
  }

  // 'ok', 'cancelou', 'pendente' ou 'erro'
  async function comprar() {
    if (tem()) return 'ok';
    if (!produto || comprando) return 'erro';
    comprando = true;
    try {
      const c = await plugin.purchaseProduct({ productIdentifier: PRODUTO, productType: 'inapp', quantity: 1 });
      if (valida({ productIdentifier: PRODUTO, ...c })) { marcar(true); return 'ok'; }
      return String(c?.purchaseState) === '2' ? 'pendente' : 'erro';
    } catch (e) {
      if (e?.code === 'PURCHASE_PENDING' || /pending/i.test(e?.message || '')) return 'pendente';
      if (e?.code === 'ITEM_ALREADY_OWNED') return (await conferir()) ? 'ok' : 'erro';
      if (e?.code === 'USER_CANCELED' || /cancel/i.test(e?.message || '')) return 'cancelou';
      console.log('[compras] falhou', e?.code, e?.message);
      // a resposta pode se perder com a compra feita: pergunta à loja antes de dizer que deu errado
      return (await conferir()) ? 'ok' : 'erro';
    } finally { comprando = false; }
  }

  // Botão "Restaurar compra", que a Apple exige no iPhone. 'ok', 'nada', 'cancelou' ou 'erro'
  async function restaurar() {
    if (!plugin || comprando) return 'erro';
    comprando = true;
    try { await plugin.restorePurchases(); }
    catch (e) {
      console.log('[compras] restaurar falhou', e?.message);
      return /cancel/i.test(e?.message || '') ? 'cancelou' : 'erro';
    } finally { comprando = false; }
    return (await conferir()) ? 'ok' : 'nada';
  }

  return { iniciar, conferir, comprar, restaurar, buscarPreco, semAnuncios: tem, preco: () => produto?.priceString || '', valor: () => ({ value: produto?.price, currency: produto?.currencyCode }) };
}
