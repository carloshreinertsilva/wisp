// Funções que faltam no WebView de celulares antigos ou sem atualização. Tem que ser o primeiro import do jogo.
// roundRect só existe do Chrome 99 em diante (e do Safari 16); sem ela o desenho dava erro e o jogo congelava.
export function roundRect(x, y, w, h, raio = 0) {
  const r = Array.isArray(raio) ? raio : [raio];
  let [a, b = a, c = a, d = b] = r;   // cantos: cima-esquerda, cima-direita, baixo-direita, baixo-esquerda
  if (w < 0) { x += w; w = -w; [a, b, c, d] = [b, a, d, c]; }
  if (h < 0) { y += h; h = -h; [a, b, c, d] = [d, c, b, a]; }
  // raios maiores que o lado encolhem todos juntos, como no navegador
  const k = Math.min(1, w / (a + b || 1), w / (c + d || 1), h / (a + d || 1), h / (b + c || 1));
  a *= k; b *= k; c *= k; d *= k;
  this.moveTo(x + a, y);
  this.lineTo(x + w - b, y); this.arcTo(x + w, y, x + w, y + b, b);
  this.lineTo(x + w, y + h - c); this.arcTo(x + w, y + h, x + w - c, y + h, c);
  this.lineTo(x + d, y + h); this.arcTo(x, y + h, x, y + h - d, d);
  this.lineTo(x, y + a); this.arcTo(x, y, x + a, y, a);
  this.closePath();
}
for (const C of [window.CanvasRenderingContext2D, window.Path2D]) {
  if (C && !C.prototype.roundRect) C.prototype.roundRect = roundRect;
}
