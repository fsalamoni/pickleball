# `games/` — Jogos abertos, procura-jogo e o MÓDULO dia de jogo

> ⭐ O dia de jogo é **um módulo só**, criado a partir de três origens: o
> atleta, a arena (`arena_id`) e o clube (`club_id`, Onda AS). O que a origem
> muda é onde se cria, quem organiza e o que o local acrescenta — a ferramenta
> é a mesma, por construção (`v2/components/games/GameDayModule.jsx`, com
> guarda de fonte em `core/guards/diaDeJogoUniforme.test.js`).
> Ver `docs/25-DIA-DE-JOGO-COMO-MODULO.md`.

## Status
- **Páginas V2**: `V2OpenGames` (Procura-se jogo), `V2GameDays` (Dia de jogo), `V2MyGames` (rota legada → redireciona)
- **Coleções**: `games`, `open_games`, `participants`, `game_days` (+ subcoleções `participants`/`games`)
- **Flags**: nenhuma própria — convites e dia de jogo do atleta são sempre ligados (as antigas `open_games`/`athlete_game_day` viraram código); formatos opcionais: `gameday_mexicano`, `gameday_king_of_court`
- **Tests**: 36+

## Schema
- `games/{id}` — definição do jogo (data, horário, local, nível)
- `open_games/{id}` — vaga aberta (procurando jogadores). Quando `kind='game_day'`,
  é o convite público de um dia de jogo (`game_day_id`).
- `participants/{id}` — confirmações

### Dia de jogo do atleta
- `game_days/{id}` — dia de jogo criado por um atleta. Público (publica convite em
  `open_games`) ou privado (só convidados). Campos-chave: `created_by`,
  `visibility` (`public`/`private`), `member_uids[]` (dono + convidados + quem
  entrou pelo convite), `invited_uids[]`, `open_game_id`, `publish_to_ranking`,
  `format`, `status` (`active`/`archived`).
- `game_days/{id}/participants/{pid}` — participantes do dia (`user_id?`, `name`,
  `source`: owner/invited/joined/guest).
- `game_days/{id}/games/{gid}` — jogos sorteados/avulsos (mesmo shape do dia de
  jogo dos clubes: `side_a`/`side_b` = `[{id,name}]`, `score_a`/`score_b`).

### Dia de jogo de ARENA e de CLUBE (campos aditivos no mesmo `game_days`)
- **Arena**: `arena_id`, `arena_name`, `arena_city`, `arena_state`,
  `arena_slots[]`, `signup_mode`, `capacity`. Domínio: `domain/arenaGameDay.js`.
- **Clube** (Onda AS): `club_id`, `club_name`, `club_event_id`. Nasce
  `visibility: 'private'` e `manage_mode: 'participants'`. Domínio:
  `domain/clubGameDay.js`; serviço: `services/clubGameDayService.js`; a data do
  evento aponta de volta por `club_events/{id}/dates/{id}.game_day_id`.

Ausentes os campos, nada muda — é o que mantém intacto tudo o que já existia.
No `firestore.rules`, `isArenaGameDayManagerOf` e `isClubGameDayManagerOf` são
guardadas por `'arena_id' in …` / `'club_id' in …` pela mesma razão.

### Formato "Play" (open play por ordem de chegada) (sempre ligado)
Formato alternativo do dia de jogo do atleta, escolhido na criação. Sessão de
jogo aberto com N quadras (`game_days/{id}.play_courts`), **sem sorteio de grade
e sem resultados**. Os jogos são criados por ORDEM DE CHEGADA/ESPERA, quadra a
quadra; ao concluir um jogo ("jogo concluído"), o próximo entra automaticamente
na quadra liberada. Domínio puro em `domain/gamePlay.js` (com testes):
- `computePlayOrder` — separa disponíveis (numerados por espera), em quadra e
  pausados; a espera usa `available_since` + `available_tie` (sorteio embutido
  entre empatados);
- `buildPlayNextMatch` — escolhe os 4 do próximo jogo respeitando a ordem e as
  DUPLAS FIXAS (empurra a dupla que furaria a ordem);
- `assignPlayTeams` — forma as duplas equilibrando NÍVEL e SEXO (prioriza mistas);
- `freePlayCourts`/`nextFreePlayCourt` — controle de quadras.

Participantes têm campos aditivos `play_status` (derivado), `available_since`,
`available_tie`, `skip_remaining` (pausar X partidas) + `skip_until_back`
(pausa "até voltar", sem número — `playSkipFields`/`isPausedUntilBack`, ver
`docs/16-DIA-DE-JOGO-RODIZIO.md` §11), `partner_id` (dupla fixa),
`play_level`, `play_gender`. Serviço: `createNextPlayGame`, `createManualPlayGame`,
`finishPlayGame` (auto-cria o próximo), `cancelPlayGame`, `noShowSwapPlayGame`
(tira um jogador da partida e coloca outro, trocando os dois de lugar na fila;
grava quem saiu em `games/{gid}.swapped_out_ids` para que, em novas
substituições NA MESMA partida, um jogador já substituído NÃO retorne ao jogo de
onde saiu). Quem entra depende do 5º argumento opcional: **sem**
`{ replacementId }` entra o próximo elegível da ordem (`pickSwapReplacement`);
**com** ele entra exatamente o escolhido, desde que
`isEligibleSwapReplacement` confirme — a validação roda no SERVIÇO, nunca só na
tela. `eligibleSwapReplacements` devolve a lista inteira de elegíveis e é o que
a interface oferece; por construção (e por teste) o primeiro item dela é sempre
o que `pickSwapReplacement` escolheria sozinho. Também: `setPlayParticipantSkip`,
`setPlayParticipantPartner`. UI dedicada em `v2/components/games/AthletePlayOrganizer.jsx`
(seções Participantes, Quadras e jogos, e "Ordem de participação"). No Play NÃO há
ranking do dia nem publicação no ranking. Regras: `game_days` com `format == 'play'`
permitem que qualquer MEMBRO opere a fila (aditivo em `firestore.rules`).

#### Grupos dentro do Play — flag `play_groups` (default OFF)
Divide a fila do Play em **grupos** (por nível, por tipo de dupla — mista ou do
mesmo sexo —, ou turmas livres): cada um com a sua fila, e as partidas saem
DENTRO do grupo. Desligada a flag (ou sem grupo no dia), o Play é o de sempre.
Doc completo: `docs/39-PLAY-GRUPOS.md`.
- `domain/playGroups.js` — modelo (config, validação, `levelInRange`,
  `fitsFormation`, `suggestPlayGroupAssignments`, modelos de criação,
  `groupsConfigWarnings`, `describeGroupRules`);
- `domain/playGroupsDraw.js` — `pickGroupedMatch` (cada grupo propõe, a política
  escolhe), `makeGroupsDrawer` (o sorteador que previsão e serviço compartilham),
  `explainGroups` (o "por que não joga" em português), `buildGroupedPlayView`,
  `courtHasMatch`;
- `playRotation.js` aceita `groups` (o sorteador) na previsão, na ordem de
  entrada e na rodada — **injetado**, para não criar ciclo de importação;
- serviço: `setPlayGroups`, `setPlayParticipantGroup`, `assignPlayGroups`,
  `resolveEntryGroup` (quem chega cai no grupo do nível) e `createNextPlayGame`
  com grupos (nível buscado ANTES de escolher);
- hooks: `usePlayGroups` (leitura/sorteador) e `usePlayGroupMutations`
  (gravação — **fora** de `useGameDays.js` de propósito);
- UI: `v2/components/games/playGroups/` + `AthletePlayOrganizer`,
  `AthletePlayParticipant` e o telão.
⚠️ Nenhuma tela chama `pickGroupedMatch`; nenhuma lê `gameDay.play_groups` por
fora de `usePlayGroups` (a flag valeria só em parte). Guarda de fonte:
`src/core/guards/playGrupos.test.js`.

### Formato "Americano aprimorado" (`americano_live`) — flag `gameday_americano_live`
O Americano organizado como o Play: as partidas nascem **uma a uma, quadra por
quadra**, mas **com placar**, ranking do dia e publicação no ranking da
plataforma. Domínio puro em `domain/americanoLive.js` (com testes):
- `drawNextAmericanoLiveMatch` — o primeiro da fila SEMPRE entra (baseline do
  Play); os outros três saem de uma janela dos 8 primeiros, pareados pelo motor
  do Americano (`pairFourBalanced`), com a posição na fila somada ao custo;
- `fixedPairsWithin(ids, participantes)` — a ponte da DUPLA VINCULADA para o
  motor, que trabalha com ids e não conhece `partner_id`. 🐞 Sem ela, a dupla
  era mantida na mesma PARTIDA e saía uma CONTRA a outra: da segunda partida em
  diante, repetir aquela parceria custava 10 e o motor as separava. Passe
  `fixedPairs` em **todo** caminho de sorteio (partida avulsa, rede, custo do
  grupo na rodada e previsão) — o vínculo é FILTRO antes do custo, não mais um
  critério dentro dele, e a parceria vinculada não é cobrada como repetição;
- `forecastAmericanoLiveMatches` — previsão por quadra, já **com as duplas**;
  quadra ocupada vem `conditional: true`. O parâmetro `participants` serve só
  para nomear quem volta da quadra (não está na fila);
- `americanoLiveProgress` / `suggestAmericanoLiveTotal` — a bússola do dia
  (`ceil(n(n-1)/4)` partidas para todos com todos, contra todos duas vezes).

Serviço: `createNextAmericanoLiveGame`, `createAmericanoLiveRoundForFreeCourts`,
`submitAmericanoLiveResult`, `updateAmericanoLiveResult`,
`createManualAmericanoLiveGame`; e, reaproveitados do Play, `cancelPlayGame` e
`noShowSwapPlayGame`. UI em
`v2/components/games/AthleteAmericanoLiveOrganizer.jsx`, que **compõe** as
seções do Play e as do Americano em vez de reimplementá-las.

**Corrigir a quadra vale nas DUAS telas** (painel e telão): tocar no nome de
quem está em quadra abre `CourtPlayerDialog` (deixar de fora × substituir), e
"Cancelar partida" devolve os quatro à fila sem placar nenhum. 🐞 Antes as duas
ações só existiam no telão, e desfazer um sorteio no painel exigia lançar um
resultado que não aconteceu para depois apagá-lo — um placar falso passando
pelo ranking do dia. `cancelPlayGame` **recusa** partida que já tem placar: essa
sai pela lista de partidas concluídas, que re-sincroniza o ranking.

O fluxo é de DOIS passos: **"Lançar resultado"** grava o placar e libera a
quadra; só então aparece **"Gerar próxima partida"**. Há teste preso nisso.

Banco: nenhuma coleção, índice ou regra nova — só um valor novo em
`game_days.format`. Este formato **não** herda o atalho colaborativo do Play
(`isPlayGameDayMember`, confinado a `format == 'play'`): quem opera é o criador,
quem ele nomeou, ou qualquer inscrito se ele abriu a gestão.

Detalhes: `docs/17-DIA-DE-JOGO-AMERICANO-APRIMORADO.md`.

### Sorteio aditivo de jogos
"Sortear jogos" é **aditivo**: gera novos jogos com a lista ATUAL de
participantes e os ADICIONA aos existentes, sem apagar os que já têm resultado
lançado. Quando há jogos SEM resultado, o diálogo pergunta se devem ser mantidos
ou substituídos pelos novos. As rodadas novas são numeradas após as já
existentes. Domínio puro em `clubs/domain/gameDayDrawMerge.js`
(`planAdditiveDraw`/`offsetRounds`/`splitGamesByResult`); persistência via
`appendGameDayGames` (atleta) / `appendEventGames` (clube), que só removem os ids
indicados e nunca tocam nos jogos com resultado.

#### Americano ciente do histórico (variação + equilíbrio)
Ao re-sortear (formato **Americano**), quando atletas entram/saem ou os jogos
sem resultado são substituídos, o motor leva em conta o que **já aconteceu no
dia** — os jogos MANTIDOS (`planAdditiveDraw().keptGames`: sempre os com
resultado; e também os sem resultado quando não são substituídos). Domínio puro
em `clubs/domain/gameDayDraw.js`:
- `buildDrawHistory(keptGames, currentIds)` — extrai, só dos participantes
  atuais, as **duplas** já formadas, os **adversários** já enfrentados, o nº de
  **partidas** disputadas e o nº de **rodadas presentes** (derivado da rodada de
  entrada de cada um);
- `generateGameDayGames(ids, { rounds, seed, history })` — semeia esses
  contadores para (a) **evitar repetir** parcerias/confrontos e (b) equilibrar a
  **participação por TAXA** (jogos ÷ rodadas presentes): quem está abaixo da sua
  taxa justa entra primeiro; quem entrou tarde recebe participação equilibrada
  **sem** ser forçado a igualar o TOTAL de quem entrou desde o início.

Sem histórico (1º sorteio) o comportamento é idêntico ao anterior — determinismo
por seed preservado. Só o Americano usa o histórico; Mexicano/Rei da Quadra
seguem com sua lógica própria.

#### Quadras disponíveis (fila justa)
O sorteio do **Americano** aceita o nº de **quadras simultâneas** disponíveis
(`courts`, informado no diálogo "Sortear"). O campo é **livre** (1..12,
independente do nº de atletas) e pode ficar **em branco** = automático (uma
quadra por grupo de 4), que é o comportamento histórico, inalterado. Se o valor
passar do que o nº de atletas comporta, o motor limita sozinho (`normalizeDrawCourts`).

Com ele, cada rodada tem no máximo `courts` jogos. Ex.: **12 atletas em 2
quadras** → 8 jogam e 4 aguardam; na rodada seguinte esses 4 entram junto com 4
dos que jogaram, formando as duas próximas quadras. A escolha de quem entra
continua sendo **"quem menos jogou primeiro"** (desempate: quem mais descansou),
então a fila circula e a **distribuição de jogos segue equilibrada** ao longo do
dia (diferença máxima de 1 jogo entre atletas).

`suggestRounds(n, courts)` também considera a fila: quando as quadras reduzem o
que o nº de atletas permitiria, sugere mais rodadas para preservar a média de
jogos por pessoa. Sem o parâmetro, devolve exatamente o valor de antes.
Domínio: `normalizeDrawCourts` + `generateGameDayGames({ courts })` em
`clubs/domain/gameDayDraw.js`.

#### Re-sorteio não repete as duplas substituídas
`buildDrawHistory(keptGames, ids, { formationGames })` separa duas coisas que
antes andavam juntas:

- **participação** (jogos disputados / rodadas presentes) → vem só dos jogos
  **mantidos**, porque os substituídos não aconteceram;
- **memória de formações** (duplas e adversários) → vem de `formationGames`,
  normalmente **todos** os jogos do dia, inclusive os que estão sendo trocados.

Sem isso, re-sortear substituindo os jogos sem resultado podia devolver
exatamente as mesmas duplas que o organizador quis trocar. Os três organizadores
passam `formationGames` com a grade atual. Sem a opção, o comportamento é o de
antes.

### Ranking do dia (classificação interna)
Entre "Jogos" e "Resultados no ranking", o organizador mostra o **Ranking do
dia**: cada participante com jogos, vitórias, derrotas, saldo de pontos e pontos
sofridos. Ordenação: mais vitórias → menos derrotas → melhor saldo → menos
pontos sofridos. Só conta jogos decididos; é independente do ranking geral da
plataforma. Domínio puro em `clubs/domain/gameDayLeaderboard.js`; UI compartilhada
em `clubs/components/GameDayLeaderboard.jsx` (atleta e clube).

### Ranking (opt-in)
Ao publicar, os jogos DECIDIDOS são espelhados na MESMA coleção materializada dos
clubes — `club_event_games` — com `event_id = game_day_id`, `source =
'athlete_game_day'` e `club_id` **resolvido por partida** (o clube comum a TODOS
os atletas da partida, ou `null`). Assim consomem os resultados sem alteração:
- **Ranking individual** (`ratingService.recomputeAllRatings`);
- **Ranking de duplas** (`ratingService.listFinishedEngineMatches` também lê
  `club_event_games`);
- **Ranking interno dos clubes** (`functions/clubRanking.js`, quando `club_id`).
Domínio puro em `domain/gameDayRanking.js`.

**Rodadas sorteadas × partidas avulsas — mesmo tratamento.** Não há filtro por
`round` em nenhum consumidor: uma partida manual (`round: null`) e uma rodada
sorteada entram no espelho pelas MESMAS regras (`buildGameDayMatch` só exige jogo
decidido, lados iguais e `user_id` válido — convidados sem conta são ignorados).
A diferença "Partidas avulsas" × "Rodada N" é apenas rótulo de exibição.

**Resolução ROBUSTA do `user_id` de cada slot.** Para espelhar, todo slot do jogo
precisa resolver para um `user_id`. Antes, a resolução usava só o id do
documento do participante (`byId.get(slot.id)`); quando um participante era
removido e readicionado ele ganhava um NOVO id de documento, então jogos antigos
(sorteados ou avulsos legados sem `user_id` embutido) referenciavam um id
OBSOLETO, não resolviam e o jogo inteiro sumia do espelho — aparecia no ranking
do dia (que chaveia por id do slot) mas não no rating/ranking/DUPR (o sintoma
"13 disputadas · 9 espelhadas"). Agora `buildParticipantResolver` +
`resolveSlotUid` (em `clubs/domain/rankingPublishing.js`) resolvem em ordem:
(1) participante pelo id do documento; (2) `user_id` embutido no slot;
(3) participante pelo NOME único do dia (recupera id obsoleto); (4) o próprio
`slot.id` quando ele já é um `user_id`. Nomes AMBÍGUOS (dois participantes com
conta e mesmo nome) não são adivinhados, e convidados sem conta seguem de fora.
A mudança é aditiva: slots que já resolviam retornam o MESMO uid. Além disso, os
organizadores passaram a EMBUTIR `user_id` também nos jogos sorteados
(`drawnSlot`), tornando cada jogo autossuficiente para o espelho.

**Propagação de edições (idempotente).** `buildGameDayRankingMatches` recebe
opcionalmente `publishedById` (id → documento já espelhado). Com ele, jogos JÁ
publicados são REAVALIADOS via `mirrorDecisionChanged` (compara placar, vencedor,
lados, modalidade e clube): se o resultado mudou, o espelho é regravado
(preservando `created_at`); se deixou de ser decidido, é removido; se nada mudou,
conta como `already_published`. Sem `publishedById`, mantém o comportamento legado
(já publicado = pula). `applyGameDayMirror` lê os docs completos
(`listRankingDocs`) para habilitar essa propagação — assim uma correção de placar
de qualquer partida (sorteada ou avulsa) reflete em ranking/rating/exportação.

### Meu desempenho (sempre, independente do ranking)
`getMyGameDayGames(uid)` + `useMyGameDayGames` reúnem TODOS os jogos de dia de
jogo do atleta (decididos) — do espelho publicado (`club_event_games` por
`array-contains`) e da fonte `game_days/.../games` (mesmo sem publicação),
deduplicando pelo id determinístico `gd_${gameDayId}_${gameId}`. Isso alimenta:
- **Estatística** (`usePlayerStats` funde via `foldGameDayGamesIntoStats`);
- **Meus jogos** (`MyGamesPanel` mescla no histórico).
Domínio puro em `domain/myGames.js`. A publicação no ranking NÃO afeta o
desempenho pessoal — este mostra sempre todos os jogos do atleta.

**Formato (individual × duplas):** todo jogo de dia de jogo é em DUPLAS
(americano/mexicano/rei da quadra); o formato NÃO muda por um parceiro não
estar cadastrado. `mirrorGameToMyGame`/`sourceGameToMyGame` classificam via
`normalizeStatsFormat` (só `kind === 'singles'` explícito é individual; o resto
é duplas) — a antiga heurística por nº de jogadores foi removida porque contava
como individual uma dupla com convidado avulso. Cada jogo normalizado carrega
também `partner` (parceiro da minha dupla) além de `opponent`, para o histórico
exibir **minha dupla vs dupla adversária**.

## Dia de jogo da ARENA (flag `arena_game_day`, 2026-09-12)

A arena cria o próprio dia de jogo, marcado no calendário — e as quadras
escolhidas **ficam fechadas para reserva**. **Nenhuma coleção nova**: é este
mesmo `game_days`, com campos aditivos (`arena_id`, `arena_slots`,
`signup_mode`, `capacity`). **Ausente `arena_id`, nada aqui vale** — o dia de
jogo do atleta segue idêntico, e há teste travando isso.

O que vem de graça por ser o mesmo documento: participantes, sorteio, fila do
Play, placar do Americano aprimorado, ranking do dia, telão, publicação no
ranking e os tutoriais. **O ambiente do atleta não precisou de nada novo.**

O que é só da arena vive em `domain/arenaGameDay.js`:

| Função | Para quê |
|---|---|
| `normalizeArenaGameDayInput` | valida quadras, horários e limites |
| `findGameDayOverlaps` | dois dias na mesma quadra só em horários diferentes |
| `unavailabilityPayloadsFor` | os bloqueios que fecham o calendário |
| `arenaGameDayVacancies` | vagas no dia e por quadra |
| `canSignUpToArenaGameDay` | pode entrar? e, se não, **por quê** |

⚠️ **Numa tela, pergunte ao hook `useGameDayRoles(gameDay, participants)`**, não
a `canManageGameDay` direto: ele soma criador + admin nomeado + **gestor da
arena**, e é um lugar só para as cinco telas que precisam disso.

Detalhes e as correções de regra que vieram junto: `docs/22-DIA-DE-JOGO-DA-ARENA.md`.

## Onde achar mais
- `docs/06-MODULES.md` § games
- `docs/05-DATA-MODEL.md`


---

## Telão do dia de jogo (2026-09-05)

`domain/gameDayBoard.js` (puro, testado) separa os jogos do dia em
`live` / `upcoming` / `recent`, servindo tanto os formatos de GRADE (a rodada
corrente é a primeira com jogo sem placar) quanto os de QUADRA A QUADRA (o que
separa é o `status`). Para AGRUPAR, as funções não precisam do formato: um jogo
com `status` é quadra a quadra, sem `status` é grade — por isso o mesmo painel
serve ao dia de jogo do atleta e ao do clube. Para saber se há PLACAR, aí sim
recebem `format` (opcional): é o que distingue o Play, que não grava resultado,
do Americano aprimorado, que grava. Omitido, o comportamento é o antigo.

A página é `v2/pages/V2GameDayTelao.jsx`, na rota `/dia-de-jogo/:id/telao`
(declarada em `src/App.jsx`, **fora do V2Layout**). Leitura para todos; quem
ORGANIZA um dia quadra a quadra também conduz o dia por ali. Sem impacto no
banco.

Detalhes: `docs/14-DIA-DE-JOGO-TELAO.md`.

---

## Quem organiza o dia de jogo (2026-09-06)

`domain/gameDayRoles.js` (puro, 25 testes) responde a três perguntas, e é a
ÚNICA fonte de verdade sobre permissão de dia de jogo:

| Função | Responde |
|---|---|
| `canConfigureGameDay(gd, uid)` | Pode editar, arquivar, mudar o modo, nomear admin e publicar no ranking? → **só o criador** |
| `canManageGameDay(gd, uid, { participants })` | Pode operar as partidas (sortear, criar próxima, substituir, indisponível, vincular dupla, incluir/excluir participante)? |
| `isGameDayAdmin(gd, uid)` | É o criador ou está em `admin_uids`? |

Dois modos, guardados em `game_days/{id}.manage_mode`:

- `owner_only` (**default, inclusive quando o campo não existe**) — só o criador
  e quem ele nomeou.
- `participants` — qualquer uid inscrito (`participants` ou `member_uids`).

Nomear admin é aditivo: entra em `admin_uids` **e** em `member_uids` (para ver o
dia de jogo privado); remover tira só de `admin_uids`, a inscrição fica.

**Por que publicar no ranking não é delegável:** `club_event_games` exige
`isGameDayOwnerOf(event_id)` nas regras. Abrir esse botão para um admin só
produziria um botão que falha no Firestore — então ele continua do criador.

**Regra de ouro da UI:** comando que o usuário não pode acionar não é renderizado
(nem desabilitado). Coberto por `v2/components/games/gameDayPermissions.runtime.test.jsx`
(13 testes) e pelas regras reais em `tests/rules/gameDayRoles.rules.emulator.mjs`
(24 asserções no emulador), que provam também que um admin não consegue se
auto-promover, mudar o modo, virar dono, renomear, arquivar ou publicar.

## O sorteio de grade tem UMA fonte (2026-09-18)

`buildGameDayDraw` (`services/gameDayDrawPlanner.js`) é a única função que
sorteia dia de jogo de grade — usada pelo painel do atleta, pelo da arena e
pelo do clube. Formato, nível unificado, sorteio aditivo e duplas vinculadas
valem nas três telas por construção.

🐞 Antes havia duas cópias do mesmo `handleDraw` e elas divergiram: a do atleta
ganhou Mexicano e Rei da Quadra, a do clube ficou só no Americano — e nada na
tela avisava. `src/core/guards/diaDeJogoUniforme.test.js` lê o código-fonte e
reprova quem chamar os motores por fora da fonte única.

**Dupla vinculada vale em três momentos** (quem joga a rodada, em que grupo de
4, de que lado). Garantir só o último deixa a dupla em quadras diferentes;
garantir só os dois primeiros a coloca uma CONTRA a outra. Mexicano e Rei da
Quadra não honram vínculo — as duplas saem da classificação/resultado —, e a
tela avisa (`fixedPairsIgnored`) em vez de ignorar calada.
Ver `docs/25-DIA-DE-JOGO-COMO-MODULO.md`.

## Sortear a rodada: todas as quadras de uma vez (2026-09-14)

⚠️ **Com 8 jogadores em 2 quadras, sortear quadra a quadra congela os grupos.**
Quando a quadra 1 termina, os únicos 4 na fila são os 4 que saíram dela — e com
quatro pessoas só existe um grupo possível. Não é o motor de rodízio: é o
momento do sorteio.

| função | onde | devolve |
|---|---|---|
| `drawPlayRoundForFreeCourts(order, { courts, games, history })` | `domain/playRotation.js` | `[{ court, ids }]` |
| `drawAmericanoLiveRoundForFreeCourts(order, { courts, games, levels })` | `domain/americanoLive.js` | `[{ court, ids, side_a, side_b }]` |
| `createPlayRoundForFreeCourts(gdId, actor)` | `services/gameDayService.js` | grava a rodada num LOTE só |
| `createAmericanoLiveRoundForFreeCourts(gdId, actor)` | idem | idem |
| `finishPlayGame(gdId, gid, actor, { createNext })` | idem | `createNext: false` libera a quadra sem sortear |

Regras que valem a pena não desfazer:

- **As duas funções de rodada saem da PREVISÃO** (`simulatePlaySequence` /
  `forecastAmericanoLiveMatches`), nunca de um sorteio paralelo. É o que
  garante que o "quem entra em cada quadra" anunciado na tela seja o que é
  criado. Há teste travando a igualdade.
- **No Americano aprimorado, a rodada é escolhida como UM TODO**
  (`bestAmericanoLiveRound`, privada em `domain/americanoLive.js`): os grupos de
  uma rodada são disjuntos, então o custo da rodada é a soma dos custos dos
  grupos sobre o mesmo histórico, e dá para otimizar a partição inteira. Sem
  isso a primeira quadra leva o melhor quarteto e a última herda o que sobrou —
  com 8 em 2 quadras, o dia inteiro formava **12 das 28 duplas**; com a rodada,
  **28 de 28**. Com UMA quadra livre o caminho é exatamente o de antes.
- **A frente da fila não é sacrificada pela variedade.** A rodada é obrigada a
  incluir o primeiro elegível e os `k·4 − 4` primeiros da fila; sem isso, buscar
  duplas inéditas no fundo empurra sempre a mesma pessoa para fora.
- **Um lote só.** Meia rodada — uma quadra criada e a outra não — consome a
  fila pela metade e ninguém entende o que aconteceu.
- **`createNext` continua `true` por padrão.** Nada muda para quem não usa a
  rodada.
- O botão só aparece com **mais de uma quadra** e só habilita com **duas
  livres e fila para as duas**; enquanto não dá, a tela explica o caminho em
  vez de só desabilitar.

---

## ⚠️ Falha não é lista vazia (Onda AV)

`const { data = [] } = useGameDay…()` devolve `[]` quando a consulta **falha** —
e a tela conclui que não existe nada. Nas telas de dia de jogo isso virava
afirmação: *"Nenhum dia de jogo ainda"* para quem tem dez, *"Dia de jogo não
encontrado — ele pode ter sido removido ou você não tem acesso"* na beira da
quadra.

Se a tela vai **afirmar** algo a partir do vazio, ela precisa de `isError` e de
`<V2ErrorState onRetry={refetch} />`. Guarda de fonte em
`core/guards/falhaNaoEVazio.test.js`. Ver `docs/27-FALHA-NAO-E-VAZIO.md`.

⚠️ O guarda deixou de ser uma **lista** de telas e virou **varredura**
(`core/guards/afirmaVazio.js`): ele examina quem EXISTE no escopo, não quem
alguém lembrou de cadastrar. Foi assim que apareceram, depois de três ondas
"fechando a classe", a lista de torneios, a aba de modalidades e — o mais
caro — o organizador **legado** do clube
(`modules/clubs/components/GameDayOrganizer.jsx`), que ainda tinha o defeito
de sorteio da Onda AW: o `orderBase` sai dos jogos carregados, e com a
consulta falhando a rodada nova nascia com a numeração das que já
aconteceram. **Correção de classe feita nos organizadores modulares precisa
ser feita no legado também** — ele não foi migrado, de propósito, e serve toda
data de clube anterior à Onda AS.

## ⚠️ O dia de jogo diz o que ele É

`describeGameDayRules` (`domain/gameDayRules.js`) traduz o dia nas linhas que a
tela mostra — formato, placar, ranking da plataforma, dupla vinculada, quadras,
vagas, quem conduz, quem enxerga. `GameDayRulesCard` é montado **dentro do
`GameDayModule`**, e é assim de propósito: as três origens recebem o resumo por
construção, sem ninguém precisar lembrar de montá-lo em cada tela.

O predicado `formatHonorsFixedPairs(format)` mora aqui: **Mexicano e Rei da
Quadra não honram dupla vinculada**, e isso não é omissão — neles as duplas
saem da classificação da rodada, que é o que define os dois formatos.

## ⚠️ As configurações do dia também são do MÓDULO

Formato, **quadras**, **quem organiza as partidas**, a lista de
**organizadores** e — só onde a origem manda neles — **nome, data e local**
vivem num CARTÃO só, `v2/components/games/GameDaySettingsCard.jsx`, montado
dentro do `GameDayModule` — é isso que as faz chegar iguais ao atleta, à arena
e ao clube. 🐞 `GameDayAdminsCard` (o cartão *Organização*) deixou de existir:
ele trazia o modo de gestão, e o mesmo campo passou a existir nos dois cartões
ao mesmo tempo. `CreateGameDayDialog` só CRIA — configurar é um cartão que
ABRE, não um modal; **arquivar** continua no cabeçalho, porque é o único ato
que tira o dia da tela.

⚠️ **Cartão novo no dia de jogo não leva margem**: quem espaça é o container do
`GameDayModule`. O módulo já devolveu um fragmento, e o intervalo entre cartões
mudava a cada cartão e de origem para origem. 🐞 Enquanto cada origem montava a própria configuração, o dia de jogo do
**clube** ficou sem nenhum lugar para dizer quem conduz o dia, e o número de
quadras não aparecia nos formatos de GRADE (o padrão de uma data de clube).

Os diálogos de **criação** seguem oferecendo os três; na **edição**, não — dois
lugares editando o mesmo campo divergem.

⚠️ `play_courts` na **arena** é DERIVADO das quadras reservadas e por isso é
mostrado em leitura. Nos formatos de grade ele semeia o diálogo de sorteio, mas
**só a partir de 2**: o valor 1 é o padrão de criação e é indistinguível de "não
configurado".

Uma data **legada** de clube só pode ser convertida para o módulo quando está
**vazia** (`canUpgradeLegacyDate`, recortado por `date_id`) — as duas casas
guardam em lugares diferentes, e converter data com gente ou jogo esconderia
documentos que seguem no banco.

Ver `docs/25-DIA-DE-JOGO-COMO-MODULO.md` §8.

## Jogos com vaga (2026-09-30)

- `domain/playDiscovery.js` — `buildPlayList`: a lista única de "onde dá para
  jogar" (dias de jogo públicos do atleta e da ARENA, os do CLUBE da pessoa,
  jogos abertos, convites), do mais cedo ao mais tarde, sem o que já terminou.
  `gameDayEndsAt`/`gameDayStartsAt`/`gameDayVacanciesLeft`.
- `hooks/usePlayDiscovery.js` — as leituras (a mesma no início e no
  Procura-se jogo); `services/gameDayService.js#listUpcomingPublicGameDays`
  (`visibility == public` + `date IN [30 dias]`, sem índice composto).
- `domain/gameDayJoin.js` — `joinPanelApplies`: quem vê o "Participar" dentro
  do dia de jogo. `joinPublicGameDay` delega a `signUpToArenaGameDay` quando o
  dia é de arena. Ver `docs/34-MINHA-REGIAO.md`.

### Entrar e sair em todo lugar (2026-09-30, doc 35)

- A lista agora traz os dias de jogo dos **CLUBES** da pessoa
  (`listUpcomingClubGameDays`: `club_id == X` + `date IN [30 dias]`, uma
  consulta por clube, que a regra só deixa passar para o membro) e cada item
  diz `origem`, `estou`, `cabe`/`motivo` (faixa de nível do jogo aberto),
  `porQuadra` e `fonte`. O que a pessoa já tem fica ("Você vai"); o que ela
  criou, não. `playItemsForMe` = o que ela pode entrar (o início usa); com
  `{ naAgenda: true }` (Agenda no início) o que ela já tem sai — está na agenda.
- `joinPublicGameDay` aceita o dia de **clube** (inclusive para quem agendou a
  data) e recusa o privado que não é de clube DIZENDO que é só por convite.
- `leaveGameDay` — sair sozinho, em qualquer origem: apaga a própria inscrição
  e tira SÓ quem saiu da lista (`arrayRemove`); nunca recalcula a lista inteira
  (a regra recusava quando havia administrador nomeado). `leaveArenaGameDay`
  delega a ele; `useLeaveGameDay` é o hook.
- `hooks/useGameDayJoin.js` — `useJoinPanelApplies`: o painel "Participar" e o
  cartão do Play fazem a MESMA pergunta (no clube, "sou do clube?").
- Telas: `v2/components/games/play/` — `PlayItemAction` (o botão, por origem),
  `PlayGameDayCard`, `OpenGameDaysForMe` ("Com vaga para você" no Dia de
  jogo). Ver `docs/35-JOGAR-ENTRAR-E-SAIR.md`.

## Dia vinculado a clube ou arena (2026-10-26)

- `domain/gameDayLink.js` — a fonte única do vínculo: `buildLinkPatch`,
  `canLinkGameDay`, `isLinkedGameDay`, `LINKED_VISIBILITY` (vinculado = sempre
  público), `splitGuests`/`isGuest` (convidado é só rótulo; lista de membros
  desconhecida não rotula ninguém), `linkOptions` (só clube que administra e
  arena que gere). Campos `link_*` em `game_days`; **nunca** `club_id`/`arena_id`.
- `services/gameDayService.js` — `updateGameDay` valida, força público, audita
  (`game_day_linked`/`game_day_unlinked`) e regrava o espelho do ranking quando o
  clube muda (apagar + recriar em dois lotes: `club_id` é imutável);
  `listClubLinkedGameDays`/`listArenaLinkedGameDays` filtram o vínculo **e**
  `visibility == 'public'`.
- `hooks/useGameDayLink.js` e telas `v2/components/games/GameDayLinkSection`,
  `GameDayLinkGuests` (dentro da seção), `LinkedGameDaysSection`. Ver `docs/25-DIA-DE-JOGO-COMO-MODULO.md` §13.

## Data e horário obrigatórios; admin da plataforma em qualquer dia (2026-11-03)

- `normalizeGameDayInput(input, { defaultDate })` exige o horário de início. Sem
  data, vale `defaultDate`: `todayISO()` ao criar e `gameDayCreationDate(atual)`
  ao editar (o dia LOCAL de `created_at_ms`). `updateGameDay` só confere
  `title`/`date`/`time` quando o patch os traz, então um dia antigo sem horário
  não trava outras edições. O clube passou a exigir data e hora em `date_time`.
- `gameDayRoles.js` ganhou a opção `platformAdmin` em `isGameDayAdmin` e
  `canConfigureGameDay`, que `canManageGameDay`, `canEditPlayGroups` e
  `canConfigureLineControl` repassam. `useGameDayRoles` a preenche com
  `isPlatformAdmin` e devolve `ehAdminDaPlataforma`. Na regra, o `adm()` entrou
  em `isGameDayAdminOf`.
- A aba Painel admin → Torneios → Dias de jogo usa `listAllGameDaysForAdmin`
  (`orderBy('created_at_ms')` + `limit`, sem índice composto; corta nos 500
  mais recentes), `useAllGameDaysForAdmin` e o domínio `adminGameDays.js`.
- Detalhes em `docs/15-DIA-DE-JOGO-PERMISSOES.md` §2 e `docs/25-DIA-DE-JOGO-COMO-MODULO.md` §14.

## Quadras do local (docs/25 §17)

`game_days.court_numbers` (opcional, `normalizeGameDayCourts` em `domain/gameDay.js`)
diz quais quadras do local o dia usa. Os jogos seguem gravando o índice do dia; o
rótulo sai de `useCourtNumber()` (`v2/components/games/courtNumbersContext.js`, que o
`GameDayModule` e o telão preenchem). Mudar só a contagem para outro tamanho apaga a
lista (`updateGameDay`).

## O esporte do dia de jogo e do convite (2026-12-15)

Multi esportes, etapa 4 (`docs/62-MULTI-ESPORTES.md` §5C). `game_days.sport` e
`open_games.sport` são opcionais e **só existem quando o esporte não é
pickleball**: grave por `sportField(id)` (criação) e `sportPatch(id)`
(edição), leia por `sportOf(doc)`/`isDefaultSport(doc)`.

- Criação: `normalizeGameDayInput`, `normalizeOpenGameInput` e
  `normalizeArenaGameDayInput` (na arena o esporte sai das quadras:
  `arenaGameDaySports`, com `errors.sport` quando não fecha).
- Edição: `updateGameDay({ sport })`, pelo seletor das configurações do dia
  (só sem partidas; dia publicado não troca). `updateArenaGameDay` mantém o
  esporte.
- "Jogar": cada item de `buildPlayList` tem `sport`; `playItemsOfSport` filtra
  a lista e `playItemsForMe({ sports })` o que é sugerido à pessoa.
- Só o pickleball: `publishGameDayToRanking`, `getMyGameDayGames`, o ranking da
  casa, o balanço do jogo, a escolha do DUPR e o controle de linhas (guarda
  `src/core/guards/multiEsportes.test.js`).
- **Nível** (`docs/62` §5D): o nível de um esporte não vale no outro.
  `fetchUnifiedLevelsByParticipant(participantes, dia)` leva SEMPRE o dia (há
  guarda de fonte): em dia de outro esporte devolve o nível declarado naquele
  esporte. A lista de níveis que a tela oferece é `dayLevelScale(dia)`
  (`domain/dayLevels.js`); nunca use `PLAY_GROUP_LEVEL_STEPS` numa tela.
  O jogo aberto da arena segue a mesma regra (`docs/62` §5E): a vaga copia o
  esporte do dia e `updateGameDay({ sport })` espelha a troca e limpa a faixa
  dela.
- **Placar do esporte** (`docs/62` §5F): o formato do dia é
  `game_days.scoring`, lido só por `scoringOf(dia)`
  (`core/domain/sportScoring.js`) e, na tela, por `useDayScoring()`
  (`hooks/useDayScoring.js`; o provedor é montado no `GameDayModule` e no
  telão). `updateGameDay({ scoring })` normaliza por `scoringPatch` e a troca
  de esporte zera o formato. `domain/gameSets.js` segue sendo o único que
  traduz parciais em campos do jogo; o set com `mtb: true` vale um game.
- **Simples ou duplas do esporte** (`docs/62` §5G): `defaultKindOf(dia)`
  (`domain/gameKind.js`) é o tipo em que o dia começa (simples no tênis de
  mesa e no squash). `courtKindsFromGames(jogos, quadras, dia)` e
  `useCourtKinds(jogos, quadras, dia)` levam sempre o dia; o serviço faz a
  mesma conta (`kindForCourt`).
  `declaredLevelFor` decide o que o participante guarda (o código do cadastro
  não é gravado em dia de outro esporte) e `updateGameDay({ sport })` limpa as
  faixas dos grupos e o `play_level` dos participantes.
