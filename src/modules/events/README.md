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

Por enquanto o módulo guarda só o catálogo de idiomas (`i18n/`). Mural,
convite por link e financeiro entram nas próximas etapas da frente.

## Regras que não podem regredir

- **O texto formatado é Markdown, nunca HTML.** Quem desenha é
  `MarkdownContent` (`skipHtml`, sem `rehype-raw`, link com
  `noopener noreferrer nofollow`): HTML embutido e `javascript:` não passam.
  Nunca troque por `dangerouslySetInnerHTML` nem acrescente `rehype-raw`.
- **Texto antigo não muda de cara**: a página passa `preserveBreaks`, que mantém
  as quebras de linha simples (`preserveLineBreaks`).
- Na capa e nas listas vai o resumo sem marcação (`plainTextExcerpt`).
