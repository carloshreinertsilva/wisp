// Anúncios: no app (Android/iOS) usa o Google AdMob; no site continua com as telas simuladas.
// O plugin nativo chega pelo Capacitor (window.Capacitor.Plugins.AdMob), sem bundler.
import { CONFIG } from '../config.js';
import { t } from './i18n.js';
import { track, medirCampanhas } from './analytics.js';
import { PORTAL, temAnuncio, anuncio, jogo } from './portal.js';

const Cap = window.Capacitor;
export const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const platform = native ? Cap.getPlatform() : 'web';
const AdMob = native ? Cap.Plugins.AdMob : null;

// Blocos de anúncio de teste do próprio Google: seguros para desenvolver (não contam como fraude).
const TEST_IDS = {
  android: { rewarded: 'ca-app-pub-3940256099942544/5224354917', interstitial: 'ca-app-pub-3940256099942544/1033173712' },
  ios: { rewarded: 'ca-app-pub-3940256099942544/1712485313', interstitial: 'ca-app-pub-3940256099942544/4411468910' },
};
const cfg = CONFIG.admob || {};
const testing = cfg.testing !== false;
const ids = testing ? TEST_IDS[platform] : cfg[platform];

let ready = false;            // SDK iniciado e com permissão para pedir anúncios
let rewardedLoaded = false;
let interstitialLoaded = false;

function log(...a) { console.log('[ads]', ...a); }

// Anúncio que não carregou (sem internet ou sem anúncio disponível): tenta de novo em 30 s, 1, 2, 4 e depois a cada 5 min.
const falhas = {};
function tentarDepois(tipo, fn) {
  const n = falhas[tipo] = (falhas[tipo] || 0) + 1;
  setTimeout(() => { if (!document.hidden) fn(); else document.addEventListener('visibilitychange', fn, { once: true }); }, Math.min(300, 15 * 2 ** n) * 1000);
}

// Por que o anúncio não carregou: o código do AdMob separa "sem anúncio para mostrar" (3, comum com pouco
// tráfego) de erro de configuração (1: pedido inválido, como ID errado; 0: erro interno; 2: rede).
// Só a primeira falha seguida de cada formato é contada; as novas tentativas não repetem o evento.
function falhou(tipo, e) {
  const codigo = e?.code ?? e?.data?.code;
  track('ad_load_fail', {
    tipo,
    formato: tipo === 'premiado' ? 'recompensado' : 'intersticial',
    codigo: codigo === undefined || codigo === null || codigo === '' ? 'sem_codigo' : String(codigo),
    motivo: String(e?.message || e?.errorMessage || 'sem mensagem').slice(0, 100),
  });
}

async function loadRewarded() {
  if (!ready || !ids?.rewarded) return;
  try { await AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting: testing }); rewardedLoaded = true; falhas.premiado = 0; log('reward pronto'); }
  catch (e) { rewardedLoaded = false; log('reward não carregou', e?.message); if (!falhas.premiado) falhou('premiado', e); tentarDepois('premiado', loadRewarded); }
}
// O anúncio de tela cheia só é mostrado entre partidas e nunca duas vezes seguidas, então não há pressa
// para buscar o próximo. Buscar um anúncio monta uma página escondida e baixa vídeo/imagens: se isso
// acontece durante a partida, disputa o processador com o jogo e ele engasga. Por isso a busca espera
// a partida acabar (o vídeo de reviver continua sendo buscado na hora: ele pode ser pedido a qualquer batida).
let emPartida = false, telaPendente = false;
export function partida(on) {
  emPartida = on;
  if (PORTAL) jogo(on);
  if (!on && telaPendente) { telaPendente = false; loadInterstitial(); }
}
async function loadInterstitial() {
  if (!ready || !ids?.interstitial) return;
  if (emPartida) { telaPendente = true; return; }
  try { await AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: testing }); interstitialLoaded = true; falhas.tela = 0; }
  catch (e) { interstitialLoaded = false; log('intersticial não carregou', e?.message); if (!falhas.tela) falhou('tela_cheia', e); tentarDepois('tela', loadInterstitial); }
}

// Consentimento (Google UMP: Europa e onde a lei pedir) → permissão de rastreamento no iPhone → SDK.
export async function initAds() {
  if (!native || !AdMob) return;
  // Se o consentimento falhar (ex.: mensagem de privacidade não configurada no AdMob), segue sem ele:
  // antes isso desligava todos os anúncios, inclusive o vídeo de reviver.
  let info = {};
  try {
    info = await AdMob.requestConsentInfo();
    if (info.status === 'REQUIRED' && info.isConsentFormAvailable) info = await AdMob.showConsentForm();
  } catch (e) { log('consentimento indisponível', e?.message); info = {}; }
  if (info.status) medirCampanhas(info.status === 'NOT_REQUIRED');   // sem internet não há resposta: vale a última
  ouvirReceita();
  try {
    if (platform === 'ios') {
      const t = await AdMob.trackingAuthorizationStatus();
      if (t.status === 'notDetermined') await AdMob.requestTrackingAuthorization();
    }
    await AdMob.initialize({ initializeForTesting: testing });
    ready = info.canRequestAds !== false;
  } catch (e) { log('falha ao iniciar', e?.message); ready = false; }
  loadRewarded();
  loadInterstitial();
}

// Quanto cada anúncio rendeu (estimativa do AdMob, na hora da exibição) e os cliques em anúncio.
// atual: onde no jogo o anúncio foi aberto.
let atual = '';
function ouvirReceita() {
  for (const [tipo, pre] of [['premiado', 'onRewardedVideoAd'], ['tela_cheia', 'interstitialAd']]) {
    AdMob.addListener(`${pre}Impression`, (d) => {
      const value = (d?.valueMicros || 0) / 1e6;
      track('ad_revenue', { tipo, onde: atual, value, currency: d?.currencyCode || 'USD', precisao: d?.precision });
    });
  }
  AdMob.addListener('onRewardedVideoAdClicked', () => track('anuncio_clique', { tipo: 'premiado', onde: atual }));
}
// abriu (ou não) e fechou: tipo, lugar, quanto tempo ficou na tela e se ganhou a recompensa
function medirAnuncio(tipo, onde, eventoAbriu) {
  atual = onde;
  const t0 = Date.now(); let abriu = 0;
  const off = once(eventoAbriu, () => { abriu = Date.now(); track('ad_show', { tipo, onde, espera_ms: abriu - t0 }); });
  return (ganhou) => {
    off();
    if (abriu) track('ad_close', { tipo, onde, seconds: Math.round((Date.now() - abriu) / 1000), ganhou });
    else track('ad_show_fail', { tipo, onde });
  };
}

// Existe um vídeo de reviver pronto? (no site, sempre: é o anúncio simulado)
export const rewardedAvailable = () => (PORTAL ? temAnuncio() : native ? rewardedLoaded : !!CONFIG.adsDemo);
export const interstitialsOn = () => (PORTAL ? temAnuncio() : native ? ready : !!CONFIG.adsDemo);

function once(event, fn, plugin = AdMob) {
  // addListener pode devolver o "handle" direto ou uma Promise dele, conforme a versão do plugin.
  let h, removed = false;
  const take = (x) => { h = x; if (removed) h?.remove?.(); };
  const r = plugin.addListener(event, (d) => fn(d));
  if (r && typeof r.then === 'function') r.then(take, () => {}); else take(r);
  return () => { removed = true; h?.remove?.(); };
}

// Rede de segurança para o jogo nunca ficar preso esperando um anúncio:
// se ele não abrir em 8 s, ou se o app voltar à tela e o aviso de "fechou" não chegar, segue o jogo.
function watchdog(showedEvent, finish) {
  let shown = false, back = 0;
  const offShowed = once(showedEvent, () => { shown = true; clearTimeout(t0); });
  const t0 = setTimeout(() => { if (!shown) { log('anúncio não abriu, seguindo'); finish(); } }, 8000);
  const onVis = () => {
    if (document.hidden || !shown) return;
    clearTimeout(back);
    back = setTimeout(() => { log('anúncio fechou sem aviso, seguindo'); finish(); }, 2500);
  };
  document.addEventListener('visibilitychange', onVis);
  const offResume = Cap.Plugins.App ? once('resume', onVis, Cap.Plugins.App) : () => {};
  return () => { clearTimeout(t0); clearTimeout(back); offShowed(); offResume(); document.removeEventListener('visibilitychange', onVis); };
}

// Mostra o vídeo com recompensa. Resolve true se a pessoa ganhou a recompensa (assistiu até o fim).
export function showRewarded(fakeAd, onde) {
  if (PORTAL) return anuncio('rewarded');
  if (!native) return fakeAd(3, t('Vídeo com recompensa: reviver')).then(() => true);
  if (!rewardedLoaded) return Promise.resolve(false);
  rewardedLoaded = false;
  return new Promise((resolve) => {
    let earned = false, done = false;
    const offs = [], fechou = medirAnuncio('premiado', onde, 'onRewardedVideoAdShowed');
    const finish = () => { if (done) return; done = true; offs.forEach((o) => o()); fechou(earned); resolve(earned); loadRewarded(); };
    offs.push(once('onRewardedVideoAdReward', () => { earned = true; }));
    offs.push(once('onRewardedVideoAdDismissed', finish));
    offs.push(once('onRewardedVideoAdFailedToShow', finish));
    offs.push(watchdog('onRewardedVideoAdShowed', finish));
    AdMob.showRewardVideoAd().then(() => { earned = true; }, finish);
  });
}

// Intersticial entre partidas. Sempre resolve (mostrando ou não).
export function showInterstitial(fakeAd) {
  if (PORTAL) return anuncio('midgame');
  if (!native) return fakeAd(2, t('Intersticial entre partidas'));
  if (!interstitialLoaded) { if (!falhas.tela) loadInterstitial(); return Promise.resolve(); }
  interstitialLoaded = false;
  return new Promise((resolve) => {
    let done = false;
    const offs = [], fechou = medirAnuncio('tela_cheia', 'entre_partidas', 'interstitialAdShowed');
    // o próximo só é buscado na próxima batida (ou daqui a 20 s, se a pessoa ficou no menu): quem fecha o
    // anúncio costuma começar outra partida logo em seguida
    const finish = () => {
      if (done) return; done = true; offs.forEach((o) => o()); fechou(); resolve();
      telaPendente = true;
      setTimeout(() => { if (telaPendente && !emPartida) { telaPendente = false; loadInterstitial(); } }, 20000);
    };
    offs.push(once('interstitialAdDismissed', finish));
    offs.push(once('interstitialAdFailedToShow', finish));
    offs.push(watchdog('interstitialAdShowed', finish));
    AdMob.showInterstitial().catch(finish);
  });
}

// Botão "Privacidade dos anúncios" (obrigatório quando o UMP diz que é preciso oferecer a opção).
export async function privacyOptionsRequired() {
  if (!native || !AdMob) return false;
  try { const i = await AdMob.requestConsentInfo(); return i.privacyOptionsRequirementStatus === 'REQUIRED'; }
  catch { return false; }
}
export function showPrivacyOptions() { return AdMob?.showPrivacyOptionsForm().catch(() => {}); }
