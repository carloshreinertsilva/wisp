// Gera as imagens da ficha da Play Store a partir do jogo de verdade, com o Chrome sem janela (DevTools Protocol).
//   1) suba o servidor local na pasta do projeto (python -m http.server 5173)
//   2) node scripts/loja-imagens.mjs
// Saída em loja/ (português) e em loja/en/ e loja/es/: destaque-1024x500.png e captura-1..7.png (1080x1920).
// As capturas cruas ficam em capturas/ dentro de cada pasta. Só alguns idiomas: LANGS=en,es node scripts/loja-imagens.mjs
// O jogo roda com ?debug (nada é enviado ao servidor) e com dados de exemplo para o percentil e a sequência.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const BASE = process.env.BASE || 'http://localhost:5173';
// páginas das molduras (loja/): pelo mesmo servidor ou direto do disco (LOJA=file:///D:/Claude/Wordle/loja)
const LOJA = process.env.LOJA || `${BASE}/loja`;
// APPSTORE=1: capturas da App Store (iPhone 6,9", 2868x1320) em loja/appstore/, sem a imagem de destaque.
// IPAD=1 junto: capturas do iPad 13" (2732x2048) em loja/appstore/ipad/.
// O jogo corre na horizontal (o modo padrão) nas duas: celular em pé na Play, virado de lado na App Store.
const IOS = !!process.env.APPSTORE, IPAD = IOS && !!process.env.IPAD;
const OUT = new URL(IPAD ? '../loja/appstore/ipad/' : IOS ? '../loja/appstore/' : '../loja/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const PORT = 9333;
const prof = join(tmpdir(), 'wisp-loja-chrome');
rmSync(prof, { recursive: true, force: true });

const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${prof}`, '--no-first-run',
  '--hide-scrollbars', '--mute-audio', '--force-color-profile=srgb', 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json(); }
  catch { await sleep(200); }
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map(), waiters = [];
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
  else if (m.method) for (const w of waiters.filter((w) => w.method === m.method)) { waiters.splice(waiters.indexOf(w), 1); w.res(m.params); }
});
const cmd = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const once = (method) => new Promise((res) => waiters.push({ method, res }));
const js = async (expression) => {
  const r = await cmd('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};
const until = async (expr, timeout = 60000) => {
  const t0 = Date.now();
  while (!(await js(expr))) { if (Date.now() - t0 > timeout) throw new Error('tempo esgotado: ' + expr); await sleep(25); }
};
const view = (width, height, deviceScaleFactor, mobile = true) =>
  cmd('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
const go = async (url) => { const l = once('Page.loadEventFired'); await cmd('Page.navigate', { url }); await l; };
const shot = async (file, clip) => {
  const { data } = await cmd('Page.captureScreenshot', clip ? { format: 'png', clip } : { format: 'png' });
  writeFileSync(join(OUT, file), Buffer.from(data, 'base64'));
  console.log('ok', file);
};

await cmd('Page.enable');
await cmd('Runtime.enable');

// Dados de exemplo, no tamanho real do jogo hoje: 11 outros jogadores no dia e 6 dias seguidos de sequência.
const PLAYERS = 11, MEAN = 180;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const days = [1, 2, 3, 4, 5, 6].map((i) => new Date(Date.parse(today + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10));
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `
  if (location.origin === '${BASE}' && !location.pathname.startsWith('/loja/')) {
    ${JSON.stringify(days)}.forEach((d, i) => localStorage.setItem('fdd:v1:' + d, JSON.stringify({ best: 180 + i * 37, plays: 3, runs: [] })));
    const scores = Array.from({ length: ${PLAYERS} }, (_, i) => Math.round(-${MEAN} * Math.log(1 - (i + 0.5) / ${PLAYERS})));
    const of = (s) => Math.round(${PLAYERS} * (1 - Math.exp(-s / ${MEAN})));
    const real = window.fetch.bind(window);
    const reply = (v) => Promise.resolve(new Response(JSON.stringify(v), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    window.fetch = (url, opt) => {
      const u = String(url);
      if (u.includes('/rpc/day_curve')) return reply([{ others: ${PLAYERS}, scores }]);
      if (u.includes('/rpc/day_standing')) {
        const s = JSON.parse(opt.body).p_score, b = of(s);
        return reply([{ others: ${PLAYERS}, below: b, ahead: ${PLAYERS} - b, country_others: 0, country_below: 0 }]);
      }
      if (u.includes('/rpc/submit_ghost')) return reply(null);
      // os fantasmas dos líderes trazem o apelido de gente de verdade: nas imagens eles aparecem sem nome
      if (u.includes('/rpc/leader_ghosts')) return real(url, opt).then((r) => r.json()).then((l) => reply(l.map((x) => ({ ...x, nick: null }))));
      return real(url, opt);
    };
  }` });

// textos das molduras e do destaque, por idioma
const TEXTOS = {
  pt: {
    tag: 'Segure. Solte. Desvie.', sub: 'Uma lagoa nova todo dia',
    caps: [
      ['Segure. Solte.|*Desvie.*', 'Um dedo. Puro reflexo.'],
      ['Uma lagoa *nova*|todo dia', 'O mesmo percurso para todo mundo'],
      ['Do amanhecer|ao *pôr do sol*', 'Seis cenários na mesma corrida'],
      ['Cada fase é|*mais rápida*', 'Até onde você aguenta?'],
      ['Pegue *poderes*|no caminho', 'Câmera lenta, encolher e ímã'],
      ['Suba no *ranking*|do dia', 'À meia-noite, tudo recomeça'],
      ['Monte o seu|*visual*', 'Cores, rastros e emblemas na loja'],
    ],
  },
  en: {
    tag: 'Hold. Release. Dodge.', sub: 'A new pond every day',
    caps: [
      ['Hold. Release.|*Dodge.*', 'One finger. Pure reflexes.'],
      ['A *new* pond|every day', 'The same course for everyone'],
      ['From sunrise|to *sunset*', 'Six scenes in a single run'],
      ['Every stage|gets *faster*', 'How long can you last?'],
      ['Grab *powers*|on the way', 'Slow motion, shrink and magnet'],
      ['Climb the|daily *ranking*', 'It all restarts at midnight'],
      ['Pick your|own *look*', 'Colors, trails and badges in the shop'],
    ],
  },
  es: {
    tag: 'Mantén. Suelta. Esquiva.', sub: 'Una laguna nueva cada día',
    caps: [
      ['Mantén. Suelta.|*Esquiva.*', 'Un dedo. Puros reflejos.'],
      ['Una laguna *nueva*|cada día', 'El mismo recorrido para todos'],
      ['Del amanecer|al *atardecer*', 'Seis escenarios en la misma carrera'],
      ['Cada fase es|*más rápida*', '¿Hasta dónde aguantas?'],
      ['Atrapa *poderes*|en el camino', 'Cámara lenta, encoger e imán'],
      ['Sube en el|*ranking* del día', 'A la medianoche todo empieza de cero'],
      ['Arma tu|propio *estilo*', 'Colores, estelas e insignias en la tienda'],
    ],
  },
};
const CORES = ['#2a8fa8', '#3f9a3c', '#c0703a', '#23508a', '#6b4fb0', '#a8632c', '#2f7f86'];
const ARQS = ['1-desvie', '2-lagoa', '3-por-do-sol', '4-noite', '5-poder', '6-resultado', '7-loja'];

// piloto com ritmo de gente; a proteção (inv) segura a corrida até a última captura
const autopilot = `window.__ap = setInterval(() => { const F = window.__fdd, p = F.player, c = F.cave; if (!p || F.state !== 'playing') return;
  if (!window.__noinv) p.inv = 5; const tx = p.x + 120; let t = c.topAt(tx), b = c.botAt(tx);
  for (let k = c.firstObsFrom(p.x - 20); k < c.obs.length; k++) { const o = c.obs[k]; if (o.x > tx + 60) break; if (o.top) t = Math.max(t, o.tip); else b = Math.min(b, o.tip); break; }
  const alvo = (t + b) / 2, prev = p.y + p.vy * 10; F.input.down = F.input.down ? prev > alvo - 14 : prev > alvo + 14; }, 8); 1`;
// espera passar de m metros com um obstáculo bem à vista (entre d0 e d1 à frente da capi)
const cena = async (m, file, d0 = 70, d1 = 190, clip) => {
  await until(`(() => { const F = window.__fdd, p = F.player; if ((p.x - 200) / 20 < ${m}) return false;
    return F.cave.obs.some((o) => o.x > p.x + ${d0} && o.x < p.x + ${d1}); })()`, 120000);
  await js(`window.__noinv = true; window.__fdd.player.inv = 0; 1`); await sleep(30);
  await shot(file, clip);
  await js(`window.__noinv = false; 1`);
};
const meters = `Math.floor((window.__fdd.player.x - 200) / 20)`;

async function idioma(lang) {
const dir = lang === 'pt' ? '' : lang + '/';
mkdirSync(join(OUT, dir, 'capturas'), { recursive: true });
const tx = TEXTOS[lang];
// ---------- capturas do celular (400x800 com densidade 2 = 800x1600) ----------
if (IPAD) await view(1024, 768, 2); else if (IOS) await view(956, 440, 3); else await view(400, 800, 2);
await go(`${BASE}/?debug&bots=150&horizontal&lang=${lang}`);
await until(`window.__fdd && window.__fdd.state === 'ready' && document.getElementById('loading').classList.contains('done')`);
await sleep(3200);
// fora das imagens: o convite para outros jogos e a linha miúda da loja
await js(`document.head.insertAdjacentHTML('beforeend', '<style>#convite, #shopNote { display:none !important }</style>'); 1`);
await js(`document.getElementById('playBtn').click(); 1`);
await sleep(200);
await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); 1`);
await js(autopilot);
await cena(20, dir + 'capturas/1-desvie.png');
await cena(190, dir + 'capturas/2-lagoa.png');
await cena(330, dir + 'capturas/3-por-do-sol.png');
await until(`window.__fdd.player.x - 200 >= 500 * 20 - 130`, 60000);
await js(`window.__noinv = true; window.__fdd.player.inv = 0; 1`); await sleep(30);
await shot(dir + 'capturas/5-poder.png');
await js(`window.__noinv = false; 1`);
await cena(525, dir + 'capturas/4-noite.png');

await js(`clearInterval(window.__ap); window.__fdd.player.inv = 0; window.__fdd.input.down = false; 1`);
await until(`window.__fdd.state === 'dead'`);
await sleep(3400);
await shot(dir + 'capturas/6-resultado.png');

await js(`document.getElementById('menuBtn').click(); 1`);
await until(`window.__fdd.state === 'ready'`);
await sleep(600);
await js(`document.querySelector('[data-go="skinsScr"]').click(); 1`);
await sleep(900);
await shot(dir + 'capturas/7-loja.png');

if (!IOS) {
// ---------- fundo da imagem de destaque: o jogo deitado, com a capi e a fila à esquerda do logo ----------
await cmd('Emulation.setDeviceMetricsOverride', { width: 800, height: 540, deviceScaleFactor: 1, mobile: false });
await go(`${BASE}/?debug&bots=150&horizontal&lang=${lang}`);
await until(`window.__fdd && window.__fdd.state === 'ready' && document.getElementById('loading').classList.contains('done')`);
await sleep(2500);
await js(`document.getElementById('playBtn').click(); 1`);
await sleep(200);
await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); 1`);
await js(autopilot);
await cena(Number(process.env.DESTAQUE_M || 20), dir + 'capturas/fundo-destaque.png', 90, 170, { x: 0, y: 135, width: 800, height: 800 * 500 / 1024, scale: 1024 / 800 });   // sem o placar
await view(1024, 500, 1, false);

await go(`${LOJA}/destaque.html?${new URLSearchParams({ tag: tx.tag, sub: tx.sub, bg: `${dir ? '../loja/' + dir : ''}capturas/fundo-destaque.png` })}`);
await js(`document.fonts.ready.then(() => 1)`);
await sleep(300);
await shot(dir + 'destaque-1024x500.png');
}

// ---------- molduras com título (1080x1920) ----------
const CAPS = tx.caps.map(([t, s], i) => [ARQS[i], t, s, CORES[i]]);
// App Store: moldura deitada (1440 de largura em CSS)
const OW = IPAD ? 2732 : 2868, OH = IPAD ? 2048 : 1320;
const W = IOS ? 1440 : 1080, H = IOS ? OH * W / OW : 1920;
await view(W, Math.ceil(H), 1, false);
for (const [i, [f, t, s, c]] of CAPS.entries()) {
  const q = new URLSearchParams({ img: `${IPAD ? 'appstore/ipad/' : IOS ? 'appstore/' : ''}${dir}capturas/${f}.png`, t, s, c, ...(IOS ? { w: String(W), h: String(H) } : {}), ...(IPAD ? { ipad: '1' } : {}) });
  await go(`${LOJA}/captura.html?${q}`);
  await js(`Promise.all([document.fonts.ready, new Promise((r) => { const i = document.getElementById('i'); i.complete ? r() : i.onload = r; })]).then(() => 1)`);
  await sleep(200);
  await shot(`${dir}captura-${i + 1}.png`, IOS ? { x: 0, y: 0, width: W, height: H, scale: OW / W } : undefined);
}
}

for (const lang of (process.env.LANGS || 'pt,en,es').split(',')) await idioma(lang);

ws.close();
chrome.kill();
console.log('pronto: loja/');
