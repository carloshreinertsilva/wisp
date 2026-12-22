// Estatísticas do jogo (Firebase Analytics, projeto "wisp-6aaad").
// No app (Android/iOS) usa o plugin nativo @capacitor-firebase/analytics; no site, o gtag.js da mesma propriedade.
// Nada alimenta anúncios personalizados (AD_PERSONALIZATION sempre negado). No Android, onde a lei não exige
// consentimento, o Google Ads pode medir qual campanha trouxe cada instalação (ver medirCampanhas).
// A lista de eventos e o que cada um responde: docs/estatisticas.md
// Nunca pode travar o jogo: toda falha é engolida.
import { CONFIG } from '../config.js';
import { PORTAL } from './portal.js';

const Cap = window.Capacitor;
const native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
const FA = native ? Cap.Plugins.FirebaseAnalytics : null;
const params = new URLSearchParams(location.search);
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) && !native;
// ?debug (testes automáticos) e o servidor local não contam; ?analytics força ligar para testar.
const off = !!PORTAL || !params.has('analytics') && (params.has('debug') || local);

let web = null; // função gtag no site
const queue = []; // eventos antes do plugin/gtag ficar pronto
let ready = false;

// Parâmetros que são categorias nos relatórios: vão como texto, porque o GA4 mostra "(not set)"
// numa dimensão personalizada que recebe número. Medidas (distance, seconds, value...) continuam números.
const DIMS = new Set(['cave', 'phase', 'attempt', 'session_play', 'revives', 'revives_left', 'record', 'n', 'today_n', 'pos', 'dias', 'primeira']);

function clean(p) {
  const out = {};
  for (const [k, v] of Object.entries(p || {})) {
    if (v === undefined || v === null) continue;
    out[k] = typeof v === 'boolean' ? (v ? '1' : '0') : typeof v === 'number' ? (DIMS.has(k) ? String(v) : v) : String(v).slice(0, 100);
  }
  return out;
}

function send(name, p) {
  try {
    if (FA) FA.logEvent({ name, params: p }).catch(() => {});
    else if (web) web('event', name, p);
  } catch { /* nunca para o jogo */ }
}

const MEDIR_KEY = 'fdd:medir';
function aplicarMedicao(sim) {
  for (const type of ['AD_STORAGE', 'AD_USER_DATA']) FA.setConsent({ type, status: sim ? 'GRANTED' : 'DENIED' }).catch(() => {});
}
// Deixa o Google Ads saber que uma instalação veio de um anúncio nosso e se ela virou jogador.
// Só no Android e só onde a mensagem de consentimento do Google diz que não é preciso pedir (fora do
// Espaço Econômico Europeu, Reino Unido e Suíça). No iPhone isso seria rastreamento, então fica negado.
export function medirCampanhas(sim) {
  if (off || !FA || Cap.getPlatform() !== 'android') return;
  localStorage.setItem(MEDIR_KEY, sim ? '1' : '0');
  try { aplicarMedicao(sim); } catch { /* nunca para o jogo */ }
}

// Propriedades do jogador (para separar os relatórios: novo ou antigo, com lembrete ou sem...).
export function setProps(props) {
  if (off || !ready) return;
  try {
    if (FA) for (const [key, value] of Object.entries(props)) FA.setUserProperty({ key, value: String(value) }).catch(() => {});
    else if (web) web('set', 'user_properties', props);
  } catch { /* nunca para o jogo */ }
}

// Aparelho da equipe: marcado à mão (7 toques no título "Como jogar"), sai das contas do painel pela propriedade
// `equipe`. Guarda 'sim' ou 'nao'; quem nunca mexeu não manda nada.
const EQUIPE_KEY = 'fdd:equipe';
export const daEquipe = () => localStorage.getItem(EQUIPE_KEY) === 'sim';
export function trocarEquipe() {
  const equipe = daEquipe() ? 'nao' : 'sim';
  localStorage.setItem(EQUIPE_KEY, equipe);
  setProps({ equipe });
  return equipe === 'sim';
}

export function initAnalytics(userProps = {}) {
  if (off) return;
  try {
    if (FA) {
      FA.setConsent({ type: 'AD_PERSONALIZATION', status: 'DENIED' }).catch(() => {});
      aplicarMedicao(localStorage.getItem(MEDIR_KEY) === '1');   // a resposta da última abertura, até a desta chegar
      FA.setConsent({ type: 'ANALYTICS_STORAGE', status: 'GRANTED' }).catch(() => {});
      FA.setEnabled({ enabled: true }).catch(() => {});
    } else if (!native) {
      const id = CONFIG.firebase?.measurementId;
      if (!id) return;
      window.dataLayer = window.dataLayer || [];
      web = function gtag() { window.dataLayer.push(arguments); };
      web('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
      web('js', new Date());
      web('config', id, { send_page_view: true, allow_google_signals: false, allow_ad_personalization_signals: false });
      const s = document.createElement('script');
      s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
      document.head.appendChild(s);
    }
    ready = true;
    const equipe = localStorage.getItem(EQUIPE_KEY);
    setProps(equipe ? { ...userProps, equipe } : userProps);
    while (queue.length) { const [n, p] = queue.shift(); send(n, p); }
  } catch { /* nunca para o jogo */ }
}

// Evento do jogo. Nomes em snake_case (limite do Firebase: 40 caracteres; até 25 parâmetros).
export function track(name, p) {
  const c = clean(p);
  if (params.has('debug')) (window.__eventos = window.__eventos || []).push([name, c]);   // testes automáticos
  if (off) return;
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
