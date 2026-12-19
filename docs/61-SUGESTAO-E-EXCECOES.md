# 61 — Exceções de formato (e, em seguida, sugerir modalidades e duplas)

> Pedido do dono em 2026-12-09. A ideia geral é que a plataforma analise
> inscritos, horários e quadras e **sugira** modalidades e duplas. Quando o
> número de inscritos não fecha o formato, ela oferece uma **exceção à regra**,
> e essa exceção aparece sempre com um aviso.
>
> **O que existe hoje.** Na flag `format_exceptions` (desligada por padrão):
> o **Americano com jogo de complemento** (§1–§6), a **desistência no meio
> de pontos corridos e grupos** (§7), o aviso nas exceções que os formatos
> já faziam (§8), o **Americano em etapas que não fecha** (§9), o **lucky
> loser** (§10) e a **chave de consolação** (§11). Na flag `format_planner`
> (desligada por padrão): **sugerir modalidades** num evento de clube (§12)
> e **implementar** o cenário escolhido no evento, com desfazer (§12.4); o
> planejamento fica guardado e o convite pode perguntar o turno (§12.5); e
> **sugerir duplas** na modalidade de duplas do torneio e no dia de jogo
> (§13).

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
| `level` | os dois de nível mais próximo da média da dupla, pelo mesmo `strength` da inscrição que ordena os cabeças do sorteio (`createAmericanoComplement` monta o mapa). Nível desconhecido vai para o fim da fila (nunca barra); sem nível na dupla, valem os dois últimos da tabela daquele momento. Não espera o grupo terminar |

**Como o jogo conta na classificação** (`count`):

| Valor | O que é |
|---|---|
| `drop_worst` (padrão) | para os dois chamados, o PIOR dos seus jogos é descartado: todos terminam com o mesmo número de jogos contados |
| `count_all` | todos os jogos contam, e os dois chamados ficam com um jogo a mais |
| `only_pair` | o jogo conta só para a dupla que faltou |
| `per_game` | **não há jogo de complemento**: os dois da dupla que sobrou ficam com um jogo a menos e a fase classifica por **média por jogo** — a mesma ordem do torneio com vitórias e saldo trocados por aproveitamento e saldo por partida (`complementPerGameOf` → `perGameOrder`, como na chegada atrasada). Nenhuma trava espera jogo: quem pergunta "falta o complemento?" é `americanoComplementGameOf`, que devolve `null` neste modo. O seletor "Contra quem a dupla joga" some |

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
  - a nota `PhaseExceptionNotes` na classificação (`V2RankingBlock`, pública
    e impressão), que também mostra a desistência (§7) e os avisos de
    contexto (§8).
- **Próxima fase**: não é gerada enquanto houver dupla sem jogo de complemento
  jogado: o serviço da próxima fase (`phaseService.js`) recusa e diz o motivo.

**Flag desligada:** a oferta some. Uma fase que já usa a exceção continua
funcionando e mostrando o aviso, porque a flag tira a opção de escolher, nunca
a de manter o que está gravado.

### 3.1 Na montagem da fase e nos padrões de formato

A exceção também se escolhe ANTES do sorteio, na própria fase:

- **Editor de fases** (`AmericanoComplementField`, montado em `PhaseFields` —
  vale na modalidade, na montagem por etapas e nas faixas dos padrões): fase
  de Americano ou Americano em etapas ganha "Se o número não fechar, usar o
  jogo de complemento", com as mesmas duas regras do painel do sorteio
  (`ComplementRuleFields`, uma peça só). Grava o mesmo
  `stages[i].exceptions[]`.
- **É condicional:** com um número que fecha, nada muda — a escala só usa a
  exceção quando o grupo não fecha. Por isso os avisos perguntam a
  `complementApplies(fase, tamanhos)`: `false` (fecha) esconde o aviso,
  `null` (número ainda desconhecido, como no regulamento ou no padrão) diz
  "Se o número não fechar…", `true` afirma. O painel do sorteio também some
  quando todos os grupos fecham.
- **Padrões de formato:** o padrão de fábrica **Americano PickleRush**
  (versão 2) cobre 6–7 (grupo único) e 11 (etapas, grupo de 6) com a exceção
  (contra os dois últimos, descartando o pior jogo). Num padrão próprio de
  Americano, o editor lista os números que ficaram sem faixa
  (`americanoGaps`) e o botão **"Cobrir … com o jogo de complemento"**
  (`withAmericanoGapsCovered`) cria as faixas que faltam copiando a faixa de
  Americano vizinha e marcando a exceção — só com a flag ligada. Nada é
  gravado sem "Salvar". Modalidades que seguem o Americano de fábrica e ainda
  não foram sorteadas recebem a versão 2 pelo caminho de sempre do padrão do
  torneio.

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

- `tournament_modalities.stages[].exceptions[]`: só quando não está vazio.
  Em fase `americano` e `americano_etapas` (§9), `{ kind: 'americano_complement', opponents, count }`;
  em `round_robin` e `groups`, `{ kind: 'withdrawal', mode, entrants }` (§7);
  em `knockout`, `{ kind: 'consolation' }` (§11).
  `exceptionsForType` descarta o tipo que não cabe na fase.
- `tournament_matches.bracket: 'cons'`: só nos jogos da chave de consolação
  (§11). O campo `bracket` já existia (dupla eliminação usa `wb`/`lb`/`gf`).
- `tournament_matches.exception`: só no jogo de complemento, como
  `{ kind: 'americano_complement', pair: [id, id], borrowed: [id, id],
  opponents, count }`.
- `tournament_matches.lucky_loser_out`: só no jogo com lucky loser (§10),
  com a lista de quem venceu e desistiu.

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
- Toda conta que filtra jogo de exceção passa por `phaseSkip`
  (`domain/phaseExceptions.js`), que junta o complemento e a desistência.
  `rankEntrantsInGroup` recebe as opções por `phaseExceptionOptions(fase)`;
  quem chama sem elas conta como antes.

## 7. Desistência no meio da fase (pontos corridos e grupos)

Quem desistia depois do sorteio deixava jogos pendentes, e a fase não
avançava. Com a flag ligada, o painel `WithdrawalExceptionPanel` (nos dois
ramos da aba de sorteio, como o do Americano) oferece a exceção sempre que
uma inscrição **cancelada ou em desistência** aparece nos jogos de uma fase de
**pontos corridos** ou **grupos**.

- **Quem entra:** só quem está nos jogos desta fase com a inscrição cancelada
  ou em desistência (`withdrawalCandidates`). O serviço confere de novo.
- **O que acontece com os jogos** (`planWithdrawal`, gravado num lote só por
  `setWithdrawalException` em `services/phaseService.js`, hook
  `useSetWithdrawalException`):
  - jogo por jogar vira **W.O.** para o adversário;
  - jogo em que os DOIS lados desistiram é apagado, porque não há a quem dar o
    W.O.
- **Como conta na tabela.** O padrão segue a regra da USA Pickleball
  (12.C.4.a / 12.C.4.a):
  - `remove_results` (padrão): os jogos com quem desistiu, disputados ou W.O.,
    não contam na classificação de ninguém;
  - `keep_played`: os jogos já disputados continuam valendo para os
    adversários.
  - Nos dois modos quem desistiu sai da classificação e não avança. Rating e
    DUPR contam normalmente os jogos que aconteceram.
- **Depois de aplicada** dá para trocar o modo, incluir outra pessoa que
  também desistiu ou "Voltar à regra normal". Voltar tira a exceção da fase,
  mas os W.O. já lançados continuam valendo.
- Torneio bloqueado (`results_locked`) recusa. A auditoria é
  `format_exception_set` com `kind: 'withdrawal'`.
- O registro fica em `stages[].exceptions[]` como
  `{ kind: 'withdrawal', mode, entrants: [id…] }` (até 64 ids).

### 7.1 Desistência no Americano: o substituto

No Americano o parceiro muda a cada jogo, então W.O. seria injusto: o
parceiro de quem saiu perderia sem jogar. Por isso, no **Americano** e no
**Americano em etapas** o único modo é `substitute`
(`withdrawalModesFor(type)`; um modo gravado que não vale no formato cai no
padrão dele em `exceptionsForType`).

- **Quem entra no lugar:** qualquer atleta da fase ou uma inscrição ativa
  que não está em jogo nenhum (a reserva, `reserveIds`), fora daquele jogo e
  fora de quem desistiu. A sugestão (`planSubstitutes` em
  `domain/phaseExceptions.js`) prefere quem não joga naquela rodada (em grupo
  nenhum), depois quem é do mesmo grupo, depois quem menos substituiu até
  ali, depois quem jogou menos na fase. Num grupo de 4 todos jogam toda
  rodada: o substituto vem da reserva ou de outro grupo. Quem organiza troca
  jogo a jogo no painel; o serviço confere de novo e recusa se não houver
  ninguém livre.
- **O que é gravado:** no jogo, o lado com o substituto no lugar de quem saiu
  e `tournament_matches.substitutes: [{ out, in }]` (campo opcional; a regra de
  `tournament_matches` não tem lista fechada de campos — zero regra nova). Na
  fase, `{ kind: 'withdrawal', mode: 'substitute', entrants }`.
- **Como conta:** quem desistiu sai da tabela; os jogos que ele já disputou
  continuam valendo para parceiros e adversários; o jogo com substituto vale
  para os outros três, e o substituto **não pontua** com ele
  (`substituteSkip`, dentro de `phaseSkip` — lido do próprio jogo, então vale
  mesmo se a exceção for retirada da fase). No rating e no DUPR o jogo vale
  com quem de fato jogou.
- **Com o jogo de complemento:** a escala é contada com a dupla ORIGINAL nos
  jogos com substituto, e dupla com quem desistiu não pede complemento
  (`americanoMissingPairs(matches, { withdrawn })`, também na trava do
  avanço de fase).
- O selo do jogo é "Exceção à regra · substituto" (`ExceptionBadge`), em
  todas as telas que já mostravam o selo; a classificação explica no aviso da
  fase (`describeWithdrawal`).

### 7.2 Chegada atrasada no Americano (turno da tarde)

Quem só chega na rodada X (`LateArrivalExceptionPanel`, nos dois ramos da aba
de sorteio, com a flag `format_exceptions`):

- **Substituto antes da chegada:** os jogos por jogar ANTES da rodada X
  recebem substituto pela mesma `planSubstitutes` (com `fromRound`), gravado
  como `substitutes: [{ out, in, late: true }]`. O jogo vale para os outros
  três; o substituto não pontua com ele (`substituteSkip`). Selo "Exceção à
  regra · substituto", com o texto do atraso.
- **Média por jogo:** com a exceção, `effectiveTiebreakOrder(tournament, phase)`
  troca, na ordem do organizador, `wins` por `win_rate` e `balance` por
  `balance_rate` (`perGameOrder`) — tabela, prévia do avanço, avanço e pódio
  passam pela mesma função. Quem venceu 2 de 2 fica à frente de quem venceu
  3 de 4.
- **Refaz do zero:** `setLateArrivalException` → `planLateArrival` devolve
  ao dono as substituições de atraso ainda não jogadas e planeja de novo;
  mudar a rodada ou tirar alguém da lista ajusta os jogos, e "Voltar à regra
  normal" devolve tudo o que não foi jogado. Jogo já disputado não muda.
- **Gravado:** na fase, `{ kind: 'late_arrival', entrants: [{ id, from_round }] }`
  (rodada ≥ 2; só no Americano e no Americano em etapas). Zero regra nova.
- Quem ainda não estava no sorteio não entra por aqui: a inscrição precisa
  existir antes do sorteio (ou entra como reserva, para substituir).

## 8. O aviso nas exceções que a plataforma já fazia

Alguns formatos já tinham saídas próprias para números que não fecham. Com a
flag ligada, a classificação passa a mostrá-las com o mesmo aviso "Exceção à
regra" (`describePhaseExceptions`, desenhado por `PhaseExceptionNotes` no
`V2RankingBlock`, na página pública e na impressão). São avisos de CONTEXTO,
calculados da fase, sem nada gravado:

| Aviso | Quando aparece |
|---|---|
| Grupos de tamanhos diferentes | grupos desiguais, fora da última fase; diz o método de comparação entre grupos |
| Grupo de 3 com ida e volta | `round_robin_legs: 2` |
| Repescagem | `wildcard_slots`, fora da última fase |
| Número ímpar no sistema suíço | total ímpar |
| Mexicano com folga | total que não é múltiplo de 4 |

As exceções GRAVADAS (complemento e desistência) aparecem sempre, com a flag
ligada ou não. Os avisos de contexto só aparecem com a flag ligada.

## 9. Americano em etapas que não fecha (6, 7, 11…)

O Americano em etapas monta, a cada etapa, grupos de 4, 5, 8 ou 9 (os que
fecham). Com a exceção do complemento ligada na fase (o mesmo painel da §2,
agora também no tipo `americano_etapas`), o número que não fecha entra com
grupos de 6 ou 7 (`etapaGroupSizes(n, alvo, { complement: true })`, que só
usa os tamanhos que não fecham quando os que fecham não dão conta). Em cada
etapa sobra uma dupla no grupo de 6 ou 7, e ela faz o jogo de complemento
DENTRO do grupo da etapa (o jogo leva o nome do grupo, `Etapa N · Grupo X`).
A etapa seguinte só sai depois dele: `etapasProgress` devolve
`complementoPendente`, e `nextEtapa` recusa dizendo o motivo. A conta da
tabela é a da §4 (`complementSkip` sobre a fase inteira). Com ida e volta
(`round_robin_legs: 2`) todas as duplas jogam, e a exceção não se aplica.

## 10. Lucky loser no mata-mata

Na chave simples (`knockout`), quando quem venceu um jogo desiste antes do
jogo seguinte, a organização toca no jogo e escolhe "O vencedor desistiu:
chamar o lucky loser". Quem perdeu segue na chave no lugar dele. O placar
fica como foi jogado e quem desistiu não recebe colocação. Fica gravado
`tournament_matches.lucky_loser_out: [id…]` (quem desistiu). A marca só vale
enquanto essa pessoa é o vencedor gravado, então, se o resultado for
corrigido, ela deixa de valer sozinha (`isLuckyLoserMatch`, em
`domain/luckyLoser.js`, um arquivo-folha para o selo das telas públicas). O
avanço da chave usa `advancingIds` (o vencedor ou o lucky loser), e o jogo
seguinte ainda intocado é corrigido pela mesma conta (`knockoutNextRound`).

Quando vale (`luckyLoserPlan`): só num jogo disputado (W.O. não tem perdedor
que jogou), fora da final e da disputa de 3º, e só enquanto o jogo seguinte
não começou. Depois disso, quem desistiu leva W.O. nele. Numa semifinal, a
disputa de 3º ainda intocada é apagada (quem perdeu está na final e quem
venceu desistiu), e o outro semifinalista fica com o 3º pelo pódio de sempre.
Desfazer devolve a vaga ao vencedor. O serviço (`setLuckyLoser`, em
`services/matchService.js`) grava num lote, registra `lucky_loser_set` ou
`lucky_loser_removed` na auditoria e avança a chave. O botão só aparece com a
flag `format_exceptions` e fora de torneio por equipes. O selo "Exceção à
regra · lucky loser" aparece em toda tela que mostra o jogo.

## 11. Chave de consolação no mata-mata

No mata-mata simples (`knockout`) quem perde o primeiro jogo vai embora com um
jogo só. Com a exceção `{ kind: 'consolation' }` na fase, quem perde o
primeiro jogo disputa uma segunda chave, à parte, e todo mundo garante ao menos
dois jogos. É o formato que os circuitos chamam de *consolation bracket*.

Quem entra (`consolationEntrants`, em `domain/progression.js`):

- quem perdeu jogando o jogo da 1ª rodada;
- quem passou direto (bye) e perdeu o primeiro jogo que disputou, na 2ª rodada;
- não entra quem perdeu por W.O. nem quem desistiu (inclusive o vencedor que
  saiu pelo lucky loser).

A consolação nasce quando todos os primeiros jogos terminam (enquanto algum
falta, `consolationEntrants` devolve `null`). Os cabeças seguem a ordem da
chave principal (`bracketSeedOrder`), e os byes da consolação vão para os
melhores, pela regra de sempre (`buildKnockoutBracket`). Com menos de dois
perdedores, ou numa chave com menos de 8 lugares (até 4 inscritos), ela não é
criada. Os jogos
levam `bracket: 'cons'` e andam pela mesma conta da chave principal
(`knockoutNextRound`). A modalidade só fica completa quando a final da
consolação também termina.

A consolação **não muda** o pódio (`modalityPodium`), a classificação da fase
(`phaseStandings`) nem o diagrama da chave principal: os três ignoram os jogos
`cons`. O diagrama mostra a consolação numa seção própria, "Chave de
consolação" (`buildKnockoutDiagram`). Rating e DUPR contam os jogos
normalmente.

Ligar e desligar fica na aba de sorteio, nos dois ramos
(`ConsolationExceptionPanel`). O serviço `setConsolationException`
(`services/matchService.js`) grava a fase e registra `format_exception_set` na
auditoria. Ligar só é possível antes de a chave principal terminar, e logo em
seguida o avanço roda (se os primeiros jogos já acabaram, a consolação nasce na
hora). Desligar apaga os jogos da consolação ainda não disputados. Depois de
um jogo disputado, ela segue até o fim.

Limites conhecidos:

- Na chave de consolação não há lucky loser: quem desiste leva W.O. no jogo
  seguinte. O lucky loser da chave principal também é recusado depois que a
  consolação foi sorteada com quem perdeu aquele jogo.
- Corrigir o resultado de um primeiro jogo depois do sorteio da consolação não
  o refaz. A organização troca o atleta no jogo da consolação (substituir
  jogador), como em qualquer chave.

## 12. Sugerir modalidades (flag `format_planner`, default OFF)

Em **Gerir evento → Jogos** (`EventGamesPanel` com `gerir`), quem organiza o
evento ganha o botão **"Sugerir modalidades"**, que abre `EventPlannerDialog`
(`src/v2/components/events/planner/`, carregado sob demanda). Sugerir **não
grava nada** (só "Implementar", §12.4, grava), e as únicas leituras são as que a aba Jogos já usa
(participantes do evento por `useEventPlayerPool` e o nível 2.0–8.0 por
`useUnifiedLevels`). Zero coleção, zero índice, zero regra.

O que se informa:

- **Turnos** (até 3): nome, início, fim e quantas quadras. Padrão: manhã
  08–12 e tarde 14–18, 4 quadras.
- **Ritmo de jogo**: 1 set até 11 (20 min), até 15 (25 min), melhor de 3
  (45 min) ou outro número de minutos. A duração já conta a troca de quadra.
- **Acompanhantes** (docs/59 §5.1): o que tem conta e joga entra como participante, com o status de quem o levou (a resposta dele mesmo vale — "não vou" tira); o sem conta entra na lista como "com {nome}" (`eventGuestCompanions`, id `party_{quem levou}_{id}`), marcado se joga, conta na simulação e não é inscrito ao implementar (não tem conta). Ninguém aparece duas vezes. Com o financeiro ligado, entram também as pessoas das participações pagas (docs/59 §6.1): conta em categoria que joga como participante, nome sem conta como acompanhante (`eventDueGuests`, id `due_{participação}_{pessoa}`).
- **Quem joga**: os participantes do evento, com quem só foi convidado
  desmarcado, e também quem confirmou numa categoria que não joga
  ("Adulto que não joga", docs/59 §5.3 — `plays: false` no `eventPlayerPool`). Para a simulação dá para trocar a categoria (feminina,
  masculina, sem) e o turno de cada pessoa ("O dia todo" = todos os turnos),
  marcar todos num turno e acrescentar pessoas que não estão na lista. Nada
  disso muda o cadastro de ninguém.
- **O que importa**, em ordem (o primeiro pesa mais): máximo de jogos, todos
  com o mesmo número, separar por nível, separar por categoria, ter campeão,
  simples de conduzir, deixar quadra livre.
- **Formatos que podem entrar**: Americano, Americano em etapas, Mexicano,
  duplas em pontos corridos, duplas em grupos e chave, duplas em chave com
  consolação e dia de jogo (Americano aprimorado).

O motor é o módulo `src/modules/planner/` (domínio puro, com teste):

- `formats.js` — `evaluateFormat(formato, n, { allowExceptions })` diz se o
  formato serve para `n` pessoas e quanto ocupa (jogos, horários de quadra,
  quadras que aproveita, jogos por pessoa, rodadas/etapas/grupos). As exceções
  (jogo de complemento, consolação, folga no Mexicano) só entram com
  `allowExceptions`, que a tela liga pela flag `format_exceptions`.
- `planner.js` — `suggestScenarios({ people, turns, matchMinutes, priorities,
  formats, allowExceptions })`. Para cada turno, testa as divisões possíveis
  (todos juntos, por categoria, por nível em 2 ou 3 faixas das faixas
  oficiais, por categoria e nível; todo grupo com ao menos 4 pessoas; nível
  desconhecido entra no grupo menor) e todas as combinações de formato, com e
  sem uma quadra reservada para jogo livre. Cada combinação recebe medidas
  (quem fica de fora, mínimo e média de jogos, igualdade, separação por nível
  e categoria, campeão, simplicidade, quadra livre, exceções) e três linhas de
  peso escolhem a melhor: **Mais jogos**, **Mais competitivo** e **Mais
  simples de rodar**; as prioridades da tela somam peso às três. Saem até 3
  cenários **diferentes na estrutura** (não só no número de quadras), e um
  cenário só deixa alguém de fora quando nenhum consegue evitar.

Cada cenário mostra, por turno, as modalidades (categoria e faixa de nível,
formato, pessoas, quadras, jogos por pessoa, grupos/rodadas/etapas e os nomes
sob "Ver nomes"), as quadras livres e quem ficou de fora e por quê (menos de 4
no turno, sobrou sem dupla, sem turno, nenhum formato coube). Cenário que usa
exceção leva o selo **"Exceção à regra"**. Os números são estimativas pelo
ritmo escolhido.

Testes: `planner.test.js` (formatos, turnos, divisões, cenários) e
`planner.scenarios.test.js`, que gera 300 eventos sintéticos com semente fixa
e confere as invariantes (ninguém some, quadras somam certo, horários cabem no
turno, grupos com 4+, exceção só com a flag, cenários distintos) e o tempo
(150 pessoas em menos de 1 s). A tela tem `EventPlannerDialog.runtime.test.jsx`.

Desligada, o botão some.

### 12.4 Implementar um cenário

Cada cenário tem **"Implementar este cenário"**, que abre
`ImplementScenarioPanel` (carregado sob demanda) no lugar das sugestões. Ele
pede a **data dos jogos** (padrão: a data do evento, `starts_at`) e lista o
que vai ser criado antes de criar. A tradução do cenário em ações é pura, em
`planner/domain/implement.js` (`scenarioActions`, com teste):

| Formato sugerido | O que é criado |
|---|---|
| Americano, Americano em etapas, Mexicano | Modalidade de **simples** no torneio do evento, com cada pessoa inscrita (confirmada, sem taxa) |
| Duplas em pontos corridos / grupos e chave / chave com consolação | Modalidade de **duplas** sem inscrições: as duplas entram pela inscrição de sempre (a sugestão de duplas é a próxima entrega) |
| Dia de jogo | Um **dia de jogo do clube** (Americano aprimorado) na data e no início do turno, com as quadras do cenário e as pessoas dentro (cada uma recebe o aviso de sempre) |

A modalidade nasce com as fases do formato (`stagesFor`: grupo único no
Americano; etapas de 4 com a quantidade de etapas do cenário; grupos com os
tamanhos sugeridos e 2 classificados, seguidos da chave), a exceção do
cenário (jogo de complemento ou consolação, §1–§11), a categoria (feminina,
masculina ou aberta), a faixa oficial de nível quando o grupo é exatamente
uma, o limite de vagas no tamanho do grupo e o agendamento do turno (quadras,
duração do jogo, data, início e fim). O nome vai ao banco em português:
"Turno · Categoria · faixa · Formato" (o turno só quando há mais de um).
As partes do MESMO turno jogam ao mesmo tempo, então cada uma recebe as suas
quadras do local em sequência (`court_numbers`: a primeira 1, a segunda 2 e 3…),
na modalidade e no dia de jogo — antes todas nasciam na "Quadra 1"
(docs/26 §17, docs/25 §17).

A gravação é `planner/services/plannerApplyService.js`, pelos **mesmos
caminhos** de "Novo jogo": o torneio do evento pelo servidor
(`games_tournament` em `eventManage`, que já confere quem organiza e a flag
`event_games`), `createModality` + `createRegistration`, e
`createClubGameDay` + `addEventDate` + `addGameDayParticipant`. **Zero regra
nova, zero campo novo, zero índice.** Pessoa acrescentada só na simulação não
tem conta: fica de fora, e a tela diz quem antes de criar.

É **passo a passo e retomável**: uma barra mostra "n de N"; se a conexão cair
no meio, "Continuar de onde parou" refaz só o que falta (o progresso guarda o
que cada ação já criou), e "Desfazer o que foi criado" apaga o que já existe.
Terminado, **"Desfazer"** apaga tudo o que esta aplicação criou (inscrições e
modalidade; dia de jogo e a data do evento, na ordem de "Gerir evento"),
**menos o que já tem jogo** — modalidade sorteada ou dia de jogo com partida
fica, e a tela diz qual. O desfazer vale enquanto o painel está aberto;
depois disso, apaga-se pela tela de sempre. Auditoria: `planner_applied` e
`planner_undone` (com os ids).

### 12.5 Planejamento guardado e a pergunta do turno

O que se preenche no "Sugerir modalidades" — turnos, quadras, ritmo, o que
importa, formatos, a categoria/turno/inclusão de cada pessoa e quem foi
acrescentado só para a simulação — é **guardado no servidor**, em
`event_planner/club_event_{id}` (**sem regra**: só a callable `eventManage`,
ações de `functions/eventPlanner.js`, lê e grava). Guarda-se ao tocar em
**"Guardar planejamento"**, em silêncio ao pedir as sugestões e ao ligar ou
desligar a pergunta do turno; ao abrir de novo, o diálogo volta como ficou
(`planner/domain/draft.js`: `draftFromState`/`stateFromDraft`). Se o
planejamento guardado não carregou, o diálogo diz e **não guarda nada** —
gravar por cima de um rascunho que não se viu o apagaria.

Com **"Perguntar o turno a quem vai ao evento"** ligado (precisa de ao menos
um turno), quem respondeu "Vou" ou "Talvez" vê **"Em que turno você joga?"**
(`EventTurnQuestion`) na aba Participantes do evento e na página do convite
por link: um botão por turno ("Manhã · 08:00–12:00") e "O dia todo". A
resposta vai ao servidor (`planner_turn_set`, só quem participa, só por si e
só um turno que existe) e **só quem organiza a vê** (`planner_get` devolve
`answers`, uid → turno; `planner_turns` devolve a quem participa só a
própria). No diálogo, a resposta preenche o turno da pessoa com o selo
"turno pelo convite"; o turno marcado por quem organiza **vence** a resposta
(`personTurn`). Turno apagado depois que alguém respondeu vira "sem turno" na
simulação, como qualquer turno que não existe.

| Ação (`eventManage`) | Quem | O que faz |
|---|---|---|
| `planner_get` | quem organiza | o rascunho, se a pergunta está ligada e as respostas |
| `planner_save` | quem organiza | grava o rascunho limpo (o que o servidor não reconhece, descarta: até 3 turnos, 600 pessoas, 60 da simulação) e a pergunta; as respostas ficam |
| `planner_turns` | quem participa | se a pergunta está ligada, os turnos e a própria resposta |
| `planner_turn_set` | quem participa | a própria resposta (transação) |

Tudo com a flag `format_planner`; desligada, o servidor recusa e a pergunta
some. Apagar o evento apaga o planejamento; na exclusão de conta, a marca e a
resposta da pessoa saem (`person_uids`). **Zero regra nova, zero índice.**

### 12.6 Torneio avulso: sugerir pela contagem

Num torneio que **não** é de evento de clube (sem `club_event_id`), a aba
**Modalidades** ganha **"Sugerir modalidades"** ao lado de "Nova modalidade"
(`TournamentPlannerDialog`, `src/v2/components/planner/`, lazy; só a equipe do
torneio e só com `format_planner`). O torneio de um evento segue usando o
planejador do evento, em Gerir evento → Jogos.

Ainda não há inscritos, então quem organiza diz **quantas pessoas espera**:
uma linha por grupo parecido — categoria, faixa oficial de nível (ou "não
sei"), turno e quantas pessoas (até 200 por linha, 400 no total,
`COUNT_LIMITS`). `peopleFromCounts` (`planner/domain/counts.js`, puro)
transforma as linhas em pessoas de mentira com o nível do meio da faixa
(`bandMidpoint`), e o **mesmo** `suggestScenarios` faz o resto. O formato
**Play** não é oferecido (é dia de jogo, que mora no evento), e as pessoas
de mentira não têm "Ver nomes".

Turnos, preferências e a lista de cenários são as **mesmas** peças do evento
(`PlannerParts.jsx`: `TurnsEditor`, `PreferencesEditor`, `ScenarioList`).
**"Implementar este cenário"** é o mesmo `ImplementScenarioPanel`, agora com
`tournament` no lugar de `event`: `scenarioActions(…, { register: false })`
devolve só as modalidades, **vazias** (as inscrições abrem como sempre), e
`applyPlannerActions({ tournamentId })` as cria no torneio pelo
`createModality` de sempre; dia de jogo fora de um evento é recusado.
"Desfazer" apaga as que ainda não têm jogo. **Zero banco novo.**

### 12.7 Outros esportes

Com mais de um esporte liberado, o planejamento (evento e torneio avulso)
escolhe o esporte no topo: o ritmo de jogo, as faixas de nível e o tipo de
jogo (duplas ou simples) passam a ser os dele, e o que for implementado nasce
com o esporte e o placar dele. Detalhe em `docs/62-MULTI-ESPORTES.md` §5K.

## 13. Sugerir duplas (flag `format_planner`, default OFF)

O mesmo diálogo, `PairsSuggestDialog` (`src/v2/components/planner/`), em dois
lugares:

- **Modalidade de duplas do torneio** (aba Inscrições, botão "Sugerir
  duplas" ao lado de "Inscrever jogador", `ModalityPairsSuggest`): só para a
  equipe do torneio e só onde ela já escolhe quem inscrever pela conta — os
  participantes do evento (torneio de evento de clube, `RegistrationPeople`)
  ou, para o admin da plataforma, a lista de atletas. Quem já está numa
  inscrição ativa da modalidade **não aparece**: inscrição existente nunca é
  mexida. Implementar cria as inscrições em dupla pelo `createRegistration`
  de sempre, uma a uma (vaga e janela conferidas em cada uma); se uma falha,
  as anteriores ficam, a tela diz quantas foram e a sugestão é refeita com a
  lista nova.
- **Dia de jogo** (cartão "Sugerir duplas" do `GameDayModule`,
  `GameDayPairsCard`, nas três origens): só para quem conduz as partidas e só
  nos formatos em que a dupla vinculada vale (`formatHonorsFixedPairs`: Play,
  Americano e Americano aprimorado). Grava o **mesmo** `partner_id` mútuo que
  o vínculo à mão, num lote só (`setPlayParticipantPartners`, auditoria
  `game_day_play_partners_set`); quem perde o parceiro porque ele entrou
  noutra dupla fica sem vínculo, e o resto do dia não é tocado. As duplas já
  vinculadas entram como "combinadas" (dá para desmarcar).

**O que se escolhe:** quem entra (o seletor de pessoas padrão; no evento e no
dia de jogo todos já marcados), o tipo — aberta, mista (1 homem + 1 mulher),
feminina, masculina; no torneio começa pela categoria da modalidade —, o
critério e "Não pôr juntos" (pares marcados na hora):

| Critério | O que busca |
|---|---|
| Duplas parelhas entre si (padrão) | todas as duplas com soma de nível parecida |
| Nível parecido | forte com forte, para separar por nível |
| Forte com iniciante | cada dupla com alguém da metade de cima e alguém da de baixo, à mesma distância |

**Como calcula** (`planner/domain/pairs.js`, `suggestPairs`, puro): o nível é
o da régua 2.0–8.0 (`useUnifiedLevels` no torneio; no dia de jogo
`playLevelOrNull`, que já soma o nível da conta e o declarado do convidado).
Começa pelo encaixe ótimo conhecido de cada critério, em ordem de nível, e
melhora por trocas de parceiro entre duplas (e com quem está de fora)
enquanto o custo cair — cada troca custa O(1), e 120 pessoas cabem com folga
no celular (teste). Duplas combinadas não se mexem; "não pôr juntos" pesa
tanto que só fica se não houver saída (e aparece marcado). **Nível
desconhecido entra no meio** (a mediana dos conhecidos; sem nenhum, 3,5) e a
dupla sai com o aviso. Quem sobra sai com o motivo: número ímpar, sobra de um
sexo na mista, sexo que não cabe no tipo, ou sexo de jogo não informado (na
mista e nas de um sexo só).

**Ajuste à mão:** toca-se numa pessoa e depois noutra, e as duas trocam de
lugar — entre duplas ou com quem ficou de fora. Depois de cada troca o
domínio reconfere (`describePairs`), e a dupla que deixou de caber no tipo ou
juntou quem foi marcado para não ficar junto aparece com o aviso. Nada é
gravado sem **Confirmar**, que mostra quantas duplas vão valer e quantas têm
aviso. **Zero regra nova, zero campo novo, zero índice.**

## 14. Dia de jogo grande: sugestão de grupos (flag `format_planner`)

No **Play** sem grupos (flag `play_groups`), quem configura o dia vê, no
convite do cartão **Grupos** e acima dos modelos, **"Sugestão para a turma de
hoje"** quando há gente com nível para ao menos dois grupos de 8 e quadras
para ao menos dois (`suggestRosterGroups`, `planner/domain/rosterGroups.js`,
puro; até 3 grupos):

- os **cortes saem dos níveis de quem veio** (fatias do mesmo tamanho; o
  corte é o meio entre fatias vizinhas, e o primeiro e o último grupo ficam
  abertos para cobrir a régua inteira) — nomes como "Nível até 3,25", "Nível
  3,25 a 3,80", "Nível 3,80 ou mais";
- as **quadras do dia são repartidas** pelo tamanho de cada grupo (maior
  resto, ao menos uma cada, numeradas em sequência);
- a tela mostra pessoas e quadras de cada grupo e quantos estão **sem nível
  conhecido** — esses vão para o grupo do meio.

"Usar esta sugestão" grava pelos caminhos de sempre dos grupos (docs/39): a
lista (`setPlayGroups`) e, para quem conduz as partidas, o grupo de cada
pessoa (`assignPlayGroups`), com a MESMA conta do "Distribuir por nível"
(`rosterGroupAssignments` sobre `suggestPlayGroupAssignments`; dupla vinculada
vai junta). Os ids dos grupos são novos, para nenhum id antigo gravado em
alguém parecer "já distribuído". **Zero regra nova, zero campo novo.**

## 15. Ajuda e dicas

Artigos da Central de Ajuda atrás das flags: **"Exceções à regra: quando o
formato não fecha"** (`excecoes-de-formato`, `format_exceptions`), **"Sugerir
modalidades"** (`sugerir-modalidades`) e **"Sugerir duplas e grupos"**
(`sugerir-duplas`), ambos `format_planner` e nas pistas de rota da gestão do
torneio, da gestão do evento e do dia de jogo. Guias na tela (flag
`format_planner`): `sugerir-modalidades-evento`, `sugerir-modalidades-torneio`
e `sugerir-duplas-e-grupos`, sobre as âncoras `evento-sugerir-modalidades`,
`evento-implementar-cenario`, `evento-perguntar-turno`,
`torneio-sugerir-modalidades`, `torneio-sugerir-contagem`, `dia-sugerir-duplas`
e `dia-sugerir-organizacao`. Inglês e espanhol nos catálogos `planner` e
`help`.

## 16. O catálogo do plano: o que existe e o que não existe

O plano (`/mnt/project-files/sugestao-modalidades/plano.md`, §4) levantou as
saídas para cada formato que não fecha. Conferido no código em 2026-12-10:

| Caso | Saída | Onde está |
|---|---|---|
| Americano que não fecha (6, 7, 10, 11…) | A. jogo de complemento (4 formas de escolher os adversários, 3 de contar) | §2 |
| Americano que não fecha | B. sem jogo extra, classificação por média por jogo (`per_game`) | §2 |
| Americano que não fecha | D. trocar de formato / E. dividir em grupos | o planejador compara os formatos (§12) e o Americano em etapas divide (§9) |
| Americano: desistência no meio | substituto que não pontua | §7.1 |
| Americano: chegada atrasada | substituto antes da chegada + média por jogo | §7.2 |
| Americano em etapas que não fecha | grupos de 6/7 com complemento em cada etapa | §9 |
| Pontos corridos e grupos: desistência | regra da USA Pickleball (sai da tabela) ou jogos jogados valem e o resto vira W.O. | §7 |
| Grupos desiguais, grupo de 3, repescagem, suíço ímpar, Mexicano com folga | já existiam; ganharam o aviso "Exceção à regra" | §8 |
| Mata-mata: número que não é potência de 2 | bye aos melhores cabeças | docs/26 |
| Mata-mata: quem perde cedo joga pouco | chave de consolação | §11 |
| Mata-mata: desistência depois de vencer | W.O. ao seguinte ou *lucky loser* | §10 |
| Mata-mata: 3º lugar | jogo de 3º lugar (editor de formato) | docs/26 |
| Quantas modalidades, duplas e grupos montar | sugerir e implementar | §12–§14 |
| W.O.: quanto vale no ranking | regra do admin por motivo | docs/18 §12 |

**Ainda não existem** (nenhum caso real pediu até aqui; cada um é uma
exceção nova com o mesmo desenho — campo opcional na fase, aviso em todas as
telas):

- **Americano completado com convidado que não pontua** (7 → 8): hoje o
  convidado entra como inscrito comum e conta na tabela. O substituto do §7.1
  já faz isso jogo a jogo; falta a versão "o torneio inteiro".
- **Americano parcial no torneio** (grande demais para o tempo: cada um joga
  K jogos): existe no dia de jogo (Americano aprimorado), não no torneio.
- **Americano misto desigual** (homens e mulheres em números diferentes): o
  torneio não tem Americano misto; o planejador sugere separar por categoria
  e o "Sugerir duplas" avisa a dupla que não cabe no tipo.
- **Tempo acabou com jogo em andamento**: vale o placar que a organização
  lançar; não há uma regra escolhida antes do evento.
- **Mexicano: quem folga recebe a média**: quem folga hoje fica sem pontos
  na rodada.
