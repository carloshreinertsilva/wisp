# CapiWisp! — ficha da Google Play

> Desde 12/12/2026 o jogo se chama **CapiWisp!**. Os textos atuais da ficha (pt-BR, en-US, es-419) ficam em `distribution/ficha/<idioma>/` e são enviados pelo workflow "Android: ficha da Play Store" (`tool/play_ficha.py`), junto com o ícone, o destaque e as capturas de `loja/`. Os textos abaixo são os da época do Wisp! e ficam só como histórico.

## Detalhes do app
- **Nome do app** (até 30): `CapiWisp!`
- **Pacote:** `br.dev.chstech.wisp`
- **Idioma padrão:** Português (Brasil) – pt-BR
- **Tipo:** Jogo · **Categoria:** Arcade · **Gratuito** · **Contém anúncios:** sim
- **Tags sugeridas:** Arcade, Casual, Um toque, Competitivo, Para um jogador
- **E-mail de contato:** contato@chstech.dev.br
- **Site:** https://fase-do-dia.vercel.app
- **Política de privacidade:** https://fase-do-dia.vercel.app/privacidade.html

## Descrição curta (até 80)
Uma caverna nova por dia. Segure para voar e passe os fantasmas de todo mundo!

## Descrição completa (até 4000)
Todo dia nasce uma caverna nova, a mesma para todo mundo. Você tem um dedo, um fantasminha e uma missão: ir o mais longe que conseguir.

Segure a tela para subir, solte para descer. Simples de aprender, difícil de largar.

👻 VOE COM OS FANTASMAS DE QUEM JÁ JOGOU
Cada corrida de outro jogador vira um fantasma que voa junto com você. Dá para ver onde todo mundo bateu e passar por eles, um por um. Quanto mais gente joga, mais cheia fica a caverna.

🏆 COMPARE E DESAFIE
Ao final de cada corrida você vê quantos jogadores deixou para trás e a sua posição no ranking do dia. Compartilhe o resultado com os amigos no WhatsApp e desafie todo mundo a passar você.

💎 SUBA DE FASE
A cada 150 metros a caverna muda: Gruta Ametista, Mina Esmeralda, Fenda de Lava, Glaciar Azul, Recife Neon e Abismo Dourado. Cada fase é mais rápida que a anterior.

🔥 VOLTE AMANHÃ
À meia-noite a caverna muda e o ranking começa do zero. Jogue todo dia para manter a sua sequência acesa.

✨ DO SEU JEITO
Escolha a cor do seu fantasma. Ela aparece para todos que jogarem depois de você.

• Partidas rápidas, perfeitas para a fila do café
• Sem cadastro: é abrir e jogar
• Ranking diário, com apelido opcional
• Leve, com efeitos e sons caprichados

## Gráficos (pasta loja/)
- Ícone 512×512: `icone-512.png`
- Imagem de destaque 1024×500: `destaque-1024x500.png`
- Capturas do celular (1920×1080, jogo deitado): `captura-1.png` a `captura-7.png`

As imagens são geradas pelo próprio jogo com `scripts/make-icons.mjs` (ícone) e `scripts/loja-imagens.mjs` (destaque e capturas).
As capturas usam números de exemplo para o percentil (12 jogadores no dia) e para a sequência (7 dias).

## Conteúdo do app (respostas)
- **Política de privacidade:** URL acima.
- **Anúncios:** sim, o app contém anúncios (Google AdMob).
- **Acesso ao app:** todas as funções ficam disponíveis sem login.
- **Classificação de conteúdo:** jogo; sem violência realista, sem linguagem imprópria, sem drogas, sem jogos de azar.
  Há interação entre usuários? Os apelidos aparecem no ranking (não há chat). Não há compras dentro do app por enquanto.
- **Público-alvo:** 13 anos ou mais (13–15, 16–17, 18+). Não é dirigido a crianças.
- **Segurança dos dados:**
  - Coleta dados: sim. Compartilha: sim, com o Google AdMob (ID de publicidade).
  - Criptografia em trânsito: sim (HTTPS). Pedido de exclusão: sim, pelo e-mail de contato.
  - Tipos coletados:
    - *Identificadores do dispositivo ou outros IDs* (ID de publicidade pelo AdMob; ID anônimo do jogo): publicidade, funcionalidade do app.
    - *Atividade no app → outras ações* (partidas: toques e distância): funcionalidade do app. Não compartilhado.
    - *Informações pessoais → outras informações* (apelido opcional): funcionalidade do app. Opcional. Não compartilhado.
    - *Informações e desempenho do app → diagnóstico*: coletado pelo AdMob/SDK do Google, para publicidade e análise.
- **ID de publicidade:** sim, usado para anúncios (AdMob).
- **App de notícias / governo / saúde / financeiro:** não.

---

# Traduções da ficha (en-US e es-419)
Imagens: `loja/en/` e `loja/es/` (mesmos nomes da pasta `loja/`), geradas por `scripts/loja-imagens.mjs`.

## en-US
- **App name:** `Wisp!`
- **Short description (até 80):** A new cave every day. Hold to fly and pass everyone's ghosts!

**Full description:**

A new cave is born every day, the same one for everybody. You have one finger, a little ghost and one mission: go as far as you can.

Hold the screen to rise, let go to fall. Easy to learn, hard to put down.

👻 FLY WITH THE GHOSTS OF EVERYONE WHO PLAYED
Every other player's run becomes a ghost that flies right next to you. See where everyone crashed and pass them one by one. The more people play, the fuller the cave gets.

🏆 COMPARE AND CHALLENGE
After every run you see how many players you left behind and your spot in today's ranking. Share your result with friends and dare them to beat you.

💎 CLIMB THE STAGES
Every 150 meters the cave changes: Amethyst Grotto, Emerald Mine, Lava Rift, Blue Glacier, Neon Reef and Golden Abyss. Each stage is faster than the last.

🔥 COME BACK TOMORROW
At midnight the cave changes and the ranking starts over. Play every day to keep your streak alive.

✨ YOUR STYLE
Pick your ghost's color. It shows up for everyone who plays after you.

• Quick runs, perfect for the coffee line
• No sign-up: just open and play
• Daily ranking with an optional nickname
• Light, with polished effects and sounds

## es-419
- **Nombre:** `Wisp!`
- **Descripción breve (até 80):** Una cueva nueva cada día. ¡Mantén para volar y supera a los fantasmas de todos!

**Descripción completa:**

Cada día nace una cueva nueva, la misma para todos. Tienes un dedo, un fantasmita y una misión: llegar lo más lejos posible.

Mantén la pantalla para subir, suelta para bajar. Fácil de aprender, difícil de soltar.

👻 VUELA CON LOS FANTASMAS DE QUIENES YA JUGARON
Cada partida de otro jugador se convierte en un fantasma que vuela a tu lado. Mira dónde chocó cada uno y supéralos uno por uno. Cuanta más gente juega, más llena está la cueva.

🏆 COMPARA Y RETA
Al final de cada partida ves a cuántos jugadores dejaste atrás y tu lugar en el ranking del día. Comparte tu resultado con tus amigos en WhatsApp y rétalos a superarte.

💎 SUBE DE FASE
Cada 150 metros la cueva cambia: Gruta Amatista, Mina Esmeralda, Grieta de Lava, Glaciar Azul, Arrecife Neón y Abismo Dorado. Cada fase es más rápida que la anterior.

🔥 VUELVE MAÑANA
A la medianoche la cueva cambia y el ranking empieza de cero. Juega todos los días para mantener viva tu racha.

✨ A TU ESTILO
Elige el color de tu fantasma. Aparece para todos los que jueguen después de ti.

• Partidas rápidas, perfectas para la fila del café
• Sin registro: abre y juega
• Ranking diario, con apodo opcional
• Liviano, con efectos y sonidos cuidados
