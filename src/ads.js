// Anúncios: no app (Android/iOS) usa o Google AdMob; no site continua com as telas simuladas.
// O plugin nativo chega pelo Capacitor (window.Capacitor.Plugins.AdMob), sem bundler.
import { CONFIG } from '../config.js';
import { t } from './i18n.js';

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

async function loadRewarded() {
  if (!ready || !ids?.rewarded) return;
  try { await AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting: testing }); rewardedLoaded = true; log('reward pronto'); }
  catch (e) { rewardedLoaded = false; log('reward não carregou', e?.message); }
}
async function loadInterstitial() {
  if (!ready || !ids?.interstitial) return;
  try { await AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: testing }); interstitialLoaded = true; }
  catch (e) { interstitialLoaded = false; log('intersticial não carregou', e?.message); }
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
  try {
    if (platform === 'ios') {
      const t = await AdMob.trackingAuthorizationStatus();
      if (t.status === 'notDetermined') await AdMob.requestTrackingAuthorization();
    }
    // O jogo é Livre na loja: a política do Google Play só permite anúncios adequados a essa
    // classificação (PG no AdMob). Só subir depois de mudar a classificação do app.
    await AdMob.initialize({ initializeForTesting: testing, maxAdContentRating: 'ParentalGuidance' });
    ready = info.canRequestAds !== false;
  } catch (e) { log('falha ao iniciar', e?.message); ready = false; }
  loadRewarded();
  loadInterstitial();
}

// Existe um vídeo de reviver pronto? (no site, sempre: é o anúncio simulado)
export const rewardedAvailable = () => (native ? rewardedLoaded : !!CONFIG.adsDemo);
export const interstitialsOn = () => (native ? ready : !!CONFIG.adsDemo);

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
export function showRewarded(fakeAd) {
  if (!native) return fakeAd(3, t('Vídeo com recompensa: reviver')).then(() => true);
  if (!rewardedLoaded) return Promise.resolve(false);
  rewardedLoaded = false;
  return new Promise((resolve) => {
    let earned = false, done = false;
    const offs = [];
    const finish = () => { if (done) return; done = true; offs.forEach((o) => o()); resolve(earned); loadRewarded(); };
    offs.push(once('onRewardedVideoAdReward', () => { earned = true; }));
    offs.push(once('onRewardedVideoAdDismissed', finish));
    offs.push(once('onRewardedVideoAdFailedToShow', finish));
    offs.push(watchdog('onRewardedVideoAdShowed', finish));
    AdMob.showRewardVideoAd().then(() => { earned = true; }, finish);
  });
}

// Intersticial entre partidas. Sempre resolve (mostrando ou não).
export function showInterstitial(fakeAd) {
  if (!native) return fakeAd(2, t('Intersticial entre partidas'));
  if (!interstitialLoaded) { loadInterstitial(); return Promise.resolve(); }
  interstitialLoaded = false;
  return new Promise((resolve) => {
    let done = false;
    const offs = [];
    const finish = () => { if (done) return; done = true; offs.forEach((o) => o()); resolve(); loadInterstitial(); };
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
