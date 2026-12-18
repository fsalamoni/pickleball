# 57 — Ligas

> Flags `leagues_athletes`, `leagues_clubs`, `leagues_arenas`, `leagues_coaches`
> e `leagues_federations` — todas **desligadas** por padrão, ligadas pelo admin
> em **Painel admin → Funcionalidades → Ligas**. Módulo `src/modules/leagues/`
> (README lá), função `leagues` (`functions/leagues.js`).

## 1. O que é, e o que NÃO é

O **torneio** acontece num fim de semana: inscrições, sorteio, chave, pódio. A
**liga** é uma **temporada**: semanas, meses, um semestre ou um ano, com rodadas
no calendário e classificação acumulada. As duas ficam **lado a lado** e **não se
misturam** (pedido do dono, 2026-11-12):

- coleção própria (`leagues/**`), telas próprias (`/ligas`), função própria;
- nada do torneio foi tocado — `tournaments`, `tournament_*`, sorteio, ranking e
  as telas de torneio seguem bit a bit;
- a única ponte é um **atalho**: a lista de torneios mostra "Criar liga" (quando
  alguma flag de ligas está ligada) e a criação de liga oferece "Crie um torneio".
- o que as duas competições **dividem** mora no NÚCLEO, não num dos módulos (§9):
  a lista oficial de faixas (`core/domain/levelBrackets.js`), a regra de desempate
  (`core/domain/tiebreak.js`) e o editor da ordem
  (`v2/components/competition/TiebreakOrderEditor.jsx`). A liga não importa nada
  de `modules/tournament`, e o torneio nada de `modules/leagues`.

## 2. As cinco flags

Uma por **grupo de quem cria** (`LEAGUE_FLAG_BY_ORGANIZER`, `domain/leagueFlags.js`):

| Organizador | Flag | Quem pode criar em nome dele |
|---|---|---|
| Atleta | `leagues_athletes` | a própria pessoa |
| Clube | `leagues_clubs` | quem administra o clube (`my_role === 'admin'`) |
| Arena | `leagues_arenas` | quem gere a arena |
| Professor | `leagues_coaches` | quem tem perfil de professor |
| Federação | `leagues_federations` | a equipe com a permissão `competitions` |

- **Qualquer** flag ligada mostra a área **Ligas** (menu lateral + `/ligas`) para
  todos verem e se inscreverem (`leaguesVisible`). O admin da plataforma sempre vê.
- A flag gateia **criar**. Desligar não apaga nem esconde liga já criada: quem tem
  o link continua vendo, e a organização continua lançando placar.
- O servidor confere a flag do grupo na criação (`create`), lendo
  `platform_settings/global.feature_flags` — a tela não é a defesa.

## 3. Formatos

`LEAGUE_FORMAT_META` (`domain/leagueFormats.js`, cópia em `functions/leaguePolicy.js`
com paridade). **Disponíveis no PR 1:**

| Formato | Inscrição | Como joga |
|---|---|---|
| `divisional_pairs` — Duplas por divisão (padrão DUPR) | dupla fixa | pontos corridos dentro da divisão, uma rodada por data |
| `flex_pairs` — Liga flexível (DUPR Flex) | dupla fixa | idem, mas cada rodada tem prazo, as duplas combinam dia e local e quem joga lança o placar, que o outro lado confirma (§13) |
| `divisional_singles` — Simples por divisão | atleta | pontos corridos em simples |
| `ladder_individual` — Escada individual (King of the Court) | atleta | por SESSÃO: quadras de 4 ou 5 pela posição, um Americano em cada; o 1º sobe e o último desce (§10) |
| `ladder_pairs` — Escada de duplas | dupla fixa | por SESSÃO: grupos de 3 a 5 duplas pela posição, todos contra todos no grupo; a 1ª sobe e a última desce (§10) |
| `team_milp` — Equipes 4×4 mista (MiLP) | equipe de 2 homens e 2 mulheres | pontos corridos entre equipes; o confronto tem 4 jogos (feminina, masculina, mista 1, mista 2), um game cada; em 2 a 2, DreamBreaker (§11) |
| `team_milp_v3` — Equipes 3×3 (MiLP v3) | equipe de 3 | idem, com 3 jogos (A+B, B+C, A+C); não empata (§11) |
| `team_v4_gendered` — Equipes 4×4 do mesmo gênero | equipe de 4 da mesma categoria | idem, com 4 jogos de parceiros diferentes e DreamBreaker em 2 a 2 (§11) |

O mecanismo de "Em breve" (`available: false`) continua no domínio, mas hoje todo
formato é escolhível. As divisões das equipes usam a soma do DUPR (`dupr_sum`),
com o modelo da MiLP pronto em `MILP_DIVISIONS` (botão "Divisões da MiLP" no passo 4).

Os ids de formato, de status, de regra de divisão e de gênero são **gravados**:
nunca renomeie.

## 4. Dados

Tudo debaixo de `leagues/{liga}` — **uma regra de leitura** (`allow read: if
isAuthed()`) e **nenhuma escrita** pelo cliente.

| Documento | Campos principais |
|---|---|
| `leagues/{id}` | `name`, `description` (Markdown, até 5.000 — docs/26 §20), `city`, `state`, `location`, `format`, `entry_type`, `organizer {type,id,name}`, `status` (`draft`→`open`→`running`→`finished`, ou `cancelled`), `season`, `standings`, `visibility` (`public`/`unlisted`), `self_registration`, `admins[]`, `member_uids[]`, `ever_uids[]`, `entries_count` |
| `…/divisions/{id}` | `name`, `order`, `gender`, `rule {kind, bracket, label, min, max, allow_unrated, cap, individual_cap, unrated_value}`, `max_entries` |
| `…/entries/{id}` | `division_id`, `name`, `auto_name`, `players[{uid?, name, dupr?, gender?}]`, `player_uids[]`, `status` (`active`/`withdrawn`), `override`, `added_by` |
| `…/matches/{id}` | `division_id`, `phase: 'season'`, `round`, `side_a`, `side_b` (ids de inscrição), `games[{a,b}]`, `wo_winner`, `played_date`, `recorded_by`; nas equipes `games` tem um item por jogo do confronto, na ordem de `lines`, e `dreambreaker {a,b}` (opcional) decide o empate |
| `…/matches/{id}` na liga flexível | também `status: 'reported'` (lançado, a confirmar) ou `'disputed'` (contestado), `report {games, dreambreaker, side, by, played_date, at, at_ms, confirm_uids[]}`, `dispute {by, side, reason, at}` e, confirmado, `confirmed_by` (nulo com `auto_confirmed: true` quando valeu pelo prazo) (o `recorded_by` é quem lançou); `report`/`dispute` voltam a `null` quando o placar vale (§13) |
| `…/matches/{id}` no playoff | `phase: 'playoff'`, `round` (1 = primeira fase), `slot` (posição na fase), `third` (a disputa do 3º lugar), `seed_a`/`seed_b` (as cabeças, só na 1ª fase); o resto como na temporada (§12) |
| `…/matches/{id}` na escada | `phase: 'ladder'`, `session` (nº da sessão), `group` (quadra, a partir de 0), `round` (a volta DENTRO da quadra), `team_a[]`/`team_b[]` (ids de inscrição; na escada individual, a dupla da vez), `side_a`/`side_b` nulos; `scheduled_date` nulo (a data sai do calendário da sessão) |

- **Classificação e datas das rodadas são DERIVADAS**, nunca gravadas:
  `computeLeagueStandings(entries, matches, standings)` e `roundCalendar(season, n)`.
  Mudar a pontuação recalcula a tabela na hora; mudar o calendário muda as datas,
  não os jogos.
- `season`: `cadence` (`weekly`/`biweekly`/`monthly`/`custom`), `start_date`,
  `dates[]` (custom), `time`, `round_window_days`, `legs` (1 ou 2), `skip_dates[]`.
- `standings`: `mode` (`points` / `win_pct`, como na MiLP), `win`, `loss`, `wo_loss`
  (padrão 3/1/0) e `tiebreak_order` (lista de critérios; vazia ou ausente = o padrão
  da liga, `LEAGUE_DEFAULT_TIEBREAK_ORDER`: vitórias → confronto direto → saldo de
  games → saldo de pontos → pontos feitos). Ver §9.2.
- `rule.kind` da divisão: `open`, `bracket` (faixa da lista oficial, §9.1),
  `dupr_range` (a faixa digitada da primeira versão — continua valendo e editável
  na divisão que já a usa, mas não é mais oferecida) e `dupr_sum` (equipes).
- **Nenhum contato** na inscrição: conta, nome público, DUPR e a categoria do perfil.
- **Zero índice composto**: as consultas são de uma igualdade (`status in`,
  `member_uids array-contains`, `division_id ==`).

## 5. A função `leagues`

Callable da região SP (`exports.leagues` em `functions/index.js`), despacho pela
chave própria. Ações:

| Ação | Quem | O que confere |
|---|---|---|
| `create` | quem responde pelo organizador | flag do grupo, formato disponível, 1–12 divisões, nome ≥ 3 letras; nasce `draft` |
| `update` | quem gere | campos da lista fechada (`camposDaLiga`) |
| `status` | quem gere | a transição (`LEAGUE_STATUS_NEXT`); `open → draft` só sem inscritos |
| `division_save` / `division_remove` | quem gere | remover só divisão sem inscritos |
| `register` | o atleta | liga aberta, `self_registration`, divisão não lotada (vaga, repetição e contagem conferidas e gravadas numa TRANSAÇÃO — duas pessoas na última vaga não passam do limite), faixa de DUPR e categoria pelo PERFIL (`divisionEligibility`), ninguém duas vezes na divisão; a dupla recebe um aviso. Equipe: `teammateUids` (os outros `players − 1`) e a montagem do formato (`teamCompositionError`: 2+2 na MiLP, mesma categoria na v4) |
| `withdraw` | o próprio atleta ou quem gere | sem jogo gerado ⇒ apaga; com jogo ⇒ `withdrawn` (os placares seguem valendo para os adversários) |
| `entry_add` | quem gere | pode inscrever sem conta (só o nome) e **fora da regra da divisão**: como no torneio, a organização vê o motivo como aviso e inscreve assim mesmo — o servidor marca `override: true` sozinho quando não cabe (§9.3) |
| `session` | quem gere | só escada: gera a próxima sessão com quem veio (`present`, ids de inscrição ativos; ausente = todos), na ordem da escada; número que não fecha é recusado; sessão sem nenhum placar é REFEITA, com algum placar só depois de fechada; avisa cada atleta da quadra; com a liga aberta, começa a temporada |
| `schedule` | quem gere | gera os jogos da divisão em pontos corridos (recusado na escada) (`roundRobin`, método do círculo; folga quando é ímpar); refazer só sem placar lançado; com a liga aberta, começa a temporada |
| `result` | quem gere | `validateResult`: até 5 games, 0–99, sem empate, ou W.O.; nas equipes (`resultRules`) exatamente um game por jogo do confronto e, no empate, o `dreambreaker`; `clear` apaga. No playoff, mudar ou apagar o placar APAGA a fase seguinte ainda sem placar (ela sai de novo) e é recusado se ela já tiver placar |
| `report` | quem joga | só na liga flexível (`self_report`), liga em andamento, jogo da temporada sem placar: um lado lança (`validateResult` do formato, nunca W.O.); quem lançou corrige enquanto o outro não responde; avisa o outro lado |
| `confirm` | quem joga | o OUTRO lado: `accept: true` vale o placar (como se a organização lançasse); senão `reason` (3–300 letras) contesta e avisa a organização e quem lançou. O `result` da organização sempre vence |
| `playoff` | quem gere | liga em andamento, fora da escada, `season.playoff.enabled`: sem chave, monta a 1ª fase com `seeds` (inscrições ATIVAS da divisão na ordem da tabela que a tela mostra); com a fase fechada, gera a próxima (e a disputa do 3º lugar junto da final); `reseed` refaz a chave enquanto nenhum jogo dela tem placar; avisa os atletas da fase (§12) |
| `staff` | quem gere | até 10 organizadores; o criador não sai |

**Quem gere** (`podeGerir`, espelhado no cliente por `canManageLeague`): a lista
`admins`, o admin da plataforma e — pelo organizador — o admin do clube, o gestor
da arena ou a equipe `competitions` da federação. Para atleta e professor só a
lista `admins`.

Grava `audit_logs` na criação, na troca de status, ao gerar rodadas, ao lançar
ou apagar placar e ao mudar a organização (`league_created`, `league_status`,
`league_schedule`, `league_session`, `league_playoff` (com as cabeças na 1ª fase), `league_result_reported`, `league_result_confirmed`, `league_result_disputed`, `league_result`, `league_result_cleared`, `league_staff`).

## 6. Telas

| Rota | Tela |
|---|---|
| `/ligas` | `V2Leagues` — "Abertas a todos" e "Minhas ligas" (`?aba=minhas`); a faixa de região nas abertas; as encerradas e canceladas atrás de "Ver as N ligas encerradas"; "Criar liga" e "Criar torneio" |
| `/ligas/criar` | `V2CreateLeague` — 5 passos: organizador, formato, temporada e pontuação (com a ordem do desempate), divisões ("Uma divisão por faixa de DUPR" monta as cinco faixas numéricas da lista oficial), dados; ao lado, a prévia da liga. Ao criar, abre a gestão |
| `/ligas/:id/:tab?` | `V2League` — `visao`, `classificacao`, `rodadas`, `playoff` (só com o playoff ligado, `LeaguePlayoff`) e `inscritos`. Na escada as abas se chamam **Escada** (`LeagueLadder`) e **Sessões** (`LeagueSessions`) — os valores de aba são os mesmos. O antigo `gerir` redireciona para a gestão, com o `?secao=` |
| `/ligas/:id/gerenciar` | `V2LeagueAdmin` — a gestão, só para quem gere (os outros voltam à página da liga): `?secao=situacao|dados|temporada|divisoes|inscricoes|rodadas|equipe` (`LeagueManage`); na escada, Sessões é a chamada (`LeagueSessionPanel`) |

Componentes em `src/v2/components/leagues/`. Sem nenhuma flag ligada, as rotas
redirecionam para `/torneios` (`LeaguesGate`). Os valores de aba e de `?secao=`
são contrato de link.

## 7. LGPD

- **Exportação** (Configurações → Exportar): bloco `leagues` com cada liga por onde
  a pessoa passou e as inscrições dela (`collectLeagueExport`).
- **Exclusão de conta** (`coletarLigas` em `functions/accountDeletion.js`): a liga e
  os jogos ficam (são o histórico dos adversários); a pessoa sai de `member_uids`,
  `admins` e `ever_uids` e, nas inscrições, vira "Atleta removido", sem a categoria.

## 8. Ainda não (decisões e próximos PRs)

- **Ranking e DUPR**: decidido pelo dono em 2026-11-13 — os jogos de liga contam
  e vão ao DUPR com as regras dos torneios (§14).
- **Unificar contas** (Painel admin → Cadastros → Contas excluídas): resolvido
  em 2026-11-13 — a unificação leva as inscrições, as escalações e a presença
  na liga (§14.1).
- **Os números do atleta** (perfil, Meu desempenho, confronto direto,
  gamificação): resolvido em 2026-11-13 — os jogos de liga entram (§14.2).
- **Carreira, troféu e "Próximos"**: decidido pelo dono em 2026-11-13 — a liga
  entra na linha do tempo da Carreira, os três primeiros de cada divisão levam
  troféu e os jogos de liga sem placar aparecem em "Próximos" (§14.3).

## 9. Padrões compartilhados com o torneio (2026-11-12)

Pedido do dono: aproveitar na liga os padrões, campos e itens que já existem,
sem misturar os dois módulos.

### 9.1 Faixa de nível: a lista OFICIAL

A lista de faixas da Carreira virou a lista oficial da plataforma, em
`src/core/domain/levelBrackets.js` (`LEVEL_BRACKETS`, `LEVEL_BRACKET_LABEL`,
`bracketRange`, `levelBracketOptions`, `levelBracketText`, `levelVsBracket`). A
Carreira reexporta dela (os valores gravados em `career_events.level_bracket` são
os mesmos). As faixas numéricas (`2.000-2.999` … `4.500+`) têm faixa de DUPR;
as descritivas (iniciante, intermediário, avançado, pro, aberta, outra) são nome e
não barram ninguém.

Onde ela vale hoje:

| Onde | Campo | Como |
|---|---|---|
| Carreira | `career_events.level_bracket` | a mesma de sempre |
| Divisão da liga | `rule: { kind: 'bracket', bracket }` | a faixa numérica confere o DUPR do perfil (média da dupla); a descritiva é o nome |
| Modalidade do torneio | `tournament_modalities.skill_level` | o seletor oferece a lista oficial; os valores antigos (`beginner` … `pro`, `intermediate_plus`, `elite`) seguem gravados e aparecem com o nome de sempre. O aviso de nível da inscrição compara o DUPR do perfil com a faixa — só avisa, nunca barra |
| Convite de jogo (`open_games.level`) | `level` | o convite novo grava a faixa oficial; o antigo (código do nivelamento) continua aparecendo |

Onde ela **não** entra, de propósito: o **nível declarado** da pessoa no cadastro
(`leveling`, é o nível dela, não uma faixa de evento); o **mínimo e o máximo** do
jogo aberto da arena e dos grupos do Play (são pontos na régua 2.0–8.0 em degraus
de 0,5, conferidos pela régua única — uma faixa como 3.000–3.499 não cabe nesses
degraus sem mudar o que está gravado); dificuldade de treino e níveis de árbitro
(outros conceitos). Nada foi migrado.

### 9.2 Desempate configurável

A regra de desempate do torneio (`tiebreak.js`, USA Pickleball 12.C.4, mini-tabela
recalculada a cada nível) mudou para `src/core/domain/tiebreak.js`; o caminho
antigo em `modules/tournament/domain/` só reexporta. A liga usa a MESMA função
(`rankByOfficialCriteria`) dentro de cada bloco de mesmos pontos (ou mesmo
aproveitamento), e a ordem é configurável com o MESMO editor do torneio
(`TiebreakOrderEditor`: ordens prontas, subir, descer, tirar, acrescentar,
"Voltar ao padrão"). A tabela diz embaixo a ordem que está valendo. O servidor
filtra a ordem gravada pelos nove critérios conhecidos (`tiebreakOrder` em
`functions/leaguePolicy.js`, com paridade).

Desde 2026-12-13 (a mesma correção do torneio, docs/26 §3.2): o confronto
direto só vale quando todos os empatados já se enfrentaram, o mesmo número de
vezes (`headToHeadComplete`) — numa liga em andamento quem ainda não jogou com
os empatados não cai mais para trás de quem tem saldo pior. Embaixo da tabela,
**"Como os empates foram decididos"** (`TiebreakNotes`) diz, para cada par
vizinho com os mesmos pontos, o critério que os separou (`computeLeagueStandings`
grava `tiebreak_next` em cada linha, pela MESMA conta da ordem).

### 9.3 Inscrição pela organização como exceção

Como na inscrição de torneio: a organização vê, antes de inscrever, se a dupla
ou o atleta não cabe na divisão (faixa de DUPR, categoria, soma do time), com o
motivo — e pode inscrever assim mesmo. Não há mais o interruptor "por exceção":
o servidor confere e marca `override: true` quando não cabe. Quem não tem conta
entra sem DUPR e sem categoria, e a tela pede para conferir.

## 10. Escada (King of the Court e escada de duplas)

Pedido do dono: o King of the Court usa o padrão do **Americano** que já existe no
torneio e no dia de jogo. A divisão em grupos e o rodízio de parceiros foram para
o núcleo (`core/domain/americanoGroups.js`: `americanoFecha`,
`americanoGroupSizes`, `americanoCourtMatches`) e o Americano em etapas do torneio
importa de lá (`etapaGroupSizes`) — a liga não importa nada do torneio.

- **A escada é DERIVADA, nunca gravada** (`computeLadder`, `leagues/domain/leagueLadder.js`,
  cópia em `functions/leagueLadder.js` com paridade em `leagueLadder.parity.test.js`).
  Ordem inicial: média do DUPR das inscrições (sem DUPR, no fim), depois a hora da
  inscrição. Quem se inscreve depois de uma sessão começar entra **embaixo**, antes
  daquela sessão.
- **Sessão**: os presentes, na ordem da escada, são cortados em quadras
  (`buildSessionGroups`): na individual, quadras de 4 ou 5 (o menor desvio de 4,
  as maiores em cima) jogando um Americano — com 4, três jogos; com 5, cinco jogos
  e cada um descansa um; na de duplas, grupos de 3 a 5 duplas em todos contra
  todos. Número de presentes que não fecha (6 ou 7 na individual) é recusado, e a
  tela diz com quantos fecha (`ladderNearestFits`).
- **Sobe e desce**: com TODOS os placares da sessão lançados, em cada fronteira de
  quadras o último da de cima troca com o 1º da de baixo. **Quem falta fica no
  lugar**: os presentes são recolocados só nas posições que já ocupavam.
- **Quem fica à frente na quadra**: vitórias → saldo de pontos → pontos feitos por
  padrão, configurável em Temporada (`standings.tiebreak_order`, o MESMO editor do
  torneio com `allowedKeys`); confronto direto não entra (na quadra o parceiro
  muda a cada jogo); empate em tudo fica com quem estava acima.
- **Refazer**: sessão sem nenhum placar pode ser gerada de novo com outra chamada;
  com algum placar, a próxima só sai quando a atual fecha. Corrigir um placar de
  sessão antiga refaz a escada daí em diante (é derivada), mas não refaz as quadras
  das sessões já geradas.
- Na escada não há pontos por vitória nem turnos: a Temporada mostra só o
  calendário de sessões e o desempate da quadra.

## 11. Equipes (MiLP 4×4 mista, v3 e v4)

Os três formatos de equipe jogam como os de duplas por divisão — pontos corridos
na divisão (ação `schedule`), rodadas no calendário —, mas quem se enfrenta são
EQUIPES, e o jogo da rodada é um CONFRONTO de vários jogos de duplas.

- **Inscrição**: quem inscreve escolhe os companheiros (`PersonPicker`, a lista da
  plataforma) e dá o nome da equipe. A montagem é conferida pela categoria do
  PERFIL (`teamCompositionError`, cópia no servidor com paridade): na MiLP 2
  homens e 2 mulheres; na v4 todos da mesma categoria; na v3 livre. Categoria
  desconhecida não vira palpite (`gender_unknown`). A organização inscreve fora
  da montagem como no torneio — aviso na tela e `eligibility.override`.
- **Divisão**: soma do DUPR da equipe (`dupr_sum`, teto da soma, teto individual e o
  valor de quem não tem DUPR), com as divisões da MiLP prontas (`milpDivisions`).
  A faixa oficial (`bracket`) também vale, pela média da equipe.
- **Confronto**: `lines` de `LEAGUE_FORMAT_META` — MiLP: duplas femininas,
  duplas masculinas, mista 1 e mista 2; v3: A+B, B+C, A+C; v4: 1+2, 3+4, 1+3,
  2+4. Um game por jogo (a MiLP joga até 21). Vence quem ganhar mais jogos; em 2 a
  2 (MiLP e v4) decide o **DreamBreaker** — simples em rodízio, todos da equipe
  jogam, troca a cada 4 pontos, até 21. O placar do DreamBreaker é gravado em
  `dreambreaker` e só vale no empate (fora dele o servidor grava `null`).
- **Tabela**: por aproveitamento por padrão (como a MiLP; a organização troca no
  passo 3). Vitória e derrota contam o CONFRONTO; "games" são os jogos ganhos do
  confronto e os pontos somam os jogos — o DreamBreaker decide quem venceu, mas
  não entra no saldo.
- **Escalação** (`matches.lineups`, opcional): quem jogou cada linha,
  `[{ a: [uid, uid], b: [uid, uid] } | null]`, uma posição por linha. A tabela
  não depende dela; o ranking e o DUPR sim (§14): linha sem escalação conta só na
  tabela da liga. Só a organização a grava, junto com o placar (`result`), e o
  servidor confere que cada dupla são dois atletas DA equipe daquele lado (com
  conta). A tela sugere pela ordem da equipe (A+B, 1+3…) e, na MiLP, pela
  categoria do perfil (as duas mulheres, os dois homens, as mistas 1ª+1º e
  2ª+2º — `suggestedLineup`); atleta sem conta ou categoria desconhecida deixam
  a linha em branco. W.O. e placar apagado gravam `null`.

## 12. Playoff (o mata-mata do fim da temporada)

Ligado em **Temporada** (`season.playoff`: `enabled`, `size` 2 | 4 | 8,
`third_place`), em qualquer formato menos a escada. A aba **Playoff** aparece
com ele ligado.

- **A chave** sai da classificação da temporada (`computeLeagueStandings`, sem
  quem desistiu): os N primeiros, cortados ao que a divisão permite
  (`playoffSize`: 6 inscritos num playoff de 8 viram 4). Cruzamento clássico
  (`playoffFirstRound`): 1 × último, e a 1ª e a 2ª cabeça só se cruzam na final.
  A tela mostra a tabela e manda a ordem; o servidor confere que são inscrições
  ATIVAS da divisão, e quem organiza responde por ela (vai para a auditoria).
  Jogo da temporada sem placar não segura a chave — a tela avisa quantos faltam.
- **Fase a fase**: a próxima fase nasce dos vencedores quando a atual fecha
  (`playoffState`: `none` → `playing` → `ready` → `done`), com a disputa do
  3º lugar junto da final (chave de 4 ou 8). Campeão, vice e 3º são DERIVADOS
  dos placares — nada é gravado além dos jogos. A conta tem cópia no servidor
  (`functions/leaguePlayoff.js`, paridade `leaguePlayoff.parity.test.js`).
- **Corrigir um placar** de uma fase já seguida: com a fase seguinte sem placar,
  ela é apagada e sai de novo com os vencedores certos; com placar, a correção é
  recusada (apague antes o placar da fase seguinte). "Refazer a chave pela
  tabela" só enquanto nenhum jogo do playoff tem placar.
- Nas **equipes** o jogo do playoff é o confronto de sempre (as linhas e o
  DreamBreaker do formato). A classificação da temporada não conta o playoff.

## 13. Liga flexível: quem joga lança, o outro lado confirma

Na `flex_pairs` (`self_report: true` no formato, cópia no servidor com paridade)
as duplas combinam dia e local, e o placar é delas:

1. Um lado lança (`report`): o jogo fica **A confirmar** e o outro lado é avisado.
   Quem lançou pode corrigir enquanto o outro não responde. W.O. não — esse é da
   organização.
2. O outro lado **confirma** (o placar vale e entra na tabela) ou **contesta**
   dizendo o que está errado (o jogo fica **Contestado**, a organização e quem
   lançou são avisados). Contestado, qualquer lado lança de novo.
3. A organização sempre pode lançar ou corrigir pelo `result`, que vence e limpa
   o lançado e a contestação.

Só quem está numa das inscrições do jogo lança ou confirma (o servidor confere
pelas inscrições, nunca pela tela). Placar a confirmar não conta na tabela. No
playoff o placar é sempre da organização.

4. **Sem resposta no prazo, o placar vale.** A varredura
   `leagueAutoConfirmWorker` (a cada hora) confirma o placar lançado há
   `AUTO_CONFIRM_HOURS` (72 h, cópia no servidor com paridade) sem resposta,
   como se o outro lado confirmasse (`confirmed_by: null`, `auto_confirmed: true`),
   e avisa os dois lados. O prazo é dito no aviso e na tela.
5. **Minha área.** A liga guarda `pending_confirm { uid: n }` — quantos placares
   cada conta tem a confirmar —, refeito pelo servidor a cada lançamento,
   confirmação, contestação, correção da organização e confirmação pelo prazo
   (a partir de `report.confirm_uids`, os uids do outro lado no momento do
   lançamento). A faixa "Precisa de você" soma as ligas em andamento
   (`myLeaguePending`) e leva à aba Rodadas (ou a `/ligas` com várias). Só
   uids: nenhum dado pessoal no documento público.
6. **Início.** O card "Ligas" (`ligas`, escolhido pela pessoa em Personalizar,
   `HomeLeaguesCard`) mostra até 3 das minhas ligas em andamento ou com
   inscrição aberta (`homeLeagueRows`), com "{n} placares para confirmar" em
   destaque. A ajuda é o artigo `ligas` da Central de Ajuda (com as pistas
   `/ligas`, `/ligas/*` e `/ligas/*/*`).

## 14. Ranking e DUPR (2026-11-13)

Decisão do dono: **a liga vai ao ranking e ao DUPR com as mesmas regras dos
torneios**. Nada do torneio mudou — a liga entra como uma FONTE a mais, lida pelo
servidor (`functions/leagueRanking.js`), sem coleção, índice nem regra nova.

| Regra | Torneio | Liga |
|---|---|---|
| Quando vale | do lançamento do placar | idem: `matches.status == 'done'`; placar a confirmar (`reported`/`disputed`) não |
| O que fica de fora | rascunho, cancelado, privado, arquivado | rascunho e cancelada (`LEAGUE_RANKING_STATUSES` = aberta, em andamento, encerrada); cancelar TIRA o que já contou (o recálculo é integral) |
| Atleta sem conta | a partida sai para todos | idem (`sem_conta`) |
| W.O. | não vai ao DUPR nem ao 2.0–8.0; no nacional e no de duplas vale a regra do admin para o motivo (`wo_reason`, docs/18 §12) | idem: a organização escolhe o motivo no placar (`matches.wo_reason`, gravado pela ação `result`) |
| Equipes | cada jogo de duplas do confronto | cada LINHA com escalação (`sem_escalacao` sem ela); o DreamBreaker não vai |
| Grupo do DUPR | fixo / equipes / Americano | `leagueDuprBucket`: equipes → `tournament_team`, escada individual → `tournament_rotation`, o resto → `tournament_fixed` (cópia no cliente com paridade) |

- **Ranking**: `loadLeagueGames` lê as ligas que valem e, de cada uma, as
  inscrições, os jogos decididos e as divisões — consultas por liga, nunca
  `collectionGroup` (pediria índice). `normalizeMatches` soma os jogos com
  `source: 'league'`; o relatório do recálculo ganha `liga: { lidas, usadas,
  por_motivo }` (sem conta, sem escalação, sem vencedor), que o painel admin
  mostra (`describeRankingExclusions`). A escada individual entra pela dupla da
  vez (`team_a`/`team_b`).
- **Gatilhos**: `recomputeRankingOnLeagueMatch` (jogo de liga, só quando muda
  um resultado que vale — `leagueMatchChanged`) e
  `recomputeRankingOnLeagueChange` (liga que muda de elegibilidade). A
  recuperação (`catchUpPlatformRankings`) conta os jogos decididos e a
  assinatura das ligas (`league_matches`, `league_hash` na impressão).
- **DUPR**: o envio automático (`duprSubmitWorker`) gera um candidato por jogo
  (por linha nas equipes): identificador `pr:lg:{liga}_{jogo}[_{linha}]`
  (`DUPR_ID_KIND.LEAGUE_MATCH = 'lg'`), `origin: 'league'`, `playType:
  'TOURNAMENT'`, carência do torneio, evento = nome da liga, chave = divisão,
  data = o dia do jogo (`scheduled_date`) ou o do lançamento. Quem cria a liga
  escolhe enviar quando a política deixa (`leagues.dupr_submit`, em Gerir →
  Dados, o mesmo `DuprSubmitChoice` do torneio); `null` = o padrão. As
  partidas ficam no livro `dupr_submissions` como as de torneio, e o
  organizador (`organizer_uid` = `creator_uid`) as vê.
- **Tela**: a visão geral diz que os jogos contam; o editor de placar das
  equipes pede a escalação de cada linha e avisa que linha sem escalação conta só
  na tabela.

### 14.1 Unificar contas leva a liga (2026-11-13)

A exclusão de conta tira a pessoa das listas da liga e deixa o uid nas
inscrições e nas escalações (é o histórico dos adversários). A unificação
(`adminMergeAccountHistory`, `functions/accountMerge.js`, passo "Ligas")
devolve isso à conta que fica:

| Onde | O que muda |
|---|---|
| `leagues/{id}/entries` | `player_uids` e `players[]` (uid; "Atleta removido" volta a ser o nome; a categoria que a exclusão limpou volta do perfil); o nome automático da inscrição é refeito |
| `leagues/{id}/matches.lineups` (só equipes) | o uid em cada linha — é a escalação que leva a linha ao ranking e ao DUPR |
| `leagues/{id}` | `ever_uids` e, com inscrição ativa, `member_uids` (a liga volta a "Minhas ligas") |

- **Conflito bloqueia**: as duas contas na mesma inscrição, ou com inscrição
  ativa na mesma divisão (jogaram, ou jogariam, uma contra a outra).
- **Organizar não é transferido** (`admins`, `creator_uid`), como no torneio.
- A liga é achada pelas INSCRIÇÕES (a exclusão tirou a conta de `ever_uids`):
  a unificação percorre as ligas, uma consulta por liga — sem índice novo. Se as
  ligas passarem de centenas, o caminho é o índice de grupo de coleção em
  `entries.player_uids`.
- Placar a confirmar (`pending_confirm`, `report.confirm_uids`) não é migrado:
  a conta excluída não confirma, e o placar vale sozinho em 72 h (§13).

### 14.2 Os jogos de liga nos números do atleta (2026-11-13)

🐞 O ranking contava os jogos de liga e o próprio atleta não os via: perfil
com "0 jogos", Meu desempenho sem eles, confronto direto vazio — o mesmo
defeito do dia de jogo em docs/18 §10.1. Agora há UMA leitura,
`listLeagueActivityOf(uid)` (`leagueService.js`; consulta `leagueActivityQuery`,
a mesma chave em toda tela — os jogos decididos são a parte `games`, lida por
`useLeagueGamesOf`/`fetchLeagueGames`), e UMA régua, `leagues/domain/leagueRankingGames.js`:

- `leagueMatchGames` é CÓPIA da função do servidor, com paridade
  (`leagueRankingGames.test.js` roda as duas sobre os mesmos jogos);
- `leagueGamesOfPlayer` devolve os jogos da pessoa no formato dos jogos de
  dia de jogo (`games/domain/myGames.js`), com `source: 'league'`, `leagueId`,
  `ranked` e `outReason` (`liga_sem_conta`, `liga_fora`).

| Onde | O que entra |
|---|---|
| Meu desempenho (`usePlayerStats`) e "Meus jogos" | TODOS os jogos decididos, inclusive os fora do ranking (marcados, com o motivo no card "não estão no ranking") |
| Perfil do atleta (`useAthleteProfile`), confronto direto (`useHeadToHead`) | só os que o ranking conta (`ranked`); o perfil ganha "Jogos recentes em ligas" |
| Gamificação (`useGamificationEngine`, `useGameRecords`) | datas de jogo (sequência), adversários e os registros com `source: 'league'` |

- Nas equipes só existe "meu jogo" na linha COM escalação: sem ela ninguém sabe
  quem jogou. W.O. conta como jogo, sem placar.
- A leitura é por inscrição da pessoa (`ever_uids` → `entries.player_uids` →
  divisões e jogos dessas inscrições), nunca a liga inteira; zero índice
  (uma igualdade ou um `in`/`array-contains-any` por consulta).
- **Falha não é vazio**: a leitura que falha FALHA a consulta — o perfil mostra
  "—", Meu desempenho o erro com "Tentar de novo", "Meus jogos" diz que o
  histórico está sem os jogos de liga, e o confronto direto marca `incompleto`.
- A avaliação pós-jogo não vale para jogo de liga (`matchKey: null`): o servidor
  só confere a chave de torneio e de dia de jogo publicado.

### 14.3 A liga na Carreira, na estante e em "Próximos" (2026-11-13)

Pedido do dono: a liga entra na linha do tempo da Carreira, dá troféu aos três
primeiros e marca os jogos em "Próximos". Tudo DERIVADO do que a liga já
guarda — zero coleção, zero campo, zero índice, zero regra.

**Uma leitura para a vida da pessoa na liga.** `listLeagueActivityOf(uid)`
(consulta `leagueActivityQuery`, chave `['leagues','activity-of',uid]`)
devolve `{ games, upcoming, seasons }` com as mesmas leituras de §14.2 mais as
divisões. Cada tela recorta a sua parte (`useLeagueGamesOf` com `select`,
`fetchLeagueGames` para `qc.fetchQuery`, `useMyLeagueActivity`): Meu
desempenho, perfil, confronto direto, gamificação, "Próximos" e a Carreira
dividem UM pedido.

| O quê | Regra (`leagues/domain/`) | Onde aparece |
|---|---|---|
| **Próximos** | `leagueUpcomingOfPlayer` (`leagueActivity.js`): jogo `scheduled` sem vencedor, de liga aberta ou em andamento, das inscrições ATIVAS da pessoa; jogo contra quem saiu fica de fora. Data = `scheduled_date` do jogo ou a da RODADA no calendário (`roundCalendar`); playoff e escada sem data ficam "a combinar", por último | Meu desempenho → Meus jogos → **Próximos** (junto com os de torneio, pela data) e Carreira → **Próximos** → "Jogos das suas ligas" |
| **Participação** | `leagueSeasonsOfPlayer`: uma por inscrição (divisão), com começo, fim (o último placar, quando a liga encerrou) e a campanha; rascunho e cancelada não entram; quem saiu sem jogar não tem história | Carreira → linha do tempo (origem `liga`, docs/54 §4.2) |
| **Pódio** | `leagueDivisionPodium` (`leaguePodium.js`): só liga ENCERRADA — playoff concluído (final + 3º lugar), ou a tabela, ou o topo da escada; quem saiu não sobe | Estante de troféus, aba **Ligas** (docs/43 §2), o degrau na linha do tempo e a medalha no resumo da temporada |

- O troféu é da inscrição inteira (dupla ou equipe) e a conta é conferida pelo
  uid do atleta na inscrição. `listLeaguePodiumSourcesOf` lê só ligas
  encerradas e só as divisões em que a pessoa jogou.
- Nas equipes, em "Próximos" o lado da pessoa é a EQUIPE (a escalação só
  existe depois do jogo).
- **Falha não é vazio**: a liga que não carregou é dita em "Próximos" (nunca
  "nenhum jogo agendado"), na estante ("Ficou de fora: as ligas") e na linha do
  tempo (`faltou`).
- O torneio não importa nada disso e a liga não importa nada do torneio: quem
  junta os dois é o módulo de troféus, a Carreira e as telas.

## 15. O mesmo desenho do torneio (2026-11-14)

Pedido do dono: liga e torneio "o mais semelhantes possível, com as mesmas
ferramentas", respeitadas as diferenças. O torneio é a referência; as peças
que os dois usam moram em `src/v2/components/competition/` (nenhum dos dois
módulos importa do outro):

| Peça | O quê | Torneio | Liga |
|---|---|---|---|
| `CompetitionHero` | a capa escura (ícone, título, selos, três fatos, nota, ações); o torneio tem a própria, `TournamentHero` (docs/26 §30) | — | `V2League` |
| `CompetitionTabs` | a barra de abas em pílula (teclado pelas setas); `variant="dark"` só no torneio | abas do torneio e "Públicos / Meus" | abas da liga e "Abertas / Minhas" |
| `CompetitionAdminHeader` + `CompetitionAdminHub` | o cabeçalho compacto da gestão; a faixa escura só aparece onde explica algo (torneio de evento, equipe — docs/26 §25) | `V2TournamentAdmin` | `V2LeagueAdmin` |
| `CompetitionCard` | o cartão da lista | `V2Tournaments` | `V2Leagues` |
| `CompetitionCreateHero` + `CompetitionStepper` + `CompetitionWizardFooter` | a coluna com a prévia, os passos e Cancelar/Voltar/Avançar/Criar da criação | `V2CreateTournament` | `V2CreateLeague` |
| `CompetitionOverview` (`SummaryTile`, `InfoSurface`, `RankingRule`, `CapacityBar`, `CriteriaCard`) | as peças da visão geral e o cartão escuro "Critério de classificação" | `V2OverviewBlock` | `LeagueOverview` |
| `CompetitionText` (`CompetitionTextField`, `CompetitionAbout`, `ExpandableCompetitionText`) | a descrição: editor com barra e leitura formatada, com as quebras de linha (docs/26 §20) | criar, aba Geral, observações da modalidade, "Sobre o torneio", `/p/:id` | criar, Gerir → Geral, "Sobre a liga" |

O que mudou na liga para ficar igual:

- **Gestão numa página própria**, `/ligas/:id/gerenciar` (como
  `/torneios/:id/gerenciar`), com as seções na `V2SectionNav`. A aba "Gerir"
  saiu da página da liga; o botão é "Gerenciar liga" na capa, e o link antigo
  `/ligas/:id/gerir?secao=…` redireciona. Os links que o servidor manda
  (`/ligas/{id}`, `/rodadas`, `/classificacao`, `/playoff`) não mudaram.
- **Visão geral no desenho do torneio**: o cartão escuro do panorama
  (divisões, inscrições ativas, acesso, temporada com o calendário, local,
  como se joga, pontuação) e o cartão **Critério de classificação**, que lista
  a regra da tabela e os critérios de desempate **na ordem configurada na
  liga** — a mesma `leagueTiebreakOrder`/`ladderTiebreakOrder` da tabela.
- **Divisões como as modalidades**: um card por divisão com a faixa, as vagas
  (barra de ocupação), os jogos com placar, "Você está inscrito" e "Sair da
  liga". **"Inscrever-se" abre o diálogo** (`LeagueRegisterDialog`) já na
  divisão escolhida, como o "Inscrever-se" da modalidade.
- **Lista**: a mesma barra de abas (`?aba=minhas`), a mesma faixa de região
  nas abertas e as encerradas guardadas atrás de um botão, como nos torneios.
- **Criação**: a mesma coluna da esquerda com a prévia que se atualiza e os
  mesmos botões do assistente.

Diferenças que ficam de propósito: a liga não tem taxa de inscrição, código
de acesso nem página de modalidade; o critério da escada é "posição na escada"
antes dos desempates. Guarda de comportamento:
`src/v2/components/leagues/LeagueOverview.runtime.test.jsx`.

### 15.1 Os irmãos (2026-11-14)

- **As mesmas peças, de verdade**: a visão geral do torneio deixou as cópias
  locais (`InfoSurface`, `RankingRule`, `SummaryTile`, a barra de vagas) e
  monta as de `competition/`; o cartão do critério é `CriteriaCard` nas duas.
  `src/core/guards/competicaoMesmasPecas.test.js` reprova peça de
  `competition/` redeclarada em outro lugar.
- **Dicas da liga**: guias `inscrever-em-liga`, `criar-liga` e
  `desempate-da-liga` e pontos nas telas `/ligas`, `/ligas/:id`,
  `/ligas/:id/gerenciar` e `/ligas/nova`, todos atrás das cinco flags
  `leagues_*`. Âncoras novas: `liga-aba-<seção>` (barra de seções da gestão),
  `liga-temporada-salvar`, `criar-liga-<passo>`, `criar-liga-avancar`,
  `criar-liga-criar` — são contrato (docs/32 §8).
- **Ajuda**: o artigo das ligas ganhou o item DESEMPATE (onde se troca a
  ordem e onde ela aparece).
- Os nomes dos critérios do editor saem traduzidos em inglês e espanhol.

## 16. Liga de outro esporte (2026-12-16)

Etapa 6 dos esportes de raquete (`docs/62-MULTI-ESPORTES.md` §5L). A liga
inteira é de um esporte, escolhido no passo "Formato" de "Criar liga"
(`useNewSportChoice` + `SportPicker`, só com mais de um esporte liberado).

- **Dado**: `leagues.sport` (opcional; pickleball não grava; só o servidor
  grava, conferindo a flag `sport_<id>`; não muda depois de criada). A regra de
  divisão ganha o tipo `sport_level` (`{ kind, levels: [ids do esporte],
  allow_unrated }`, até 20 níveis) e o atleta inscrito guarda `level` (o nível
  declarado em `users.sport_levels`, nunca o de pickleball) no lugar de
  `dupr`.
- **Régua**: `divisionRuleKinds(outroEsporte)` — em outro esporte só
  `open` e `sport_level`; em pickleball as quatro de sempre e nunca
  `sport_level`. Cópia em `functions/leaguePolicy.js` (`ruleKinds`), com
  paridade. Fora da faixa é `out_of_level`, sem nível é `missing_level` (a não
  ser com `allow_unrated`); a organização inscreve fora da regra como sempre
  (`override`).
- **Recusado pelo servidor** numa liga de outro esporte: o formato de equipes
  (MiLP), as regras de DUPR e `dupr_submit` (apagado na criação e na edição).
- **Ranking e DUPR**: a liga de outro esporte fica fora de
  `isLeagueRankingEligible` nos dois lados (`functions/leagueRanking.js` e
  `leagues/domain/leagueRankingGames.js`) e `leagueGamesOfPlayer` devolve
  vazio para ela — os números de "Meus jogos", perfil e confronto direto são
  do pickleball. Agenda, Carreira e troféus valem em todo esporte.
- **Telas**: "Uma divisão por nível do esporte" (`suggestedSportDivisions`,
  até 12 níveis), a faixa De/Até com os nomes do esporte (`DivisionFields`),
  o texto da regra (`divisionRuleText(divisão, esporte)`), o selo do esporte na
  lista e na capa, e "Enviar ao DUPR" some da gestão.
- **Placar**: o de sempre (até 5 parciais, ganha quem venceu mais) — serve aos
  sets do tênis e aos games dos esportes de pontos. Formato de placar por
  esporte na liga fica para depois.
