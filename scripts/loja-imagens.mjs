// Gera as imagens da ficha da Play Store a partir do jogo de verdade, com o Chrome sem janela (DevTools Protocol).
//   1) suba o servidor local na pasta do projeto (python -m http.server 5173)
//   2) node scripts/loja-imagens.mjs
// Saída em loja/ (português) e em loja/en/ e loja/es/: destaque-1024x500.png e captura-1..5.png (1080x1920).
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
// APPSTORE=1: capturas da App Store (iPhone 6,9", 1320x2868) em loja/appstore/, sem a imagem de destaque.
// IPAD=1 junto: capturas do iPad 13" (2048x2732) em loja/appstore/ipad/.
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

// Dados de exemplo: 1.843 jogadores no dia (distribuição exponencial, média 180 m) e 6 dias seguidos de sequência.
const PLAYERS = 1843, MEAN = 180;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const days = [1, 2, 3, 4, 5, 6].map((i) => new Date(Date.parse(today + 'T12:00:00Z') - i * 864e5).toISOString().slice(0, 10));
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `
  if (location.origin === '${BASE}' && !location.pathname.startsWith('/loja/')) {
    ${JSON.stringify(days)}.forEach((d, i) => localStorage.setItem('fdd:v1:' + d, JSON.stringify({ best: 180 + i * 37, plays: 3, runs: [] })));
    const scores = Array.from({ length: 400 }, (_, i) => Math.round(-${MEAN} * Math.log(1 - (i + 0.5) / 400)));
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
      return real(url, opt);
    };
  }` });

// textos das molduras e do destaque, por idioma
const TEXTOS = {
  pt: {
    tag: 'Uma lagoa nova por dia', sub: 'Nade com a capi e os filhotes de quem já jogou',
    caps: [
      ['Uma lagoa *nova*|todo dia', 'A mesma lagoa para todo mundo'],
      ['Nade com os *filhotes*|de quem já jogou', 'Cada filhote é a corrida de outra pessoa'],
      ['Mude de lagoa e|passe *todo mundo*', 'Manhã, brejo, pôr do sol, noite e mais'],
      ['Compare e *desafie*|seus amigos', 'Compartilhe seu resultado no WhatsApp'],
      ['Escolha a cor|da sua *capi*', 'Visuais para todos os gostos'],
    ],
  },
  en: {
    tag: 'A new pond every day', sub: 'Swim with the capy and the pups of everyone who played',
    caps: [
      ['A *new* pond|every day', 'The same pond for everyone'],
      ['Swim with the *pups*|of other players', 'Every pup is someone else’s run'],
      ['Change ponds and|pass *everyone*', 'Morning, marsh, sunset, night and more'],
      ['Compare and|*challenge* friends', 'Share your result with friends'],
      ['Pick your|*capy’s* color', 'Looks for every taste'],
    ],
  },
  es: {
    tag: 'Una laguna nueva cada día', sub: 'Nada con la capi y los cachorros de quienes ya jugaron',
    caps: [
      ['Una laguna *nueva*|cada día', 'La misma laguna para todos'],
      ['Nada con los *cachorros*|de otros jugadores', 'Cada cachorro es la partida de otra persona'],
      ['Cambia de laguna y|supera a *todos*', 'Mañana, pantano, atardecer, noche y más'],
      ['Compara y *reta*|a tus amigos', 'Comparte tu resultado en WhatsApp'],
      ['Elige el color|de tu *capi*', 'Estilos para todos los gustos'],
    ],
  },
};
const CORES = ['#2a8fa8', '#3f9a3c', '#c0703a', '#23508a', '#2f7f86'];
const ARQS = ['1-menu', '2-largada', '3-fase', '4-resultado', '5-skins'];

const autopilot = `window.__ap = setInterval(() => { const F = window.__fdd, p = F.player; if (!p || F.state !== 'playing') return;
  if (!window.__noinv) p.inv = 5; const mid = (F.cave.topAt(p.x + 40) + F.cave.botAt(p.x + 40)) / 2; F.input.down = p.y + p.vy * 8 > mid; }, 4); 1`;
const meters = `Math.floor((window.__fdd.player.x - 200) / 20)`;

async function idioma(lang) {
const dir = lang === 'pt' ? '' : lang + '/';
mkdirSync(join(OUT, dir, 'capturas'), { recursive: true });
const tx = TEXTOS[lang];
// ---------- capturas do celular (400x800 com densidade 2 = 800x1600) ----------
if (IPAD) await view(768, 1024, 2); else await view(400, 800, IOS ? 3 : 2);
await go(`${BASE}/?debug&bots=150&lang=${lang}`);
await until(`window.__fdd && window.__fdd.state === 'ready' && document.getElementById('loading').classList.contains('done')`);
await sleep(3200);
await shot(dir + 'capturas/1-menu.png');

await js(`document.getElementById('playBtn').click(); 1`);
await sleep(200);
await js(`window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' })); 1`);
await js(autopilot);
await until(`window.__fdd.player.f >= 118`);
await js(`window.__noinv = true; window.__fdd.player.inv = 0; 1`); await sleep(60);
await shot(dir + 'capturas/2-largada.png');
await js(`window.__noinv = false; 1`);

await until(`${meters} >= 346`, 90000);
await js(`window.__noinv = true; window.__fdd.player.inv = 0; 1`); await sleep(60);
await shot(dir + 'capturas/3-fase.png');
await js(`window.__noinv = false; 1`);

await js(`clearInterval(window.__ap); window.__fdd.player.inv = 0; window.__fdd.input.down = false; 1`);
await until(`window.__fdd.state === 'dead'`);
await sleep(3400);
await shot(dir + 'capturas/4-resultado.png');

await js(`document.getElementById('menuBtn').click(); 1`);
await until(`window.__fdd.state === 'ready'`);
await sleep(600);
await js(`document.querySelector('[data-go="skinsScr"]').click(); 1`);
await sleep(900);
await shot(dir + 'capturas/5-skins.png');

if (!IOS) {
// ---------- fundo da imagem de destaque: a vitrine do menu, sem a interface ----------
await view(1024, 500, 1, false);
await go(`${BASE}/?debug&bots=150&lang=${lang}`);
await until(`window.__fdd && window.__fdd.state === 'ready' && document.getElementById('loading').classList.contains('done')`);
await js(`document.querySelectorAll('.screen').forEach((e) => { e.style.visibility = 'hidden'; });
  (function loop() { const a = window.__fdd.attract; if (a) window.__camX = a.camX - ${Number(process.env.DESTAQUE_K || 520)}; requestAnimationFrame(loop); })(); 1`);
await sleep(2500);
await shot(dir + 'capturas/fundo-destaque.png');

await go(`${LOJA}/destaque.html?${new URLSearchParams({ tag: tx.tag, sub: tx.sub, bg: `${dir ? '../loja/' + dir : ''}capturas/fundo-destaque.png` })}`);
await js(`document.fonts.ready.then(() => 1)`);
await sleep(300);
await shot(dir + 'destaque-1024x500.png');
}

// ---------- molduras com título (1080x1920) ----------
const CAPS = tx.caps.map(([t, s], i) => [ARQS[i], t, s, CORES[i]]);
// App Store: a mesma moldura, mais alta (1080x2346,5 em CSS, gravada a 1320x2868)
const OW = IPAD ? 2048 : 1320, OH = IPAD ? 2732 : 2868;
const H = IOS ? OH * 1080 / OW : 1920;
await view(1080, Math.ceil(H), 1, false);
for (const [i, [f, t, s, c]] of CAPS.entries()) {
  const q = new URLSearchParams({ img: `${IPAD ? 'appstore/ipad/' : IOS ? 'appstore/' : ''}${dir}capturas/${f}.png`, t, s, c, ...(IOS ? { h: String(H) } : {}), ...(IPAD ? { ipad: '1' } : {}) });
  await go(`${LOJA}/captura.html?${q}`);
  await js(`Promise.all([document.fonts.ready, new Promise((r) => { const i = document.getElementById('i'); i.complete ? r() : i.onload = r; })]).then(() => 1)`);
  await sleep(200);
  await shot(`${dir}captura-${i + 1}.png`, IOS ? { x: 0, y: 0, width: 1080, height: H, scale: OW / 1080 } : undefined);
}
}

for (const lang of (process.env.LANGS || 'pt,en,es').split(',')) await idioma(lang);

ws.close();
chrome.kill();
console.log('pronto: loja/');
