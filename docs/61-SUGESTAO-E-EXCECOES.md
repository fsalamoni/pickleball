# 61 — Exceções de formato (e, em seguida, sugerir modalidades e duplas)

> Pedido do dono em 2026-12-09. A ideia geral é que a plataforma analise
> inscritos, horários e quadras e **sugira** modalidades e duplas. Quando o
> número de inscritos não fecha o formato, ela oferece uma **exceção à regra**,
> e essa exceção aparece sempre com um aviso.
>
> **O que existe hoje** é a primeira parte: o **Americano com jogo de
> complemento** (flag `format_exceptions`, desligada por padrão). A sugestão de
> modalidades e duplas, as exceções dos outros formatos e o botão "Implementar"
> **ainda não existem**: são as próximas entregas, e este documento passa a
> descrevê-las quando o código delas entrar.

## 1. O problema: o Americano com 7

O Americano de grupo único faz cada atleta jogar **uma vez com cada um** dos
outros como dupla. A conta só fecha quando o número de atletas N deixa resto 0
ou 1 na divisão por 4 (4, 5, 8, 9, 12, 13…). Nos outros casos (6, 7, 10, 11,
14, 15…) a escala quase completa sempre deixa **exatamente uma dupla** sem
jogar junta, e os dois atletas dela fazem um jogo a menos.

Antes, a aba de sorteio só dizia que N não fechava (`explainStage` em `error`)
e o sorteio era recusado. Agora, com a flag ligada, ela oferece a exceção.

## 2. A exceção: jogo de complemento

Com a exceção, o sorteio gera a **escala quase completa**
(`americanoNearCompleteInit` em `domain/draw.js`, opção `americanoIncomplete`
do `generateDraw`). Nela cada dupla joga no máximo uma vez, sobra uma só e
ninguém joga duas vezes na mesma rodada. Depois, a **dupla que sobrou** faz
**um jogo de complemento**. A organização escolhe duas coisas.

**Contra quem a dupla joga** (`opponents`):

| Valor | O que é |
|---|---|
| `worst` (padrão) | os dois últimos colocados do grupo, depois de todos os critérios de desempate; só depois de todos os jogos do grupo terminarem |
| `random` | dois atletas sorteados do grupo |
| `manual` | dois atletas escolhidos pela organização |

**Como o jogo conta na classificação** (`count`):

| Valor | O que é |
|---|---|
| `drop_worst` (padrão) | para os dois chamados, o PIOR dos seus jogos é descartado: todos terminam com o mesmo número de jogos contados |
| `count_all` | todos os jogos contam, e os dois chamados ficam com um jogo a mais |
| `only_pair` | o jogo conta só para a dupla que faltou |

**Rating e DUPR não mudam por causa disso.** O jogo de complemento e o jogo
descartado na classificação são partidas de verdade e valem normalmente nos
rankings da plataforma e no envio ao DUPR (decisão do dono, 2026-12-09). O
descarte vale só para a TABELA do torneio.

A exceção vale para o Americano de **um turno só**. Com `round_robin_legs: 2`
a tela avisa e o sorteio recusa.

## 3. Onde aparece e quem mexe

- **Aba de sorteio**: o painel `AmericanoExceptionPanel`
  (`src/v2/components/tournament/`) fica nos DOIS ramos da aba, a fase única
  (`V2TournamentDrawTab`) e várias fases (`MultiPhaseDrawBlock`). O guarda
  `torneioRegras.test.js` cobra isso. O fluxo do painel:
  1. Antes do sorteio, quem administra o torneio, com a flag ligada, vê a
     oferta quando algum grupo tem um tamanho que não fecha.
  2. Ao escolher a exceção, define as duas regras.
  3. Depois do sorteio, o painel lista a dupla que ficou de fora em cada grupo
     e o botão **"Gerar jogo de complemento"**.
  4. As regras podem mudar até existir um jogo de complemento. "Voltar à regra
     normal" só aparece antes do sorteio.
- **Aviso "Exceção à regra"**: aparece sempre, com a flag ligada ou não, assim
  que a fase usa a exceção. Os lugares são:
  - o selo `ExceptionBadge` (`modules/tournament/components/`) em cada jogo de
    complemento, na lista de jogos (`V2MatchesBlock`), na aba de sorteio, na
    página pública `/p/:id`, no telão e na impressão;
  - a nota `ExceptionNote` na classificação (`V2RankingBlock`, pública e
    impressão).
- **Próxima fase**: não é gerada enquanto houver dupla sem jogo de complemento
  jogado: o serviço da próxima fase (`phaseService.js`) recusa e diz o motivo.

**Flag desligada:** a oferta some. Uma fase que já usa a exceção continua
funcionando e mostrando o aviso, porque a flag tira a opção de escolher, nunca
a de manter o que está gravado.

## 4. Uma conta só

- O domínio puro fica em `domain/americanoExceptions.js`:
  - tamanhos: `americanoFits`, `americanoNeedsComplement`,
    `nearestAmericanoSizes`;
  - configuração: `normalizeExceptions`, `americanoComplementOf`,
    `stagesWithComplement`;
  - jogos: `americanoMissingPairs`, `pickComplementOpponents`,
    `planComplementMatches`;
  - classificação: `complementSkip`;
  - texto: `describeAmericanoComplement`.
- A classificação respeita o `count` em UM lugar. `rankEntrantsInGroup`
  aplica `complementSkip`, e o resultado chega a `buildStandings` e ao
  confronto direto. Por isso `phaseStandings`, a prévia da próxima fase
  (`NextPhasePreview`) e o avanço gravado usam a mesma conta.
- O serviço é `createAmericanoComplement` (`services/phaseService.js`, hook
  `useCreateAmericanoComplement`). Ele:
  - relê o banco e confere que o torneio não está
    bloqueado, que a fase tem a exceção e que o sorteio existe;
  - calcula a classificação;
  - escolhe os adversários;
  - agenda o jogo depois do último horário usado;
  - grava num lote só e registra a auditoria `americano_complement_created`.

## 5. Banco de dados

Nenhuma coleção, índice ou regra nova. A regra de `tournament_modalities` e a
de `tournament_matches` não fecham a lista de campos para quem administra o
torneio. Os campos são opcionais e aditivos:

- `tournament_modalities.stages[].exceptions[]`: só em fase `americano`, e
  só quando não está vazio, como
  `{ kind: 'americano_complement', opponents, count }`.
- `tournament_matches.exception`: só no jogo de complemento, como
  `{ kind: 'americano_complement', pair: [id, id], borrowed: [id, id],
  opponents, count }`.

Os valores de `kind`, `opponents` e `count` ficam gravados, então nunca os
renomeie. Torneio antigo não tem nenhum dos dois campos e se comporta como
antes.

## 6. Ao mexer aqui, cuidado com

- **Nunca** filtre o jogo de complemento por fora de `complementSkip`. Uma
  tela que contasse diferente mostraria uma tabela e avançaria outra (a lição
  do doc 26 §15).
- O "pior jogo" descartado é escolhido pelo mesmo critério da tabela (derrota
  antes de vitória, depois o menor saldo, depois menos pontos feitos; no empate
  total, o próprio complemento). Mudar isso muda colocações já
  publicadas.
- Texto novo da exceção entra nos catálogos en/es do torneio
  (`modules/tournament/i18n/locales/`).
