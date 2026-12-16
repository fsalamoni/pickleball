# planner — sugerir e implementar modalidades e duplas

Flag `format_planner` (default OFF). Doc: `docs/61-SUGESTAO-E-EXCECOES.md` §12 a §15.

Dadas as pessoas (nível 2.0–8.0, categoria, turno), os turnos (horário e
quadras) e o ritmo de jogo, sugere até três cenários de modalidades: **Mais
jogos**, **Mais competitivo** e **Mais simples de rodar**. Sugerir não lê nem
grava o banco; **implementar** um cenário cria as modalidades e os dias de
jogo no evento pelos caminhos de sempre (§12.4).

| Arquivo | O que faz |
|---|---|
| `domain/formats.js` | `evaluateFormat(formato, n, { allowExceptions })`: o formato serve para `n` pessoas? Quantos jogos, horários de quadra, quadras, jogos por pessoa. Usa as regras do torneio (`americanoFits`, `etapaGroupSizes`, `bestGroupPlan`). |
| `domain/planner.js` | `suggestScenarios(...)`: divisões por turno (todos, categoria, nível, categoria e nível), combinações de formato, medidas e as três linhas de peso. |
| `domain/implement.js` | `scenarioActions(cenário, { turns, date, matchMinutes, people })`: o cenário vira ações (modalidade de simples com inscrições, modalidade de duplas vazia, dia de jogo com as pessoas); `stagesFor` dá as fases do torneio de cada formato. |
| `services/plannerApplyService.js` | `applyPlannerActions` (passo a passo, retomável pelo `progress`) e `undoPlannerActions` (apaga o que foi criado, menos o que já tem jogo). Usa `openEventTournament`, `createModality`, `createRegistration`, `createClubGameDay`, `addEventDate`, `addGameDayParticipant`. |
| `hooks/usePlannerApply.js` | Liga o serviço à tela e atualiza as listas do evento e do torneio. |
| `domain/draft.js` | O planejamento guardado (§12.5): `draftFromState`/`stateFromDraft` e `personTurn` (a marca de quem organiza vence a resposta do convite). `PLANNER_DRAFT_LIMITS` tem cópia em `functions/eventPlanner.js` (paridade). |
| `hooks/usePlannerDraft.js` | O planejamento e a pergunta do turno, pelo servidor (`eventManage`, ações `planner_*`; `event_planner` não tem regra). |
| `domain/pairs.js` | Sugerir duplas (§13): `suggestPairs` (aberta/mista/feminina/masculina; parelhas, nível parecido ou forte com iniciante; combinadas e "não pôr juntos"), `describePairs` (reconfere depois de uma troca à mão) e `swapPeople`. Puro. |
| `domain/counts.js` | Torneio avulso (§12.6): `peopleFromCounts` transforma "quantas pessoas espero" (categoria, faixa, turno) em pessoas de mentira para o motor; `COUNT_LIMITS`, `bandMidpoint`. Puro. |
| `domain/rosterGroups.js` | Dia de jogo grande (§14): `suggestRosterGroups` (grupos do Play pelo nível de quem veio, quadras repartidas) e `rosterGroupAssignments` (a conta do "Distribuir por nível"; sem nível vai ao grupo do meio). Puro. |
| `i18n/locales/` | Inglês e espanhol dos rótulos do motor e da tela. |

Telas: `src/v2/components/events/planner/EventPlannerDialog.jsx` (Gerir
evento → Jogos), `ImplementScenarioPanel.jsx` (o "Implementar") e
`EventTurnQuestion.jsx` ("Em que turno você joga?", na aba Participantes do
evento e no convite por link, só quando quem organiza ligou a pergunta).
"Sugerir duplas" é `src/v2/components/planner/PairsSuggestDialog.jsx`, aberto
por `ModalityPairsSuggest` (aba Inscrições de uma modalidade de duplas do
torneio, cria inscrições pelo `createRegistration`) e por `GameDayPairsCard`
(dentro do `GameDayModule`, grava `partner_id` por `setPlayParticipantPartners`).
No torneio avulso, `src/v2/components/planner/TournamentPlannerDialog.jsx`
(aba Modalidades) usa as mesmas peças (`PlannerParts.jsx`: turnos,
preferências, cenários) e o mesmo `ImplementScenarioPanel` com `tournament`
(`scenarioActions(…, { register: false })`, `applyPlannerActions({ tournamentId })`).
A sugestão de grupos mora no convite do `PlayGroupsCard`.

Outros esportes (docs/62 §5K): `domain/sportPlan.js` (ritmos, faixas de nível
e placar do esporte), `usePlannerGame.js` + `GameEditor` na tela;
`scenarioActions(…, { sport, pace })` grava o esporte e o placar no que cria.

Ao mexer:

- Exceções de formato só entram com `allowExceptions` (a tela passa a flag
  `format_exceptions`). O teste de cenários reprova exceção sem ela.
- Os números são estimativas (`ponytail:` em `formats.js`): o sorteio de
  verdade é o do torneio e do dia de jogo.
- `planner.scenarios.test.js` gera 300 eventos com semente fixa; se uma
  invariante quebrar, o caso que falhou vem na mensagem.
- Formato novo no planejador precisa de ação em `scenarioActions`/`stagesFor`;
  `implement.test.js` passa todo cenário sugerido por `normalizePhases`.
- Implementar não cria regra nem campo: se um caminho de "Novo jogo" mudar,
  o serviço daqui muda junto.
