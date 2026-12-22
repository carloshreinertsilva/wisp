// Joga de verdade no Chrome sem janela e confere os eventos, os lembretes e os anúncios simulados do app.
//   python -m http.server 5173   e   node scripts/test-medidas.mjs [captura.png]
import { spawn } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const prof = join(tmpdir(), 'wisp-medidas'); rmSync(prof, { recursive: true, force: true });
const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=9341', `--user-data-dir=${prof}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let alvo; for (let i = 0; i < 60 && !alvo; i++) { try { alvo = await (await fetch('http://127.0.0.1:9341/json/new?about:blank', { method: 'PUT' })).json(); } catch { await sleep(200); } }
const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)?.(m); pend.delete(m.id); } });
const cmd = (method, params = {}) => new Promise((r) => { const id = ++seq; pend.set(id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (expression) => { const r = (await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
const ate = async (e, ms = 40000) => { const t = Date.now(); while (!(await js(e))) { if (Date.now() - t > ms) throw new Error('tempo esgotado: ' + e); await sleep(50); } };
const nomes = () => js(`(window.__eventos || []).map((e) => e[0])`);
const evs = (n) => js(`(window.__eventos || []).filter((e) => e[0] === '${n}').map((e) => e[1])`);
try {
  await cmd('Page.enable'); await cmd('Emulation.setDeviceMetricsOverride', { width: 400, height: 860, deviceScaleFactor: 2, mobile: true });
  // imita o app: plugins nativos de anúncio e de notificação (nada real é chamado)
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__ln = { agenda: [], l: {} }; const O = {};
    const fire = (n, d) => (O[n] || []).forEach((f) => f(d));
    const ouvir = (n, f) => { (O[n] ||= []).push(f); return { remove() { O[n] = O[n].filter((x) => x !== f); } }; };
    const anuncio = (pre, recompensa) => { setTimeout(() => { fire(pre + 'Showed', {}); fire(pre + 'Impression', { valueMicros: 5600, currencyCode: 'USD', precision: 'ESTIMATED' }); }, 50);
      setTimeout(() => { if (recompensa) fire('onRewardedVideoAdReward', {}); fire(pre + 'Dismissed', {}); }, 1200); };
    window.__fb = []; const ok = (v) => Promise.resolve(v);
    window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {
      AdMob: { requestConsentInfo: () => ok({ status: 'NOT_REQUIRED', canRequestAds: true }), initialize: () => ok(), addListener: ouvir,
        prepareRewardVideoAd: () => ok(), prepareInterstitial: () => (window.__semTela = (window.__semTela || 0) + 1) === 1 ? Promise.reject(Object.assign(new Error('No fill.'), { code: '3' })) : ok(), showRewardVideoAd: () => { anuncio('onRewardedVideoAd', true); return new Promise(() => {}); }, showInterstitial: () => { anuncio('interstitialAd'); return ok(); } },
      FirebaseAnalytics: new Proxy({}, { get: (_, k) => (a) => { window.__fb.push([k, a]); return ok(); } }),
      LocalNotifications: { requestPermissions: () => ok({ display: 'granted' }), createChannel: () => ok(), cancel: () => ok(), schedule: (a) => { window.__ln.agenda = a.notifications; return ok(); }, addListener: ouvir },
    } };
    window.__fire = fire;` });
  const url = 'http://localhost:5173/?debug&bots=40&lang=pt';
  await cmd('Page.navigate', { url });
  await ate(`window.__fdd && __fdd.state === 'ready' && document.getElementById('loading')?.classList.contains('done') !== false`);
  await sleep(800);
  let n = await nomes();
  assert(n.includes('abertura'), 'abertura'); assert.equal((await evs('abertura'))[0].primeira, '1');
  // três partidas: bate logo depois de sair; a 1ª passa de fase com o piloto
  for (let i = 0; i < 3; i++) {
    await js(`document.getElementById('${i ? 'againBtn' : 'playBtn'}').click()`);
    await ate(`__fdd.state === 'armed'`);
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }))`);
    await ate(`__fdd.state === 'playing'`);
    if (!i) await js(`__fdd.advance(1500, (p, inp) => { p.inv = 5; const c = __fdd.cave; inp.down = p.y + p.vy * 8 > (c.topAt(p.x + 40) + c.botAt(p.x + 40)) / 2; }); __fdd.player.inv = 0; 1`);
    await js(`__fdd.input.down = false; 1`); await ate(`__fdd.state === 'dead'`); await ate(`document.querySelector('#cont.on, #over.on')`);
    if (!i) { await js(`document.getElementById('contBtn').click()`); await ate(`__fdd.state === 'playing'`); await js(`__fdd.player.inv = 0; 1`); await ate(`__fdd.state === 'dead'`); await ate(`document.querySelector('#cont.on')`); }
    if (await js(`!!document.querySelector('#cont.on')`)) await js(`document.getElementById('contNo').click()`);
    await ate(`document.querySelector('#over.on')`); await sleep(300);
    if (i < 2) assert.equal(await js(`document.getElementById('lembra').hidden`), true, 'cedo demais para perguntar');
  }
  assert.equal(await js(`document.getElementById('lembra').hidden`), false, 'pergunta na 3ª partida');
  if (process.argv[2]) { await sleep(1200); writeFileSync(process.argv[2], Buffer.from((await cmd('Page.captureScreenshot')).result.data, 'base64')); }
  await js(`document.getElementById('lembraSim').click()`); await sleep(400);
  const ag = await js(`__ln.agenda.map((l) => [l.extra.tipo, l.title, l.channelId, String(l.schedule.at)])`);
  assert.equal(ag.length, 3); console.log(ag);
  await js(`document.getElementById('menuBtn').click()`); await ate(`document.querySelector('#start.on')`); await sleep(300);
  await js(`document.querySelector('[data-go=skinsScr]').click(); document.querySelector('[data-tab=trails]').click(); document.querySelector('#skinsScr [data-back]').click(); document.querySelector('[data-go=help]').click(); 1`);
  assert.equal(await js(`document.getElementById('lembraBtn').textContent`), 'Lembretes: ligados');
  // aparelho da equipe: 7 toques de verdade no título da ajuda ligam, mais 7 desligam; 6 não fazem nada
  await sleep(500); await cmd('Emulation.setTouchEmulationEnabled', { enabled: true });
  const [tx, ty] = await js(`(() => { const r = document.getElementById('helpTitulo').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const tocar = async (v) => { for (let i = 0; i < v; i++) { await cmd('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tx, y: ty }] }); await cmd('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(80); } };
  const marca = () => js(`localStorage.getItem('fdd:equipe')`);   // com ?debug nada é enviado: o envio é conferido no fim, com ?analytics
  await tocar(6); assert.equal(await marca(), null, '6 toques não marcam'); await sleep(1100);
  await tocar(7); assert.equal(await marca(), 'sim', '7 toques marcam');
  assert.equal(await js(`document.getElementById('toast').textContent`), 'Aparelho da equipe: ligado');
  if (process.argv[3]) { await sleep(300); writeFileSync(process.argv[3], Buffer.from((await cmd('Page.captureScreenshot')).result.data, 'base64')); }
  await sleep(1100); await tocar(7); assert.equal(await marca(), 'nao', 'mais 7 desmarcam');
  await sleep(1100); await tocar(7);
  await cmd('Emulation.setTouchEmulationEnabled', { enabled: false });
  await js(`Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); 1`);
  n = await nomes();
  for (const e of ['primeira_partida', 'run_start', 'phase_reach', 'crash', 'ad_offer', 'ad_show', 'ad_revenue', 'ad_close', 'revive_ad', 'run_end', 'jogou_3', 'lembretes_pergunta', 'lembretes', 'clique', 'tempo', 'shop_view'.replace('shop_view', 'clique')]) assert(n.includes(e), 'faltou ' + e);
  assert.equal(n.filter((e) => e === 'primeira_partida').length, 1);
  console.log('receita', (await evs('ad_revenue'))[0], 'tempo', (await evs('tempo'))[0], 'fim', (await evs('run_end'))[0]);
  console.log('cliques', (await evs('clique')).map((c) => `${c.tela}/${c.botao}`).join(' '));
  assert((await evs('ad_close')).every((a) => a.ganhou === '1'));
  // o primeiro intersticial não carrega (sem anúncio, código 3): conta uma vez, com o motivo
  assert.deepEqual(await evs('ad_load_fail'), [{ tipo: 'tela_cheia', formato: 'intersticial', codigo: '3', motivo: 'No fill.' }]); assert.deepEqual(await evs('erro_js'), []);
  // dia seguinte: o lembrete chegou; tocado ou ignorado
  for (const toca of [true, false]) {
    await js(`(() => { const l = JSON.parse(localStorage.getItem('fdd:lembretes')); l.agenda = [{ tipo: 'amanha', quando: Date.now() - 1000 }]; localStorage.setItem('fdd:lembretes', JSON.stringify(l)); localStorage.setItem('fdd:inicio', '2026-01-01'); localStorage.removeItem('fdd:voltou'); })()`);
    await cmd('Page.navigate', { url }); await sleep(500); await ate(`window.__fdd && __fdd.state === 'ready'`);
    if (toca) await js(`__fire('localNotificationActionPerformed', { notification: { extra: { tipo: 'amanha' } } })`);
    await sleep(3600);
    assert.equal((await evs('lembrete_aberto')).length, toca ? 1 : 0); assert.equal((await evs('lembrete_ignorado')).length, toca ? 0 : 1);
    assert.equal((await evs('voltou')).length, 1);
  }
  // a marca vai para o Analytics em toda abertura (o plugin daqui é de mentira: nada sai do computador)
  for (const marcado of ['sim', null]) {
    await js(marcado ? `localStorage.setItem('fdd:equipe', '${marcado}')` : `localStorage.removeItem('fdd:equipe')`);
    await cmd('Page.navigate', { url: url + '&analytics' }); await sleep(500); await ate(`window.__fdd && __fdd.state === 'ready'`);
    assert.deepEqual(await js(`__fb.filter(([k, a]) => k === 'setUserProperty' && a.key === 'equipe').map(([, a]) => a.value)`), marcado ? ['sim'] : [], 'propriedade equipe na abertura');
  }
  console.log('eventos vistos:', [...new Set(n)].join(', '));
  console.log('medidas: tudo certo');
} catch (e) { console.error('FALHOU', e, await nomes().catch(() => 0)); process.exitCode = 1; } finally { ws.close(); chrome.kill(); }
