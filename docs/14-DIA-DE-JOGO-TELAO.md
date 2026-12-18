# 14 — Dia de jogo: seções colapsáveis + telão

> Dois ajustes de uso, não de regra de negócio: **as seções do dia de jogo
> recolhem e lembram** o que cada pessoa deixou, e existe uma **página de
> visualização em tela cheia** para a segunda tela.

---

## 1. Seções colapsáveis com preferência por usuário

### 1.1 O que mudou

Toda seção do dia de jogo virou um card colapsável. O cabeçalho continua
mostrando ícone, título e contagem; o corpo recolhe ao clique. Quando recolhido,
o cabeçalho passa a exibir um **resumo curto** — um card fechado que não diz
nada é inútil.

| Superfície | Seções | Arquivo |
|---|---|---|
| Dia de jogo do atleta (Americano, Mexicano, Rei da Quadra) | Participantes, Jogos, Ranking do dia, Resultados no ranking | `v2/components/games/AthleteGameDayOrganizer.jsx` |
| Dia de jogo do atleta — Play (organizador) | Participantes, Quadras e jogos, Ordem de participação | `v2/components/games/AthletePlayOrganizer.jsx` |
| Dia de jogo do atleta — Play (participante) | Minha participação (+ as duas seções compartilhadas acima) | `v2/components/games/AthletePlayParticipant.jsx` |
| Dia de jogo do clube (data de evento) | Participantes, Jogos, Ranking do dia | `modules/clubs/components/GameDayOrganizer.jsx` |

### 1.2 Como a preferência é guardada

`src/core/lib/collapsePreference.js` (puro, testado).

Chave: **`v2:collapse:<uid>:<secao>`**.

- **Por usuário.** O `localStorage` é por navegador, não por conta. Num tablet
  de clube ou num notebook compartilhado, sem o uid na chave uma pessoa
  herdaria a preferência da outra. Quem não está autenticado usa o escopo
  `anon`.
- **Por TIPO de seção, não por dia de jogo.** O `sectionId` (de
  `v2/components/games/gameDaySections.js`) não carrega o id do dia: quem
  recolhe "Participantes" quer encontrá-lo recolhido no próximo dia de jogo
  também. **Mudar um valor daquele arquivo apaga a preferência salva de todo
  mundo para aquela seção.**
- **Não vai para o Firestore.** É conveniência de interface: não vale uma
  leitura de banco a cada abertura de tela nem uma escrita a cada clique.
- **Nunca lança.** Aba anônima, storage bloqueado por política ou cota
  estourada fazem o `localStorage` lançar — inclusive na leitura da própria
  propriedade. Toda função engole a exceção e devolve o neutro: a seção abre no
  padrão e a tela segue funcionando.

### 1.3 O componente

`src/v2/ui/V2CollapsibleCard.jsx`. Três cuidados que o código explica:

1. **As ações ficam FORA do botão que alterna.** `<button>` dentro de
   `<button>` é HTML inválido, e um clique em "Sortear" recolheria a seção
   junto. O cabeçalho é uma linha com dois filhos irmãos.
2. **O corpo é desmontado quando recolhido**, não apenas escondido — não faz
   sentido manter tabelas e inputs de placar no DOM sem necessidade.
3. **`aria-expanded` + `aria-controls`**, para leitor de tela.

> `V2Surface collapsible` (em `v2/ui/primitives.jsx`) tem persistência própria,
> mais antiga e **sem escopo de usuário**. Ela não foi migrada de propósito:
> trocar o formato da chave apagaria de uma vez a preferência já salva de todo
> mundo nas telas de torneio.

---

## 2. Telão do dia de jogo

**Rota:** `/dia-de-jogo/:gameDayId/telao` · **Página:** `v2/pages/V2GameDayTelao.jsx`

Botão **"Abrir telão"** no cabeçalho do dia de jogo, visível para todos que
enxergam o dia (não só o dono). Abre em outra aba de propósito: o uso é numa
segunda tela, com a aba original seguindo aberta para o organizador continuar
lançando resultados.

Quando o dia é de outro esporte de raquete (`game_days.sport`, 2026-12-15), o
telão mostra o esporte ao lado do formato; num dia de pickleball nada muda
(`docs/62-MULTI-ESPORTES.md` §5C).

### 2.1 Onde a rota vive, e por quê

Em `src/App.jsx`, **fora do `V2Layout`** — sem menu e sem cabeçalho da
plataforma, a tela inteira é conteúdo. Fica sob `ProtectedRoute` porque as
regras do Firestore só liberam a leitura de um dia de jogo para o dono, os
participantes ou um dia público; sem login não há o que mostrar.

### 2.2 O que mostra — e por que muda com o formato

| Bloco | Americano · Mexicano · Rei da Quadra | Play | Americano aprimorado |
|---|---|---|---|
| **Em quadra agora** | um card por partida em andamento | um card por QUADRA, inclusive as livres | um card por QUADRA, inclusive as livres |
| **Próximos jogos** | as rodadas seguintes já sorteadas | a próxima partida DE CADA QUADRA | a próxima partida DE CADA QUADRA, **com as duplas** |
| **Ordem de participação** | — | sim, com as 4 primeiras marcadas "entra a seguir" | sim |
| **Ranking do dia** | as 10 primeiras posições | — | as 10 primeiras posições |
| **Últimos resultados** | uma linha por dupla, com o seu placar | — | bloco próprio, **Partidas concluídas**, na coluna larga |

> **O Americano aprimorado (`americano_live`) é o terceiro arranjo.** Ele grava
> `status` como o Play E placar como a grade, então o painel precisa saber o
> FORMATO para não o confundir com o Play (e esconder resultado e ranking).
> Por isso `buildGameDayBoard` aceita `format`; sem ele, a inferência antiga
> continua valendo bit a bit. Detalhes em
> [`17-DIA-DE-JOGO-AMERICANO-APRIMORADO.md`](./17-DIA-DE-JOGO-AMERICANO-APRIMORADO.md) §7.

> **O Play não tem placar.** `finishPlayGame` apenas marca o jogo como
> concluído e devolve os quatro à fila — nenhum resultado é gravado em lugar
> nenhum. Logo, no Play não existem "últimos resultados" nem ranking do dia:
> mostrá-los seria exibir traços numa tela que a sala inteira está olhando.
> O card de quadra recebe `comPlacar={false}` no Play, uma trava explícita em
> vez de confiar em `score_a` vir nulo.
>
> É pela mesma razão que o botão da tela normal deixou de se chamar "Jogo
> concluído" e passou a "**Criar próxima partida**": o que ele faz é encerrar a
> partida atual e já criar a próxima naquela quadra. O rótulo diz o resultado da
> ação, não o passo intermediário.

**Próximos jogos no Play** vêm de `forecastPlayByCourt`: uma entrada para
**cada quadra existente**, dizendo quem entra ali. A amarração leva↔quadra
segue exatamente a ordem em que `createNextPlayGame` criaria os jogos —
quadras LIVRES primeiro (da menor para a maior, que é o que
`nextFreePlayCourt` escolhe) e depois as ocupadas, que só recebem gente quando
a partida atual terminar. A lista aparece na mesma grade dos cards de quadra,
então cada previsão fica na coluna da sua quadra.

A tela diz com todas as letras que **as duplas são formadas só na hora de criar
o jogo** — prometer uma dupla que ainda vai mudar seria pior do que não mostrar
nada. E quando a fila não completa quatro, aparece quantos faltam em vez de uma
partida anunciada.

### 2.2.1 Organizar pelo próprio telão (quadra a quadra, só quem organiza)

Num Play, quem organiza fica de pé ao lado da quadra com o telão aberto — voltar
à outra tela a cada partida encerrada não faz sentido. Por isso, **para quem tem
atribuição de organizar** (`canManageGameDay` — ver `docs/15-DIA-DE-JOGO-PERMISSOES.md`),
o telão traz as mesmas ações da tela normal:

| Ação | Onde, no telão |
|---|---|
| Criar a próxima partida | botão no card da quadra ocupada |
| Criar jogo | botão no card da quadra livre |
| Cancelar jogo | botão no card da quadra ocupada |
| Indisponível nesta partida **ou** substituir | clicar no NOME do atleta em quadra → escolha |
| Pausar / voltar a jogar | clicar no atleta na ordem de participação |
| Vincular / desfazer dupla | idem |

As ações usam **exatamente os mesmos hooks** da tela normal e reaproveitam os
mesmos diálogos (`SkipDialog`, `PartnerDialog`, `CourtPlayerDialog`, exportados
de `AthletePlayOrganizer`), para as duas telas nunca divergirem no texto nem nas
opções. Nenhuma regra de negócio nova mora no telão.

### Clique no nome de quem está em quadra

Esse clique **não executa nada sozinho**. Antes ele disparava direto a
substituição automática, o que resolvia uma intenção só e adivinhava a outra.
Agora abre uma escolha (`CourtPlayerDialog`):

| Opção | O que faz |
|---|---|
| **Indisponível para esta partida** | o jogador sai e entra **o próximo da ordem** — o diálogo já mostra o nome de quem entra, para não haver surpresa |
| **Substituir por outro jogador** | abre os **disponíveis na ordem de participação**, numerados, e entra **quem for escolhido** |

Nos dois casos os dois **trocam de posição na fila**: quem sai assume o lugar de
quem entrou. Quem já está naquela partida, e quem já foi substituído para fora
dela, não aparece como opção. Sem ninguém disponível, o diálogo **avisa** em vez
de oferecer uma ação que falharia.

> **Para quem não tem atribuição, o telão continua sendo só leitura.** É uma
> tela pública: ninguém que passa na frente dela pode mexer no dia de jogo. Quem
> tem atribuição é decidido pelo mesmo `canManageGameDay` da tela normal, então
> as duas telas nunca discordam.

Um detalhe que o código explica: o telão tem consultas próprias
(`['gameday-telao', …]`), então os hooks de mutação — que invalidam as chaves
`['game-days', …]` da tela normal — não o atualizariam. Sem invalidar também as
chaves do telão, uma ação tomada ali só apareceria no refetch de 15 s.

### 2.3 Retrato e paisagem

O layout segue a **orientação** da tela, não só a largura:

- **Paisagem** com espaço (TV, notebook): duas colunas. A coluna larga leva
  **em quadra agora** e, logo abaixo, **próximos jogos**. A estreita leva a
  **ordem de participação** (Play) ou o ranking + os últimos resultados (grade).
- **Retrato** (tablet de pé, TV girada, celular): tudo empilha na ordem do HTML,
  que é a ordem de urgência — **em quadra agora → próximos jogos → ordem de
  participação** (ou ranking/histórico, na grade).

Usar `landscape:` em vez de só um breakpoint importa: **um iPad Pro de pé tem
1024px de largura** e cairia na regra de duas colunas por engano, espremendo
tudo numa tela alta.

Os dois formatos têm a **mesma estrutura**: duas linhas na coluna larga (em
quadra + próximos jogos) e a coluna estreita ao lado. Foi uma correção: sem um
segundo bloco, o Play deixava metade da tela em branco.

### 2.4 Detalhes de layout que vieram de conferência visual

- **Nas listas compactas, a dupla vai numa linha só**, unida por "·". Quatro
  nomes empilhados sem separação viram uma lista indistinguível e quem olha de
  longe não descobre quem joga contra quem.
- **O resultado tem uma linha por lado, com o placar daquele lado à direita.**
  Assim não é preciso decifrar de que lado do "11 × 7" está cada dupla.
- **A grade de quadras usa `auto-fit`**, não um número fixo de colunas: com 3
  quadras — o caso mais comum — uma grade de 2 deixaria a terceira sozinha
  numa linha, com metade da tela vazia.
- **No Play, quem está em quadra e quem está pausado aparecem resumidos numa
  linha**, não como itens da lista: os nomes de quem joga já estão em letra
  grande nos cards ao lado.
- **Em tela estreita, a fila vem antes do ranking.** Quem está esperando quer
  saber a sua posição, não a classificação. Em paisagem a grade recoloca cada
  bloco no seu lugar.
- **"Entra a seguir" só aparece quando há 4 ou mais na fila** — com 3, ninguém
  entra.

### 2.5 Atualização automática

A página tem consultas próprias (`useQuery` + `refetchInterval` de 15 s) em vez
de usar os hooks compartilhados de dia de jogo. É de propósito: ligar
`refetchInterval` nos hooks gerais poria a plataforma inteira a consultar em
laço.

Há também um botão de **tela cheia** do navegador, escondido quando a API não
existe (iOS Safari, por exemplo).

### 2.6 Impacto no banco de dados

**Nenhum.** Nenhuma coleção, campo, índice ou regra novos; nenhuma escrita. O
telão lê exatamente o que o organizador já lê, com as mesmas regras.

---

## 3. Domínio

`src/modules/games/domain/gameDayBoard.js` (puro, 25 testes) separa os jogos em
`live` / `upcoming` / `recent`.

Dois modelos de dia de jogo, um painel só:

- os formatos de **grade** sorteiam rodadas inteiras — o que separa "agora" de
  "depois" é a **rodada corrente**, a primeira que ainda tem jogo sem placar
  (com tudo decidido, é a última rodada: o dia acabou, mas não some da tela);
- o **Play** cria um jogo por vez — o que separa é o **status**
  (`open`/`finished`), e não existem jogos futuros gravados: quem entra sai da
  ordem de participação;
- o **Americano aprimorado** agrupa como o Play e **grava placar** como a
  grade — é o caso em que só olhar os dados não basta.

Para AGRUPAR, as funções não precisam do formato: elas olham os dados. Um jogo
com `status` é quadra a quadra; sem `status`, é grade. Por isso o mesmo painel
serve ao dia de jogo do atleta e ao do clube, que gravam jogos no mesmo formato.

Para saber se há PLACAR, aí sim o formato é informado (`buildGameDayBoard(games,
{ format })`), devolvendo `hasScores` e `isCourtByCourt`. O parâmetro é
**opcional**: omitido, tudo se comporta exatamente como antes.

---

## 4. Arquivos

```
src/core/lib/collapsePreference.js            # preferência por usuário (puro)
src/core/lib/collapsePreference.test.js       # 12 testes
src/v2/ui/V2CollapsibleCard.jsx               # o card colapsável
src/v2/ui/V2CollapsibleCard.runtime.test.jsx  # 10 testes de runtime
src/v2/components/games/gameDaySections.js    # ids ESTÁVEIS das seções

src/modules/games/domain/gameDayBoard.js      # live / upcoming / recent (puro)
src/modules/games/domain/gameDayBoard.test.js # 30 testes
src/v2/pages/V2GameDayTelao.jsx               # a página do telão
src/v2/pages/V2GameDayTelao.runtime.test.jsx  # 35 testes de runtime
src/modules/games/domain/gamePlay.js          # forecastPlayByCourt
src/modules/games/domain/gamePlayForecastCourt.test.js  # 9 testes
src/modules/games/domain/americanoLive.js     # sorteio/previsão do americano_live
```


---

## O telão aguenta o dia (Onda AX)

O telão é a tela mais exposta da plataforma: fica **horas** numa TV ou num
tablet na beira da quadra, se atualiza sozinho a cada 15 s, e é por ela que as
pessoas decidem quando entram. Três coisas o tornavam frágil exatamente onde
não podia ser.

### 🐞 1. Uma falha de 15 s apagava o painel inteiro

```js
if (isError || !gameDay) return <p>Dia de jogo não encontrado…</p>;
```

Numa atualização de fundo o React Query **mantém o dado** e apenas marca
`isError`. Então bastava **uma** queda de rede — e num ginásio o wi-fi cai o
tempo todo — para o painel ser substituído, na TV e na frente de todo mundo,
por:

> *"Dia de jogo não encontrado. Ele pode ter sido arquivado, ou esta conta não
> participa dele."*

Com o estado bom ainda na memória.

A decisão saiu para o domínio (`modules/games/domain/telaoConnection.js`), com
duas regras:

1. **Sem dado nenhum** ⇒ a tela de erro é legítima (e agora diz *"Não foi
   possível carregar"* quando é conexão, em vez de acusar arquivamento).
2. **Com dado em mãos** ⇒ o painel **continua**.

### 2. E o telão passou a dizer quando o dado está velho

Continuar mostrando não pode virar mentir. Depois de **60 s** sem atualizar,
uma faixa diz *"Sem conexão — mostrando o estado de há X minutos"*, e o pulso
"ao vivo" do cabeçalho **para de pulsar**.

A tolerância existe de propósito: entre duas atualizações normais o dado sempre
tem alguns segundos, e piscar "desatualizado" a cada ciclo ensinaria todo mundo
a ignorar o aviso — inclusive quando ele importa.

### 🐞 3. A tela apagava sozinha

Não havia `wakeLock` em lugar nenhum do projeto. Um tablet apaga a tela em 30 s
a 2 min sem toque: na prática, alguém tinha de ficar cutucando o aparelho a
noite inteira, ou o telão simplesmente sumia. Uma funcionalidade inteira
inutilizada por um detalhe do sistema operacional.

`useWakeLock` (`core/lib/useWakeLock.js`) resolve, com duas sutilezas que
separam funcionar de parecer funcionar:

- **o bloqueio é perdido quando a aba sai de vista** e o navegador não o
  devolve sozinho — por isso ele é RE-PEDIDO ao voltar; sem isso o telão
  acende uma vez e apaga para sempre depois da primeira troca de aba;
- **o navegador pode recusar** (bateria, política do aparelho), então
  `suportado` e `ativo` são separados: o indicador de "tela acesa" só aparece
  quando está valendo de fato. Prometer e não cumprir faz alguém deixar o
  tablet sozinho e voltar para uma tela preta.

---

## 5. São DOIS telões, e eles seguem a mesma regra (Onda AZ)

A plataforma tem dois telões:

| Telão | Rota | Arquivo |
|---|---|---|
| Dia de jogo | `/dia-de-jogo/:id/telao` | `src/v2/pages/V2GameDayTelao.jsx` |
| Torneio | `/torneios/:id/telao` | `src/pages/Telao.jsx` |

A Onda AX endureceu **só o primeiro**. O segundo ficou para trás por um motivo
que não tem nada a ver com o problema: ele é uma tela V1, roteada direto em
`src/App.jsx`, fora da árvore do V2 — e a varredura tinha sido feita por pasta.

Ele tinha os mesmos defeitos, com a mesma plateia:

1. **`isError` era ignorado por completo** (`const { data, isLoading }`). Numa
   falha o quadro sumia e as três seções afirmavam *"Nenhum jogo em andamento"*,
   *"Sem próximos jogos"*, *"Sem resultados ainda"* — com o torneio rolando.
2. **O pulso mentia**: `Radio` com `animate-pulse` e o texto "Atualiza
   automaticamente", fixos, mesmo com o ciclo de 20 s morto havia meia hora.
3. **Sem `wakeLock`**: a TV apagava sozinha.
4. **Sem estado de erro**: sem dado nenhum, o título caía para "Torneio" e a
   tela mostrava um quadro vazio em vez de dizer o que houve.

Os três comportamentos agora saem das **mesmas peças** do telão do dia de jogo
— `telaoConnectionState`, `useWakeLock`, `useRelogio` —, e o guarda
(`src/core/guards/falhaNaoEVazio.test.js`) varre **os dois** arquivos numa lista
só. Telão novo entra nessa lista.

> ⚠️ **`telaoConnectionState` mora em `modules/games/domain/`, mas não é do dia
> de jogo**: é a política de conexão **do telão**, e serve aos dois. Antes de
> duplicá-la para o torneio, releia `docs/27-FALHA-NAO-E-VAZIO.md` §8.3 — o
> risco de cópia aqui é dar tolerâncias diferentes à mesma regra sem nada na
> tela denunciando.

O **controle de linhas** (flag `line_control`) também chega aos dois pelas
mesmas peças (`TelaoLineTicker.jsx`), QUADRA POR QUADRA: no dia de jogo,
`TelaoLineTicker` lê `game_days/{id}/line_courts`; no torneio,
`TournamentTelaoLines` lê `tournament_line_courts`. Nos dois, um aviso no canto
por quadra ligada (o mesmo `CourtTickers`), com o nome da quadra na frente,
relido a cada 30 s. Ver `docs/53-CONTROLE-DE-LINHAS.md` §5a e §9.

No telão do torneio, o quadro dos jogos lê o número da quadra em
`court_index` (`courtLabel`, `categorizeBoardMatches`): o agendamento grava o
NOME em `court` ("Quadra 2"), e montar "Quadra {court}" dava "Quadra Quadra 2".

## 6. O telão que roda as telas (pedido de 2026-12-12)

Numa TV de evento ninguém fica clicando. Os telões do **torneio**
(`/torneios/:id/telao`) e do **evento de clube**
(`/clubes/:clubId/eventos/:eventId/telao`, flag `event_games`) ganharam o botão
**"Rodar as telas"**: o telão passa a mostrar uma tela por vez, em letra de ver
de longe, e troca sozinho depois do tempo escolhido.

| Tela (`kind`) | O que mostra | Divisão |
|---|---|---|
| `andamento` | jogos em andamento, com placar e quadra | 6 por tela |
| `proximos` | próximos jogos (os 20 primeiros), com hora e quadra | 10 por tela |
| `resultados` | os resultados mais recentes, vencedor em destaque | 10 |
| `classificacao` | a tabela de cada grupo, por modalidade e fase (com o aviso de exceção da fase) | 20 linhas por tela, "(continuação)" |
| `chave` | o mata-mata de cada fase, o mesmo `V2BracketTree` (`modalityBrackets`; a modalidade montada por etapas é UMA chave ligada, já antes do mata-mata — docs/26 §32) | uma tela por fase (a montada, uma só) |
| `dia_de_jogo` | o telão inteiro de cada dia de jogo de **hoje** do evento | só no evento |

- **Tela vazia é pulada sozinha**; sem nenhuma, o telão diz que ainda não há
  jogos e começa a rodar quando houver. Classificação que não carregou vira uma
  tela que DIZ isso (nunca "sem grupos"); o torneio que não carregou vira o
  `V2ErrorState` com "tentar de novo" (docs/27). A frase do vazio vem de quem
  chama o tocador (`vazioTexto`), porque só ele sabe se a consulta falhou.
- **Controles** (somem depois de 6 s parado, voltam ao mexer o mouse ou tocar):
  anterior, pausar/continuar, próxima, Ajustes e "Parar de rodar". Teclado:
  ← →, espaço e K. Pausar guarda o tempo que faltava. Uma barra no alto mostra
  o tempo da tela.
- **Ajustes**: tempo por tela (10, 15, 20, 30, 45 ou 60 s; padrão 20) e quais
  telas entram. "Copiar link com estes ajustes" leva a escolha para a TV.
- **Zero banco.** A escolha mora na URL (`?rodar=1&tempo=30&telas=andamento,chave`
  — **contrato de link**: nunca renomeie os parâmetros nem os `kind`) e, por
  pessoa, no navegador (`viewPreference`, `telao:evento:<id>` /
  `telao:torneio:<id>`). A URL vence a preferência; sem nenhuma, o padrão.
- A atualização é a de sempre (20 s); a classificação sai de
  `computeModalityRankingStructured` com os dados já lidos (`preloaded`), sem
  ler tudo de novo. Montado dentro do evento, o telão do torneio não mostra o
  próprio "Rodar as telas": quem roda é o evento.

Peças: `core/domain/telaoRotation.js` (ajustes, passo, índice),
`tournament/domain/telaoSlides.js` (`buildTournamentTelaoSlides`, a divisão em
telas), `tournament/services/telaoService.js` + `hooks/useTournamentTelao.js`
(a leitura, a mesma do quadro), `events/domain/eventGames.js`
(`eventTelaoPlaylist`) e as telas em `v2/components/telao/` (`TelaoRotativo`,
o tocador; `TournamentTelaoSlide`, as telas do torneio; `useTelaoRotation`).

### 6.1 As quadras de verdade (pedido de 2026-12-12)

Com três modalidades no mesmo horário, cada uma numa quadra do local, todas
apareciam como "Quadra 1": o agendamento numerava as quadras de cada
modalidade de 1 em diante. Agora a modalidade (`tournament_modalities.court_numbers`)
e o dia de jogo (`game_days.court_numbers`) podem dizer **quais quadras do
local** usam (campo "Quais quadras do local", aceita `3`, `1, 2` ou `4-6`).
Os jogos, a chamada, a previsão, o telão e o controle de linhas mostram esses
números. Detalhes em docs/26 §17 (torneio) e docs/25 §17 (dia de jogo).

### 6.2 Próximos jogos: só os que estão perto

A tela "Próximos" (rodando ou no painel fixo) mostra só os jogos que começam
dentro da **janela** escolhida em Ajustes → "Próximos jogos: até quanto tempo
à frente": 30, 45, 60 (padrão), 90 ou 120 min, ou "Todos". Os atrasados
sempre aparecem; jogo sem horário, num torneio que tem horários, fica para
depois. O que ficou de fora é DITO na própria tela: "Mais 12 jogos a partir
das 14:00". Sem nenhum jogo na janela, a tela continua, só com essa frase —
nunca some calada. Conta: `categorizeBoardMatches(…, { now, windowMinutes })`
(`tournament/domain/tournamentBoard.js`), que devolve `later` e `laterFrom`.

### 6.3 As partes que começam mais tarde aparecem de tempos em tempos

Uma modalidade que ainda não começou (`modalityStartsAt`: o primeiro jogo
marcado ou a data/hora de início dela) e um dia de jogo do evento que começa
depois da janela são **partes distantes**. Elas não rodam o tempo todo: entram
numa passada a cada N minutos (Ajustes → "Partes que começam mais tarde":
sempre, ou a cada 5, 10 (padrão), 15 ou 30 min) e, quando entram, mostram
"Começa às 14:00 · em 3 h". Perto da hora (dentro da janela), voltam a rodar
como as outras. Conta pura em `core/domain/telaoRotation.js`
(`slideStartsAt`, `isDistantSlide`, `rotationPlaylist`); o tocador guarda
quando a última passada terminou e só a fecha ao sair da última tela distante
(nenhuma tela some no meio).

### 6.4 A programação do dia e o "em quanto tempo"

Com duas partes ou mais, o telão ganha a tela **Programação** (`kind: 'agenda'`):
uma linha por modalidade (e, no evento, por dia de jogo de hoje), com a hora de
início, as quadras e a situação (a começar · em andamento · encerrada; o dia de
jogo, que o telão não acompanha jogo a jogo, diz só "começou") —
`tournamentAgendaRows` + `agendaSlide` (`telaoSlides.js`) e, no evento,
`eventTelaoPlaylist`. Os próximos jogos dizem quanto falta ("em 25 min",
`startsInText`), e a faixa "Seu próximo jogo" do atleta também, nas três horas
anteriores ao jogo; no telão, jogo com mais de 5 min de atraso aparece como "Atrasado".

**Zero banco** nos ajustes: `?janela=` e `?distantes=` juntam-se a
`rodar`/`tempo`/`telas` na URL (**contrato de link**) e na preferência por
pessoa.

### 6.5 A tela dos patrocinadores (2026-12-17)

O telão do torneio (e o do evento, que monta o do torneio) ganha a tela
**Patrocinadores** (`kind: 'patrocinio'`, acrescentada no FIM de
`TELAO_SLIDE_KINDS` — `?telas=…,patrocinio` é contrato). Uma tela por
patrocinador que mandou a **imagem do telão** (16:9, mostrada inteira) e, sem
ela, para quem **apresenta o evento** (banner ou logo num cartão branco), na
ordem da vitrine, no máximo 6 (`telaoSponsors` em `core/domain/sponsors.js`,
montadas no fim de `buildTournamentTelaoSlides`). Na lista de jogos, a quadra
patrocinada mostra a logo de quem dá nome a ela. Cadastro, medidas e onde mais
aparece: docs/65 §5.5.
