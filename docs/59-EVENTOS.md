# 59 — Eventos: descrição formatada, mural, convite por link e financeiro

> Pedido do dono em 2026-11-30. Módulo `src/modules/events/` (README lá).
> Este documento descreve o que **está no código**; cada parte entra numa
> etapa (um PR) e só então ganha a sua seção aqui.

## 1. Qual é o "evento"

| O quê | Onde mora | Organiza |
|---|---|---|
| Evento de clube (dia de jogo, confraternização, torneio interno, reunião, outro) | `club_events/{id}` + `dates`, `date_rsvps`, `messages`, `event_invites/{evento}_{uid}` | quem criou e o admin do clube |
| A data do evento que é dia de jogo | `game_days/{id}` com `club_id` e `club_event_id` | idem (docs/25) |
| Dia de jogo do atleta | `game_days/{id}` | quem criou e os administradores nomeados |

Arena, torneio, liga e a agenda da federação/associação têm páginas e
cobrança próprias e ficam fora destas ferramentas.

## 2. Descrição formatada (flag `event_rich_text`, default OFF)

**O que a pessoa vê.** No formulário do evento de clube, a caixa "Descrição"
vira um editor com barra: negrito, itálico, tachado, título, subtítulo, lista,
lista numerada, citação (recuo), link, código, tabela e linha divisória, com
"Prévia". O limite sobe de 1.000 para 5.000 caracteres (`RICH_TEXT_MAX`). Na
página do evento o texto aparece formatado em "Sobre o evento"; na capa e na
lista de eventos do clube vai um resumo de uma linha, sem a marcação
(`plainTextExcerpt`).

**Como é guardado.** O mesmo campo `club_events.description`, em Markdown.
Zero coleção, zero regra, zero índice. Nada migrado.

**Segurança (XSS).** Quem desenha é `MarkdownContent`
(`src/components/ui/markdown-content.jsx`): `react-markdown` com `skipHtml` e
sem `rehype-raw` — HTML escrito no texto é descartado, links levam
`target="_blank" rel="noopener noreferrer nofollow"` e o `urlTransform` padrão
do `react-markdown` descarta `javascript:`. Nunca troque por
`dangerouslySetInnerHTML`.

**Texto antigo.** No Markdown uma quebra de linha simples vira espaço, e a
descrição antiga (uma linha por item) viraria um parágrafo corrido. A página
passa `preserveBreaks`, que transforma cada quebra simples em quebra de
verdade fora de código e tabela (`preserveLineBreaks`,
`src/core/domain/richText.js`, com teste).

**Desligada**, volta a caixa de texto simples (1.000 caracteres) e o texto
aparece como antes, sem formatação.

O editor (`MarkdownEditor`) é o mesmo do fórum do clube; os botões novos
(tachado, subtítulo, linha divisória) aparecem também lá.

## 3. Próximas partes

Mural, convite por link e financeiro entram nas próximas etapas e serão
descritos aqui quando estiverem no código.
