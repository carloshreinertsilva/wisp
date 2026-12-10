// Junta sim.js + verify.js + index.ts num arquivo só (para colar no editor de Edge Functions do painel).
import { readFileSync, writeFileSync } from 'node:fs';
const d = 'supabase/functions/verify-run/';
const strip = (s) => s.replace(/^import .*$/gm, '').replace(/^export /gm, '');
const out = '// @ts-nocheck\n// Gerado por scripts/bundle-edge.mjs a partir de src/sim.js, src/verify.js e index.ts. Não edite aqui.\n'
  + strip(readFileSync('src/sim.js', 'utf8')) + '\n' + strip(readFileSync('src/verify.js', 'utf8')) + '\n'
  + strip(readFileSync(d + 'index.ts', 'utf8'));
writeFileSync('C:/Users/carlos/AppData/Local/Temp/claude/s/353136879828/scratchpad/verify-run.bundle.ts', out);
console.log(out.length);
