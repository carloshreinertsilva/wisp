// Joga no Chrome sem janela com um servidor de mentira e confere a largada protegida, o guia, as estrelas,
// a entrada automática no ranking e as duas abas. Nada sai do computador.
//   python -m http.server 5173   e   node scripts/test-ranking.mjs [pasta para as capturas]
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
import assert from 'node:assert/strict';
const pasta = process.argv[2];
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--remote-debugging-port=9395', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'wisp-rank-'))}`, '--no-first-run', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let alvo; for (let i = 0; i < 60 && !alvo; i++) { try { alvo = await (await fetch('http://127.0.0.1:9395/json/new?about:blank', { method: 'PUT' })).json(); } catch { await sleep(200); } }
const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let seq = 0; const pend = new Map(); ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { pend.get(m.id)(m); pend.delete(m.id); } };
const cmd = (method, params = {}) => new Promise((r) => { pend.set(++seq, r); ws.send(JSON.stringify({ id: seq, method, params })); });
const js = async (expression) => { const r = (await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result; if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
const ate = async (e, ms = 40000) => { const t = Date.now(); while (!(await js(e))) { if (Date.now() - t > ms) throw new Error('tempo esgotado: ' + e); await sleep(40); } };
const foto = async (n) => { if (pasta) writeFileSync(join(pasta, n + '.png'), Buffer.from((await cmd('Page.captureScreenshot')).result.data, 'base64')); };
const texto = (id) => js(`document.getElementById('${id}').textContent`);
const tecla = (t) => js(`window.dispatchEvent(new KeyboardEvent('${t}', { code: 'Space' })); 1`);
const abrir = async (url) => { await cmd('Page.navigate', { url: 'http://localhost:5173/' + url }); await sleep(400); await ate(`!document.getElementById('loading') && document.querySelector('#start.on')`); };
try {
  await cmd('Page.enable'); await cmd('Network.enable'); await cmd('Network.setCacheDisabled', { cacheDisabled: true });
  await cmd('Network.setBlockedURLs', { urls: ['*google-analytics*', '*googletagmanager*'] });
  await cmd('Emulation.setDeviceMetricsOverride', { width: 384, height: 832, deviceScaleFactor: 2, mobile: true });
  await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.__rpc = []; window.__erros = []; addEventListener('error', (e) => __erros.push(e.message)); addEventListener('unhandledrejection', (e) => __erros.push(String(e.reason)));
    const F = window.fetch; window.fetch = async (u, o) => {
      const m = /supabase\\.co\\/(?:rest\\/v1\\/rpc|functions\\/v1)\\/([\\w-]+)/.exec(String(u)); if (!m) return F(u, o);
      const b = JSON.parse(o.body); __rpc.push([m[1], b]);
      const nomes = ['Lontra_Zen', 'Capi 4821', 'Capi 1177', 'Ana B.', 'Capi 9034'];
      const R = { ghost_sample: [], week_leader_ghosts: [], day_curve: [{ others: 0, scores: [] }], claim_prizes: [], set_style: null,
        wallet_state: { coins: 40, migrated: true, owned: [], ads: 0 }, week_standing: [{ pos: 4, total: 6, best: b.p_distance, ahead: b.p_distance + 34 }],
        rank_distance: nomes.map((nick, i) => ({ pos: i + 1, nick, distance: (b.p_week ? 1620 : 8534) - i * 300, day: '2026-12-2' + (i % 3), skin: ['lava', 'neon', 'classico'][i % 3], me: i === 3, name_color: null, badge: null })),
        'verify-run': { run: 1, credited: 12, coins: 52, nick: 'Capi 5150' }, set_nick: b.p_nick }[m[1]];
      return new Response(JSON.stringify(R ?? null), { status: R === undefined ? 404 : 200 });
    };` });
  // jogador novo: segura o dedo e não solta; antes isso acabava em 7 m
  await abrir('?bots=30&lang=pt'); await sleep(500); await foto('1-menu');
  assert.equal(await js(`document.querySelectorAll('#starsToday span').length`), 3);
  await js(`document.getElementById('playBtn').click()`); await sleep(400); await foto('2-pronto');
  await tecla('keydown'); await sleep(3000); await foto('3-protegido-segurando'); await tecla('keyup'); await sleep(500); await foto('4-protegido-soltando'); await tecla('keydown');
  await ate(`document.querySelector('#over.on, #cont.on')`); await tecla('keyup');
  if (await js(`!!document.querySelector('#cont.on')`)) await js(`document.getElementById('contNo').click()`);
  await ate(`document.querySelector('#over.on')`); await ate(`document.getElementById('overWeek').textContent`); await sleep(1300); await foto('5-fim');
  const d = parseInt(await texto('overDist'), 10); assert.ok(d >= 100, 'bateu protegido: ' + d);
  assert.equal(await texto('overGoal'), `Faltaram ${200 - d} m para a 1ª estrela`);
  assert.equal(await texto('overWeek'), 'Você está em 4º na semana. Faltam 35 m para subir.');
  assert.equal(await js(`localStorage.getItem('fdd:nick')`), null);
  await js(`document.querySelector('#over [data-go=rank]').click()`); await ate(`document.querySelectorAll('#rankList li').length === 5`); await sleep(300); await foto('6-ranking-semana');
  assert.equal(await js(`localStorage.getItem('fdd:nick')`), 'Capi 5150', 'nome provisório'); assert.match(await texto('nickBox'), /Capi 5150/);
  const env = await js(`__rpc.find((x) => x[0] === 'verify-run')[1]`); assert.equal(env.version, 3); assert.equal(env.rec.xp, undefined);
  assert.ok(await js(`__rpc.find((x) => x[0] === 'rank_distance')[1].p_week`));
  await js(`document.querySelector('#periodTabs [data-period=all]').click()`); await sleep(300); await foto('7-ranking-geral');
  assert.equal(await texto('rankTitle'), 'Ranking geral'); assert.equal(await js(`__rpc.filter((x) => x[0] === 'rank_distance').at(-1)[1].p_week`), null);
  assert.deepEqual(await js('__erros'), []);
  // o verificador do servidor aceita exatamente a corrida que o jogo mandou
  const v = JSON.parse(await js(`import('/src/verify.js').then((m) => JSON.stringify(m.verifyRun(${JSON.stringify(env.day)}, ${JSON.stringify(env.rec)}, 3)))`)); assert.ok(v.ok, v.why); assert.equal(v.distance, d);
  // estrelas: com piloto, até passar da chegada
  await js(`localStorage.clear()`); await abrir('?debug&bots=30&lang=pt'); await js(`document.getElementById('playBtn').click()`); await sleep(200); await tecla('keydown'); await ate(`__fdd.state === 'playing'`);
  const andar = (m) => js(`(() => { const f = __fdd; while (f.player.x < 200 + ${m} * 20) f.advance(1, (p, i) => { p.inv = 5; const c = f.cave; i.down = p.y + p.vy * 8 > (c.topAt(p.x + 40) + c.botAt(p.x + 40)) / 2; }); return f.run.stars; })()`);
  assert.equal(await andar(195), 0); await sleep(500); await foto('8-estrela-1'); assert.equal(await andar(399), 1); assert.equal(await andar(797), 2); await sleep(120); await foto('9-chegada-antes'); assert.equal(await andar(803), 3); await sleep(250); await foto('10-chegada');
  await js(`__fdd.player.inv = 0; __fdd.input.down = false; 1`); await ate(`__fdd.state === 'dead'`); await ate(`document.querySelector('#cont.on, #over.on')`);
  if (await js(`!!document.querySelector('#cont.on')`)) await js(`document.getElementById('contNo').click()`);
  await ate(`document.querySelector('#over.on')`); await sleep(1300); await foto('11-fim-3-estrelas');
  assert.equal(await texto('overGoal'), 'As 3 estrelas de hoje são suas!'); assert.equal(await js(`document.querySelectorAll('#overStars .on').length`), 3);
  await js(`document.getElementById('menuBtn').click()`); await ate(`document.querySelector('#start.on')`); await sleep(500); await foto('12-menu-3-estrelas');
  assert.ok(await js(`localStorage.getItem('fdd:guia')`), 'o guia sai depois da primeira estrela');
  // em pé e deitando o celular
  await js(`localStorage.clear()`); await abrir('?debug&bots=10&lang=pt&vertical'); await js(`document.getElementById('playBtn').click()`); await sleep(400); await foto('13-em-pe');
  await cmd('Emulation.setDeviceMetricsOverride', { width: 832, height: 384, deviceScaleFactor: 2, mobile: true });
  await js(`localStorage.clear()`); await abrir('?debug&bots=10&lang=es'); await foto('14-lado-menu-es'); await js(`document.getElementById('playBtn').click()`); await sleep(400); await foto('15-lado-pronto-es');
  await tecla('keydown'); await ate(`document.querySelector('#over.on, #cont.on')`); if (await js(`!!document.querySelector('#cont.on')`)) await js(`document.getElementById('contNo').click()`); await ate(`document.getElementById('overWeek').textContent`); await sleep(1200); await foto('16-lado-fim-es');
  assert.deepEqual(await js('__erros'), []);
  console.log(`ranking e largada: tudo certo (segurando sem soltar: ${d} m)`);
} catch (e) { console.error('FALHOU', e, await js('JSON.stringify(window.__erros)').catch(() => '')); await foto('erro').catch(() => {}); process.exitCode = 1; } finally { ws.close(); chrome.kill(); }
