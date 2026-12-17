# `events/` — ferramentas dos eventos

Doc: [`docs/59-EVENTOS.md`](../../../docs/59-EVENTOS.md). Plano da frente:
`/mnt/project-files/eventos/plano-mural-convite-financeiro.md` (fora do repositório).

O "evento" aqui é o **evento de clube** (`club_events`, com as datas e os dias
de jogo dele) e, onde faz sentido, o **dia de jogo do atleta** (`game_days`).
O módulo não tem coleção própria do evento: ele acrescenta ferramentas a quem
já existe.

## O que existe hoje

| Parte | Flag | Onde |
|---|---|---|
| Descrição formatada | `event_rich_text` | `core/domain/richText.js` (puro), `components/ui/markdown-editor.jsx`, `components/ui/markdown-content.jsx`; usados em `clubs/components/EventFormDialog.jsx`, `v2/pages/V2EventDetail.jsx` e `v2/components/clubs/V2ClubEvents.jsx` |
| Mural | `event_wall` | `domain/wall.js` (limites, cópia de `functions/eventWallPolicy.js`), `services/eventWallService.js` (callable `eventWall` e a exportação), `hooks/useEventWall.js`; tela `v2/components/events/EventWall.jsx`, montada na aba Mural de `V2EventDetail` (`?aba=mural`) e no `GameDayWallCard` do `GameDayModule` |
| Vagas, acompanhantes e prazo | `event_invite_links` | `domain/seats.js` (`allocateSeats` e a régua; cópia de `functions/eventSeatsPolicy.js`), hooks `useEventSeats`/`useSaveEventSeats`/`useAttendEvent`/`useAttendEventFor` (quem organiza responde por um convidado, docs/59 §5.2); confirmação numa categoria do evento — as do financeiro ou as três padrão (`attendCategories`, `categoryOf`, `selfEntry`, `attendTotals`, docs/59 §5.3) —, acompanhante com categoria (`cat`, que dá `kind` e `plays`) e quem é — conta (`uid`) ou nome + e-mail guardado só no servidor (`companionPlays`, `companionHosts`, `ownSeatUids`, docs/59 §5.1); quadros `v2/components/events/EventSeatsSettings.jsx` (quem organiza) e `EventAttendanceCard.jsx` (quem responde, na aba Participantes e na página do convite); servidor `functions/eventSeats.js` + gatilho `eventInviteSeats` |
| Financeiro | `event_finance` | `domain/finance.js` (situação, totais, resumo, sugestão pela categoria em que cada um confirmou, Pix, planilha; cópia de `functions/eventFinancePolicy.js`), `services/eventFinanceService.js` (callable `eventFinance`, envio do comprovante, exportação), `hooks/useEventFinance.js`; telas em `v2/components/events/finance/` (`EventFinancePanel`, `MyEventDue`, `EventDuesBoard`, `EventFinanceSettings`, `DueSelection`, `EventAccountsPanel`; a aba Lançamentos é a `FedLedgerTab` das contas da federação), montadas na aba Financeiro de `V2EventDetail` (`?aba=financeiro`), no `GameDayFinanceCard` do `GameDayModule` e, com o alvo `tournament` (flag `tournament_bag`, docs/64), na sacola e na aba Financeiro do torneio; o que a pessoa ainda deve vai à Minha área por `useMyEventDues` (ação `pending`) |
| Gerir evento e administradores | `event_admins` (a área existe sem flag) | `domain/manage.js` (abas, limite), `services/eventManageService.js` (callable `eventManage`), `hooks/useEventManage.js` (`useEventRole`, `useSetEventAdmins`); página `v2/pages/V2EventManage.jsx` (`/clubes/:clubId/eventos/:eventId/gerir`) e `v2/components/events/EventAdminsPanel.jsx`; os painéis do evento ganham o modo de gestão (`V2EventDatesPanel gerir`, `V2EventParticipantsPanel gestao`, `EventFinancePanel view`) |
| Operação do dia (presença, avisos, lembretes, tarefas, duplicar) | `event_operations` | `domain/ops.js` (limites, grupos e os lembretes que desligam um a um — `EVENT_REMINDER_KINDS`, docs/65 §8.1 —, paridade com `functions/eventOps.js`), hooks `useEventOps`/`useEventNoticePreview`/`useEventOpsAction` em `hooks/useEventManage.js`; telas em `v2/components/events/ops/` (abas Presença, Avisos e Tarefas de `V2EventManage` e "Duplicar" na aba Geral) |
| Jogos do evento (dias de jogo e modalidades de torneio, telão) | `event_games` | `domain/eventGames.js` (`eventPlayerPool`, `pickEventTournament`, `eventTournamentLinks`, `eventTelaoScreens`, `eventTelaoPlaylist` — a rotação do telão com a Programação do dia, docs/14 §6–6.4), `services/eventGamesService.js` (consulta do torneio do evento e a ação `games_tournament`), `hooks/useEventGames.js`; telas `v2/components/events/games/EventGamesPanel.jsx` (aba Jogos de `V2EventManage` e "Detalhes e jogos" de `V2EventDetail`) e `EventModalityView.jsx`, e o telão `v2/pages/V2EventTelao.jsx` (`/clubes/:clubId/eventos/:eventId/telao`); servidor `functions/eventGames.js`. As modalidades usam o painel do torneio (`V2TournamentAdminPanel embedded`) e a inscrição recebe os participantes do evento por `RegistrationPeopleContext` (docs/59 §12) |
| Evento de pessoa (qualquer conta cria o seu, docs/65 §2) | `events_for_all` (criar; ver e responder seguem com ela desligada) | `domain/personEvent.js` (régua, cópia de `functions/personEventPolicy.js`; `attendState`, `isListedPersonEvent`), `hooks/usePersonEvents.js` (callable `eventManage`, ações `pe_*`; `collectPersonEventsExport` para a exportação de conta); telas `v2/pages/V2Events.jsx` (`/eventos`), `V2PersonEventCreate.jsx`, `V2PersonEvent.jsx` (`/eventos/:id`, com mural e financeiro quando ligados), `V2PersonEventManage.jsx` (`/eventos/:id/gerir`: geral com "O que este evento usa", participantes com o convite por link, financeiro, página; docs/65 §2.4), `v2/components/events/person/` e a moderação `v2/components/admin/AdminPersonEvents.jsx`; servidor `functions/personEvents.js` |
| Torneio dentro do evento de pessoa (docs/65 §3) | `events_for_all` (criar e ligar; o que já existe segue com ela desligada) | `domain/eventGames.js` , `hooks/usePersonEvents.js` (`usePersonEventTournament`, `usePersonEventTournamentAction`); telas `v2/components/events/person/PersonEventCompetitions.jsx` (aba Competições de `V2PersonEventManage`, com o MESMO `V2TournamentAdminPanel embedded` e as pessoas do evento na inscrição), o elo antigo segue só para desfazer (desde §10 nenhuma tela cria torneio no evento; `eventTournamentLinks` não redireciona o torneio de evento de pessoa); servidor `functions/personEventGames.js` (`pe_tournament`, `pe_attach_tournament`, `pe_detach_tournament`) |
| Ferramentas de organização no PRÓPRIO torneio (docs/65 §10) | `tournament_org_tools` (e `tournaments.org_tools` por torneio) | as mesmas peças (`EventTeamPanel`, `EventTasksBoard`, `EventNoticesPanel`, `EventPartnersPanel`, `EventVenuePanel`) montadas em `V2TournamentAdminPanel` com o alvo `{ kind: 'tournament', id }`; vocabulário por `ToolKindContext`/`useToolText` (`v2/components/events/toolKind.js`, teste `toolKind.test.js`); grupos de aviso `noticeSegmentsFor`/`TOURNAMENT_NOTICE_SEGMENT_LABELS` e lembretes `reminderKindsFor` (`domain/ops.js`); servidor `alvoTorneio` em `functions/eventTargets.js` |
| Programação e dias de jogo do evento de pessoa (docs/65 §3.4–3.5) | `events_for_all` | `domain/eventSchedule.js` (`normalizeSchedule`, cópia de `functions/personEventPolicy.js` com paridade; `activityKindLabel`), telas `v2/components/events/person/PersonEventProgram.jsx` (aba Programação de `V2PersonEventManage`) e `PersonEventGameDays.jsx` (cartão na aba Competições), cartões "Programação" e "Dias de jogo do evento" em `V2PersonEvent`; servidor `functions/personEventProgram.js` (`pe_schedule`, `pe_game_day_link`, `pe_game_day_unlink`) |
| "Organizar" na Minha área (docs/65 §3.6) | `events_for_all` | `domain/personEvent.js` (`organizerEventsView`), seção `OrganizarSecao` em `v2/components/userArea/UserAreaSections.jsx` |
| Equipe e quadro de tarefas (docs/65 §4) | `event_operations` (evento de clube) e `events_for_all` (evento de pessoa) | `domain/eventTeam.js` (funções, colunas, régua da tarefa, filtros e ordem; cópia de `functions/eventTeamPolicy.js` com paridade), `domain/manage.js` (abas `equipe`/`tarefas`, inclusive para quem é só da equipe, `role.staff`), `hooks/useEventTeam.js` (`team_get` e as ações `team_*` da `eventManage`); telas `v2/components/events/team/` (`EventTeamPanel`, `EventTasksBoard`, `TaskDialog`, `BoardSettingsDialog`, `TaskTemplatesDialog`) nas abas Equipe e Tarefas de `V2EventManage` e `V2PersonEventManage`; servidor `functions/eventTeam.js` (`event_ops.team*`, a coleção `event_tasks` e os modelos da pessoa em `event_task_templates/{uid}`, lembrete da véspera em `eventReminders`). Valor previsto e modalidade na tarefa (`taskCostSummary`) e modelos da pessoa: docs/65 §8.2–8.3; o que cada função libera (`TEAM_GRANTS`, `grantsOf`) e quem coordena a modalidade (`taskPowers`): docs/65 §8.4. No torneio, cada aba da gestão é uma atribuição (`TOURNAMENT_GRANTS`, `grantLabel`), dada pela função ou pela pessoa, sem limite; quem administra entra na equipe com o selo; e o servidor espelha as áreas em `tournament_staff` para a regra conferir (docs/65 §10.3–10.4) |
| Painel do evento e "Precisa de você" (docs/65 §4.4) | `event_operations` (clube) / `events_for_all` (pessoa) | `domain/eventPanel.js` (`PANEL_CARDS`, `panelCards`, `panelChoices`, contagens, `myEventWork`), `hooks/useEventTeam.js` (`useMyEventWork`); tela `v2/components/events/panel/EventPanel.jsx` (aba `painel`, a primeira de "Gerir evento"); servidor `functions/eventOps.js` (`panel_set`, `event_ops.panel`) e `functions/eventTeam.js` (`team_mine`) |
| Parceiros e contratos (patrocínio, apoio, fornecedor, serviço, locação; docs/65 §5) | `event_partners` (mais a do alvo: `events_for_all` ou o evento de clube) | `domain/partners.js` (cópia de `functions/eventPartnersPolicy.js` com paridade; rótulos, `splitPartnerInstallments`), `hooks/useEventPartners.js` (`useEventPartners`, `useEventPartnersAction`), telas `v2/components/events/partners/` (`EventPartnersPanel`, `PartnerDialog`, lazy), aba `parceiros` de "Gerir evento" e cartão no Painel; servidor `functions/eventPartners.js` (ações `partner*` da `eventManage`). A vitrine de patrocínio (`show_public`, logo, destaque) vira `sponsors` no evento e no torneio (`syncSponsors`), lida só por `src/core/domain/sponsors.js` e mostrada pela `SponsorsStrip` (`v2/components/sponsors/`) — docs/65 §5.3. O relatório ao patrocinador é `domain/sponsorReport.js` (`sponsorReportLines`, puro) + `SponsorReportDialog`, com os números da ação `partner_report` (só contagens) — docs/65 §5.4. Cotas de patrocínio (`normalizeTiers`, `tierUsage`, `TiersDialog`, ação `partner_tiers_save`) e a categoria do fornecedor (`segment`) — docs/65 §8.5. Banner (4:1), imagem do telão (16:9), descrição e link de cada patrocinador, cotas com ordem, tamanho, logo nos cartões e "Seja patrocinador" (`sponsor_offers`, `publicTierOffers`), medidas em `domain/sponsorImages.js` e a ficha `SponsorDetailDialog`/`SponsorOffers` — docs/65 §5.5. Quem fornece cada item extra do financeiro (`extras[].partner_id`, `useEventSuppliers`) e a tarefa com valor lançada como previsão nas contas (`TaskToAccounts`, reaproveita o `EntryForm` das contas) — docs/65 §8.7 |
| Local e reservas (docs/65 §6) | `event_venue` (mais a do alvo) | `domain/venue.js` (cópia de `functions/eventVenuePolicy.js` com paridade; rótulos de materiais e pedidos), `hooks/useEventVenue.js` (`useEventVenue`, `useEventVenueAction`, `useArenaEventRequests`, `useArenaEventDecide`); telas `v2/components/events/venue/` (`EventVenuePanel` na aba `local` de "Gerir evento", `ArenaEventRequestsPanel` na Central da arena → Reservas → Pedidos de eventos, `VenueInfo` na página do evento lendo `venue_public`, com o mapa e "Como chegar" do `PlaceMap` — docs/66); servidor `functions/eventVenue.js` (ações `venue_*`, `court_request*`, `arena_court_*` da `eventManage`) |
| Presença, avisos, lembretes, administradores e duplicar no evento de pessoa (docs/65 §4.3) | `events_for_all` | `hooks/useEventManage.js` (`useEventOps`/`useEventNoticePreview`/`useEventOpsAction` com `kind`); telas `v2/components/events/ops/EventCheckinPanel.jsx` e `EventNoticesPanel.jsx` (`kind="person_event"`), `v2/components/events/person/PersonEventAdmins.jsx` (aba Administradores) e `PersonEventDuplicateDialog.jsx` ("Duplicar evento" na aba Geral); servidor `functions/eventOps.js` (as mesmas ações com `kind`) e `functions/personEvents.js` (`pe_admins_set`; `alvoPessoa` lê `event_admins/person_event_{id}`) |
| Convite por link | `event_invite_links` | `domain/invite.js` (validades, respostas, token; cópia de `functions/eventInvitePolicy.js`), `services/eventInviteService.js` (callable `eventInvite`), `hooks/useEventInvite.js`; quadro `v2/components/events/EventInviteLinkPanel.jsx` (na aba Participantes do evento e no `GameDayInviteLinkCard` do `GameDayModule`) e a página `v2/pages/V2EventInvite.jsx` (`/convite/evento/:token`) |

O servidor é dono dos dados novos: `functions/eventTargets.js` (quem vê,
participa e organiza cada evento ou dia de jogo — a mesma conta para todas as
ferramentas do evento), `functions/eventWall.js`, `functions/eventInvite.js` e
`functions/eventFinance.js` (com as contas do evento) e `functions/eventManage.js`
(administradores) com as ações de `functions/eventOps.js` (operação) e a varredura
`eventReminders` (lembretes).

Ajuda: sete artigos e sete guias dos eventos (`help/domain/helpCenter.js` e
`guias.js`, cada um atrás da flag da ferramenta que explica — docs/59 §10). As
âncoras das abas de "Gerir evento" (`evento-gerir-<aba>`) são literais em
`ROTULOS` de `V2EventManage`: aba nova ganha âncora por extenso.

## Regras que não podem regredir

- **O torneio do evento é um torneio comum da plataforma** (docs/59 §12): só o
  servidor o cria (`games_tournament`), e é o mais antigo com o
  `club_event_id` **e** o `club_id` do evento (`pickEventTournament`, a mesma
  conta no servidor) — nunca confie só no `club_event_id`. A equipe dele em
  `tournament_admins` com `source: 'club_event'` segue quem organiza o evento;
  o servidor nunca apaga administrador sem esse `source`. As modalidades se
  gerem só em "Gerir evento" (a gestão do torneio redireciona para lá);
  ninguém cria um segundo caminho de inscrição, sorteio ou resultado.

- **A administração do evento de clube fica em "Gerir evento", fora da página
  pública** (docs/59 §8): na página pública ninguém cria/edita/exclui data,
  troca a visibilidade, tira alguém da lista nem configura o financeiro. Painel
  novo de organização entra em `V2EventManage`, nunca na página pública.
- **Quem organiza é o servidor que diz** (`useEventRole`; `alvoEvento` lê
  `event_admins`): o documento do evento é gravável por quem participa. O
  administrador extra é qualquer conta (do clube ou não) ou a pessoa de fora
  chamada pelo nome e e-mail, que só assume com o e-mail CONFIRMADO
  (`functions/eventEmailInvites.js`); só o dono (quem criou, admin do clube,
  admin da plataforma) muda a lista. `event_admins` e `event_email_invites` não
  têm regra, e a plataforma não manda e-mail: quem organiza manda o convite
  pelo próprio e-mail ou WhatsApp (`EventOutsidePeople.jsx`).
- **Lembrete nunca repete**: o id do aviso é determinístico (`evr_…`); a janela é
  larga para a varredura seguinte alcançar a que falhou. O aviso por grupo não
  sai para zero, conta antes e leva `sent_by` (é texto de pessoa, não do servidor).
- **Duplicar copia AJUSTES, nunca pessoas nem dinheiro**: datas, respostas,
  pagamentos, lançamentos, rateio, fechamento e prazos ficam no evento antigo.
  O que a pessoa marca em "Levar também" (`DuplicateChoices.jsx`, `include` no
  `copy_from`) vem sem compromisso: a equipe recebe o convite de novo, as tarefas
  chegam abertas, os parceiros como contatos (sem valores nem acordos) e o local
  sem os pedidos de quadra (docs/65 §7.1).
- **Desligar uma aba não apaga nada** (`tabs_set` → `event_ops.tabs_off`,
  `tabsShown`, docs/65 §7.4): só tira a aba e o cartão do Painel de quem
  organiza; Competições fica enquanto houver torneio ou dia de jogo.
- **O fechamento do evento não grava nada** (`closingReport`, docs/65 §7.2):
  fonte que falhou vai para "Não deu para conferir", nunca vira "tudo certo".
- Os dias de jogo do evento seguem a lista por `event_admin_uids`: nunca troque
  `admin_uids` inteiro a partir da lista do evento (apagaria quem o dia nomeou).

- **O texto formatado é Markdown, nunca HTML.** Quem desenha é
  `MarkdownContent` (`skipHtml`, sem `rehype-raw`, link com
  `noopener noreferrer nofollow`): HTML embutido e `javascript:` não passam.
  Nunca troque por `dangerouslySetInnerHTML` nem acrescente `rehype-raw`.
- **Texto antigo não muda de cara**: a página passa `preserveBreaks`, que mantém
  as quebras de linha simples (`preserveLineBreaks`).
- Na capa e nas listas vai o resumo sem marcação (`plainTextExcerpt`).
- **Cada evento escolhe o que usa** (docs/59 §8.2): o mural nasce desligado
  (`walls/{chave}.enabled`) e a tela decide pelo espelho `wall_on` do evento ou
  do dia, gravado só pela ação `settings`; o financeiro (`finance_on`), as
  vagas, o link, os administradores e os lembretes já nasciam desligados. O
  cartão "O que este evento usa" (`v2/components/events/EventToolsCard.jsx`)
  fica na aba Dados do evento de "Gerir evento". Ferramenta nova do evento
  nasce desligada e entra nesse cartão.
- **O mural é só do servidor**: `wall_posts`, `wall_comments` e `walls` não têm
  regra. Nunca leia essas coleções do navegador nem acrescente regra a elas (o
  `firestore.rules` está no teto). Nenhum uid sai do servidor: cada item diz só
  `mine`.
- **Foto do mural só da pasta de quem publica** (`uploads/{uid}/mural/`) e do
  bucket do projeto — `validateWallPost` confere; aceitar URL qualquer faria do
  mural um hospedeiro de imagem de fora.
- **O dia de jogo de um evento de clube usa o mural do evento** (`alvoDia`
  resolve para o evento) e não mostra o cartão do dia.
- Coleção nova do mural entra na exclusão de conta (`coletarMural`, à mão — o
  guarda não enxerga coleção sem regra) e na exportação (ação `mine`).
- A régua (`domain/wall.js`) tem cópia no servidor com paridade: mexer num lado
  só quebra `functions/eventWall.parity.test.js`.
- **O link de convite é só do servidor**: `event_invite_links` não tem regra, o
  id é o SHA-256 do token e só `peek` aceita quem não entrou. Link inválido,
  vencido, trocado ou com a flag desligada responde igual (a resposta não é
  sonda).
- **O link basta** (`darPassagem`, docs/59 §4): abrir um link válido com a conta
  já deixa ver o evento (convite `invited`, `source: 'link'`) ou o dia de jogo
  (`member_uids` + `invited_uids`), esteja ou não na lista. Nunca exija estar
  na lista para quem chegou pelo link.
- **Entrar no dia de jogo pelo convite é do servidor** (`noDia`): põe o uid
  em `member_uids` **e** `invited_uids` e cria o participante no formato de
  `buildGameDayParticipant`. Sem `invited_uids`, o "Sair" de sempre tiraria a
  pessoa da leitura do dia; sem o formato, o sorteio leria campos faltando.
- **O convidado de fora do clube lê os dias de jogo do evento** (docs/59 §4.2,
  sem flag): `functions/eventGuestAccess.js` o põe em `member_uids` +
  `invited_uids` + `event_guest_uids` quando o convite nasce, no dia de jogo
  novo e ao abrir o evento; convite apagado tira só o que o evento deu. Na
  tela, o "Vou" da data de quem não é do clube vai sempre ao servidor
  (`date_join` pelo id), com ou sem o link ligado.
- Dia de jogo de arena e do jogo aberto não aceita link (vagas e quadra são da
  arena). O token nunca vai para outra URL (`helpLinkFor` o troca por `link`).
- A régua do convite (`domain/invite.js`) tem paridade em
  `functions/eventInvite.test.js`.
- **Quem fica com a vaga é UMA conta** (`allocateSeats`, paridade em
  `functions/eventSeats.test.js`): quem já está confirmado mantém o lugar e a
  fila ocupa o que sobra. `waitlist` só o servidor grava. Como o navegador
  ainda grava o convite direto, o gatilho `eventInviteSeats` refaz a conta a
  cada escrita. Ela precisa continuar determinística, senão o gatilho entra
  em laço.
- `event_settings` não tem regra. O acompanhante no convite guarda só
  adulto/criança, se joga, o nome e, se for uma conta, o `uid` — o e-mail
  fica no servidor (`event_email_invites`, docs/59 §5.1).
- **O financeiro é só do servidor**: `event_finance` e `event_dues` não têm
  regra. Ninguém se marca como pago (`declare` só informa); pagamento,
  estorno, dispensa e cancelamento são da organização e dos tesoureiros, com
  motivo e auditoria, e o estorno nunca apaga o pagamento.
- **Corrigir guarda o antes** (docs/59 §6 e §7.1): `pay_edit` (pagamento) e
  `entry_edit` (lançamento, só no evento — na `FedLedgerTab` o lápis aparece
  só com `isEventScope`) exigem motivo, gravam a versão de antes em `edits[]`
  e `editor_uids` (para a exclusão de conta). Estornado e contas fechadas não
  se corrigem; previsto segue previsto.
- **Quem paga por outros diz quem são** (docs/59 §6.1): `event_dues.people`
  e `covered_uids`; uma conta só fica paga em UM lugar (o servidor confere em
  `choose`, `staff_set` e `reopen`), quem foi incluído é avisado e vê
  `covered_by`, e a sugestão de modalidades a conta (`eventDueGuests` e o
  parâmetro `dues` de `eventPlayerPool`).
- **A situação e os valores são calculados** (`dueStatus`, `dueAmount`,
  `paidCents` — paridade em `functions/eventFinance.test.js`), nunca
  digitados. A escolha grava o preço do momento: mudar a tabela não reescreve
  quem já escolheu.
- **As contas do evento reaproveitam as da federação** (docs/59 §7): a aba
  Lançamentos é a `FedLedgerTab` com o escopo `eventAccountsEntity`
  (`accountsScope.js`), a régua do lançamento é `validateEntry` com
  `scope: 'event'`; `event_ledger` não tem regra. Nunca bifurque a aba nem
  lance `participations` (os pagamentos entram sozinhos por
  `duesIncomeItems`); o evento não tem extrato bancário (contaria duas vezes).
  Rateio e fechamento saem da mesma régua com paridade (`splitShares`,
  `accountsSummary`, `normalizeClosing`); fechadas, as contas não mudam.
- O comprovante só vem da pasta `uploads/{uid}/private/evento/` de quem informa
  e só sai pela ação `proof`; a tela nunca recebe o caminho. Coleção nova do
  financeiro entra na exclusão de conta (à mão, em `accountDeletion.js`) e na
  exportação (ação `mine`).
