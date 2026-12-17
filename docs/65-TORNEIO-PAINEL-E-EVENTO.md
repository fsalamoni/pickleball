# 65 — O Painel do torneio (e o torneio como evento)

> Frente aprovada pelo dono em 2026-12-16: **qualquer pessoa cria evento**
> (basta ela: clube, arena, professor ou federação são só "Organizado por",
> opcional), e o torneio é **básico** (inscrições, modalidades, jogos e
> resultados, como sempre) ou **com ferramentas de evento** (equipe, tarefas,
> patrocínio, fornecedores, locação…). Sai em sete partes; este documento
> descreve o que JÁ existe no código e cresce a cada parte.
>
> **Correção de rumo do dono (2026-12-17, §10): o torneio É o evento.** As
> ferramentas de organização (equipe, tarefas, avisos aos inscritos, patrocínio
> e fornecedores, local) passaram a morar no PRÓPRIO torneio, com a flag
> `tournament_org_tools`, e o evento de pessoa deixou de criar ou ligar torneio.
> As §3 e §9 descrevem o caminho anterior, que segue valendo só para os torneios
> que já estavam ligados a um evento.

| Parte | O que é | Estado |
|---|---|---|
| 1 | Painel do torneio (também no básico) | ✅ no código |
| 2 | Evento de pessoa (`person_events`, flag `events_for_all`) | ✅ no código: 2a (o evento, §2) e 2b (mural, convite por link e financeiro nele, §2.4); operação do dia e equipe vêm na parte 4 |
| 3 | Torneio básico ou com ferramentas de evento | ✅ no código: 3a (o torneio dentro do evento, §3) e 3b (programação §3.4, dias de jogo §3.5, "Organizar" na Minha área §3.6) |
| 4 | Equipe, funções e tarefas (quadro ou lista) | ✅ 4a no código (equipe e quadro de tarefas, §4); 4b no código (presença, avisos, lembretes, administradores e duplicar no evento de pessoa, §4.3); 4c no código (Painel com cartões e "Precisa de você", §4.4) |
| 5 | Patrocínio, fornecedores, prestadores, locações, serviços (flag `event_partners`) | ✅ 5a (parceiros, contratos com parcelas nas contas do evento e contrapartidas, §5), 5b1 (patrocínio na página, §5.3) e 5b2 (relatório ao patrocinador, extras na sacola, resultado por modalidade, §5.4); banner, telão, descrição, link e cotas à venda (§5.5) |
| 6 | Local e reservas na arena (flag `event_venue`) | ✅ no código (§6) |
| 7 | Duplicar com escolhas, fechamento, ligar/desligar abas, ajuda e reflexos | ✅ no código (§7) |
| 10 | O torneio é o evento: ferramentas de organização no próprio torneio (flag `tournament_org_tools`) | ✅ servidor e telas (§10) e premiação e brindes (§11) |

## 1. O Painel do torneio

**Onde**: a primeira aba da gestão do torneio, `?secao=resumo` (o valor
ficou o de antes; o rótulo virou **Painel**). Abrir a gestão sem `?secao=`
cai nele. No torneio de um evento de clube (`embedded`) a gestão segue
abrindo em Modalidades, e o Painel não mostra dinheiro nem atalhos (são os
do evento).

**Zero banco novo, zero regra, sem flag**: lê as mesmas consultas das outras
abas (modalidades, inscrições e jogos do torneio) e, com a flag
`tournament_bag`, o financeiro da sacola pela ação `get` de `eventFinance`
(mesma chave do React Query da aba Financeiro — trocar de aba não busca de
novo).

Conta pura em `src/modules/tournament/domain/painel.js` (+ `ops.js`, os
números de sempre); tela em `src/v2/components/tournament/V2TournamentOpsTab.jsx`.

| Bloco | O que mostra | De onde |
|---|---|---|
| Linha do tempo | rascunho → publicado → inscrições abertas → encerradas → sorteio feito → em andamento → encerrado, com as datas gravadas (abertura, encerramento, início, fim) e o prazo de pagamento; cancelado é dito à parte | `tournamentTimeline` (usa `effectiveTournamentStatus`: o relógio vale entre uma passada do servidor e outra) |
| Precisa de você | rascunho, chancela pendente, jogos atrasados, "disseram que pagaram", prazo de pagamento vencido, inscrições aguardando pagamento, lista de espera, jogos sem horário, modalidade sem sorteio (amarelo com as inscrições encerradas, vermelho com o torneio em andamento); cada item tem **Resolver**, que abre a aba certa **já filtrada** no que pede ação: pagamento pendente abre Inscrições em "Aguardando pagamento" e lista de espera em "Lista de espera" (`?secao=inscricoes&foco=pagamento|espera`, com as modalidades que têm o item abertas); com a sacola ligada no torneio, o pagamento pendente leva ao Financeiro, onde ele se resolve | `tournamentNeeds` + `computeTournamentOps().alerts` (cada alerta traz `id`, `secao` e, quando há, `foco`; o filtro é `registrationFocus.js`) |
| No dia | em quadra, na próxima hora e atrasados (marcados há mais de 15 min e não começados); só aparece se houver algum; abre o telão | `tournamentDay` |
| Tudo do torneio | um atalho para **cada aba** que a gestão mostra (Geral, Listas, Modalidades, Padrões, Inscrições, Sorteio, Resultados, Financeiro e, com as ferramentas ligadas, Equipe, Tarefas, Avisos, Patrocínio, Local e Premiação), cada um com a situação em uma linha ("2 de 3 modalidades sorteadas", "5 confirmadas · 2 aguardando pgto.", "Rascunho: só a equipe vê", "Quadro de tarefas: a fazer, fazendo e feito"); leitura que não chegou não vira número (a linha some) | `tournamentAreas`; as abas vêm de `V2TournamentAdminPanel` (`areas`), já filtradas pelas flags |
| Ferramentas de organização | com a flag `tournament_org_tools` ligada e o torneio sem elas, o mesmo interruptor da aba Geral (`TournamentOrgToolsCard`) aparece no Painel; com a flag desligada, só o admin da plataforma vê "Ligar em Funcionalidades" (`/admin/painel?tab=flags`); torneio de evento de clube fica fora | `OrgToolsHint` |
| Números | inscrições, confirmadas, aguardando pagamento, lista de espera, jogos concluídos, sem horário — cada número leva à aba (aguardando pagamento e lista de espera, já filtrada) | `computeTournamentOps` |
| Dinheiro (com `tournament_bag`) | previsto, recebido, a receber, despesas (realizadas + previstas), saldo previsto e "faltam cerca de N inscrições no valor médio para cobrir as despesas" | `tournamentMoney` sobre `summary`/`accounts` do servidor |
| Por modalidade | confirmadas, aguardando, espera e o progresso dos jogos | `computeTournamentOps().perModality` |
| Atalhos | página pública, telão, impressão | — |

**Falha não é vazio** (docs/27): "Tudo em dia por aqui" só aparece com todas
as leituras em mãos; com uma falhando, o Painel diz "Parte do painel não
carregou" com **Tentar de novo**, e os alertas que dependem das três
leituras não entram (nunca um "nada pendente" por palpite).

**Espaço reservado**: os quadros da junção de modalidades abaixo do mínimo
(frente "Formatos padrão") entram no topo, acima do "Precisa de você".

**Testes**: `painel.test.js` (linha do tempo, no dia, dinheiro, pendências),
`ops.test.js`, `painel.runtime.test.jsx` (Resolver leva à aba; falha não vira
"tudo em dia") e `abaNaUrl.runtime.test.jsx` (o Painel é a aba padrão; o
`?foco=` vai junto com o Resolver e sai ao trocar de aba à mão),
`registrationFocus.test.js`.

🐞 Até 2026-12-17 o quadro de tarefas (kanban) só existia como aba, e a aba
só aparece com a flag `tournament_org_tools` **e** o torneio com
"Ferramentas de organização" ligadas na aba Geral — nada no Painel dizia
isso, e o Flavio não o encontrou. Agora o Painel lista todas as abas
("Tudo do torneio") e, enquanto as ferramentas não estão ligadas, mostra onde
ligar.

🐞 Até 2026-12-17 o "Resolver" de "inscrições aguardando confirmação de
pagamento" abria a aba Inscrições com todas as modalidades recolhidas: nada
apontava a inscrição pendente, e parecia que o botão não levava a lugar
nenhum. Agora a aba abre filtrada, cada modalidade diz no cabeçalho quantas
aguardam pagamento e a tela rola até o começo da aba.

**Jogos sem horário** (`unscheduled`): conta só o que ainda vai ser jogado e
não tem horário **nem** quadra (a mesma conta da aba Sorteio). O alerta só
aparece quando o torneio usa horário — parte dos jogos tem horário ou quadra
e parte não; torneio que não marca horário não tem pendência. Os números do
Painel mostram "—" enquanto a leitura não chegou ou falhou, nunca um zero.

### 1.1 Aba Inscrições da gestão

- Modalidades ou inscrições que não carregaram aparecem como erro com
  **Tentar de novo**, nunca como "sem modalidades" nem como contagens zeradas.
- Cada ação da linha (confirmar pagamento, promover da espera, cancelar,
  remover) diz se deu certo ou por que não deu.
- Com a sacola ligada (docs/64) o ✓ "Confirmar pagamento" some da linha: a
  inscrição se confirma quando o pagamento da sacola é registrado no
  Financeiro (confirmar à mão deixaria a inscrição confirmada com a sacola em
  aberto).
- **Remover** é recusado quando a inscrição já está em jogos do sorteio
  (`matchesWithRegistration`, `domain/drawSafety.js`): os jogos ficariam
  apontando para ninguém. Depois do sorteio o caminho é **Cancelar** (jogos e
  placares ficam). Ao remover, saem juntos o contato privado
  (`{rid}/private/contact`) e as provas de inscrição provisória — antes o
  e-mail ficava guardado sem inscrição.
- No celular os botões de ação quebram linha em vez de sair da tela.
- Um link `?secao=financeiro` com a sacola desligada (ou no torneio de evento
  de clube) abre a aba Geral, como toda aba que não existe naquele torneio —
  antes abria uma aba em branco.
- Textos com número dizem singular e plural de verdade ("1 inscrição
  aguardando…", "1 confirmado") em vez de "inscrição(ões)"; as contas do
  torneio (Financeiro) falam em sacolas e inscritos, nunca em "participações".
- A linha do tempo do Painel lê o início e o fim (`starts_at`/`ends_at`,
  texto `AAAA-MM-DD`) como o DIA local e mostra só o dia (`dayOnly`). 🐞 Até
  2026-12-17 mostrava "9 de mar., 21:00" para um torneio do dia 10 (meia-noite
  de Greenwich); o mesmo erro estava em "Meus torneios" e no histórico de
  participação, que agora usam `instanteDoDiaEmMs`.

### 1.2 Página pública `/p/:id`

Mostra as datas do torneio (`starts_at`/`ends_at`) e, com as inscrições
abertas, o botão **Inscrever-se no torneio**, que leva a `/torneios/:id` —
sem conta, o login abre e volta para lá (`?next=`). Antes quem chegava pelo
link compartilhado não via quando era o torneio nem por onde se inscrever.

A versão para impressão (`/torneios/:id/imprimir`) traz cidade, período e o
código só quando existe (🐞 a folha saía com "Código: {invite_code}" em todo
torneio sem código) e diz "Jogos ainda não publicados." na modalidade ainda
sem sorteio. O período das duas telas é UMA conta,
`tournamentPeriodLabel` (`tournament/domain/tournamentPeriod.js`).

O local que a organização marca "Mostrar na página" na aba Local
(`tournaments.venue_public`, gravado só pelo servidor) aparece na Visão geral
do torneio e na `/p/:id` pelo MESMO `VenueInfo` dos eventos. 🐞 Até
2026-12-17 a aba oferecia o interruptor, o servidor gravava, e nenhuma tela do
torneio lia. Desde 2026-12-17 o `VenueInfo` também desenha o mapa do Google com
"Como chegar" (`PlaceMap`, docs/66) e, sem `venue_public`, usa o `venue` +
cidade do torneio — o local digitado na criação já vira mapa.

## 2. Evento de pessoa (flag `events_for_all`, default OFF)

Qualquer conta cria um evento — encontro, confraternização, clínica, viagem —
**sem precisar de clube, arena, professor ou federação**. "Organizado por" é
só a atribuição na página: o padrão é **você**; dá para marcar um clube que
você administra, uma arena que gere, o seu perfil de professor ou uma
federação em que tem a permissão (a mesma lista de `leagueOrganizerOptions`,
conferida de novo no servidor). Marcar não dá poder a ninguém: quem organiza
é quem criou.

**Onde fica (2a, o que existe hoje)**

| Tela | Rota | O que faz |
|---|---|---|
| Eventos | `/eventos` (`?aba=` vazio, `vou`, `meus`) | abertos a todos na região (`RegionBar`), os que vou e os meus; "Criar evento" só com a flag (ou o admin da plataforma). O menu lateral ganha "Eventos" (`sidebarNav`, `requer: 'eventos'`) com a flag |
| Criar | `/eventos/criar` | `PersonEventForm`: nome, "Organizado por", começo/fim, local, cidade/UF, quem pode ver (todos / só convidados), vagas (em branco = sem limite), descrição. Nasce **rascunho** |
| Página | `/eventos/:id` | faixa na cor do evento, organizador, data, local, vagas, "Vou" / "Não vou mais", Copiar link, a lista de quem vai (se a organização deixou), denúncia. Fechado ou inexistente = "Evento indisponível"; falha de rede = erro com Tentar de novo |
| Gerir evento | `/eventos/:id/gerir?aba=geral\|participantes\|pagina` | publicar, voltar a rascunho (só sem ninguém confirmado), cancelar com motivo, excluir (só sem ninguém confirmado), editar; convidar pelo `PersonPicker` (até 50 por vez) e tirar da lista; cor e "Mostrar quem vai" |
| Painel admin → Eventos → Eventos de pessoas | `AdminPersonEvents` | denunciados primeiro; ocultar com motivo (o dono é avisado) e mostrar de novo |

**Dados** (sem regra — o `firestore.rules` está no teto; só o servidor lê e
grava, pela função `eventManage`, ações `pe_*`, `functions/personEvents.js`):
`person_events/{id}` e `person_event_people/{evento}_{uid}` — ver
`docs/05-DATA-MODEL.md`. Zero índice: as consultas são uma igualdade só
(`owner_uid`, `user_id`, `listed`). Quem vê e quem organiza sai de
`eventTargets.js` (`alvoPessoa`), como nas outras ferramentas de evento; a
régua dos campos tem cópia no cliente (`events/domain/personEvent.js` ↔
`functions/personEventPolicy.js`, paridade).

**Regras que não podem regredir**

- Rascunho só a organização vê; o evento "só para convidados" só quem está na
  lista. A tela recebe só o que pode ver, e o uid de quem denunciou nunca sai
  do servidor.
- "Vou" passa numa transação com as vagas; lotado não aceita mais ninguém.
- Com gente confirmada o evento não volta a rascunho nem é excluído: cancela-se
  com motivo, e quem ia (e quem foi convidado) é avisado.
- O convite em rascunho fica guardado; o aviso sai ao publicar.
- A flag barra só criar evento NOVO: o que existe segue funcionando desligada.
- A lista "na região" lê até 500 abertos e filtra na memória (anotado como
  `ponytail:` no servidor): com milhares, paginar por data.
- Exclusão de conta: o evento que a pessoa organiza fica, sem o nome dela; a
  resposta dela fica na contagem, sem o nome. A denúncia que ela fez no evento
  de outra pessoa guarda o uid dela no servidor (nenhuma tela o mostra).
  Exportação de conta: `person_events` (os que organiza e as respostas).

**Ajuda**: artigo "Criar o seu evento" (`eventos-de-pessoas`, atrás da flag)
e pistas de rota `/eventos`, `/eventos/*`, `/eventos/*/gerir`.

**Testes**: `functions/personEvents.test.js` (rascunho, publicar, vagas, só
convidados, cancelar, excluir, denúncia, moderação),
`functions/personEventPolicy.parity.test.js`,
`src/modules/events/domain/personEvent.test.js` e
`src/v2/pages/V2PersonEvent.runtime.test.jsx`.

### 2.4 As ferramentas no evento de pessoa (parte 2b)

O evento de pessoa usa as MESMAS ferramentas do evento de clube, pelo mesmo
servidor (`eventTargets.js` ganhou o alvo `person_event`; quem vê é quem vê o
evento, quem participa é quem disse "Vou", quem organiza é quem criou). Cada
uma depende da flag dela e nasce desligada no evento:

| Ferramenta | Flag | Onde liga | Onde aparece |
|---|---|---|---|
| Mural | `event_wall` | Gerir evento → Geral → "O que este evento usa" (grava `wall_on`) | cartão Mural na página `/eventos/:id`; só quem vai publica, quem vê lê |
| Financeiro | `event_finance` | a aba Financeiro de Gerir evento (`?aba=financeiro`, o MESMO `EventFinancePanel`; salvar grava `finance_on`) | cartão Financeiro na página, para quem vai e para a organização; o aviso de pagamento à organização leva a `/eventos/:id/gerir?aba=financeiro` |
| Convite por link | `event_invite_links` | Gerir evento → Participantes → "Convite por link" (só com o evento publicado e não ocultado) | `/convite/evento/:token`: título, data, local, "Vou" / "Não vou", "Abrir o evento"; quem entra pelo link vira convidado (`source: 'link'`) e passa pelas mesmas vagas do "Vou" |

Não pode regredir: o link não sai de rascunho nem de evento ocultado (o
servidor recusa); excluir o evento apaga o mural e os links, e é recusado
quando o financeiro já tem cobrança ou lançamento (cancele em vez de excluir).
Operação do dia (presença, avisos, lembretes), administradores e duplicar
chegaram ao evento de pessoa na parte 4b (§4.3); as tarefas são o quadro da
parte 4a (§4.2).

**Testes**: `functions/personEventTools.test.js` (mural, financeiro,
exclusão, convite por link) e `EventToolsCard.runtime.test.jsx`.

## 3. Torneio básico ou com ferramentas de evento (parte 3a)

Todo torneio continua nascendo **básico** (modalidades, inscrições, jogos e
resultados, como sempre). Com a flag `events_for_all` ligada, ele pode viver
**dentro de um evento de pessoa**, que traz a página do evento, convites,
mural e financeiro (§2.4), cada um ligado só se a pessoa quiser. Um evento tem
no máximo **um** torneio; a ligação é `person_events.tournament_id` (a verdade)
com o espelho `tournaments.event_id`/`event_title` (para a página do torneio
achar o evento). Só o servidor grava os dois lados (`eventManage`,
`functions/personEventGames.js`); nenhuma regra nova.

| Caminho | Onde | O que acontece |
|---|---|---|
| Criar já com evento | `/torneios/criar`, etapa Identidade: "Como você quer organizar?" → **Torneio básico** (padrão) ou **Com ferramentas de evento** (só com a flag e fora dos caminhos `?federacao=`/`?clube=`) | o torneio é criado como sempre e `pe_attach_tournament` cria o evento em rascunho com os dados dele; vai para `/eventos/:id/gerir?aba=competicoes`. Falhando o evento, o torneio segue básico e o toast aponta "Gerir como evento" |
| Torneio que já existe | Gestão do torneio → Geral → **Gerir como evento** (`TournamentAsEventCard`; só quem criou o torneio ou o admin da plataforma, só no básico) | o mesmo `pe_attach_tournament`; recusa torneio arquivado ou de evento de clube, e o que já tem evento devolve o mesmo evento |
| Evento que já existe | Gerir evento → **Competições** (`?aba=competicoes`, `PersonEventCompetitions`) → "Criar o torneio do evento" | `pe_tournament` com `create`: torneio em rascunho com `event_id`, `origin: 'person_event'`, as datas do evento (dia de Brasília) e privado quando o evento é só para convidados |
| Gerir | Gerir evento → Competições | o MESMO console do torneio (`V2TournamentAdminPanel` com `embedded`, abrindo no Painel); na inscrição as pessoas do evento aparecem primeiro (`RegistrationPeopleContext`, quem disse que não vai fica de fora). `/torneios/:id/gerenciar` de um torneio de evento leva para lá (`eventTournamentLinks`) |
| Voltar a básico | Competições → "Voltar a torneio básico" (pede confirmação) | `pe_detach_tournament` tira os dois lados da ligação; **nada é apagado** (modalidades, inscrições, jogos, resultados e equipe ficam) |
| Ver | página do torneio: "Parte do evento {nome}"; página do evento: cartão "Torneio do evento" | o cartão só mostra o torneio em rascunho para quem organiza |

A aba Competições aparece com a flag **ou** quando o evento já tem torneio: a
flag barra criar, nunca esconde o que existe. Quem organiza o evento entra na
equipe do torneio (`tournament_admins` com `source: 'person_event'`, a mesma
`sincronizarEquipe` do evento de clube, que só mexe nas linhas da própria
fonte). Renomear o evento renomeia o espelho; excluir o evento solta o torneio
antes (ele segue básico).

Não pode regredir: um torneio por evento; o torneio do evento de clube
(`club_event_id`, docs/59 §12) não passa por aqui e só é lido como do clube
com `origin: 'club_event'`; desfazer nunca apaga nada.

**Testes**: `functions/personEventGames.test.js`,
`src/modules/events/domain/eventGames.test.js`,
`PersonEventCompetitions.runtime.test.jsx` e
`src/v2/pages/V2PersonEvent.runtime.test.jsx`.

### 3.4 Programação (parte 3b)

Gerir evento → **Programação** (`?aba=programacao`, `PersonEventProgram`):
o que acontece além dos jogos — abertura, credenciamento, congresso técnico,
clínica, palestra, festa, premiação, confraternização ou "outro" com o nome
que a pessoa der (os nomes já usados voltam como sugestão). Cada atividade tem
nome, dia e hora de início (fim opcional), local, observações e **"Aparece na
página do evento"** (desligado = só a organização vê, ex.: reunião da equipe).

Mora em `person_events.schedule[]` (até 40), gravada inteira pela ação
`pe_schedule` (só quem organiza). A régua é UMA: `normalizeSchedule` em
`functions/personEventPolicy.js` com a cópia em
`src/modules/events/domain/eventSchedule.js` (paridade em
`personEventPolicy.parity.test.js`): ordena por horário, recusa atividade sem
nome, sem hora ou que termina antes de começar, e os ids de tipo são gravados
(nunca renomeie). A página do evento mostra o cartão "Programação" com as
públicas; quem organiza vê também as privadas, marcadas "Só a organização vê"
(o servidor só entrega as privadas a quem organiza, `publicSchedule`).

### 3.5 Dias de jogo do evento (parte 3b)

Na aba Competições, o cartão **"Dias de jogo do evento"**
(`PersonEventGameDays`): "Criar dia de jogo" (o mesmo `CreateGameDayDialog`, e
o dia criado entra no evento) ou "Pôr no evento" um dia de jogo que a pessoa já
criou. A ligação é só `person_events.game_day_ids[]` (até 10) — **nada é
gravado no `game_days`**: o dia segue sendo gerido na página dele, com as
regras dele. Ações `pe_game_day_link`/`pe_game_day_unlink`
(`functions/personEventProgram.js`): só quem organiza o evento, só dia de jogo
que ELE criou (ou o admin da plataforma), nunca dia arquivado nem de clube.
"Tirar do evento" só solta a ligação. A página do evento lista os dias: quem
organiza vê todos (o que foi apagado aparece como "Dia de jogo que não existe
mais", para tirar); os outros veem só os públicos e não arquivados. A aba
Competições aparece com a flag, com torneio **ou** com dia de jogo ligado.

### 3.6 "Organizar" na Minha área (parte 3b)

Com a flag `events_for_all`, a Minha área (`/perfil?secao=organizar`) ganha a
seção **Organizar** (grupo Gestão): os eventos que a pessoa organiza ainda por
vir, do mais perto ao mais longe (`organizerEventsView`), o rascunho em
destaque ("publique quando estiver pronto"), a quantidade dos que já passaram
(link para `/eventos?aba=meus`), "Criar evento" e o atalho para os torneios que
organiza (seção Torneios). Zero banco novo: a mesma lista `pe_list` `mine`.
Falha da lista é dita ("Não carregou os seus eventos"), nunca "nenhum evento".

**Testes (3b)**: `functions/personEventProgram.test.js`,
`functions/personEventPolicy.parity.test.js`,
`src/modules/events/domain/personEvent.test.js` (`organizerEventsView`).

## 4. Equipe e tarefas (parte 4a)

Vale no **evento de clube** (com a flag `event_operations`, abas de
`/clubes/:clubId/eventos/:eventId/gerir`) e no **evento de pessoa** (com
`events_for_all`, abas de `/eventos/:id/gerir`). O torneio com ferramentas de
evento usa as do evento que o contém. Tudo pelo servidor: ações `team_*` da
callable `eventManage` (`functions/eventTeam.js`, régua em
`functions/eventTeamPolicy.js` com cópia no cliente
`src/modules/events/domain/eventTeam.js`, paridade em
`functions/eventTeamPolicy.parity.test.js`). **Zero regra nova**: os dados
moram em `event_ops/{alvo}` (sem regra) e na coleção nova `event_tasks`
(sem regra, só o servidor lê e grava).

### 4.1 A equipe (aba Equipe, `?aba=equipe`)

- Quem organiza chama **pessoas da plataforma** (`PersonPicker`) ou **de fora,
  só pelo nome** (sem conta), com uma ou mais **funções**: diretor(a),
  co-diretor(a), financeiro e tesouraria, mesa de controle, arbitragem,
  quadras e logística, comunicação e mídia, atendimento ao participante,
  saúde e primeiros socorros, voluntário(a) — ids gravados em `TEAM_ROLES`,
  nunca renomeie — e até 10 **funções próprias** do evento (`team_roles`,
  ids `c_…`). Contato (telefone ou e-mail) é opcional e só quem organiza vê.
- Pessoa com conta entra **convidada** (`status: 'invited'`) e recebe um aviso
  que leva a `?aba=equipe`; ela aceita ou recusa (`team_respond`). Pessoa de fora
  entra direto (`active`). Até 60 pessoas.
- Quem é da equipe e **não organiza** entra em "Gerir evento" só nas abas
  Equipe e Tarefas (convidada, só Equipe), mesmo sem ser do clube ou com o
  evento em rascunho: o servidor devolve `role.staff` (`'invited'`/`'active'`)
  em `role` e em `pe_get`, e a tela pergunta a `eventManageTabs`. Na página do
  evento de pessoa aparece "Equipe e tarefas" (ou "Convite para a equipe"); na
  do clube, "Gerir evento".
- Sair (`team_member_remove` sobre si) ou ser tirada solta as tarefas da
  pessoa (ficam sem responsável). Ser da equipe **não** dá poder de organizar.

### 4.2 O quadro de tarefas (aba Tarefas, `?aba=tarefas`)

- Cada tarefa é um documento `event_tasks/{alvo}__{id}`: título, descrição,
  responsáveis (da equipe, até 5), prazo (dia), prioridade, etiquetas (até 5),
  itens (até 20), coluna e um histórico curto (quem criou, editou, moveu,
  marcou). Até 300 por evento.
- **Quadro ou lista**: o padrão do evento é de quem organiza ("Configurar":
  2 a 8 colunas, renomear, reordenar, apagar, qual é a de "feito"); cada pessoa
  escolhe ver em quadro ou lista no próprio aparelho (`viewPreference`
  `eventos:tarefas:visao`, zero banco). Coluna apagada leva as tarefas para a
  primeira. Filtros: todas, minhas, atrasadas, sem responsável, por pessoa e
  por etiqueta.
- Quem organiza cria, edita e apaga. O **responsável** move a própria tarefa
  (arrastar ou "Mover para") e marca os itens; o resto da equipe só vê.
- **No próprio cartão** (2026-12-17), quem pode editar tem **Editar**,
  **Excluir** (pede confirmação; no diálogo, "Excluir" vira "Confirmar
  exclusão") e **Responsável**, que distribui a tarefa a uma pessoa da equipe
  sem abrir nada (a mesma gravação `team_task_save`; com mais de um
  responsável o campo diz "N pessoas" e escolher troca por uma). Sem equipe, o
  cartão e o diálogo levam a "Monte a equipe" (`?secao=equipe` no torneio,
  `?aba=equipe` no evento). 🐞 Antes o cartão inteiro era um botão sem nada
  dizendo que abria a edição, e quem organiza não achava onde editar e excluir.
- **Arrastar** é por ponteiro (`useCardDrag`), não pelo arrastar nativo do
  navegador: com o mouse, o cartão sai depois de 6 px (um clique segue
  abrindo); no celular, pela alça ⋮⋮ (`touch-action: none`); só o cartão
  tocado segue o ponteiro, o quadro rola sozinho perto da borda e a coluna sob
  o ponteiro (`data-coluna`) recebe. 🐞 Com o `draggable` nativo, o arrasto que
  começava no botão do cartão não pegava (Firefox e celular): o gesto virava
  seleção de texto das tarefas todas ou rolava o quadro inteiro para o lado.
- **Modelos prontos** ("Checklist do diretor de torneio", "Checklist de
  evento"): as tarefas entram com prazo contado da primeira data do evento.
- **Avisos**: responsável novo com conta é avisado; na véspera do prazo a
  varredura `eventReminders` avisa os responsáveis da tarefa que não está em
  "feito" (id determinístico `evt_{tarefa}_{uid}_{prazo}`, uma vez só).
- As tarefas simples de antes (`event_ops.tasks` do evento de clube) **não
  foram migradas**: seguem no fim da aba, em "Tarefas simples (de antes)".
- Apagar o evento apaga as tarefas dele. Na exclusão de conta, a pessoa sai da
  equipe e das tarefas (responsável e histórico ficam sem ela).

**Testes (4a)**: `functions/eventTeam.test.js`,
`functions/eventTeamPolicy.parity.test.js`,
`src/modules/events/domain/eventTeam.test.js`,
`src/modules/events/domain/manage.test.js`.

### 4.3 Operação do dia, administradores e duplicar no evento de pessoa (parte 4b)

Com `events_for_all`, "Gerir evento" do evento de pessoa ganha as abas
**Presença** (`?aba=presenca`), **Avisos** (`?aba=avisos`) e
**Administradores** (`?aba=administradores`), e a aba Geral ganha
**"Duplicar evento"**. São as mesmas peças do evento de clube (docs/59 §9),
com o alvo `person_event`:

- **Presença e avisos**: as mesmas ações de `functions/eventOps.js` pela
  `eventManage`, agora com `kind: 'person_event'` (sem ele, o de clube, como
  sempre). A marca mora em `event_ops/person_event_{id}`. As respostas saem
  da lista do evento (`person_event_people`): presença só de quem **vai**, e
  os grupos do aviso são todos, quem vai, convidados sem resposta e, com o
  financeiro, quem deve (o evento de pessoa não tem "talvez" nem lista de
  espera). A tela é o mesmo `EventCheckinPanel`/`EventNoticesPanel` com
  `kind="person_event"`.
- **Lembretes**: a varredura `eventReminders` passa também pelos eventos de
  pessoa com `reminders_on`, publicados e não ocultados: "é amanhã" a quem vai
  na véspera do início (`starts_ms`, id `evr_{evento}_inicio_{uid}_amanha`) e
  o lembrete de pagamento a quem deve. Com a flag desligada, nada sai.
- **Administradores**: só quem **criou** escolhe até 10 contas da plataforma
  (`pe_admins_set`, `PersonEventAdmins`); a lista mora em
  `event_admins/person_event_{id}` (sem regra) e quem entra é avisado.
  `alvoPessoa` (`functions/eventTargets.js`) a lê: o administrador **organiza**
  em todas as ferramentas (participantes, programação, competições,
  financeiro, mural, presença, avisos, equipe e tarefas), mas **não troca a
  lista de administradores nem exclui o evento** — o botão "Excluir evento" só
  aparece para quem criou (`role.owner`). O evento aparece em "Meus eventos"
  de quem administra. Excluir o evento apaga a lista.
- **Duplicar**: o evento novo nasce em rascunho pelo `pe_create` (com a data
  escolhida no diálogo, `PersonEventDuplicateDialog`) e o `copy_from` copia o
  mural, o financeiro (categorias, extras, Pix, tesoureiros), os
  administradores e a escolha dos lembretes. Lista de convidados, respostas,
  pagamentos, equipe e quadro de tarefas ficam no evento de origem.

**Testes (4b)**: `functions/personEventOps.test.js` (administradores,
presença, avisos, lembrete, duplicar) e `EventOpsPanels.runtime.test.jsx`.

### 4.4 Painel do evento e "Precisa de você" (parte 4c)

**Painel** (`?aba=painel`, a primeira aba de "Gerir evento" para quem
organiza): no evento de clube com `event_operations`, no evento de pessoa com
`events_for_all`. Sem a flag a primeira aba segue sendo "Dados do evento" /
"Geral", como antes. É o `EventPanel` (`src/v2/components/events/panel/`,
carregado sob demanda): um cartão por ferramenta, cada um com os números da
aba e o botão **Abrir**, que leva à aba.

- Os cartões são `participantes`, `presenca`, `tarefas`, `equipe`,
  `financeiro`, `programacao` e `competicoes` (`PANEL_CARDS`, mesma lista no
  servidor, com teste de paridade). Só aparece o cartão cuja aba a pessoa vê
  (`panelCards`); o financeiro, só com a flag e o financeiro do evento ligado.
  No evento de clube não há abas Programação e Competições, então esses
  cartões não aparecem.
- Cada cartão lê o MESMO que a aba lê (respostas, presença do `event_ops`,
  quadro de tarefas, equipe, resumo do financeiro) e é montado só quando
  aparece: cartão escondido não consulta. Falha de leitura é dita no cartão,
  com "tentar de novo".
- **Personalizar** (quem organiza): liga/desliga e ordena os cartões para
  toda a organização do evento. Grava `event_ops.panel` pela ação
  `panel_set` da `eventManage` (só quem organiza; `panel: null` volta ao
  padrão, todos na ordem do catálogo). Duplicar o evento copia a escolha.
- **Esconder só para mim**: cada pessoa esconde um cartão no próprio
  navegador (`viewPreference` `evento:{kind}_{id}:painel:ocultos`, zero
  banco); "Mostrar os cartões que você escondeu" desfaz.

**"Precisa de você"** (Minha área): a ação `team_mine` da `eventManage`
devolve, de quem chama, as tarefas abertas em que é responsável
(`event_tasks.assignee_uids`) e os convites para a equipe ainda sem resposta
(`event_ops.team_uids`), só dos eventos cuja flag está ligada. A faixa ganha
"tarefas de evento atrasadas ou para hoje" e "convites para a equipe de um
evento" (`userAreaPending`, fonte `eventosEquipe` montada por
`myEventWork`); a seção **Organizar** ganha o bloco "Minhas tarefas de
evento" com os convites e até 20 tarefas (atrasada / hoje / prazo). Fonte que
falhou é dita, nunca vira "nada para fazer".

**Testes (4c)**: `functions/personEventOps.test.js` (`panel_set`,
`team_mine`), `src/modules/events/domain/eventPanel.test.js`,
`src/modules/athletes/domain/userArea.test.js` e
`EventPanel.runtime.test.jsx`.

## 5. Parceiros e contratos (parte 5a, flag `event_partners`, default OFF)

Aba **Parceiros** de "Gerir evento" (`?aba=parceiros`), só para quem
organiza: no evento de clube com `event_partners`, no evento de pessoa com
`event_partners` **e** `events_for_all`. É o `EventPartnersPanel`
(`src/v2/components/events/partners/`, carregado sob demanda) com o diálogo
`PartnerDialog`.

- **Quem é o parceiro**: nome, tipo (`sponsor` patrocinador, `supporter`
  apoiador/permuta, `institutional`, `media`, `supplier` fornecedor,
  `service` prestador de serviço, `rental` locação — ids gravados), situação
  da conversa (`talking`, `proposal`, `closed`, `delivered`, `finished`,
  `declined`), cota (só patrocinador e apoiador; sugestões Master, Ouro,
  Prata, Bronze e Apoio, texto livre), contato (pessoa, telefone, e-mail,
  site `https://`), responsável (quem organiza ou alguém ATIVO da equipe do
  evento; outro uid vira "sem responsável") e anotações. Só a organização vê.
- **O dinheiro**: o sentido (`receive` o evento recebe, `pay` o evento paga,
  `in_kind` permuta com valor estimado, `none`), a categoria nas contas do
  evento (receitas: patrocínio, doações, vendas, outras; despesas: as do
  evento menos "Reembolsos") e até 24 parcelas (vencimento + valor; "Dividir
  um total em parcelas mensais" por `splitPartnerInstallments`). **Recebi /
  Paguei** marca a parcela como paga hoje (`partner_pay`; a data nunca é
  futura) e **Desfazer** volta.
- **Contrapartidas**: até 30 (o que o evento entrega, com prazo opcional);
  marcar entregue grava quando e quem (`partner_counterpart`).
- **Nas contas do evento**: o servidor junta as parcelas ao livro do
  financeiro (`eventFinance`: a ação `get`, o rateio e o fechamento): a paga
  entra na data do pagamento (`auto: 'partner'`), a que falta entra PREVISTA
  no vencimento (`auto: 'partner_planned'`, fora do saldo) e a do parceiro
  recusado sai da previsão. Nada é gravado em `event_ledger`; a linha não se
  estorna nem tem "Aconteceu" — muda-se no parceiro.
- **Travas**: parcela paga não muda de valor nem sai (desfaça antes);
  parceiro com parcela paga não se apaga; evento de pessoa com parcela paga
  não se exclui (cancele); com as contas do evento FECHADAS, valores,
  parcelas, situação e pagamentos não mudam (contato, contrapartidas e
  anotações sim).
- **Painel**: o cartão `parceiros` (quantos, quantos com acordo fechado, a
  receber, a pagar, parcelas e contrapartidas atrasadas) entra em
  `PANEL_CARDS` (paridade com o servidor) e aparece junto com a aba.

**Dados**: `event_partners/{club_event_|person_event_}{id}__{pid}` com
`target_key`, **sem regra** (ninguém lê pelo cliente); só as ações
`partners_list`, `partner_save`, `partner_delete`, `partner_pay` e
`partner_counterpart` da `eventManage` (`functions/eventPartners.js`, régua
em `functions/eventPartnersPolicy.js` com cópia em
`src/modules/events/domain/partners.js` e paridade). Até 200 parceiros por
evento; cada ação grava `audit_logs`. Apagar o evento (clube ou pessoa) leva
os parceiros junto; a exclusão de conta tira a pessoa de responsável.

**Testes (5a)**: `functions/eventPartners.test.js`,
`functions/eventPartnersPolicy.parity.test.js`,
`src/modules/events/domain/partners.test.js` e
`src/modules/events/domain/manage.test.js`.

### 5.3 Patrocínio na página (parte 5b1, mesma flag)

No `PartnerDialog`, o patrocinador, o apoiador, o institucional e a mídia
ganham a seção **Na página**: "Mostrar na página…" (`show_public`), a logo
(enviada a `uploads/{uid}/patrocinio/`; outra URL é recusada) e o destaque
(`presents`: `''` só na lista, `event` apresenta o evento, `modality`
apresenta uma modalidade do torneio do evento — `modality_id` —, `court` dá
nome a uma quadra — `court`; ids gravados). Fornecedor, prestador e locação
nunca vão a público. `partners_list` devolve também o `tournament_id` do
evento, para o diálogo oferecer as modalidades.

- **Quem vai a público**: `publicSponsors` (servidor, com cópia e
  paridade) — marcado, de tipo público e com o acordo FECHADO (`closed`,
  `delivered`, `finished`; conversa e proposta não). Leva só nome, cota,
  logo, site `https://` e o destaque; contato, valores e anotações nunca.
  Quem apresenta o evento vem primeiro; no máximo 40.
- **Onde é gravado**: `syncSponsors` (`functions/eventPartners.js`) copia a
  lista para `sponsors` do evento (`club_events`/`person_events`) e do
  torneio dele (`tournaments`) a cada salvar ou apagar parceiro, e quando o
  torneio do evento é criado (`games_tournament`, `pe_tournament`). Soltar o
  torneio do evento (`pe_detach_tournament`) apaga o `sponsors` dele. Lista
  vazia apaga o campo. `pe_get` devolve `sponsors`.
- **Onde aparece**: a faixa `SponsorsStrip`
  (`src/v2/components/sponsors/`) na página do evento de pessoa, na aba
  Detalhes do evento de clube, na Visão geral do torneio, na página pública
  `/p/:id` e no rodapé do telão do torneio (marcas em cartão branco, sem
  link). "Apresentada por X" no cartão da modalidade e no cartão dos campeões
  (`eventOf` do `PodiumBlock`); no telão a quadra leva o nome de quem a
  patrocina ("Quadra 1 · Rádio").
- **Leitura**: SÓ por `sponsorsOf`/`modalitySponsor`/`courtSponsor`
  (`src/core/domain/sponsors.js`, núcleo porque torneio e evento leem). Ela
  confere de novo cada item — o `club_events` é gravável por quem participa
  do evento —: logo só da pasta de patrocínio deste projeto, link só
  `https`, lista fechada de campos.

**Testes (5b1)**: o cenário "a vitrine" de `functions/eventPartners.test.js`,
`functions/eventPartnersPolicy.parity.test.js` e
`src/core/domain/sponsors.test.js`.

### 5.4 Relatório ao patrocinador, extras na sacola e resultado por modalidade (parte 5b2)

- **Relatório ao patrocinador**: na aba Parceiros, o patrocinador, o
  apoiador, o institucional e a mídia (que não recusaram) ganham "Relatório
  ao patrocinador" (`SponsorReportDialog`). O texto sai de
  `sponsorReportLines` (`events/domain/sponsorReport.js`, puro): quem é, a
  cota, o que apresenta (o evento, a modalidade ou a quadra), onde a marca
  aparece, o investimento e o recebido, o que entra em produto ou serviço e
  as contrapartidas (✓ entregue em…, ○ pendente). Os **números** vêm da ação
  `partner_report` (`functions/eventPartners.js`, só quem organiza): quem
  confirmou presença e, com torneio no evento, inscrições ativas, atletas
  diferentes, modalidades e jogos disputados — e os da modalidade que a
  marca apresenta. Só contagens (nenhum nome nem contato), calculadas na
  hora, nada gravado. Com a contagem falhando o relatório sai sem os números
  e a tela diz isso (nunca zero inventado). "Copiar relatório" para mandar
  pelo e-mail ou WhatsApp de quem organiza.
- **Extras na sacola do torneio** e **resultado por modalidade**: docs/64 §7.
  O resultado da modalidade vale nas contas do TORNEIO (a sacola); o
  patrocínio de uma modalidade do torneio de um evento entra nas contas do
  EVENTO (§7.7 do plano: no evento com torneio, uma conta só) e por isso não
  aparece nessa tabela.

**Testes (5b2)**: `functions/eventPartners.test.js` (o relatório),
`functions/tournamentBag.test.js` (extras e o lançamento com modalidade),
`functions/eventFinance.test.js` (paridade de `normalizeExtras`),
`events/domain/sponsorReport.test.js` e `tournament/domain/painel.test.js`.

### 5.5 Banner, imagem do telão, descrição, link e cotas à venda (2026-12-17)

Pedido do Flavio: "se eles tiverem banner próprio, imagem, precisa ter um
espaço para importar o banner e a descrição e tudo mais, para que esses sejam
mostrados". Mesma flag (`event_partners`), no evento e no torneio com
ferramentas de organização (§10). Nada migrado: vitrine e cota antigas seguem
valendo com os padrões abaixo.

**No cadastro do patrocinador** (`PartnerDialog`, seção "Na página", só para
os tipos públicos; patrocinador NOVO já nasce com "Na página" marcado, e os
blocos "Banner na página" e "Imagem no telão" ficam sempre abertos — antes
ficavam recolhidos e o Flavio não achou onde subir o banner): além da logo, a **descrição** ("Sobre o patrocinador",
até 400 caracteres, parágrafos mantidos), o **link na página** (`link_url`,
só `https://`; sem ele vale o site do contato) com o **texto do link**
(`link_label`, até 30), o **banner na página** (`banner_url` + `banner_alt`)
e a **imagem no telão** (`screen_url` + `screen_alt`). As duas imagens são
enviadas pelo mesmo `BannerUploader` das campanhas (com `spec`, `guide`,
`altId`), que mostra ANTES do envio o tamanho e confere a imagem
(`checkBannerImage`): pequena demais não sobe; proporção diferente sobe com
aviso. Medidas em `events/domain/sponsorImages.js`:

| Imagem | Proporção | Ideal | Mínimo | Peso |
|---|---|---|---|---|
| Banner na página | 4:1 | 1600 × 400 px | 800 × 200 px | até 1 MB (máx. 5 MB) |
| Imagem no telão | 16:9 | 1920 × 1080 px | 1280 × 720 px | até 2 MB (máx. 5 MB) |

O 4:1 segue a faixa larga dos sites (o "leaderboard" 728 × 90 do IAB tem
~8:1; 4:1 é o meio-termo que cabe no celular sem virar fita) e o 16:9 é o da
TV em Full HD. Imagem só da pasta `uploads/{uid}/patrocinio/` (a mesma régua
da logo, `LOGO_RE`, nos dois lados). Vão a público só nome, cota, logo,
banner, imagem do telão, descrição e link; contato, valores e anotações não.

**Nas cotas** (`TiersDialog`, `event_ops.partner_tiers`): a ORDEM das cotas
(setas ↑ ↓) é a ordem na página; cada cota tem o **tamanho da marca**
(`size`: `xl` destaque máximo, `lg` grande, `md` médio — padrão —, `sm`
pequeno; ids gravados), **"Logo nos cartões de campeões"** (`card`) e
**"Divulgar esta cota"** (`offer`), que abre o que dizer (`description`), uma
imagem (`image_url`, mesma pasta), o link do mídia kit (`link_url`), as vagas
(`slots`, 0 = sem limite, até 99) e "Mostrar o valor" (`show_price`).

**O que o servidor copia** (`syncSponsors`, agora também ao salvar as cotas):
- `sponsors[]` (`publicSponsors(partners, tiers)`): ordem = quem apresenta o
  evento, depois as cotas na ordem delas, depois quem não tem cota; cada item
  ganha `tier` (o nome da cota como ela está escrita), `size` (quem apresenta
  o evento é `xl`; sem cota, `md`), `card`, `banner_url/alt`,
  `screen_url/alt`, `description`, `link` (o `link_url` ou o site) e
  `link_label`.
- `sponsor_offers[]` (`publicTierOffers`): só as cotas com `offer`; `left` =
  vagas menos os patrocinadores com acordo fechado naquela cota (`null` sem
  limite); `price_cents` só com `show_price`. Nunca quem fechou nem contato.
  Vai ao evento, ao torneio dele e a `pe_get`; soltar o torneio apaga também.

**Onde aparece** (lido SÓ por `sponsorsOf`, `sponsorOffersOf`,
`cardSponsors` e `telaoSponsors`, em `src/core/domain/sponsors.js`, que
conferem de novo cada campo):
- **Página** (Visão geral do torneio, `/p/:id`, detalhes do evento de clube,
  evento de pessoa): `SponsorsStrip` mostra quem apresenta o evento (maior),
  a **faixa de banners** (rola para o lado, um toque abre a ficha), os
  patrocinadores **agrupados por cota** no tamanho da cota e, no fim, **"Seja
  patrocinador"** (`SponsorOffers`: o que a cota entrega, vagas, "Esgotada",
  valor se escolhido, "Quero patrocinar" com o link ou "fale com a
  organização"). Tocar numa marca com descrição ou banner abre a **ficha**
  (`SponsorDetailDialog`, carregada só no toque) com banner, logo, cota,
  descrição e o botão do link.
- **Modalidade**: o cartão mostra a logo de quem a apresenta, com link.
- **Telão**: a tela nova **"Patrocinadores"** (`patrocinio`, último tipo em
  `TELAO_SLIDE_KINDS`, valor de URL) — uma por patrocinador com imagem do
  telão e, sem ela, quem apresenta o evento (banner ou logo em cartão
  branco), no máximo 6 — nos telões do torneio e do evento; a quadra
  patrocinada mostra a logo ao lado do nome. Quem escolheu as telas antes
  (`?telas=` ou o que o navegador guardou) não ganha a nova sozinho.
- **Cartões de campeões**: até 4 logos (quem apresenta a modalidade, quem
  apresenta o evento e as cotas com "Logo nos cartões"), em cartão branco, no
  pé do cartão (`event.sponsors` de `buildMedalCard`).
- A impressão continua só com os nomes.

**Testes**: `functions/eventPartnersPolicy.parity.test.js` (imagens,
descrição, link, ordem por cota e cotas à venda nos dois lados),
`src/core/domain/sponsors.test.js`, `tournament/domain/telaoSlides.test.js`,
`trophies/domain/medalCard.test.js`,
`v2/components/events/partners/PartnerTiers.runtime.test.jsx` e
`v2/components/sponsors/SponsorsStrip.runtime.test.jsx`. De ponta a ponta,
no navegador (`tests/e2e/logado.spec.js`, "⭐ patrocínio", computador e
celular): com `tournament_org_tools` e `event_partners` ligadas, quem organiza
cadastra o patrocinador pelo formulário SUBINDO logo, banner e imagem do
telão (Storage no emulador), e as imagens CARREGAM na Visão geral do torneio,
na ficha (descrição e link), na tela "Patrocinadores" do telão e em `/p/:id`
aberta por quem não entrou. Para isso a régua `LOGO_RE` aceita também o link
do emulador do Storage, mas só no build dos testes
(`VITE_FIREBASE_USE_EMULATORS`) e no emulador de funções
(`FUNCTIONS_EMULATOR`) — em produção, só `firebasestorage.googleapis.com`
(há teste).

**Como ligar** (o que precisa estar valendo para a aba aparecer): as flags
`event_partners` e, no torneio, `tournament_org_tools` (Painel admin →
Funcionalidades), e o torneio com "Ferramentas de organização" (na criação
ou na aba Geral, `TournamentOrgToolsCard`). Aí a gestão do torneio ganha
"Patrocínio e fornecedores" (`?secao=parceiros`). No evento de clube ou de
pessoa basta `event_partners` (aba Parceiros de "Gerir evento").

**Onde fica o lugar do banner** (🐞 2026-12-17: o Flavio, com as flags
ligadas, não achava onde subir o banner). Três mudanças, sem banco novo:

- Com a flag `tournament_org_tools` ligada, a aba **Patrocínio e
  fornecedores** aparece em todo torneio (menos no de evento de clube e no
  embutido no evento). Com as ferramentas desligadas no torneio, ela mostra
  o `TournamentOrgToolsCard` com uma linha dizendo que patrocinador com logo,
  banner e imagem do telão faz parte das ferramentas; ligar ali abre a aba
  de verdade. As outras abas das ferramentas seguem só com `org_tools`.
- No `PartnerDialog`, a seção **"Na página: logo, banner e imagem do
  telão"** vem logo depois do nome e da situação (antes de Dinheiro e
  Contrapartidas), com logo, destaque, descrição, link, banner e imagem do
  telão **sempre à vista** para os tipos públicos — antes eles só apareciam
  depois de marcar "Mostrar na página", e o banner e o telão ficavam em
  blocos recolhidos. Banner e telão são `<section aria-label>` com título.
  O patrocinador novo já nasce com "Mostrar na página" marcado; desmarcar
  segue tirando da página (o servidor só publica com acordo fechado).
- Na lista, cada patrocinador, apoiador, institucional ou mídia ganha o
  atalho "Pôr logo, banner e imagem do telão" (ou "Logo, banner e imagem do
  telão", se já tem), que abre o mesmo diálogo; a lista vazia diz que é em
  "Novo parceiro".

O e2e "⭐ patrocínio" parte de um torneio SEM as ferramentas: liga na própria
aba e sobe as três imagens.

## 6. Local e reservas (parte 6, flag `event_venue`, default OFF)

Em "Gerir evento" (de clube e, com `events_for_all`, de pessoa) a aba
**Local** (`?aba=local`, `EventVenuePanel`). Tudo pela `eventManage`
(`functions/eventVenue.js`, régua em `functions/eventVenuePolicy.js` com
cópia em `events/domain/venue.js` e paridade); só quem organiza lê e muda.
A flag barra a aba e as ações; o que já foi gravado fica.

- **Onde vai ser**: uma arena da plataforma (nome, cidade e endereço vêm da
  arena) ou outro lugar (nome, endereço, cidade). O aluguel de um local de
  fora é uma **locação em Parceiros** (§5), com as parcelas — é assim que
  entra nas contas.
- **Como chegar e áreas do local** (credenciamento, atendimento médico,
  descanso, imprensa…). Com "Mostrar na página", o servidor copia o local,
  as instruções e as áreas para o documento do evento em `venue_public`
  (`publicVenue`; desmarcar apaga a cópia) e a página do evento os mostra
  (`VenueInfo`, que confere os tipos de novo: `club_events` é gravável por
  quem participa). ⚠️ O campo é `venue_public` porque `venue` já é o NOME do
  lugar no evento de pessoa — o local nunca o sobrescreve (há teste).
- **Materiais**: o que o evento precisa, quantidade, quem fornece, custo
  (para planejar — o pago entra pelo Financeiro ou por um fornecedor em
  Parceiros), situação (falta providenciar · garantido · devolvido) e se foi
  emprestado. O resumo diz quantos faltam e quantos emprestados faltam
  devolver. Nunca vai à página.
- **Pedido de quadras à arena** (`court_request`): faixas de dia + horário
  com as quadras de cada uma (só quadras daquela arena; até 5 pedidos
  aguardando), valor combinado opcional e recado. Quem gere a arena recebe o
  aviso e responde na Central → Reservas → **Pedidos de eventos**
  (`?aba=eventos`, `ArenaEventRequestsPanel`), que também entra no "Precisa
  de você" da arena (`arenaPendingItems`, fonte `eventRequests`).
  - **Confirmar** (`arena_court_decide`) confere o choque com reservas
    ativas COM quadra e com os bloqueios gravados; havendo choque, a tela o
    mostra e só grava com "Confirmar mesmo assim" (`force`). Confirmado, o
    servidor grava um `arena_unavailabilities` por quadra e faixa
    (`source: 'event'`, `event_court_request_id`, nota "Evento: …") — o
    calendário, a reserva e a grade da arena já respeitam bloqueios. Com
    valor e a flag `event_partners`, nasce uma **locação** em Parceiros
    (`court_request_id`, parcela no primeiro dia), que leva o valor às
    contas como qualquer parceiro.
  - **Recusar** pede o motivo, que vai ao evento.
  - **Cancelar** (quem organiza): o confirmado pede motivo, apaga os
    bloqueios, apaga a locação automática se nada foi pago e avisa a arena.
  - Excluir o evento cancela os pedidos e devolve os horários
    (`cleanupVenue`).
  - Limite conhecido: o choque não vê bloqueios só DERIVADOS (dia de jogo,
    aula, jogo aberto sem documento gravado) nem reservas sem quadra — a
    arena olha o calendário antes de confirmar.

O torneio básico não tem a aba: o torneio com ferramentas de evento vive
dentro de um evento de pessoa (§3) e usa a do evento.

**Dados**: `event_venue/{alvo}` e `event_court_requests/{id}` **sem regra**
(só o servidor); `venue_public` no `club_events`/`person_events`. Na
exclusão de conta o pedido fica, sem `created_by`/`decided_by`.

**Testes (6)**: `functions/eventVenue.test.js`,
`functions/eventVenuePolicy.parity.test.js`,
`arenas/domain/arenaPending.test.js` e `events/domain/manage.test.js`.

## 7. Duplicar com escolhas, fechamento e ajuda (parte 7)

Sem flag nova, sem regra, sem coleção: cada peça vale quando a ferramenta
que ela toca está ligada.

### 7.1 Duplicar levando o que a pessoa escolhe

"Duplicar" (evento de clube, §4 de docs/59, e evento de pessoa, §4.3)
mostra **"Levar também"** (`DuplicateChoices.jsx`, `useDuplicateChoices`),
tudo marcado de início: **equipe**, **quadro e tarefas**, **parceiros**
(só com `event_partners`) e **local** (só com `event_venue`). A tela manda
`include` na ação `copy_from`; o servidor (`functions/eventOps.js`) só
aceita os quatro valores de `INCLUDE` e, sem `include`, faz o de sempre.

- **Equipe** (`copiarEquipe`, `functions/eventTeam.js`): os membros e as
  funções próprias. Quem tem conta (menos quem duplica) volta a
  `invited` e recebe o convite de novo; ninguém entra na equipe sem aceitar.
- **Quadro e tarefas**: as colunas e até `LIMITS.tasks` tarefas, todas na
  primeira coluna e abertas, checklist desmarcado. O prazo anda o mesmo
  número de dias que o evento; no evento de clube (criado sem data) o prazo
  fica em branco, e a tela diz isso. Responsável só se ele também foi
  copiado; `assignee_uids` só dos membros ativos.
- **Parceiros** (`copiarParceiros`, `functions/eventPartners.js`): como
  **contatos** — situação "Em conversa", sem parcelas, permuta, responsável
  nem "Na página"; contrapartidas só com o texto. A locação nascida de um
  pedido de quadra (`court_request_id`) não é copiada.
- **Local** (`copiarLocal`, `functions/eventVenue.js`): lugar, instruções,
  áreas e materiais (de volta a "precisa"), e o `venue_public` do novo
  evento. Pedidos de quadra não são copiados: o novo evento pede de novo.

As escritas extras vão em lotes de 400, depois do lote principal.
Datas, respostas, pagamentos e lançamentos seguem de fora.

### 7.2 Fechamento do evento

No fim do Painel (`EventPanel`, `data-dica="evento-fechamento"`),
**"Fechamento do evento"** lista o que ficou em aberto: tarefas abertas,
pagamentos de participantes pendentes, devoluções, contas não fechadas,
contrapartidas não entregues e parcelas de parceiros a receber/pagar, cada
um com o atalho para a aba que resolve, e o saldo das contas
(`closingReport` em `events/domain/eventPanel.js`). Nasce recolhido e abre
sozinho depois do fim do evento (`eventEnded`; o evento de clube não guarda
o fim, então abre quando a pessoa pede). Zero banco: lê as MESMAS
consultas das abas, cada uma só com a ferramenta ligada, e fonte que falhou
ou não carregou aparece em "Não deu para conferir" — nunca "tudo certo".

### 7.3 Ajuda e reflexos

- Central de Ajuda (`helpCenter.js`): artigos `evento-painel-equipe-tarefas`,
  `evento-parceiros`, `evento-local`, `torneio-com-ferramentas-de-evento`
  (parte Atleta) e `pedidos-de-eventos` (parte Arena), cada um atrás da
  flag que o liga, e as pistas "Ajuda para esta tela" de Gerir evento e da
  Central da arena.
- Avisos: o link `/eventos/…` cai na área **"Clubes e eventos"** da central
  de notificações (`noticeAreaFromLink`, cópia em
  `functions/notificationPrefs.js`), não mais em "Outros".
- Início: o cartão "Torneios que você organiza" mostra também os eventos
  que a pessoa organiza (com `events_for_all`), com consulta e erro
  próprios, e o torneio que vive num evento abre na gestão do evento.
- Busca geral (`V2CommandPalette` + `searchAll`): com `events_for_all`, acha
  os eventos abertos pelo título, local ou cidade (a MESMA lista pública de
  `pe_list` escopo `region`, consultada só com a busca aberta) e leva a
  `/eventos/:id`. Lista que falhou entra em "não carregou", como as outras.
- Impressão do torneio (`PrintTournament`): os patrocinadores (`sponsorsOf`)
  saem no cabeçalho da folha e "Apresentada por" em cada modalidade
  patrocinada (`modalitySponsor`) — só o nome, como na vitrine.
- Exportação de conta (Configurações → baixar meus dados): os eventos de
  pessoa que organiza e respondeu e, agora, as tarefas abertas e os convites
  de equipe (`team_mine`, `collectPersonEventsExport`); falhando, a parte
  sai em "incompleto". A exclusão de conta já cobria eventos, tarefas,
  parceiros e pedidos de quadra (`functions/accountDeletion.js`).

### 7.4 Ligar e desligar cada aba do evento

Quem organiza escolhe, evento a evento, as ferramentas que a gestão mostra:
Gerir evento → Geral → **"Abas desta gestão"** (`EventTabsChoice.jsx`), no
evento de clube (com `event_operations`) e no de pessoa (com `events_for_all`).

- Grava só `event_ops.tabs_off` (lista), pela ação `tabs_set` da `eventManage`
  (`functions/eventOps.js`, só quem organiza, auditoria `event_tabs_set`).
  Nenhuma regra nova; nada é apagado: desligar só tira a aba e o cartão do
  Painel, e ligar de novo traz tudo como estava.
- Só as abas de `OPTIONAL_TABS` podem sair (programação, presença, avisos,
  equipe, tarefas, financeiro, parceiros, local, competições), cópia com
  paridade em `events/domain/eventPanel.js` (`tabsShown`, `tabChoices`). Geral,
  Painel, Participantes, Administradores e Jogos/Datas ficam sempre.
- No evento de pessoa, **Competições não sai** enquanto houver torneio ou dia
  de jogo ligado (`keep`), para a gestão deles não sumir.
- Vale para quem organiza. Quem é só da equipe segue vendo Equipe e Tarefas
  (o desligar é uma escolha de gestão, não uma trava de acesso).
- Duplicar copia a escolha para o evento novo.

**Testes**: `functions/personEventOps.test.js` (duplicar com escolhas),
`DuplicateChoices.runtime.test.jsx`, `events/domain/eventPanel.test.js`
(`closingReport`, `eventEnded`), `EventPanel.runtime.test.jsx` e
`notifications/domain/noticeFeed.test.js`.

## 8. O que a revisão achou que faltava (parte 8)

A revisão item a item do pedido (2026-12-17) listou o que ainda não existia.
Cada item entra atrás das MESMAS flags da ferramenta que ele completa; nada
antigo é migrado.

### 8.1 Lembretes ligados um a um

Com "Lembretes automáticos" ligado (aba Avisos), cada lembrete tem o próprio
interruptor: **véspera** ("é amanhã"), **prazo de resposta** (só no evento de
clube) e **prazo de pagamento**. Grava `event_ops.reminders_off` (lista de
`amanha`, `responder`, `pagar` — ids gravados, `EVENT_REMINDER_KINDS` em
`events/domain/ops.js`, paridade com `REMINDER_KINDS` de
`functions/eventOps.js`) pela mesma ação `reminders_set` (campo `off`
opcional: sem ele, a escolha de antes fica). Ausente = todos ligados, como
sempre foi. A varredura (`lembretesDoEvento`) pula os desligados; duplicar
copia a escolha.

### 8.2 Valor previsto e modalidade na tarefa

A tarefa do quadro ganha, opcionais, **valor previsto** (`amount_cents`, até
R$ 1.000.000, digitado em reais e lido por `parseBrlCents`) e **modalidade**
(`modality_id`, só do torneio DESTE evento — o servidor confere pelas
modalidades do torneio, `modalidadesDoEvento` em `functions/eventTeam.js`, e
recusa as de outro). `team_get` devolve `modalities` (id e nome). No quadro:
selo com o valor e a modalidade no cartão, filtro "Modalidade" e a linha
"Valor previsto nas tarefas mostradas · ainda a fazer" (`taskCostSummary`).
O valor é **estimativa**: não entra nas contas do evento (o gasto de verdade é
lançado lá). Duplicar leva o valor e nunca a modalidade (é de outro torneio).

### 8.3 Modelos de tarefas da pessoa

Além dos modelos prontos (`torneio`, `evento`), quem organiza **guarda o
quadro como modelo** (botão "Modelos" do quadro, `TaskTemplatesDialog`): vão
título, prioridade, etiquetas, itens (desmarcados) e valor; o prazo vira "N
dias antes/depois do 1º dia do evento". Responsáveis, descrição, modalidade e
histórico não vão. Até 10 modelos por pessoa, 100 tarefas cada.

- Mora em `event_task_templates/{uid}` (**sem regra**: só a `eventManage`),
  ações `team_templates_mine`, `team_template_save` (transação) e
  `team_template_delete`; aplicar é o mesmo `team_template_apply` com
  `template: 'u:<id>'`, que ACRESCENTA as tarefas.
- O modelo é da pessoa, não do evento: outra pessoa da organização não o vê.
- Exclusão de conta apaga o documento (`DELETE_BY_ID`); a exportação de dados
  leva os modelos (`task_templates` em `collectPersonEventsExport`, falha
  dita em `incomplete`).

### 8.4 O que cada função libera e quem coordena a modalidade

Na aba Equipe, quem organiza marca, numa tabela **função × permissão** ("O que
cada função libera", `RoleGrants` em `EventTeamPanel`), o que mais cada função
pode fazer além de ver a equipe e mover as próprias tarefas. As permissões são
uma lista fechada, ids gravados (`TEAM_GRANTS` em `events/domain/eventTeam.js`,
`GRANTS` em `functions/eventTeamPolicy.js`, com paridade):

- `tasks` — criar, editar e apagar QUALQUER tarefa do quadro;
- `checkin` — marcar a presença no dia (aba Presença; a lista vem da ação
  `checkin_people`, só quem vai, sem contato);
- `finance` — registrar pagamentos como tesoureiro do financeiro do evento
  (aba Financeiro; não vale na sacola do torneio, que segue com os
  tesoureiros dela).

Grava `event_ops.team_role_grants` (`{ <função>: [permissões] }`) pela mesma
ação `team_roles_save` (campo `grants` opcional: sem ele, a escolha de antes
fica). Só vale para quem **aceitou** o convite (`grantsOf`); tirar a função de
alguém tira o que ela liberava. Ausente = ninguém da equipe ganha nada além do
de antes.

Cada pessoa da equipe pode também **coordenar modalidades**
(`team[].modalities`, até 20, só do torneio deste evento — o servidor confere
por `modalidadesDoEvento`): ela cria, edita e apaga as tarefas DAQUELAS
modalidades, sem mexer no resto do quadro. Na tela, `taskPowers` decide o que o
botão e o formulário oferecem; no servidor, `podeMexerNasTarefas` confere de novo
(na edição, a modalidade antiga e a nova). Duplicar leva as permissões das
funções e nunca as modalidades (são de outro torneio).

Limite: os avisos automáticos do financeiro (pagamento declarado) seguem indo
só aos tesoureiros nomeados e a quem organiza, não a quem tem `finance` pela
função.

### 8.5 Cotas de patrocínio e categoria do fornecedor

Em Parceiros, o botão **"Cotas"** (`TiersDialog`) guarda as cotas DESTE
evento: nome, valor de referência e as contrapartidas de cada uma (ex.:
Master, Ouro, Prata, Apoio). Até 10 cotas, 10 contrapartidas cada, nomes sem
repetir. Mora em `event_ops.partner_tiers` (`{ id: 't1', name, amount_cents,
counterparts[] }`), gravado só pela ação `partner_tiers_save` (quem
organiza; régua `normalizeTiers` com paridade) e devolvido por
`partners_list` como `tiers`. Cada cota mostra quantos patrocinadores tem e o
valor combinado neles (`tierUsage`, só da tela).

No cadastro do patrocinador ou apoiador, o campo Cota sugere as cotas do
evento (sem nenhuma, as sugestões de sempre); com uma escolhida, **"Usar o
valor e as contrapartidas da cota"** copia as contrapartidas que faltam e põe
o valor em "Dividir um total". O parceiro continua guardando só o NOME da
cota (`tier`): mudar a cota depois não mexe em quem já está cadastrado.
Duplicar com "Parceiros" leva as cotas.

Fornecedor, serviço e locação ganham **Categoria** (`segment`, opcional, até
40 caracteres — `SEGMENT_TYPES`): texto livre com sugestões (bolas,
camisetas, troféus, arbitragem…) e as já usadas no evento; aparece no cartão
do parceiro. É outra coisa que a categoria das contas (`category`), que segue
a lista fixa das contas do evento.

Tipos próprios de atividade na Programação já existiam (§3.4: "Outro" com o
nome escrito, `kind_label`, sugerindo os já usados).

### 8.6 Orçamento por modalidade (previsto × realizado)

O "Por modalidade" do cartão Dinheiro do Painel (`modalityResults`,
`tournament/domain/painel.js`) separa o que é ORÇAMENTO do que já aconteceu.
Uma receita ou despesa lançada como **prevista** (`event_ledger.planned`) com
a modalidade é o orçamento dela; quando é paga ou recebida (`entry_settle`),
passa a contar como realizada. Colunas: receita prevista (inscrições +
receitas, previstas incluídas), recebido (inscrições confirmadas pela mesma
conta da sacola + receitas realizadas), despesas pagas, despesas previstas,
**resultado até agora** (`realized` = recebido − despesas pagas) e
**resultado previsto** (`result`, com tudo). A previsão nunca entra no saldo,
como nas contas do evento (docs/59 §7). Uma modalidade só com previsões já
aparece. Zero banco: os campos já existiam.

**Testes**: `tournament/domain/painel.test.js` (orçamento por modalidade).

### 8.7 Tarefa com valor nas contas e quem fornece cada item extra

**"Lançar nas contas"** (diálogo da tarefa, `TaskToAccounts`): uma tarefa com
valor previsto vira uma **previsão** nas contas do evento pelo MESMO
formulário das contas (`EntryForm` de `FedLedgerTab`, com `preset`: valor,
título e prazo da tarefa; a pessoa escolhe a categoria). Aparece só com a flag
`event_finance` e para quem lança nas contas (quem organiza ou a função com
"finance", §8.4); o servidor (`eventFinance` `entry_add`) confere de novo.
Cada "Lançar" cria uma previsão nova; quando for pago, "Aconteceu" nas contas.
A tarefa em si não muda (o valor dela continua estimativa, §8.2). As contas são
as do EVENTO (sem modalidade: o orçamento por modalidade, §8.6, é lançado nas
contas do torneio).

**Quem fornece cada item extra**: no financeiro do evento (de clube ou de
pessoa), com a flag `event_partners` ligada, cada item extra (camiseta, kit,
almoço) pode apontar o parceiro que o fornece (`event_finance.settings.extras[].partner_id`,
opcional, régua `normalizeFinance` com paridade; a lista vem de
`useEventSuppliers`, só quem organiza a lê). No Caixa, a contagem de cada item
diz quem fornece ("12× Camiseta M · Malharia X") — a lista para a gráfica ou o
hotel. O torneio não tem parceiros próprios (moram no evento), então lá o campo
não aparece.

**Testes**: `EventTasksBoard.runtime.test.jsx` (quem vê "Lançar nas contas") e
`functions/eventFinance.test.js` (paridade com `partner_id`).

**Testes**: `functions/eventOps.test.js` (lembretes desligados),
`functions/eventTeam.test.js` (valor, modalidade de outro torneio, modelo
da pessoa, o que cada função libera e quem coordena, §8.4),
`functions/eventTeamPolicy.parity.test.js`, `events/domain/manage.test.js`,
`functions/eventPartners.test.js` e `eventPartnersPolicy.parity.test.js` (cotas
e categoria, §8.5), `PartnerTiers.runtime.test.jsx`,
`events/domain/eventTeam.test.js`, `EventOpsPanels.runtime.test.jsx`,
`EventTasksBoard.runtime.test.jsx` e `personEventsExport.test.js`.

## 9. Revisão no navegador (2026-12-17)

O fluxo inteiro foi rodado num navegador de verdade contra os emuladores, com
as flags de evento ligadas: criar o torneio "Com ferramentas de evento", passar
por todas as abas de "Gerir evento" (computador e celular, sem erro no console
nem rolagem lateral), chamar alguém para a equipe (o convite chega à Minha
área dela e ela entra em "Gerir evento" só em Equipe), criar tarefa com valor,
cadastrar patrocinador com parcela e marcá-la recebida. O que mudou:

- **As contas do evento sem cobrar a participação** (docs/59 §7): a parcela
  recebida era gravada mas não aparecia, porque o financeiro desligado para
  quem participa escondia Lançamentos e Prestação de contas de quem organiza.
  Agora só o Caixa some (`financeSubTab`). Vale igual no torneio (sacola
  desligada, contas do torneio visíveis).
- O cartão "Com ferramentas de evento" da criação diz o que ele traz (painel,
  equipe e tarefas, financeiro e contas, patrocinadores e fornecedores, local e
  quadras, programação e convites).
- Os campos de texto da primeira etapa da criação de torneio ganharam rótulo
  ligado ao campo (`htmlFor`/`id`), para leitor de tela e toque no rótulo.

**Testes**: `financeSubTab.test.js` e `EventFinancePanel.runtime.test.jsx`.

## 10. O torneio é o evento: ferramentas de organização no próprio torneio (flag `tournament_org_tools`, default OFF)

O dono corrigiu o rumo em 2026-12-17: não existe um evento separado do
torneio. Quem organiza um torneio organiza a realização dele — local (arena da
plataforma ou não), patrocínio, fornecedores e locações, equipe, tarefas e o
recado aos inscritos — e no torneio se fala em **inscritos** e **equipe**,
nunca em "participantes". O dinheiro é o Financeiro de sempre (a sacola,
docs/64): por modalidade ou pelo número de inscrições.

### 10.1 Ligar e desligar

- **Na criação** (`/torneios/criar`, etapa Identidade): "Torneio básico"
  (padrão) ou **"Com ferramentas de organização"**, que grava
  `tournaments.org_tools: true` (campo opcional; ausente = básico). Só com a
  flag e fora dos caminhos `?federacao=`/`?clube=`. Nenhum evento é criado.
- **Depois**: aba Geral → cartão "Ferramentas de organização"
  (`TournamentOrgToolsCard`), interruptor que grava `org_tools` pelo
  `updateTournament` de sempre (a regra de `tournaments` já deixa quem
  administra mudar o campo). Desligar só esconde as abas: nada é apagado.
- O torneio de **evento de clube** (`origin: 'club_event'`) não tem o cartão
  nem as abas: ele se organiza no próprio evento (docs/59).
- Nada foi migrado: torneio antigo segue básico até alguém ligar.

`orgToolsOn(flag, torneio)` (`V2TournamentAdminPanel.jsx`) é a pergunta única
da tela: flag ligada, `org_tools === true` e origem diferente de `club_event`.

### 10.2 As abas (gestão do torneio)

| Aba (`?secao=`) | O que é | Peça |
|---|---|---|
| Equipe (`equipe`) | quem trabalha no torneio, com funções; o convite chega à Minha área | `EventTeamPanel` |
| Tarefas (`tarefas`) | quadro ou lista, responsável, prazo, valor previsto, modalidade | `EventTasksBoard` |
| Avisos aos inscritos (`avisos`) | recado a todos os inscritos, a quem está fora da lista de espera, à lista de espera ou a quem ainda não pagou (só com a sacola), opcionalmente de uma modalidade; lembretes "é amanhã" e de pagamento | `EventNoticesPanel` |
| Patrocínio e fornecedores (`parceiros`) | patrocinadores, apoios, fornecedores, prestadores e locações, com parcelas que entram nas contas do torneio | `EventPartnersPanel` |
| Local (`local`) | onde é, como chegar, áreas e materiais; arena da plataforma com o pedido de quadras | `EventVenuePanel` |
| Premiação e brindes (`premiacao`) | troféus, medalhas, prêmio em dinheiro, kits e brindes por modalidade e colocação (§11) | `TournamentAwardsPanel` |

São as MESMAS peças do evento, com o alvo `{ kind: 'tournament', id }`. O
vocabulário troca por contexto: as abas do torneio ficam dentro de
`ToolKindContext` (`src/v2/components/events/toolKind.js`) e os textos dessas
peças passam por `useToolText()` (`tt`), que troca "evento" por "torneio"; as
traduções dessas variantes estão no catálogo de eventos e o teste
`toolKind.test.js` confere que cada uma existe. O Painel (`?secao=resumo`)
ganha a seção "Organização do torneio" com os cartões de tarefas, equipe e
parceiros (`EventToolSummary`).

### 10.3 Quem entra (equipe com atribuições por área)

- **Quem organiza**: o criador, os administradores do torneio
  (`tournament_admins`) e o admin da plataforma — veem tudo. Eles aparecem
  **na própria aba Equipe**, com o selo "Criou o torneio" / "Administra o
  torneio" (o servidor os junta à lista em `comAdmins`, sem gravar nada), e
  podem ser responsáveis por tarefas. Dar ou tirar a administração segue na
  aba Geral → Admins do torneio.
- **A equipe** (aceitou o convite e não administra o torneio): abre
  `/torneios/:id/gerenciar` e vê **Tarefas**, **Equipe** e cada aba da gestão
  cuja **atribuição** tem. As atribuições são as abas do torneio, todas
  (`TOURNAMENT_GRANTS`: `general`, `lists`, `modalities`, `patterns`,
  `registrations`, `draw`, `results`, `finance`, `team`, `tasks`, `notices`,
  `partners`, `venue`, `awards` — ids gravados), **sem limite**: vêm da função
  (tabela "O que cada função libera") e da própria pessoa ("Atribuições só
  desta pessoa"). A tela recebe `areas` (`my_grants` de `team_get`) e
  `V2TournamentAdminPanel` mostra só as abas delas (`TAB_GRANT`); o Painel é
  só de quem administra. Na aba Geral, a equipe edita os dados e o status, mas
  não vê Admins do torneio, chancela, ferramentas de organização, arquivar nem
  duplicar (`fullAdmin`).
- **"Montar a equipe"** (`team`): quem a tem chama, edita e tira pessoas,
  mas só dá **as atribuições que ele mesmo tem** (`cabeNasMinhas` no
  servidor); funções próprias e a tabela de funções seguem de quem organiza, e
  o contato só quem organiza vê.
- No evento (clube e pessoa) nada mudou: `tasks`, `checkin` e `finance`
  (`EVENT_GRANTS`), agora também por pessoa.

### 10.4 Servidor (e a trava no banco, parte a parte)

O alvo `tournament` entrou em `resolveTarget` (`functions/eventTargets.js`,
`alvoTorneio`): os dados ficam nas mesmas coleções das ferramentas do evento,
com a chave `tournament_{id}`, e só as callables `eventManage`/`eventFinance`
escrevem.

**As atribuições valem no BANCO**, não só na tela. O servidor deriva da
equipe (`event_ops/tournament_{id}`: funções + atribuições da pessoa) uma
coleção **só do servidor**, `tournament_staff/{torneio}_{uid}`
(`{ tournament_id, uid, areas[], updated_ms }`, `functions/tournamentStaff.js`,
`syncStaff`), refeita a cada mudança da equipe, quando `org_tools` muda e,
em todo torneio com `org_tools`, quando o admin liga ou desliga a flag
`tournament_org_tools` (gatilho `tournamentStaffOnFlag`, `syncAllStaff`: a
equipe montada antes passa a valer sem ninguém salvar de novo);
existe só com a flag, `org_tools` e origem diferente de `club_event`, e some
com o torneio (`cleanupStaff`). A regra lê esse documento por `tA(torneio,
[áreas])` (`firestore.rules`): inscrições `registrations`; modalidades
`modalities` (e `draw`/`results` para atualizar as fases); jogos, grupos e
classificação `draw`/`results`; quadras `general`/`draw`; anúncios
`general`/`notices`; o documento do torneio `general`/`lists`/`patterns`/`results`
(mas `org_tools` só quem administra); e a equipe lê o torneio em rascunho. As
ferramentas do servidor conferem a mesma área (`podeArea`): parceiros
`partners`, local `venue`, premiação `awards`, avisos `notices`, sacola
`finance`, troca de conta da inscrição `registrations` (`temArea`) e o mínimo
de inscritos `modalities`. Admins do torneio, controle de linhas e resultado de
federação seguem só de quem administra. Provas: `tests/rules/tournamentStaff.rules.test.js`
e `functions/tournamentStaff.test.js`.

- A flag `tournament_org_tools` libera todas as ferramentas do torneio no
  servidor (`toolsOn`); `org_tools` é só a escolha de mostrar as abas.
- Avisos (`functions/eventOps.js`): os grupos vêm das inscrições
  (`inscritosDoTorneio`), com `modality_id` opcional; os lembretes são "é
  amanhã" e "pagar" (não há "responder"); presença e "duplicar" são recusados
  no torneio.
- Contas: a parcela recebida de um parceiro entra nas contas do torneio como
  linha automática, como no evento. Na sacola, a equipe com a atribuição
  `finance` age como tesoureira (`eventFinance`).
- Testes: `functions/tournamentOrgTools.test.js`.

### 10.5 O que mudou no evento de pessoa

- A aba Competições de "Gerir evento" não cria nem liga torneio novo: sem
  torneio ela mostra "Criar um torneio" (leva a `/torneios/criar`). O cartão
  "Gerir como evento" da aba Geral do torneio saiu.
- O torneio que **já estava** ligado a um evento segue funcionando; ele é
  gerido em `/torneios/:id/gerenciar` (`eventTournamentLinks` só redireciona o
  torneio de evento de clube), mostra na aba Geral a que evento está ligado, e
  "Voltar a torneio básico" (Competições do evento, `pe_detach_tournament`)
  desfaz o elo sem apagar nada.
- O servidor ainda aceita `pe_tournament` com `create` e
  `pe_attach_tournament` (nenhuma tela os oferece; ficam para não quebrar
  quem chama e os testes).
- A sacola volta a valer no torneio ligado a um evento de pessoa (PR #532):
  só o torneio de evento de clube usa o financeiro do evento.

### 10.6 O que ainda não existe

Avaliação da premiação pelo atleta e entrega registrada por pessoa (quem
recebeu cada medalha) — fora de propósito por ora.

## 11. Premiação e brindes (flag `tournament_org_tools`)

Na gestão do torneio "com ferramentas de organização", a aba **Premiação e
brindes** (`?secao=premiacao`, `TournamentAwardsPanel`) lista o que o torneio
entrega: troféu, medalha, prêmio em dinheiro, kit, brinde ou outro, de uma
modalidade (ou do torneio todo) e de uma colocação (1º a 4º, todos os
inscritos ou sem colocação), com quantidade, valor por unidade, **quem paga**
(a organização, um parceiro cadastrado em Patrocínio e fornecedores, ou "já
temos"), situação (a providenciar, pronto, entregue), prazo e anotações.

- **Montar sugestão**: 1º, 2º e 3º de cada modalidade, medalha ou troféu, com a
  quantidade contada (atletas por inscrição: simples 1, duplas 2, equipe o
  `team_config.team_size`; dois 3º lugares quando a última fase é mata-mata
  sem disputa de 3º). Os itens entram junto com os que existem; nada é
  apagado (`suggestAwards`, `src/modules/tournament/domain/awards.js`).
- **Nas contas**: o que a organização paga e ainda está "a providenciar" entra
  nas contas do torneio como **previsão** (`auto: 'award_planned'`, categoria
  "Troféus e brindes" ou "Outras despesas" no prêmio em dinheiro, na data do
  prazo ou na do início do torneio, com a modalidade). A previsão nunca entra
  no saldo. Comprado (pronto ou entregue), a previsão sai: a despesa de
  verdade a organização lança à mão no Financeiro — assim nada conta duas
  vezes. O resultado por modalidade do Painel (`modalityResults`) soma essa
  previsão na modalidade.
- **Na página**: o item marcado "Mostrar na página do torneio" vai ao bloco
  **Premiação** da Visão geral e da página pública `/p/:id`
  (`TournamentAwardsShowcase`), lido só por `awardsOf`. Vai só o tipo, o nome,
  a modalidade e a colocação; no prêmio em dinheiro, o valor do prêmio. Custo,
  quem paga e anotações nunca saem.

Servidor (`functions/tournamentAwards.js`, ações `awards_list`, `award_save`,
`award_delete`, `awards_add` na `eventManage`): só com a flag
`tournament_org_tools` e só quem organiza o torneio (criador,
`tournament_admins`, admin da plataforma). A lista mora em
`event_ops/tournament_{id}.awards` (sem regra; sai junto quando o torneio é
apagado) e a vitrine é a cópia `tournaments/{id}.awards_public`, refeita a
cada mudança (vazia apaga o campo). O servidor confere que a modalidade é do
torneio e que o parceiro existe; acrescentar vários é tudo ou nada; até 200
itens. Régua em `functions/tournamentAwardsPolicy.js`, paridade com
`awards.js` em `tournamentAwardsPolicy.parity.test.js`; testes em
`functions/tournamentAwards.test.js`. Ids de tipo, colocação, origem e
situação são gravados: nunca renomeie.


**Ajuda**: o artigo `torneio-com-ferramentas-de-evento` (Central de Ajuda,
atrás da flag) cita a premiação e leva aos guias `torneio-ferramentas`
(aba Geral → "Ferramentas de organização", âncora
`torneio-ferramentas-organizacao`) e `torneio-premiacao` (aba
`torneio-aba-premiacao` → botões `premiacao-acoes`), os dois com
`flags: ['tournament_org_tools']`.
