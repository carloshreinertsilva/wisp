// Confere que uma partida jogada de verdade no jogo (laço, desenho e tudo) continua sendo reproduzida
// igualzinha pela simulação: joga com um piloto, bate, e passa o registro (toques e quadro da batida)
// pelo verifyRun de src/verify.js, o mesmo que o servidor usa. Metros, XP e moedas têm de bater.
// Rode depois de mexer no laço ou no desenho (src/main.js, src/lagoa.js): o desenho adianta as posições
// entre um passo e outro e tem de devolvê-las; se não devolver, os filhotes deixam de reproduzir.
//   node scripts/test-replay.mjs --chrome "C:/caminho/chrome.exe" [--url http://localhost:8811/?debug] [--cpu 4] [--partidas 3] [--dia 2026-12-10]
// O servidor do jogo fica bloqueado e ?debug não envia nada ao ranking.
import { mkdtempSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const chrome = arg('chrome', process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe');
const dia = arg('dia', '2026-12-10'), url = arg('url', 'http://localhost:8811/?debug') + '&dia=' + dia, cpu = Number(arg('cpu', 4)), partidas = Number(arg('partidas', 3));
const dorme = (ms) => new Promise((r) => setTimeout(r, ms));
const perfil = mkdtempSync(join(tmpdir(), 'wisp-replay-'));
const proc = spawn(chrome, ['--remote-debugging-port=9378', `--user-data-dir=${perfil}`, '--headless=new', '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
let alvo = null;
for (let i = 0; i < 60 && !alvo; i++) { alvo = await fetch('http://127.0.0.1:9378/json/new?about:blank', { method: 'PUT' }).then((r) => r.json()).catch(() => null); if (!alvo) await dorme(200); }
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
const ate = async (e, ms = 90000) => { const t = Date.now(); while (!(await js(e))) { if (Date.now() - t > ms) throw new Error('tempo esgotado: ' + e); await dorme(50); } };

try {
  await cdp('Page.enable'); await cdp('Runtime.enable'); await cdp('Network.enable');
  await cdp('Network.setBlockedURLs', { urls: ['*supabase.co*', '*google-analytics.com*', '*googletagmanager.com*'] });
  await cdp('Emulation.setDeviceMetricsOverride', { width: 412, height: 892, deviceScaleFactor: 2.625, mobile: true });
  if (cpu > 1) await cdp('Emulation.setCPUThrottlingRate', { rate: cpu });   // quadros atrasados: o laço dá vários passos de uma vez
  await cdp('Page.navigate', { url });
  await ate(`window.__fdd && __fdd.state === 'ready' && !document.getElementById('loading')`);
  // piloto que joga a cada quadro desenhado e desiste (solta o dedo) depois de um tempo sorteado
  await js(`window.__solta = 1e9; (function p() { requestAnimationFrame(p); const f = __fdd; if (f.state !== 'playing') return; const r = f.player, c = f.cave;
    if (r.f > window.__solta) { f.input.down = r.f % 40 < 20; return; }
    const tx = r.x + 150; let t = c.topAt(tx), b = c.botAt(tx);
    for (let k = c.firstObsFrom(r.x); k < c.obs.length; k++) { const o = c.obs[k]; if (o.x > tx + 30) break; if (o.top) t = Math.max(t, o.tip); else b = Math.min(b, o.tip); break; }
    const alvo = (t + b) / 2, prev = r.y + r.vy * 12; f.input.down = f.input.down ? prev > alvo - 30 : prev > alvo + 30; })(); 1`);
  for (let i = 0; i < partidas; i++) {
    await js(`window.__solta = ${300 + i * 500}; document.getElementById('${i ? 'againBtn' : 'playBtn'}').click()`);
    await ate(`__fdd.state === 'armed'`);
    await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' })); 1`);
    await ate(`__fdd.state === 'dead'`);
    const r = JSON.parse(await js(`(async () => {
      const { verifyRun } = await import('/src/verify.js'); const run = __fdd.run;
      return JSON.stringify({ run: { distance: run.distance, xp: run.xp, coins: run.coins, death_frame: run.death_frame, toques: run.inputs.length }, v: verifyRun('${dia}', { inputs: run.inputs, revives: run.revives, death_frame: run.death_frame }) });
    })()`));
    console.log(`partida ${i + 1}:`, JSON.stringify(r.run), '->', JSON.stringify(r.v));
    assert.equal(r.v.ok, true, 'a simulação não reproduz a partida: ' + r.v.why);
    assert.equal(r.v.distance, r.run.distance, 'metros'); assert.equal(r.v.xp, r.run.xp, 'XP'); assert.equal(r.v.coins, r.run.coins, 'moedas');
    assert.equal(r.v.frames, r.run.death_frame, 'quadros');
    await ate(`document.querySelector('#cont.on, #over.on')`);
    if (await js(`!!document.querySelector('#cont.on')`)) await js(`document.getElementById('contNo').click()`);
    await ate(`document.querySelector('#over.on')`); await dorme(300);
  }
  assert.deepEqual(erros, [], 'erros de script');
  console.log('replay: tudo certo');
} catch (e) { console.error('FALHOU', e, erros); process.exitCode = 1; } finally {
  try { ws.close(); } catch {}
  proc.kill(); await dorme(400); try { rmSync(perfil, { recursive: true, force: true }); } catch {}
}
