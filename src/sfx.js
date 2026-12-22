// Efeitos sonoros sintetizados na hora (Web Audio): nenhum arquivo de som para baixar.
let ac = null, master = null;
let muted = localStorage.getItem('fdd:mute') === '1';
const lastAt = {};
// silêncio de fora (o portal pediu, ou há um anúncio tocando): não mexe na escolha do jogador
const calados = new Set();
const quieto = () => muted || calados.size > 0;
export function calar(quem, sim) {
  if (sim) calados.add(quem); else calados.delete(quem);
  if (sim) for (const f of muteListeners) f(true);
}

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
    master = ac.createGain(); master.gain.value = 0.9; master.connect(ac.destination);
  }
  // 'interrupted' é o iPhone depois de um anúncio com som ou de uma ligação: também precisa retomar
  if (ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
  return ac;
}
// o navegador só libera o som depois de um toque
export function unlock() { if (!quieto() && ctx() && !chiados.size) { chiado(ac, 0.3); chiado(ac, 0.45); } }   // já deixa os chiados prontos
export const isMuted = () => muted;
// para a música (src/music.js): o mesmo contexto de áudio e a saída geral
export function audioOut() { return !quieto() && ctx() ? { ac, master } : null; }
export function setMuted(m) { muted = m; localStorage.setItem('fdd:mute', m ? '1' : '0'); if (!m) ctx(); for (const f of muteListeners) f(m); }
export const muteListeners = [];
// app em segundo plano: o som para de verdade (não fica gastando bateria nem soltando notas soltas); ao voltar, o primeiro som retoma
document.addEventListener('visibilitychange', () => { if (document.hidden && ac && ac.state === 'running') ac.suspend().catch(() => {}); });

function tone(f0, f1, dur, { type = 'sine', vol = 0.15, at = 0, attack = 0.005 } = {}) {
  const a = ac, t = a.currentTime + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
// o chiado de cada duração é gerado uma vez só (eram milhares de sorteios na hora do som, no meio da partida)
const chiados = new Map();
function chiado(a, dur) {
  let buf = chiados.get(dur);
  if (!buf || buf.sampleRate !== a.sampleRate) {
    buf = a.createBuffer(1, Math.ceil(a.sampleRate * dur), a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
    chiados.set(dur, buf);
  }
  return buf;
}
function noise(dur, { vol = 0.3, freq = 900, at = 0 } = {}) {
  const a = ac, t = a.currentTime + at;
  const s = a.createBufferSource(); s.buffer = chiado(a, dur);
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(80, t + dur);
  const g = a.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}

const SOUNDS = {
  tap: () => tone(330, 560, 0.08, { vol: 0.035, type: 'triangle' }),
  click: () => { tone(900, 600, 0.06, { vol: 0.06, type: 'triangle' }); },
  play: () => { tone(392, 784, 0.18, { vol: 0.09, type: 'triangle' }); tone(587, 1175, 0.22, { vol: 0.06, at: 0.06 }); },
  bump: () => tone(260, 420, 0.12, { vol: 0.07, type: 'sine' }),
  crash: () => { noise(0.45, { vol: 0.5, freq: 1600 }); tone(150, 38, 0.4, { vol: 0.3 }); },
  ghost: () => tone(1400, 2200, 0.07, { vol: 0.012 }),
  meter: () => { tone(880, 880, 0.12, { vol: 0.05 }); tone(1320, 1320, 0.18, { vol: 0.04, at: 0.07 }); },
  phase: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.22, { vol: 0.06, at: i * 0.08, type: 'triangle' })),
  record: () => { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.25, { vol: 0.07, at: i * 0.07, type: 'triangle' })); noise(0.3, { vol: 0.05, freq: 6000, at: 0.35 }); },
  revive: () => tone(300, 1200, 0.5, { vol: 0.08, type: 'sine', attack: 0.05 }),
  count: () => tone(660, 660, 0.1, { vol: 0.06, type: 'square' }),
  coin: () => { tone(1568, 1568, 0.05, { vol: 0.035, type: 'square' }); tone(2093, 2093, 0.09, { vol: 0.03, type: 'square', at: 0.045 }); },
  gem: () => [1047, 1319, 1568, 2093].forEach((f, i) => tone(f, f, 0.14, { vol: 0.05, at: i * 0.04, type: 'triangle' })),
  tick: () => tone(1200, 1200, 0.03, { vol: 0.03, type: 'square' }),
};

export function sfx(name, minGapMs = 0) {
  if (quieto() || !SOUNDS[name]) return;
  const now = performance.now();
  if (minGapMs && now - (lastAt[name] || 0) < minGapMs) return;
  lastAt[name] = now;
  if (!ctx()) return;
  try { SOUNDS[name](); } catch { /* áudio indisponível */ }
}
