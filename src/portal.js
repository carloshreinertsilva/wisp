// Versão para portais de jogos (hoje só a CrazyGames). No app e no site normais, PORTAL é null e nada aqui age.
// Quem preenche window.__PORTAL é src/portal-entrada.js, que só existe na página gerada por scripts/build-crazygames.mjs.
//   { id, locale, sdk, anuncios }: sdk é window.CrazyGames.SDK já iniciado (ou null se não carregou);
//   anuncios é false na Basic Launch, em que a CrazyGames desliga toda publicidade.
import { calar } from './sfx.js';

export const PORTAL = window.__PORTAL || null;
const sdk = PORTAL && PORTAL.sdk;
const chamar = (fn) => { if (sdk) try { fn(sdk); } catch (e) { console.warn('[portal]', e); } };

// a partida começou / parou (é com o primeiro gameplayStart que eles medem a carga inicial)
let jogando = false;
export function jogo(on) {
  if (on === jogando) return;
  jogando = on;
  chamar((s) => (on ? s.game.gameplayStart() : s.game.gameplayStop()));
}
export const carregou = () => chamar((s) => s.game.loadingStop());

// o som do portal manda no do jogo
chamar((s) => {
  const aplicar = (c) => calar('portal', !!(c && c.muteAudio));
  aplicar(s.game.settings);
  s.game.addSettingsChangeListener(aplicar);
});

// Com bloqueador de anúncios não há vídeo: os botões de recompensa somem em vez de ficarem sem efeito.
let liberado = false;
if (sdk && PORTAL.anuncios) Promise.resolve().then(() => sdk.ad.hasAdblock()).then((b) => { liberado = !b; }, () => { liberado = true; });
export const temAnuncio = () => liberado;

// tipo: 'midgame' ou 'rewarded'. Resolve true só se o anúncio passou até o fim; em qualquer erro, false.
export function anuncio(tipo) {
  if (!liberado) return Promise.resolve(false);
  return new Promise((ok) => {
    let fim = false;
    const acabar = (v) => { calar('anuncio', false); if (fim) return; fim = true; clearTimeout(espera); ok(v); };
    const espera = setTimeout(() => acabar(false), 15000);   // nem abriu nem deu erro: o jogo segue
    try {
      sdk.ad.requestAd(tipo, {
        adStarted: () => { clearTimeout(espera); calar('anuncio', true); },   // só cala quando ele começa mesmo
        adFinished: () => acabar(true),
        adError: (e) => { if (e && e.code === 'adsDisabled') liberado = false; acabar(false); },
      });
    } catch (e) { console.warn('[portal]', e); acabar(false); }
  });
}
