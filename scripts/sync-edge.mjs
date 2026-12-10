// Copia a simulação para a função do servidor (supabase/functions/verify-run).
// Rode depois de mudar src/sim.js ou src/verify.js:  node scripts/sync-edge.mjs
import { copyFileSync } from 'node:fs';
for (const f of ['sim.js', 'verify.js']) copyFileSync(`src/${f}`, `supabase/functions/verify-run/${f}`);
console.log('sim.js e verify.js copiados para supabase/functions/verify-run');
