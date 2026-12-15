// Música de fundo gerada na hora (Web Audio), sem arquivos: um "sequenciador" que agenda notas
// um pouco à frente do relógio do áudio.
// menu: acordes suaves e sinos com eco. jogo: batida, baixo e arpejo que crescem com a distância
// e mudam de tom a cada fase. Câmera lenta: mais lento e mais grave. Batida: abafa.
import { audioOut, muteListeners } from './sfx.js';

let on = localStorage.getItem('fdd:musica') !== '0';
let bus = null, lp = null, echo = null, ac = null;
let mode = 'off', want = { mode: 'off', intensity: 0, key: 0, slow: false, duck: false }, paused = false;
let step = 0, nextT = 0, timer = null;

export const musicOn = () => on;
export function setMusicOn(v) { on = v; localStorage.setItem('fdd:musica', v ? '1' : '0'); if (!v) stop(); }

// progressão menor da caverna (i – VI – III – VII), em semitons a partir da tônica
const PROG = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];
const KEYS = [0, 3, -2, 5, 2, -4];          // tom de cada fase (repete)
const ROOT = 57;                             // lá
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const BAIXO = [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];   // passos em que o baixo toca
const ARPEJO = [0, 1, 2, 1];

function setup() {
  const o = audioOut(); if (!o) return false;
  if (bus && ac === o.ac) return true;
  ac = o.ac;
  bus = ac.createGain(); bus.gain.value = 0;
  lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000;
  echo = ac.createDelay(1); echo.delayTime.value = 0.36;
  const fb = ac.createGain(); fb.gain.value = 0.32;
  const wet = ac.createGain(); wet.gain.value = 0.5;
  echo.connect(fb); fb.connect(echo); echo.connect(wet); wet.connect(lp);
  bus.connect(lp); lp.connect(o.master);
  return true;
}

function note(t, midi, dur, { type = 'sine', vol = 0.05, attack = 0.01, echoed = false, cutoff = 0 } = {}) {
  const pitch = want.slow ? 0.75 : 1;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = hz(midi) * pitch;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = g;
  if (cutoff) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; g.connect(f); out = f; }
  o.connect(g); out.connect(bus); if (echoed) out.connect(echo);
  o.start(t); o.stop(t + dur + 0.05);
}
function kick(t, vol) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + 0.2);
}
let noiseBuf = null;
function hat(t, vol) {
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, Math.ceil(ac.sampleRate * 0.05), ac.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  const f = ac.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
  s.connect(f); f.connect(g); g.connect(bus); s.start(t);
}

// toca o passo (semicolcheia) n no tempo t
function play(n, t, sixteenth) {
  const bar = Math.floor(n / 16), s = n % 16;
  const ch = PROG[bar % 4], root = ROOT + (mode === 'game' ? KEYS[want.key % KEYS.length] : 0);
  const barLen = sixteenth * 16;
  if (mode === 'menu') {
    if (s === 0) for (const c of ch) note(t, root - 12 + c, barLen * 1.1, { type: 'triangle', vol: 0.022, attack: 0.9, cutoff: 900 });
    if (s % 4 === 0 || (s === 10 && bar % 2)) {
      const k = (s / 2 + bar) % 3, oct = s === 12 ? 24 : 12;
      note(t, root + oct + ch[Math.floor(k)], 1.4, { vol: 0.03, attack: 0.005, echoed: true });
    }
    return;
  }
  // jogo
  const I = want.intensity;
  if (s === 0) for (const c of ch) note(t, root - 12 + c, barLen, { type: 'triangle', vol: 0.014, attack: 0.4, cutoff: 1100 });
  if (s === 0 || s === 8 || (I > 0.55 && (s === 4 || s === 12))) kick(t, 0.16);
  if (I > 0.12 && s % 4 === 2) hat(t, 0.025);
  if (I > 0.7 && s % 2 === 1) hat(t, 0.012);
  if (BAIXO[s]) note(t, root - 24 + (s === 11 ? ch[2] : ch[0]), sixteenth * 1.8, { type: 'triangle', vol: 0.07, attack: 0.005 });
  if (I > 0.3 && (I > 0.6 || s % 2 === 0)) {
    const c = ch[ARPEJO[s % 4]] + (s >= 8 ? 12 : 0);
    note(t, root + c, sixteenth * 0.9, { type: 'square', vol: 0.014, attack: 0.004, cutoff: 1500 + 1500 * I, echoed: s % 8 === 0 });
  }
}

function tick() {
  if (!ac || mode === 'off') return;
  if (document.hidden) { stop(); return; }   // app em segundo plano: o jogo não desenha, então ninguém mais avisaria a música
  const bpm = (mode === 'menu' ? 74 : 100 + 22 * want.intensity) * (want.slow ? 0.55 : 1);
  const sixteenth = 60 / bpm / 4;
  if (nextT < ac.currentTime) nextT = ac.currentTime + 0.05;
  while (nextT < ac.currentTime + 0.15) { play(step, nextT, sixteenth); step++; nextT += sixteenth; }
}

function stop() {
  if (bus && ac) { bus.gain.cancelScheduledValues(ac.currentTime); bus.gain.setTargetAtTime(0, ac.currentTime, 0.15); }
  mode = 'off';
  if (timer) { clearInterval(timer); timer = null; }
}

// chamado a cada quadro pelo jogo: {mode: 'menu' | 'game' | 'off', intensity 0..1, key, slow, duck}
export function musicUpdate(w) {
  want = w;
  const m = !on || paused || document.hidden ? 'off' : w.mode;
  if (m === 'off') { if (mode !== 'off') stop(); return; }
  if (!setup()) return;
  if (m !== mode) {
    mode = m; step = 0; nextT = ac.currentTime + 0.1;
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setValueAtTime(0.0001, ac.currentTime);
    bus.gain.linearRampToValueAtTime(1, ac.currentTime + 1.2);
    if (!timer) timer = setInterval(tick, 25);
  }
  // batida: abafa e abaixa; voltando, abre de novo
  const f = w.duck ? 450 : 9000, g = w.duck ? 0.35 : 1;
  if (Math.abs(lp.frequency.value - f) > 1) lp.frequency.setTargetAtTime(f, ac.currentTime, 0.2);
  if (!w.duck && bus.gain.value < 0.3 && mode !== 'off') bus.gain.setTargetAtTime(1, ac.currentTime, 0.3);
  if (w.duck && bus.gain.value > g + 0.05) bus.gain.setTargetAtTime(g, ac.currentTime, 0.2);
}
// anúncios têm som próprio: a música para enquanto passam
export function musicPause(p) { paused = p; if (p) stop(); }
muteListeners.push((m) => { if (m) stop(); });
