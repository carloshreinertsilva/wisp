// Fecha o navegador de um teste em qualquer situação: fim normal, falha ou interrupção à força.
// O Edge se relança e o processo iniciado deixa de ser o dele, então a busca é pela pasta de perfil, que é única.
//   const perfil = criarPerfil('wisp-portal-');   vigiar(perfil) antes de abrir;   fechar(perfil) no finally
import { spawn, spawnSync } from 'node:child_process'; import { mkdtempSync, rmSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { basename, join } from 'node:path'; import { fileURLToPath } from 'node:url';

export const criarPerfil = (prefixo) => mkdtempSync(join(tmpdir(), prefixo));

export function fechar(perfil) {
  const nome = basename(perfil);
  if (!/^[\w-]{8,}$/.test(nome)) throw new Error('perfil inesperado: ' + nome);
  spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='msedge.exe' OR Name='chrome.exe'" | Where-Object { $_.CommandLine -like '*${nome}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`], { stdio: 'ignore', windowsHide: true });
  try { rmSync(perfil, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* a pasta temporária pode ficar; o navegador não */ }
}

// Um processo à parte espera o teste acabar e fecha o que sobrou. Nasce de um intermediário que
// termina logo, para não cair junto quando a árvore de processos do teste é encerrada.
const eu = fileURLToPath(import.meta.url);
const solto = (...args) => spawn(process.execPath, [eu, ...args], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
export const vigiar = (perfil) => solto('soltar', String(process.pid), perfil);

if (process.argv[1] === eu) {
  const [modo, pid, perfil] = process.argv.slice(2);
  if (modo === 'soltar') solto('vigiar', pid, perfil);
  if (modo === 'vigiar') {
    const vivo = () => { try { process.kill(Number(pid), 0); return true; } catch { return false; } };
    while (vivo()) await new Promise((r) => setTimeout(r, 500));
    fechar(perfil);
  }
}
