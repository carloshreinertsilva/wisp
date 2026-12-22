// Gera a versão do jogo para a CrazyGames: dist/crazygames/ e dist/capiwisp-crazygames.zip.
//   node scripts/build-crazygames.mjs              Basic Launch (sem nenhum anúncio)
//   node scripts/build-crazygames.mjs --anuncios   Full Launch (anúncios só pelo SDK deles)
// O código do jogo é o mesmo do app e do site; mudam a página, o config.js e a entrada (src/portal-entrada.js).
import { cpSync, rmSync, mkdirSync, readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync, crc32 } from 'node:zlib';
import assert from 'node:assert/strict';
import { CONFIG } from '../config.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), dist = join(root, 'dist'), out = join(dist, 'crazygames');
const anuncios = process.argv.includes('--anuncios');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const f of ['src', 'assets/fonts', 'icons/icon-48.webp']) cpSync(join(root, f), join(out, f), { recursive: true });

// só o necessário para ler os filhotes do dia; sem AdMob, sem estatística, sem link de compartilhar
const { supabaseUrl, supabaseAnonKey, ghostLimit, botFill } = CONFIG;
writeFileSync(join(out, 'config.js'), `export const CONFIG = ${JSON.stringify({ supabaseUrl, supabaseAnonKey, ghostLimit, botFill, adsDemo: false, portal: { id: 'crazygames', anuncios } }, null, 2)};\n`);

let html = readFileSync(join(root, 'index.html'), 'utf8');
const trocar = (de, para) => { assert.equal(html.split(de).length, 2, `esperava achar uma vez: ${de}`); html = html.replace(de, () => para); };
trocar('<script type="module" src="src/main.js"></script>', '<script type="module" src="src/portal-entrada.js"></script>');
trocar('<link rel="icon"', '<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>\n<link rel="icon"');
// os quadros do portal têm até 684 px de altura fora da tela cheia: o menu em pé não cabe, o deitado sim
trocar('(orientation:landscape) and (max-height:560px)', '(orientation:landscape) and (max-height:740px)');
// a política de privacidade fica no site jogável, e aqui nada do jogador é guardado
const antes = html; html = html.replace(/ *<div class="small"><a href="https:\/\/wispgame[^\n]*\n/, ''); assert.notEqual(html, antes);
assert.ok(!/vercel\.app|(?:src|href)="\//.test(html), 'sobrou link para o site ou caminho absoluto');
writeFileSync(join(out, 'index.html'), html);

// zip simples, sem pacote de fora
const lista = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? lista(p) : [p]; });
const partes = [], indice = []; let pos = 0;
const arquivos = lista(out);
for (const p of arquivos) {
  const nome = Buffer.from(relative(out, p).replaceAll('\\', '/')), dados = readFileSync(p), z = deflateRawSync(dados, { level: 9 });
  const c = Buffer.alloc(26);   // campos comuns ao cabeçalho do arquivo e ao índice
  c.writeUInt16LE(20, 0); c.writeUInt16LE(0x800, 2); c.writeUInt16LE(8, 4); c.writeUInt16LE(0, 6); c.writeUInt16LE(0x21, 8);
  c.writeUInt32LE(crc32(dados), 10); c.writeUInt32LE(z.length, 14); c.writeUInt32LE(dados.length, 18); c.writeUInt16LE(nome.length, 22);
  const dir = Buffer.alloc(16); dir.writeUInt32LE(pos, 10 + 2);
  partes.push(Buffer.from('PK\x03\x04', 'latin1'), c, nome, z);
  indice.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), c, dir.subarray(2), nome);
  pos += 30 + nome.length + z.length;
}
const dirz = Buffer.concat(indice), fim = Buffer.alloc(22);
fim.write('PK\x05\x06', 0, 'latin1'); fim.writeUInt16LE(arquivos.length, 8); fim.writeUInt16LE(arquivos.length, 10);
fim.writeUInt32LE(dirz.length, 12); fim.writeUInt32LE(pos, 16);
const zip = Buffer.concat([...partes, dirz, fim]);
writeFileSync(join(dist, 'capiwisp-crazygames.zip'), zip);
console.log(`dist/capiwisp-crazygames.zip pronto: ${arquivos.length} arquivos, ${Math.round(zip.length / 1024)} KB, anúncios ${anuncios ? 'pelo SDK' : 'desligados'}`);
