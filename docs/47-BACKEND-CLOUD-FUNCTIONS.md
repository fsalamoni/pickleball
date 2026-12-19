# 47 — Backend: as Cloud Functions do PickleRush

> Conferido contra `functions/index.js`, `functions/*.js`, `firebase.json`,
> `scripts/functions-deploy.sh` e os workflows em 2026-10-15. A lista
> mecânica de nomes, tipos e agendas é gerada em
> [`46-INVENTARIO.md`](./46-INVENTARIO.md) §7; este documento responde o que o
> inventário não diz: **por quê**, **o que lê e escreve**, **quem pode chamar**
> e **o que cobre cada uma com teste**.
>
> Quem pode o quê em cada perfil: [`48-PERMISSOES-POR-PERFIL.md`](./48-PERMISSOES-POR-PERFIL.md).

## 1. Visão geral

| Item | Valor (onde se confere) |
|---|---|
| Região | `southamerica-east1` (`REGION` em `functions/index.js`; `setGlobalOptions`) |
| Banco | Firestore nomeado **`pickleball`** (`DATABASE_ID`). Todo gatilho declara `database: DATABASE_ID`; o Admin SDK usa `getFirestore(getApp(), DATABASE_ID)` |
| Codebase | **`picklerush`** (`firebase.json` → `functions[0].codebase`). Nunca `default` |
| Runtime | Node **22** (`functions/package.json` → `engines.node`) |
| Dependências | `firebase-admin ^13.10.0`, `firebase-functions ^6.1.0` (v2: `onDocumentWritten/Created/Updated`, `onSchedule`, `onCall`, `onRequest`) |
| Instâncias | `setGlobalOptions({ region, maxInstances: 3 })` — teto global; cada função só sobrescreve `timeoutSeconds`/`memory` |
| Exportações | **53** `exports.*` em `functions/index.js` (lista gerada: `docs/46-INVENTARIO.md` §7) |
| Fuso das agendas | `America/Sao_Paulo` |
| Regras de segurança | O Admin SDK **ignora** `firestore.rules`. Toda função que escreve em nome de alguém tem de conferir quem pede por conta própria (callables) ou depender do evento que a disparou (gatilhos) |

Por que existem funções: o cliente fala direto com o banco e a regra recusa
o que só o servidor deve decidir — **ranking** (`allow write: if false`),
**pedido/oferta/avaliação do Mercado**, **prêmios de XP**, **chamar o próximo
da fila**, **suspender conta**, **excluir cadastro**. Cada função abaixo existe
porque a escrita não pode ser do navegador.

### 1.1 Convenções que valem para todas

- **Erro vira ocorrência** (`functions/ops.js`, docs/60 §4): `index.js`
  envolve `onDocument*`/`onSchedule` com `ops.vigiar` (handler que termina
  com erro ⇒ P2; nos gatilhos do banco, também o **freio de laço**: o mesmo
  documento disparando a mesma função mais de 60 vezes em 1 min é pulado e
  abre P1, docs/60 §4.1), `onCall`/`onRequest` com `vigiar` P3 (`HttpsError` não
  conta) e instala `ops.instalarNoLogger` (todo `logger.error` de qualquer
  módulo ⇒ P3). Ranking, gamificação e push seguem capturando o erro, logando e
  retornando (o próximo ciclo refaz) — o `logger.error` já registra. Exceções
  que relançam: `advanceOpenSlotWaitlist`, `refreshLadderWeekly`,
  `aggregateNpsDaily`, `autoCloseChecklists` (`throw err`). Função nova
  importa `onCall`/`onSchedule`/`onDocument*` dos nomes que `index.js` já
  define, nunca direto de `firebase-functions`, senão fica fora da vigilância.
- **Idempotência**: prêmios de XP e avisos da gamificação usam id fixo e
  `create` (a mesma concessão nunca vale duas vezes); o recálculo de ranking
  refaz tudo do zero.
- **Pacote isolado**: `functions/` é publicado sozinho e **não importa
  `src/`**. Tudo que o cliente também calcula existe em duas cópias com teste
  de paridade (§9).
- **A ação de uma chamada é lida pela chave PRÓPRIA da tabela**:
  `Object.hasOwn(ACOES, data.action) ? ACOES[data.action] : undefined`, nunca
  `ACOES[data.action]` cru. 🐞 `ACOES['constructor']` é o `Object` do
  protótipo: `{ action: 'constructor' }` devolvia o contexto do servidor (com o
  cliente do Storage e o token da conta de serviço) na resposta, em toda função
  com esse despacho (corrigido em 2026-11-11). Guarda:
  `src/core/guards/despachoDeAcoes.test.js`.
- **Texto de aviso** vai por `functions/avisoI18n.js` (`tx`, `textoDoAviso`,
  `i18nDoAviso`) para o aviso carregar as traduções (`functions/i18n/avisos.json`,
  gerado por `npm run i18n:avisos`).

## 2. Ranking e rating da plataforma

Lógica em `functions/platformRankings.js` (passada única), `functions/ranking.js`
(ELO, elegibilidade, assinatura), `functions/engines/dupr.js` e
`functions/engines/doubles.js` (rating 2.0–8.0 e duplas) e
`functions/rankingCatchUp.js` (recuperação).

Uma passada lê as duas fontes de resultado — `tournament_matches` (status
`finished`/`walkover`) e `club_event_games` (`status == 'finished'`) — mais
`tournament_registrations`, `athlete_profiles` e `tournaments`, e grava **os
três rankings juntos**:

| Ranking | Coleções escritas |
|---|---|
| ELO / nacional | `player_ratings`, `rating_history` |
| Rating 2.0–8.0 | `player_skill_ratings`, `skill_rating_history` |
| Duplas | `doubles_rankings` |
| Ranking de cada outro esporte (`docs/62` §5M) | `sport_rankings` (`functions/sportRankings.js`) |
| Estado da passada | `platform_settings/global` (campo do último recálculo) e `platform_settings/ranking_worker` (lease + `last_result`) |

Nenhuma dessas coleções tem escrita concedida no `firestore.rules` (as de
ranking são uma regra só, de leitura): **o servidor é o único escritor** (nem o admin da plataforma escreve pelo cliente).

| Função | Gatilho / agenda | Dispara quando | Arquivo |
|---|---|---|---|
| `recomputeRankingOnTournamentChange` | `tournaments/{tournamentId}` (written) | muda a elegibilidade (`isEligible` antes ou depois) | `index.js` + `ranking.js` |
| `recomputeRankingOnTournamentMatch` | `tournament_matches/{matchId}` (written) | `mudouResultado(antes, depois, CAMPOS_PARTIDA_TORNEIO)`; o jogo com `sport` (modalidade de outro esporte) também dispara: as somas de pickleball o pulam e ele entra só no ranking do esporte dele (`docs/62` §5M) | `platformRankings.js` |
| `recomputeRankingOnTournamentRegistration` | `tournament_registrations/{registrationId}` (written) | `mudouResultado(..., CAMPOS_INSCRICAO)` — trocar o uid por trás da inscrição muda de quem é o jogo | `platformRankings.js` |
| `recomputeRankingOnClubEventGame` | `club_event_games/{gameId}` (written) | `mudouResultado(..., CAMPOS_JOGO_EVENTO)` — é por aqui que a **publicação do dia de jogo** chega ao ranking | `platformRankings.js` |
| `recomputeRankingOnLeagueMatch` | `leagues/{leagueId}/matches/{matchId}` (written) | `leagueMatchChanged` — um lado é `done` e mudou um campo de resultado (`CAMPOS_JOGO_LIGA`, inclusive a escalação) | `index.js` + `leagueRanking.js` |
| `recomputeRankingOnLeagueChange` | `leagues/{leagueId}` (written) | muda a elegibilidade (`isLeagueRankingEligible` antes ou depois: rascunho/cancelada ⇄ valendo; a liga de outro esporte conta pelos mesmos status, para o ranking do esporte, `docs/62` §5M) | `index.js` + `leagueRanking.js` |
| `recomputeRankingOnPolicyChange` | `platform_settings/ranking_policy` (written) | `regraDoWoMudou` — o admin trocou a regra do W.O. (docs/18 §12) | `index.js` + `platformRankings.js` |
| `tournamentStaffOnFlag` | `platform_settings/global` (written) | a flag `tournament_org_tools` mudou — refaz `tournament_staff` de todo torneio com `org_tools` (docs/65 §10.4) | `index.js` + `tournamentStaff.js` |
| `catchUpPlatformRankings` | agendada, `every 30 minutes` | compara a **impressão** da última passada com o banco; só recalcula se faltou | `rankingCatchUp.js` |

Os seis gatilhos têm `timeoutSeconds: 540`, `memory: 512MiB`, e chamam
`requestRankingRecompute` (erro vira log, retorna `{ ran: false, reason: 'error' }`).
Quem chama: ninguém diretamente — são eventos do banco; a "autorização" é a
regra de quem escreveu o documento de origem.

### 2.1 Lease e coalescência (`requestRankingRecompute`)

Publicar um dia de jogo escreve dezenas de partidas; recalcular a plataforma
por partida seria absurdo. Controle em `platform_settings/ranking_worker`:

1. `tomarLease` (transação): se `running_since` tem menos de `LEASE_TTL_MS`
   (**9 min**), marca `pending: true` e **sai** (`reason: 'coalesced'`); senão
   grava `running_since` e segue.
2. Recalcula. `consumirPendente` (transação): se chegou pedido no meio, limpa
   `pending`, renova o lease e manda **mais uma passada**; senão solta o lease
   e grava `last_run_at` e `last_result`.
3. Teto: no máximo `MAX_PASSADAS_EXTRAS = 2` passadas extras; ao bater, solta o
   lease (`soltarLease`) — o pedido não se perde, a próxima escrita chama tudo
   de novo.
4. Falha: `soltarLease(db, err)` grava `last_error`/`last_error_at`; se nem isso
   grava, o TTL de 9 min resolve.

`last_result` carrega `fingerprint`, `matchesUsed`, `excluded` (por que cada
partida decidida ficou de fora — só contagens e ids, o documento é público),
`eloPlayers`, `duprPlayers`, `doublesPairs`, `removedAccounts`. O painel admin
lê isso (`src/modules/rating/domain/rankingWorkerStatus.js`).

### 2.2 Recuperação (`catchUpPlatformRankings`)

Gatilho não tem fila: resultado escrito enquanto a função não existe se perde
(incidente de 2026-09-22). A cada 30 min a função lê **um documento**,
`platform_settings/ranking_worker`, e só segue quando há motivo
(`motivoDaConferencia`): nunca conferiu, a vigilância pediu
(`catchup_requested_ms`, gravado quando achou função faltando), a última
passada falhou, uma passada ficou "rodando" há mais de 9 min, ou 6 h desde a
última conferência. Sem motivo, termina ali (`sem-motivo`) — antes ela lia
todos os torneios e ligas a cada 30 min (docs/60 §5.3). Com motivo, grava
`last_catchup_ms`/`last_catchup_reason` e compara `last_result.fingerprint`
com a impressão atual — duas contagens (`count()` de `tournament_matches`
finalizadas e de `club_event_games` finalizados) + hash SHA-1 da assinatura dos
torneios (`computeSignature`) + os jogos decididos das ligas que valem e o hash
da assinatura delas (`league_matches`, `league_hash` — `leagueSignature`) — e só pede recálculo se diferirem ou se não
houver impressão. Em dia, **não grava nada**. Limite assumido: editar o
placar de um jogo já publicado não muda contagem nem assinatura; se acontecer
com as funções fora do ar, só entra na próxima passada.

**Testes**: `functions/platformRankings.test.js`, `functions/rankingCatchUp.test.js`,
`functions/singlesRankings.test.js` (jogo simples → rating de simples, fora das
duplas), `functions/engines/parity.test.js` (§9). Doc de produto:
[`18-RANKINGS.md`](./18-RANKINGS.md).

## 3. Clubes

Lógica em `functions/clubRanking.js` (`recomputeClubInternalRankings(db, clubId)`).
Lê `club_members`, `athlete_profiles`, `club_events` (+ subcoleção `games`),
`club_event_games`, `tournament_matches`, `tournament_registrations`,
`tournaments`; escreve `club_internal_ratings`, `club_internal_ratings_ext`,
`club_internal_doubles_ratings`, `club_internal_doubles_ratings_ext`
(o cliente só lê — ver `useClubInternalRanking`).

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `recomputeClubRankingOnClubGame` | `club_events/{eventId}/games/{gameId}` (written), 120 s/512 MiB | recalcula o clube dono do evento | evento do banco |
| `recomputeClubRankingOnClubEventGame` | `club_event_games/{gameId}` (written), 120 s | recalcula o clube do jogo **e** os clubes de cada atleta dos lados (`athlete_profiles.club_ids`) | evento do banco |
| `recomputeClubRankingOnTournamentMatch` | `tournament_matches/{matchId}` (written), 180 s | resolve inscrição → uids (até 30) → clubes e recalcula cada um; jogo com `sport` (outro esporte) não dispara nem soma | evento do banco |
| `recomputeClubRankingOnMemberChange` | `club_members/{memberId}` (written), 60 s/256 MiB | recalcula o clube do membro | evento do banco |
| `recomputeClubRankingOnAthleteProfileChange` | `athlete_profiles/{uid}` (written), 60 s | recalcula cada clube que entrou/saiu de `club_ids` | evento do banco |
| `recomputeAllClubsMonthly` | agendada `0 4 1 * *`, 540 s/1 GiB | defesa mensal: recalcula **todos** os clubes | agenda |
| `recomputeAllClubInternalRankings` | **callable**, 540 s/1 GiB | backfill de todos os clubes | **só platform admin** (`isPlatformAdminUser`: claim `platform_admin` ou `users/{uid}.role == 'platform_admin'`); senão `permission-denied` |
| `recomputeOneClubInternalRanking` | **callable**, 120 s | recalcula um clube (`data.clubId`) | exige login (`unauthenticated`); passa se platform admin **ou** `club_members/{clubId}_{uid}.role == 'admin'`; senão `permission-denied`. Cliente: `useClubRankingAdmin.js` |

**Só recalcula quando muda o ranking** (docs/60, etapa 2). Antes, cada
escrita recalculava e a escrita apagava e regravava o clube inteiro nas quatro
coleções. Hoje:

- **Filtro nos gatilhos** (`jogoMudouRanking` com `DECIDIDO` e os campos
  `CAMPOS_JOGO_CLUBE`/`CAMPOS_JOGO_EVENTO`/`CAMPOS_PARTIDA`): jogo que não
  estava nem ficou decidido (sorteio, em andamento) não recalcula; decidido dos
  dois lados, só se mudou placar, sets, pontos, lados, status, vencedor, clube
  ou torneio. Membro: só entrar, sair ou trocar de clube/conta
  (`membroMudouRanking`; trocar de clube recalcula os dois). Perfil
  (`clubesDoPerfilAfetados`): nome ou foto ⇒ todos os clubes da pessoa;
  entrou/saiu ⇒ só aquele clube; cidade, nível e o resto ⇒ nenhum.
- **Rajadas viram poucas passadas** (`requestClubRankingRecompute`): lease por
  clube em `club_ranking_worker/{clubId}` (`running_since_ms`, `pending`,
  `last_run_ms`, `last_error*`; sem regra — só o servidor). Quem chega com um
  recálculo em curso marca `pending`; quem roda faz mais uma passada no fim,
  até 3. Lease de mais de 4 min é tomado de novo. Pendente que sobra depois da
  3ª passada é atendido na próxima escrita ou pelo `recomputeAllClubsMonthly`.
- **Grava só a diferença** (`writeClubInternalRankings`, devolve
  `{ gravadas, apagadas, iguais }`): linha igual à gravada (ignorando
  `updated_at`) fica; nova ou mudada é gravada; a que não existe mais é
  apagada.

As callables e a mensal chamam `recomputeClubInternalRankings` direto (sem
lease). `recalcOneClub` captura o erro e só loga — um clube que falha não
derruba os outros. **Teste**: `functions/clubRanking.test.js` (filtros, escrita
da diferença e lease); o cálculo em si segue coberto pelos testes do cliente
(`src/modules/clubs/domain/clubRanking*.test.js`).

## 4. Arenas: fila de espera do jogo aberto e rotinas

### 4.1 Fila de espera (`functions/openSlotWaitlist.js`)

Chamar o próximo da fila é escrever na entrada de **outra** pessoa — o
navegador de quem sai não pode (a regra recusa). Por isso é servidor.
`promoverProximo` roda **numa transação** (dois gatilhos quase juntos não
chamam duas pessoas para o mesmo lugar): lugares livres = total − quem está na
vaga − quem foi chamado e ainda está no prazo; chama quantos couberem, na ordem
da fila. A ordem usa o `createTime` do documento (`_criado`), não `position` /
`joined_at`, que o navegador de quem entra escreve. Janela de aceite:
`JANELA_PROMOCAO_MIN = 60` min.

| Função | Gatilho | Faz | Lê / escreve |
|---|---|---|---|
| `advanceOpenSlotWaitlist` | agendada `every 10 minutes` | expira (`status: 'expired'`) as chamadas `notified` com prazo vencido (até 300) e chama o próximo de cada vaga afetada | lê `arena_waitlist`; escreve `arena_waitlist`; via `promoverProximo`: `arena_open_slots`, `game_days`(+`participants`), `notifications` |
| `promoteOpenSlotWaitlistOnSlot` | `arena_open_slots/{slotId}` (updated) | `vagaAbriuLugar(antes, depois)` → promove na hora | idem |
| `promoteOpenSlotWaitlistOnEntry` | `arena_waitlist/{entryId}` (written) | `chamadaLiberouLugar(antes, depois)` (recusada, expirada, apagada) → promove | idem |

**Testes**: `functions/openSlotWaitlist.test.js`; cliente espelha prazo/limites
em `src/modules/arenas/domain/waitlist.js` (`waitlist.test.js`).
Doc: `docs/24-MODULOS-DE-ARENA/01-MATCHMAKING.md`.

### 4.1a Lista de espera do professor (`functions/coachWaitlist.js`)

Avisar o aluno é escrever para **outra** pessoa (o aviso e o `notified_at`
da entrada dele), então é servidor. Os mesmos gatilhos mantêm a lista
pública de horários ocupados (`coach_busy_slots`), que o pedido de aula lê.

| Função | Gatilho | Faz | Lê / escreve |
|---|---|---|---|
| `onCoachAvailabilityWritten` | `coach_availability/{coachId}` (written) | recalcula os ocupados; se `abriuHorario` (janela nova ou folga futura retirada), avisa a lista | lê `coach_lessons`, `coach_waitlist`, `coaches`; escreve `coach_busy_slots`, `notifications`, `coach_waitlist` |
| `onCoachLessonWritten` | `coach_lessons/{lessonId}` (written) | recalcula os ocupados se status/horários mudaram; se `aulaLiberouHorario` (confirmada futura cancelada/recusada) num professor com janelas, avisa a lista | lê `coach_lessons`, `coach_availability`, `coach_waitlist`, `coaches`; escreve `coach_busy_slots`, `notifications`, `coach_waitlist` |

Cada entrada é avisada no máximo uma vez a cada `INTERVALO_HORAS = 6`; a
pessoa fica na lista até pedir aula ou sair. Textos por `tx` (catálogo
`functions/i18n/avisos.json`). **Testes**: `functions/coachWaitlist.test.js`.

### 4.1b Horários reservados da arena (`arenaBookedSlots`, `functions/arenaBookedSlots.js`)

Callable, conta logada. A reserva (`arena_bookings`) guarda nome, contato e
valor, e a regra só deixa ler quem é dela, quem gere a arena e o admin; o
atleta precisa saber o que está tomado para ver o calendário e para o pedido
dele não cair em cima de outro. A função devolve `{ bookings }` com `id`,
`arena_id`, `court_id`, `status`, `kind` e os `slots` de ontem em diante —
nada de quem reservou (`athlete_id` só nas reservas de quem chamou). Não
escreve nada. O cliente só a chama quando a consulta direta é recusada
(`listArenaBookings`, `docs/23-ARENA-CALENDARIO-E-RESERVA.md` §16). Lê todas
as reservas da arena a cada chamada (30 s de limite). **Testes**:
`functions/arenaBookedSlots.test.js`; ponta a ponta em
`tests/e2e/esportes.spec.js`.

### 4.2 Rotinas agendadas das arenas (código em `index.js`, sem módulo próprio)

| Função | Agenda | Faz | Lê / escreve |
|---|---|---|---|
| `refreshLadderWeekly` | `0 23 * * 0` (domingo 23h), 540 s | para cada arena com `leagues_ladder` ligado, agrega vitórias/derrotas das últimas 500 `arena_matches` e grava o top 50 | lê `arena_module_states` (`module_id == 'leagues_ladder'`, `enabled == true`), `arena_matches`; escreve `arena_ladders/{arenaId}_current` (`source: 'cloud_function_refreshLadderWeekly'`) |
| `aggregateNpsDaily` | `0 4 * * *` | consolida o NPS das últimas 24 h por arena (promotores ≥ 9, detratores ≤ 6) | lê `arena_nps_responses`; escreve `arena_nps_daily/{arenaId}_{AAAA-MM-DD}` |
| `autoCloseChecklists` | `0 1 * * *` | fecha checklists com `auto_close == true` e `closed == false` que estão 100% concluídos ou têm > 24 h (até 200) | lê/escreve `arena_checklists` (`closed`, `closed_at`, `auto_closed`) |

Sem testes unitários dedicados em `functions/` (verificação em
`scripts/health-check-arena-v3.mjs`). `aggregateNpsDaily` e `autoCloseChecklists`
relançam o erro (o agendador registra a falha).

## 5. Notificações e push

`pushOnNotificationCreate` — gatilho `notifications/{notifId}` (**created**).
Espelha a notificação in-app para o celular. Passos (todos conferidos em
`index.js`):

1. Lê `push_tokens` com `user_id == n.user_id`; sem tokens, retorna (o normal
   até o opt-in).
2. Lê `users/{uid}`: `notification_prefs` (categoria silenciada **não** vira
   push — `notificationPrefs.isNotificationMuted(prefs, n.type)`) e `language`
   (o push sai no idioma da pessoa quando o aviso tem `i18n` —
   `avisoI18n.campoNoIdioma`). Se as preferências não puderem ser lidas,
   **envia assim mesmo** (perder um aviso é pior que um a mais). Com a flag
   `external_messaging` ligada, também confere `messagingPolicy.pushAllowed`:
   área desligada (pelo admin ou pela pessoa) e horário de silêncio estendido
   ao push não viram push.
3. Monta o link absoluto sobre `https://picklerush.web.app`, envia por
   `getMessaging().sendEachForMulticast`.
4. Apaga tokens inválidos (`registration-token-not-registered`,
   `invalid-registration-token`, `invalid-argument`) em lote.

Nunca lança. Não escreve a notificação in-app. No aparelho, quem mostra é
`public/firebase-messaging-sw.js`, **sem o SDK do Firebase** (o
`/__/firebase/init.js` desta hospedagem não traz `appId`; ver
`PUSH-ATIVACAO.md`). **Quem "chama"**: qualquer
escrita de notificação permitida pela regra (`notifications` create exige
`user_id`, tipo conhecido, link interno, `read == false`; o servidor também as
cria com o Admin SDK).

**Testes**: só os helpers — `functions/notificationPrefs.parity.test.js`
(cópia servidor × `src/modules/notifications/domain`),
`functions/avisoI18n.parity.test.js` e `avisoI18n.test.js`. A função em si não
tem teste; o service worker tem (`src/core/services/pushWorker.test.js`).
Doc: [`36-NOTIFICACOES.md`](./36-NOTIFICACOES.md), `PUSH-ATIVACAO.md`.

### 5.1 Avisos por e-mail, WhatsApp e SMS (flag `external_messaging`)

Código em `functions/messaging.js` (motor), `messagingPolicy.js` (regra pura),
`messagingProviders.js` (HTTP com SES/Resend/Meta/Twilio/Zenvia, AWS
Signature V4 própria, zero dependência nova), `messagingTemplates.js` e
`messagingAdmin.js` (ações). Doc: [`49-AVISOS-POR-EMAIL-E-CELULAR.md`](./49-AVISOS-POR-EMAIL-E-CELULAR.md).

| Função | Gatilho | O que faz |
|---|---|---|
| `messagingOnNotificationCreate` | `notifications/{id}` **created** | `handleNotice`: decide cada canal (`decideChannel`), confere supressão, tetos e orçamento, grava `message_outbox/{aviso}_{canal}` e envia o que é "agora". Nada com a flag desligada |
| `messagingQueue` | agenda, a cada 10 min | Envia o que esperava (silêncio, chat não lido), monta resumos diário/semanal, repete falhas (até 3), apaga registro com mais de 90 dias |
| `messagingAdmin` | callable, só admin da plataforma | Estado (inclui o push: pronto com a chave pública salva, e o total de `push_tokens`), chaves (`platform_secrets`), preparar/verificar domínio, testes (e-mail, WhatsApp, SMS e `push_test` — FCM para os aparelhos do próprio admin, removendo os inválidos), prévias, "por que não chegou", bloqueios, denúncias, modelos do WhatsApp, registro. Audita em `audit_logs` |
| `messagingUser` | callable, a própria pessoa | Código do celular (envia/confirma/esquece — só o servidor grava `users.phone_verified_number`), confirmação e teste de e-mail |
| `messagingAuthEmail` | callable sem login | "Esqueci a senha" pelo nosso provedor, quando `email.login_emails` está ligado; nunca diz se o e-mail existe |
| `messagingHook` | HTTP público, `/api/mensagens/**` (`firebase.json`) | Retornos dos provedores (assinatura conferida em cada um), PARAR, páginas de descadastro e denúncia (links assinados; GET mostra, POST confirma) |

### 5.2 DUPR oficial (flag `dupr_official_sync`)

Código em `functions/duprClient.js` (API) e `functions/dupr.js` (regra). Doc: [`51-DUPR.md`](./51-DUPR.md).

| Função | Gatilho | O que faz |
|---|---|---|
| `duprIntegration` | callable, quem está logado | Vale só para o público da política (`platform_settings/dupr_policy.audience`: `admins` = piloto, padrão; `all`), conferido por `liberadaPara`. Ações `pilot_*` (só admin, sem depender da flag; partidas só no UAT): `pilot_player_save|refresh|remove|invite`, `pilot_match_send|delete`, `pilot_sso_config`, `pilot_player_sso` (autoriza a conta de teste pelo login do DUPR) — `functions/duprPilot.js`, escreve só `dupr_pilot_*` e `audit_logs`. Ações `submissions_*` (só admin): `submissions_run` (passada agora), `submissions_approve|retry|remove|unblock` — `functions/duprSubmissions.js`, escreve `dupr_submissions` e `audit_logs` (timeout 300 s). `config` (flag, credenciais, endereço do login), `link` (confirma a pessoa pelo DUPR, exige `BASIC_L1`, reserva o ID, assina o rating e grava `dupr_links` + selo), `unlink`, `status` (renova assinaturas em 24 h). Audita em `audit_logs` |
| `duprSubmitWorker` | agendada, a cada 15 min (São Paulo), 540 s, 512 MiB | Envio automático: com a flag `dupr_official_sync` ligada e a política fora de *Desligado*, lê as partidas decididas (`tournament_matches`, `club_event_games` e os jogos das ligas, `loadLeagueGames`), decide pela política (jogo de torneio com `sport`, de outro esporte, nunca é candidato) e cria/atualiza/apaga no DUPR, até 60 chamadas por passada, com lease em `platform_settings/dupr_submissions`. **Só lê as partidas com motivo** (`motivoDaPassada`: resultado novo pela hora do recálculo do ranking, `next_due_ms` vencido, `acordarPassada` do admin ou da conta conectada, política nova, conferência de 6 h; docs/60 §5.6). Grava `dupr_submissions` + `audit_logs`. Testes: `duprSubmissions.test.js` |
| `duprWebhook` | HTTP público, `/api/dupr/webhook?k=…` (`firebase.json`) | Eventos `RATING`/`RATING_SEED` do DUPR; o token da URL separa o DUPR de qualquer outro chamador; responde 200 depressa. Grava `ratings` em `dupr_links/{uid}` e, só quando o rating muda, um ponto em `rating_points` (série ≤ 120, `proximosPontosDupr` — Carreira, `docs/54`) |


**Testes**: `functions/messaging.test.js`, `messagingAdmin.test.js`,
`messagingProviders.test.js`, `messagingTemplates.test.js`,
`messagingPolicy.test.js`, `messagingPolicy.parity.test.js` e
`accountDeletion.mensagens.test.js`.

## 6. Gamificação (agendadas)

Lógica em `functions/gamification.js` (tarefas), `functions/gamificationCore.js`
(matemática pura, "Brasília", semana de segunda a domingo) e
`functions/seasonRanking.js`. Todas leem a configuração do admin em
`platform_settings/gamification` e **respeitam o módulo desligado**
(`moduloLigado`); respeitam também `user_gamification_prefs` e
`gamification_moderation`. `gamificacaoLigada()` hoje devolve sempre `true` (a
flag virou permanente em 2026-10-10). Nunca relançam o erro
(`rodarGamificacao` devolve `{ error }`).

| Função | Agenda | Faz | Lê → escreve |
|---|---|---|---|
| `gamificationChallengeStandings` | `every 3 hours`, 540 s | placar dos desafios ativos e fechamento dos que terminaram; concede XP e avisa | lê `gamification_challenges`, `challenge_entries`, `athlete_profiles`, `club_members`, `coach_students`, `arena_bookings`, `coach_lessons`, jogos normalizados (`tournament_matches`, `tournament_registrations`, `club_event_games`, `tournaments`) → escreve `challenge_entries`, `gamification_challenges`, `user_xp_grants`, `notifications` |
| `gamificationWeeklyDuels` | `30 5 * * 1` (segunda 05:30) | fecha os duelos da semana que passou e emparelha os novos | lê `duels`, `player_skill_ratings`, `gamification_moderation` → escreve `duels`, `user_xp_grants`, `notifications` |
| `gamificationWeeklyDigest` | `0 8 * * 1` (segunda 8h), 300 s | "Sua semana em revisão" só para quem jogou nos últimos 30 dias e quer receber | lê jogos, `user_gamification_prefs` → escreve `notifications` (id `weekly_{uid}_{semana}`) |
| `gamificationDailyUpkeep` | `0 4 * * *`, 1 GiB | reputação das avaliações, sinais de integridade e retrato diário de métricas | lê `match_reviews`, `club_event_games`, `tournament_matches`, `tournament_registrations`, `user_progression_v2`, `user_kudos`, contagens de `user_*`/`duels`/`reward_claims`/`gamification_flags` → escreve `user_reputation`, `user_reputation_private`, `gamification_flags`, `gamification_integrity`, `gamification_metrics/{dia}` |
| `recomputeSeasonRankingDaily` | `0 3 * * *`, 300 s | ranking sazonal (XP da temporada = `xpTotal − baselineXp`); fecha a temporada anterior e premia | lê `user_progression_v2`, `athlete_profiles`, `gamification_moderation`, `season_rankings` → escreve `season_rankings/{seasonId}_{uid}`, `hall_of_fame`, `user_xp_grants` (prêmio) |

As regras do cliente recusam escrever essas coleções (posição e prêmio não se
decidem no navegador).

**Testes**: `functions/gamification.test.js` (fakes de Firestore: flag e
módulos, duelo, desafios, reputação, integridade, resumo, métricas),
`functions/gamificationCore.test.js`, `functions/seasonRanking.test.js`;
paridade cliente × servidor em `src/modules/progression/domain/serverParity.test.js`.
Doc: [`38-GAMIFICACAO-V2.md`](./38-GAMIFICACAO-V2.md).

## 7. Conta, admin e torneio (callables)

Todas são `onCall` (v2) em `southamerica-east1`. O papel de admin é decidido
por `isPlatformAdminUser` (`index.js`): custom claim `platform_admin` **ou**
`users/{uid}.role == 'platform_admin'`. "Dono" é o e-mail em
`OWNER_EMAILS` (`functions/accountDeletion.js`: `fsalamoni@gmail.com`) **com
e-mail verificado**.

| Função | Faz | Quem pode chamar | Lê / escreve |
|---|---|---|---|
| `adminDeleteAccounts` | exclusão de cadastro. `mode: 'preview'` só lê; `'execute'` refaz a análise no servidor e apaga. Motivo obrigatório, até 25 contas por vez, uma por vez (falha numa não contamina as outras) | `permission-denied` se não for platform admin; **`execute` exige ainda o e-mail do dono verificado** | dezenas de coleções (tabela em `accountDeletion.js`), Firebase Auth e Storage; trilha em `audit_logs`. 540 s/1 GiB |
| `adminMergeAccountHistory` | unifica o histórico de uma conta **excluída** na conta que ficou. Prévia / `execute` | platform admin; `execute` só o dono | `tournament_registrations`, `club_event_games`, `game_days`(+`participants`,`games`), `club_events`, `athlete_profiles`, `arena_ladders`, `leagues`(+`entries`,`matches.lineups`), `coach_level_validations` etc.; `audit_logs`; chama `requestRankingRecompute` ao fim. 540 s/1 GiB |
| `adminSetAccountStatus` | suspender (1 a N dias), bloquear ou reativar. Desliga o login no Firebase Auth e grava `users.account_status*` | só platform admin; travas no servidor: não a própria conta, não outro admin, não e-mail de dono (`targetBlockedReason`) | `users`, Auth, `audit_logs`. 60 s |
| `adminSupportReveal` | revela campos mascarados da ficha (e-mail, telefone, nascimento, endereço) com categoria de motivo + texto ≥ 20 caracteres | só platform admin | lê `users`; escreve `admin_access_logs` (hash do valor, IP, user-agent — registro **interno**, o titular não é avisado). 60 s |
| `tournamentLinkRegistrationAccount` | liga o jogador provisório de uma inscrição à conta real (nome, nível, categoria, foto, e-mail oficial em `private/contact`; em inscrição de outro esporte, `reg.sport`, o nível é o declarado naquele esporte e nunca o de pickleball, `nivelDoCadastro`) e apaga a prova `provisional_claims/{rid}_{slot}` | exige login (`unauthenticated`); passa se platform admin **ou** `tournament_admins/{tournamentId}_{uid}` existe; senão `permission-denied` (`status: 'denied'`) | `tournament_registrations`(+`private`), `provisional_claims`, `users`. Cliente: `registrationService.js` |

**Testes**: `accountDeletion.test.js`, `accountDeletion.engine.test.js`,
`accountDeletion.pseudo.test.js`, `accountDeletion.mercado.test.js`,
`accountDeletion.treino.test.js`, `accountDeletion.gamificacao.test.js`; `accountMerge.test.js`;
`accountStatus.test.js`; `supportAccess.test.js`;
`registrationLink.test.js`; `accountDeletion.carreira.test.js`. Guarda de cobertura de coleções:
`src/core/guards/exclusaoCobreColecoes.test.js` (a coleção nova do treino/mercado/
carreira tem de entrar na exclusão e na exportação). A Carreira
(`docs/54`) entra por `career_events`, `career_rank` e `career_public` (por `uid`; e o Storage `carreira/` e `carreira-publica/`), `career_partner` (por
`owner_uid` e por `partner_uid`), o registro dos OUTROS em que a pessoa foi a
dupla (fica o nome, sai o uid — `patchCareerPartner`, por `partner_uids`) e o
prefixo `carreira/` do Storage. As linhas do ranking de cada esporte
(`sport_rankings`, por `uid`, docs/62 §5M) saem na hora; a próxima passada do
ranking não as recria, porque conta excluída fica de fora (`contasExcluidas`). A gamificação (PR 0b da carreira, 2026-11-04) entra inteira:
concessões, preferências, reputação, Hall da Fama, integridade, moderação,
sinais, avaliações recebidas, cartas (as escritas também, pelo registro de
autoria — `coletarCartas`), entradas de atleta em desafio
(`coletarEntradasDeDesafio`) e o nome no duelo. Docs:
`docs/20-SEGURANCA-E-PRIVACIDADE/18-CADASTROS-ADMIN.md`, `05-ADMIN-SUPORTE.md`.

**Controle de linhas** (docs/53 §4): `coletarLinhas` apaga as câmeras
(`line_cams`) e as marcações (`line_calls`) DELA em toda quadra — dia de jogo
(`line_courts/*`), formato antigo (direto no dia) e torneio
(`tournament_line_courts/*`) — por grupo de coleção, pela `uid`, o que acha
também quem filmou sem estar nas listas (gestor da arena, quem saiu do dia);
as dos outros ficam (`accountDeletion.pseudo.test.js`). Usa o índice de grupo
de `uid` (`firestore.indexes.json` → `fieldOverrides`); consulta que falha ou
passa do teto de 400 deixa a exclusão **parcial**.

### 7.0 Prazos das inscrições do torneio (`functions/tournamentSchedule.js`)

| Função | Gatilho | O que faz | Escreve |
|---|---|---|---|
| `leagueAutoConfirmWorker` | agendada, a cada 60 min (`America/Sao_Paulo`) | na liga flexível em andamento, o placar lançado há `AUTO_CONFIRM_HOURS` (72 h) sem resposta passa a valer (`runAutoConfirm` em `functions/leagues.js`); avisa os dois lados, refaz `pending_confirm` e grava a auditoria `league_result_auto_confirmed` | `leagues/{id}/matches`, `leagues/{id}.pending_confirm`, `notifications`, `audit_logs` |
| `tournamentScheduleWorker` | agendada, a cada 5 min (`America/Sao_Paulo`) | vira `published → registrations_open` e `registrations_open → registrations_closed` pelas datas (`registration_opens_ms`/`registration_closes_ms`); não toca o resto. Lê os torneios só quando a sentinela `platform_settings/tournament_schedule` manda (data devida, marcada pelo `tournamentScheduleNotify`, ou 1 h sem ler; docs/60 §5.5) | `tournaments` (`status`, `schedule_change`, `schedule_changed_ms`, `updated_at`) |
| `tournamentScheduleNotify` | `onDocumentUpdated tournaments/{id}` (só com mudança de status) | torneio **público** que abre: aviso `tournament_open` à comunidade, uma vez (`registrations_open_notified` gravado antes); virada pela data: aviso ao criador e aos `tournament_admins` | `notifications` (`origin: 'server'`), `tournaments.registrations_open_notified` |

A decisão (`dueScheduleChange`) é cópia de `src/modules/tournament/domain/registrationWindow.js`, com teste de paridade em `functions/tournamentSchedule.test.js`. Ver `docs/56-TORNEIO-RASCUNHO-E-PRAZOS.md`.

### 7.0a A modalidade segue o padrão de formato (`functions/tournamentFormats.js`)

| Função | Gatilho | O que faz | Escreve |
|---|---|---|---|
| `tournamentFormatFollow` | `onDocumentWritten tournament_registrations/{id}` (só quando muda a situação ou a modalidade) | para a modalidade de antes e a de depois: se ela tem `format_rule.snapshot` e **nenhum** `tournament_matches`, conta as inscrições ativas (confirmada ou com check-in) e grava as fases e a duração da faixa daquele número; nada muda ⇒ nada é gravado | `tournament_modalities` (`stages`, `match_duration_minutes`, `format_rule.applied_count`, `updated_at`) |

A conta (`ajusteDoPadrao` em `functions/tournamentFormatsPolicy.js`) é cópia de `followPatch` (`src/modules/tournament/domain/formatPatterns.js`), com paridade número a número em `functions/tournamentFormats.test.js`. Ver `docs/26-TORNEIO-FORMATOS-E-REGRAS.md` §21.

| `tournamentFormats` | callable (`{ action, tournamentId, … }`, 300 s) | o mínimo de inscritos (`functions/tournamentMinimum.js`): `merge` (junta a modalidade em outra compatível), `unmerge` (desfaz, até o destino ter jogo), `cancel` (cancela a modalidade e as inscrições, motivo opcional), `reopen` (até o torneio começar), `keep` (manter assim / `keep: false` volta a perguntar) e `apply_all` (o plano inteiro ou os `ids` dados). Só quem organiza (criador, `tournament_admins`, admin da plataforma) e com a flag `tournament_format_patterns`; tabela de ações lida por `Object.hasOwn`; avisa cada inscrito afetado; `merge`/`cancel`/`keep`/`apply_all` são recusados enquanto as inscrições estão abertas (só depois do encerramento) | `tournament_modalities` (`closed`, `merge_log`, `minimum_ack`), `tournament_registrations` (`modality_id`, `merged_from`, `merged_log_id`, `merged_fee_cents`, `status`, `cancel_origin`, `cancelled_prev_status`), `notifications` |

No encerramento das inscrições, `tournamentScheduleNotify` chama `aoEncerrar`: faz o que o plano marcou "fazer sozinho" e manda UM aviso a quem organiza com o que foi feito e o que espera decisão. A conta (`planMinimum`, `mergeBlockers`, `effectiveMinimum`) é cópia de `src/modules/tournament/domain/modalityMinimum.js` em `functions/tournamentMinimumPolicy.js`, com paridade em 400 cenários (`functions/tournamentMinimum.test.js`).

### 7.1 Erros do navegador → Error Reporting (`clientErrorReport`)

A única função **HTTP** (`onRequest`, `invoker: 'public'`, `maxInstances: 2`,
256 MiB). O Hosting do site `picklerush` encaminha `POST /api/erro` para ela
(rewrite em `firebase.json`, antes do `**`). Ela não toca o banco: grava uma
linha de log no formato `ReportedErrorEvent`, que o **Google Cloud Error
Reporting** agrupa, conta e avisa por e-mail quando aparece um erro novo
(console: `https://console.cloud.google.com/errors?project=pickletour`, serviço
`picklerush-web`, versão = commit do deploy).

| O quê | Como |
|---|---|
| Quem manda | `core/services/errorReport.js` (exceção solta, promessa rejeitada, `recordClientError` dos boundaries, falha da inicialização) e o script de segurança do `index.html` (tela que não abriu). Só no site publicado; nunca em desenvolvimento nem com emuladores |
| O que chega | mensagem, nome, pilha, origem (`fonte`), fatal, rota com ids trocados por `:id`, versão e o uid (quando logado) |
| Fronteira de confiança | o corpo vem de qualquer um: ≤ 16 KB, mensagem ≤ 500, pilha ≤ 4000 / 30 quadros, e-mail na mensagem vira `[e-mail]`, o user-agent vem do **cabeçalho**. Pilha do Safari/Firefox é convertida para o formato do V8 (senão o agrupamento não funciona) |
| Volume | ≤ 10 relatórios por página no navegador (o mesmo erro conta uma vez) e ≤ 120 por minuto por instância no servidor |
| Resposta | sempre `204` (`405` para quem não é POST) — o navegador nunca espera por ela |

**Testes**: `functions/clientErrors.test.js` (formato, e-mail, pilhas, corpo
hostil, teto); cliente em `src/core/domain/errorReport.test.js`. O deploy
confere `POST /api/erro` → 204 depois de publicar (aviso, não falha).

### 7.1a Ocorrências e interruptores (`opsIncidents`, `functions/ops.js`)

Callable só do admin da plataforma (`isPlatformAdminUser`), `maxInstances: 2`.
Ações: `list` (abertas + resolvidas nos últimos 7 dias, até 200 cada, e o
estado dos interruptores), `resolve` (id de 24 hex, nota opcional) e
`pause` (chave da lista `INTERRUPTORES`, `on`, motivo ≥ 5 letras;
auditoria `ops_pause_on`/`ops_pause_off`). Tela: Painel admin → Sistema →
Ocorrências (`OpsIncidentsPanel`).

| Peça | O que faz |
|---|---|
| `registrarOcorrencia` | transação em `ops_incidents/{sha1(origem+mensagem limpa)}`; uma gravação por minuto por assinatura e instância; nunca lança |
| `proximoEstado` (pura) | janela de 1 h; P2 avisa com 3, P3 vira P2 com 10, P2 com mais de 1 h vira P1, P1 reavisa a cada 6 h; resolvida que volta reabre |
| `avisarAdmins` | `notifications` para cada `users.role == 'platform_admin'`, `type: 'ops_incident'`, `origin: 'server'`, `essential` no P1, link `/admin/painel?tab=ocorrencias` |
| `pausado(db, chave)` | lê `platform_settings/ops.paused` com cache de 60 s; falha de leitura ⇒ não pausado |
| `freado` (pura) | conta por documento numa janela de 1 min; usada pelo `vigiar` com `freio` (60 nos gatilhos do banco) |
| P1 de fora | `scripts/functions-health.cjs` (vigilância e deploy, no GitHub Actions) registra P1 quando falta função ou o deploy das funções falha |

Interruptores lidos: `avatarAi` (só `generate`), `messagingOnNotificationCreate`
(menos o aviso essencial) e `messagingQueue` (`external_messaging`),
`duprSubmitWorker` (`dupr_submit`). Testes: `functions/ops.test.js`,
`src/modules/admin/domain/opsIncidents.test.js` (paridade das chaves) e
`src/core/guards/funcoesNoAr.test.js`.

### 7.2 Câmera de linhas sem conta (`lineGuest`, `functions/lineGuest.js`)

Callable **sem login** (flag `line_control`, docs/53 §5c). O celular que leu
o QR de quem organiza a quadra manda por aqui o sinal "no ar" (`beat`), as
marcações (`call`) e a saída (`leave`); `peek` diz se o QR vale, a posição,
o arranjo e o nome da quadra. A cada chamada confere: caminho da quadra no
formato (`game_days/{id}/line_courts/court-N` ou
`tournament_line_courts/{id}`), o convite `line_invites/{sha256(token)}`
existe e não venceu, a quadra está ligada e a flag também — senão a MESMA
recusa. Grava com o Admin SDK só os campos de `lcCam`/`lcCall`, na posição DO
CONVITE, com `uid: guest_{16 do hash}` e nome "Convidado"; marcação com a
hora a mais de 10 min da de agora é recusada. A ação `calib` é a calibração
PELA CENTRAL (docs/53 §5d): com `fields`, grava em
`{quadra}/line_calib/guest_…_{posição}` a foto da quadra (só JPEG em data URL,
abaixo de 900 mil caracteres), o tamanho do vídeo, a calibração que a câmera
tem e a última aplicada; sempre devolve o que quem organiza mandou
(calibração, pedido de foto, começar/pausar), sem a foto. Para o vídeo ao vivo
na central (docs/53 §5e), devolve também o pedido `rtc_o` e aceita em `fields`
a resposta `rtc_a` (`{ id, sdp }`, id de 8–40 letras/números, texto até 20 mil
caracteres; o resto é recusado). `leave` apaga também
a `line_calib` da câmera. Testes: `functions/lineGuest.test.js`.

### 7.3 Avatar criado por IA (`avatarAi`, `functions/avatarAi.js`, flag `avatar_creator`)

Régua pura em `functions/avatarAiPolicy.js` (catálogo → frases do pedido,
limites, configuração), com paridade contra o cliente em
`avatarAi.parity.test.js`; testes em `avatarAi.test.js`. Doc:
[`58-AVATARES.md`](./58-AVATARES.md) §5.

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `avatarAi` | callable (300 s, 512 MiB) | `status` (disponível? quantas restam), `generate` (reserva a criação numa transação — limite do dia e do mês da pessoa, teto do mês da plataforma, uma por vez —, escreve o pedido a partir dos ids, chama a API de imagens com a chave de `platform_secrets/avatar_ai`, guarda `avatar-ia/{uid}/last.jpg` e, se do zero, `base.jpg`, devolve a imagem; falhou ⇒ devolve a criação), `last` (a última imagem criada), `config`/`config_save` (só o admin: configuração em `platform_settings/avatar_ai`, chave só de escrita, auditoria `avatar_ai_config_changed`) | `/avatar` e Painel admin → Avatares → Criador |

Lê `platform_settings/global` (a flag), `platform_settings/avatar_ai`,
`platform_settings/avatar_catalog` e `platform_secrets/avatar_ai`; escreve
`avatar_usage/{uid}`, `avatar_usage/_platform` e o Storage `avatar-ia/{uid}/`.
É a única função daqui que chama um serviço de fora pago por uso: o teto do
mês da plataforma é o que limita o gasto. Nenhum texto e nenhuma imagem do
navegador chega ao provedor, e a chave não vai à resposta nem ao log.

## 7a. Carreira — a dupla confirma (flag `athlete_career`, `functions/career.js`)

| Função | Gatilho | O que faz | Escreve |
|---|---|---|---|
| `career` | callable (`federationCallable`) — ações `invite`, `respond`, `feedback`, `decide`, `remove`, `report`, `moderate`, `queue` e, da dupla sem conta (PR 6), `invite_link`, `invite_cancel`, `invite_peek`, `invite_accept`; PR 7 (`functions/careerPublic.js`): `publish`, `unpublish`, `public_consent` — a vitrine pública (só o dono maior de 18, torneio jogado, fotos da própria pasta copiadas sem metadados para `carreira-publica/`; menor recebe a mesma resposta sem gravar; o nome da dupla só com o sim dela, que vale para o torneio como ela o viu — `public_fp`; a dupla que confirma depois de publicado também é perguntada; foto que ainda traz assinatura de EXIF/XMP/IPTC é recusada) | Pedir à dupla que confirme um torneio de fora, responder, deixar a visão, decidir se ela entra no treino, retirar, denunciar e (admin) moderar. Confere: flag ligada, só o dono pede, só a dupla citada responde, os dois maiores de 18, registro jogado; moderação só do admin, com motivo ≥ 5; convite a menor devolve a mesma resposta sem gravar; a denúncia fica fora do pedido e editar a visão denunciada é recusado. PR 6: o dono (maior de 18) gera/cancela o link de UM uso (14 dias, guardado só pelo hash do token, sem telefone) para a dupla digitada só com o nome; o aceite, numa transação, confere o link e só preenche a dupla VAZIA (nunca troca uma conta, nunca o dono, nunca menor — usado/vencido/cancelado/inexistente respondem igual, sem gravar), apaga o convite, abre o pedido e avisa o dono (`functions/careerInvite.test.js`) | `career_partner`, `career_partner_reports`, `career_partner_invites`, `career_events` (só `partner.uid`/`partner_uids` no aceite), `notifications` (`type: 'career'`, `origin: 'server'`, link por `linkDeAviso`), `audit_logs` (sem o texto da visão), `career_public`, Storage `carreira-publica/` (PR 7) |
| `careerReminders` | `onSchedule` `0 9 * * *` (America/Sao_Paulo), PR 4 | Só com a flag: aviso D-3 do prazo de inscrição do planejado ainda não inscrito (`registration_deadline == hoje+3`) e "Como foi?" no dia seguinte ao torneio (`end_date == ontem`, ou `start_date == ontem` sem fim). Id determinístico (`carreira_prazo_{evento}_{prazo}`, `carreira_d1_{evento}`): o aviso que já existe não é regravado | `notifications` (`type: 'career'`, `origin: 'server'`, categoria Carreira) |
| `careerEventWritten` | `onDocumentWritten` em `career_events/{id}` | Data ou resultado mudou ⇒ o pedido confirmado vira `reconfirm` e a dupla é avisada (o nome não conta); dupla tirada do registro ⇒ pedido apagado; registro apagado ⇒ pedidos apagados e `linked_event` soltos; confere o `linked_event` do espelho (pedido confirmado, os dois uids) e liga `partner_event_id` — o forjado é desfeito. Depois (falha sozinha), o XP da FICHA COMPLETA: `careerXp.sync` (PR 5); e (PR 7, falha sozinha) a vitrine: `careerPublic.onEvent` reconstrói ou remove o item de `career_public` e as fotos públicas | `career_partner`, `career_events` (só `linked_event`), `notifications`, `user_xp_grants` (`kind: 'career'`), `career_public`, Storage `carreira-publica/` |
| `careerPartnerWritten` | `onDocumentWritten` em `career_partner/{id}`, PR 7 | A dupla confirmou, desfez, permitiu ou retirou o nome, ou o pedido sumiu ⇒ `careerPublic.onPartner` reconstrói o item da vitrine daquele torneio (selo e nome da dupla); só regrava quando algo mudou | `career_public` |
| `careerDebriefWritten` | `onDocumentWritten` em `training_debriefs/{id}`, PR 5 | Só o balanço de torneio de fora (`{uid}_externo_{evento}`, `source.type: 'externo'`) faz algo: completa ou descompleta a ficha e acerta o XP (`careerXp.sync`, numa transação). Ficha completa = resultado + foto + balanço, jogado até hoje, sem `platform_tournament_id`; paga `career.xpPerRecord` (25) uma vez por registro, até `career.monthlyCap` (4) por mês, só com a flag `athlete_career` e o módulo `career_xp`; desfeita ⇒ `xp: 0` (o teto conta os zerados). O VALOR da colocação nunca é lido | `user_xp_grants/{uid}_career_{evento}` |

Régua copiada do cliente em `functions/careerPolicy.js` (citação, impressão,
maioridade, visão, link do aviso) — paridade em
`functions/careerPolicy.parity.test.js`. Testes: `functions/career.test.js`.
Nenhum motor de ranking, rating ou XP lê `career_*`.

**Pente fino (2026-11-11) — o que mudou de comportamento:**

- **Resposta que não é sonda.** Pedido de outra pessoa e pedido inexistente
  respondem igual (`not-found`, "Este pedido não existe mais.") em `respond`,
  `feedback`, `decide`, `remove`, `report` e `public_consent`. O
  `permission-denied` fica só para o papel errado dentro do próprio pedido.
- **A ficha não é confiável.** A regra de `career_events` não confere forma;
  antes de copiar para `career_partner` ou `career_public` o servidor limpa
  (`safeShowcaseEvent`/`safeEntryFields` em `careerPublicPolicy.js`: só texto,
  com teto; código de enum pela forma; até 6 participações). Ficha com mais de
  6 participações ou impressão acima de 1.500 caracteres não cita ninguém.
- **A resposta vale para o que a dupla viu.** `respond` aceita `fingerprint`
  (opcional): diferente da impressão do registro de agora ⇒
  `failed-precondition`, e a recusa grava no pedido a impressão de agora (a
  recarga traz a certa; pedido antigo não fica recusando para sempre). O
  gatilho mantém a impressão do pedido aberto em dia.
- **Teto de pedidos** em `invite`: 20 ENVIADOS em 24 h por remetente e 3
  abertos para a mesma pessoa (`resource-exhausted`). O enviado é contado pela
  auditoria (`audit_logs` com `action: 'career_partner_invited'` e
  `details.at_ms`), que fica quando o pedido é apagado: pedir, apagar e pedir
  de novo não zera a conta. O teto roda depois das respostas idempotentes
  (tocar de novo num pedido aberto devolve o estado).
- **Denúncia é do pedido.** A trava "já decidida sobre esta versão da visão"
  compara também `invited_at_ms` (gravado na denúncia): pedido NOVO para a
  mesma pessoa pode ser denunciado mesmo com uma denúncia antiga descartada.
- **`public_consent` vale para o que a dupla viu** (etapa 3): a tela manda
  `fingerprint` e `summary` do pedido que leu; se o registro mudou, o servidor
  recusa com `failed-precondition`. Os dois são opcionais (tela antiga segue
  como antes).
- **`moderate` num pedido já decidido** devolve `{ already: true }` com a
  decisão que vale, sem gravar nem avisar de novo (segundo toque do admin com
  a fila velha).
- **Registro apagado leva o balanço**: `careerEventWritten` apaga
  `training_debriefs/{uid}_externo_{evento}` do próprio dono.
- **Moderação que fica.** `remove_feedback` deixa a marca em
  `career_partner_reports/{pedido}__owner`: escrever a visão de novo é
  recusado e a denúncia decidida não é reaberta. O aviso "a visão chegou" sai
  uma vez por pedido (`feedback_notified_at_ms`, opcional).
- **Denúncia aberta trava a saída.** Quem foi denunciado não apaga o pedido
  nem desfaz a confirmação; registro apagado leva o pedido, mas a denúncia
  aberta (e a decidida) fica — `queue` a devolve com `status: 'removed'` e os
  nomes que a própria denúncia guarda (`owner_name`, `partner_name`,
  `event_name`), e `moderate` decide sem o pedido. A dupla só "desfaz" pedido
  `confirmed`.
- **Gatilho fora de ordem.** `careerEventWritten` lê o registro de agora em
  vez de confiar no `after` do evento.
- **Selo Oficial** (`careerPublic.oficial`): além de torneio público e pessoa
  inscrita, a inscrição não pode estar `cancelled`/`withdrawn`, a ficha não
  pode ser "só o ano" e, quando o torneio tem data legível, ela fica a até 3
  dias da data da ficha. Oficial ⇒ nome, cidade e UF saem do torneio.
- **Fotos públicas.** `unpublish` e a remoção pelo gatilho apagam por prefixo
  (`carreira-publica/{uid}/{evento}__`), mesmo sem o documento; Storage
  falhando ⇒ `unavailable` (tentar de novo limpa).
- **`careerReminders`:** antes da flag, apaga `career_partner_invites`
  vencidos (até 400 por passada; devolve `convites`). O "Como foi?" olha os 3
  últimos dias (`in`), para alcançar a passada que falhou; o prazo segue no
  dia exato. Registro com id acima de 200 caracteres é pulado, leitura que
  falha pula só aquele aviso e lote que falha não derruba os seguintes.
- **XP da ficha** (`careerXp.sync`): o teto do mês e o cadastro só são lidos
  quando há pagamento a decidir.
- **Vitrine:** a dupla de formato de equipe segue a regra das duplas
  (`formatHasPartner`, nos dois lados).

## 8. Mercado (flag `marketplace`)

Lógica em `functions/marketplace.js` (1.694 linhas), `marketPromo.js` (cupom,
vale-presente, `orderPricing`) e `marketSearch.js` (busca salva). A regra do
Firestore **não deixa o navegador escrever** `market_orders`, `market_offers`,
`market_reviews`, `market_disputes` (`allow write: if false`); o servidor
confere estoque, preço (sempre o do banco) e a vez de cada um.

**Callables** (todas via `marketCallable`, 60 s): sem login →
`unauthenticated`; `actor = { uid, isPlatformAdmin }`; `MarketError` vira
`HttpsError` com o mesmo código; erro inesperado vira `internal`. O flag
`marketplace` e as chaves de `platform_settings/marketplace` são relidos a cada
chamada (`loadContext`).

| Função | Faz | Quem pode (checagem no servidor) |
|---|---|---|
| `marketPlaceOrders` | fecha o carrinho: um pedido por vendedor, cada um numa transação que relê o anúncio, confere estoque/preço e baixa o estoque; aplica cupom e vale | conta logada; falha se `marketplace`/`orders_enabled` desligados; **recusa comprar de si mesmo** (`operatorUids` do vendedor contém o comprador) |
| `marketOrderAction` | máquina do pedido (`ORDER_ACTIONS`: aceitar, recusar, enviar comprovante, confirmar pagamento, enviar, entregar, confirmar recebimento, cancelar, disputar, resolver…) | papel por ação: `buyer` = `buyer_uid`; `seller` = quem opera a chave (`operatorUids`: dono do uid, **gestores da arena** em `arena_managers`, a equipe da federação e a administração/`finance` do clube — chave `club_{id}`); `admin` = platform admin; `system` = só a rotina. Sem papel → `permission-denied` |
| `marketOfferAction` | oferta, contraproposta, aceite (cria o pedido já aceito, pelo valor combinado) | conta logada; dono do anúncio não oferta; uma negociação aberta por anúncio |
| `marketSubmitReview` | avaliação cega (comprador ou vendedor, depois de `completed`) | só as duas partes do pedido |
| `marketGiftCardAction` | `buy` / `claim` / `issue` / `cancel` de vale-presente | `issue`/`cancel`: só quem opera a loja; `claim`: conta logada, vale ativo/não vencido/não resgatado por outra conta |
| `marketLinkArenaProduct` | liga um anúncio de **arena** a um produto do estoque (`arena_inventory_products.market_listing_id`) | só gestor da arena (`operatorUids`) |

**Gatilhos e agenda**:

| Função | Gatilho | Faz |
|---|---|---|
| `marketHousekeeping` | `every 60 minutes`, 300 s | expira pedidos/ofertas vencidos, conclui entregues, vale-presente (vencimento/lembrete), fim de promoção, revela avaliações, lembra pedido parado |
| `marketFavoriteCount` | `market_favorites/{favId}` | `favorite_count` do anúncio (`FieldValue.increment`) |
| `marketFollowCount` | `market_follows/{followId}` | `follower_count` em `market_sellers` |
| `marketFollowersNotify` | `market_listings/{listingId}` | avisa seguidores quando o anúncio entra no ar (uma vez: `followers_notified_at_ms`) |
| `marketQuestionNotify` | `market_questions/{questionId}` | avisa o outro lado da pergunta/resposta |
| `marketModerateListing` | `market_listings/{listingId}` | termo proibido (`banned_terms` + padrão) pausa o anúncio e avisa; texto corrigido remove a marca |
| `marketPriceDropNotify` | `market_listings/{listingId}` | preço baixou → avisa quem favoritou |
| `marketSavedSearchAlerts` | `every day 10:00` | um aviso por dia por busca salva com anúncio novo (cópia da busca do cliente em `marketSearch.js`) |
| `marketArenaStockSync` | `arena_inventory_products/{productId}` | refaz a quantidade do anúncio ligado (`stock_qty − reservado`); confere os **dois lados** do vínculo |

Coleções tocadas (contagem de `collection('…')` em `marketplace.js`):
`market_listings`, `market_orders`, `market_sellers`(+`private`),
`market_offers`, `market_reviews`, `market_disputes`, `market_coupons`(+`market_coupon_uses`),
`market_gift_cards`, `market_favorites`, `market_follows`, `market_saved_searches`,
`market_carts`, `arena_managers`, `arena_inventory_products`/saídas, `users`,
`notifications`, `audit_logs`, `platform_settings`.

**Testes**: `functions/marketplace.parity.test.js` (tabelas e regras de ação do
pedido e da oferta × `src/modules/marketplace/domain`),
`marketPromo.test.js` + `marketPromo.parity.test.js`,
`marketSearch.parity.test.js`, `marketAlerts.test.js`,
`marketArenaStock.test.js`, `marketplaceQuestions.test.js`, e
`tests/rules/marketplace.functions.test.js` / `marketplace.rules.test.js`
(emulador). Módulo: `src/modules/marketplace/README.md`.

## 8a. Federações (flag `federations`)

Lógica em `functions/federations.js`; a conta da validade em
`functions/federationMembership.js` (**cópia** de
`src/modules/federations/domain/membership.js`, paridade em
`federationMembership.parity.test.js`). A regra do Firestore **não deixa o
navegador** criar filiação nem cobrança, mudar o estado de uma filiação ou
confirmar pagamento (`allow create, delete: if false`); o servidor confere a
flag (`flagLigada`), a federação aprovada **e publicada** (`publicada(fed)`,
exportada de `federations.js`: `status == 'approved'` e `published == true` —
vale para a filiação, a transferência para ela, a agenda assinável, que busca o
endereço só entre as publicadas, e a leitura de comentários de quem é de fora),
o plano, a idade e o papel de quem pede. Doc: `docs/50-FEDERACAO.md` §17.

**Callables** (via `federationCallable`, 60 s): sem login → `unauthenticated`;
`actor = { uid, isPlatformAdmin }`; `FederationError` vira `HttpsError` com o
mesmo código; erro inesperado vira `internal`.

| Função | Faz | Quem pode (checagem no servidor) |
|---|---|---|
| `federationReview` | exige a flag; `approve` (recusa se outra federação **aprovada** já usa o slug; cria o presidente em `federation_staff` só se a conta `created_by` existir; na primeira aprovação — pendente ou recusada antes, nunca suspensa — liga os módulos marcados em `platform_settings/federations.default_modules`, campo a campo (`modules.<id>`), sem desligar nenhum; grava `review`), `reject` (motivo), `suspend` (motivo), `verify`/`unverify`, `official`/`unofficial`, `confederation`/`unconfederation` (Bloco 6; não marca filiada a outra confederação e não desmarca quem tem filiadas); avisa quem pediu/a equipe | admin da plataforma |
| `federationMembership` | `request` (confere plano ativo, idade do perfil — plano por faixa de idade exige o nascimento conhecido —, filiação viva; gratuito com `auto_approve` ativa numa transação, pago gera a cobrança; sem `auto_approve` avisa a secretaria), `renew` (nova cobrança; a validade nova começa no fim da atual), `cancel`; `approve` (número por transação sobre `member_counter`; gratuito ativa, pago cobra), `reject`, `suspend` (gira o código), `reinstate`; convites (`federation_invites`, 2026-10-22): `invite` (federação publicada, plano ativo, até 50 pessoas; pula sem conta, com filiação viva ou convite em aberto; avisa cada uma; vale 30 dias), `invite_cancel`, `invite_decline`; o `request` no plano de um convite válido entra sem aprovação (`invited: true`, convite `accepted`); Etapa 2 (2026-10-22): o tipo do plano é relido no catálogo `platform_settings/federations` (`federationMemberTypes.js`, paridade com o cliente) e decide quem pede — `request` com `org: { kind, id }` filia CLUBE/ARENA (só quem gere a entidade; `{fed}_{kind}_{org}`, `user_id` nulo, representante = quem pede, cargo obrigatório) e o espelho em `federation_affiliations` acompanha ativação/vencimento/suspensão/cancelamento, com o `tier` do plano (`federationOrgMembers.js`); `represent` (outro gestor assume a representação, as cobranças em aberto passam a ele, o anterior é avisado, auditoria `federation_membership_represent`); `upgrade` (Bloco 6d, `docs/50` §46: filiação ativa troca para plano mais caro do mesmo período e tipo pagando só a diferença dos dois `valorDoPlano`; cobrança `origin: 'upgrade'`; confirmada, troca o plano numa transação e mantém `valid_until`). Toda cobrança de filiação, renovação ou troca confirmada anota os repasses do plano (`anotarRepasses` → `federation_repasses`) | a própria pessoa ou quem gere a entidade (`request`/`renew`/`cancel`/`invite_decline`/`represent`) ou permissão `members` |
| `federationChargeConfirm` | `confirm` (cobrança `paid`; ativa ou renova a filiação, emite/gira o código da carteirinha, avisa) e `cancel` (devolve o pedido ao estado anterior) | permissão `finance` |
| `tournamentRegulationPublic` | o regulamento publicado do torneio (`publicView` em `functions/tournamentRegulation.js`, docs/26 §28.2): versão pedida ou a em vigor, erratas e histórico, sem uid; `found: false` com a flag desligada, torneio em rascunho/arquivado ou sem versão | **sem login** (página pública do torneio); `onCall` próprio, 30 s |
| `federationVerify` | com a flag desligada responde `found: false`; o mínimo da carteirinha pelo código (`publicVerification`): nome, foto se permitida, federação, vínculo, número, validade, em dia ou não; PR 3: o mesmo código responde pela **credencial** de curso (`kind: 'credential'` no índice) | **sem login** (o QR é lido por qualquer um); `onCall` próprio, 30 s |
| `federationTransfer` (PR 3, `functions/federationTransfers.js`) | `request` (troca de clube ou de federação; confere filiação viva, carência `rules.transfer_cooldown_days` e pedido pendente), `cancel`; `approve` (clube → muda `represented_club_id`; federação → **encerra** a filiação atual e apaga o código; entre estaduais da mesma confederação que homologa, passa a `homologation` com prazo), `reject`; `homologate`/`deny` (Bloco 6, motivo no `deny`) | a pessoa ou o responsável do dependente (`request`/`cancel`); permissão `members` da federação atual; `members`/`admin` da confederação (`homologate`/`deny`) |
| `federationCourse` (PR 3, `functions/federationCourses.js`) | `enroll` (curso `open` com vaga e módulo ligado; filiação ativa se exigida; preço de filiado; pago → `awaiting_payment` + cobrança `origin: 'course'`, grátis → `confirmed`; vaga por transação), `cancel` (antes do início; devolve a vaga, cancela a cobrança); `pass`/`fail` (aprovado em curso que emite credencial ganha `federation_credentials` com código no `federation_card_index`); `cancel_course` (motivo obrigatório: curso `cancelled`, inscrições vivas e cobranças abertas/informadas canceladas, aviso a cada inscrito — quem pagou é lembrado de que a devolução é com a federação) | a pessoa (`enroll`/`cancel`); permissão `courses` (`pass`/`fail`/`cancel_course`) |
| `federationDiscipline` (PR 3, `functions/federationDiscipline.js`) | `apply` (advertência; suspensão grava `discipline_until_ms` na filiação; multa vira cobrança `origin: 'fine'`; exclusão encerra a filiação guardando o estado anterior), `appeal` (uma vez, em vigor), `decide_appeal` (`uphold`/`overturn` — revertida desfaz o efeito), `end` (antes do prazo). A suspensão em vigor sobrevive a desistir e pedir a filiação de novo (`pedirFiliacao` copia `discipline_until_ms`) | permissão `discipline` (`apply`/`decide_appeal`/`end`); a pessoa ou o responsável (`appeal`) |
| `federationImportMembers` (PR 3, `functions/federationSecretariat.js`) | até 500 linhas (nome, e-mail, número, validade) + plano: quem tem conta com o e-mail vira filiado **ativo** numa transação por pessoa; filiação viva é pulada; sem conta fica em `federation_imports.pending` (+ `pending_emails`) | permissão `members` |
| `federationImportInvite` (2026-10-22, gatilho `users/{uid}` criado, `onUserCreated`) | conta nova com e-mail de importação sem conta (`pending_emails` `array-contains`) em federação publicada, plano ativo e sem filiação viva → grava `federation_invites` (`source: 'import'`, número e validade da lista, 90 dias), avisa a pessoa, move o e-mail para `invited_emails` e audita `federation_import_invite`. Aceito pelo pedido no plano do convite (`federationMembership`), a filiação entra **ativa sem cobrança** | — (servidor) |
| `federationDocument` (PR 3, `functions/federationSecretariat.js`) | devolve o arquivo de `federacao/{uid}/…` do Storage em base64 à secretaria (a regra do Storage só deixa o dono ler e não consulta o banco `pickleball`); audita `federation_document_view`. Com `{ chargeId }` (Etapa 3, `chargeProof`) devolve o **comprovante** anexado à cobrança (`declared_proof`) e audita `federation_charge_proof_view` (o pagador abre o próprio sem registro) | documento: permissão `members` ou `admin`; comprovante: o pagador, ou `finance`/`members`/`fiscal`/`admin` da federação da cobrança |
| `federationStaff` (PR 7, `functions/federationStaff.js`) | `role_save`/`role_delete` (cargos em `federations.staff_roles`; mudar regrava a cópia `perms` de quem ocupa; cargo com gente não sai), `appoint` (nomear ou mudar cargo, com mandato), `extend` (nova data + motivo + ato, em `term_history`), `remove`, `transfer` (vira admin master; `leave` tira quem passou). Nunca deixa a federação sem admin master. Lógica pura em `federationStaffPolicy.js` (paridade com `domain/staff.js`) | admin master; permissão `staff` só em cargo não master, nunca em si, só com permissões que tem; a própria pessoa sai |
| `federationAcervo` (PR 8, `functions/federationAcervo.js`; 540 s, 1 GiB) | acervo oficial: `save` (rascunho; valida pela régua de `federationAcervoPolicy.js`, paridade com `domain/acervo.js`; arquivo novo só da pasta de quem salva), `delete` (só rascunho, apaga os arquivos), `publish` (copia para `federacao-acervo-oficial/`, confere tipo/tamanho pelo Storage, SHA-256, número por tipo e ano em transação sobre `federations.doc_numbers`, marca `related_by`/`revoked_by` nos atos relacionados; público ganha link com token), `rectify` (versão nova com motivo; a anterior vai para `versions[]`), `visibility` (troca o token: o link só existe enquanto público), `withdraw` (só `admin`, motivo, mata os links), `file` (até 9 MB em base64 para quem lê o documento). `publish` e `rectify` avisam (`notifications`, lotes de 400) quem segue o acervo em `federation_followers` e pode ler o ato — falha no aviso não desfaz a publicação. Audita `federation_doc_*` (com `followers_notified`) | permissão `docs` ou `admin` (o `withdraw` só `admin`); `file` para quem pode ler o documento |
| `federationAgenda` (PR 9a, `functions/federationAgenda.js`) | calendário oficial (módulo `calendar`): `save` (valida pela régua de `federationAgendaPolicy.js`, paridade com `domain/agenda.js`; documentos ligados só atos publicados da federação; evento já divulgado que muda de data ou estava adiado/cancelado exige motivo ≥ 10 letras e ganha linha em `history[]`), `postpone` (adiado sem data, motivo), `cancel` (motivo; fica na agenda), `delete` (só o nunca divulgado). Remarcar, reabrir, adiar e cancelar avisam quem segue (`federation_followers`) e pode ver o evento; marcar avisa quando a equipe pede. PR 9b: `convene` (pauta, edital publicado do tipo convocação/aviso, quórum; mudar a convocação divulgada pede motivo e vai ao histórico) e `record` (só depois do início; presença, resultado por item — sem quórum só adiado/retirado —, votos, ata/lista/votação; corrigir pede motivo), com a régua copiada em `federationMeetingPolicy.js` (paridade com `domain/meeting.js`). Audita `federation_event_*` (com `followers_notified`) | permissão `docs`/`admin`; `competitions` só nos tipos da agenda esportiva |
| `federationPixHook` (Bloco 6a, HTTP público, rewrite `/api/federacao/pix/**`) | o aviso do provedor de Pix: `/api/federacao/pix/{fed}/{token}` (token de 48 hex, comparado em tempo constante com `federation_secrets.webhook_token`). **Não confia no corpo**: tira só o id do pagamento (Mercado Pago `type=payment`/`data.id`; Asaas `PAYMENT_*`), busca o pagamento no provedor com a chave da federação e só dá baixa se está pago, `external_reference` = a cobrança, id = `gateway.id` e valor ≥ `amount_cents` — a baixa é `fecharCobranca` (a mesma do financeiro, ator `gateway`). 404 token/federação errados; 200 tratado ou ignorado; 500 falha passageira (o provedor repete) | qualquer um (o token no endereço) |
| `federationWalletHook` (Bloco 6b, HTTP público, rewrite `/api/carteira/**`) | `/api/carteira/apple/pass/{memberId}/{token}` baixa o `.pkpass` (token = HMAC do `token_secret`, comparado em tempo constante) e `/api/carteira/apple/v1/...` é o serviço web da Apple: registrar/remover o aparelho (`federation_wallet_devices`), listar o que mudou desde `passesUpdatedSince` (`wallet_updated_ms`), baixar o passe atualizado (`Authorization: ApplePass {token}`) e log. Sem credencial da Apple, 404 | qualquer um (o token no endereço ou no cabeçalho) |
| `federationWalletOnMemberUpdate` (Bloco 6b, gatilho `federation_members/{id}` update) | Mudou `status`, `valid_until`, `card_code`, `plan_id`, `member_number`, `user_name` ou `discipline_until_ms`: corrige o objeto do Google Wallet (PATCH com token OAuth da conta de serviço; 404 = a pessoa nunca salvou) e, havendo iPhones registrados, grava `wallet_updated_ms` e manda o aviso da Apple (APNs HTTP/2 com o certificado do Pass Type ID). Sem credencial, nada | — |
| `federationAgendaFeed` (PR 9a, HTTP público, rewrite `/api/agenda/**`) | a agenda assinável: `/api/agenda/{slug ou id}.ics` → ICS (RFC 5545, linhas dobradas em 75 octetos) com os eventos **públicos** do último ano para a frente e os torneios chancelados; adiado = `TENTATIVE`, cancelado = `CANCELLED`; cache 15 min; 404 se a flag, a federação, a aprovação ou o módulo faltam | qualquer um (só lê o público) |
| `federationComments` (PR 10, `functions/federationComments.js`) | comentários no acervo e na agenda: `post` (quem pode ler o alvo, com os comentários abertos; texto 3–1.000 pela régua de `federationCommentsPolicy.js`, paridade com `domain/comments.js`; 30 s entre comentários e 10 por dia por alvo), `report` (motivo da lista; uma por pessoa em `federation_comment_reports`, numa transação; a 3ª oculta), `delete` (só o autor; leva respostas e denúncias), e para `docs`/`admin`: `reply` (resposta oficial, avisa o autor), `hide` (motivo ≥ 10, avisa o autor com o motivo), `restore` (zera as denúncias), `settings` (aberto/fechado/consulta pública até o fim do dia em Brasília) e `queue` (a fila da moderação). Audita `federation_comment_reply\|hide\|restore\|settings` | conta logada; moderação `docs`/`admin` |
| `federationAccounts` (módulo `accounts`, `functions/federationAccounts.js`) | orçamento e prestação de contas: `budget_save` (cria; editar o aprovado/publicado é reformular, motivo ≥ 10, volta a rascunho), `budget_submit`, `budget_approve` (data + reunião da agenda opcional, conferida), `budget_publish` (`pub` + cópia `published`), `entry_add` (anexo copiado de `federacao-contas/{uid}/` para `federacao-contas-oficial/`, SHA-256; data nunca no futuro), `entry_void` (motivo), `entry_import` (até 200 movimentos do extrato bancário lidos na tela; cada um com a validação do `entry_add`, data nunca no futuro e período aberto, senão o lote inteiro é recusado; id determinístico pelo `bank_ref`, numa transação que só grava o que falta; audita `federation_ledger_import`), `report_open` (cria; reabre a enviada com motivo, só antes do parecer), `report_save` (demonstrações e notas), `report_submit` (só com o período encerrado; congela o retrato e avisa `fiscal`), `opinion` (`fiscal`/`admin`; avisa `finance`+`admin`), `report_assembly`, `report_publish` (exige parecer; com `official_docs` publica dois atos no acervo via `publicarAto`), `file` (anexo em base64, ≤ 9 MB). Período com prestação enviada recusa lançar e estornar. Régua em `federationAccountsPolicy.js` (paridade com `domain/accounts.js`); `despesasDerivadas()` é o ponto de junção da arbitragem. Audita `federation_budget_*`, `federation_ledger_*`, `federation_account_*` | `finance`/`admin` preparam; `fiscal`/`admin` dão o parecer; todos os três leem |
| `federationCommentsList` (PR 10, sem login) | `list`: os comentários de um documento publicado ou evento, conferindo a leitura do alvo com a régua da regra (público / filiado ativo e equipe / equipe); ocultos só para a moderação e o autor; nunca devolve uid (só nome e "é meu") | aberta; o que volta depende de quem lê |
| `federationReferees` (arbitragem, `functions/federationReferees.js`) | módulo `referees` (`docs/50` §22). Equipe: `roster_add`/`roster_update`/`roster_remove` (quadro por nível; pela pessoa ou pela credencial; notas em `private/staff`), `assign` (até 20 por vez; alertas — indisponível, outra escala no dia, inscrito como atleta, nível abaixo do mínimo — não bloqueiam; fora do quadro, inativo, função errada e duplicado bloqueiam), `reassign`, `cancel` (motivo), `close_event` (falta × atuou; sem resposta é cancelada), `evaluate` (5 critérios 1–5; também o AVALIADOR escalado, só na equipe do próprio evento), `mark_paid` (lote, `paid: false` desfaz), `rules` (`federations.referee_rules`, com `credential_policy` e `promotion`; refaz a cópia em cada cadastro), `promotion_decline` (motivo; vai para `level_history`); troca de nível em `roster_update` grava `level_since`/`level_history` e avisa. Árbitro: `respond` (aceitar/recusar com conflito declarado; credencial vencida com bloqueio recusa), `report` (súmula), `self` (disponibilidade + quadro público), `crew` (só com `crew_visible`), `evaluator_crew` (avaliador: quem atuou no evento), `promotion_request` (requisitos cumpridos, um pedido por vez). `assign`/`reassign` recusam credencial vencida quando a regra bloqueia (`docs/50` §40). Régua em `federationRefereesPolicy.js` com paridade contra `domain/referees.js`. Avisa e audita `federation_referee_*` | equipe com `courses`/`admin`; o árbitro só nas próprias escalas |
| `federationRegularity` (regularidade do filiado, `functions/federationRegularity.js`, `docs/50` §30) | `level_set` (nível oficial com motivo e histórico; avisa o atleta/responsável), `level_review` (o dono pede, um por vez; avisa `competitions`/`members`), `level_review_decide` (aceitar = definir o nível; recusar com motivo), `consents` (o dono; só o que mudou entra no registro), `incident_create` (módulo `insurance`; o dono ou a equipe; guarda `insured` e a cópia da apólice; avisa o outro lado), `incident_update` (andamento; `claim` exige número do sinistro). Régua em `federationRegularityPolicy.js` com paridade contra `domain/regularity.js`. Audita `federation_level_*`, `federation_consents_update`, `federation_incident_*` | nível: `members`/`competitions`; revisão e autorizações: o dono da filiação (pessoa, responsável ou gestor da entidade); ocorrência: o dono ou `members`/`competitions` |
| `federationCompetition` (competições, `functions/federationCompetitions.js`, `docs/50` §31) | `checklist` e `report` (o diretor, quem organiza ou `competitions`/`admin`; o relatório só a partir do início do torneio, com descrição obrigatória de lesões e reclamações; a primeira entrega avisa competições), `final_send` (`competitions`/`admin`, torneio chancelado por esta federação: convida os primeiros de cada categoria de `federation_rankings/{fed}_{ano}` que ainda não foram convidados e guarda as opções em `report.final`), `final_answer` (o próprio atleta, dentro do prazo; recusar chama o próximo), `final_cancel` (equipe, com motivo; chama o próximo). Régua em `federationCompetitionsPolicy.js`, paridade com `domain/competitions.js` | conta logada; a ação confere quem |
| `federationCoaching` (licença de professor e proteção de menores, `functions/federationCoaching.js`, `docs/50` §33) | Licença (módulo `coach_licenses`): `me` (requisitos de cada nível e a situação), `license_apply` (pedir ou renovar), `license_prefs` (o selo aparece) — o próprio professor; `license_rules`, `license_check`, `license_list`, `license_grant` (falta de credencial/horas só com dispensa e motivo; proteção de menores nunca; nunca a própria), `license_decline`, `license_suspend`, `license_reinstate`, `license_revoke` — `courses`/`admin`. Proteção (módulo `safeguarding`): `sg_submit` (a pessoa, arquivo da própria pasta); `sg_rules`, `sg_verify` (apaga o arquivo do Storage na decisão), `sg_revoke`, `sg_overview`, `sg_file` (auditado em `federation_safeguarding_file_view`) — só `safeguarding`. Recalcula o selo (`federation_coach_badges`) e o "em dia" (`refreshClearance`). `clearanceBlocker` é usado por `federationReferees` (escala) e `federationCompetitions` (chancela com diretor); `federationCourses` chama `refreshClearance` ao aprovar curso de proteção. Régua em `federationCoachingPolicy.js`, paridade com `domain/coachLicenses.js` e `safeguarding.js` | conta logada; a ação confere quem |
| `federationMinorReportNotify` (`onDocumentCreated federation_reports/{id}`, `functions/federationCoaching.js`) | Denúncia `kind: 'minor_protection'` nova avisa na hora quem tem a permissão `safeguarding` (sem o conteúdo); as demais saem sem ler nada | gatilho |
| `federationInstitutional` (certidões e Lei de Incentivo, `functions/federationInstitutional.js`, `docs/50` §37) | Certidões (financeiro/admin): `cert_save` (cria ou edita; o arquivo da pasta de quem envia é movido para `federacao-certidoes/{fed}/{id}/`), `cert_file` (abre o arquivo para financeiro, admin e fiscal), `cert_delete` (só `admin`, motivo). Projetos: `project_save`, `project_receive` (aporte), `project_void` (estorno, motivo), `project_status` (uma etapa por vez; voltar/cancelar com motivo; prestação com data e protocolo; encerramento com resultado), `project_delete` (só `admin`, sem aporte). Aporte e estorno recusados em período com prestação enviada. Itens derivados das contas: `receitas`, lido por `federationAccounts` | callable |
| `federationDevelopment` (embaixadores e selo de clube, `functions/federationDevelopment.js`, `docs/50` §38) | Embaixadores: `amb_apply` (filiado em dia, aceita o código), `amb_withdraw`, `amb_accept` (código novo), `amb_report`; equipe (`members`/`admin`): `amb_appoint` (confere filiação e proteção de menores; ninguém se nomeia), `amb_update`, `amb_reject`/`amb_end` (motivo). Cada mudança refaz `federations.ambassadors_public`. Selo: `seal_apply`/`seal_withdraw` (quem gere a organização filiada, com evidências), `seal_recheck`, `seal_grant` (critérios obrigatórios; copia para `federation_affiliations.seal`), `seal_reject`, `seal_revoke` (motivo), `seal_file` (equipe, auditado, ou quem gere a organização). Quem gere a organização não decide o próprio selo | callable |
| `federationHosting` (edital de sede e Copa das Federações, `functions/federationHosting.js`, `docs/50` §39) | Edital (`competitions`/`admin`, módulo `host_bids`): `bid_save`/`bid_delete` (só rascunho), `bid_publish` (avisa os gestores dos clubes e arenas filiados; na confederação, as estaduais da rede), `bid_extend` (só para frente, motivo, avisa quem se candidatou), `bid_shortlist` (avisa os dois lados), `bid_review`, `bid_score` (0–10 por critério; quem gere a organização não avalia a dela), `bid_result` (toda proposta com nota; fora da maior nota exige justificativa publicada), `bid_cancel` (motivo). Candidatura (quem gere o clube/arena filiado): `entry_intent`, `entry_proposal` (até 6 arquivos da própria pasta), `entry_withdraw`, `entry_file` (equipe, auditado, ou quem gere a organização). Copa (`federation_cup`, só confederação): `cup_save`/`cup_delete`, `cup_publish` (avisa as estaduais), `cup_extend`, `cup_close`, `cup_cancel` (motivo, avisa federações e atletas aprovados), `team_approve`/`team_return` (refaz `teams_public`, sem uid). Estadual: `team_save` (só filiados em dia da própria), `team_submit`, `team_withdraw` | callable |
| `federationPayments` (Pix com baixa automática, `functions/federationPayments.js`, `docs/50` §43) | Quem paga: `pix` (gera ou reaproveita — mais de 10 min de validade — o Pix no provedor, grava `federation_charges.gateway`; sem chave, sem CPF no Asaas ou provedor fora: `{ mode: 'static' }`) e `check` (confere no provedor e dá a baixa; também o financeiro). Financeiro ou admin: `gateway_status` (só o fim da chave), `gateway_save` (confere a chave no provedor antes de gravar `federation_secrets/{fed}` e o sinal `federations.payment_gateway`; no Asaas cadastra o webhook pela API) e `gateway_off` (apaga a chave). A baixa reaproveita `federations.fecharCobranca`, extraída de `chargeConfirm`. |
| `federationWallet` (carteirinha no Apple/Google Wallet, `functions/federationWallet.js`, `docs/50` §44) | Titular ou responsável: `links` (o link "Salvar no Google Wallet" com o objeto num JWT RS256 e o de baixar o `.pkpass`; nulos sem credencial ou sem código de carteirinha; marca `wallet_google`). Admin da plataforma: `config_status` (só emissor e Pass Type ID) e `config_save` (`google`/`apple` conferidos antes de gravar `platform_secrets/wallet`; `google_off`/`apple_off` apagam). |
| `federationInsurance` (termo e certificado do seguro, `functions/federationInsurance.js`, `docs/50` §42) | Módulo `insurance`. `term_accept` (titular ou responsável; a versão tem de ser a do texto em vigor). Quem gere o clube/arena filiado: `cert_request` (evento, local, datas até 31 dias, participantes) e `cert_withdraw`. Equipe `members`/`admin`, nunca quem gere a organização: `cert_issue` (só com a apólice cobrindo as datas; grava o código e `federation_card_index` `kind: 'insurance_certificate'`), `cert_decline` e `cert_cancel` (com motivo). `federationMembership` (`request`/`renew`) exige `insuranceTermVersion` quando o termo vale; `federationVerify` responde o certificado. Regra `federation_insurance_certificates` `write: if false`. |
| `federationAdapted` (pickleball adaptado, `functions/federationAdapted.js`, `docs/50` §41) | Módulo `adapted`. Equipe `competitions`/`admin`: `classes_save` (categorias em `federations.adapted_classes`), `decide` (classificar com revisão opcional ou recusar com motivo; quem pediu não decide; classificar troca o laudo e apaga o antigo), `revoke` (motivo; apaga o laudo). Filiado em dia: `request` (um pedido por vez; move o laudo de `federacao/{uid}/` para `federacao-laudos/{uid}/`, PDF/imagem até 5 MB) e `withdraw`. `report_file` (o próprio atleta ou a equipe; abertura da equipe auditada). `check` (sem `contexto`: criador do torneio, `tournament_admins` ou a comissão; devolve só a situação de cada inscrito da modalidade adaptada, nunca o laudo). Bucket injetado, 120 s, 512 MiB. Regra `federation_adapted_classifications` `write: if false`. |
| `federationIntegrity` (jogo limpo, `functions/federationIntegrity.js`, `docs/50` §36) | Equipamentos homologados (módulo `equipment`; competições/admin): `equipment_save` (cria com a situação inicial, ou edita só marca, modelo, referência, ensaio e observações), `equipment_status` (homologado/reprovado/descertificado com data e motivo público, no histórico), `equipment_delete` (só admin). Régua copiada em `federationIntegrityPolicy.js` (paridade com `domain/integrity.js`). A antidopagem não passa aqui: é campo da federação gravado pelo admin | callable |
| `federationNational` (camada nacional, `functions/federationNational.js`, `docs/50` §35) | Vínculo (só `admin` de cada lado): `link_request` (a estadual), `link_invite` (a confederação), `link_accept`, `link_reject`, `link_cancel`, `link_leave`/`link_remove` (motivo) — aprovado, grava o espelho `federations.national_body` e refaz o ranking nacional dos anos abertos. `config_save` (regras da rede, só `admin` da confederação). Anuidade (financeiro/admin): `dues_issue` (o ano anterior, atual ou próximo; uma por filiada, com a contagem de filiados do dia), `dues_declare` (a estadual), `dues_confirm` (data até hoje), `dues_reopen`/`dues_waive` (motivo) — período com prestação enviada fechado nas duas. Ranking nacional: `recomputeNational` (chamado por `federationRanking` ao somar o ano). Itens derivados das contas: `contas`, lido por `federationAccounts` | callable |
| `federationSplit` (cobrança dividida, `functions/federationSplit.js`, `docs/50` §46) | Financeiro ou admin da federação que recebeu: `pay` ("Repassado" na data; destino confederação avisa o financeiro e o admin dela) e `reopen` (motivo). Período com prestação de contas enviada, de quem repassa ou da confederação, recusa. Itens derivados das contas: `contas` (despesa de quem repassou, receita da confederação), lido por `federationAccounts` | callable |
| `federationManagement` (contratos de patrocínio e patrimônio, `functions/federationManagement.js`, `docs/50` §34) | Contratos (módulo `sponsors`; financeiro/admin): `contract_save` (parcela recebida não muda nem some), `contract_receive` (data até hoje; período com prestação enviada fechado), `contract_unreceive` (motivo), `contract_deliver` (contrapartida, com `undo`), `contract_cancel` (só admin; `remove` só sem parcela recebida). Patrimônio (módulo `assets`; financeiro/competições/admin): `asset_save` (quantidade nunca abaixo do emprestado), `asset_loan` (para clube/arena/evento por nome, nunca uid), `asset_return` (data e estado; danificado marca o bem), `asset_retire` (baixa com motivo, `undo`, `remove` só admin e nunca emprestado). Receitas derivadas para as contas: `receitas` (parcelas recebidas), lidas por `federationAccounts` | callable |
| `federationSelection` (seleção e editais, `functions/federationSelection.js`, `docs/50` §32) | Convocação (módulo `selection`; `competitions`/`admin`): `callup_save` (rascunho; publicada, a regra não muda), `callup_publish` (pelo ranking, convida os primeiros de cada categoria de `federation_rankings/{fed}_{ano}`), `callup_add` (a dedo, depois de publicada), `callup_member_update` (documentos conferidos, anotação), `callup_cancel_member` (com motivo; chama o próximo), `callup_close` e `callup_cancel` (o rascunho é apagado). `callup_costs`: competições edita os custos, só o financeiro marca `paid_at`. `callup_answer`: o próprio convocado, no prazo, com o tamanho do uniforme quando pedido; recusar chama o próximo. Edital (módulo `grants`): `grant_save`, `grant_publish` (com o acervo ligado vira ato numerado), `grant_decide`, `grant_result`, `grant_appeal_decide`, `grant_finalize`, `grant_cancel` (competições/admin), `grant_pay` (financeiro/admin; `undo` desfaz), `grant_apply`, `grant_withdraw`, `grant_appeal` (a própria pessoa; só filiado em dia com `members_only`; arquivo só da própria pasta). Régua em `federationSelectionPolicy.js`, paridade com `domain/selection.js`. O arquivo da inscrição sai por `federationDocument` com `applicationId` (auditado em `federation_grant_file_view`) | conta logada; a ação confere quem |
| `federationRefereesPublic` (arbitragem, sem login) | o quadro público (ativos com `public_listing`: nome, nível, cidade, foto) e quem apita os eventos públicos (só `confirmed`, nome e função, a partir de 30 dias atrás; com `tournamentId`, só aquele torneio chancelado e público). Nunca valor, nota, conflito, disponibilidade nem uid; federação oculta só para equipe e filiado ativo | qualquer um |
| `federationElections` (módulo `elections`, `functions/federationElections.js`) | eleições: `preview` (colégio de hoje com pesos, 1/3 dos atletas, 1:6), `create`/`update` (rascunho; publicado muda só calendário e colégio, com motivo), `commission`, `publish` (edital no acervo via `publicarAtoDeTexto`; avisa os filiados), `cancel`; `candidacy_info`/`candidacy_submit`/`candidacy_withdraw`, `endorse` (transação, um por cargo), `challenge`/`defend`/`judge` (julga só depois da defesa ou do prazo); `open_voting` (congela o colégio em `federation_election_voters`), `vote` (cédula SEM uid, id aleatório, na MESMA transação que marca o eleitor; voto duplo recusado; auditoria só com federação e eleição), `close_voting`, `count` (prévia), `record_presential` (uma vez; totais por cargo fecham com o peso), `publish_result` (ata no acervo; opcional levar os eleitos à governança), `apply_governance`. Régua em `federationElectionsPolicy.js` (paridade com `domain/elections.js`). Avisos em lote | admin cria, publica, cancela e aplica a governança; a comissão eleitoral conduz (sem comissão, o admin); o filiado ativo registra chapa, apoia, impugna e vota |
| `federationAdminAccess` (PR 7) | `grant` (categoria, motivo ≥ 20 letras, 1/2/4/8 h, referência): grava PRIMEIRO `admin_access_logs` (`federation_access`) e depois `federation_admin_grants`; `end` registra `federation_access_end` e apaga | admin da plataforma |
| `federationNews` (PR 4, `functions/federationNews.js`) | `notify`: notícia **publicada** e ainda não avisada, de federação com o módulo `news` → um aviso por conta entre as filiações `active` (o dependente avisa o responsável), lotes de 400, link `/federacoes/{id}?noticia={id}`; grava `notified_at`/`notified_count`/`notified_by` (a regra recusa o cliente nesses campos) e audita `federation_news_notify`. Segunda chamada ⇒ `failed-precondition` | permissão `comms` ou `admin` da federação |

`federationChargeConfirm` (PR 3): a `origin` decide o efeito da confirmação —
`membership|renewal` ativa/renova, `course` confirma a inscrição, `fine` quita a
sanção; o pagador pode ser o **responsável** do dependente. Cobrança de curso
de quem não é filiado não tem `member_id`, e confirmar/cancelar funciona sem
ele; quitar filiação sem `member_id` é `failed-precondition`.

**Agendada**: `federationNewsPublish` (2026-10-22) — a cada 15 minutos,
`federationNews.publishDue`: as notícias `status == 'scheduled'` (uma
igualdade, zero índice) com `publish_at_ms` vencido viram `published`, com
`published_at` na data de Brasília da hora marcada; com `notify_on_publish` o
aviso de `notify` sai junto (uma vez, `notified_by: 'system'`). Federação sem
o módulo `news` ou com a flag desligada: nada muda. Audita
`federation_news_scheduled_publish`.

**Agendada**: `federationMembershipSweep` — todo dia às 06:00 (Brasília),
quatro varreduras independentes (`Promise.allSettled`: uma falhando não derruba
as outras, e o erro vai para o log): `federations.sweep` — `active` →
`expired` quando a validade já PASSOU (`daysLeft < 0`); avisos 30, 7 e 1 dia
antes e "vence hoje" (uma vez cada, em `expiry_notified`); lembrete da
cobrança ainda `open` no vencimento e 7 dias depois, a `payer_uid` (uma vez
cada, em `overdue_notified`); recontagem de `member_count`; `federationTransfers.sweep` (PR 3) — libera as
transferências de federação sem resposta até `deadline` (`auto_released:
true`, avisa os dois lados) e homologa as que passaram do prazo da confederação (`auto_homologated`, Bloco 6); e `federationDiscipline.sweep` — aplica na data a
suspensão gravada com início FUTURO (`applied_at_ms` nulo). O FIM da
suspensão não passa pela varredura: termina na data gravada, que a regra
compara com `request.time`; suspensões sobrepostas valem até a mais longa
(`recalcularSuspensao`). `federationStaff.sweep` (PR 7) — avisa 30, 7 e 1 dia antes do fim do mandato (pessoa e admins master, uma vez cada em `term_warned`); vencido, tira da equipe e avisa, salvo o último admin master (fica, um aviso só em `term_held_notified`). `federationRegularity.sweep` (`docs/50` §30) — documento aceito com `valid_until` nos próximos 30 dias avisa quem enviou aos 30 e 7 dias e no dia (uma vez cada, em `expiry_notified`); o vencido nos últimos 7 dias ganha `expired_applied` e refaz `docs_state`/`docs_block` da filiação. O gatilho `federationDocumentsOnWrite` (`onDocumentWritten federation_documents_submitted/{docId}`) refaz o mesmo resumo a cada envio, aceite, recusa ou exclusão, e só grava se mudou. `federationSelection.sweep` (`docs/50` §32) — convite de convocação sem resposta no prazo vira `expired`, o próximo do ranking é chamado e a lista pública é refeita; edital aberto com `closes_at` vencido passa a `review` (avisa competições); resultado com o prazo de recurso vencido e nenhum recurso pendente vira `final`. `federationCompetitions.sweep` (`docs/50` §31.5) — convite da final sem resposta no prazo vira `expired` e o próximo do ranking é chamado, até o torneio começar. O gatilho `federationSanctionSync` (`onDocumentWritten tournaments/{tournamentId}`; torneio sem federação sai sem ler nada) confere o pedido de chancela NOVO uma vez (antecedência, diretor credenciado, taxa da categoria → cobrança `origin: 'sanction'`, ou recusa com o motivo), cancela a taxa aberta do pedido retirado/recusado e, na aprovação, abre `federation_tournament_reports/{id}` e avisa o diretor. `federationChargeConfirm` com `origin: 'sanction'` grava `fee_paid_at_ms`/`fee_cancelled_at_ms` no torneio e avisa competições. `federationCoaching.sweep` (`docs/50` §33) — licença ativa que vence em 30 dias avisa o professor (uma vez, `expiry_warned`); vencida, avisa e tira o selo do perfil; certidão conferida que vence em 30 dias avisa a pessoa, e o "em dia" vencido é recalculado (`refreshClearance`). `federationReferees.sweep` (arbitragem) — avisa o convocado que ainda não respondeu na véspera do prazo (`respond_by` = amanhã), uma vez (`reminded`); com a credencial exigida, avisa quem está para vencer uma vez por validade (`cred_warned_for`) e, com `block_and_release`, cancela as escalas futuras em aberto de quem venceu e avisa o árbitro e a equipe (`cred_released_for`, `docs/50` §40). `federationManagement.sweep` (`docs/50` §34) — contrato ativo: fim da vigência a 30 dias avisa admin e financeiro, parcela vencida sem receber avisa o financeiro, contrapartida atrasada avisa a administração (uma vez cada, em `warned`); bem ativo com empréstimo vencido avisa quem emprestou (ou a administração), uma vez por data (`warned_for`). `federationNational.sweep` (`docs/50` §35) — anuidade da rede em aberto e vencida avisa o financeiro e a administração da estadual, uma vez por vencimento (`warned_for`). `federationInstitutional.sweep` (`docs/50` §37) — certidão atual que vence avisa admin e financeiro aos 30, 7 e 1 dia e no dia (uma vez cada, `warned_steps`); projeto em captação avisa 30 dias antes do fim, uma vez por data (`warned_capture_for`). `federationDevelopment.sweep` (`docs/50` §38) — embaixador com `term_until` vencido é encerrado e avisado (refaz a lista pública); relatório vencido avisa o embaixador uma vez por vencimento (`warned_for`); selo concedido (ou em renovação) a 30 dias do fim avisa quem pediu, uma vez por validade (`warned_until`). `federationHosting.sweep` (`docs/50` §39) — edital com o prazo das cartas vencido avisa a equipe uma vez (`warned_intent`); com o prazo das propostas vencido passa a `review` e avisa a equipe; Copa aberta com `entries_until` vencido passa a `closed`. `federationAdapted.sweep` (`docs/50` §41) — classificação com `valid_until` nos próximos 30 dias avisa o atleta uma vez por data (`warned_for`); vencida, avisa uma vez (`expired_notified_for`).

Toda ação grava `audit_logs` (`federation_*`) e avisa por `notifications`
(`type: 'federation'`, `origin: 'server'`, `essential: true`, textos por
`tx()` → `functions/i18n/avisos.json`). Testes: `functions/federations.test.js`
(ciclo com banco falso), `functions/federationPr3.test.js` (transferência,
curso, disciplina, importação, documento, dependente, cobrança por origem,
suspensões sobrepostas e futuras, cobrança sem filiação), `federationPr4.test.js`
e `tests/rules/federation.rules.test.js` + `federationPr2/3/4.rules.test.js` +
`federationRevisao.rules.test.js` (emulador). O banco falso dos testes
(`tests/fakes/fakeFirestore.cjs`) recusa leitura depois de escrita dentro de
`runTransaction`, como o Admin SDK — leia tudo antes de escrever.

**Gatilhos do ranking oficial** (`functions/federationRanking.js`, PR 2):

| Função | Gatilho | Faz |
|---|---|---|
| `federationRankingRecompute` | `onDocumentWritten federation_results/{resultId}` | `onResultWritten`: temporada fechada ⇒ nada. Senão lê `federations/{fed}.ranking_config`, os `federation_points` do resultado (`result_id`) e as filiações de quem está nele (`federation_members/{fed}_{uid}`, para `members_only`: federada ativa na data do torneio); `ledgerDiff` decide quem é lançado, quem fica como está, quem é refeito (com `previous`) e quem é cancelado (com o motivo); grava em lotes de 400 e soma `federation_rankings/{fed}_{temporada}` (`recomputeSeason`, a partir dos lançamentos; antes, lança uma vez o resultado `sent` da temporada que ainda não tem lançamento — os enviados antes do livro de pontos). |
| `federationRankingConfig` | `onDocumentWritten federations/{fedId}` | Só quando `ranking_config` mudou (comparação por JSON): reaplica a soma (o `best_n`) só aos anos **abertos** (`openSeasons`); não reescreve lançamento nem ano fechado. |
| `federationRankingRolling` | agendada (aposentada) | Função vazia: o ranking corrido (PR #308) foi desfeito em 2026-10-22. Fica publicada porque o deploy por nome não apaga; remover com `firebase functions:delete federationRankingRolling --region southamerica-east1`. |

Categorias de torneio (2026-10-22): com `ranking_config.tiers[]` próprias, cada
resultado pontua pela tabela da categoria (`result.tier` = o `id` dela,
multiplicador 1) e o lançamento leva a cópia `tier_code`/`tier_group`/`tier_name`;
sem categorias próprias, as três padrão são derivadas como antes. A
normalização é idempotente (categoria marcada `legacy` é descartada ao reler).

A conta (`awardPoints`, `aggregateSeason`, `ledgerDiff`, `seasonClosed`,
`normalizeRankingConfig`) é
**cópia** de `src/modules/federations/domain/officialRanking.js`, com paridade
em `functions/federationRanking.parity.test.js`; o documento gravado corta os
`results` de cada linha em 12. `federation_points` e `federation_rankings` são
`allow write: if false`: o navegador só lê. O ano fecha em 01/02 do ano
seguinte (00:00 de Brasília), derivado da data — nenhuma tarefa agendada. Não
avisa ninguém e não grava auditoria (é derivado).

## 8b. Associação de clubes (flag `club_association`)

Lógica em `functions/clubAssociation.js` (testes em `clubAssociation.test.js`);
as três funções usam o mesmo contexto e a mesma conta de permissões da
federação. Doc: [`52-CLUBE-ASSOCIACAO.md`](./52-CLUBE-ASSOCIACAO.md).

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `clubAssociation` | callable | ações `request`, `declare`, `charge_confirm`, `grant`, `adopt`, `approve`, `reject`, `renew`, `cancel`, `leave`, `suspend`, `reinstate`, `import` (lista de sócios, até 100 por chamada; grava o lote em `/imports`); única escrita em `club_x/{clube}/aff`, `/charges` e `/imports` e em `club_card_index` | telas da página do clube e da Central |
| `clubStaff` | callable | a diretoria (`functions/clubStaff.js`, régua em `clubStaffPolicy.js` com paridade): `role_save`, `role_delete` (só o cargo master), `appoint`, `extend` (com motivo), `remove`; única escrita em `club_x/{clube}/staff` e `/roles`; só nomeia quem é membro do clube | aba Diretoria da Central |
| `clubMine` | callable | o que os clubes-associação guardam da **própria** pessoa (`functions/clubMine.js`, sem escrita, sempre pelo uid de quem chama): `pending` (clubes de que é membro: filiação, cobranças, sanções, convocações, eleições) alimenta o "Precisa de você" da Minha área; `export` (todos os clubes com associação, inclusive onde já saiu, mais cargo, manifestações, proteção de menores, chapas e apoios) alimenta a exportação de dados; nota interna, código da carteirinha e recibo da votação não saem; clube que falhou vai em `incomplete` | Minha área → Clubes; Configurações → exportar meus dados |
| `clubContent` | callable | vantagens e comunicados do clube (`functions/clubContent.js`): `benefits` devolve ao associado **em dia** as vantagens do plano dele com o "como usar" e o código (lidos de `bsec`); `news_notify` (permissão `comms`) avisa os associados em dia do comunicado publicado, em lotes de 400, uma vez só (`notified_at`) | aba Vantagens da página do clube; aba Comunicados da Central |
| `clubAccounts` | callable | as contas do clube (`functions/clubAccounts.js`, a conta é a da federação — `federationAccountsPolicy.js`): `budget_save/submit/approve/publish`, `entry_add/import/void`, `report_open/save/submit`, `opinion` (conselho fiscal), `report_assembly`, `report_publish`, `file` (anexo `clube-contas/{uid}/` → `clube-contas-oficial/`); única escrita em `club_x/{clube}/budgets`, `/ledger` e `/reports`; avisa o conselho fiscal (envio) e o financeiro (parecer) | Central do clube → Contas |
| `clubDocs` | callable | os documentos oficiais do clube (`functions/clubDocs.js`, política em `clubDocsPolicy.js` com paridade; reaproveita `federationAcervoPolicy.js`): `save`, `delete` (só rascunho), `publish` (numera o ato numa transação em `club_x/{clube}/seq/docs`, copia o arquivo para `clube-acervo-oficial/` e calcula o SHA-256), `rectify` (motivo ≥ 10; versão anterior em `versions[]`), `visibility` (gira os links), `withdraw` (só admin, motivo ≥ 20), `notify` (associados em dia, uma vez por versão — `notified_version`), `file` (≤ 9 MB); única escrita em `club_x/{clube}/docs` e `/seq` | aba Documentos da Central; páginas do clube |
| `clubAgenda` (Bloco D2b) | callable | a agenda oficial do clube (`functions/clubAgenda.js`; reaproveita `federationAgendaPolicy.js`, e a régua "quem marca o quê" tem cópia no cliente com paridade em `clubAgenda.parity.test.js`): `save` (marca ou edita; evento já divulgado muda de data só como remarcação, com motivo ≥ 10 e `history[]` de até 20), `convene` e `record` (assembleia/reunião, Bloco F1: pauta, edital e ata do acervo do clube, quórum; régua `federationMeetingPolicy.js`; mudar a convocação ou corrigir o resultado divulgado pede motivo), `postpone`, `cancel`, `delete` (só o que só a equipe viu); `docs`/admin em qualquer tipo, `sports` só na agenda esportiva; avisa os associados em dia (link `/clubes/{id}?tab=agenda&evento={id}`); única escrita em `club_x/{clube}/events`; o ICS público do clube sai por `federationAgendaFeed` (`/api/agenda/clube/{clubId}.ics`, só `pub`, clube com a associação aberta) | aba Agenda da Central; páginas do clube |
| `clubDiscipline` (Bloco E1) | callable | a disciplina e a ouvidoria do clube (`functions/clubDiscipline.js`; reaproveita `novaCobranca`/`encerrar`/`novoCodigo` de `clubAssociation.js` e a suspensão de `membershipState`): `apply` (advertência, suspensão, multa — cobrança `origin: 'fine'` que não renova a filiação — e exclusão, que mantém a pessoa no clube; motivo ≥ 10, alvo com filiação viva, ninguém sanciona a si mesmo), `appeal` (a própria pessoa, uma vez, ≥ 20), `decide_appeal` (manter/anular; anular desfaz o efeito e devolve a filiação com código novo), `end`, `report` (qualquer conta, associação aberta; anônima grava `reporter_uid: null`; o id é o protocolo de 10 caracteres maiúsculos), `report_status` (só o estado; inexistente e alheia = `not-found`) e `report_update` (`discipline`); única escrita em `club_x/{clube}/cases` e `ombud`; avisa com `origin: 'server'` e link sem `#` | aba Disciplina da Central; Minha associação; ouvidoria na página do clube |
| `clubManagement` (Bloco E2a) | callable | o patrimônio do clube (`functions/clubManagement.js`; régua de `federationManagementPolicy.js`, a mesma da federação): `asset_save` (cadastra/edita; quantidade não fica abaixo do emprestado), `asset_loan` (não passa do disponível; saída não pode ser no futuro), `asset_return` (devolução com data e estado; danificado marca o bem), `asset_retire` (baixa com motivo, reativar, apagar só pela administração e só o que nunca foi emprestado); única escrita em `club_x/{clube}/assets`; a varredura diária da associação (`clubAssociationSweep`) avisa o empréstimo atrasado uma vez só | aba Patrimônio da Central; Hoje |
| `clubSelection` (Bloco E3a) | callable | a seleção do clube (`functions/clubSelection.js`; régua em `clubSelectionPolicy.js`): a diretoria esportiva (`list`, `members`, `save`, `publish`, `close`, `cancel`, `add`, `remove`, `member_update`) e o associado (`mine`, `answer`); únicas escritas em `club_x/{clube}/callups` e `callup_members`. A trava de proteção usa `situacao` do `clubSafeguarding` e o responsável do menor (`minors`). A varredura diária (`clubAssociationSweep`) vence convites com prazo passado e fecha a convocação cuja data já passou | aba Seleção da Central; Minha filiação; página do clube |
| `clubElections` (Bloco F2) | callable | as eleições do clube (`functions/clubElections.js`; régua da federação em `federationElectionsPolicy.js` + `clubElectionsPolicy.js` para o colégio de um associado, um voto e os textos): a administração (`create`, `update`, `commission`, `publish`, `cancel`, `judge`, `open_voting`, `close_voting`, `count`, `record_presential`, `publish_result`, `apply_governance`), o associado (`overview`, `candidacy_*`, `endorse`, `challenge`, `defend`, `vote`) e `preview`; únicas escritas em `club_x/{clube}/{elections,candidacies,voters,endorsements}` e `club_ballots` (cédula sem uid). Edital e ata vão ao acervo (`clubDocs`) e a posse dá o cargo por `clubStaff` | aba Eleições da Central e da página do clube |
| `clubSafeguarding` (Bloco E2b) | callable | a proteção de menores do clube (`functions/clubSafeguarding.js`; régua em `clubSafeguardingPolicy.js` sobre `federationCoachingPolicy.js`): a pessoa (`me`, `pledge`, `sg_submit` com o arquivo já enviado a `clube-protecao/{uid}/`, `guardian_save`, `sg_file` só do próprio), a disciplina/administração (`sg_overview`, `sg_verify` — apaga o arquivo e não confere a própria —, `sg_revoke`, `sg_designate`, `sg_rules`, `sg_file` de outro, `minors_overview`); únicas escritas em `club_x/{clube}/safeguard` e `minors`. A varredura diária (`clubAssociationSweep`) avisa a certidão vencendo em 30 dias uma vez só, atualiza `cleared_until` e apaga o responsável de quem fez 18 anos | aba Proteção de menores da Central; Minha filiação; Hoje |
| `clubAssociationVerify` | callable, sem login | verificação pública da carteirinha (devolve só nome, clube, plano, número, validade e situação) | `/c/verificar/:codigo` |
| `clubAssociationSweep` | agendada (diária) | marca filiações vencidas e avisa antes/no dia/depois do vencimento; também varre os mandatos (`clubStaff.sweep`: avisa a 30/7/1 dia do fim e desfaz o cargo vencido) | agendador |

A exclusão de conta (`functions/accountDeletion.js`) cobre as coleções da
camada (`club_x`, `club_card_index`).

## 8c. Ligas (flags `leagues_*`)

Lógica em `functions/leagues.js` (testes em `leagues.test.js`), régua do domínio
copiada em `functions/leaguePolicy.js`. Doc: [`57-LIGAS.md`](./57-LIGAS.md).

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `leagues` | callable | a ÚNICA escrita de `leagues/**`: `create` (confere a flag do grupo e se a pessoa responde pelo organizador; descrição em Markdown cortada em 5.000), `update`, `status`, `division_save`, `division_remove`, `register` (janela, vaga, faixa de DUPR e categoria pelo perfil; equipe com `teammateUids` e a montagem do formato; avisa a dupla/equipe), `withdraw`, `entry_add` (sem conta e por exceção), `schedule` (pontos corridos, método do círculo), `session` (escada: as quadras da próxima sessão com quem veio, régua em `functions/leagueLadder.js` com paridade `leagueLadder.parity.test.js`; avisa os atletas), `result` (até 5 games ou W.O.; equipes: um game por jogo do confronto e o DreamBreaker no empate), `report`/`confirm` (liga flexível: um lado lança, o outro confirma ou contesta com motivo; conferido pelas inscrições do jogo; avisa o outro lado / a organização), `playoff` (a chave pelos `seeds` da tabela e cada fase dos vencedores, régua em `functions/leaguePlayoff.js` com paridade `leaguePlayoff.parity.test.js`; corrigir placar apaga a fase seguinte sem placar; avisa os atletas), `staff` (até 10); auditoria em `audit_logs`. Liga de outro esporte (docs/57 §16): `create` grava `sport` só com a flag `sport_<id>` ligada e recusa o formato de equipes, `dupr_submit` é apagado, `division_save` aceita só `open`/`sport_level` (o pickleball recusa `sport_level`), `register`/`entry_add` levam o nível declarado no esporte (`users.sport_levels`) e `update` não troca o esporte | `/ligas` e `/ligas/:id/gerenciar` |

A exclusão de conta (`coletarLigas`) mantém a liga e os jogos e troca o nome por
"Atleta removido" nas inscrições.

## 8d. Mural do evento (flag `event_wall`)

Lógica em `functions/eventWall.js` (testes em `eventWall.test.js`), régua em
`functions/eventWallPolicy.js` (paridade `eventWall.parity.test.js` com
`src/modules/events/domain/wall.js`). Quem pode o quê em cada evento ou dia de
jogo sai de `functions/eventTargets.js` (`resolveTarget`), a mesma conta que as
próximas ferramentas do evento vão usar. Doc: [`59-EVENTOS.md`](./59-EVENTOS.md) §3.

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `eventWall` | callable | a ÚNICA leitura e escrita de `wall_posts`, `wall_comments` e `walls`: `list` (paginado em memória, fixadas primeiro, sem uid), `post`, `edit`, `remove` (quem organiza: avisa o autor e audita), `like`/`unlike` (transação), `comments`, `comment` (avisa o autor da publicação), `comment_remove`, `pin`, `report` (3 pessoas diferentes ocultam; a 1ª avisa quem organiza), `restore`, `settings` (`enabled`, `post_mode`, `comments`; espelha `wall_on` no evento ou no dia e audita ligar/desligar). O mural nasce desligado: desligado, recusa ver, publicar e comentar a quem não organiza (docs/59 §3); `mine` (exportação de dados, vale com a flag desligada) | aba Mural do evento, cartão Mural do dia de jogo, Configurações → exportar dados |
| `eventWallCleanupClubEvent` | `onDocumentDeleted` `club_events/{eventId}` | apaga o mural do evento (publicações, comentários, ajustes e fotos no Storage) | — |
| `eventWallCleanupGameDay` | `onDocumentDeleted` `game_days/{gameDayId}` | idem para o dia de jogo (o dia de clube usa o mural do evento, então não há o que apagar) | — |

A exclusão de conta (`coletarMural` em `accountDeletion.js`) apaga as
publicações e os comentários da pessoa e tira a curtida e a denúncia dela das
publicações dos outros. Comentário de outra pessoa nunca é apagado por ela.

## 8e. Convite por link do evento (flag `event_invite_links`)

Lógica em `functions/eventInvite.js`, régua em `functions/eventInvitePolicy.js`
(testes e paridade com `src/modules/events/domain/invite.js` em
`eventInvite.test.js`). Quem organiza e quem vê sai de `resolveTarget`
(`functions/eventTargets.js`), como no mural. Doc: [`59-EVENTOS.md`](./59-EVENTOS.md) §4.

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `eventInvite` | callable (só `peek` aceita quem não entrou) | a ÚNICA leitura e escrita de `event_invite_links`: `link_get`, `link_create` (apaga o anterior), `link_revoke` (quem organiza; dia de arena, do jogo aberto e arquivado recusam); `peek` (o mínimo para a página, mesma resposta para todo link inválido; com conta, dá a passagem: quem chegou pelo link passa a ver o evento ou o dia de jogo, esteja ou não na lista — convite `invited` ou `member_uids` + `invited_uids`); `respond` (evento: cria ou troca `event_invites` com `source: 'link'` numa transação, a 1ª resposta "vou"/"talvez" avisa quem organiza; dia de jogo: só "vou", põe a pessoa no dia e avisa quem criou); `date_join` (presença numa data e, com "vou", o dia de jogo dela — também para o convidado de fora do clube na página do evento). Entrar no dia (`noDia`, transação) acrescenta `member_uids` + `invited_uids` e cria o participante. Em dia de outro esporte (`game_days.sport`) o participante nasce sem `play_level`: o nível do cadastro é de pickleball (docs/62 §5D). Auditoria em `audit_logs` | `/convite/evento/:token`, aba Participantes do evento, cartão Convite por link do dia de jogo, datas do evento |

Vagas, acompanhantes e prazo (docs/59 §5) moram em `functions/eventSeats.js`
(régua em `eventSeatsPolicy.js`, paridade em `eventSeats.test.js`):

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `eventInvite` (ações `seats_get`, `seats_save`, `attend`, `attend_for`) | callable | `seats_get`: ajustes, vagas ocupadas, fila e a posição de quem pergunta (quem vê o evento); `seats_save`: quem organiza grava `event_settings` (audita) e a fila anda na hora; `attend`: a resposta de quem já vê o evento, com prazo, acompanhantes e vaga conferidos (a mesma conta do `respond` do link); `attend_for`: quem organiza responde por quem já está na lista (sem prazo, com vaga), grava `answered_by`, avisa a pessoa e audita `event_answer_for` (docs/59 §5.2). Acompanhante com conta: a conta é conferida, o nome vem do cadastro e ela recebe convite (`source: 'party'`) e aviso; e-mail de acompanhante sem conta vai para `event_email_invites` (`syncPartyEmails`), nunca para o convite (docs/59 §5.1). `date_join` recusa quem está na lista de espera. `attend`, `attend_for` e o `respond` do link aceitam `self_cat`: a categoria da pessoa e a de cada acompanhante (`cat`) são conferidas contra as do evento lidas no servidor (`categoriasDoEvento`: as do financeiro, com a flag e "Cobrar" ligados, ou as três padrão), e o tipo e o "joga" saem da categoria; `seats_get` devolve `categories`; o aviso do `attend_for` diz a categoria (docs/59 §5.3) | aba Participantes do evento, página do convite |
| `eventInviteSeats` | `onDocumentWritten` `event_invites/{inviteId}` | quando a escrita mexe nas vagas (entrou, saiu, mudou o grupo) e o evento tem limite, refaz `allocateSeats` e grava só o que mudou (também quando mudam as contas do grupo); avisa quem saiu da fila ou voltou para ela. Convite apagado leva os e-mails de acompanhante dele. Determinística: a própria escrita não a faz mudar de novo. Também (sem flag) dá ao convidado de FORA do clube a leitura dos dias de jogo do evento quando o convite nasce e a tira quando ele é apagado (`functions/eventGuestAccess.js`, docs/59 §4.2) | — |

A gestão do evento de clube (docs/59 §8) mora em `functions/eventManage.js`
(quem organiza continua saindo de `eventTargets.js`, que agora lê a lista):

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `eventManage` | callable | a ÚNICA leitura e escrita de `event_admins`. `role` (sem flag): o papel de quem chama (e, para o convidado de fora do clube, garante a leitura dos dias de jogo do evento — conserta convite antigo sem migração) — `organizer`, `owner`, `treasurer` e, para quem organiza, `admins` com nome e foto; `admins_set` (flag `event_admins`, só o dono): até 10 contas da plataforma (do clube ou não, contando os que esperam cadastro), convite no evento privado e a quem não é do clube, aviso a quem entrou, auditoria `event_admins_set`, e os dias de jogo do evento recebem a lista (`admin_uids` + `event_admin_uids` + `member_uids`). Pessoas de FORA da plataforma (`functions/eventEmailInvites.js`): `admin_email_add`/`admin_email_remove` (só o dono, guarda nome e e-mail em `event_admins.pending`; conta DAQUI com e-mail confirmado vira administrador na hora) e `guest_email_add`/`guest_email_list`/`guest_email_remove` (flag `event_invite_links`, só quem organiza, `event_email_invites`; conta DAQUI vira convite na hora). `role` devolve `pending_admins` e nomeia quem foi chamado pelo e-mail assim que o token chega com `email_verified`. Nenhum e-mail é enviado pela plataforma | página do evento ("Gerir evento"), `V2EventManage` |
| `eventAdminsGameDay` | `onDocumentCreated` `game_days/{gameDayId}` | dia de jogo NOVO de um evento de clube nasce com os administradores do evento e com os convidados de fora do clube (`event_guest_uids`) | — |
| `eventEmailInviteOnUserCreated` | `onDocumentCreated` `users/{uid}` | conta nova com o e-mail de quem foi chamado a um evento de clube: o convidado vira o `event_invites` de sempre (`source: 'email'`) com aviso; o administrador assume se o e-mail do Auth estiver confirmado (senão, convite + aviso "confirme o e-mail e abra Gerir evento"). Conta cujo login é do outro aplicativo (sem `users/{uid}`) conta como "sem conta" | — |
| `eventManage` (jogos, `functions/eventGames.js`) | callable | ação `games_tournament` (docs/59 §12): só quem organiza o evento; com `create` e a flag `event_games`, cria o torneio do evento (`club_event_id`, `origin: 'club_event'`, `club_id` do evento, `registrations_closed`, auditoria `event_tournament_created`); sempre acerta `tournament_admins` (`source: 'club_event'`) com quem organiza o evento. `admins_set` refaz esse acerto. Testes: `eventGames.test.js` | `V2EventManage` (aba Jogos) |
| `eventManage` (planejamento, `functions/eventPlanner.js`) | callable | flag `format_planner`, a ÚNICA leitura e escrita de `event_planner` (docs/61 §12.5): `planner_get`/`planner_save` (só quem organiza; rascunho limpo pelo servidor, com `sport`/`singles` opcionais do esporte do planejamento, docs/62 §5K; respostas preservadas, transação) e `planner_turns`/`planner_turn_set` (quem participa: só a própria resposta, só turno que existe, só com a pergunta ligada). Apagado com o evento (`cleanupPlanner`); exclusão de conta por `patchPlanner` | `EventPlannerDialog`, `EventTurnQuestion` |
| `eventManage` (operação, `functions/eventOps.js`) | callable | flag `event_operations`, só quem organiza, a ÚNICA escrita de `event_ops`: `ops` (presença, tarefas, avisos enviados, lembretes), `checkin` (só quem confirmou), `notice_preview` + `notify` (aviso a um grupo, até 500 caracteres, 10 min entre avisos, `sent_by`, auditoria `event_notice_sent`), `task_add`/`task_toggle`/`task_remove` (transação), `reminders_set` (com `off` opcional: os lembretes desligados um a um, `event_ops.reminders_off`, docs/65 §8.1), `panel_set` (os cartões do Painel e a ordem, `event_ops.panel`; `null` volta ao padrão; auditoria `event_panel_set`, docs/65 §4.4), `tabs_set` (as abas desligadas deste evento, `event_ops.tabs_off`, só as de `OPTIONAL_TABS`; auditoria `event_tabs_set`, docs/65 §7.4), `copy_from` (duplicar: vagas, financeiro, administradores, lembretes, tarefas, o painel e as abas desligadas; com `include` — `team`, `board`, `partners`, `venue` — também a equipe com convite de novo, o quadro com as tarefas abertas, os parceiros como contatos e o local, por `copiarEquipe`/`copiarParceiros`/`copiarLocal`, em lotes de 400 depois do principal, docs/65 §7.1; auditoria `event_duplicated`). Com `kind: 'person_event'` (flag `events_for_all`) as mesmas ações valem no evento de pessoa: respostas lidas de `person_event_people`, lembrete "é amanhã" pelo `starts_ms` (docs/65 §4.3) | `V2EventManage`, `V2PersonEventManage` |
| `eventReminders` | `onSchedule` `20 * * * *` (Brasília) | nos eventos com `reminders_on`: "Amanhã" (data entre 20 h e 28 h), "Responda" (48 h antes do prazo de resposta), "Pagamento" (72 h antes do prazo de pagamento), id determinístico `evr_…`; um evento que falha não segura os outros. Na mesma passada, `eventTeam.dueReminders`: as tarefas do quadro (`event_tasks`, `due ==` amanhã em Brasília, fora de "feito") avisam os responsáveis, id `evt_{tarefa}_{uid}_{prazo}` (docs/65 §4.2) | — |

O financeiro do evento (docs/59 §6) mora em `functions/eventFinance.js`
(régua em `eventFinancePolicy.js`, paridade em `eventFinance.test.js`). Desde
2026-12-16 ele também é a **sacola do torneio** (alvo `tournament`, flag
`tournament_bag`, docs/64): `save` grava `pricing` e o espelho `tournaments.bag`
(e recusa subir a tabela de quem já pagou, por prévia), `refund` registra a
devolução do que foi pago a mais, `cancel` é recusado no torneio e `choose`
nele só escolhe os EXTRAS da própria sacola (`chooseExtras`, docs/64 §7: exige
uma inscrição na sacola; o pagamento cobre primeiro as inscrições), os
lançamentos levam `modality_id` opcional (modalidade deste torneio, conferida;
corrigível em `entry_edit`),
`staff_set` vira só ajuste, `pending` inclui os torneios e as ações de dinheiro
refazem a sacola (`functions/tournamentBag.js`, régua em
`tournamentBagPolicy.js` com paridade em `tournamentBag.test.js`):

| Função | Tipo / gatilho | O que faz | Quem chama |
|---|---|---|---|
| `tournamentBagSync` | `onDocumentWritten` `tournament_registrations/{id}` | refaz a sacola do torneio quando a inscrição muda (situação, atletas, modalidade): confirma a coberta pelo que entrou (`bag_paid_ms`), devolve a pendente a que entrou confirmada sem pagamento, cancela a que passou do máximo por atleta (`bag_over_max`, avisa) e marca `bag_kept` na cancelada depois do prazo de devolução; só com a flag e a sacola ligada no torneio | gatilho |
| `tournamentBagDaily` | agenda diária, 8h (Brasília) | sacola (docs/64 §8a): avisa "hoje é o último dia para pagar" a quem ainda deve sem comprovante, só nos torneios com o prazo HOJE (aviso `bag_lastday_…`, uma vez), e apaga o arquivo do comprovante 90 dias depois do torneio, só nas participações com `proof_files` (o registro fica, `purged_ms`); só com a flag `tournament_bag` | agenda |
| `tournamentBagCleanup` | `onDocumentDeleted` `tournaments/{id}` | apaga a configuração, as sacolas e os lançamentos do torneio (`cleanupFinance`) | gatilho |
| `eventProofCheck` | callable (1 GiB, 120 s) | o robô conferidor de comprovantes (flag `payment_proof_check`, docs/64 §8b): só quem paga, o próprio arquivo da pasta `uploads/{uid}/private/evento/`, com o financeiro ligado (mesmas portas de `eventFinance`). Lê o texto — PDF pela camada de texto (`unpdf`), imagem pelo Tesseract com o modelo português empacotado (`functions/proofText.js`), nada sai da plataforma —, compara com o valor digitado, a chave Pix e o nome de quem recebe e procura o mesmo E2E em `event_dues.e2e_ids` (`functions/proofReader.js`, puro). Guarda a leitura em `event_dues.proof_checks` para o `declare` levar ao comprovante; teto de 30 leituras por participação. Nunca aceita nem recusa | sacola do torneio e financeiro do evento ("Já pagou? Envie o comprovante") |
| `eventFinance` | callable | a ÚNICA leitura e escrita de `event_finance`, `event_dues` e `event_ledger` (flag `event_finance`, exceto `mine`). Contas (docs/59 §7, a régua do lançamento é a da federação, `federationAccountsPolicy.js` com `scope: 'event'`): `entry_add` (receita/despesa, prevista com data futura; anexo só de `evento-contas/{uid}/`, copiado para `evento-contas-oficial/{chave}/`), `entry_void` (estorno com motivo), `entry_edit` (corrige tipo, categoria, data, valor, descrição, contraparte e anexo, com motivo; a versão de antes vai para `edits[]`, estornado e contas fechadas recusam, previsto segue previsto), `entry_settle` (a previsão aconteceu), `file` (o anexo em base64), `split_apply`/`split_clear` (rateio das despesas por peso de categoria, recusa se a base mudou, avisa quem teve o valor mudado), `close`/`reopen_accounts` (só quem organiza; fechadas, as ações que mudam são recusadas; avisa quem pagou quando o resumo é público). Desde a parte 5a (docs/65 §5) a leitura e as contas somam as parcelas dos parceiros (`auto: 'partner'`/`'partner_planned'`, lidas de `event_partners`, nunca gravadas aqui). Apagar o evento ou o dia apaga também os lançamentos e os anexos. `get` (o que quem chama pode ver: a própria participação; a organização e os tesoureiros, a lista e o resumo); `save` (quem organiza: configuração + sinal `finance_on` no evento/dia, audita); `choose` (quem participa monta a própria participação com o preço do momento e diz por quem paga — `people`, docs/59 §6.1; recusa quem já está na participação de outra pessoa e quem já tem a própria, avisa quem foi incluído); `declare` ("Já paguei" com `proofs[]` — um ou mais comprovantes com o valor, só da pasta `uploads/{uid}/private/evento/`, até 5 MB, MD5 nunca usado antes em nenhuma sacola; obrigatório quando `proof_mode: 'required'`; `proof`, o envio antigo de um arquivo, segue aceito; avisa a organização com o link para Inscrições → Comprovante a verificar, docs/64 §8; com a leitura do robô guardada por `eventProofCheck`, cada comprovante leva `check` reavaliado com o valor enviado e o E2E entra em `e2e_ids`, docs/64 §8b); `proof_remove` (quem enviou tira o comprovante ainda não conferido, o arquivo é apagado); `proof_review` (organização e tesoureiros, contas abertas: aceitar vira pagamento Pix com o valor que caiu na conta e `proof_id`; recusar exige motivo; audita e avisa quem pagou); `proof` (o arquivo em base64 para o dono e a organização, com `proofId` para um dos comprovantes; a organização audita); `staff_set` (montar ou corrigir a de alguém, com ou sem conta, ajuste com motivo, as mesmas pessoas e a mesma trava de não pagar duas vezes); `pay` (pagamento inteiro ou em parte, avisa quem pagou); `pay_edit` (corrige valor, forma e observação de um pagamento não estornado, com motivo; o de antes fica no próprio pagamento, a situação é refeita e quem pagou é avisado se o valor mudou); `revert` (estorno com motivo, nunca apaga); `waive`, `cancel`, `reopen` (com motivo, auditados); `mine` (exportação de dados); `pending` (Minha área: o que a pessoa ainda deve e não informou, só nos eventos com o financeiro ligado — uma consulta por `payer_uid` + até 20 alvos) | aba Financeiro do evento, cartão Financeiro do dia de jogo, Configurações (exportar dados), Minha área → "Precisa de você" |

Os gatilhos `eventWallCleanupClubEvent` e `eventWallCleanupGameDay` também
apagam os links do evento ou do dia (`cleanupLinks`), o financeiro
(`cleanupFinance`) e, no evento de clube, os ajustes de vagas
(`cleanupSettings`), os administradores (`cleanupAdmins`) e a operação (`cleanupOps`). A exclusão de conta apaga
os links que a pessoa gerou (`DELETE_BY_QUERY`, `created_by`).

## 8f. Evento de pessoa (flag `events_for_all`)

Lógica em `functions/personEvents.js`, régua dos campos em
`functions/personEventPolicy.js` (paridade com
`src/modules/events/domain/personEvent.js`). As ações entram na função
`eventManage` (prefixo `pe_`); quem vê e quem organiza sai de
`resolveTarget` (`eventTargets.js`, tipo `person_event`; desde docs/65 §10 também o tipo
`tournament`, `alvoTorneio`: quem organiza é o criador e `tournament_admins`, a chave é
`tournament_{id}` e a flag `tournament_org_tools` libera equipe, tarefas, avisos, parceiros e
local; os avisos vão às inscrições, com `modality_id` opcional, e presença e duplicar são
recusados — testes em `functions/tournamentOrgTools.test.js`; a equipe do torneio tem atribuições por aba, que o servidor espelha em `tournament_staff/{torneio}_{uid}` (`functions/tournamentStaff.js`: `syncStaff` a cada mudança da equipe e quando `org_tools` muda em `tournamentScheduleNotify`, `syncAllStaff` quando o admin liga/desliga `tournament_org_tools` no gatilho `tournamentStaffOnFlag` (`platform_settings/global`, só age se a flag mudou), `cleanupStaff` em `tournamentBagCleanup`) para a regra conferir, e as ferramentas conferem a mesma área por `podeArea` — testes em `functions/tournamentStaff.test.js`, docs/65 §10.4; a premiação do torneio são as
ações `awards_list`/`award_save`/`award_delete`/`awards_add` de `functions/tournamentAwards.js`,
docs/65 §11, que gravam `event_ops/tournament_{id}.awards` e a vitrine `tournaments.awards_public` e
juntam a previsão do que falta comprar às contas pela leitura do financeiro — testes em
`functions/tournamentAwards.test.js`; o regulamento do torneio são as ações `reg_get`/`reg_save`/
`reg_submit`/`reg_approve`/`reg_return`/`reg_errata` de `functions/tournamentRegulation.js` (régua
em `tournamentRegulationPolicy.js`, paridade dos limites com `regulationDraft.js`), docs/26 §28.1:
rascunho, aprovação por SHA-256 (dono sozinho ou duas pessoas), versão publicada com cópia oficial
no Storage, errata, avisos com `origin: 'server'`; `cleanupRegulation` roda no gatilho
`tournamentBagCleanup` quando o torneio é apagado — testes em `functions/tournamentRegulation.test.js`;
a página pública lê pela callable **sem login** `tournamentRegulationPublic` (`publicView`, `onCall`
próprio, 30 s, docs/26 §28.2: só torneio publicado e não arquivado, com versão e com a flag;
`found: false` igual para tudo; nenhum uid; histórico e versão antiga por `version`); no torneio
chancelado a federação aprova pelas ações `reg_fed_list`/`reg_fed_approve`/`reg_fed_return`/
`reg_fed_file` (só com `tournament_regulation` e `federations`, permissão `competitions` ou `admin`
na federação que chancelou; a aprovação da federação não conta como pessoa da organização em
`approvalsComplete`; o PDF pendente sai em base64, até 7 MB), docs/26 §28.3,
que também serve as
ferramentas `eventWall`, `eventFinance` e `eventInvite` nele (parte 2b; a
operação do dia e os administradores seguem só no evento de clube). O
`wall_on`/`finance_on` vai para a coleção do alvo por `colDoAlvo`, o link de
convite só sai com o evento publicado e não ocultado, e responder pelo link
vira a ficha `source: 'link'` e passa por `pe_attend`. Doc:
[`65-TORNEIO-PAINEL-E-EVENTO.md`](./65-TORNEIO-PAINEL-E-EVENTO.md) §2 e §2.4.

| Ação | O que faz |
|---|---|
| `pe_create` | com a flag (ou admin da plataforma): grava o RASCUNHO; o "Organizado por" é conferido (clube que administra, arena que gere, o próprio perfil de professor, federação com permissão); auditoria |
| `pe_update` | quem organiza; edição parcial pela régua |
| `pe_publish` / `pe_unpublish` | publicar avisa os convidados; voltar a rascunho só sem ninguém confirmado |
| `pe_cancel` | com motivo (≥ 5), avisa quem ia e quem foi convidado |
| `pe_admins_set` | só quem criou, com a flag: até 10 contas (nunca o próprio) em `event_admins/person_event_{id}`; avisa quem entra; auditoria `event_admins_set`. O administrador organiza como o dono (`alvoPessoa`), entra no `pe_list` `mine` com `admin: true` e recebe a lista em `pe_get` (`role.admins`) |
| `pe_delete` | só quem CRIOU e só sem ninguém confirmado e sem registro no financeiro (cobrança ou lançamento); apaga as fichas, o mural (com as fotos, por isso a `eventManage` recebe o bucket), os links de convite e a lista de administradores |
| `pe_get` / `pe_list` / `pe_people` | a página (o que quem pergunta pode ver), as listas `mine`/`going`/`region` e a lista de quem vai |
| `pe_attend` | "Vou"/"Não vou" numa transação com as vagas |
| `pe_invite` / `pe_remove` | até 50 contas por vez (aviso só com o evento publicado); tirar da lista |
| `pe_report` | denúncia (uma por pessoa) |
| `pe_admin_list` / `pe_admin_hide` | admin da plataforma: lista com motivos (sem uid) e ocultar/mostrar com motivo, avisando o dono |
| `pe_tournament` | `functions/personEventGames.js` (docs/65 §3): o torneio do evento (`{ tournament_id }`); com `create`, quem organiza cria o torneio em rascunho (`event_id`, `origin: 'person_event'`, datas do evento, privado se o evento é só para convidados) e a equipe do evento entra em `tournament_admins` (`source: 'person_event'`) |
| `pe_attach_tournament` | quem criou o torneio (ou admin da plataforma), com a flag: numa transação cria o evento em rascunho com os dados do torneio e liga os dois; recusa arquivado e torneio de evento de clube; já ligado devolve o mesmo evento; auditoria |
| `pe_detach_tournament` | quem organiza: tira a ligação dos dois lados, sem apagar nada; auditoria. `pe_delete` solta o torneio antes de apagar o evento, e `pe_update` renomeia o espelho `event_title` |
| `pe_schedule` | quem organiza (`functions/personEventProgram.js`): grava a programação inteira em `person_events.schedule[]` pela régua `normalizeSchedule` (até 40, com nome e hora, fim depois do início; paridade com `eventSchedule.js`); auditoria. `pe_get` entrega só as atividades públicas a quem não organiza (docs/65 §3.4) |
| `pe_game_day_link` / `pe_game_day_unlink` | quem organiza: põe ou tira um dia de jogo em `person_events.game_day_ids[]` (até 10), só dia que a pessoa criou (ou admin), nunca arquivado nem de clube; **nada é gravado no `game_days`**; auditoria. `pe_get` devolve os dias (`diasDoEvento`): todos a quem organiza, só os públicos aos outros (docs/65 §3.5) |

Equipe e tarefas (docs/65 §4; `functions/eventTeam.js`, régua em
`eventTeamPolicy.js` com paridade; alvo `club_event` com `event_operations`,
`person_event` com `events_for_all`):

| Ação | O que faz |
|---|---|
| `team_get` | a equipe, as funções, o quadro e as tarefas; o contato só para quem organiza; o convidado recebe só o convite. `role` (evento de clube) e `pe_get` devolvem `staff` (`invited`/`active`) e deixam a equipe entrar |
| `team_member_save` / `team_member_remove` | quem organiza chama (conta ⇒ convite com aviso; de fora ⇒ só o nome) ou tira; a própria pessoa sai. Quem sai solta as tarefas dela. Transação |
| `team_respond` | a convidada aceita ou recusa |
| `team_mine` | de quem chama (sem id): as tarefas abertas em que é responsável e os convites para a equipe sem resposta, só dos eventos cuja flag está ligada — o "Precisa de você" e o bloco "Minhas tarefas de evento" da Minha área (docs/65 §4.4) |
| `team_roles_save` / `team_board_save` | funções próprias (tirar uma a tira de quem a tinha) e, com `grants`, o que cada função libera (`event_ops.team_role_grants`: `tasks`, `checkin`, `finance`; auditoria `event_team_grants_set`, docs/65 §8.4); colunas e modo do quadro (coluna apagada leva as tarefas para a primeira). `team_member_save` aceita `modalities` (quem coordena, conferidas contra o torneio do evento). `checkin` e `checkin_people` (a lista de quem vai, sem contato) aceitam quem tem a função com `checkin`; o financeiro do evento trata quem tem `finance` como tesoureiro |
| `team_task_save` / `team_task_delete` / `team_template_apply` | quem organiza cria, edita, apaga, ou aplica um modelo (prazos contados da primeira data do evento; `u:<id>` = modelo da pessoa); responsável novo com conta é avisado. A tarefa aceita `amount_cents` e `modality_id`, conferida contra as modalidades do torneio do evento (docs/65 §8.2); `team_get` devolve `modalities` |
| `team_templates_mine` / `team_template_save` / `team_template_delete` | os modelos de tarefas da PESSOA em `event_task_templates/{uid}` (até 10; guardar lê o quadro deste evento e só quem organiza guarda; transação) — docs/65 §8.3 |
| `team_task_move` / `team_task_check` | quem organiza ou o responsável move a tarefa e marca os itens; histórico. Quem tem a função com `tasks` mexe em todas; quem coordena a modalidade, nas dela (`podeMexerNasTarefas`, também em `team_task_save`/`_delete`) |

Apagar o evento (de clube ou de pessoa) apaga `event_tasks` dele
(`cleanupTasks`). Exclusão de conta: "Equipe de eventos" e "Tarefas de eventos"
em `accountDeletion.js` (sai da equipe, dos responsáveis e do histórico).

Parceiros e contratos (docs/65 §5; `functions/eventPartners.js`, régua em
`eventPartnersPolicy.js` com paridade; flag `event_partners` e o alvo do
evento — clube ou pessoa —, só quem organiza):

| Ação | O que faz |
|---|---|
| `partners_list` | os parceiros (patrocinadores, fornecedores, prestadores, locação, apoio, parceria), o resumo, se as contas estão fechadas e as cotas do evento (`tiers`) |
| `partner_tiers_save` | as cotas de patrocínio do evento em `event_ops.partner_tiers` (até 10, nome, valor, contrapartidas; `normalizeTiers`; auditoria `event_partner_tiers_set`); duplicar com "Parceiros" as leva — docs/65 §8.5 |
| `partner_save` | cria ou edita pela régua `normalizePartner`; parcela já paga não muda valor nem data (`mergePartnerEdit`); responsável só quem organiza ou é da equipe ativa (avisado); com as contas fechadas o dinheiro não muda |
| `partner_delete` | recusa com parcela paga (desfazer antes); com as contas fechadas, recusa se houver dinheiro |
| `partner_pay` | marca ou desfaz o recebido/pago de uma parcela (data e quem marcou); recusa com as contas fechadas |
| `partner_counterpart` | marca ou desfaz a contrapartida entregue |
| `partner_report` | o relatório ao patrocinador (docs/65 §5.4): só contagens — presença confirmada e, com torneio, inscrições ativas, atletas, modalidades, jogos disputados e os da modalidade que a marca apresenta; nada gravado |

As parcelas pagas entram nas contas do evento sozinhas (`entradasDasContas` no
`eventFinance`: `auto: 'partner'`; a que falta, `partner_planned`, como
previsão) — nunca viram lançamento em `event_ledger`. Apagar o evento apaga
`event_partners` dele (`cleanupPartners`); `pe_delete` é recusado com parcela
paga. Exclusão de conta: a pessoa sai de responsável (`patchPartner`).

Local e reservas (docs/65 §6; `functions/eventVenue.js`, régua em
`eventVenuePolicy.js` com paridade; flag `event_venue` e o alvo do evento):

| Ação | O que faz |
|---|---|
| `venue_get` | o local (`event_venue`) e os pedidos de quadras do evento (só quem organiza) |
| `venue_save` | grava o local pela régua `normalizeVenue` (arena: nome, cidade e endereço lidos da arena) e grava ou apaga `venue_public` no evento |
| `court_request` | pede quadras a uma arena (só quadras dela; até 5 aguardando) e avisa quem gere a arena |
| `court_request_cancel` | cancela; o confirmado pede motivo, apaga os bloqueios e a locação automática não paga, e avisa a arena |
| `arena_court_requests` | quem gere a arena (`arena_managers`): os pedidos recebidos |
| `arena_court_decide` | confirma (confere choque com reservas com quadra e bloqueios gravados; com choque só com `force`; grava `arena_unavailabilities` `source: 'event'` e, com valor e `event_partners`, a locação) ou recusa com motivo; avisa quem organiza |

Apagar o evento cancela os pedidos e devolve os horários (`cleanupVenue`, no
gatilho do evento de clube e no `pe_delete`).

**Vitrine de patrocínio** (docs/65 §5.3): depois de `partner_save` e
`partner_delete`, `syncSponsors` grava `sponsors` (só o que `publicSponsors`
libera: marcado, de tipo público, acordo fechado; sem contato nem valor) no
evento e no torneio dele; `games_tournament` e `pe_tournament` o chamam ao
criar o torneio, e `pe_detach_tournament` apaga o `sponsors` do torneio.
`partners_list` devolve também o `tournament_id` do evento. Desde docs/65 §5.5
a mesma passada grava `sponsor_offers` (`publicTierOffers`: as cotas marcadas
"Divulgar", com as vagas que sobram) e `partner_tiers_save` também refaz a
vitrine (a ordem e o tamanho vêm da cota); banner, imagem do telão e imagem da
cota só de `uploads/{uid}/patrocinio/`, link só `https://` (`normalizePartner`,
`normalizeTiers`, paridade em `eventPartnersPolicy.parity.test.js`).

Exclusão de conta: `person_events` (sem o nome do dono) e
`person_event_people` (sem o nome) em `accountDeletion.js`.

## 9. Motores duplicados e testes de paridade

O pacote de Functions não importa `src/`, então estas regras existem **duas
vezes** — cópia que diverge é uma plataforma com duas verdades. Cada par tem
teste que roda as duas implementações sobre as mesmas entradas e exige
resultado idêntico (mexer num lado só quebra o teste, de propósito):

| Regra | Servidor | Cliente | Teste de paridade |
|---|---|---|---|
| ELO, rating 2.0–8.0, duplas, tabela de níveis | `functions/ranking.js`, `functions/engines/dupr.js`, `functions/engines/doubles.js`, `LEVEL_TABLE` de `platformRankings.js` | `src/modules/rating/domain/{elo,duprScale,doublesRanking}.js`, `leveling/data/levels` | `functions/engines/parity.test.js` (400 partidas; confere também a ordem da tabela de níveis) |
| Elegibilidade do torneio para o ranking | `isEligible` (`functions/ranking.js`) | `isTournamentRankingEligible` | `src/modules/tournament/domain/rankingEligibility.test.js` |
| Mercado: ações do pedido e da oferta, avaliação, termos proibidos | `functions/marketplace.js` | `src/modules/marketplace/domain/{orderStatus,offers,reputation,settings,listing}.js` | `functions/marketplace.parity.test.js` |
| Mercado: preço com cupom/vale | `functions/marketPromo.js` | `src/modules/marketplace/domain/promotions.js` | `functions/marketPromo.parity.test.js` |
| Mercado: busca salva | `functions/marketSearch.js` | domínio de descoberta do cliente | `functions/marketSearch.parity.test.js` |
| Preferências de notificação e área do aviso | `functions/notificationPrefs.js` | `src/modules/notifications/domain/{preferences,noticeFeed}.js` | `functions/notificationPrefs.parity.test.js` |
| Textos de aviso traduzidos | `functions/avisoI18n.js` + `functions/i18n/avisos.json` | `src/core/i18n/avisos.js` | `functions/avisoI18n.parity.test.js` (+ guarda do JSON gerado) |
| Gamificação: matemática e ids dos primeiros passos | `functions/gamificationCore.js`, `gamification.js` | `src/modules/progression/domain` | `src/modules/progression/domain/serverParity.test.js` |
| Avisos por e-mail/celular: configuração, escolhas, decisão por canal | `functions/messagingPolicy.js` | `src/modules/messaging/domain/policy.js` | `functions/messagingPolicy.parity.test.js` |
| Fila de espera: prazo e lugares | `functions/openSlotWaitlist.js` | `src/modules/arenas/domain/waitlist.js` | `functions/openSlotWaitlist.test.js` / `waitlist.test.js` |
| Ligas: formatos, flags, calendário, divisão (faixas oficiais), placar, critérios de desempate | `functions/leaguePolicy.js` | `src/modules/leagues/domain/*` | `functions/leaguePolicy.parity.test.js` |

## 10. Deploy, vigilância e como testar

### 10.1 Por que um codebase próprio e deploy por nome

O projeto Firebase é **compartilhado com outro aplicativo**. `firebase deploy
--only functions --force` apaga toda função do mesmo codebase ausente do código
local; em 2026-09 isso apagou funções nos dois sentidos. Duas camadas:

1. **Codebase `picklerush`** (`firebase.json`): a CLI só considera "removidas"
   funções do **mesmo** codebase — o deploy do outro app (codebase `default`)
   não enxerga as nossas, e o nosso não toca nas dele.
2. **Deploy por nome**: `scripts/functions-deploy.sh` lista
   `grep -oE '^exports\.[A-Za-z0-9_]+' functions/index.js` e publica
   `firebase deploy --only functions:picklerush:a,functions:picklerush:b,…`.
   Lista vazia **não publica nada** (um `--only` vazio voltaria a significar
   "tudo"). O script recusa codebase vazio ou `default`.

Consequência prática: **toda função nova precisa ser `exports.nome = …` no
início da linha de `functions/index.js`** (é o que o script e a vigilância
leem). Para aposentar uma função, não basta tirar a exportação (a versão antiga
continua rodando): apague a tarefa `firebase-schedule-<nome>-<região>` no
Cloud Scheduler (ou a função no Cloud Run) e só então tire a exportação — foi
o caminho de `expireStaleNotifications` (aposentada em 2026-10-10, tarefa
apagada e exportação removida em 2026-11-05). A função que sobra publicada
sem código sai pela lista de aposentadas da vigilância (§10.3), com o OK do
dono.

Guarda: `src/core/guards/deployFunctions.test.js` (codebase próprio; nenhum
workflow faz deploy amplo; deploy e vigilância usam o mesmo script) e
`src/core/guards/deployFirebaseWorkflow.test.js`.

### 10.2 Publicação automática

`.github/workflows/deploy-firebase.yml` (push em `main`): `npm --prefix
functions ci` e `bash scripts/functions-deploy.sh` no passo **"Deploy Cloud
Functions (non-fatal)"**. É não-fatal: Hosting e Firestore já foram aplicados;
o passo emite avisos específicos para Blaze ausente e IAM (a service account
precisa de Cloud Functions Admin e Service Account User, e as APIs
cloudfunctions/cloudbuild/artifactregistry/run/eventarc/pubsub habilitadas — ver
`functions/README.md`).

**Só publica quando as funções mudam** (docs/60 §5.1). Deploy por nome desliga
o "pular função sem mudança" da CLI (a firebase-tools 13 só pula quando a
função não foi nomeada no `--only`), e todo merge republicava as ~141 funções,
um build pago cada. Antes do deploy o passo calcula a impressão da fonte —
`git rev-parse HEAD:functions` + hash da seção `functions` do `firebase.json` —
e compara com `functions_health.deploy.source`, gravada só por deploy
**inteiro** bem-sucedido (`FUNCTIONS_SOURCE`; falha grava `source: null`).
Igual, num push, o passo termina com "Cloud Functions sem mudança" e grava
`deploy.skipped_at`/`skipped_commit` (`functions-health.cjs deploy pulado`, que
não toca `ok`, `at` nem `source`); o cartão diz que os deploys seguintes não
mexeram nas funções. O disparo manual sempre publica.

**Limpeza das imagens** (docs/60 §5.2): a limpeza que a CLI tenta ao fim de
cada deploy falha ("Unhandled error cleaning up build images") e as imagens
se acumulam no Artifact Registry. O passo não-fatal "Política de limpeza das
imagens das funções" roda `firebase functions:artifacts:setpolicy --location
southamerica-east1 --days 1 --force`; sem permissão, só avisa e aponta para
docs/60 §8.2.

🐞 Do #315 ao #321 esse passo falhou em todo deploy (uma função mudou de HTTPS
para gatilho com o mesmo nome) e nada avisou. Desde o Bloco 0 da rodada 3 ele
grava o resultado em `platform_settings/functions_health.deploy`
(`node scripts/functions-health.cjs deploy ok|falhou "<linha do erro>"`: hora,
commit, link da execução, a primeira linha `Error:` e `last_ok_at`, que a
falha preserva) e, na falha, escreve **"As Cloud Functions NÃO foram
publicadas"** com o erro no resumo da execução. O painel admin mostra em
**Sistema → Diagnóstico → "Funções no ar"** (`FunctionsHealthCard`, domínio
`admin/domain/functionsHealth.js`).

🐞 No deploy do #423 (2026-11-13) 130 de 131 funções subiram e o painel dizia
"falhou · as funções seguem na versão anterior", com um aviso de cota (429) de
outra função, cheio de códigos de cor do terminal, como se fosse o erro; e
"133 de 131 funções publicadas". Três correções:

1. `scripts/functions-deploy.sh` **tenta de novo só as funções que falharam**
   (até três tentativas, 60 s entre elas; os nomes saem do log por
   `scripts/functions-deploy-falhas.sh`). **Código de saída 0 não basta**:
   o mesmo script, chamado com a lista das funções pedidas, devolve as que
   ficaram sem a linha de confirmação ("Successful create/update operation"
   ou "Skipped"), e elas são tentadas de novo — no deploy do #424 a CLI
   terminou com 0, sem "Deploy complete!", deixando 7 de 131 sem confirmar
   depois de um aviso de cota. Sobrando alguma, o script imprime
   `FUNCOES_COM_FALHA=…`.
2. O workflow grava a ÚLTIMA linha `Error:` (mais a última `Unable to …`),
   sem as cores, e os nomes em `deploy.failed`. O painel passa a dizer **"saiu
   em parte"** com as funções que ficaram na versão anterior — "falhou" fica
   para quando nada foi publicado.
3. `check.published` conta só as funções ESPERADAS que estão no ar; as do
   nosso codebase que o código não exporta mais vão em `check.extra` e o
   cartão as lista como "funções antigas no ar" (o deploy nunca apaga função;
   apagar é decisão do dono — ver "Funções aposentadas" em §10.3).

### 10.3 Vigilância (`functions-watchdog.yml`)

**Funções aposentadas.** Depois da conferência e antes do registro, a
vigilância roda `scripts/functions-apagar-aposentadas.sh`, que tira de
produção as funções de uma **lista fechada de nomes**, cada um com o OK do
dono anotado no script (2026-11-13: `expireStaleNotifications` e
`federationDocumentsSync`, as duas já paradas). O projeto é compartilhado com
outro app, então a função só sai quando: está na lista, o código não a
exporta, e ela aparece em `sobrando.txt` (nossa região, rótulo do nosso
codebase); o comando é `firebase functions:delete <nome> --region …`, nunca
amplo. Rodar de novo não faz nada; o que não deu para apagar vira aviso. O
deploy nunca apaga função.

⚠️ **O código de saída do `functions:delete` não diz se apagou** — a CLI
imprime o erro e sai com 0. O script só dá a função como apagada com a linha
`functions[…:<nome>(<região>)] Successful delete operation`. 🐞 Na primeira
execução (2026-11-14) `federationDocumentsSync` saiu e
`expireStaleNotifications` não: numa função **agendada** a CLI apaga antes a
tarefa do Cloud Scheduler, e como a tarefa já tinha sido apagada (404) ela
desistiu da função — e o script anunciou que tinha saído. Nesse caso, e só
nesse (o 404 da tarefa daquele nome no log), a função sai direto pela API do
Cloud Functions (`scripts/functions-apagar-direto.cjs`: uma função, pelo
nome, e recusa a que tiver rótulo de outro codebase). Por usar o
`firebase-admin`, o passo roda depois de "Dependências das funções". Para tirar outra função antiga do ar: pedir o OK do
dono e acrescentar o nome à lista.

Agenda `7,37 * * * *` (a cada 30 min) + `workflow_dispatch`, `timeout-minutes: 20`,
`concurrency: functions-watchdog`. Instala `firebase-tools@13`, usa a service
account do secret `FIREBASE_SERVICE_ACCOUNT` e:

1. compara as funções exportadas em `functions/index.js` com
   `firebase functions:list --json` na região `southamerica-east1`;
2. grava a conferência em `platform_settings/functions_health.check`
   (`node scripts/functions-health.cjs check …`: esperadas, publicadas, os
   nomes que faltam, os sem rótulo e os que sobram — `extra`, funções do nosso
   codebase que o código não exporta mais —, hora e link da execução) — é o que o
   cartão "Funções no ar" mostra; sem conferência há mais de 90 min, o cartão
   diz que a vigilância parou;
3. se faltar alguma — ou se alguma nossa não tiver o rótulo do codebase —
   grava `ranking_worker.catchup_requested_ms` (a recuperação do ranking
   confere o banco na próxima passada, §2.2) e republica **só essas**, pelo
   nome: `FUNCOES_SO=a,b bash scripts/functions-deploy.sh` (nome que o código
   não exporta é ignorado; lista vazia não publica nada). Antes republicava as
   ~141 por causa de uma (docs/60 §5.1);
4. se algo **sumiu**, **falha o job de propósito** (e-mail ao dono do
   repositório), dizendo que algo fora do repositório apagou funções; a
   recuperação agendada do ranking (`catchUpPlatformRankings`) cobre os
   resultados do intervalo.

No banco, só grava esse registro (público como o resto de `platform_settings`:
só nomes de funções, contagens, commit e link). Gravar nunca falha o job: sem
permissão de escrita no Firestore, o script avisa e segue. O que segue compartilhado mesmo
assim (Auth, bucket do Storage, service account): `docs/03-WORKFLOW.md` §9.1.

### 10.4 Testar e publicar localmente

```bash
npm test                                   # vitest: inclui functions/**/*.test.js e engines/parity
npx vitest run functions/platformRankings.test.js   # um arquivo
npm run test:rules                         # emulador (Firestore + Storage): tests/rules/*
npm run i18n:avisos                        # regenera functions/i18n/avisos.json
npm run docs:inventario                    # regenera o 46-INVENTARIO.md (CI reprova se desatualizado)
```

Os testes de `functions/` usam Firestore falso (`tests/fakes/fakeFirestore.cjs`,
`fakeFirestoreRico.cjs`) e `createRequire` para carregar os módulos CommonJS.
**Limite**: o falso nunca recusa — o que depende de regra precisa de teste no
emulador. Os wrappers de `functions/index.js` (gatilhos e callables) não são
carregados pelos testes de unidade; a lógica testável mora nos módulos ao lado.

O `npm run e2e` (job `e2e` do CI) sobe também o **emulador de funções**, e
`tests/e2e/funcoes.spec.js` (`@emuladores`, sem tela) prova duas coisas com o
código carregado como no Google: o emulador descobre **todas** as exportações
de `functions/index.js` no codebase `picklerush` e na região certa, e o ciclo
da filiação funciona de ponta a ponta por três contas (pedir → aprovar →
"Já paguei" pela regra → confirmar → `federationVerify` sem login). As
agendadas ficam de fora no emulador (sem Pub/Sub), mas aparecem na lista.
Guarda: `src/core/guards/funcoesNoAr.test.js`.

Publicação manual (exige login na CLI e `FIREBASE_PROJECT_ID`; o script usa
`jq`):

```bash
FIREBASE_PROJECT_ID=<projeto> bash scripts/functions-deploy.sh
```

Nunca use `firebase deploy --only functions` (amplo).

## 11. Roteiro para criar uma função nova

1. Lógica em módulo próprio em `functions/` (CommonJS, sem importar `src/`),
   com `*.test.js` ao lado; se o cliente tem a mesma regra, escreva o teste de
   paridade.
2. Em `functions/index.js`: `exports.nome = onX({ …, database: DATABASE_ID,
   region: REGION }, …)` com a exportação **no início da linha**, usando os
   `onX` que `index.js` já define (vigiados, §1.1).
3. Callable: confira `req.auth` e o papel **dentro da função** (o Admin SDK não
   passa pelas regras); erro conhecido vira `HttpsError` com código; `execute`
   destrutivo exige prévia e motivo.
4. Escrita em coleção nova: `match` aditivo no `firestore.rules` (normalmente
   `allow write: if false` do lado do cliente); coleção com dado da pessoa entra
   na exclusão e na exportação de conta.
5. Rode `npm run docs:inventario` e atualize esta página.
