// Mede a fluidez do jogo pelo protocolo de depuração do Chrome (computador ou celular por USB).
//   node scripts/medir-fps.mjs --porta 9222 --url http://localhost:5173/?debug [--cpu 6] [--dpr 1.5] [--foto prefixo]
// Celular: adb reverse tcp:5173 tcp:5173; adb forward tcp:9222 localabstract:chrome_devtools_remote
// O servidor do jogo (Supabase) fica bloqueado: a medição roda só com bots e não grava nada.
import { writeFileSync } from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const porta = arg('porta', '9222'), url = arg('url', 'http://localhost:5173/?debug'), cpu = Number(arg('cpu', 1)), foto = arg('foto', ''), dpr = Number(arg('dpr', 0));
const base = `http://127.0.0.1:${porta}`;
// no WebView de um app não dá para abrir aba nova: usa a página que já está aberta
const nova = await fetch(`${base}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json()).catch(() => null);
const alvo = nova || (await (await fetch(`${base}/json`)).json()).find((p) => p.type === 'page');
const ws = new WebSocket(alvo.webSocketDebuggerUrl.replace('localhost', '127.0.0.1'));
await new Promise((ok, ko) => { ws.onopen = ok; ws.onerror = ko; });
let n = 0; const esperando = new Map(), erros = [];
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id) { const p = esperando.get(d.id); esperando.delete(d.id); d.error ? p[1](new Error(d.error.message)) : p[0](d.result); }
  else if (d.method === 'Runtime.exceptionThrown') erros.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
};
const cdp = (method, params = {}) => new Promise((ok, ko) => { esperando.set(++n, [ok, ko]); ws.send(JSON.stringify({ id: n, method, params })); });
const js = async (expression) => {
  const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const tirar = async (nome) => { if (foto) writeFileSync(`${foto}-${nome}.png`, Buffer.from((await cdp('Page.captureScreenshot')).data, 'base64')); };

await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
await cdp('Network.setCacheDisabled', { cacheDisabled: true });
await cdp('Network.setBlockedURLs', { urls: ['*supabase.co*'] });
if (cpu > 1) {
  await cdp('Emulation.setDeviceMetricsOverride', { width: 412, height: 892, deviceScaleFactor: 2.625, mobile: true });
  await cdp('Emulation.setCPUThrottlingRate', { rate: cpu });
}
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
  if (${dpr}) Object.defineProperty(window, 'devicePixelRatio', { value: ${dpr} });
  window.__q = []; window.__longas = [];
  new PerformanceObserver((l) => { for (const e of l.getEntries()) __longas.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] });
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => raf((t) => { const a = performance.now(); f(t); __q.push([t, performance.now() - a, window.__cx ? __cx() : 0]); });
  window.__cx = () => window.__fdd ? (__fdd.cam ? __fdd.cam.camX : __fdd.state === 'playing' ? __fdd.player.x : __fdd.attract ? __fdd.attract.camX : 0) : 0;
  window.__resumo = () => {
    const q = __q, d = [], c = q.map((v) => v[1]).sort((a, b) => a - b);
    for (let i = 1; i < q.length; i++) if (q[i][0] > q[i - 1][0]) d.push(q[i][0] - q[i - 1][0]);
    const s = d.slice().sort((a, b) => a - b), p = (v, k) => +(v[Math.min(v.length - 1, Math.floor(v.length * k))] || 0).toFixed(1);
    const r = { quadros: d.length, fps: +(1000 * d.length / d.reduce((a, b) => a + b, 0)).toFixed(1), intervalo_p50: p(s, .5), p95: p(s, .95), p99: p(s, .99), max: p(s, 1),
      acima_25ms: d.filter((v) => v > 25).length, parados: __fdd.state === 'ready' ? '-' : q.filter((v, i) => i && v[2] === q[i - 1][2]).length, js_p50: p(c, .5), js_p95: p(c, .95), js_max: p(c, 1) };
    __q = []; return r;
  };` });
await cdp('Page.navigate', { url });
await js(`new Promise((ok) => { const h = setInterval(() => { if (window.__fdd && __fdd.state === 'ready' && !document.getElementById('loading')) { clearInterval(h); ok(); } }, 50); })`);
console.log('tela', await js('JSON.stringify([innerWidth, innerHeight, devicePixelRatio, document.getElementById("game").width, document.getElementById("game").height])'));
console.log('abertura', await js('__resumo()'), 'tarefas longas', JSON.stringify(await js('__longas.splice(0)')));
// pior caso: 10 líderes com nome, rastro e cor animada
await js(`__fdd.attract.ghosts.slice(0, 10).forEach((g, i) => Object.assign(g.rec, { nick: 'Líder ' + i, seasonPos: i + 1, trail: ['arco', 'fogo', 'cometa', 'estrelas', 'bolhas'][i % 5], skin: ['arco', 'aurora', 'brasa'][i % 3] })); 1`);
await js('__resumo()');
await dorme(5000); await tirar('menu');
console.log('menu', await js('__resumo()'));
await js(`document.getElementById('playBtn').click()`); await dorme(1500); await js('__resumo()');
// começa a partida, sem bater (invencível), com um piloto simples seguindo o meio do canal
await js(`__fdd.player.inv = 1e9; document.getElementById('game').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  window.__piloto = setInterval(() => { const p = __fdd.player, c = __fdd.cave, x = p.x + 90; __fdd.input.down = p.y + p.vy * 10 > (c.topAt(x) + c.botAt(x)) / 2; }, 16); 1`);
await dorme(5000); console.log('começo (0 a 5 s)', await js('__resumo()')); await tirar('comeco');
await js(`new Promise((ok) => { const h = setInterval(() => { if (__fdd.player.x > 2900) { clearInterval(h); ok(); } }, 16); })`);
await js('__resumo()');
for (const [x, nome] of [[3250, 'troca1'], [3400, 'troca2'], [3900, 'troca3']]) {
  await js(`new Promise((ok) => { const h = setInterval(() => { if (__fdd.player.x > ${x}) { clearInterval(h); ok(); } }, 16); })`);
  if (foto) await tirar(nome);
}
console.log('troca de fase', await js('__resumo()'));
await dorme(8000); console.log('fase 2', await js('__resumo()')); await tirar('fase2');
// batida, resultado e nova partida
await js(`clearInterval(__piloto); __fdd.player.inv = 0; __fdd.input.down = true; new Promise((ok) => { const h = setInterval(() => { if (__fdd.state === 'dead') { clearInterval(h); ok(); } }, 16); })`);
await js('__resumo()'); await dorme(3000); console.log('batida e resultado', await js('__resumo()')); await tirar('fim');
console.log('tarefas longas no jogo', JSON.stringify(await js('__longas')));
if (erros.length) console.log('ERROS', erros);
if (nova) await cdp('Page.close'); ws.close();
