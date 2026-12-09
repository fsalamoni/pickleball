# planner — sugerir modalidades

Flag `format_planner` (default OFF). Doc: `docs/61-SUGESTAO-E-EXCECOES.md` §12.

Dadas as pessoas (nível 2.0–8.0, categoria, turno), os turnos (horário e
quadras) e o ritmo de jogo, sugere até três cenários de modalidades: **Mais
jogos**, **Mais competitivo** e **Mais simples de rodar**. Só sugere — nada
aqui grava ou lê o banco.

| Arquivo | O que faz |
|---|---|
| `domain/formats.js` | `evaluateFormat(formato, n, { allowExceptions })`: o formato serve para `n` pessoas? Quantos jogos, horários de quadra, quadras, jogos por pessoa. Usa as regras do torneio (`americanoFits`, `etapaGroupSizes`, `bestGroupPlan`). |
| `domain/planner.js` | `suggestScenarios(...)`: divisões por turno (todos, categoria, nível, categoria e nível), combinações de formato, medidas e as três linhas de peso. |
| `i18n/locales/` | Inglês e espanhol dos rótulos do motor e da tela. |

Tela: `src/v2/components/events/planner/EventPlannerDialog.jsx` (Gerir evento → Jogos).

Ao mexer:

- Exceções de formato só entram com `allowExceptions` (a tela passa a flag
  `format_exceptions`). O teste de cenários reprova exceção sem ela.
- Os números são estimativas (`ponytail:` em `formats.js`): o sorteio de
  verdade é o do torneio e do dia de jogo.
- `planner.scenarios.test.js` gera 300 eventos com semente fixa; se uma
  invariante quebrar, o caso que falhou vem na mensagem.
