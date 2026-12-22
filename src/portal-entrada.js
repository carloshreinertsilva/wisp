// Porta de entrada da versão CrazyGames: inicia o SDK deles e só então carrega o jogo
// (o idioma vem do SDK e é lido assim que o jogo é importado). Ver scripts/build-crazygames.mjs.
import { CONFIG } from '../config.js';

// Dentro de um iframe, com cookies de terceiros bloqueados, tocar no localStorage dá erro:
// nesse caso o progresso vale só enquanto a página estiver aberta, mas o jogo funciona.
try { localStorage.getItem('fdd:pid'); } catch {
  const m = new Map();
  Object.defineProperty(window, 'localStorage', { configurable: true, value: {
    getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); },
    removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
  } });
}

let sdk = window.CrazyGames?.SDK || null;
if (sdk) {
  try {
    await Promise.race([sdk.init(), new Promise((_, erro) => setTimeout(() => erro(new Error('SDK demorou')), 5000))]);
    sdk.game.loadingStart();
  } catch (e) { console.warn('[portal] sem SDK', e); sdk = null; }
}
let locale = '';
try { locale = sdk?.user.systemInfo?.locale || ''; } catch { /* fica o inglês */ }
window.__PORTAL = { ...CONFIG.portal, sdk, locale };
document.documentElement.classList.add('portal');
await import('./main.js');
window.focus();   // o jogador acabou de clicar em jogar na página do portal: o teclado já vale aqui
