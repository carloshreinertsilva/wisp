# Estatísticas do CapiWisp!

Tudo vai para o Google Analytics (Firebase, projeto `wisp-6aaad`). Código: `src/analytics.js` (envio),
`src/ads.js` (anúncios) e `src/main.js` (jogo). Teste: `node scripts/test-medidas.mjs`.
Com `?debug` ou no servidor local nada é enviado; com `?debug` os eventos ficam em `window.__eventos`.

## As perguntas e onde está a resposta

| Pergunta | Evento | Parâmetros |
|---|---|---|
| Quantos baixaram e abriram? | `first_open` (automático), `abertura` | `ms` (tempo de carregamento), `primeira`, `dias`, `streak`, `online` |
| Quantos instalaram e jogaram de verdade? | `primeira_partida`, `jogou_3`, `jogou_5`, `jogou_10` | uma vez por aparelho |
| Quantos chegam longe ou criam o hábito? | `fase_5`, `fase_10`, `seguidos_2`, `seguidos_3` (dias seguidos jogando) | uma vez por aparelho |
| Quantos compram "Remover anúncios"? | `compra_vista` → `compra_inicio` → `compra_fim` | `onde`, `resultado` |
| Quantos voltaram em outro dia? | `voltou` e o relatório de retenção | `dias` |
| Quantas partidas e como terminam? | `run_start`, `crash`, `run_end` | `distance`, `phase`, `seconds`, `touches`, `powers`, `revives` |
| Conquistam as estrelas do dia? | `estrela` (só quando é nova no dia), `chegada_1` (uma vez por aparelho) | `n` (1 a 3), `distance` |
| Ainda encostam na margem na largada? | `crash`, `run_end` | `quiques` (toques na margem ou em obstáculo até os 100 m), `estrelas` |
| Até que fase chegam? | `phase_reach` | `phase` |
| Quanto tempo jogam? | `tempo` (ao sair do app) | `jogando_s`, `tela_s`, `runs` |
| O que tocam? | `clique` | `botao`, `tela` |
| Que telas veem? | `screen_view` | `screen_name` |
| Quanto anúncio veem e por quanto tempo? | `ad_offer` → `ad_show` → `ad_close` | `tipo`, `onde`, `seconds`, `ganhou` |
| Quanto o anúncio rendeu? | `ad_revenue` | `value`, `currency`, `tipo`, `onde`, `precisao` |
| Faltou anúncio? | `ad_load_fail`, `ad_show_fail` | `tipo`, `formato` (`recompensado`, `intersticial`), `codigo` (código do AdMob: 3 = sem anúncio para mostrar; 0, 1 e 2 = erro interno, pedido inválido e rede), `motivo` (até 100 letras) |
| Tocaram no anúncio? | `anuncio_clique` | `tipo`, `onde` |
| Aceitam o lembrete? | `lembretes_pergunta` → `lembretes` | `ligado`, `origem` |
| Abrem pelo lembrete? | `lembrete_aberto`, `lembrete_ignorado` | `tipo` (`amanha`, `sequencia`, `volta3`, `volta7`) |
| Continuam depois de bater? | `revive_offer` → `revive_ad` ou `revive_decline` | `distance` |
| Gastam moedas? | `shop_view`, `shop_buy`, `shop_use`, `shop_coins_ad`, `coins_double_ad` | `kind`, `id`, `price` |
| Compartilham? | `share` | `distance`, `method` |
| O jogo quebrou? | `erro_js` | `msg`, `onde` |

Propriedades do jogador (para filtrar qualquer relatório): `partidas`, `dias`, `streak`, `lembretes`, `sem_anuncios`, `lang`, `equipe`.

**Aparelho da equipe:** em "Como jogar", toque 7 vezes seguidas no título. O aviso "Aparelho da equipe: ligado" confirma e a
propriedade `equipe` vira `sim`; repetir desliga (`nao`). O painel diário tira esses aparelhos das contas. Vale só dali em
diante, e reinstalar o jogo apaga a marca.

## Antes e depois da largada protegida

A partir da versão com largada protegida ninguém termina com menos de 100 m, então a distância mediana não se compara com a
de antes. Para saber se melhorou, comparar: quem passa de 300 m (era 24% das melhores marcas do dia, 14 a 21/12/2026),
`jogou_3` ÷ `first_open` (era 46%) e a volta no dia seguinte (era 7%).

## Limites do que dá para saber

- O Android não avisa se a pessoa **leu** uma notificação; o jogo sabe se ela abriu por ela (`lembrete_aberto`) ou
  se o lembrete chegou e ela não tocou nele (`lembrete_ignorado`, contado na abertura seguinte).
- Quem nunca mais abre o app não conta o lembrete ignorado.
- O número oficial de instalações é o do Play Console; `first_open` conta quem abriu.
- `ad_revenue` é a estimativa do AdMob por impressão. Se um dia o AdMob for vinculado ao Firebase, o Google passa a
  mandar `ad_impression` com o mesmo valor: não somar os dois.
- Medição de campanhas só no Android e só fora do Espaço Econômico Europeu, Reino Unido e Suíça (`medirCampanhas`).

## Cadastrar no Google Analytics (uma vez)

Administrador → Definições personalizadas. Sem isso o parâmetro é coletado, mas não aparece nos relatórios, e o cadastro não vale para trás.

- **Dimensões do evento:** `phase`, `botao`, `tela`, `tipo`, `onde`, `dias`, `origem`, `ligado`, `ganhou`, `kind`, `motivo`
- **Métricas do evento:** `distance`, `seconds`, `jogando_s`, `tela_s`
- **Dimensões do usuário:** `partidas`, `dias`, `streak`, `lembretes`, `equipe`
- **Eventos principais** (depois importados no Google Ads): `primeira_partida`, `jogou_3`, `jogou_5`, `seguidos_2`, `seguidos_3`, `fase_5`, `fase_10`

## Metas para decidir

| Número | Ruim | Meta |
|---|---|---|
| Instalou e jogou (`primeira_partida` ÷ `first_open`) | menos de 70% | 85% |
| Jogou 3 partidas (`jogou_3` ÷ `first_open`) | menos de 45% | 60% |
| Voltou no dia seguinte (D1) | menos de 20% | 30% |
| Voltou no 7º dia (D7) | menos de 4% | 8% |
| Ligou o lembrete (dos que viram a pergunta) | menos de 30% | 50% |

São metas nossas, para comparar semana a semana; não são médias oficiais do mercado.
