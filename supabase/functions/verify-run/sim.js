// Simulação determinística: a mesma caverna e a mesma física em qualquer aparelho.
// Regra de ouro: aqui só entram + - * / e comparações (nada de Math.sin etc.),
// para que um fantasma (lista de toques) reproduza exatamente a mesma corrida.

export const GEN_VERSION = 1;  // versão das cavernas antigas (até V2_FROM)
// A partir de V2_FROM as cavernas mudam de jeito a cada trecho (versão 2). Antes disso, tudo igual.
export const V2_FROM = '2027-01-01';
export const genVersion = (dayKey) => (dayKey >= V2_FROM ? 2 : 1);
// Regra da corrida (vai para o servidor como "versão"): 1 e 2 são as corridas antigas, com o mesmo número da
// caverna. A 3 é a largada protegida: a caverna do dia continua a mesma, mas a corrida começa mais devagar e,
// até PROT_M metros, encostar na margem ou num obstáculo faz quicar em vez de bater; e o cristal vale moedas.
// Fantasmas de regras diferentes não se misturam (o servidor separa pela versão).
export const RUN_VERSION = 3;
export const PROT_M = 100;
export const H = 600;          // altura do mundo
export const SEG = 24;         // largura de cada segmento da caverna
export const R = 11;           // raio do bonequinho
const RADIUS = R;
export const START_X = 200;
export const FPS = 60;

const GRAVITY = 0.42;
const THRUST = 0.42;
const MAX_VY = 6.5;
const START_SLOW = 1;           // quanto a largada é mais lenta (some aos poucos até PROT_M)
const BOUNCE = 4;               // impulso ao quicar na margem
export const REVIVE_INV = 90;  // quadros de invencibilidade após reviver

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// Jeitos de trecho (só na versão 2). w: largura, n: irregularidade, c: curvas,
// o: espaço entre obstáculos (maior = menos), p: chance de par de obstáculos, ch: salões (alarga e aperta).
export const STYLE_W = 3000;   // igual a uma fase de cor (150 m)
const STYLE_NONE = { id: 'v1', w: 1, n: 1, c: 1, o: 1, p: 1, ch: false };
export const CAVE_STYLES = [
  { id: 'classica', name: 'Clássica', w: 1, n: 1, c: 1, o: 1, p: 1, ch: false },
  { id: 'serpente', name: 'Serpente', w: 1.1, n: 0.8, c: 1.6, o: 1.2, p: 0.8, ch: false },
  { id: 'saloes', name: 'Salões', w: 1, n: 0.7, c: 1, o: 1.1, p: 1, ch: true },
  { id: 'estreita', name: 'Túnel apertado', w: 0.88, n: 0.6, c: 0.9, o: 1.5, p: 0.4, ch: false },
  { id: 'espinhos', name: 'Espinheiro', w: 1.18, n: 1, c: 0.8, o: 0.78, p: 1.25, ch: false },
  { id: 'respiro', name: 'Respiro', w: 1.2, n: 0.6, c: 0.6, o: 1.7, p: 0.5, ch: false },
];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const PROT_X = START_X + PROT_M * 20;
export const meters = (x) => Math.max(0, Math.floor((x - START_X) / 20));

export class Cave {
  constructor(dayKey, rule = RUN_VERSION) {
    this.v = genVersion(dayKey);
    this.rule = rule;            // regra da corrida (não muda o desenho da caverna)
    this.seed = hashStr(`fase-do-dia:v${this.v}:${dayKey}`);
    this.srng = mulberry32(hashStr(`wisp-trechos:v2:${dayKey}`)); this.styles = [];
    this.rng = mulberry32(this.seed);
    this.top = []; this.bot = [];
    this.obs = [];               // {x, w, top:boolean, tip}
    this.pending = [];
    this.c = H / 2; this.w = 400; this.cv = 0;
    this.nextObs = 1500;
    this.hue = this.seed % 360;
    this.ensure(400);
  }

  diff(x) { return Math.min(1, x / 36000); }

  ensure(n) {
    const r = this.rng;
    while (this.top.length <= n) {
      const i = this.top.length, x = i * SEG, d = this.diff(x);
      const st = this.v >= 2 ? this.styleAt(x) : STYLE_NONE;
      if (i < 30) { this.c = H / 2; this.w = 400; }
      else {
        let wt = (370 - 210 * d) * st.w;
        if (st.ch) { const ph = (i % 56) / 56; wt += ((ph < 0.5 ? ph * 2 : 2 - ph * 2) - 0.5) * 190; }
        this.w += (wt + (r() - 0.5) * 140 * (0.4 + d) * st.n - this.w) * 0.08;
        this.w = clamp(this.w, 165, 420);
        this.cv += (r() - 0.5) * (1.6 + 4 * d) * st.c;
        const mv = (4 + 7 * d) * st.c;
        this.cv = clamp(this.cv, -mv, mv) * 0.96;
        this.c += this.cv;
        const lo = this.w / 2 + 16, hi = H - this.w / 2 - 16;
        if (this.c < lo) { this.c = lo; this.cv = -this.cv * 0.5; }
        if (this.c > hi) { this.c = hi; this.cv = -this.cv * 0.5; }
      }
      this.top.push(this.c - this.w / 2);
      this.bot.push(this.c + this.w / 2);

      // obstáculos: decididos agora, finalizados 3 segmentos depois (para medir a folga real)
      if (x >= this.nextObs) {
        const pair = d > 0.15 && r() < (0.15 + 0.35 * d) * st.p;
        const firstTop = r() < 0.5;
        const gap = 205 - 75 * d + r() * 30;
        this.pending.push({ i, top: firstTop, gap });
        if (pair) this.pending.push({ i: i + 6 + Math.floor(r() * 3), top: !firstTop, gap: gap + 10 });
        this.nextObs = x + (1300 - 760 * d) * (0.7 + 0.6 * r()) * st.o;
      }
      for (let k = this.pending.length - 1; k >= 0; k--) {
        const p = this.pending[k];
        if (i < p.i + 2) continue;
        this.pending.splice(k, 1);
        let t = -1e9, b = 1e9;
        for (let j = p.i - 1; j <= p.i + 2; j++) { t = Math.max(t, this.top[j]); b = Math.min(b, this.bot[j]); }
        if (b - t < p.gap + 30) continue;            // sem espaço: não coloca
        const tip = p.top ? b - p.gap : t + p.gap;
        this.obs.push({ x: p.i * SEG, w: 30, top: p.top, tip });
        this.obs.sort((a, c) => a.x - c.x);
      }
    }
  }

  // jeito do trecho (versão 2): um por fase de cor (150 m), sorteado no dia; o primeiro é sempre o clássico
  styleAt(x) {
    const k = x < START_X ? 0 : Math.floor((x - START_X) / STYLE_W);
    while (this.styles.length <= k) {
      const n = this.styles.length;
      if (n === 0) { this.styles.push(CAVE_STYLES[0]); continue; }
      const prev = this.styles[n - 1];
      let pick;
      do { pick = CAVE_STYLES[1 + Math.floor(this.srng() * (CAVE_STYLES.length - 1))]; } while (pick === prev);
      this.styles.push(pick);
    }
    return this.styles[k];
  }

  topAt(x) {
    const f = x / SEG; let i = Math.floor(f); if (i < 0) i = 0;
    this.ensure(i + 4);
    return this.top[i] + (this.top[i + 1] - this.top[i]) * (f - i);
  }
  botAt(x) {
    const f = x / SEG; let i = Math.floor(f); if (i < 0) i = 0;
    this.ensure(i + 4);
    return this.bot[i] + (this.bot[i + 1] - this.bot[i]) * (f - i);
  }

  // primeiro obstáculo cujo fim está além de x
  firstObsFrom(x) {
    const o = this.obs; let lo = 0, hi = o.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (o[m].x + o[m].w < x) lo = m + 1; else hi = m; }
    return lo;
  }

  hits(x, y, R = RADIUS) {
    for (const sx of [x - R * 0.7, x, x + R * 0.7]) {
      if (y - R < this.topAt(sx) || y + R > this.botAt(sx)) return true;
    }
    this.ensure(Math.floor((x + R) / SEG) + 4);
    for (let k = this.firstObsFrom(x - R); k < this.obs.length; k++) {
      const o = this.obs[k];
      if (o.x > x + R) break;
      const y0 = o.top ? -1e4 : o.tip, y1 = o.top ? o.tip : 1e4;
      const cx = clamp(x, o.x, o.x + o.w), cy = clamp(y, y0, y1);
      const dx = x - cx, dy = y - cy;
      if (dx * dx + dy * dy < R * R) return true;
    }
    return false;
  }
}

export class Runner {
  // pw (opcional): os poderes do dia. Quem passa por um deles o pega; o "encolher" muda a colisão,
  // por isso fica na simulação (o fantasma de quem pegou também encolhe na reprodução).
  constructor(cave, pw = null) {
    this.cave = cave; this.f = 0; this.x = START_X; this.y = H / 2;
    this.vy = 0; this.hold = false; this.inv = 0;
    this.pw = pw; this.pk = 0; this.mini = 0; this.ev = null; this.took = [];
    this.bump = 0;               // quicou neste quadro: 1 margem, 2 obstáculo
    this.goal = null;            // desviando de um obstáculo: altura do vão
  }
  speed() {
    const v = 4 + Math.min(4, (this.x - START_X) / 9000);
    return this.isProtected() ? v - START_SLOW * (1 - (this.x - START_X) / (PROT_X - START_X)) : v;
  }
  isProtected() { return this.cave.rule >= 3 && this.x < PROT_X; }
  // avança um quadro; devolve true se bateu
  step() {
    this.bump = 0;
    if (this.goal !== null) return this.dodge();
    this.vy = clamp(this.vy + (this.hold ? -THRUST : GRAVITY), -MAX_VY, MAX_VY);
    this.y += this.vy;
    this.x += this.speed();
    this.f++;
    this.ev = null;
    if (this.mini > 0) this.mini--;
    if (this.pw) this.grab();
    if (this.inv > 0) { this.inv--; return false; }
    if (this.isProtected()) { this.bounce(); return false; }
    return this.cave.hits(this.x, this.y, this.mini > 0 ? R * MINI_K : R);
  }
  // trecho protegido: a margem devolve a capi para dentro; o obstáculo a segura e ela escorrega até o vão
  bounce() {
    const cv = this.cave, x = this.x;
    cv.ensure(Math.floor((x + R) / SEG) + 4);
    for (let k = cv.firstObsFrom(x - R); k < cv.obs.length; k++) {
      const o = cv.obs[k];
      if (o.x > x + R) break;
      if (o.top ? this.y - R >= o.tip : this.y + R <= o.tip) continue;
      const t = o.top ? o.tip : cv.topAt(o.x), b = o.top ? cv.botAt(o.x) : o.tip;
      this.goal = (t + b) / 2; this.bump = 2; this.vy = 0;
      if (o.x - R - 2 < this.x) this.x = Math.max(START_X, o.x - R - 2);
      return;
    }
    let t = -1e9, b = 1e9;
    for (const sx of [x - R * 0.7, x, x + R * 0.7]) { t = Math.max(t, cv.topAt(sx)); b = Math.min(b, cv.botAt(sx)); }
    if (this.y < t + R) { this.y = t + R; this.vy = BOUNCE; this.bump = 1; }
    else if (this.y > b - R) { this.y = b - R; this.vy = -BOUNCE; this.bump = 1; }
  }
  // parado na frente do obstáculo, vai até a altura do vão (nunca bate)
  dodge() {
    this.f++; this.ev = null;
    if (this.mini > 0) this.mini--;
    const d = this.goal - this.y;
    this.y += clamp(d, -8, 8); this.vy = 0;
    if (d <= 8 && d >= -8) this.goal = null;
    return false;
  }
  grab() {
    const L = this.pw.list, reach = R + POWER_R;
    this.pw.ensure(this.x + reach);
    while (this.pk < L.length && L[this.pk].x < this.x - reach) this.pk++;
    const p = L[this.pk];
    if (!p || p.x > this.x + reach) return;
    const dx = p.x - this.x, dy = p.y - this.y;
    if (dx * dx + dy * dy > reach * reach) return;
    this.ev = p.kind; this.took.push(this.pk); this.pk++;
    if (p.kind === 'mini') this.mini = MINI_F;
  }
  revive() {
    this.y = (this.cave.topAt(this.x) + this.cave.botAt(this.x)) / 2;
    this.vy = 0; this.hold = false; this.inv = REVIVE_INV;
  }
}

// Reprodução de um fantasma: rec = {inputs:[quadros em que o toque mudou], revives:[quadros], death_frame}
export class Ghost {
  constructor(cave, rec, pw = null) {
    this.r = new Runner(cave, pw); this.rec = rec; this.k = 0;
    this.dead = false; this.gone = false; this.invalid = false;
  }
  step() {
    if (this.dead || this.gone) return false;
    const r = this.r, ins = this.rec.inputs;
    while (this.k < ins.length && ins[this.k] === r.f) { r.hold = !r.hold; this.k++; }
    const hit = r.step();
    if (hit) {
      if (this.rec.revives.includes(r.f)) { r.revive(); return false; }
      this.dead = true;
      if (r.f !== this.rec.death_frame) this.invalid = true;
      return true;
    }
    if (r.f >= this.rec.death_frame) {
      // o registro acabou sem batida (bot que sobreviveu ou dado adulterado): some sem explodir
      this.gone = true;
      if (!this.rec.survived) this.invalid = true;
    }
    return false;
  }
}

const BOT_SKINS = ['classico', 'classico', 'classico', 'classico', 'lava', 'limo', 'neon', 'ouro', 'arco'];

// Bot com habilidade variável — usado no modo demo para simular "o mundo" antes do backend existir.
export function makeBot(cave, seed, maxF = FPS * 150) {
  const rng = mulberry32(seed);
  const skill = Math.pow(rng(), 1.5);
  const look = 40 + skill * 110;
  const react = 2 + Math.floor((1 - skill) * 8);
  const err = (1 - skill) * 110 + 14;
  const lead = 4 + skill * 8;
  const slip = 0.004 * (1 - skill) + 0.0008;   // chance por quadro de "vacilar"
  let slipT = 0;
  const r = new Runner(cave);
  const inputs = [];
  let want = false, bias = 0, died = false;
  while (r.f < maxF) {
    if (r.f % react === 0) {
      bias = (bias + (rng() - 0.5) * err * 0.6) * 0.9;
      const tx = r.x + look;
      let t = cave.topAt(tx), b = cave.botAt(tx);
      for (let k = cave.firstObsFrom(r.x); k < cave.obs.length; k++) {
        const o = cave.obs[k];
        if (o.x > tx + 30) break;
        if (o.top) t = Math.max(t, o.tip); else b = Math.min(b, o.tip);
        break;
      }
      const target = (t + b) / 2 + bias + (rng() - 0.5) * err;
      want = r.y + r.vy * lead > target;
    }
    if (slipT > 0) { slipT--; want = !want; }
    else if (rng() < slip) slipT = 6 + Math.floor(rng() * 14);
    if (want !== r.hold) { inputs.push(r.f); r.hold = want; }
    if (r.step()) { died = true; break; }
  }
  return {
    inputs, revives: [], death_frame: r.f, distance: meters(r.x),
    skin: BOT_SKINS[Math.floor(rng() * BOT_SKINS.length)], survived: !died, bot: true,
  };
}

// ---------- coletáveis ----------
// Moedas (para a loja) e cristais de XP (somam pontos no ranking). As posições vêm de um sorteio
// próprio do dia, separado do da caverna: a caverna, os fantasmas e o ranking antigo não mudam.
export const ITEM_XP = 10;         // regras 1 e 2: pontos por cristal
export const GEM_COINS = 5;        // regra 3: o ranking é só distância e o cristal vale moedas
export const ITEM_R = 10;          // raio de coleta somado ao do jogador
export class Items {
  constructor(cave, dayKey) {
    this.cave = cave;
    this.rng = mulberry32(hashStr(`wisp-itens:v1:${dayKey}`));
    this.list = [];                // {x, y, kind: 'coin' | 'xp'} em ordem de x
    this.nextX = 900;
  }
  // faixa livre na altura x (paredes e pontas de estalactite)
  free(x) {
    const cv = this.cave;
    let t = cv.topAt(x), b = cv.botAt(x);
    for (let k = cv.firstObsFrom(x - 60); k < cv.obs.length; k++) {
      const o = cv.obs[k];
      if (o.x > x + 60) break;
      if (o.top) t = Math.max(t, o.tip); else b = Math.min(b, o.tip);
    }
    return [t + R + 10, b - R - 10];
  }
  ensure(x) {
    const r = this.rng, cv = this.cave;
    while (this.nextX < x) {
      const x0 = this.nextX;
      cv.ensure(Math.floor((x0 + 300) / SEG) + 16);  // obstáculos por perto já decididos
      const d = cv.diff(x0);
      if (r() < 0.26 + 0.08 * d) {
        // cristal: perto de uma parede ou de uma ponta — vale arriscar
        const [t, b] = this.free(x0);
        if (b - t > 20) { const e = (b - t) * 0.1; this.list.push({ x: x0, y: r() < 0.5 ? t + e : b - e, kind: 'xp' }); }
      } else {
        // trilha de moedas que acompanha o formato da caverna
        const n = 4 + Math.floor(r() * 3), f = 0.2 + r() * 0.6;
        for (let i = 0; i < n; i++) {
          const xi = x0 + i * 34, [t, b] = this.free(xi);
          if (b - t > 0) this.list.push({ x: xi, y: t + (b - t) * f, kind: 'coin' });
        }
      }
      this.nextX = x0 + 280 + r() * 300 - 100 * d;
    }
  }
  // primeiro item com x >= x0
  from(x0) {
    const a = this.list; let lo = 0, hi = a.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (a[m].x < x0) lo = m + 1; else hi = m; }
    return lo;
  }
}

// ---------- poderes ----------
// Um poder especial a cada POWER_EVERY metros, sempre no mesmo lugar para todo mundo no dia.
// slow: câmera lenta (só o relógio do jogo; a simulação não muda)
// mini: encolhe o Wisp (cabe nas frestas) — muda a colisão, então é calculado aqui
// magnet: ímã que puxa moedas e cristais (só a coleta, fora da simulação)
export const POWER_EVERY = 500;
export const POWER_R = 16;
export const MINI_F = 360, MINI_K = 0.55;
export const POWER_KINDS = ['slow', 'mini', 'magnet'];
export class Powers {
  constructor(cave, dayKey) {
    this.cave = cave;
    this.rng = mulberry32(hashStr(`wisp-poderes:v1:${dayKey}`));
    this.list = []; this.k = 0; this.bag = [];
  }
  ensure(x) {
    const r = this.rng, cv = this.cave;
    for (;;) {
      const px = START_X + (this.k + 1) * POWER_EVERY * 20;
      if (px > x + 3000) break;
      this.k++;
      // sacola: os três tipos aparecem antes de qualquer um se repetir
      if (!this.bag.length) { this.bag = POWER_KINDS.slice(); for (let i = 2; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [this.bag[i], this.bag[j]] = [this.bag[j], this.bag[i]]; } }
      const kind = this.bag.pop();
      // um vão livre de obstáculos perto da marca, no meio da faixa livre
      cv.ensure(Math.floor((px + 400) / SEG) + 16);
      let x0 = px;
      for (let k = cv.firstObsFrom(px - 80); k < cv.obs.length; k++) {
        const o = cv.obs[k];
        if (o.x > x0 + 80) break;
        x0 = o.x + o.w + 90;
      }
      let t = cv.topAt(x0), b = cv.botAt(x0);
      const f = 0.3 + r() * 0.4;
      this.list.push({ x: x0, y: t + (b - t) * f, kind, i: this.k });
    }
  }
}
