// Copia o jogo (os mesmos arquivos do site) para www/, a pasta que o Capacitor empacota no app.
import { cpSync, rmSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'www');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const f of ['index.html', 'privacidade.html', 'app-ads.txt', 'config.js', 'src', 'icons', 'assets/fonts']) {
  cpSync(join(root, f), join(out, f), { recursive: true });
}
console.log('www/ pronto');
