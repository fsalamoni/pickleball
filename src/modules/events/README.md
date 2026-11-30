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

O servidor é dono dos dados novos: `functions/eventTargets.js` (quem vê,
participa e organiza cada evento ou dia de jogo — a mesma conta para todas as
ferramentas do evento) e `functions/eventWall.js`. Convite por link e financeiro
entram nas próximas etapas da frente.

## Regras que não podem regredir

- **O texto formatado é Markdown, nunca HTML.** Quem desenha é
  `MarkdownContent` (`skipHtml`, sem `rehype-raw`, link com
  `noopener noreferrer nofollow`): HTML embutido e `javascript:` não passam.
  Nunca troque por `dangerouslySetInnerHTML` nem acrescente `rehype-raw`.
- **Texto antigo não muda de cara**: a página passa `preserveBreaks`, que mantém
  as quebras de linha simples (`preserveLineBreaks`).
- Na capa e nas listas vai o resumo sem marcação (`plainTextExcerpt`).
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
