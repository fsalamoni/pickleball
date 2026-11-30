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

## 3. Mural (flag `event_wall`, default OFF)

Cada evento de clube e cada dia de jogo ganha um mural: publicações com texto e
até 10 fotos, curtidas e comentários.

**Onde aparece.**
- Evento de clube: aba **Mural** da página do evento (`?aba=mural`; as abas da
  página moram na URL e usam `V2SubTabs`).
- Dia de jogo do atleta e da arena: cartão **Mural**, recolhido, montado no
  `GameDayModule` (`GameDayWallCard`). As três origens recebem o cartão por
  construção.
- Dia de jogo de um evento de clube (`club_event_id`): não mostra o cartão. O
  mural dele é o do evento, e o servidor resolve o dia para o evento
  (`functions/eventTargets.js`).

**Quem faz o quê.** A conta é do servidor (`resolveTarget`), espelhando as
regras de leitura do evento e do dia:

| | Ver e curtir | Publicar | Comentar | Fixar, ocultar, apagar de outros, ajustes |
|---|---|---|---|---|
| Evento de clube | quem vê o evento (organiza, convidado, membro do clube em evento público) | os mesmos, se o mural for "todos publicam" | os mesmos, com comentários abertos | quem criou, admin do clube, admin da plataforma |
| Dia de jogo | quem participa e, em dia público, quem tem conta | quem participa (criador, administrador nomeado, inscrito, membro do clube do dia) | os mesmos | criador, administrador nomeado, gestor da arena, admin do clube, admin da plataforma |

- Quem publicou edita o próprio texto e apaga o que é seu.
- Ninguém denuncia a própria publicação.
- Com **3 denúncias de pessoas diferentes** a publicação sai do ar
  (`status: 'hidden'`) até quem organiza devolvê-la ou apagá-la. Quem organiza é
  avisado na primeira denúncia.
- Quem organiza escolhe nos **Ajustes do mural** quem publica (`all` ou
  `organizers`) e se os comentários ficam abertos.
- Remoção por quem organiza avisa o autor e grava em `audit_logs`.
- Um comentário avisa o autor da publicação.

**Onde mora.** `wall_posts`, `wall_comments` e `walls/{chave}` (chave
`club_event_{id}` ou `game_day_{id}`). As três coleções **não têm regra**: só a
função `eventWall` (`functions/eventWall.js`) lê e escreve. O motivo é o teto do
`firestore.rules` (docs/03 §4.3). Isso também traz duas garantias de
privacidade:
- **Nenhum uid chega à tela.** Cada item diz só se é `mine`, e a contagem de
  denúncias só vai a quem modera.
- As **fotos** só são aceitas da pasta da própria pessoa
  (`uploads/{uid}/mural/`) e do bucket do projeto (`validateWallPost`). O envio
  apaga a localização (`uploadImage`).

**Limites.** Texto até 2.000 caracteres, comentário até 1.000, 10 fotos,
20 publicações por página (fixadas primeiro, depois as mais novas). A régua tem
cópia no cliente (`src/modules/events/domain/wall.js`) com paridade
(`functions/eventWall.parity.test.js`).

**Ciclo de vida.**
- Apagar o evento ou o dia de jogo apaga o mural inteiro, com as fotos
  (gatilhos `eventWallCleanupClubEvent` e `eventWallCleanupGameDay`).
- A exclusão de conta apaga as publicações e os comentários da pessoa e tira as
  curtidas e denúncias dela das publicações dos outros (`coletarMural`). O
  comentário de outra pessoa numa publicação apagada só sai quando o mural sai:
  apagar conta nunca apaga o que é de outra pessoa.
- A exportação de dados leva o que a pessoa publicou e comentou (ação `mine`,
  bloco `event_wall`).
- Com a flag desligada o mural some da tela e a função recusa tudo, menos a
  exportação. Nada é apagado.

## 4. Próximas partes

Convite por link e financeiro entram nas próximas etapas e serão descritos aqui
quando estiverem no código.
