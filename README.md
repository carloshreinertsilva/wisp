# Wisp! 👻

Uma caverna nova por dia, igual para todo mundo (vira à meia-noite de Brasília). Um toque só: segura para subir, solta para descer.
Você voa junto com os fantasmas de quem já jogou hoje e vê todos explodindo nos mesmos pontos.

## No ar

https://fase-do-dia.vercel.app (Vercel, projeto fase-do-dia, publicado direto pelos arquivos).

## Rodar

```
python -m http.server 5173
```
Abra http://localhost:5173. Parâmetros úteis: `?dia=2026-12-25` (outro dia), `?bots=50`, `?debug` (expõe `window.__fdd`).

## Estrutura

- `src/sim.js`: caverna e física **determinísticas** (só + − × ÷). Um fantasma é só a lista de quadros em que o toque mudou; o replay reproduz a corrida exata.
- `src/main.js`: desenho, telas, compartilhar, anúncios simulados, skins.
- `src/net.js` + `config.js`: Supabase via REST. Com `supabaseUrl` vazio, o jogo roda em **modo demo** (300 bots simulados).
- `supabase/schema.sql`: tabela `ghosts` + RPCs `submit_ghost`, `ghost_sample` (amostra estratificada por distância) e `day_rank` (percentil geral e por país).
- `supabase/002_ranking.sql`: apelidos (`players`, `set_nick`) e ranking do dia (`day_top`).
- `supabase/003_nick_filter.sql`: filtro de palavrão (`nick_ok`). Para barrar uma palavra nova, inclua na lista e rode o arquivo de novo; apelidos antigos que caírem no filtro aparecem como "Jogador" no ranking.

## Mudou a geração da caverna ou a física?

Aumente `GEN_VERSION` em `src/sim.js`. Fantasmas de versões antigas deixam de ser carregados (eles não reproduziriam igual).

## Próximos passos

1. Ajustar a sensação do controle no celular (gravidade, velocidade máxima, curva de dificuldade).
2. Criar o projeto Supabase, aplicar `schema.sql` e preencher `config.js`.
3. Hospedar (Vercel/Netlify) e criar o cartão de compartilhar em imagem.
4. Antitrapaça: validar fantasmas no servidor (Edge Function rodando `sim.js`) e limitar envios.
5. Loja de skins, anúncios reais (AdSense/AdMob) e empacotamento como app (Capacitor).
