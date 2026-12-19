# `tournament/` — Núcleo: torneios e modalidades

> **Painel do torneio** (2026-12-16, docs/65 §1): a primeira aba da gestão
> (`?secao=resumo`, rótulo "Painel", aba padrão) junta linha do tempo,
> "Precisa de você" (cada item com a `secao` da aba que resolve), "No dia",
> números, dinheiro da sacola e atalhos. Conta pura em `domain/painel.js`
> (`tournamentTimeline`, `tournamentDay`, `tournamentMoney`, `tournamentNeeds`)
> sobre `domain/ops.js`; zero banco novo. Desde 2026-12-17 o Painel tem
> "Tudo do torneio" (`tournamentAreas`: um atalho com a situação de cada aba)
> e diz onde ligar as ferramentas de organização (o quadro de tarefas).

> **Transferir inscrição** (2026-12-17, docs/26 §24): aba Inscrições → ⇄. A
> conta é `checkTransfer` (`domain/registrationTransfer.js`), refeita pelo
> serviço `transferRegistration` com o banco relido; grava `modality_id`,
> `seed: null` e, com o destino lotado, a lista de espera. Sem campo novo.

> **Premiação e brindes** (2026-12-17, docs/65 §11, flag `tournament_org_tools`):
> aba `?secao=premiacao` (`v2/components/tournament/awards/TournamentAwardsPanel`)
> e bloco "Premiação" na Visão geral e em `/p/:id` (`TournamentAwardsShowcase`).
> Régua em `domain/awards.js` (`normalizeAward`, `suggestAwards`, `publicAwards`,
> `awardsOf` para LER a vitrine), cópia no servidor com paridade
> (`functions/tournamentAwardsPolicy.js`); hook `hooks/useTournamentAwards.js`.

> ⭐ **Onda AT — formatos, grupos e chaves com qualquer número de inscritos.**
> Existe um padrão bom (regulamento USA Pickleball + práticas dos circuitos) e
> **o admin do torneio pode trocar tudo**. Domínios novos:
> `tiebreak.js` (desempate oficial com confronto direto — fonte ÚNICA),
> `crossGroup.js` (comparar grupos de tamanhos diferentes por aproveitamento +
> repescagem), `groupPlan.js` (em quantos grupos dividir N inscritos) e
> `directEntry.js` (quem pula fases e entra direto mais à frente).
> Ver `docs/26-TORNEIO-FORMATOS-E-REGRAS.md`.
>
> **A ordem de desempate é do TORNEIO** (2026-11-14): `tournaments.tiebreak_order`,
> editada na aba Geral. Toda conta (tabela, avanço, pódio) pergunta a
> `effectiveTiebreakOrder(tournament, phase)` (`domain/tournamentTiebreak.js`) e
> toda tela que a mostra usa `tournamentTiebreakSummary`. Nunca leia
> `phase.tiebreak_order` direto (guarda em `torneioRegras.test.js`). A página
> pública e a impressão escrevem a ordem embaixo da classificação
> (`v2/components/tournament/TiebreakCaption.jsx`).
>
> **Por que cada posição** (2026-12-13): `rankEntrantsInGroup` grava
> `tiebreak_next` (o critério que separou a linha da seguinte), o
> `rankingService` o repassa com `tiebreakOrder` da fase, e
> `v2/components/competition/TiebreakNotes.jsx` mostra "Como os empates foram
> decididos" na gestão, em `/p/:id` e na impressão. O confronto direto só vale
> com todos os empatados já se enfrentando (`headToHeadComplete`, docs/26 §3.2).
>
> **Faixa etária e idade** (2026-12-16, flag `tournament_lists`): a faixa da
> modalidade sai SÓ de `ageCategoryOf` (`domain/tournamentLists.js`): catálogo
> de 21 faixas (Sub-10 a 90+) ou a linha própria `custom` (`age_label`,
> `age_min`, `age_max`). A idade é contada pela escolha do torneio
> (`tournaments.age_ref`: inscrição ou 31/12, aba Geral) via
> `ageReferenceDate`; `evaluatePlayerEligibility(m, p, { tournament })`.
> Faixa própria não vai ao ranking oficial da federação. docs/26 §22.
>
> **Aba Listas** (mesma flag): `tournaments.lists` (faixa etária, nível por
> esporte, gênero, formato) e o padrão do admin em
> `platform_settings/tournament_lists` (`services/tournamentListsService.js`).
> Quem vale é `resolveTournamentLists` (hook `useTournamentLists`); o seletor
> da modalidade monta as opções por `ageCategoryChoices`/`modalityLevelChoices`/
> `genderChoices`/`formatChoices` e mantém sempre o valor já gravado. Nível
> próprio = `skill_level: 'other'` + `level_label`. docs/26 §22.4.
>
> **Perguntas da inscrição** (mesma flag): `tournaments.registration_questions`
> (`domain/registrationQuestions.js`), respostas em
> `tournament_registrations/{rid}/private/answers` (`services/registrationAnswersService.js`,
> gravadas por `createRegistration` contra as perguntas do banco), resumo e
> colunas na planilha (`buildRegistrationsCsv({ questions, answers })`). docs/26 §22.5.
>
> **Gerar modalidades** (mesma flag): `domain/modalityGenerator.js` monta as
> combinações das listas (formato × gênero × faixa × nível, sem simples misto,
> nome repetido desmarcado) e `GenerateModalitiesDialog` cria pelo
> `createModality` de sempre, uma por vez. docs/26 §22.6.


> **Pilar principal da plataforma.** Torneios de ponta a ponta: criação,
> modalidades, inscrições, sorteio, agendamento por quadra, jogos, ranking
> ao vivo, admins compartilhados, visão pública, impressão, telão e
> courtside scoring.

## Status

- **Páginas V2**: `V2Tournaments`, `V2Tournament`, `V2CreateTournament`,
  `V2JoinTournament`, `V2ModalityPage`, `V2FormatsGuide`, `V2TournamentTVMode`,
  `V2CourtsideScoring`, `V2TournamentWizard` (Onda 5b)
- **Componentes V2**: `V2TournamentDrawTab`, `V2TournamentModalitiesTab`,
  `V2TournamentRegistrationsTab`, `V2MatchesBlock`, `V2RankingBlock`,
  `V2OverviewBlock`, `V2Gallery`, `V2TournamentAdminPanel`,
  `V2ParticipationHistoryCard`, `V2ModalityInfoContent`, `V2Collapsible`,
  `V2TournamentOpsDashboard`, `V2BracketTree` (Onda 4b)
- **Services**: `tournamentService`, `modalityService`, `registrationService`,
  `participationService`, `matchService`, `drawService`, `rankingService`,
  `courtService`, `tournamentAnnouncementService`, `tournamentPhotoService`
- **Domain**: 25+ arquivos puros testados (scoring, draw, progression,
  doubleElimination, swiss, mexicano, reinaQuadra, schedule, ranking,
  capacity, eligibility, participation, formatExplain, whistTables,
  constants, archiveValidation, bracketLayout, tiebreak, crossGroup,
  groupPlan, directEntry, phaseRules, phaseAdvancePreview,
  registrationEntrant)

### ⚠️ A aba de sorteio tem DOIS ramos

`V2TournamentDrawTab` escolhe por `stages.length`: **uma** fase vai para o
`ModalityDrawBlock` (no próprio arquivo) e **várias** fases vão para o
`MultiPhaseDrawBlock`. Ferramenta acrescentada num ramo só **não dá erro** —
dá metade dos organizadores sem ela. Foi o que aconteceu com a entrada direta,
montada justamente no ramo onde ela não renderiza (`fases.length < 2 ⇒ null`).
`src/core/guards/torneioRegras.test.js` lê o código-fonte e reprova quem montar
`StageExplanation` ou `DirectEntryPanel` em apenas um dos dois.

### ⚠️ A próxima fase é montada num lugar só

`previewPhaseAdvance` (`domain/phaseAdvancePreview.js`) é chamada **pela tela**
(para mostrar quem passa antes do clique) e **pelo serviço** (para gravar). O
que se anuncia é o que acontece. Nunca chame `buildNextPhaseEntrants` direto
fora dali — há guarda de fonte.
- **Hooks**: `useTournament`, `useTournamentAnnouncements`,
  `useTournamentPhotos`, `useTournamentOps`, `useTournamentWizard`
- **Tests**: 200+ (scoring, draw, ranking são os mais densos)

## Schema (Firestore)

### `tournaments/{id}`
- `name`, `description`, `owner_id`, `status` (draft/published/registrations_open/registrations_closed/in_progress/finished/cancelled — `draft` só a equipe lê)
- `registration_opens_ms`, `registration_closes_ms`, `payment_deadline_ms` (opcionais, `docs/56`) + `registration_deadline` (o dia, em sincronia)
- `public: bool` (visível em `/p/:id`)
- `arena_id` (opcional, Sprint 4 ARE-14)
- `archived`, `archived_at`, `archived_by`
- `templates: bool` (Onda 5)
- `wizard_draft: object` (Onda 5b)

### `tournament_modalities/{id}`
- `tournament_id`, formato (single/doubles/americana/whist), nível,
  categoria, capacidade, taxa, config de fase

### `tournament_admins/{tournamentId_uid}` (id determinista)
- Admin compartilhado do torneio

### `tournament_registrations/{id}`
- Inscrição: modality_id, jogadores, level, check-in, status, taxa

### `tournament_matches/{id}`
- Jogo: modalidade, fase/rodada, duplas, placar, status, quadra, horário

### `tournament_groups/{id}`
- Grupos da fase de grupos

### `tournament_rankings/{id}` (materializado)
- Ranking por formato

### `tournament_courts/{id}`
- Quadras do torneio

### `tournament_announcements/{id}` (Onda 9b)
- Avisos em destaque no torneio

### `tournament_photos/{id}`
- Galeria de fotos

Regras: `firestore.rules` — match por coleção.

## Fluxo típico

1. Criar torneio → `createTournament` (status=draft, só a equipe vê; valida as datas com `scheduleProblems`)
2. Adicionar modalidades → `addModality`
3. Publicar → `publishTournament` (`published`, ou já `registrations_open` sem abertura futura); a arena da sede é avisada aqui. As inscrições abrem e encerram sozinhas pela data (`tournamentScheduleWorker`, servidor); o aviso à comunidade, se `public`, é do gatilho `tournamentScheduleNotify`. Regra pura em `domain/registrationWindow.js` — ver `docs/56-TORNEIO-RASCUNHO-E-PRAZOS.md`
4. Inscrições/check-in → `registerPlayer`, `checkinPlayer`
5. Sortear → `drawService` + `domain/draw.js` (seed reproduzível)
6. Agendar quadras → `courtService` + `domain/scheduling.js`
7. Registrar resultados → `matchService.updateScore` → atualiza ranking
8. Ranking recalculado → `rankingService` + `domain/phaseStandings.js` (a mesma conta do pódio)
9. Cloud Function `recomputeRankingOnTournamentChange` atualiza nacional

## Hooks expostos

```js
import { useTournament, useTournamentAnnouncements } from '@/modules/tournament/hooks/useTournament';
```

## Onde achar mais

- `docs/06-MODULES.md` § tournament
- `docs/01-AI-CONTEXT.md` §5 (rotas)
- `docs/09-UX-ANALYSIS/05-organizador-criacao-gestao.md` (ORG-*)
- `docs/09-UX-ANALYSIS/06-organizador-dia-de-jogo.md` (DIA-*)

## Contato do inscrito (P0-02)

`tournament_registrations` é **lido sem login** — o quadro do torneio, a
impressão de grupos e o telão dependem disso. Por isso o e-mail **não mora no
documento**:

| Onde | O quê | Quem lê |
|---|---|---|
| `tournament_registrations/{rid}` | nome, nível, status, seed | qualquer um, sem login |
| `tournament_registrations/{rid}/private/contact` | e-mail dos dois jogadores | titular, dupla, quem criou, organizador, admin |
| `provisional_claims/{rid}_a\|b` | prova de inscrição provisória | só o dono do e-mail (pelo TOKEN) |

**Nunca leia `reg.player_a_email` direto** — esse campo só existe em inscrição
legada. Use `resolveRegistrationContact(reg, contact)` (domínio puro) ou
`registrationContactService` (I/O). Enquanto houver documento antigo, os dois
caem no campo público sozinhos.

O *claim* do login procura em **duas fontes**: a consulta antiga por
`player_a_email_lc` (legado) e `provisional_claims` (novo). A regra do
Firestore aceita as duas provas de posse, então a correção não derrubou quem
já estava inscrito.

---

## ⚠️ Falha de consulta não é lista vazia

`const { data = [] } = useX()` devolve `[]` quando a consulta **falha**, e a
tela conclui que não existe nada. No torneio isso virava afirmação em lugares
caros: *"Nenhum torneio público no momento"* na **lista** (a porta de entrada
da área), *"Comece criando a primeira modalidade"* na aba de modalidades —
convidando a criar uma modalidade **duplicada**, com inscrições —, *"Torneio
não encontrado. Verifique o link recebido"* na página **pública**, que chega a
quem não tem conta e acusa justamente o que essa pessoa não pode conferir.

Se a tela vai **afirmar** algo a partir do vazio, ela precisa de `isError` e de
`<V2ErrorState onRetry={refetch} />`.

⚠️ O guarda é uma **varredura** (`core/guards/afirmaVazio.js` +
`falhaNaoEVazio.test.js`): examina quem EXISTE no escopo, não quem alguém
lembrou de cadastrar numa lista. A isenção exige **motivo escrito**, e o
critério é um só — se a frase leva alguém a AGIR (criar de novo, sortear de
novo, preencher à mão), ela não se isenta.

E o caso mais caro da classe mora na **versão para impressão**: o papel
sobrevive à tela. Modalidade que não carregou não sai na folha, e a folha vai
para a mesa da organização parecendo completa. Por isso aquele aviso é o único
da plataforma que **precisa ser impresso junto**.

Ver `docs/27-FALHA-NAO-E-VAZIO.md`.

## Check-in, 2 turnos e o Americano aprimorado em etapas

- **"Esta inscrição joga?"** → `isActiveRegistration` (`domain/checkin.js`):
  confirmada ou com check-in feito, igual. Nunca compare com
  `REGISTRATION_STATUS.CONFIRMED` à mão — o guarda
  `src/core/guards/checkinNaoTrava.test.js` reprova.
- **O próprio check-in** → `selfCheckInState`: só quem CRIOU a inscrição (é o
  que a regra do banco aceita); para quem foi inscrito por outra pessoa a tela
  diz o caminho.
- **2 turnos** (`stages[].round_robin_legs: 2`) valem em pontos corridos,
  grupos e Americano — inclusive em modalidade de várias fases
  (`buildPhaseDraw` repassa o turno; `withReturnLeg` faz o returno).
- **Americano aprimorado em etapas** (`type: 'americano_etapas'`, flag
  `tournament_americano_etapas`) → `domain/americanoEtapas.js`. A etapa mora no
  nome do grupo do jogo; a próxima etapa sai do avanço de rodada
  (`advanceStage`); a classificação é única (`rankingService`); a fase seguinte
  só depois da última etapa.

Ver `docs/37-TORNEIO-ETAPAS-TURNOS-E-CHECKIN.md`.

## Minha participação e Acompanhar (flag `tournament_personal_view`)

- Abas `/torneios/:id/minha-participacao` (só quem está inscrito) e
  `/torneios/:id/acompanhar?pessoas=` (qualquer pessoa, até 10 inscritos pelo
  `PersonPicker`, só inscritos do torneio), mais a faixa "Seu próximo jogo".
- Regra pura em `domain/personalTimeline.js` (`tournamentPeople`,
  `buildPersonalTimeline`); dados por `hooks/usePersonalTimeline.js` (as três
  consultas públicas que a página já faz). Zero banco, zero regra, zero índice.
- Colocação pelo pódio (`modalityPlacement`) e projeção pela estrutura da chave
  (`buildKnockoutDiagram`) — nunca uma cópia dessas contas.

Ver `docs/55-TORNEIO-MINHA-PARTICIPACAO.md`.

## Achar modalidades (flag `tournament_modality_finder`)

- Na Visão geral, `v2/components/tournament/ModalityFinder.jsx` (lazy): busca,
  "Todas / Para você", filtros com contagem, agrupar/ordenar, cor por categoria.
- Regra pura em `domain/modalityFinder.js` (`applyFinder`, `buildFacets`,
  `groupModalities`, `sortModalities`, `modalityFit`, estado ↔ endereço). O selo
  "serve para você" é `evaluatePlayerEligibility` — nunca outra conta.
- Faixa etária por `domain/tournamentLists.js` (`ageCategoryOf`), o resolvedor
  que as listas próprias do torneio vão estender.
- O detalhe é o MESMO `ModalityCard` da Visão geral (`renderDetail`): uma porta
  de inscrição só. Zero banco.
- Jogos, Ranking, Resultados da gestão e `/p/:id`: `ModalitiesBrowse.jsx`. Com
  6+ modalidades (`FINDER_MIN_MODALITIES`) o explorador escolhe UMA
  (`ModalityPicker`, `?modalidade=`) e só ela consulta jogos/ranking/inscritos;
  vagas e "Suas modalidades" por `finderStatsFrom` (inscrições do torneio numa
  consulta).
- "Para outra pessoa" e "Com minha dupla": o perfil PÚBLICO (`useAthlete` →
  `profileFromPublic`) pela mesma régua; a dupla por `pairFit` (cada um +
  `evaluateMixedDoublesEligibility`, vale o pior). `para=<uid>` /
  `para=dupla-<uid>` no endereço; "Compartilhar" manda o link.

Ver `docs/63-TORNEIO-ACHAR-MODALIDADES.md`.

## Inscritos e vagas da modalidade (docs/26 §23)

`domain/registrantsView.js` é a conta única: `modalitySeats` (vagas ocupadas,
livres, confirmadas, pendentes e lista de espera — pendente ocupa vaga),
`registrantsFor` (o que cada um vê: quem organiza vê todas com a situação, a
pessoa vê a própria, o público vê `tournaments.registrants_visibility`) e
`registrantsVisibilityOf` (flag `tournament_registrants_view`; ausente =
`confirmed`). Tela: `v2/components/tournament/ModalityRegistrants.jsx`, na
página da modalidade e na `/p/:id`. Escolha de tela, não sigilo no banco.

## Classificação e colocação: uma conta só (2026-12-06)

- `domain/phaseStandings.js` (`phaseStandings`, `phaseFinalOrder`) monta as
  tabelas de uma fase; a tabela da tela (`rankingService`) e o pódio
  (`domain/podium.js` → `modalityPlacement`/`modalityPodium`) chamam ela.
- Troféus, ranking da casa, cartões, envio à federação, Minha participação e
  o histórico do atleta (`participationService`, posição só com a categoria
  encerrada) usam `modalityPlacement`. Nunca classifique de novo numa tela.
- Ver `docs/26-TORNEIO-FORMATOS-E-REGRAS.md` §15.
- Desde 2026-12-19 o avanço (`rankStageGroups`) e a prévia
  (`NextPhasePreview`) também leem `rankedGroupsForAdvance`, a mesma tabela;
  o empate absoluto sai da ordem fixa `compareEntrantKey`. Jogos criados pelo
  avanço e pela montagem por etapas têm id fixo por vaga, e a próxima fase
  automática é reservada em `auto_advance_lease` (docs/26 §33).

## Torneio de um evento de clube (docs/59 §12)

Com a flag `event_games`, um evento de clube tem um torneio (`origin:
'club_event'`, `club_event_id`), criado pelo servidor. Ele usa este módulo
inteiro, com duas portas: `ModalityRegistrationDialog` lê
`RegistrationPeopleContext` (`components/registrationPeople.js`) — quando há
contexto, a lista de pessoas da inscrição é a dos participantes do evento, e
quem inscreve com conta escolhida não precisa de e-mail — e
`V2TournamentAdminPanel` aceita `embedded`/`novaModalidade`. A gestão
(`/torneios/:id/gerenciar`) e o "Gerenciar torneio" levam à aba Jogos do
evento; `listPublicTournaments` não lista esse torneio.

## Telão que roda as telas (docs/14 §6)

`/torneios/:id/telao` lê o quadro por `useTournamentTelao` (`services/telaoService.js`,
a leitura única do telão; com `standings: true` traz também a classificação de cada
modalidade por `computeModalityRankingStructured(id, preloaded)`, sem reler). Em
"Rodar as telas", `domain/telaoSlides.js` (`buildTournamentTelaoSlides`, `TELAO_PAGE`)
divide o quadro em telas — em andamento, próximos, resultados, classificação por grupo
(paginada) e chave por fase — e o tocador `v2/components/telao/TelaoRotativo.jsx` as
roda. Zero banco: os ajustes vão na URL (`rodar`, `tempo`, `telas`, `janela`,
`distantes`) e no navegador. A janela dos próximos sai de `categorizeBoardMatches`
(`now`, `windowMinutes` → `later`/`laterFrom`); a modalidade que ainda não começou
leva `startsAt` (`modalityStartsAt`) e a Programação é `tournamentAgendaRows` +
`agendaSlide` (docs/14 §6.2–6.4).

## Quadras do local por modalidade (docs/26 §17)

`tournament_modalities.court_numbers` (opcional) diz quais quadras do local a
modalidade usa: `buildCourts(count, numbers)` e `assignSchedule` gravam o número
do local; `modalityCourtWindow` + `findCourtConflicts` (`core/domain/courtNumbers.js`)
apontam quadra repetida no mesmo horário; `remapMatchCourts` +
`matchService.remapModalityMatchCourts` (hook `useRemapModalityCourts`) levam os
jogos não encerrados para as quadras novas. Tela: `v2/components/tournament/ModalityCourts.jsx`.

## Trocar duas pessoas de grupo (docs/26 §18)

Editar grupos → "Trocar com…" (`v2/components/tournament/GroupSwapSelect.jsx`,
nos DOIS ramos da aba de sorteio — guarda `torneioRegras.test.js`). A conta é
`planGroupSwap` (`domain/groupSwap.js`): cada um no lugar do outro, só os jogos
dos dois são refeitos (mesmo id, horário e quadra, sem placar —
`rebuiltSwapMatch`); os demais jogos e grupos ficam. Gravação num lote só em
`drawService.swapGroupEntrants` (hook `useSwapGroupEntrants`); recusa com o
torneio bloqueado ou a fase seguinte já gerada. "Mover para" (que regera a
fase inteira) segue como era.

## Exceção à regra do Americano (flag `format_exceptions`)

O Americano que não fecha (N com resto 2 ou 3 na divisão por 4) pode usar o
jogo de complemento. As peças são:

- `domain/americanoExceptions.js`, com a regra e a classificação
  (`complementSkip`, aplicado em `rankEntrantsInGroup`);
- `createAmericanoComplement`, em `services/phaseService.js`;
- a saída sem jogo extra (`count: 'per_game'`): `complementPerGameOf` faz
  `effectiveTiebreakOrder` classificar por média por jogo, e toda trava
  "falta o complemento" pergunta a `americanoComplementGameOf` (nulo neste
  modo), nunca a `americanoComplementOf` (docs/61 §2);
- o selo `components/ExceptionBadge.jsx`;
- a tela `v2/components/tournament/AmericanoExceptionPanel.jsx`, montada nos
  dois ramos da aba de sorteio.

A desistência no meio de pontos corridos e grupos usa a mesma flag:
`domain/phaseExceptions.js` (`planWithdrawal`, `withdrawalSkip`, `phaseSkip`,
que junta as duas exceções, e `describePhaseExceptions`, com os avisos de
contexto), `setWithdrawalException` em `services/phaseService.js` e a tela
`WithdrawalExceptionPanel.jsx`, também nos dois ramos. A classificação mostra
tudo por `PhaseExceptionNotes` (os W.O. da desistência gravam
`wo_reason: 'withdrawal'`; no W.O. lançado à mão, quem organiza escolhe o
motivo em `WoReasonSelect` e `recordMatchResult` o grava — quanto vale no
ranking é a regra do admin, docs/18 §12). No Americano a desistência não vira W.O.: o modo
é `substitute` (`withdrawalModesFor`), `planSubstitutes` escolhe quem do grupo
entra em cada jogo que falta (`substitutes: [{out, in}]` no jogo) e
`substituteSkip` tira o jogo só da conta do substituto (docs/61 §7.1). A
chegada atrasada (`late_arrival`, `planLateArrival`,
`setLateArrivalException`, `LateArrivalExceptionPanel`) usa o mesmo
substituto antes da rodada de chegada, e com ela `effectiveTiebreakOrder`
classifica a fase por média por jogo (`perGameOrder`, docs/61 §7.2).

O complemento também vale no Americano em etapas (`etapaGroupSizes` com
`complement`, `etapaSizesOf`, `complementoPendente` em `etapasProgress`). A
exceção também se marca na própria fase, antes do sorteio
(`components/AmericanoComplementField.jsx` no `PhaseFields`), e nos padrões de
formato (`americanoGaps`/`withAmericanoGapsCovered` em `formatPatterns.js`);
avisos perguntam a `complementApplies` se ela vale para o número (docs/61
§3.1). O lucky loser do mata-mata mora em `domain/luckyLoser.js` (`isLuckyLoserMatch`,
leve) e em `domain/progression.js` (`advancingIds`, `luckyLoserPlan`); o
serviço é `setLuckyLoser` (`services/matchService.js`, hook `useSetLuckyLoser`)
e o botão fica no diálogo do jogo da chave (`V2MatchesBlock`).

A chave de consolação marca os jogos com `bracket: 'cons'`
(`CONSOLATION_BRACKET`, `isConsolationMatch` em `domain/luckyLoser.js`). Quem
entra sai de `consolationEntrants` e a chave anda junto com a principal em
`knockoutNextRound` (`domain/progression.js`); pódio, classificação e diagrama
principal ignoram esses jogos, e o diagrama ganha a seção "Chave de
consolação" (`bracketLayout.js`). O serviço é `setConsolationException`
(`services/matchService.js`, hook `useSetConsolation`) e a tela
`ConsolationExceptionPanel.jsx`, nos dois ramos da aba de sorteio.

Ver `docs/61-SUGESTAO-E-EXCECOES.md`.

## Modalidade com esporte (docs/62 §5H, docs/26 §19)

- `tournament_modalities.sport` (opcional; pickleball não grava): cria por
  `sportField`, edita por `sportPatch`, em `modalityService.js`. Com inscrito
  ou jogo o esporte não muda (`modalityInUse`).
- Modalidade de outro esporte não tem equipes, DUPR nem adaptado
  (`soDoPickleball`).
- **Todo lugar que cria um jogo espalha `sportField(sportOf(modality))`**
  (`persistMatches`, o avanço em `matchService.js`, o complemento em
  `phaseService.js`) e `KEEP_FIELDS` de `groupSwap.js` mantém `sport`. Criador
  novo de jogo sem a cópia põe o resultado de outro esporte no ranking de
  pickleball, sem erro: o guarda `multiEsportes.test.js` conta os criadores.
- Leia o esporte por `sportOf(modality)`; mostre por `SportBadges`.
- **Categoria e nível do jogador** (docs/62 §5I): fonte única em
  `domain/modalityLevel.js`. Nunca leia `skill_level` ou `player_*_level` por
  `SKILL_LEVEL_LABELS`/`LEVEL_OPTIONS` numa tela: o id `pro` existe em mais de
  uma lista. A inscrição leva a cópia do esporte (`createRegistration`), a
  força do inscrito sai de `registrationLevelMeta` (sorteio, fases, prévia) e
  o cadastro vira inscrição com `declaredLevelIn` (o nível daquele esporte,
  nunca o de pickleball).
- **Placar do esporte** (docs/62 §5J): o formato é da FASE
  (`stages[].scoring_override.format`/`deuce`, padrão de torneio do esporte)
  e chega a toda tela e serviço por `resolveStageScoringConfig` (campo
  `sport_scoring`); nunca leia `scoring_override.format` direto. No outro
  esporte ganha a parcial quem fez mais e o fora do formato é aviso
  (`gameIssue`), nunca erro. O match tie-break é gravado com `mtb: true`
  (`stampGames`) e vale um set e um game: toda soma de parciais passa por
  `gamesTotal` (classificação, confronto direto, Mexicano, complemento,
  resultados recentes). Colunas da tabela por `standingsWords`, a linha da
  fase por `phaseScoringLine`.

## Sacola de inscrições (flag `tournament_bag`, docs/64)

`domain/bag.js` é a cópia da régua do servidor (`functions/tournamentBagPolicy.js`,
paridade em `functions/tournamentBag.test.js`): `bagOf(tournament)` lê o espelho
`tournaments.bag`, `tierLabel`/`tiersText` escrevem a tabela, e
`previewNewRegistration`/`previewCancel` são só PRÉVIAS para a tela. O preço de
verdade, a cobertura e a situação das inscrições são do servidor
(`tournamentBagSync`). Com a sacola ligada, `registrationCosts` (em
`services/registrationService.js`) decide se a inscrição nova nasce
`pending_payment`. Telas em `src/v2/components/tournament/bag/`; a aba Financeiro
do console é o `EventFinancePanel` dos eventos com o alvo `tournament`.

## Descrição formatada (docs/26 §20)

A descrição do torneio e as observações da modalidade são Markdown, escritas
por `CompetitionTextField` e lidas SÓ por `CompetitionText`
(`v2/components/competition/CompetitionText.jsx`), sem flag; a capa mostra o
resumo de `textSummary` e os cartões, `plainTextExcerpt`. Nunca desenhe a
descrição como texto corrido nem com `dangerouslySetInnerHTML`. Texto antigo
não é migrado: as quebras de linha dele valem (`preserveBreaks`).

## Padrões de formato por número de inscritos (docs/26 §21)

Regra em `domain/formatPatterns.js`: faixas de inscritos com as MESMAS
`stages[]` da modalidade, o mínimo (cancelar/juntar/decidir), a fotografia
que a modalidade guarda (`buildFormatRule`) e os padrões de fábrica
(`FACTORY_PATTERNS`). As faixas passam por `validatePhases`; a modalidade
guarda a fotografia, nunca o padrão vivo.

Onde se montam (flag `tournament_format_patterns`): aba **Padrões** da
gestão do torneio (`tournaments.format_patterns`, pelo `updateTournament`) e
Painel admin → Torneios → **Formatos padrão**
(`platform_settings/tournament_formats`, `services/formatPatternsService.js`,
hooks `useFormatPatterns.js`). A tela é uma só:
`v2/components/tournament/formatPatterns/` (`FormatPatternsManager` +
`FormatPatternEditor`, que usa o mesmo `PhasesEditor` da modalidade).

A modalidade escolhe um padrão em "De onde vem o formato" (`FormatRuleField`)
e guarda a fotografia em `tournament_modalities.format_rule`; seguindo o
padrão, o editor de fases some. Até o primeiro jogo, o gatilho
`tournamentFormatFollow` (`functions/tournamentFormats.js`, conta copiada de
`followPatch` com paridade) regrava as fases pela faixa do número de
inscrições ativas; a aba Sorteio avisa se o formato ainda não acompanhou
(`FormatRuleDrawNotice`, "Aplicar antes de sortear"). Ver `docs/26` §21.

**Padrão do torneio** (`tournaments.format_default`, `docs/26` §21.8): o
cartão `TournamentDefaultFormatCard` da aba Padrões escolhe o padrão e quais
modalidades o seguem (todas, algumas ou nenhuma); quem segue tem
`format_rule.from_tournament: true` e nenhum formato próprio, o resto tem
formato específico. Funções puras em `formatPatterns.js`
(`defaultPatternOf`, `defaultRuleFor`, `defaultFollowPatch`,
`defaultCoverage`); o regulamento diz a cobertura. O quadro do mínimo
(juntar/cancelar/manter) só aparece com as inscrições encerradas
(`registrationsSettled`), e o servidor recusa essas ações antes disso.

O mínimo de inscritos (Parte 4): o plano da modalidade (`minimum_plan`,
`MinimumPlanField` no formulário) e a conta única `planMinimum`
(`domain/modalityMinimum.js`, cópia no servidor com paridade). Juntar,
cancelar, manter e desfazer saem do Painel do torneio (`MinimumBoard`) pela
callable `tournamentFormats` (`services/modalityMinimumService.js`,
`hooks/useModalityMinimum.js`) — nunca pelo navegador direto. Modalidade
fechada (`isModalityClosed`) não recebe inscrição (`modalityBlockReason`,
`createRegistration`, equipes) nem sorteio; o aviso na tela é
`components/ModalityClosedNote.jsx`.

O padrão público (Parte 5): `publicPatternsOf` escolhe o que aparece e
`TournamentFormatRules` o mostra na Visão geral, em `/p/:id` e na
impressão (zero banco). Ajuda `formatos-padrao` e guias
`torneio-formatos-padrao`/`modalidade-padrao-formato`, atrás da flag.

## A página do torneio: local único e "Classificação" (docs/26 §25, docs/66 §6)

- O local que aparece em toda tela sai de `resolvedPlace` (`core/domain/venuePlace.js`):
  a aba Local vale; sem ela, `venue`/`city`/`state`. Nunca monte "cidade / UF" à mão.
- Cada informação fica num lugar só: local, datas e inscrições na capa;
  inscrições confirmadas e valor na linha sob "Escolha sua modalidade".
- A ordem dos inscritos é a **classificação** (a aba `?tab=ranking` se chama
  "Classificação"); "ranking" é só o da plataforma (docs/18).

## A página guia até a inscrição (docs/26 §26)

- A capa tem UM botão principal (minha participação / ver modalidades e se
  inscrever / jogos e resultados) e o menu "Mais"; a Visão geral abre nas
  modalidades (`#torneio-modalidades`) e termina em "Regras e classificação"
  recolhido. No celular, `TournamentRegisterBar` fica fixa enquanto a lista
  está abaixo da tela.
- Capa opcional: `cover_image_*`, lida só por `coverOf` (`domain/coverImage.js`),
  enviada em Gerir → Geral → "Capa e patrocinadores" (`TournamentPageImagesCard`).
- O valor mostrado é `entryPriceText(entryPriceRange(sacola, modalidades))`
  (`domain/bag.js`).

## A credencial do torneio (docs/26 §27)

- O topo de `/torneios/:id` e de `/p/:id` é a mesma `CompetitionHero` com a
  credencial `TournamentPass` (`aside`): momento, contador, valor, vagas e UM
  botão. A regra é `domain/tournamentPass.js` (`passMoment`, `passCountdown`,
  `passSeats`, `passAction`) — nunca decida o botão ou o contador numa tela.
- No `/p/:id`, cada modalidade mostra uma parte por vez (Classificação,
  Chave, Jogos, Inscritos), só as que têm conteúdo.

## O regulamento gerado (docs/26 §28, flag `tournament_regulation`)

- `domain/regulation.js`: `buildRegulation({ tournament, modalities, dayRules })`
  monta as seções do regulamento a partir da configuração, pelas mesmas
  réguas das telas (fases, desempate, mínimo, sacola, premiação, faixa
  etária…). Puro, com teste; zero banco. `regulationText` vira texto corrido.
- Os ids de `REGULATION_SECTIONS` e as chaves de `DAY_RULES_DEFAULTS` serão
  gravados: nunca renomeie.
- `domain/regulationDraft.js`: o rascunho por cima do gerado (`applyDraft`:
  texto editado por seção mantendo a impressão, seções próprias),
  `draftContent` (o que vai ser congelado e aprovado), `draftPayload` e
  `DRAFT_LIMITS` (paridade com o servidor).
- `hooks/useTournamentRegulation.js`: `reg_*` da `eventManage` e o envio do
  PDF para `torneio-regulamento/{uid}/`. Aprovação, versões e erratas são do
  servidor (`functions/tournamentRegulation.js`, docs/26 §28.1).
- Tela: aba Regulamento da gestão (`TournamentRegulationTab` + `RegulationEditor`
  + `RegulationHistory`) e o desenho `RegulationDocument`
  (`src/v2/components/tournament/regulation/`).
- Página pública (docs/26 §28.2): `TournamentRegulationPublic` na aba
  `/torneios/:id/regulamento` e na seção da `/p/:id`, lendo por
  `useTournamentRegulationPublic` (callable sem login
  `tournamentRegulationPublic`). Aceite na inscrição: `regulationAck`
  (`regulationDraft.js`) em `createRegistration`. Aviso do Painel:
  `regulationDrift` (`regulation.js`) → `tournamentNeeds({ regulationChanged })`.
- Parte 4 (docs/26 §28.3): torneio chancelado também precisa da aprovação da
  federação (`reg_fed_*`; tela `FedRegulationApprovals` na aba Chancelas da
  Central da federação; hooks `useFederationRegulations`,
  `useFederationRegulationAction`, `openPendingRegulationPdf`). O modelo do
  admin é `domain/regulationModel.js` + `services/regulationModelService.js`
  (`platform_settings/tournament_regulation_model`), editado em
  `AdminRegulationModelTab` e copiado no primeiro rascunho (`draftFromModel`).

## A página do torneio com cor e quadra (docs/26 §29)

- `domain/pageLook.js`: `modalityTone(modalidade)` (faixa da categoria →
  `beginner`/`intermediate`/`advanced`/`pro`/`open`, ou `null` fora do
  pickleball) e `tournamentMilestones(torneio, agora)` (as datas da linha do
  tempo com o estado de cada uma). Nunca decida cor de categoria ou estado de
  prazo numa tela.
- Na tela: `LevelPill`/`levelStyleOf` (`v2/components/tournament/levelTone.jsx`)
  e `TournamentDatesStrip` (`TournamentDates.jsx`); a capa clara é
  `TournamentHero` (§30) e as abas escuras `CompetitionTabs variant="dark"`.

## O desenho aprovado na página do torneio (docs/26 §30)

- `domain/pageLook.js` também tem `choiceKind(modalidade)` (`equipes`,
  `simples`, `mistas` ou `duplas`, para os filtros dos cartões) e
  `chosenTotalCents(sacola, escolhidas, jaTenho)` (o total da barra: na
  sacola por número de inscrições conta a partir das que a pessoa já tem).
- Na tela: `TournamentHero` (capa: nome grande, fatos, a quadra e a
  credencial por cima), `ModalityChooser` + `ChooserCart` +
  `ChooserSearchToggle` (`ModalityChooser.jsx`: cartões que se escolhem e a
  barra com o total). A barra NÃO inscreve sozinha: abre o diálogo de
  inscrição da primeira escolhida; a inscrição segue por modalidade.
- O que pode ser escolhido é `marcavel` em `V2OverviewBlock.jsx`: sem
  inscrição da pessoa, com vaga, sem convite de dupla, sem motivo de bloqueio
  (`modalityBlockReason`) e com `modalityFit` diferente de `blocked`.

## O desenho nas outras páginas e o tom da gestão (docs/26 §31)

- `TournamentHero` aceita `compact` (faixa de uma linha, usada fora da Visão
  geral) e exporta `Quadra` (`small` para miniaturas e cartões da lista).
- `CompetitionCard` aceita `media` (faixa de imagem no topo).
- `V2MatchesBlock`: cartões em grade com `ScoreBoxes` para quem não edita;
  tabela só para quem edita.
- Gestão = tinta + azul (`CompetitionAdminHeader`, `CompetitionAdminHub`,
  faixa do organizador); o ácido fica para a página do atleta.

## De onde vem quem forma os próximos grupos (docs/26 §34)

`domain/groupComposition.js` (+ `groupCompositionConfig.js`, leve, usado por
`phases.js`): campos opcionais `group_composition` (`balanced` | `pots` |
`manual`) e `group_seats` na fase seguinte. `composeNextGroups` (chamado por
`buildNextPhaseEntrants`, a mesma conta da prévia e do avanço) monta os grupos
por potes de colocação ou vaga a vaga; `null` no padrão. Americano em etapas:
`firstEtapaDraw({ groups })` usa os grupos montados só quando fecham. Tela:
`components/GroupCompositionField.jsx`, no cartão da fase (`PhaseFields`).
Resumo e regulamento: linha `montagem` de `describePhaseRules`.

## Fases e etapas montadas ponto a ponto (docs/26 §32)

Regra em `domain/stageBuilder.js` (+ `stageBuilderConfig.js`, leve, usado por
`phases.js`): etapa `knockout_round` com `slots` e origens por jogo (`group`,
`best`, `winner`, `loser`, `seed`, `pick` — ids gravados), a eliminatória gerada
a partir dos grupos (`eliminationFromFeeder`), a conferência
(`validateStageLinks`), quem é quem (`resolveSource`), a colocação
(`stagePlacements`), o desenho (`buildStageDiagram`) e o texto do regulamento
(`describeKnockoutRounds`). A edição é pura em `domain/stageBuilderEdit.js`
(etapas e fases, tipos oferecidos, eliminatória completa, ligações
automáticas `refreshAutoRounds`, opções de origem, conversão `toStageBuilt`) e
a tela é `components/StageBuilderEditor.jsx`, que reaproveita `PhaseFields` de
`PhasesEditor.jsx`. Flag `tournament_stage_builder` (só decide como a
modalidade nova nasce; a montada abre sempre no editor).

O torneio andando (parte 3): `planStageGames` decide quais jogos do mata-mata
nascem, mudam ou saem (só jogo sem placar; cada jogo nasce com os dois lados
definidos) e `services/stageBuiltService.js` grava — `previewStageBuilt`,
`syncStageBuiltGames` (chamado por `autoAdvanceBracket` a cada resultado: o
mata-mata depois dos grupos nasce SOZINHO; `confirm` = o botão de reserva
"Gerar o mata-mata agora") e `drawStageBuiltKnockout` (mata-mata como 1ª
etapa, ordem em `stage_seeds`). No ramo antigo, `autoAdvancePhaseIfReady`
(`phaseService.js`) gera a próxima fase depois do último resultado quando
`nextPhaseNeedsDraw` (`domain/phaseProgression.js`) diz que ela não depende
de sorteio; grupos novos sorteados e rodízios ficam no botão "Sortear a
próxima fase".
Hooks em `hooks/useStageBuilt.js`; telas em
`v2/components/tournament/StageBuiltPanels.jsx`, montadas no
`MultiPhaseDrawBlock` (toda modalidade montada usa esse ramo). Pódio e fim por
`stagePlacements`/`stageBuiltComplete`.

O desenho (parte 4): `domain/modalityBrackets.js` (`modalityBrackets`,
`bracketStageSet`) é a resposta ÚNICA de "quais chaves esta modalidade tem" —
resultados (`V2MatchesBlock`), classificação (`V2RankingBlock`), equipes
(`TeamModalityView`), `/p/:id`, impressão, telão (`telaoSlides.js`) e Minha
participação (`TournamentTimeline`). Na montada é UMA chave com o desenho de
`stageDiagramFromMatches`; nunca decida chave por `isKnockoutStage` numa tela
nova. A projeção "o que vem pela frente" da montada é `projecaoMontada`
(`personalTimeline.js`), que segue a origem da vaga.

O acabamento (parte 5): com a flag ligada, os padrões de FÁBRICA chegam
montados por etapas (`factoryPatternsByStages` em `formatPatterns.js`, aplicado
pelo `select` de `usePlatformFormatPatterns` só quando o admin não gravou a
lista dele), e o editor de padrões abre QUALQUER padrão com todas as faixas
por etapas (`patternByStages`, nada gravado até "Salvar"). Ajuda: artigo `montagem-por-etapas`; dicas: guia
`torneio-montagem-por-etapas` — as âncoras `etapas-editor`,
`etapas-nova-fase`, `etapas-eliminatoria` e `etapas-previa-matamata` são
contrato.
