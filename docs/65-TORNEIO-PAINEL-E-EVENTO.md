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
| 2 | Evento de pessoa (`person_events`, flag `events_for_all`) | ⏳ |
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
