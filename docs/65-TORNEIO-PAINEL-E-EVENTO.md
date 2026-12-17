# 65 — O Painel do torneio (e o torneio como evento)

> Frente aprovada pelo dono em 2026-12-16: **qualquer pessoa cria evento**
> (basta ela: clube, arena, professor ou federação são só "Organizado por",
> opcional), e o torneio é **básico** (inscrições, modalidades, jogos e
> resultados, como sempre) ou **com ferramentas de evento** (equipe, tarefas,
> patrocínio, fornecedores, locação…). Sai em sete partes; este documento
> descreve o que JÁ existe no código e cresce a cada parte.

| Parte | O que é | Estado |
|---|---|---|
| 1 | Painel do torneio (também no básico) | ✅ no código |
| 2 | Evento de pessoa (`person_events`, flag `events_for_all`) | ✅ no código: 2a (o evento, §2) e 2b (mural, convite por link e financeiro nele, §2.4); operação do dia e equipe vêm na parte 4 |
| 3 | Torneio básico ou com ferramentas de evento | ⏳ |
| 4 | Equipe, funções e tarefas (quadro ou lista) | ⏳ |
| 5 | Patrocínio, fornecedores, prestadores, locações, serviços (flag `event_partners`) | ⏳ |
| 6 | Local e reservas na arena | ⏳ |
| 7 | Duplicar, fechamento, ajuda e revisão | ⏳ |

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
| Precisa de você | rascunho, chancela pendente, jogos atrasados, "disseram que pagaram", prazo de pagamento vencido, inscrições aguardando pagamento, lista de espera, jogos sem horário, modalidade sem sorteio (amarelo com as inscrições encerradas, vermelho com o torneio em andamento); cada item tem **Resolver**, que abre a aba certa | `tournamentNeeds` + `computeTournamentOps().alerts` (cada alerta traz `id` e `secao`) |
| No dia | em quadra, na próxima hora e atrasados (marcados há mais de 15 min e não começados); só aparece se houver algum; abre o telão | `tournamentDay` |
| Números | inscrições, confirmadas, aguardando pagamento, lista de espera, jogos concluídos, sem horário — cada número leva à aba | `computeTournamentOps` |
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
"tudo em dia") e `abaNaUrl.runtime.test.jsx` (o Painel é a aba padrão).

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
Operação do dia (presença, avisos, tarefas), administradores e duplicar
seguem só no evento de clube: no evento de pessoa entram com a equipe e as
tarefas (parte 4).

**Testes**: `functions/personEventTools.test.js` (mural, financeiro,
exclusão, convite por link) e `EventToolsCard.runtime.test.jsx`.
