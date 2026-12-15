// Procura engasgos numa partida longa: joga sozinho (piloto automático) até --metros, mede cada quadro
// e diz QUEM gastou o tempo nos quadros lentos (perfil de CPU do Chrome casado com o relógio dos quadros).
//   node scripts/medir-engasgos.mjs --chrome "C:/caminho/chrome.exe" --url http://localhost:8811/?debug [--cpu 4] [--metros 1200] [--saida medida.json]
//   node scripts/medir-engasgos.mjs --porta 9222 ...   (Chrome já aberto com --remote-debugging-port, ou o celular por adb forward)
// O servidor do jogo e as estatísticas ficam bloqueados: nada vai para o ranking (e ?debug já não envia).
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const tem = (n) => process.argv.includes('--' + n);
const chrome = arg('chrome', ''), url = arg('url', 'http://localhost:8811/?debug'), cpu = Number(arg('cpu', 4));
const metros = Number(arg('metros', 1200)), saida = arg('saida', ''), dprArg = Number(arg('dpr', 1.5));
let porta = arg('porta', '');
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));

let proc = null, perfil = null;
if (chrome) {
  porta = porta || '9377';
  perfil = mkdtempSync(join(tmpdir(), 'wisp-medida-'));
  proc = spawn(chrome, [`--remote-debugging-port=${porta}`, `--user-data-dir=${perfil}`, tem('janela') ? '--window-size=500,1000' : '--headless=new',
    '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-gpu', '--ignore-gpu-blocklist', 'about:blank'], { stdio: 'ignore' });
}
const base = `http://127.0.0.1:${porta}`;
// máquina ocupada com outras coisas? o Chrome medido roda com prioridade alta, para a medida não pegar o ruído dos vizinhos
const prioridade = () => { if (proc && process.platform === 'win32') spawn('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${perfil.split(/[\\/]/).pop()}*' } | ForEach-Object { (Get-Process -Id $_.ProcessId).PriorityClass = 'High' }`], { stdio: 'ignore' }); };
let alvo = null;
for (let i = 0; i < 50 && !alvo; i++) {
  alvo = await fetch(`${base}/json/new?about:blank`, { method: 'PUT' }).then((r) => r.json()).catch(() => null);
  if (!alvo) await dorme(200);
}
if (!alvo) alvo = (await (await fetch(`${base}/json`)).json()).find((p) => p.type === 'page');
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

try {
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable'); await cdp('Performance.enable'); await cdp('Profiler.enable');
  await cdp('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google-analytics.com*', '*googletagmanager.com*'] });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 412, height: 892, deviceScaleFactor: 2.625, mobile: true });
  await cdp('Emulation.setTouchEmulationEnabled', { enabled: true });
  if (cpu > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: cpu });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (${dprArg}) Object.defineProperty(window, 'devicePixelRatio', { value: ${dprArg} });   // o app Android desenha em 1,5x
    window.__q = []; window.__longas = []; window.__grava = false;
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) __longas.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch {}
    const raf = window.requestAnimationFrame.bind(window);
    // piloto com ritmo de gente (o mesmo dos gravadores)
    const piloto = () => {
      const f = window.__fdd; if (!f || f.state !== 'playing') return;
      const r = f.player, c = f.cave;
      // nunca bate: só o jogador ganha uma "caverna" sem colisão (os filhotes continuam batendo normalmente)
      if (!r.__livre) { r.__livre = true; r.cave = Object.create(c, { hits: { value: () => false } }); }
      if (r.f % 6 !== 0) return;
      const tx = r.x + 150; let t = c.topAt(tx), b = c.botAt(tx);
      for (let k = c.firstObsFrom(r.x); k < c.obs.length; k++) { const o = c.obs[k]; if (o.x > tx + 30) break; if (o.top) t = Math.max(t, o.tip); else b = Math.min(b, o.tip); break; }
      const alvo = (t + b) / 2, prev = r.y + r.vy * 12;
      f.input.down = f.input.down ? prev > alvo - 30 : prev > alvo + 30;
    };
    window.requestAnimationFrame = (f) => raf((t) => {
      if (window.__grava) piloto();
      const a = performance.now(); f(t); const b = performance.now();
      if (window.__grava) { const d = window.__fdd; __q.push([t, a, b - a, d.player ? d.player.x : 0, d.state]); }
    });` });
  await cdp('Page.navigate', { url });
  await js(`new Promise((ok) => { const h = setInterval(() => { if (window.__fdd && __fdd.state === 'ready' && !document.getElementById('loading')) { clearInterval(h); ok(); } }, 50); })`);
  const tela = JSON.parse(await js('JSON.stringify([innerWidth, innerHeight, devicePixelRatio, document.getElementById("game").width, document.getElementById("game").height])'));
  prioridade(); await dorme(2500);
  await js(`document.getElementById('playBtn').click()`); await dorme(1200);
  // toque de verdade (libera o som e larga)
  await cdp('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 206, y: 500 }] });
  await cdp('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await dorme(300);
  const estado = await js('__fdd.state');
  if (estado !== 'playing') throw new Error('a partida não começou: ' + estado);
  // --memoria: em vez do perfil de CPU, mostra quem cria lixo (o que faz o coletor de lixo parar o jogo)
  const memoria = tem('memoria');
  if (memoria) { await cdp('HeapProfiler.enable'); await cdp('HeapProfiler.startSampling', { samplingInterval: 8192, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); }
  await cdp('Profiler.setSamplingInterval', { interval: memoria ? 2000 : 250 });
  await cdp('Profiler.start');
  await js('__grava = true; 1');
  const t0 = Date.now();
  await js(`new Promise((ok) => { const h = setInterval(() => { const m = (__fdd.player.x - 200) / 20; if (m >= ${metros} || __fdd.state !== 'playing') { clearInterval(h); ok(); } }, 100); })`);
  await js('__grava = false; 1');
  const { profile } = await cdp('Profiler.stop');
  if (memoria) {
    const h = (await cdp('HeapProfiler.stopSampling')).profile, por = new Map(); let soma = 0;
    const anda = (no, cam) => {
      const f = no.callFrame, nm = `${f.functionName || '(anônima)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
      if (no.selfSize) { por.set(nm, (por.get(nm) || 0) + no.selfSize); soma += no.selfSize; }
      for (const c of no.children || []) anda(c);
    };
    anda(h.head);
    const qs = JSON.parse(await js('JSON.stringify(__q.length)'));
    console.log(`LIXO CRIADO: ${(soma / 1048576).toFixed(1)} MB em ${qs} quadros (${(soma / qs / 1024).toFixed(1)} KB por quadro)`);
    for (const [k, v] of [...por].sort((a, b) => b[1] - a[1]).slice(0, 28)) console.log(`  ${(v / 1048576).toFixed(2)} MB  ${(100 * v / soma).toFixed(1)}%  ${k}`);
  }
  const mt = Object.fromEntries((await cdp('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const q = JSON.parse(await js('JSON.stringify(__q)')), longas = JSON.parse(await js('JSON.stringify(__longas)'));
  const fim = await js('JSON.stringify({ estado: __fdd.state, m: Math.floor((__fdd.player.x - 200) / 20), toques: __fdd.run.inputs.length, audio: !!window.AudioContext })');
  // termina a partida sem enviar nada (?debug não envia e o servidor está bloqueado)
  await js(`__fdd.player.inv = 0; __fdd.input.down = true; 1`);

  // ---------- contas ----------
  const p = (v, k) => +(v[Math.min(v.length - 1, Math.floor(v.length * k))] || 0).toFixed(1);
  const jogo = q.filter((v) => v[4] === 'playing');
  const ints = [];
  for (let i = 1; i < jogo.length; i++) ints.push({ dt: jogo[i][0] - jogo[i - 1][0], de: jogo[i - 1][1], ate: jogo[i][1], js: jogo[i - 1][2], m: Math.floor((jogo[i - 1][3] - 200) / 20), s: (jogo[i][0] - jogo[0][0]) / 1000 });
  const ds = ints.map((v) => v.dt).sort((a, b) => a - b), cs = jogo.map((v) => v[2]).sort((a, b) => a - b);
  const seg = (jogo.at(-1)[0] - jogo[0][0]) / 1000;
  const resumo = {
    tela, cpu, metros_percorridos: JSON.parse(fim).m, segundos: +seg.toFixed(1), quadros: ints.length, fps: +(ints.length / seg).toFixed(1),
    intervalo_p50: p(ds, 0.5), p95: p(ds, 0.95), p99: p(ds, 0.99), max: p(ds, 1),
    acima_20ms: ints.filter((v) => v.dt > 20).length, acima_33ms: ints.filter((v) => v.dt > 33).length, acima_50ms: ints.filter((v) => v.dt > 50).length,
    js_p50: p(cs, 0.5), js_p95: p(cs, 0.95), js_p99: p(cs, 0.99), js_max: p(cs, 1), js_acima_8ms: cs.filter((v) => v > 8).length, js_acima_16ms: cs.filter((v) => v > 16).length,
    tarefas_longas: longas.length,
  };

  // perfil de CPU: amostras com hora -> relógio da página (performance.now)
  const nos = new Map(profile.nodes.map((x) => [x.id, x])), pai = new Map();
  for (const x of profile.nodes) for (const c of x.children || []) pai.set(c, x.id);
  const nome = (x) => x.callFrame.functionName || `(anônima ${x.callFrame.url.split('/').pop()}:${x.callFrame.lineNumber + 1})`;
  const zero = mt.NavigationStart * 1000;   // início da página no relógio do perfil, em ms
  const amostras = []; let tt = profile.startTime;
  for (let i = 0; i < profile.samples.length; i++) { tt += profile.timeDeltas[i]; amostras.push([tt / 1000 - zero, profile.samples[i]]); }
  const FORA = new Set(['(root)', '(program)', '(idle)', 'loop', 'render', 'requestAnimationFrame']);
  const somar = (de, ate) => {
    const self = new Map(), incl = new Map(); let total = 0;
    for (let i = 1; i < amostras.length; i++) {
      const [t, id] = amostras[i]; if (t < de || t > ate) continue;
      const d = t - amostras[i - 1][0], folha = nos.get(id), nf = nome(folha);
      if (nf === '(idle)') continue;
      total += d; self.set(nf, (self.get(nf) || 0) + d);
      const vistos = new Set();
      for (let x = id; x != null; x = pai.get(x)) { const nn = nome(nos.get(x)); if (!vistos.has(nn)) { vistos.add(nn); incl.set(nn, (incl.get(nn) || 0) + d); } }
    }
    const top = (m, k, fora) => [...m].filter(([a]) => !fora || !FORA.has(a)).sort((a, b) => b[1] - a[1]).slice(0, k).map(([a, b]) => `${a} ${b.toFixed(1)}ms`);
    return { total: +total.toFixed(1), incl: top(incl, 7, true), self: top(self, 5, false) };
  };
  const geral = somar(jogo[0][1], jogo.at(-1)[1] + 50);
  // suspeitos de engasgo: quanto cada um gastou por quadro em que apareceu (inclusivo)
  const SUSPEITOS = ['(garbage collector)', 'makeTile', 'wispSprite', 'carimbo', 'stamp', 'paintObstacle', 'drawLagoonObstacle', 'tick', 'collectItems', 'ensure', 'localCurve', 'standingAt', 'sfx', 'play', 'musicUpdate', 'track', 'drawBanners', 'drawRipples', 'drawCapi', 'drawTrail', 'adianta', 'preparar'];
  const porQuadro = new Map(SUSPEITOS.map((k) => [k, []]));
  {
    let qi = 0; const acc = new Map();
    const fecha = () => { for (const [k, v] of acc) porQuadro.get(k).push(v); acc.clear(); };
    for (let i = 1; i < amostras.length; i++) {
      const [t, id] = amostras[i]; if (t < jogo[0][1]) continue;
      while (qi + 1 < jogo.length && t >= jogo[qi + 1][1] - 0.5) { qi++; fecha(); }
      const d = t - amostras[i - 1][0], vistos = new Set();
      for (let x = id; x != null; x = pai.get(x)) { const nn = nome(nos.get(x)); if (porQuadro.has(nn) && !vistos.has(nn)) { vistos.add(nn); acc.set(nn, (acc.get(nn) || 0) + d); } }
    }
    fecha();
  }
  const suspeitos = {};
  for (const [k, v] of porQuadro) { if (!v.length) continue; v.sort((a, b) => a - b); suspeitos[k] = { total_ms: +v.reduce((a, b) => a + b, 0).toFixed(1), quadros: v.length, max_ms: +v.at(-1).toFixed(1), p90_ms: p(v, 0.9), acima_4ms: v.filter((x) => x > 4).length }; }
  // engasgos: intervalo entre quadros acima de 33 ms, ou script do quadro acima de 12 ms
  const lentos = ints.filter((v) => v.dt > 33 || v.js > 12).map((v) => ({ m: v.m, s: +v.s.toFixed(1), intervalo: +v.dt.toFixed(1), js: +v.js.toFixed(1), ...somar(v.de - 1, v.ate) }));
  console.log('RESUMO', JSON.stringify(resumo, null, 1));
  console.log('PARTIDA TODA (script):', geral.total, 'ms\n  por função (inclusivo):', geral.incl.join(' | '), '\n  próprio:', geral.self.join(' | '));
  console.log('SUSPEITOS (por quadro em que apareceram):'); console.table(suspeitos);
  console.log(`QUADROS LENTOS (${lentos.length}):`);
  for (const l of lentos.filter((x) => x.js > 12).slice(0, Number(arg('lista', 25)))) console.log(`  ${l.m} m (${l.s}s) intervalo ${l.intervalo} ms, script ${l.js} ms, cpu ${l.total} ms :: ${l.incl.slice(0, 5).join(' | ')} :: próprio ${l.self.slice(0, 3).join(' | ')}`);
  console.log('fim', fim, 'duração real', ((Date.now() - t0) / 1000).toFixed(1), 's');
  if (erros.length) console.log('ERROS', erros);
  if (saida) writeFileSync(saida, JSON.stringify({ resumo, geral, suspeitos, lentos, intervalos: ints.map((v) => [v.m, +v.dt.toFixed(1), +v.js.toFixed(1)]), longas, erros }, null, 1));
} finally {
  try { ws.close(); } catch {}
  if (proc) { proc.kill(); await dorme(500); try { rmSync(perfil, { recursive: true, force: true }); } catch {} }
}
