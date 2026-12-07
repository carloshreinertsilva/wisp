# Wisp! — revisão de design e monetização

Revisão feita em 07/12/2026 sobre o código de `src/sim.js`, `src/main.js`, `src/ads.js`, `src/net.js`, `config.js`, `index.html` e `supabase/*.sql`. O polimento visual em andamento (fontes, tela de título, fases a cada 500 m, sons) não foi avaliado; a seção 3 só complementa esse trabalho.

## Resumo

O gancho (caverna única do dia + fantasmas reais + cartão estilo Wordle) é bom e raro o bastante para sustentar o jogo. Quatro coisas travam o potencial hoje, nesta ordem:

1. **O ranking não é confiável.** O servidor aceita qualquer distância plausível sem reproduzir a corrida. Com apelidos públicos, o topo vira trapaça em poucos dias.
2. **"Passei 82% do Brasil" não mede o que diz.** O percentil é calculado sobre corridas, não sobre jogadores, e o país vem do idioma do aparelho.
3. **O reviver por anúncio entra no ranking.** Isso é "assistir para ganhar" e impede vender qualquer coisa ligada a reviver sem virar pay-to-win.
4. **A sequência de dias está escondida.** Ela existe, mas só na tela "Números", só no aparelho, e não aparece nem no menu nem no cartão.

Modelo de receita recomendado: anúncios leves (reviver com vídeo + intersticial com teto de tempo) e uma loja pequena e só cosmética, com "Sem anúncios" a R$ 14,90 como produto principal. Nunca vender tentativas, vantagens ou posição.

---

## 1. Conceito e retenção

### O que funciona
- Uma caverna por dia igual para todos dá assunto ("você passou do paredão dos 384 m?"). É o mesmo motor social do Wordle.
- Os X onde os outros bateram são a melhor ideia do jogo: ensinam o mapa e geram a sensação de "todo mundo morre aqui".
- O menu com os fantasmas de hoje voando ao fundo vende o conceito sem texto.

### O que está fraco ou confuso

**a) Os fantasmas não "correm" contra você.** Em `Runner.speed()` a velocidade depende só de `x`, então todo fantasma está sempre exatamente no mesmo `x` do jogador. Na tela eles formam uma coluna vertical sobre você; ninguém fica para trás nem passa à frente. A única coisa que acontece é eles sumirem. Isso é uma limitação boa de aceitar (mantém o determinismo), mas o jogo precisa narrar a ultrapassagem, porque ela não é visível:
- Trocar o subtítulo do HUD ("N fantasmas no ar · M já bateram") por um percentil ao vivo: **"Você está à frente de 63%"**, subindo a cada explosão. É o número do cartão sendo construído na frente do jogador.
- Marcos com destaque: ao passar 50%, 75%, 90%, 99% ("Top 10% do dia!"), com som e flash curto.
- Dar nome a poucos fantasmas (no máximo 3 a 5 na tela): os 3 primeiros do ranking, o seu melhor do dia e o "rival" logo acima de você. Quando um deles bate: "Você passou Morcego_Veloz".

**b) O percentil conta corridas, não pessoas.** `day_rank` faz `count(*)` na tabela `ghosts`, que recebe uma linha por partida. Quem joga 30 vezes pesa 30 vezes, e as suas próprias tentativas ruins inflam o seu resultado. Corrigir para o melhor resultado por `player_id` (como `day_top` já faz). Sem isso, a frase do cartão é contestável.

**c) "do Brasil" vem de `navigator.language`.** Um iPhone em inglês no Brasil vira "US"; um brasileiro em Lisboa vira "BR". Para o cartão, basta trocar a origem: usar o país pelo IP no servidor (cabeçalho da Vercel/Supabase Edge) ou, mais simples no lançamento, dizer "dos jogadores" até ter a origem certa.

**d) Tentativas ilimitadas diluem o momento "Wordle".** O Wordle funciona porque todos têm a mesma chance única. Aqui o ranking premia quem repete mais. Não recomendo limitar tentativas (mataria a sessão e a receita de anúncio), e sim separar dois números:
- **"De primeira"**: a distância da primeira corrida do dia. É o número justo e comparável; vira a linha principal do cartão.
- **"Melhor do dia"** com o número de tentativas: "Melhor: 840 m em 6 tentativas".
- No ranking, uma aba "De primeira" ao lado de "Geral". Custa uma coluna `attempt` no envio.

**e) A sequência está escondida e é frágil.** Ela é recalculada do `localStorage` em `renderStats()`. Recomendações:
- Mostrar a chama no menu, ao lado de "Caverna #N", e no cartão ("Sequência: 12 dias").
- Animar o incremento na tela de resultado da primeira corrida do dia.
- Guardar um resumo por jogador no servidor (dias jogados, sequência), ligado ao `player_id`, para sobreviver a reinstalação e à troca do site pelo app. No app, usar `@capacitor/preferences` em vez de `localStorage` para o `pid`: o iOS pode limpar o armazenamento da webview.
- Um "escudo" de sequência por semana, ganho jogando (não vendido), para o jogador não desistir ao perder um dia.

**f) O compartilhamento é só texto e o link leva ao site.** Um cartão em imagem (canvas → PNG, via `Share` com arquivo) com o perfil da caverna do dia, o ponto onde você bateu e a nuvem de X dos outros rende muito mais em WhatsApp e Instagram do que a barra de emojis. Manter o texto como alternativa. O link deve ir para uma página que detecta o aparelho e manda para a loja certa.

### O que acrescentar para trazer gente todo dia (em ordem de retorno por esforço)
1. **Notificação local diária** ("A caverna #14 abriu. 2.310 fantasmas já passaram por lá"), com horário escolhido pelo jogador e pedida depois da segunda sessão, não na primeira abertura. É o maior ganho de retenção D7 disponível, e ainda ajuda no argumento contra a diretriz 4.2 da Apple.
2. **Desafio de amigo por link**: "Bata meus 412 m" abre o jogo com o fantasma daquele amigo destacado e nomeado. Usa a infraestrutura que já existe (basta buscar o registro por id). É o recurso com maior potencial viral do jogo.
3. **Grupos privados** ("Ranking da firma", "Família"): código de 6 letras, ranking só do grupo. É o que mantém o Wordle vivo em grupos de WhatsApp.
4. **Caverna especial de domingo** com uma regra diferente (gravidade invertida, caverna estreita, sem obstáculos e mais rápida). Cuidado: cada variação precisa do seu `GEN_VERSION`/modo para os fantasmas continuarem reproduzindo.
5. **Replay do campeão**: assistir a corrida do 1º lugar de ontem. Já é possível com o `Ghost`; dá prestígio ao topo e ensina.
6. **Arquivo de cavernas passadas** (sem ranking): bom benefício para o pacote de apoiador (seção 4).

### Risco antes de divulgar: trapaça
`submit_ghost` só verifica `distance <= death_frame * 0.4 + 1`. Com a chave pública e um `curl`, qualquer um grava 28.800 m. O `Ghost` do cliente já detecta registros inválidos (`invalid`), mas nada é feito com isso. Mínimo necessário antes de promover o ranking:
- Edge Function que roda `sim.js` no servidor e só aceita a corrida se bater em `death_frame` com a distância informada (o README já prevê).
- Limite de envios por `player_id` e por IP.
- Botão "denunciar apelido" no ranking (também pedido pela Apple para conteúdo de usuário, diretriz 1.2).

---

## 2. Jogabilidade e dificuldade

Números medidos rodando `sim.js` (300 bots por dia, cavernas de 07 a 09/12):

| Distância | Tempo | Velocidade | Largura da caverna |
|---|---|---|---|
| 65 m (1º obstáculo, sempre) | 5,4 s | 4,1 px/quadro | ~355 |
| 250 m | 19,5 s | 4,6 | ~335 |
| 500 m | 36,8 s | 5,1 | ~300 |
| 1.000 m | 66 s | 6,2 | ~250 |
| 1.800 m (dificuldade máxima) | 104 s | 8,0 | 165–180 |

Mortes dos bots: cerca de 20% no primeiro obstáculo (65 m), mediana entre 190 e 250 m, e 8% a 14% chegam ao teto de 150 s (2.904 m). Bot não é gente, mas o formato da curva é claro.

### Primeira partida
- A largada é boa: 30 segmentos retos (~2 s), decolagem no primeiro toque, etiqueta "VOCÊ", fantasmas aparecendo aos poucos.
- **O primeiro obstáculo está cedo e é sempre no mesmo ponto** (`nextObs = 1500` fixo, 65 m, 5,4 s). Para quem nunca jogou, 5 segundos mal dão para entender a inércia. Sugestão: `nextObs = 2600` (cerca de 120 m, 10 s) e folga maior no primeiro (`gap` de 240). Exige subir `GEN_VERSION`.
- Falta ensinar a inércia. Nas 3 primeiras corridas (o contador `introRuns` já existe), mostrar uma mão animada "segure / solte" durante os primeiros 2 segundos e uma linha pontilhada curta indicando a trajetória prevista.
- A primeira morte deveria vir com uma frase de consolo específica ("78% batem antes dos 100 m na primeira vez") e o botão "Jogar de novo" como ação principal. Hoje o botão principal é "Compartilhar", que faz sentido só quando o resultado é bom (recorde do dia ou percentil alto).

### Curva de dificuldade
- A rampa até 1.800 m (104 s) é adequada. A partir daí `diff` e a velocidade ficam constantes: o jogo vira resistência pura. Para o topo do ranking não empatar em tédio, continuar apertando devagar depois de 1.800 m (por exemplo, velocidade de 8 para 9,5 até 4.000 m) ou criar um fim de caverna com linha de chegada (ver "Sessão").
- **Visão à frente em retrato é o ponto mais injusto.** Em `view()`, com um celular em pé a janela tem 380 unidades de largura e o jogador fica a ~114 da borda esquerda: sobram ~266 unidades. A 8 px/quadro isso dá 0,55 s de antecedência, e inverter a velocidade vertical de um extremo ao outro leva 31 quadros (0,52 s). No fim da rampa o jogo deixa de ser reflexo e passa a ser memorização. Como é só câmera, dá para corrigir sem tocar na simulação: afastar o zoom conforme a velocidade (largura mínima de 380 para ~520) e levar o jogador para ~22% da tela.
- Pares de obstáculos (`pair`) ficam a 6–8 segmentos (144–192 unidades). Em velocidade alta é o padrão que mais vai parecer "impossível". Aumentar a separação com a velocidade (por exemplo, `6 + floor(4 * d)` segmentos).
- A colisão já é generosa (círculo de raio 11 contra três amostras). Vale reduzir o raio de colisão para ~9 mantendo o desenho em 11: morrer "de raspão" é a maior fonte de sensação de injustiça nesse gênero, e ninguém reclama de sobreviver por um pixel.
- Gravidade e empuxo iguais (0,42) dão um controle previsível. Manter.

### Bots
- Com `botFill: 150`, 8% a 14% dos bots sobrevivem os 150 s e simplesmente somem em 2.904 m. Para quem chegar lá, parece defeito. Limitar a habilidade máxima dos bots ou fazê-los errar depois de certo ponto.
- No modo demo os bots contam no percentil; com o servidor ligado, não. Está certo, mas com poucos jogadores reais o percentil fica instável ("Passou 100% dos jogadores" com 4 pessoas). Mostrar o percentil só a partir de ~30 jogadores e, antes disso, "Você é o 3º de 4 hoje".

### Sessão
- Um iniciante morre em 5 a 20 s; um jogador médio em 20 a 60 s. Uma sessão típica deve ter 5 a 10 corridas, 3 a 6 minutos. Está no ponto para um jogo diário.
- Falta um motivo para parar satisfeito. Sugestão: **três metas do dia** fixas pela caverna (por exemplo 150 m, 400 m, 800 m, calibradas pelos percentis 40/75/95 de ontem), mostradas como três estrelas. Dão objetivo a quem nunca vai estar no ranking e fecham a sessão com sensação de dever cumprido.

### Reviver
Como está: uma vez por corrida, vídeo com recompensa, volta ao centro do túnel, contagem de 3 e 90 quadros de invencibilidade. Problemas:
1. **A corrida revivida vale igual no ranking.** Quem assiste a um vídeo em toda corrida tem vantagem sistemática. Recomendo que o ranking e o percentil usem a distância **até a primeira batida**, e que a distância após reviver valha para recorde pessoal, metas e estrelas. O quadro da primeira batida já é enviado (`revives[0]`); falta gravar a distância naquele ponto. Alternativa mínima: marcar no ranking as corridas com reviver.
2. **Invencibilidade longa demais em velocidade alta.** 90 quadros a 8 px/quadro atravessam 720 unidades, ou seja, 36 m grátis e um ou dois obstáculos. Usar ~45 quadros, e reposicionar o jogador no centro da passagem considerando o obstáculo próximo, não só o túnel.
3. **`run.reviveUsed = true` é marcado antes do anúncio.** Se o vídeo falhar ao abrir, o jogador perde o direito de reviver naquela corrida. Marcar só quando a recompensa for concedida.
4. **Oferta sem critério.** O botão aparece em toda morte, inclusive aos 20 m. Oferecer só quando vale a pena: a partir de ~60% do recorde do dia ou a menos de 15% de uma meta/estrela ("Faltavam 23 m para o seu recorde"). Converte mais e irrita menos.
5. Conferir no aparelho o `showRewarded` de `ads.js`: o `then` de `showRewardVideoAd()` marca `earned = true` mesmo sem o evento de recompensa. Dependendo da versão do plugin, fechar o vídeo antes do fim pode conceder o reviver.

---

## 3. Visual e sensação

Complementos ao polimento em andamento, sem repetir fontes, título e fases:

**Personagem**
- Hoje é um círculo com olhos. Dar forma de fantasminha (o ícone do título já existe) com cauda que ondula, inclinação pelo `vy` e "esticar e achatar" ao trocar de direção. É o que mais muda a percepção de qualidade por linha de código.
- Olhos que olham para o obstáculo mais próximo e arregalam quando a folga é pequena.

**Momentos**
- **Raspão**: passar a menos de ~8 unidades de parede ou obstáculo solta faíscas, um som curto e um toque háptico leve. Recompensa o risco sem mexer em pontuação.
- **Morte**: parar o tempo por 80–100 ms, flash branco, câmera lenta de ~300 ms, depois a explosão. Hoje são 650 ms fixos de tremor. Vibração forte no impacto (`@capacitor/haptics`, que ainda não está no `package.json`).
- **Ultrapassagem em massa**: quando muitos fantasmas morrem no mesmo ponto (os "paredões" do dia), um som em cascata e o percentil saltando no HUD. É o momento mais característico do jogo e hoje passa em silêncio.
- **Recorde ao vivo**: uma linha vertical discreta no ponto do seu recorde do dia e outra no do 1º lugar. Cruzar a sua dispara confete e som.
- **Mudança de fase a cada 500 m**: além da cor, um letreiro rápido ("Zona 2 · 500 m") e uma mudança de camada na música.

**Fantasmas**
- 300 fantasmas a 20% de opacidade numa coluna só viram uma mancha. Mostrar cerca de 60 nítidos e o resto como pontos pequenos; aumentar a opacidade de quem está perto de bater para o jogador ler o perigo.
- Os X poderiam virar pequenas lápides ou fumacinhas com contagem acumulada ("x37") quando muitos morrem no mesmo trecho. Um mapa de calor na parede comunica "aqui é difícil" a distância.

**Áudio**
- Um tom contínuo cujo timbre sobe ao segurar e desce ao soltar dá sensação física ao único controle do jogo.
- Música em camadas que entram com a distância. Opção de silenciar visível no menu, e respeitar a chave de silencioso do iPhone.

**Interface**
- Resultado: contagem animada da distância, a barra preenchendo quadrado a quadrado, o percentil chegando por último. O botão em destaque muda conforme o caso: recorde → Compartilhar; quase → Reviver; resto → Jogar de novo.
- "Jogar de novo" deve reiniciar em menos de meio segundo. Qualquer espera aqui custa corridas (e impressões de anúncio).
- Paralaxe de fundo com 2 ou 3 camadas (cristais, estalactites distantes) e poeira no ar dão profundidade com custo baixo.
- Travar em 60 quadros por segundo em aparelhos Android modestos vale mais do que qualquer efeito. Agrupar os fantasmas por cor em um único `fill` e trocar `fillRect` das partículas por sprites pré-desenhados.

---

## 4. Monetização

### Realidade dos números
Estimativa de mercado, não medida: no Brasil um vídeo com recompensa rende na ordem de US$ 2 a 6 por mil exibições no Android (mais no iOS) e um intersticial US$ 1 a 4. Com 1.000 jogadores ativos por dia e 4 anúncios por pessoa, isso dá perto de US$ 10 a 15 por dia. Anúncio só vira receita relevante com dezenas de milhares de jogadores diários; portanto, no começo, a prioridade é retenção e compartilhamento, e a loja serve para os fãs.

### O que é ético e não fere o ranking
| Item | Veredito |
|---|---|
| Skins, rastros, efeito de morte, estilo do X, moldura do apelido | Vender. Cosmético puro, e o comprador aparece para todos: é propaganda da loja. |
| "Sem anúncios" (compra única) | Vender. Produto principal. |
| Pacote de apoiador | Vender. Fãs de jogo pequeno gostam de apoiar. |
| Reviver por vídeo | Manter, desde que o ranking use a distância até a primeira batida. |
| Banner durante o jogo | Evitar. Rende pouco, enfeia, causa toques acidentais e piora a nota. No máximo no ranking/menu, e eu não colocaria. |
| Passe de temporada | Adiar. Exige conteúdo novo todo mês; só vale com público fiel acima de ~10 mil diários. |
| Tentativas extras, continuar pagando, moedas, caixas de sorte | Não vender. Quebram a justiça do dia e a confiança no cartão. |
| Assinatura | Não. Desproporcional para o tamanho do jogo. |

### Anúncios: ajustes concretos
- **Site**: `adsDemo: true` mostra "Anúncio simulado" com contagem para jogadores reais em fase-do-dia.vercel.app. É atrito sem receita. Desligar no site (ou trocar por um convite para instalar o app).
- **Intersticial**: hoje aparece ao tocar em JOGAR, antes da 4ª, 7ª... corrida. Um iniciante que morre em 10 s vê anúncio a cada meio minuto, e no pior momento (quando quer tentar de novo). Regras recomendadas:
  - nenhum intersticial nas 5 primeiras corridas de quem instalou hoje;
  - no mínimo 90 s desde o último anúncio de qualquer tipo e no mínimo 4 corridas;
  - nunca depois de um vídeo com recompensa na mesma corrida;
  - exibir na saída da tela de resultado (depois de ver o número), não entre o toque e o voo;
  - teto de 6 por dia por jogador.
- **Vídeo com recompensa**: além do reviver, um segundo uso que não afeta o ranking: "assista e use uma skin premium por hoje". Funciona como amostra grátis da loja.
- `admob.testing: true` precisa virar `false` na publicação. Vale uma verificação automática no script de build.

### Loja: o que vender e por quanto
| Produto | Tipo | Preço |
|---|---|---|
| **Sem anúncios** — remove intersticiais; reviver 1x por corrida sem vídeo | não consumível | R$ 14,90 |
| Skin avulsa (Ouro, Arco-íris, novas) | não consumível | R$ 4,90 |
| Rastro ou efeito de morte avulso | não consumível | R$ 4,90 |
| Pacote temático (skin + rastro + efeito; ex.: Halloween, Copa, Natal) | não consumível | R$ 9,90 |
| **Pacote Apoiador** — sem anúncios + 3 skins exclusivas + selo no ranking + arquivo de cavernas passadas | não consumível | R$ 29,90 |

Notas:
- "Reviver sem vídeo" dentro do Sem anúncios só é aceitável se a regra da primeira batida valer no ranking. Caso contrário, o pacote remove apenas intersticiais.
- Manter 4 ou mais skins grátis e acrescentar **skins conquistadas** (sequência de 7 e 30 dias, top 10% do dia, 1.000 m). Elas dão valor às pagas e motivo para voltar.
- Começar com 6 a 8 itens. Catálogo pequeno e bonito vende melhor do que grade cheia de cadeados.

### Onde oferecer
1. **Tela de Skins** vira a loja: prévia animada do item voando, preço no botão, "experimentar por hoje (vídeo)". Trocar o aviso "em breve na loja" assim que houver compra de verdade; enviar à Apple um app com item bloqueado e sem compra pode gerar rejeição por recurso incompleto (diretriz 2.1).
2. **Depois do 2º ou 3º intersticial**, uma linha discreta na tela de resultado: "Cansou de anúncio? Sem anúncios por R$ 14,90". Nunca em janela que bloqueia.
3. **No ranking**: tocar na skin de outro jogador mostra o item e o preço. É o melhor ponto de venda cosmética, porque nasce do desejo.
4. **No marco de sequência de 7 dias**: oferta do Pacote Apoiador com mensagem pessoal de quem fez o jogo.
5. Nunca na primeira sessão, nunca entre a morte e o "Jogar de novo".

### Requisitos das lojas
- **Compra no app obrigatória** para bens digitais (Apple 3.1.1, Google Play Billing). No Capacitor: RevenueCat (`@revenuecat/purchases-capacitor`, grátis até um bom volume e resolve validação de recibo) ou `cordova-plugin-purchase`.
- **Botão "Restaurar compras"** visível na loja/ajustes: exigência da Apple para não consumíveis.
- As compras hoje seriam marcadas em `localStorage` (`fdd:owned:*`), que qualquer um edita no site. Validar posse no servidor/RevenueCat; e o servidor deveria recusar skin premium de quem não comprou (hoje `submit_ghost` aceita qualquer `skin` que passe na expressão regular).
- **ATT e consentimento**: o fluxo UMP → ATT → SDK em `initAds()` está na ordem certa e o `NSUserTrackingUsageDescription` existe. Dois pontos: (1) hoje o pedido aparece na abertura do app, antes de o jogador ver o jogo; mover para depois da primeira corrida melhora a taxa de aceite e a primeira impressão; (2) o `Info.plist` tem só 1 `SKAdNetworkIdentifier`; incluir a lista completa publicada pelo Google para não perder receita no iOS.
- **Rótulos de privacidade (Apple) e Segurança dos dados (Google)**: declarar identificador de aparelho e dados de uso para publicidade (AdMob), e o apelido como conteúdo do usuário.
- **Apelidos**: o filtro de palavrão ajuda; acrescentar "denunciar" e a possibilidade de ocultar (diretriz 1.2).
- **Público**: não marcar como app para crianças (Famílias/Kids), senão as regras de anúncio mudam por completo. Classificação livre, público geral.

### Risco de rejeição 4.3 (e 4.2) na Apple
"Segure para subir numa caverna" é um gênero saturado, e a conta já teve o CapiBlocks rejeitado por 4.3. Para reduzir o risco:
- **Vender a diferença, não o gênero**: nome/subtítulo e as duas primeiras capturas de tela devem mostrar a multidão de fantasmas, os X e "uma caverna por dia para o Brasil inteiro". Evitar palavras como "flappy", "helicopter", "cave runner" em título e palavras-chave.
- **Nota para a revisão** explicando o mecanismo: replays determinísticos de jogadores reais, caverna diária única, ranking do dia. Incluir um vídeo curto.
- **Não reaproveitar** ícone, capturas, descrição ou estrutura de metadados do CapiBlocks. Identidade visual própria (o polimento em curso ajuda muito aqui).
- **Parecer app, não site embrulhado (4.2)**: háptica, notificação local diária, compartilhamento nativo com imagem, Game Center para o ranking/conquistas e, se couber, um widget com a sequência. Cada recurso nativo é um argumento.
- **Garantir conteúdo no dia da revisão**: o revisor vai abrir com poucos fantasmas reais. Os bots já cobrem isso; confirmar que o texto não diga "modo demo" nem "Anúncio simulado" no app.
- Enviar com a loja funcionando ou sem itens bloqueados.

### O que evitar
- Intersticial na abertura do app ou antes da primeira corrida do dia.
- Qualquer coisa paga que mude física, colisão, velocidade, visão à frente ou número de reviveres.
- Preço "de" riscado falso, contagem regressiva falsa, janela de oferta que reaparece.
- Anúncio com recompensa obrigatório para ver o próprio resultado ou o ranking.

---

## Top 10 próximos passos (impacto alto e esforço baixo primeiro)

1. **Percentil por jogador, não por corrida** (`day_rank` com melhor marca por `player_id`) e esconder o percentil com menos de ~30 jogadores. Esforço: 1 hora de SQL.
2. **Reviver fora do ranking**: ranking e percentil pela distância até a primeira batida; corrigir `reviveUsed` marcado antes do vídeo; invencibilidade de 90 para ~45 quadros.
3. **Regras do intersticial** (carência de 5 corridas, 90 s e 4 corridas entre anúncios, exibir depois do resultado) e desligar o anúncio simulado no site.
4. **Sequência visível** no menu, no resultado e no cartão; notificação local diária pedida na segunda sessão.
5. **HUD com percentil ao vivo** ("à frente de 63%") e marcos de 50/75/90/99%.
6. **Validação da corrida no servidor** (Edge Function rodando `sim.js`), limite de envios e "denunciar apelido". Obrigatório antes de divulgar o ranking.
7. **Primeiros 10 segundos mais gentis**: primeiro obstáculo a ~120 m, mão animada nas 3 primeiras corridas, raio de colisão 9, câmera mais aberta em velocidade alta. (Sobe `GEN_VERSION` uma vez; juntar tudo na mesma mudança.)
8. **Loja mínima**: Sem anúncios (R$ 14,90), skins a R$ 4,90, Pacote Apoiador (R$ 29,90), Restaurar compras, posse validada por RevenueCat. Remover o "em breve" antes de enviar à Apple.
9. **Cartão em imagem e desafio por link** com o fantasma do amigo destacado; "de primeira" e número de tentativas no cartão.
10. **Pacote anti-4.3 para a App Store**: háptica, Game Center, capturas e texto centrados nos fantasmas e na caverna diária, nota de revisão com vídeo, lista completa de SKAdNetwork e ATT depois da primeira corrida.
