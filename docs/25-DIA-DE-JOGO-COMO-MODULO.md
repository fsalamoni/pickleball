# Dia de jogo como MÓDULO — a mesma ferramenta em toda origem

> Leia junto: `docs/16-DIA-DE-JOGO-RODIZIO.md` (Play),
> `docs/17-DIA-DE-JOGO-AMERICANO-APRIMORADO.md` (americano_live),
> `docs/22-DIA-DE-JOGO-DA-ARENA.md` (arena) e `docs/18-RANKINGS.md` (o que
> conta para o ranking).

---

## 1. O problema, em uma frase

O dia de jogo nasce em **três lugares** e, por anos, cada lugar foi ganhando
recursos no seu ritmo — sem que nada na tela dissesse à pessoa que ela estava
usando uma versão mais pobre da mesma ferramenta.

| Origem | Onde é criado | Armazenamento |
|---|---|---|
| **Atleta** | `/dia-de-jogo` | `game_days/{id}` (+ `participants`, `games`) |
| **Arena** | `/arenas/:id/gerir/dia-de-jogo` | o MESMO `game_days`, com `arena_id` |
| **Clube (novo)** | data de evento de clube do tipo dia de jogo | o MESMO `game_days`, com `club_id` |
| **Clube (legado)** | datas criadas ANTES da Onda AS | `club_events/{id}/{participants,games}` |

A partir da **Onda AS** existe uma casa só para o que é criado: toda data nova
de evento de clube nasce como um `game_days`. O legado **não foi migrado** e
não vai ser: a data anterior não tem `game_day_id` e segue servida pelo
organizador de sempre, lendo e escrevendo exatamente onde sempre leu e
escreveu. O legado encolhe sozinho, sem que ninguém precise converter nada.

---

## 2. O que a origem PODE mudar (e só isso)

Três coisas, e todas têm a ver com o local:

1. **Onde se grava.** Cada origem tem o seu serviço e a sua coleção.
2. **Quem organiza.** É sempre `useGameDayRoles`, que soma os caminhos da
   origem: criador, administrador nomeado, **gestor da ARENA** (dia com
   `arena_id`) e **administrador do CLUBE** (dia com `club_id`). Os donos são
   diferentes, os caminhos são diferentes — a pergunta é a mesma.
3. **O que o local acrescenta.** Só a arena fecha quadra no calendário; só o
   clube tem chat de evento e RSVP por data. Isso é o local, não o dia de jogo.

**Todo o resto é o mesmo**, por construção — ver §3.

---

## 3. O sorteio: uma fonte só

`buildGameDayDraw` (`src/modules/games/services/gameDayDrawPlanner.js`) é a
única função que sorteia dia de jogo de grade. Recebe formato, participantes e
jogos existentes; devolve os jogos a gravar. Quem chama só sabe gravar.

Com isso, valem igual em TODA origem:

- os **três formatos** de grade (Americano, Mexicano, Rei da Quadra);
- o **nível unificado** 2.0–8.0 no equilíbrio (best-effort: falhou, sorteia sem);
- o **sorteio aditivo** (jogo com resultado nunca é descartado; rodada nova é
  numerada depois da última);
- as **duplas vinculadas** (§4);
- o `user_id` embutido em cada lado, que é o que faz o jogo contar no ranking
  mesmo que o participante saia do dia depois.

> 🐞 **A divergência que isto fechou.** O painel do clube e o do atleta tinham
> duas cópias do mesmo `handleDraw`. O do atleta ganhou Mexicano e Rei da
> Quadra; o do clube ficou só no Americano — e nada na tela avisava. Quem
> organizava pelo clube simplesmente não sabia que os outros formatos existiam.

`src/core/guards/diaDeJogoUniforme.test.js` lê o código-fonte e reprova quem
chamar `generateGameDayGames`, `generateMexicanoSchedule` ou
`kingOfCourtFirstRound` por fora da fonte única. É um guarda de FONTE porque o
defeito é invisível a teste de comportamento: cada tela, isolada, funciona.

---

## 4. Dupla vinculada: onde vale, onde não vale, e por quê

Vincular uma dupla é uma decisão do organizador sobre **com quem** aquelas duas
pessoas jogam. Ela **atravessa** os demais critérios do sorteio: as outras
regras decidem apenas entre as formações que respeitam o vínculo.

| Formato | Honra o vínculo? | Por quê |
|---|---|---|
| **Play** | ✅ | a dupla entra junta na fila (`assignPlayTeams`) |
| **Americano aprimorado** | ✅ | `fixedPairsWithin` → `pairFourBalanced` |
| **Americano (grade)** | ✅ | `fixedPairs` → `generateGameDayGames` |
| **Mexicano** | ❌ | as duplas saem da CLASSIFICAÇÃO de cada rodada |
| **Rei da Quadra** | ❌ | as duplas saem do RESULTADO da rodada anterior |

Nos dois últimos, prender uma dupla não seria respeitar o vínculo: seria deixar
de ser Mexicano. Por isso a tela **avisa** (`fixedPairsIgnored`) em vez de
ignorar calada — o silêncio é o que faz a pessoa achar que o sistema errou.

### Os três momentos em que o vínculo tem de valer

Este é o ponto que causou dois defeitos reais, um em cada motor:

| Momento | Quem decide (grade) | Quem decide (americano_live) |
|---|---|---|
| **Quem joga a rodada** | `recortarComDuplas` | a fila (`respectsFixedPairs`) |
| **Em que grupo de 4** | `ordenarComDuplas` | `respectsFixedPairs` |
| **De que LADO** | `bestPairingOfFour(forcedPairs)` | `pairFourBalanced(fixedPairs)` |

Garantir só o terceiro deixa a dupla em quadras diferentes. Garantir só os dois
primeiros põe os dois na mesma partida, **um contra o outro** — que foi
exatamente o defeito relatado no Americano aprimorado. Ao mexer em qualquer
motor de sorteio, confira os TRÊS.

O vínculo é **mútuo por definição**: `partner_id` gravado de um lado só é dado
pela metade, e prenderia alguém a quem não o escolheu. `mutualFixedPairs`
descarta esses. E a **parceria vinculada não é cobrada como repetição** — se
fosse, o custo do grupo cresceria a cada partida e a dupla acabaria evitada.

---

## 5. O clube vira módulo (Onda AS)

A Onda AR fechou o SORTEIO; sobrava o resto. O clube não tinha Play, nem
Americano aprimorado, nem telão, nem tutorial — e a tabela de honestidade da
versão anterior deste documento já apontava o caminho: *o evento de clube passar
a CRIAR um `game_days`*. É o que a Onda AS fez, **para o futuro**.

### 5.1. A pergunta que separa o novo do legado

Uma só, e é `isModularEventDate(date)`:

```
club_events/{eventId}/dates/{dateId}.game_day_id
  · preenchido → MÓDULO: o dia de jogo é `game_days/{game_day_id}`
  · ausente    → LEGADO: o organizador de sempre, intocado
```

`ClubGameDayTab` é quem faz a pergunta, e é o ÚNICO lugar que a faz. O painel
das datas não escolhe — ele delega. Duas decisões em dois lugares divergem, que
é o defeito que esta família de ondas vem corrigindo.

### 5.2. O que o clube ganhou de graça

Nada disso precisou de código novo: são as mesmas telas do atleta e da arena.

| Recurso | Antes | Agora |
|---|---|---|
| Americano, Mexicano, Rei da Quadra | ✅ | ✅ |
| **Play** (fila, pausa, entra/sai a qualquer hora) | ❌ | ✅ |
| **Americano aprimorado** (partida a partida com placar) | ❌ | ✅ |
| **Telão** (`/dia-de-jogo/:id/telao`) | ❌ | ✅ |
| **Tutorial em tela** do formato | ❌ | ✅ |
| **Administradores nomeados** | ❌ | ✅ |
| Ranking do dia, publicação no ranking/rating/DUPR | ✅ | ✅ |
| Dupla vinculada | ✅ | ✅ |

### 5.3. O que o LOCAL acrescenta

O clube tem duas coisas que as outras origens não têm, e elas continuam sendo
do clube:

- **RSVP por data.** A aba de jogos oferece inserir, com um toque, quem
  confirmou presença naquela data e ainda não está no dia de jogo. Sem esse
  atalho o módulo seria um retrocesso para quem usa RSVP.
- **Chat do evento e a lista de membros.** Ficam no evento, como sempre.

E o membro do clube **entra e sai sozinho** do dia de jogo — era o que a regra
do evento legado já permitia, e sem isso ele dependeria de alguém lembrar de
importá-lo.

### 5.4. Quem manda no quê

| Campo | Quem manda |
|---|---|
| título, data, hora, local, observação | a **DATA do evento** (a aba Participação); o dia de jogo é sincronizado |
| formato e número de quadras | a aba **Organização de jogos**, enquanto não houver partidas |
| existência (criar/arquivar) | a **DATA do evento** |

Por isso `/dia-de-jogo/:id` **não** oferece Editar nem Arquivar num dia de jogo
de clube — oferece "Gerir no clube". É a mesma decisão do dia de jogo de arena,
e pela mesma razão: arquivar por lá deixaria a data do clube apontando para um
dia de jogo que sumiu.

Trocar o formato **depois da primeira partida** não é edição, é perda: o Play
não guarda placar, o Mexicano deriva as rodadas da classificação e o Rei da
Quadra, do resultado anterior. A tela trava e **explica**, em vez de só
desabilitar.

### 5.5. Permissões

| Quem | Vê | Conduz as partidas | Configura |
|---|---|---|---|
| Quem agendou a data (criador) | ✅ | ✅ | ✅ |
| **Administrador do clube** | ✅ | ✅ | ✅ |
| Membro do clube inscrito no dia | ✅ | ✅ (o clube nasce com gestão ABERTA) | ❌ |
| Membro do clube não inscrito | ✅ | ❌ | ❌ |
| Quem não é do clube | ❌ | ❌ | ❌ |

O dia de jogo de clube nasce **`manage_mode: 'participants'`** de propósito: no
evento legado qualquer membro mexia em participantes e jogos, e nascer restrito
seria tirar da comunidade algo que ela já tinha.

No `firestore.rules`, isso é `isClubGameDayManagerOf` (administrador do clube) e
`isClubGameDayMemberOf` (leitura e auto-inscrição do membro) — as duas guardadas
por `'club_id' in gameDayData(gdId)`, então **sem `club_id` são sempre falsas** e
nenhum dia de jogo já existente muda de comportamento. 85 asserções no emulador
(`tests/rules/gameDayRoles.rules.emulator.mjs`) provam os dois lados: o que
passou a funcionar e o que continua barrado.

---

## 6. Banco de dados

**Zero coleção, zero índice, zero migração.** Só campos opcionais e duas
condições aditivas na regra.

| Onde | Campo | Quando existe |
|---|---|---|
| `club_events/{id}/participants` | `partner_id` | quando alguém vincula uma dupla (Onda AR) |
| `club_events/{id}/dates/{id}` | `game_day_id` | nas datas criadas a partir da Onda AS |
| `game_days/{id}` | `club_id`, `club_name`, `club_event_id` | nos dias de jogo de clube |

`club_events/{id}/{participants,dates}` não tem lista fechada de campos na
regra (`allow create, update, delete: if isEventClubMember(eventId)`), então os
dois primeiros não exigiram nada. Em `game_days`, as condições novas são
`isClubGameDayManagerOf` e `isClubGameDayMemberOf`, ambas guardadas por
`'club_id' in gameDayData(gdId)`.

**Nada já publicado é lido, reescrito ou movido.** Uma data sem `game_day_id`
continua sendo o legado, com os mesmos documentos nos mesmos lugares.

O espelho do ranking ganhou uma preferência: num dia de jogo de clube,
`club_id` é o clube DONO, não o clube inferido pelos atletas
(`buildGameDayMatch`). São duas razões — é o clube certo (a partida aconteceu
no evento dele) e é o campo que `isClubAdmin(club_id)` confere na regra de
`club_event_games`, sem o qual só quem agendou a data conseguiria publicar.

---

## 7. Ao mexer nesta área, cuidado com

1. **Não escreva um segundo `handleDraw`.** Acrescentar formato ou critério é
   dentro de `buildGameDayDraw`; assim vale nas três telas de uma vez. Há
   guarda de fonte.
2. **Não implemente dupla vinculada pela metade.** São TRÊS momentos (§4).
3. **Não ignore o vínculo em silêncio** num formato que não o honra — avise.
4. **Não unifique o armazenamento sem migração pensada.** As três origens
   gravam em lugares diferentes, e cada uma tem regra própria no
   `firestore.rules`.
5. **Não monte o miolo do dia de jogo por fora.** A escolha da visão por
   formato e as ferramentas do dia (tutorial, telão) vivem em
   `GameDayModule` — `V2GameDays`, `V2ArenaGameDays` e `ClubGameDayTab` passam
   por ele. Há guarda de fonte. Foi assim que o clube ficou sem Play e sem
   telão por meses: quatro cópias do mesmo `? :`, e uma delas parou no tempo.
6. **Não converta o legado do clube.** Uma data sem `game_day_id` é um dia de
   jogo já jogado e, muitas vezes, já publicado no ranking. Migrar é
   reescrever histórico; deixar como está não custa nada, porque as duas casas
   convivem pela pergunta do §5.1.
7. **Não exponha `CreateGameDayDialog` num dia de jogo de clube.** Ele grava a
   `visibility` junto, e um dia de clube que vira público passa a ser legível
   (e auto-inscrevível) por qualquer conta da plataforma.

---

## 8. As CONFIGURAÇÕES também são do módulo (Onda BB)

### 8.1. O defeito: três origens, três configurações

A Onda AS unificou o **miolo** (a visão por formato, o tutorial, o telão) e
deixou de fora o que vem antes dele: **o que dá para mudar no dia de jogo**.
Isso continuou sendo montado origem a origem, e as três divergiram — a mesma
doença, um andar acima:

| | atleta | arena | clube |
|---|---|---|---|
| Formato | diálogo | diálogo | cartão próprio, à mão |
| Quadras | diálogo, **só** Play/Americano aprimorado | derivado das quadras reservadas | cartão próprio, **só** Play/Americano aprimorado |
| **Quem organiza as partidas** | diálogo | diálogo | **não existia** |

Consequências, medidas em tela:

- **O clube não tinha como dizer quem conduz o dia.** Ele nasce
  `manage_mode: 'participants'` de propósito (o evento legado era assim), e não
  havia nenhum lugar para fechar. Um clube que quisesse o sorteio só com a
  organização simplesmente não podia.
- **E não achava o número de quadras.** Uma data de clube nasce em
  **Americano**, que é formato de GRADE — e nos formatos de grade o campo não
  aparecia em configuração nenhuma, em nenhuma origem. O número existia só como
  um campo de texto **transitório dentro do diálogo de sorteio**: redigitado a
  cada sorteio, invisível no resto da tela e nunca gravado.

### 8.2. A correção: `GameDaySettingsCard`, dentro do módulo

As três configurações que **não dependem da origem** — formato, quadras e quem
organiza — viraram uma peça só, montada **dentro do `GameDayModule`**. Chegam ao
atleta, à arena e ao clube **por construção**, que é o antídoto desta família de
defeito: com tudo funcionando, a origem que ficou para trás é indistinguível da
que está completa.

Quem vê o cartão é decidido por `podeConfigurar`, que já soma criador, gestor da
arena e **administrador do clube** — então o admin que não agendou a data
configura o dia, como a regra do Firestore já permitia.

**Uma origem, uma diferença**: na **arena** as quadras são de leitura. Lá elas
não são um número solto — são as quadras e horários efetivamente **reservados no
calendário**, que fecham a grade para reserva. Um campo livre ali desencontraria
a contagem do dia das quadras realmente bloqueadas; o cartão mostra o número e
aponta onde se muda.

### 8.3. Um campo, um dono

Os diálogos de **criação** seguem oferecendo os três — é quando a escolha é
feita. O que eles deixaram de oferecer é a **edição**: dois lugares editando o
mesmo campo divergem, e foi exatamente assim que o clube ficou para trás. O
diálogo do atleta, na edição, diz onde eles foram parar.

> ⚠️ `src/core/guards/diaDeJogoUniforme.test.js` reprova quem montar
> `GameDaySettingsCard` por fora do módulo, ou reintroduzir formato/quadras na
> edição dos diálogos.

### 8.4. As quadras passaram a ser propriedade DO DIA

Nos formatos de grade, o diálogo de sorteio agora é **semeado** por
`gameDay.play_courts` — o número deixou de ser redigitado a cada sorteio.

> ⚠️ Só a partir de **dois**, e a razão não é estética: `play_courts` nasce
> valendo 1 em toda criação, inclusive nos formatos de grade, onde o campo nunca
> significou nada. Tratar esse `1` como escolha transformaria **todo Americano
> já existente** num dia de uma quadra só — o valor 1 é indistinguível de "não
> configurado". Quem quiser mesmo uma quadra digita, como sempre.

### 8.5. A porta estreita do legado

A data anterior à Onda AS continua no organizador de sempre, e **nada é
migrado** — as duas casas guardam em lugares diferentes, e converter uma data
que já tem gente ou jogo esconderia esses documentos da tela (seguiriam no
banco, intactos, mas invisíveis), sendo que um dia já publicado costuma estar no
ranking de quem jogou.

Só que existe um caso em que **não há nada para mover**: a data ainda **vazia**.
Aí converter não é migrar, é escolher a casa antes de entrar nela — e é o que
deixa uma data agendada meses atrás receber Play, Americano aprimorado, telão,
tutorial, administradores nomeados e as configurações do dia.

- A pergunta é domínio puro: `canUpgradeLegacyDate({ dateId, participants, games })`,
  com as contagens **recortadas por `date_id`** (um evento semanal tem dezenas de
  datas no mesmo `club_events/{id}`; olhar o evento inteiro reprovaria uma data
  vazia por causa de outra já jogada).
- Consulta **falhando** não conta como vazio: estado desconhecido não habilita a
  conversão.
- Quando não dá, a tela **diz o motivo** em vez de esconder o botão.
- A escrita tem porta própria (`setEventDateGameDay`) e **não** passa por
  `updateEventDate`: a lista fechada de campos daquela função é uma proteção —
  é ela que garante que a edição corriqueira de uma data nunca troque, de
  tabela, a casa que serve aquele dia de jogo.

### 8.6. Impacto no banco

**Zero.** Nenhuma coleção, campo, índice, regra, função ou migração. A conversão
grava um `game_days` novo e preenche o `game_day_id` que a data já tinha
previsto desde a Onda AS.

---

## 9. Um cartão só, que ABRE (Onda BC)

A §8 juntou as configurações **entre as origens**. Faltava juntá-las **dentro da
própria tela** — e ali o estado era pior do que parecia.

### 9.1. 🐞 "Quem organiza as partidas" existia em DOIS cartões

O cartão *Organização* (`GameDayAdminsCard`) já trazia o modo de gestão desde a
Onda T, montado por cada um dos três organizadores. Ao criar o cartão de
configurações, o mesmo campo passou a existir também lá — **dois escritores no
mesmo campo**, um por `useSetGameDayManageMode` e outro por um patch genérico.

> ⚠️ Correção de registro: a §8 afirma que o clube "não tinha nenhum lugar" para
> dizer quem conduz o dia. Não é exato — ele tinha, dentro de *Organização*. O
> que o clube realmente não tinha era o **número de quadras nos formatos de
> grade** e um lugar óbvio para as configurações. A duplicação do modo de gestão
> foi introduzida pela própria §8 e é corrigida aqui.

### 9.2. E a configuração estava repartida em três lugares

| o que | onde estava |
|---|---|
| formato, quadras | cartão *Configurações* |
| quem organiza, organizadores | cartão *Organização* |
| nome, data, local, visibilidade | atrás do botão **Editar** → modal |

Três lugares para responder uma pergunta só: *como este dia funciona?*

### 9.3. Agora: `GameDaySettingsCard`, três seções, montado pelo módulo

1. **Como se joga** — formato e quadras
2. **Quem organiza as partidas** — modo de gestão **e** a lista de organizadores
   (nomear/remover), que era o cartão *Organização*
3. **Nome, data e local** — editável **onde esta origem manda**: no atleta,
   aqui; na arena e no clube, uma linha dizendo onde (com link), porque lá quem
   manda são as quadras reservadas e a DATA do evento

`GameDayAdminsCard.jsx` **deixou de existir**, e com ele as três montagens
`{ehCriador && <GameDayAdminsCard …>}` — uma por organizador. O módulo monta o
cartão **uma vez**; quem pode vê-lo é decidido lá dentro (`podeConfigurar`).

**E é um cartão que ABRE, não um modal.** `CreateGameDayDialog` passou a só
CRIAR: o botão **Editar** saiu do cabeçalho do dia de jogo do atleta.
Configurar é parte de organizar o dia, não um desvio para outra tela. **Arquivar
continua no cabeçalho** — é o único ato que TIRA o dia da tela, e não é
configuração.

O cartão nasce **recolhido**, com um resumo que conta o essencial
(*"Americano aprimorado · 2 quadras · Aberto a todos"*): aberto por padrão, ele
empurraria participantes e quadras para baixo justamente de quem está
conduzindo o dia.

### 9.4. 🐞 O espaçamento mudava a cada cartão

`GameDayModule` devolvia um **fragmento**. Junte: o cartão de regras carregava
um `mb-4` próprio, o de configurações não tinha margem nenhuma e o organizador
trazia o seu `space-y` por dentro — então o intervalo entre cartões mudava a
cada cartão. E mudava por ORIGEM: o clube envolvia tudo num `space-y` dele por
fora (somando ao `mb-4`), o atleta não envolvia em nada (o cartão de
configurações encostava no organizador) e a arena deixava o painel de *Vagas*
colado no cartão seguinte.

Agora **o container é do módulo** e os cartões não se espaçam sozinhos — um
ritmo só, nas três telas. `gameDayModule.runtime.test.jsx` renderiza o módulo e
reprova qualquer filho que volte a carregar margem vertical própria; é
invisível a teste de comportamento, porque uma tela desalinhada renderiza igual
a uma alinhada.

### 9.5. A quadra diz o que FAZER

*"Faltam 4 jogador(es) disponível(is)"* está correto e não ajuda: num dia recém
criado, o que trava a quadra não é a quadra — é não haver ninguém. Quem
organiza lê aquilo como limite do sistema e vai procurar uma configuração que
não existe (foi assim que "a quantidade de quadras não libera as quadras"
chegou como relato). Com o dia vazio, a seção de quadras agora **diz o que
fazer**, e a mensagem por quadra distingue *"sem atletas no dia ainda"* de
*"ninguém livre agora"*.

### 9.6. Impacto no banco

**Zero.** Nenhuma coleção, campo, índice, regra, função ou migração.

## 10. Os formatos opcionais: Mexicano e Rei da Quadra atrás de flag (Onda CE)

> Pedido: *"Coloque as modalidades mexicano e rei da quadra em uma flag própria
> para cada uma, a ser ativada pelo admin da plataforma se assim quiser. Isso
> deve ser ajustado em todos os formatos de dia de jogo. Não precisa modificar
> a gravação de legados, deve alterar daqui para frente."*

### 10.1. As flags

| Flag | Formato | Padrão |
|---|---|---|
| `gameday_americano_live` | Americano aprimorado | incorporada em 2026-10-10 (`PERMANENT_FEATURE`, sempre ligada) |
| `gameday_mexicano` | Mexicano | **OFF** (nova) |
| `gameday_king_of_court` | Rei da Quadra | **OFF** (nova) |

Americano, Play e (desde 2026-10-10) Americano aprimorado estão sempre
disponíveis. Cada flag liga **só o seu** formato — o admin pode oferecer o
Mexicano sem o Rei da Quadra. As duas que restam ficam no grupo **Dia de jogo**
do painel de funcionalidades.

### 10.2. O que a flag decide (e o que não decide)

A flag decide se o formato **aparece para ser escolhido**, daqui para frente,
em **todo** lugar onde se escolhe formato:

| Onde | Tela |
|---|---|
| Criar dia de jogo (atleta) | `CreateGameDayDialog` |
| Trocar o formato de um dia | `GameDaySettingsCard` (vale nas três origens) |
| Criar/editar dia de jogo da arena | `ArenaGameDayDialog` |
| Data nova de evento de clube | `V2EventDatesPanel` |
| Publicar/editar jogo aberto | `OpenMatchForm` |
| Sortear a grade (atleta, arena e clube modular) | `AthleteGameDayOrganizer` |
| Sortear a grade (data LEGADA de clube) | `GameDayOrganizer` |

O que ela **não** faz, de propósito: tirar nada de quem já usa. Um dia de jogo
gravado como Mexicano ou Rei da Quadra continua abrindo, sorteando, lançando
placar, publicando no ranking e aparecendo no telão, e o seletor **dele**
mostra o formato gravado mesmo com a flag desligada — senão o select exibiria
outro formato e "salvar" trocaria o dia. Nenhum dado é lido de outro jeito,
nenhum é regravado. No diálogo de sorteio, com só o Americano disponível, o
seletor de formato nem aparece (uma opção só é ruído).

A data **legada** de clube não grava formato; ali o sorteio passa a oferecer
só o que a plataforma liberou.

### 10.3. Uma fonte só

A lista estava escrita em **sete** telas, cada uma com a sua ordem e as suas
flags — o jogo aberto, por exemplo, oferecia Mexicano e Rei da Quadra sem flag
nenhuma. Agora:

- **domínio** — `gameDayFormatChoices({ current, scope, flags })`
  (`modules/clubs/domain/gameDayFormats.js`), pura e testada;
  `scope: 'draw'` devolve só os de grade;
- **hook** — `useGameDayFormatChoices({ current, scope })`
  (`modules/games/hooks/`), o único lugar que lê as três flags;
- **guarda** — `diaDeJogoUniforme.test.js` varre TODAS as telas (não uma lista
  de quem alguém lembrou) e reprova quem usar `DRAW_FORMATS`, ler as flags de
  formato por fora do hook ou escrever uma lista com os formatos opcionais.

### 10.4. Impacto no banco

**Zero.** Nenhuma coleção, campo, índice, regra, função ou migração. Duas
chaves novas em `platform_settings/global.feature_flags` quando o admin as ligar —
documento que já existia, sob a regra de sempre.

## 11. Jogo simples ou em duplas, e um ranking do dia por tipo (Onda CF)

> Pedido: *"em dia de jogo, em todas as modalidades que restam, devem ser
> possível criar jogo simples ou em duplas, manualmente ou por sorteio,
> observando a ordem. Se houver jogos simples e em duplas deve haver um
> ranking do dia independente para cada um, e os resultados devem entrar para
> ranking e rating da plataforma que seja apropriado, se simples ou duplas."*

### 11.1. Onde se escolhe

| Formato | Por sorteio | Manual |
|---|---|---|
| **Play** | cada QUADRA tem "Duplas \| Simples"; "Criar jogo", "Criar próxima partida" e "Sortear todas as quadras" respeitam o tipo de cada uma | "Criação manual" com o seletor |
| **Americano aprimorado** | o mesmo seletor na quadra LIVRE, antes de "Gerar próxima partida"; a rodada inteira respeita cada quadra | "Manual" com o seletor (com ou sem placar) |
| **Americano (grade)** | "Tipo de jogo" no diálogo de sorteio | "Inserir partida" com o seletor |
| Mexicano, Rei da Quadra | sempre duplas — é o que define os dois formatos | "Inserir partida" aceita os dois |

O seletor é UM componente (`GameKindToggle`) em todas as telas, painel e
telão. O organizador legado do clube, que já tinha "Individual" na partida
avulsa, ganhou o mesmo seletor e o sorteio de simples — nada gravado mudou.

### 11.2. "Observando a ordem"

- **Play e Americano aprimorado:** a quadra de simples leva os DOIS primeiros
  da fila (com o rodízio equilibrado, o primeiro joga sempre e o adversário
  varia dentro da janela). No Americano aprimorado o adversário é o que o
  primeiro MENOS enfrentou em simples, com nível parecido e perto do topo.
- **Americano de grade:** em cada rodada joga quem MENOS jogou (em empate,
  quem mais descansou); os confrontos evitam repetir adversário e preferem
  níveis parelhos. Com número par e `n − 1` rodadas, sai o "todos contra
  todos" sem repetição.
- **Dupla vinculada não vale no simples.** Com o vínculo, "entram juntos"
  poria a dupla um contra o outro; a fila é lida sem ele
  (`withoutPartnerLinks`), e o sorteio de grade AVISA quando havia vínculo.

### 11.3. O tipo de cada quadra

A quadra "lembra" o tipo do ÚLTIMO jogo criado nela (`courtKindsFromGames`) —
DERIVADO dos jogos, então o painel de quem organiza e o telão enxergam o mesmo
sem nenhum campo novo no dia de jogo. A escolha que ainda não virou jogo fica
na tela (`useCourtKinds`); ao criar a partida, o tipo passa a morar nela. A
previsão e o sorteio saem da MESMA simulação com o tipo por quadra
(`simulatePlaySequence` / `forecastAmericanoLiveMatches`, parâmetro
`courtKinds`): o que se anuncia é o que se cria. Sem quadra de simples, o
caminho é bit a bit o de antes (há teste travando).

A quadra que ainda não teve jogo começa no padrão do ESPORTE do dia
(`defaultKindOf`): simples no tênis de mesa e no squash, duplas nos outros e
no pickleball. Por isso `courtKindsFromGames(jogos, quadras, dia)` e
`useCourtKinds(jogos, quadras, dia)` levam sempre o dia, na tela e no
serviço (guarda em `multiEsportes.test.js`; `docs/62` §5G).

### 11.4. O ranking do dia

`computeGameDayLeaderboards` devolve **uma tabela por tipo**. Com um tipo só,
é a tabela de sempre, com todos os participantes. Com os dois, cada tabela
traz quem jogou aquele tipo (quem ainda não jogou nada aparece na de duplas).
Vale no painel (`GameDayLeaderboard`, o mesmo nas três origens e no legado) e
no telão. O **ranking da casa** também separa: o dia vira um evento por tipo
(`gameDayHouseEvents`), cada um com a sua colocação — e continua contando como
um dia.

**A posição é do domínio (2026-12-06).** Cada linha traz `position`, e o
painel, o telão e o ranking da casa mostram ESSE número — nunca o índice da
linha. Mesma campanha (vitórias, derrotas, saldo e pontos sofridos iguais) ⇒
mesma posição; o nome só ordena a lista. Quem ainda não jogou vai para o fim,
sem posição ("–"). 🐞 Antes eram três números para a mesma pessoa: o painel
numerava 1..N e punha "0 V · 0 D" ACIMA de quem jogou e perdeu (menos
derrotas), o telão tirava quem não jogou e o ranking da casa dividia os
empates. Guarda em `src/core/guards/torneioRegras.test.js`.

### 11.5. O ranking e o rating da plataforma

Já funcionava, e agora está provado: o espelho em `club_event_games` grava
`kind: 'singles'` com um uid por lado (`inferKind`), a regra de sempre aceita
(e recusa o formato torto), e o servidor manda o simples para o rating de
simples, o ELO geral o soma como sempre somou o simples de torneio, e o
ranking de duplas o ignora. Ver `docs/18-RANKINGS.md` §1.

### 11.6. De quebra: os botões do cabeçalho no celular

A conferência visual desta onda achou um defeito antigo: no cabeçalho dos
cartões recolhíveis (`V2CollapsibleCard`), as ações não quebravam linha — no
celular, "Criar próximo jogo" e "Sortear todas as quadras" eram CORTADOS pela
borda do cartão. Agora, quando não cabem ao lado do título, descem para a
linha de baixo. No computador, onde cabem, nada muda. Vale para todo cartão
que usa o componente.

### 11.7. Impacto no banco

**Zero coleção, zero campo novo, zero índice, zero regra, zero função.** O
campo `kind` do jogo já existia e já aceitava `singles`; o dia de jogo não
ganhou nada. Provas: 7 asserções no emulador
(`tests/rules/gameDaySingles.rules.test.js`) e 5 testes dos motores do
servidor (`functions/singlesRankings.test.js`).

## 12. Placar por sets (2026-10-10)

Pedido: *"em dia de jogo americano e americano aprimorado… a possibilidade de
colocar resultado para um ou mais sets… a regra deve ser um set, mas com a
opção de inserir mais"*.

- **A regra é um set.** O lançamento abre com os dois campos de sempre; quem
  lança acrescenta sets na hora ("Adicionar set" na quadra, no telão, na
  correção e na criação manual do Americano aprimorado; "Sets" ao lado do
  placar na grade do Americano, do clube legado e dos demais formatos de
  grade). Até 5 sets; cada set precisa de vencedor e os sets não podem
  terminar empatados (a tela pede o set de desempate).
- **O que é gravado** (`resultFromSets`, `games/domain/gameSets.js` — a tela
  confere e o serviço refaz): com um set, o placar de sempre; com mais,
  `score_*` = sets vencidos, `sets` e `points_*` (total). Por que os sets em
  `score_*`: todo leitor decide o vencedor por `score_a > score_b`, e um
  vencedor por pontos pode ser o perdedor por sets (11-0, 9-11, 9-11).
- **Quem usa pontos lê `gamePoints`**: saldo do ranking do dia, ranking
  interno do clube e o servidor (`functions/clubRanking.js`).
- **Publicação**: o espelho grava os PONTOS em `score_*` (o rating usa a
  fração de pontos), os sets em `sets_*`, `winner_side` pelos sets e
  `set_scores` — corrigir um set regrava o espelho. "Meus jogos" mostra
  "2 × 1"; a exportação ao DUPR manda um jogo por set.
- **Banco**: só campos opcionais; nenhuma regra, coleção ou índice. Jogo
  antigo é um jogo de um set.
- **Outros esportes (2026-12-15, `docs/62-MULTI-ESPORTES.md` §5F)**: num dia
  de tênis, padel ou beach tennis o número de cada set são GAMES, e no
  badminton e no squash a parcial se chama "game". O formato do dia mora em
  `game_days.scoring` (leia por `scoringOf(dia)`; na tela, `useDayScoring()`),
  a tela abre com as parciais do formato e avisa (sem barrar) o placar fora da
  regra. O set que foi match tie-break leva `mtb: true` e vale UM game em
  `points_*`. O teto do domínio é 7 parciais (melhor de 7 do tênis de mesa);
  no pickleball a tela segue parando em 5.

## 13. Vincular o dia a um clube ou arena (2026-10-26)

Pedido: *"nos dias de jogo criados dentro de jogar, deve ser possível vincular o
dia a um clube ou uma arena existente, pelas próprias configurações do dia, sem
ter que entrar no clube ou na arena para criar um novo… todas as estatísticas
passam para o clube ou para a arena… os atletas de fora são convidados, mantendo
suas estatísticas… esse dia não pode ser exclusivo para membros"*.

**Decisão de desenho: vínculo é ATRIBUIÇÃO, não troca de origem.** O dia segue
sendo do atleta (`created_by`, quem organiza, formato, quadras). Quatro campos
opcionais em `game_days` — `link_club_id`/`link_club_name`,
`link_arena_id`/`link_arena_name` — dizem *a quem as estatísticas pertencem*.
**Nunca** grave o vínculo em `club_id`/`arena_id`: esses campos dão ao gestor
poder sobre o dia, o teto de vagas da arena, o bloqueio de quadra e a trava de
edição. Domínio em `modules/games/domain/gameDayLink.js` (fonte única).

- **Quem vincula**: só o CRIADOR do dia, e só a um clube que ADMINISTRA
  (`isClubAdmin`) ou uma arena que GERE (`isArenaManager`) — conferido na regra
  (`lkOk`). Motivo: o vínculo é ato institucional (o dia entra na página e no
  ranking de quem o recebe) e só o admin/gestor consegue consertar o espelho do
  ranking depois. Manter ou desfazer o vínculo é sempre livre para o criador. O
  dia não nasce vinculado (a criação recusa `link_*`). Só dia do atleta aceita
  vínculo (`canLinkGameDay`: sem `arena_id`, `club_id` nem `open_slot_id`).
- **Nunca exclusivo de membros**: vinculado ⇒ `visibility` público
  (`LINKED_VISIBILITY`, forçado em `updateGameDay`; o seletor de visibilidade
  fica travado com a explicação). Entrar e sair seguem as regras de dia público.
- **Convidado é RÓTULO** (`splitGuests`/`isGuest`): quem não está em
  `club_members` (legível por conta logada) é "convidado do clube". Em
  `arena_members` só o gestor lê — para os demais a lista é DESCONHECIDA e a tela
  não rotula ninguém (desconhecido nunca vira "convidado"). Convidado joga,
  pontua e conta no ranking como qualquer outro: o vínculo não tira estatística.
- **Estatísticas**: `buildGameDayMatch` grava `club_id = gameDay.club_id ||
  gameDay.link_club_id || …` no espelho `club_event_games`, e o servidor
  (`functions/clubRanking.js`, que soma por `club_id` e inclui qualquer atleta)
  faz o resto — sem função nova. `club_id` do espelho é imutável no update, então
  trocar/tirar o clube de um dia já publicado **apaga e recria** o espelho em dois
  lotes seguidos (`applyGameDayMirror`). Arena: o "ranking da casa" é derivado no
  cliente e soma os dias vinculados (`useArenaLinkedGameDays`, consulta
  `link_arena_id == X` **e** `visibility == 'public'` — sem o segundo filtro a
  regra recusa a consulta), e o engajamento da arena (`ArenaEngagementPanel`)
  também.
- **Telas**: seção "Clube ou arena" nas Configurações do dia
  (`GameDayLinkSection`, com confirmação antes de gravar), com o clube/arena
  vinculado e os "Convidados" (`GameDayLinkGuests`) DENTRO dela, no mesmo desenho
  da lista de organizadores (linhas brancas com ícone/avatar, selo e botão discreto
  de desfazer) — não há cartão solto no dia; "Dias de jogo vinculados" na página do
  clube e da arena (`LinkedGameDaysSection`; some sem dias, diz quando falhou) e o
  selo "Estatísticas: {nome}" nas listas do Jogar. Lista de opções:
  `useGameDayLinkOptions` (falha ≠ "você não administra nenhum").
- **Banco**: só campos opcionais em `game_days` e uma regra aditiva (helpers
  `lkOk`, `selfIn`, `selfOut`, `myClubDay`; o compactado segue abaixo do teto de
  140 KB). Nenhuma coleção, índice composto nem Cloud Function nova. Provas: 19
  asserções no emulador (`tests/rules/gameDayLink.rules.test.js`), testes de
  domínio (`gameDayLink.test.js`), de serviço (`gameDayService.link.test.js`) e de
  tela (`gameDayLink.runtime.test.jsx`).
- **Ao mexer**: o `GameDayModule` só monta o cartão de convidados quando o dia
  tem vínculo (`isLinkedGameDay`); consulta de dias vinculados leva sempre as DUAS
  igualdades; o clube do espelho muda por apagar+recriar, nunca por update.

## 14. Data e horário de início obrigatórios; o admin da plataforma ajusta qualquer dia (2026-11-03)

- **Data e horário de início** são obrigatórios em todo dia de jogo. No atleta,
  `normalizeGameDayInput(input, { defaultDate })` recusa sem horário. A data em
  branco vale o dia LOCAL em que o dia de jogo é criado: o diálogo de criação
  já abre com hoje, o serviço passa `todayISO()` ao criar e
  `gameDayCreationDate(atual)` ao editar. O cartão de configurações marca os
  dois campos com `*` e diz qual data vale quando a data é apagada. A edição só
  confere o que TOCA, então um dia antigo sem horário segue aceitando mudar
  formato ou quadras. Na arena, a data e o início de cada quadra já eram
  obrigatórios. No clube, `normalizeClubGameDayInput` passou a exigir também o
  horário de `date_time`.
- **Admin da plataforma**: configura e conduz o dia de qualquer origem. O
  detalhe está em [`15`](./15-DIA-DE-JOGO-PERMISSOES.md) §2. Ele acha o dia em
  Painel admin → Torneios → Dias de jogo. Arena e clube continuam mandando na
  identidade dos dias deles (o cartão mostra onde editar).
- **Banco**: nenhum campo novo, nenhum índice composto (a lista do admin é um
  `orderBy('created_at_ms')` com `limit`), e duas cláusulas aditivas de regra
  (`adm()` em `isGameDayAdminOf` e na criação de `open_games`).

## 15. Controle de linhas por câmera, quadra por quadra (2026-11-03)

O cartão `GameDayLineControlCard` (flag `line_control`) é montado **dentro do
`GameDayModule`**, então chega às três origens por construção. Ele lista as
QUADRAS do dia (`play_courts`, as dos jogos e as já configuradas) e cada uma
liga o seu controle e escolhe o seu arranjo, de 1 a 5 câmeras — a quadra 1
pode ter uma câmera e a 2, cinco. Quem liga é quem organiza (criador, gestor da
arena, admin do clube, administrador nomeado: `canConfigureLineControl`); a
origem não muda nada. É colapsável como os demais cartões do dia
(`GAME_DAY_SECTION.LINE_CONTROL`): recolhido para quem organiza, com o resumo
das quadras ligadas no cabeçalho.

- **Banco**: subcoleção `game_days/{id}/line_courts/court-N`, com as câmeras e
  marcações embaixo. Os campos `line_control`/`line_control_layout` no próprio
  dia são legado: nada os lê, e `updateGameDay` não os grava mais. A cláusula
  estreita do nomeado na regra do `game_days` saiu — ele configura a quadra
  pela regra de `line_courts`, sem tocar no documento do dia.
- **Torneio**: o mesmo quadro (`LineCourtsBoard`) em `/torneios/:id/linhas`,
  sobre `tournament_line_courts`.
- Detalhe em [`53`](./53-CONTROLE-DE-LINHAS.md) §1 e §4.

## 16. Sugerir duplas (2026-12-09)

O cartão `GameDayPairsCard` (flag `format_planner`) também mora **dentro do
`GameDayModule`**, logo depois do controle de linhas, então vale nas três
origens. Aparece só para quem conduz as partidas (`podeGerenciar`) e só nos
formatos em que a dupla vinculada vale (`formatHonorsFixedPairs`). Abre o
diálogo "Sugerir duplas" com os participantes do dia e grava o MESMO
`partner_id` mútuo do vínculo à mão, num lote só (`setPlayParticipantPartners`).
Colapsável como os demais (`GAME_DAY_SECTION.PAIRS`, nasce recolhido), sem
margem própria. Detalhe em [`61`](./61-SUGESTAO-E-EXCECOES.md) §13.

## 17. As quadras do local (2026-12-12)

Pedido do Flavio: num evento com três quadras e partes ao mesmo tempo (uma
modalidade de torneio e um dia de jogo, por exemplo), o dia de jogo chamava as
suas quadras de 1, 2, 3 — e a "quadra 1" dele era a quadra de outra coisa.

- **Campo opcional `game_days.court_numbers`** (lista de inteiros 1–50, até 12):
  a k-ésima quadra do dia é a quadra `court_numbers[k-1]` do local. Ausente,
  tudo é como sempre (1, 2, 3…). **Nada foi migrado.**
- **Os jogos continuam gravando o ÍNDICE do dia** (`games.court` = 1..N). Só o
  RÓTULO muda: o `GameDayModule` põe a lista num contexto
  (`CourtNumbersContext`, `v2/components/games/courtNumbersContext.js`) e quem
  mostra uma quadra pergunta a `useCourtNumber()` — painel do Play, Americano
  aprimorado, grade, grupos do Play, telão do dia (que monta o próprio
  contexto) e o controle de linhas (`gameDayLineCourts` devolve `label`). Assim
  o sorteio, a fila e a previsão seguem iguais, e um dia antigo não muda nada.
- **Configurar**: cartão de configurações → "Como se joga" → "Quais quadras do
  local (opcional)" (`3`, `1, 2`, `4-6`). Com a lista, a contagem de quadras
  vem dela (o campo de número fica travado); mudar só a contagem para outro
  tamanho apaga a lista (`updateGameDay`). Na **arena** o campo não aparece: lá
  as quadras são as reservadas.
- Normalização única: `normalizeGameDayCourts` (`games/domain/gameDay.js`),
  usada na criação do atleta, na data nova do clube e na edição; a conta das
  listas é do núcleo (`core/domain/courtNumbers.js`: `parseCourtNumbers`,
  `courtNumberAt`, `findCourtConflicts`). Zero regra nova: o `game_days` não
  tem lista fechada de campos para o criador.

## 18. O esporte do dia (2026-12-15)

Com uma flag `sport_*` ligada, o dia de jogo diz de qual esporte é
(`game_days.sport`, opcional; sem o campo é pickleball, e pickleball nunca é
gravado). Vale nas três origens, pelo mesmo cartão de configurações: seletor
"Esporte" em "Como se joga", com a trava do formato (só sem partidas). O
atleta escolhe também ao criar; a arena cria o dia no esporte das quadras
escolhidas; o dia de clube nasce de pickleball e troca nas configurações.

Formato, fila, placar, ranking do dia e telão não mudam com o esporte. O que
muda: o dia de outro esporte **não vai ao ranking da plataforma, ao DUPR nem
ao controle de linhas**, e a tela diz isso (linha "Ranking da plataforma" das
regras e a seção de publicar). Tudo em `docs/62-MULTI-ESPORTES.md` §5C.

**O nível é o do esporte do dia** (`docs/62` §5D). Num dia de outro esporte o
sorteio equilibra pelo nível que cada pessoa declarou naquele esporte, os
grupos do Play e o nível do convidado avulso usam a lista de níveis do esporte
(`dayLevelScale`), e trocar o esporte limpa as faixas dos grupos e o nível
guardado nos participantes. Num dia de pickleball nada muda.

## Atualização 2026-09-30 — entrar pelo próprio dia de jogo

Quem chega a um dia de jogo PÚBLICO de outra pessoa (pelo "Jogar" do início ou
pelo Procura-se jogo) entra pela própria página, no painel "Participar"
(`GameDayJoinPanel`, montado logo abaixo do cabeçalho): dia da arena com vagas
e quadra; dia do atleta com entrar e sair. A regra de quem vê o painel é uma só
(`joinPanelApplies`, `games/domain/gameDayJoin.js`): não vale para quem
organiza, nem no dia privado, no de clube, no do jogo aberto (painel próprio) ou
no arquivado. No Play, "Minha participação" aponta para o "Participar" em vez
de repetir o botão. Ver `docs/34-MINHA-REGIAO.md` §3.
