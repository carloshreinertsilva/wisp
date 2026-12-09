// Estatísticas do jogo (Firebase Analytics, projeto "wisp-6aaad").
// No app (Android/iOS) usa o plugin nativo @capacitor-firebase/analytics; no site, o gtag.js da mesma propriedade.
// Só estatística: nada alimenta anúncios personalizados (consentimentos de anúncio sempre negados).
// Nunca pode travar o jogo: toda falha é engolida.
import { CONFIG } from '../config.js';

const Cap = window.Capacitor;
const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const FA = native ? Cap.Plugins.FirebaseAnalytics : null;
const params = new URLSearchParams(location.search);
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !native;
// ?debug (testes automáticos) e o servidor local não contam; ?analytics força ligar para testar.
const off = !params.has('analytics') && (params.has('debug') || local);

let web = null; // função gtag no site
const queue = []; // eventos antes do plugin/gtag ficar pronto
let ready = false;

function clean(p) {
  const out = {};
  for (const [k, v] of Object.entries(p || {})) {
    if (v === undefined || v === null) continue;
    out[k] = typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : String(v).slice(0, 100);
  }
  return out;
}

function send(name, p) {
  try {
    if (FA) FA.logEvent({ name, params: p }).catch(() => {});
    else if (web) web('event', name, p);
  } catch { /* nunca para o jogo */ }
}

export function initAnalytics(userProps = {}) {
  if (off) return;
  try {
    if (FA) {
      for (const type of ['AD_STORAGE', 'AD_USER_DATA', 'AD_PERSONALIZATION']) FA.setConsent({ type, status: 'DENIED' }).catch(() => {});
      FA.setConsent({ type: 'ANALYTICS_STORAGE', status: 'GRANTED' }).catch(() => {});
      FA.setEnabled({ enabled: true }).catch(() => {});
      for (const [key, value] of Object.entries(userProps)) FA.setUserProperty({ key, value: String(value) }).catch(() => {});
    } else if (!native) {
      const id = CONFIG.firebase?.measurementId;
      if (!id) return;
      window.dataLayer = window.dataLayer || [];
      web = function gtag() { window.dataLayer.push(arguments); };
      web('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
      web('js', new Date());
      web('config', id, { send_page_view: true, allow_google_signals: false, allow_ad_personalization_signals: false });
      web('set', 'user_properties', userProps);
      const s = document.createElement('script');
      s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
      document.head.appendChild(s);
    }
    ready = true;
    while (queue.length) { const [n, p] = queue.shift(); send(n, p); }
  } catch { /* nunca para o jogo */ }
}

// Evento do jogo. Nomes em snake_case (limite do Firebase: 40 caracteres; até 25 parâmetros).
export function track(name, p) {
  if (off) return;
  const c = clean(p);
  if (!ready) { if (queue.length < 50) queue.push([name, c]); return; }
  send(name, c);
}

// Tela atual (menu, resultado, ranking...), para ver por onde as pessoas andam.
let lastScreen = null;
export function screen(name) {
  if (off || !name || name === lastScreen) return;
  lastScreen = name;
  try {
    if (FA) FA.setCurrentScreen({ screenName: name, screenClassOverride: name }).catch(() => {});
    else track('screen_view', { screen_name: name });
  } catch { /* nunca para o jogo */ }
}
