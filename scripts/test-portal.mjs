// Testa a versão CrazyGames (dist/crazygames) dentro de um iframe de outra origem, como no portal, com um SDK de mentira.
//   node scripts/build-crazygames.mjs   e   node scripts/test-portal.mjs [pasta para as capturas]
//   CHROME=caminho do Edge: roda nele. SDK=real: usa o SDK de verdade (precisa de internet).
import { spawn } from 'node:child_process'; import { createServer } from 'node:http'; import { writeFileSync, readFileSync } from 'node:fs'; import { join, extname } from 'node:path';
import assert from 'node:assert/strict'; import { criarPerfil, vigiar, fechar } from './navegador-teste.mjs';
// as três partes (telas, casos difíceis, anúncios) não dependem uma da outra: rodam ao mesmo tempo
const parte = Number(process.env.PARTE || 0);
if (!parte) {
  const r = await Promise.all((process.env.SDK === 'real' ? [1] : [1, 2, 3]).map((n) => new Promise((ok) => spawn(process.execPath, process.argv.slice(1), { stdio: 'inherit', env: { ...process.env, PARTE: n } }).on('exit', ok))));
  process.exit(r.some(Boolean) ? 1 : 0);
}
const SITE = 5200 + parte, CDP = 9400 + parte;
const pasta = process.argv[2], real = process.env.SDK === 'real';
const TIPO = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp', '.ttf': 'font/ttf' };
const FALSO = (o) => `(() => { const L = window.__sdk = []; let ouv; const S = { muteAudio: false };
  window.__mudo = (v) => { S.muteAudio = v; ouv(S); };
  window.CrazyGames = { SDK: { init: async () => { L.push('init'); ${o.falha ? "throw new Error('falhou');" : ''} },
    user: { systemInfo: { locale: ${JSON.stringify(o.locale ?? 'en-US')} } },
    ad: { hasAdblock: async () => ${!!o.bloqueio}, requestAd: (t, c) => { L.push('ad:' + t); setTimeout(() => { if (window.__adErro) return c.adError({ code: window.__adErro }); c.adStarted(); setTimeout(c.adFinished, 300); }, 100); } },
    game: { settings: S, addSettingsChangeListener: (f) => { ouv = f; }, gameplayStart: () => L.push('play'), gameplayStop: () => L.push('stop'), loadingStart: () => L.push('load'), loadingStop: () => L.push('loaded') } } }; })();`;
let opc = {};
const servidor = createServer((q, r) => {
  const p = new URL(q.url, 'http://x').pathname; r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Cache-Control', 'no-store');
  if (p === '/portal') { r.setHeader('Content-Type', 'text/html'); return r.end(`<body style="margin:0;background:#111"><iframe ${opc.sandbox ? 'sandbox="allow-scripts"' : ''} allow="autoplay" style="border:0;width:100vw;height:100vh;display:block" src="http://localhost:${SITE}/pacote/jogo/index.html"></iframe>`); }
  try {
    let b = readFileSync(join('dist/crazygames', p.replace('/pacote/jogo/', ''))); r.setHeader('Content-Type', TIPO[extname(p)] || 'application/octet-stream');
    if (p.endsWith('index.html') && !real) b = String(b).replace('<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>', `<script>${FALSO(opc)}</script>`);
    if (p.endsWith('config.js') && opc.anuncios) b = String(b).replace('"anuncios": false', '"anuncios": true');
    r.end(b);
  } catch { r.statusCode = 404; r.end(); }
}).listen(SITE);
// sobrou navegador de uma rodada interrompida? melhor parar do que testar com os dados dele
assert.equal(await fetch(`http://127.0.0.1:${CDP}/json/version`).then(() => 'ocupada', () => 'livre'), 'livre', `porta ${CDP}: feche o navegador do teste anterior`);
const perfil = criarPerfil('wisp-portal-'); vigiar(perfil);
spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${CDP}`, `--user-data-dir=${perfil}`, '--no-first-run', '--mute-audio', '--disable-site-isolation-trials', '--disable-features=IsolateOrigins,site-per-process', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let alvo; for (let i = 0; i < 60 && !alvo; i++) { try { alvo = await (await fetch(`http://127.0.0.1:${CDP}/json/new?about:blank`, { method: 'PUT' })).json(); } catch { await sleep(200); } }
const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let seq = 0, ctx = null, pedidos = [], erros = []; const pend = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { pend.get(m.id)(m); pend.delete(m.id); return; }
  if (m.method === 'Runtime.executionContextCreated') { const c = m.params.context; if (c.auxData?.isDefault && (c.origin.includes(`localhost:${SITE}`) || (opc.sandbox && !c.origin.includes('127.0.0.1')))) ctx = c.id; }
  if (m.method === 'Network.requestWillBeSent') pedidos.push(m.params.request.url);
  if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
};
const cmd = (method, params = {}) => new Promise((r) => { pend.set(++seq, r); ws.send(JSON.stringify({ id: seq, method, params })); });
const js = async (expression) => { const x = await cmd('Runtime.evaluate', { expression, contextId: ctx, awaitPromise: true, returnByValue: true }); if (x.error) throw new Error(x.error.message); const r = x.result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
const ate = async (e, ms = 15000) => { const t = Date.now(); for (;;) { try { if (await js(e)) return; } catch (x) { if (Date.now() - t > ms) throw x; } if (Date.now() - t > ms) throw new Error('tempo esgotado: ' + e); await sleep(40); } };
const foto = async (n) => { if (pasta) writeFileSync(join(pasta, n + '.png'), Buffer.from((await cmd('Page.captureScreenshot')).result.data, 'base64')); };
const tamanho = (width, height, mobile = false) => cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
const mouse = (type, x = 400, y = 200) => cmd('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
const tecla = async (type, code = 'Space') => cmd('Input.dispatchKeyEvent', { type, code, key: ' ', windowsVirtualKeyCode: 32 });
const abrir = async (o = {}) => { opc = o; ctx = null; pedidos = []; erros = []; const t = Date.now(); await cmd('Page.navigate', { url: `http://127.0.0.1:${SITE}/portal` }); await sleep(300); await ate(`!!document.getElementById('start') && !document.getElementById('loading')`); return Date.now() - t; };
const visivel = (s) => js(`(() => { const e = document.querySelector(${JSON.stringify(s)}); return !!e && e.getClientRects().length > 0; })()`);
const sdk = () => js('window.__sdk.join()');
const morrer = async () => { await ate(`document.querySelector('#over.on, #cont.on')`); };
try {
  await cmd('Page.enable'); await cmd('Runtime.enable'); await cmd('Network.enable');
  await cmd('Emulation.setFocusEmulationEnabled', { enabled: true });
  await tamanho(907, 510);
  if (parte === 1) {

  // 1. jogador novo: cai direto na partida; mouse; sem nada proibido na tela
  const ms = await abrir(); console.log((await js('navigator.userAgent')).match(/Edg|Chrome/g).at(-1), 'carga até jogar:', ms, 'ms'); assert.ok(ms < 20000);
  assert.equal(await js(`document.querySelector('.screen.on')?.id ?? 'jogo'`), 'jogo'); await foto('1-primeira-vez-907x510');
  if (!real) assert.equal(await sdk(), 'init,load,loaded');
  await mouse('mousePressed'); await sleep(200); if (!real) assert.equal(await sdk(), 'init,load,loaded,play');
  await morrer(); await mouse('mouseReleased'); if (!real) assert.equal(await sdk(), 'init,load,loaded,play,stop');
  await sleep(1200); await foto('2-resultado-907x510');
  assert.equal(await js(`document.querySelector('.screen.on').id`), 'over');
  for (const s of ['#reviveRow', '#doubleRow', '#shareBtn', '#convite', '#lembra', '#over [data-go=rank]']) assert.equal(await visivel(s), false, s);
  // teclado: espaço joga de novo, sem anúncio
  await tecla('keyDown'); await tecla('keyUp'); await ate(`!document.querySelector('.screen.on')`);
  await tecla('keyDown'); await sleep(300); await tecla('keyUp'); if (!real) assert.equal((await sdk()).split(',').filter((x) => x === 'play').length, 2);
  await morrer(); await js(`document.getElementById('menuBtn').click()`); await ate(`document.querySelector('#start.on')`);
  for (const s of ['#maisBtn', '#semAdsMenu', '#start [data-go=rank]', '#adPrivacy']) assert.equal(await visivel(s), false, s);
  assert.equal(await js(`document.querySelectorAll('a[href]').length`), 0, 'nenhum link');
  for (const [w, h] of [[800, 450], [821, 462], [907, 510], [1077, 606], [1216, 684], [1280, 720], [1920, 1080]]) {
    await tamanho(w, h); await sleep(250);
    for (const [tela, abre] of [['menu', ''], ['stats', 'stats'], ['loja', 'skinsScr'], ['ajuda', 'help']]) {
      if (abre) await js(`document.querySelector('#start [data-go=${abre}]').click()`);
      await sleep(80); if (pasta && (abre === '' || w === 800 || w === 1077)) await foto(`3-${tela}-${w}x${h}`);
      const ruim = await js(`[...document.querySelectorAll('.screen.on *')].filter((e) => e.getClientRects().length && [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim())).filter((e) => { const r = e.getBoundingClientRect(); return parseFloat(getComputedStyle(e).fontSize) < 11 || (!e.closest('.card') && (r.top < -1 || r.bottom > innerHeight + 1)); }).map((e) => e.id + '|' + e.className + '|' + e.textContent.slice(0, 20) + '|' + getComputedStyle(e).fontSize)`);
      assert.deepEqual(ruim, [], `${tela} ${w}x${h}`);
      if (abre) await js(`document.querySelector('.screen.on [data-back]').click()`);
    }
  }
  assert.equal(await js(`document.querySelectorAll('#skins .season').length`), 0);
  // rede: só o pacote, o SDK e a leitura dos filhotes
  const fora = [...new Set(pedidos.filter((u) => !/^(data|blob):|127\.0\.0\.1:|localhost:|(\.|\/)crazygames\.com/.test(u)).map((u) => u.split('?')[0]))]; console.log('fora do pacote:', fora);
  if (!real) assert.deepEqual(fora.filter((u) => !u.endsWith('/rpc/ghost_sample')), []);
  assert.deepEqual(erros, []);
  }
  if (parte === 2) {
    // 2. idiomas, SDK que falha e navegador que bloqueia o armazenamento
    const jogarBtn = `document.querySelector('#playBtn span').textContent`;
    await abrir({ locale: 'pt-BR' }); assert.equal(await js(jogarBtn), 'JOGAR');
    await abrir({ locale: 'de-DE' }); assert.equal(await js(jogarBtn), 'PLAY');
    await abrir({ falha: true }); assert.equal(await js(jogarBtn), 'PLAY'); await mouse('mousePressed'); await morrer(); await mouse('mouseReleased');
    await abrir({ sandbox: true }); await mouse('mousePressed'); await morrer(); await mouse('mouseReleased'); assert.deepEqual(erros, []);
  }
  if (parte === 3) {
    // 3. pronto para a Full Launch: anúncios pelo SDK
    await abrir({ anuncios: true, bloqueio: true }); await tecla('keyDown'); await sleep(200); await tecla('keyUp'); await tecla('keyDown'); await morrer(); await tecla('keyUp'); assert.equal(await js(`document.querySelector('.screen.on').id`), 'over', 'com bloqueador não há oferta');
    await abrir({ anuncios: true }); await tecla('keyDown'); await sleep(200); await tecla('keyUp'); await tecla('keyDown'); await morrer(); await tecla('keyUp');
    assert.equal(await js(`document.querySelector('.screen.on').id`), 'cont'); await foto('4-reviver');
    await js(`window.__adErro = 'unfilled'; document.getElementById('contBtn').click()`); await ate(`document.querySelector('#over.on')`);
    assert.ok(!(await sdk()).endsWith('play'), 'sem anúncio não há recompensa');
    await js(`window.__adErro = ''; document.getElementById('reviveBtn').click()`); await ate(`window.__sdk.at(-1) === 'play'`); await morrer();
    await js(`(document.querySelector('#cont.on') ? document.getElementById('contNo') : document.getElementById('menuBtn')).click()`); await ate(`document.querySelector('#over.on')`);
    const n = (await sdk()).split('ad:').length; await js(`document.getElementById('menuBtn').click()`); await ate(`document.querySelector('#start.on')`); assert.equal((await sdk()).split('ad:').length, n, 'menu nunca abre anúncio');
    await js(`document.getElementById('playBtn').click()`); await tecla('keyDown'); await morrer(); await tecla('keyUp');
    await js(`document.querySelector('#cont.on') && document.getElementById('contNo').click()`); await ate(`document.querySelector('#over.on')`);
    await js(`document.getElementById('againBtn').click()`); await ate(`window.__sdk.includes('ad:midgame')`); await ate(`!document.querySelector('.screen.on')`);
    await js('__mudo(true)'); assert.deepEqual(erros, []);
  }
  console.log(`parte ${parte} ok`);
} finally { ws.close(); servidor.close(); fechar(perfil); }
