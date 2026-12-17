# 62 — Multi esportes de raquete

> Pedido do dono em 2026-12-15. A plataforma nasceu só de pickleball e passa a
> receber outros esportes de raquete: **beach tennis, tênis, padel, badminton,
> tênis de mesa e squash**. Decisões dele: uma conta e um banco para todos os
> esportes; a marca continua PickleRush; **cada esporte é liberado pela sua
> própria flag**; o nível de cada esporte segue o método e os nomes do esporte;
> o Centro de Treino e o DUPR ficam só no pickleball.
>
> A implementação é por etapas (§7). **Este documento descreve o que o código
> faz hoje**, e a seção de cada etapa entra quando a etapa é publicada.
>
> **O que existe hoje (etapas 1 a 5 e a primeira parte da 6).** O catálogo de
> esportes, uma flag por esporte no painel do admin, a quadra que diz quais
> esportes recebe (com os pisos de cada esporte), os esportes na página da
> arena, o filtro por esporte na lista de arenas, a reserva que escolhe e
> guarda o esporte, o atleta que diz quais esportes joga, declara o nível em
> cada um e escolhe o esporte ativo, o dia de jogo e o convite do
> "Procura-se jogo" que dizem o esporte, e o sorteio do dia e os grupos do Play
> que usam o nível de cada pessoa NAQUELE esporte, o jogo aberto da arena e
> "Encontrar jogadores" por esporte, o placar do dia de jogo contado como o
> esporte conta, a modalidade do torneio que diz o seu esporte (§5H), a
> categoria e o nível do jogador do torneio com os nomes do esporte (§5I) e o
> placar do torneio contado como o esporte conta, com o formato por fase (§5J),
> o "Sugerir modalidades" que planeja no esporte escolhido (§5K) e a liga
> de outro esporte, com divisões pelo nível declarado nele (§5L).
> O ranking por esporte **ainda não existe**: segue só de pickleball.

## 1. As regras de ouro

Valem para todas as etapas. As quatro primeiras têm guarda ou teste hoje.

1. **Sem esporte gravado = pickleball.** Nada do que já existe é migrado.
   Quem lê pergunta a `sportOf(doc)` / `sportsOf(doc)`, que respondem
   pickleball quando o campo falta.
2. **Com todas as flags de esporte desligadas, nada muda na tela.** Nenhum
   seletor, nenhum selo, nenhum filtro, nenhum campo novo gravado.
3. **A flag tira a opção de ESCOLHER, nunca esconde o que está gravado.**
   Esporte desligado depois de usado continua aparecendo onde foi marcado; só
   deixa de ser oferecido em coisa nova. É a mesma regra dos formatos de dia
   de jogo (`docs/25` §10).
4. **Fonte única.** Os ids dos esportes só são escritos em
   `src/core/domain/sports.js`; o resto do código usa `SPORT.X`.
5. **Os esportes nunca se misturam** em ranking, nível e estatística (vale a
   partir da etapa 7; hoje só o pickleball tem ranking).
6. **Cada esporte fala a sua língua**: categoria, classe ou rating por letra;
   "mesa" no tênis de mesa; games e sets onde o esporte conta assim (a partir
   das etapas 3 e 5).
7. **Só do pickleball**: DUPR, Centro de Treino e controle de linhas por
   câmera.

## 2. O catálogo (`src/core/domain/sports.js`)

Lógica pura, com teste (`sports.test.js`).

| Id gravado | Nome | Flag | Onde se joga |
|---|---|---|---|
| `pickleball` | Pickleball | nenhuma (sempre ligado) | quadra |
| `beach_tennis` | Beach tennis | `sport_beach_tennis` | quadra |
| `tennis` | Tênis | `sport_tennis` | quadra |
| `padel` | Padel | `sport_padel` | quadra |
| `badminton` | Badminton | `sport_badminton` | quadra |
| `table_tennis` | Tênis de mesa | `sport_table_tennis` | mesa |
| `squash` | Squash | `sport_squash` | quadra |

**Os ids são gravados no banco: nunca renomeie.** Esporte novo entra no fim de
`SPORT` e de `SPORT_META`, com a sua flag.

| Função | Para quê |
|---|---|
| `sportOf(doc)` | o esporte de um documento com campo `sport` (ausente = pickleball) |
| `sportsOf(doc)` | os esportes de um documento com `sports[]` (ausente ou vazio = pickleball); id que o código não conhece continua na lista, no fim |
| `normalizeSports(lista)` | só os conhecidos, sem repetição, na ordem do catálogo. É o que se GRAVA |
| `enabledSports(flags)` | os liberados na plataforma: o pickleball e os de flag ligada |
| `sportChoices(flags, atuais)` | o que um seletor oferece: os liberados mais os que a coisa já tem (regra 3) |
| `showsSports(flags, esportes)` | a tela fala de esporte? Só com mais de um liberado, ou quando a coisa mostrada não é só de pickleball (regra 2) |
| `sportLabel(id)` | o nome no idioma da pessoa |
| `playsOnTable(id)` | o esporte se joga em mesa (tênis de mesa)? Decide a palavra "mesa" no lugar de "quadra" |
| `startsInSingles(id)` | o esporte começa em simples (tênis de mesa, squash)? Só o ponto de partida do dia de jogo (§5G) |
| `SPORT_FLAGS` | as flags dos esportes, na ordem do catálogo |

Na tela, o hook é `useSports()` (`src/core/lib/useSports.js`): `enabled`,
`multi`, `choicesFor(atuais)` e `shows(esportes)`, já com as flags do momento.
No mesmo arquivo, `useSportChoice(opções)` guarda a escolha de UM esporte
entre os que a coisa recebe (a reserva): com uma opção só devolve `''` (nada a
escolher), e escolha que saiu da lista volta para a primeira.

## 3. As flags

Seis flags em `FEATURE_FLAG`, todas **desligadas por padrão**, no grupo
**Esportes** de Painel admin → Funcionalidades (o primeiro da lista):
`sport_beach_tennis`, `sport_tennis`, `sport_padel`, `sport_badminton`,
`sport_table_tennis`, `sport_squash`.

Cada flag libera UM esporte, e elas não dependem umas das outras. A descrição
que o admin lê (`SPORT_FLAG_DESCRIPTION` em `featureFlagMeta.js`) diz o que a flag
libera **hoje** e é reescrita a cada etapa publicada.

## 4. A quadra diz quais esportes recebe

Campo novo, **opcional**: `arena_courts.sports[]` (ids do catálogo). Uma quadra
pode receber mais de um esporte, por exemplo uma quadra de areia com beach
tennis, ou um ginásio com pickleball e badminton. Quadra sem o campo é de
pickleball.

- **Formulário** (`V2CourtsTab`, Central da arena → Estrutura e preços →
  Quadras): o campo "Esportes desta quadra" (`SportPicker`) só aparece quando
  há mais de uma opção, isto é, com pelo menos uma flag de esporte ligada ou
  quando a quadra já tem outro esporte gravado. Sem o campo na tela, o
  formulário **não grava** `sports`.
- **Validação** (`normalizeCourtInput`, `arenas/domain/court.js`): quando a
  tela manda `sports`, a lista é normalizada e não pode ficar vazia ("Escolha
  pelo menos um esporte para a quadra").
- **Pisos** (`surfaceChoices(esportes, pisoAtual)`): a lista de pisos é a dos
  esportes marcados, mais o piso que a quadra já tem. Entraram três pisos:
  `sand` (areia), `clay` (saibro) e `synthetic_grass` (grama sintética). Com a
  quadra só de pickleball, os pisos são os quatro de sempre, na mesma ordem.

| Esporte | Pisos oferecidos |
|---|---|
| Pickleball | concreto, sintético, madeira, asfalto |
| Beach tennis | areia |
| Tênis | concreto, sintético, asfalto, saibro, grama sintética |
| Padel | concreto, grama sintética |
| Badminton | sintético, madeira |
| Tênis de mesa | concreto, sintético, madeira |
| Squash | madeira |

- **Na lista de quadras e na página da arena** (`ArenaCourtsSection`), cada
  quadra mostra os seus esportes (`SportBadges`). A seção da página pública
  passou a usar os rótulos traduzidos de tipo e piso de `COURT` (antes
  mostrava o id do piso cru, sem tradução).

### 4.1 A cópia no documento da arena

`arenas.sports[]` (opcional) é a **cópia** dos esportes das quadras ativas
(`arenaSportsFromCourts`; sem quadra ativa, os de todas). Existe para a lista
de arenas filtrar por esporte sem ler as quadras de cada arena.

- A QUADRA é a fonte. Quem grava a cópia é o serviço
  (`syncArenaSports` em `arenaService.js`), depois de criar, editar ou excluir
  uma quadra.
- Só grava quando muda, e **nunca cria o campo numa arena só de pickleball**.
- É melhor esforço: se a cópia falhar, a quadra já foi salva e a cópia se
  acerta na próxima alteração de quadra.
- **Zero regra nova.** As regras de `arena_courts` e de `arenas` não têm lista
  fechada de campos, e quem gere a arena já pode atualizar os dois documentos.

## 5. A lista de arenas

`V2Arenas` ganhou o filtro "Filtrar por esporte" (`SportPicker` em modo de
uma escolha, com "Todos os esportes") e o selo dos esportes em cada cartão. Os
dois só aparecem pela regra 2: com as flags desligadas e todas as arenas de
pickleball, a lista é a de antes. O filtro soma com a busca e com a cidade, e
o estado vazio oferece limpar os três.

## 5A. A reserva por esporte (etapa 2)

A reserva ganhou o campo opcional `arena_bookings.sport`. A regra pura mora em
`src/modules/arenas/domain/bookingSport.js`:

| Função | Para quê |
|---|---|
| `courtsForSport(quadras, esporte)` | as quadras que recebem o esporte; sem esporte pedido, todas |
| `bookingSportField(quadra, pedido)` | o campo `sport` que a reserva grava naquela quadra |

**Quais esportes a reserva oferece vem das QUADRAS, não das flags**: são os
esportes das quadras ativas da arena (`arenaSportsFromCourts`). Com um esporte
só, ninguém escolhe nada e a tela é a de antes (regra 2). Com dois ou mais, o
seletor aparece mesmo com a flag desligada depois, porque a quadra continua
recebendo o esporte (regra 3).

O que `bookingSportField` decide, e o serviço confere antes de gravar:

- arena só de pickleball: **nada é gravado**, o documento da reserva é o de
  sempre;
- quadra de um esporte só que não é pickleball: grava esse esporte, sem
  perguntar;
- quadra de vários esportes: exige a escolha ("Escolha o esporte da reserva");
- esporte pedido que a quadra não recebe: recusa.

Os QUATRO criadores de reserva passam por ela (`createBooking`,
`createBookingsForSelection`, `createManualBooking` em `bookingService.js` e
`createSharedBooking` em `sharedBookingService.js`); há teste lendo o código.
Quando a arena escolhe a quadra sozinha ("tanto faz"), só entram as quadras do
esporte pedido. Editar uma reserva (`editBookingSlot`) **nunca muda o esporte
dela**: a troca de quadra só aceita quadra que recebe aquele esporte, e a
reserva antiga sem `sport` segue sendo de pickleball.

Na tela:

| Onde | O que mudou |
|---|---|
| Calendário da arena para o atleta (`V2BookingCalendar`) | "Esporte da reserva" no topo. A ocupação, o filtro de quadra, o próximo dia livre e a grade do dia passam a falar só das quadras do esporte |
| Pedido de reserva (`BookingRequestDialog`) | vindo do calendário, mostra o esporte ao lado de "Sua escolha"; no formulário completo, pergunta o esporte antes das quadras |
| Reserva compartilhada (`SharedBookingDialog`) | pergunta o esporte só quando a quadra escolhida recebe mais de um |
| Central da arena, calendário de reservas (`V2AdminBookingCalendar`) | filtro "Todos os esportes / …" (a grade e o seletor de quadra seguem o filtro); a reserva manual pergunta o esporte quando a quadra recebe mais de um; o painel da reserva mostra o esporte |
| Lista de reservas da Central e "Minhas reservas" (`V2BookingRow`) | selo do esporte ao lado do horário (pela regra 2: some quando tudo é pickleball) |
| Editar reserva (`BookingEditDialog`) | a lista de quadras traz só as que recebem o esporte da reserva |

"Mesa" no tênis de mesa: com o esporte escolhido, os seletores da reserva
dizem "Todas as mesas", "Filtrar por mesa", "Por mesa" e "Mesas". As demais
frases da reserva ainda dizem "quadra"; a revisão dos textos é a etapa 10.

O preço não mudou: continua sendo o da quadra e do horário
(`totalBookingPrice`). Bloqueios, dia de jogo, aula e manutenção seguem
fechando a QUADRA, seja qual for o esporte, porque a quadra é uma só.

## 5B. O atleta: esportes que joga, nível por esporte e esporte ativo (etapa 3)

Cada pessoa diz quais esportes joga e, nos que não são pickleball, declara o
nível com o nome que o esporte usa. Nada disso aparece nem é gravado enquanto
todas as flags de esporte estão desligadas.

**Dados** (dois campos opcionais, nenhuma regra nova: `users` e
`athlete_profiles` não têm lista fechada de campos):

| Onde | Campo | O que é |
|---|---|---|
| `users/{uid}` | `sports` | lista de ids; ausente = pickleball (ninguém é migrado) |
| `users/{uid}` | `sport_levels` | mapa `{ esporte: id do nível }`, só dos esportes que não são pickleball |
| `athlete_profiles/{uid}` | `sports`, `sport_levels` | o espelho público, **só** quando a pessoa escolheu esportes (`buildAthletePublicProfile`) |

A gravação do perfil é `merge`, então o mapa pode guardar o nível de um
esporte que a pessoa largou. Por isso a leitura é sempre
`sportLevelsOf(doc)` (`core/domain/sports.js`): só os pares de esporte que
está na lista. O guarda reprova `.sport_levels` lido direto.

**O catálogo de níveis** (`core/domain/sportLevels.js`, fonte única; fora do
pacote inicial). Cada lista vai do mais fraco ao mais forte, e a posição é a
força (`sportLevelRank`). **Os ids são gravados**: nunca renomeie.

| Esporte | Como chama | Lista |
|---|---|---|
| Beach tennis | Categoria | Iniciante, D, C, B, A, PRO |
| Tênis | Classe | Iniciante, 5ª a 1ª classe, Profissional |
| Padel | Categoria | Iniciante, 7ª a 1ª categoria, Profissional |
| Badminton | Classe | Iniciante, C, B, A, Principal |
| Tênis de mesa | Rating | Iniciante e as letras O até A (no feminino, J até A) |
| Squash | Classe | Principiante, 6ª a 1ª classe, Profissional |

O nível é **declarado** pela pessoa (a classificação do clube, do professor
ou da federação). A plataforma não classifica ninguém nesses esportes e o
nível não muda com resultado. O pickleball não está no catálogo: segue na
régua própria (nivelamento, rating, DUPR). Os esportes nunca se misturam.

**Onde a pessoa escolhe**

| Tela | O que acontece |
|---|---|
| Cadastro (`V2OnboardingWizard`, passo do jogo) | com um esporte liberado (ou já gravado), pergunta "Quais esportes você joga?" e o nível de cada um (`SportsFields`, carregado sob demanda). Quem não joga pickleball não passa pelo passo do nível de pickleball |
| Editar perfil (`ProfileSportsCard`, âncora `#esportes`) | o cartão "Esportes que você joga". Só existe com mais de um esporte para escolher, ou com outro esporte já gravado |

**O que o cadastro exige** (`core/lib/profileValidation.js`, fonte única, com
a flag `essential_profile`): o nível de pickleball só de quem joga pickleball
(`missingPickleballLevel`) e o nível de cada outro esporte marcado
(`missingSportLevels`, campo `sport_levels`). Quem nunca escolheu esportes é
do pickleball, e a exigência é a de sempre. A experiência e o lado da quadra
continuam valendo para todos; o rótulo da experiência fica genérico para quem
não joga pickleball.

**Onde aparece** (`AthleteSports`: selos "Padel · 5ª categoria"): perfil
público, cabeçalho da Minha área, cartão da lista de atletas (que ganhou o
filtro por esporte e a busca pelo nome do esporte) e o cartão de Cadastros do
admin, só para leitura. Pela regra 2, nada aparece para quem é só do
pickleball com as flags desligadas.

**Esporte ativo** (`core/lib/useActiveSport.js`, `ActiveSportSwitcher`): quem
marcou mais de um esporte ganha um seletor no topo (no celular, na gaveta do
menu). A escolha mora no navegador, por usuário
(`v2:view:<uid>:esporte:ativo`) — **zero banco**. As listas com filtro de
esporte abrem nele por `useSportFilter()`: hoje a lista de arenas e a de
atletas. "Todos" na lista vale só para a lista; escolher ali um esporte da
pessoa troca o esporte ativo. Quem joga um só, ou nunca escolheu, não vê
seletor, e as listas abrem como sempre. Esporte ativo que a plataforma deixou
de oferecer não vira filtro invisível.

**O que a etapa 3 não fez, de propósito:** "Encontrar jogadores" seguia pelo
ranking de pickleball (desde a terceira parte da etapa 4 ele tem o esporte,
§5E); o
admin vê os esportes da pessoa mas não os edita; e as listas de Jogar,
torneios, professores e ranking só ganham o filtro por esporte quando esses
módulos souberem de esporte (etapas 4, 6, 7 e 8).

## 5C. O dia de jogo e o convite com esporte (etapa 4, primeira parte)

O dia de jogo (`game_days`) e o convite do "Procura-se jogo" (`open_games`)
ganham o campo opcional `sport`. **Pickleball não grava nada**: o campo só
existe com o id de outro esporte, e voltar ao pickleball o apaga (`null`).
Quem grava passa por `sportField(id)` (criação) ou `sportPatch(id)` (edição),
do catálogo; quem lê, por `sportOf(doc)` ou `isDefaultSport(doc)`. Zero regra
nova: nenhuma das duas coleções tem lista fechada de campos para quem cria.

**Onde se escolhe.**

| Onde | Como |
|---|---|
| "Novo dia de jogo" (atleta) e "Procuro jogo" (convite) | `SportPicker` entre os esportes liberados, começando no esporte ativo da pessoa (`useNewSportChoice`). Com um esporte só liberado, nada aparece e nada é gravado |
| Dia de jogo da ARENA | o dia é do esporte que **todas** as quadras escolhidas recebem (`arenaGameDaySports`). Um só em comum: é ele, sem pergunta. Mais de um: a arena escolhe (pickleball na falta). Nenhum em comum, ou um esporte que alguma quadra não recebe: recusado dizendo qual (`errors.sport`). Sem as quadras em mãos, nada é afirmado |
| Dia de jogo do CLUBE | nasce de pickleball (a data do evento não pergunta) e troca nas configurações |
| "Configurações do dia de jogo" → "Como se joga" | seletor "Esporte", nas três origens, com a mesma trava do formato: só enquanto o dia não tem partidas. Na arena, as opções são os esportes das quadras do dia. O esporte gravado aparece sempre, mesmo com a flag desligada |

Editar um dia de arena (título, quadras, horários) nunca troca o esporte
calado: `updateArenaGameDay` mantém o que o dia tem e recusa quadra que não o
recebe. Dia publicado no ranking não troca de esporte (`updateGameDay`).

**Onde aparece.** O selo do esporte (`SportBadges`, que só desenha quando a
tela precisa falar de esporte) no cartão de regras do dia, na lista e no
cabeçalho de `/dia-de-jogo`, na lista de dias da arena, nos cartões do
"Jogar" (`PlayGameDayCard`) e nos convites. O telão mostra o esporte ao lado
do formato quando não é pickleball. O convite público de um dia de jogo
(`publishGameDayInvite`) leva o esporte do dia e acompanha a troca.

**O "Jogar" por esporte.** Cada item de `buildPlayList` carrega `sport`.

- "Procura-se jogo" tem o filtro por esporte (`useSportFilter`, abre no
  esporte ativo; `playItemsOfSport`). As vagas de jogo aberto das arenas
  entram no mesmo filtro desde a terceira parte (§5E).
- O início ("Jogar" e "Jogar agora") e "Com vaga para você" sugerem só os
  esportes da pessoa (`useMySports` + `playItemsForMe({ sports })`). Quem
  nunca marcou esporte é de pickleball (regra 1). **O que a pessoa já tem
  aparece sempre**, seja qual for o esporte. Com as flags desligadas não há
  filtro nenhum.
- O convite de outro esporte não leva o nível de pickleball (`level: null`).

**O que segue só no pickleball.** Os esportes não se misturam no ranking, e o
ranking de cada esporte só chega na etapa 7. Até lá, o dia de outro esporte:

- **não é publicado no ranking da plataforma**: o serviço recusa
  (`publishGameDayToRanking`), a seção de publicar vira um aviso
  (`RankingSection`) e a linha "Ranking da plataforma" das regras do dia diz
  "Só o ranking do dia". Sem publicação, nada vai ao rating, ao ranking de
  duplas nem ao DUPR (a escolha do DUPR some das configurações);
- não entra no ranking da casa da arena (`useHouseRanking`), em "Meu
  desempenho" (`getMyGameDayGames`) nem no balanço do jogo
  (`recentPlayService`);
- não tem controle de linhas (as regras julgadas são as do pickleball).

O ranking do DIA, os formatos, a fila, o placar e o telão valem em todo
esporte. Guarda de fonte em `multiEsportes.test.js`: tirar um desses filtros
reprova.

O nível que o sorteio usa num dia de outro esporte está em §5D.

## 5D. O nível do esporte no dia de jogo (etapa 4, segunda parte)

O nível de um esporte **não vale no outro**. Num dia de pickleball nada muda:
a régua unificada 2.0–8.0 de sempre (`docs/13`). Num dia de outro esporte, o
sorteio, os grupos do Play e o convidado avulso usam o nível DAQUELE esporte.

**O número do sorteio.** Os motores de sorteio comparam números. O nível
declarado de um esporte (`sport_levels`, §5B) entra na conta pela posição na
lista do esporte: o nível mais fraco vale 2, o mais forte vale 8, e os do meio
ficam igualmente espaçados (`sportLevelValue`, em `core/domain/sportLevels.js`).
O número só serve para comparar pessoas dentro do mesmo esporte; nunca vira
nível de pickleball, nunca aparece na tela como número e não entra em ranking.

**De onde vem o nível de cada pessoa.** `fetchUnifiedLevelsByParticipant(
participantes, dia)` recebe o DIA. Em dia de pickleball (ou sem o dia) é a
régua unificada. Em dia de outro esporte lê só o perfil público
(`athlete_profiles.sport_levels`, por `sportLevelsOf`) e devolve o nível
declarado naquele esporte. **Quem não declarou fica sem nível**, e nível
desconhecido não barra ninguém: o DUPR, o rating e o nível de pickleball da
pessoa nunca entram. Toda chamada passa o dia (guarda de fonte em
`multiEsportes.test.js`).

**O que o participante guarda (`play_level`).** Zero campo novo; muda o que é
gravado num dia de outro esporte (`declaredLevelFor`):

| Quem | Dia de pickleball | Dia de outro esporte |
|---|---|---|
| Pessoa com conta | o código de nível do cadastro, como sempre | **nada** (`null`): o código é de pickleball. O nível sai do perfil na hora do sorteio |
| Convidado avulso (sem conta) | o número 2.0–8.0 escolhido por quem organiza | o número do nível do esporte escolhido por quem organiza, na lista do esporte |

O mesmo vale para quem entra pelo link de convite do evento
(`functions/eventInvite.js`).

**Trocar o esporte do dia limpa o que era do esporte anterior**
(`updateGameDay`): as faixas de nível e a diferença máxima dos grupos do Play
(`level_min`, `level_max`, `max_level_gap` viram `null`; nome, cor, formação,
quadras e pessoas do grupo ficam) e o `play_level` de cada participante. A
tela avisa antes, embaixo do seletor de esporte. A limpeza dos participantes
é em lote e, se falhar, a troca do esporte não é desfeita.

**A escala de nível do dia** é uma só, `dayLevelScale(dia)`
(`modules/games/domain/dayLevels.js`), e nenhuma tela monta a lista de níveis
por conta própria:

- pickleball: os degraus 2.0 a 8.0 e as diferenças de 0,5 a 2,0, bit a bit
  como antes;
- outro esporte: os níveis do esporte com os nomes dele (categoria, classe,
  rating), e a diferença máxima em "1, 2 ou 3 níveis". O número gravado para
  "N níveis" leva meio degrau de folga (`sportLevelGap`), porque os números
  são arredondados e sem a folga quem está a exatos N níveis seria barrado.

Quem usa a escala: o editor de grupo (`GroupEditor`), os chips e os avisos do
cartão de grupos (`describeGroupRules` e `groupsConfigWarnings` com `scale`:
duas faixas de níveis vizinhos não são buraco; só há aviso quando um nível do
esporte fica sem grupo), o nível do convidado avulso e a linha do participante
no Play, e o diálogo de sugerir duplas (mostra o nome do nível).

**O que não é oferecido num dia de outro esporte**, de propósito: o atalho
"Por nível" (os três grupos prontos têm faixas de pickleball) e a "Sugestão
para a turma de hoje" do planejador (os cortes são de pickleball).

**Limites conhecidos.**

- O dia de jogo que nasce de um **jogo aberto** da arena já era do esporte
  das quadras, mas a vitrine não dizia. Resolvido na terceira parte (§5E).
- O **simples ou duplas** padrão de cada esporte fica para a etapa 5, junto
  com o placar de cada esporte. Hoje toda quadra começa em duplas e quem
  organiza troca, como no pickleball.
- A **data de evento de clube** ainda não pergunta o esporte ao ser criada
  (etapa 8): o dia nasce de pickleball e o esporte troca nas configurações.
- O diálogo de sugerir duplas mostra a SOMA dos níveis de cada dupla como
  número de comparação; num dia de outro esporte esse número não é um nível.

## 5E. O jogo aberto da arena e "Encontrar jogadores" por esporte (etapa 4, terceira parte)

**O jogo aberto diz o esporte.** `arena_open_slots.sport` é a cópia do esporte
do dia de jogo do jogo aberto (opcional; pickleball não grava nada). Leia por
`sportOf(vaga)`.

- O esporte sai das QUADRAS escolhidas, como no dia de jogo da arena
  (`arenaGameDaySports`): todas recebem um só, é ele; recebem mais de um, o
  formulário (`OpenMatchForm`) mostra o `SportPicker` com essas opções; não
  têm esporte em comum, o formulário avisa e não publica.
- Quem grava: `createOpenMatch` (`...sportField(dia.value.sport)`),
  `updateOpenMatch` (`...sportPatch(dia.value.sport)`, sempre) e
  `linkOpenSlotToGameDay`. Editar sem pedir esporte mantém o do dia. Com
  partidas, o esporte não muda mais (mesma trava do formato).
- Trocar o esporte pelas configurações do dia (`updateGameDay({ sport })`)
  espelha na vitrine e **limpa a faixa de nível** dela: o número de um nível
  não quer dizer a mesma coisa em outro esporte.
- Achado desta parte: antes dela, um jogo aberto publicado em quadras de um
  só esporte que não é pickleball já criava o dia de jogo com esse esporte,
  mas a vitrine não dizia e conferia a faixa pelo nível de pickleball. Nada
  foi migrado: a vitrine antiga recebe o esporte na próxima edição.

**A faixa de nível é a do esporte.** `min_level`/`max_level` seguem números
no eixo 2 a 8. Em jogo aberto de outro esporte são os números dos níveis
daquele esporte (`dayLevelScale(vaga)`: os passos do seletor e o nome de cada
número).

- O nível de quem entra é o declarado NAQUELE esporte. Na tela, uma fonte só:
  `useMyLevelFor()` (`modules/rating/hooks/useMyLevelFor.js`) devolve
  `levelFor(doc)`: pickleball usa a régua unificada de sempre; outro esporte,
  `sportLevelValue(esporte, sportLevelsOf(perfil)[esporte])`. Nenhuma tela de
  jogo aberto usa `useMyUnifiedLevel` direto (guarda).
- `slotLevelFit(vaga, nivel, fmt)`, `slotLevelRangeLabel(vaga, fmt)` e
  `slotActionState(vaga, { level, fmt })` aceitam o nível como número ou como
  função da vaga, e `fmt` escreve o nome do nível (`dayLevelScale(vaga).label`).
- O serviço confere de novo ao entrar (`joinOpenSlot`, `nivelDoAtleta`), com
  o nível do esporte lido do banco.
- Nível desconhecido não barra ninguém, como sempre.
- O servidor da fila (`functions/openSlotWaitlist.js`) não mudou: ele não
  confere nível.

**Onde aparece.** O selo do esporte fica ao lado do título da vaga
(`OpenSlotCard`, painel da arena). O filtro por esporte do "Procura-se jogo"
vale também para as vagas das arenas (`OpenSlotsDiscovery sport`).

**"Encontrar jogadores" por esporte.** A tela ganhou o seletor de esporte
(`useSportFilter`, abre no esporte ativo; sem esporte liberado nada aparece e
a tela é a de sempre).

- Pickleball: a tela de sempre, pelo ranking e pela régua 2.0 a 8.0.
- Outro esporte: `SportPlayersFinder` (`v2/components/sports/`) sobre
  `sportPlayers` (`athletes/domain/sportPlayers.js`, puro): quem marcou o
  esporte no perfil público, com o nível declarado nele. "Nível parecido"
  mostra quem está a até um nível do meu (`sportLevelGap(esporte, 1)`) e só
  filtra quando o meu nível é conhecido; "Na minha região" usa a região de
  sempre. A lista sai do diretório de atletas (`useAthletes`), sem consulta
  nova.
- Nada de ranking, rating ou DUPR entra nesta lista (guarda): os esportes não
  se misturam, e o ranking por esporte é da etapa 7.

## 5F. O placar de cada esporte no dia de jogo (etapa 5, primeira parte)

Até a etapa 4 o dia de jogo de outro esporte lançava o placar como no
pickleball: um número de pontos por lado. Agora cada esporte conta do seu
jeito, e a tela fala a língua dele.

**Duas famílias** (`src/core/domain/sportScoring.js`, puro, fora do pacote
inicial):

| Família | Esportes | O número de cada parcial |
|---|---|---|
| Pontos | pickleball, badminton, tênis de mesa, squash | pontos |
| Games e sets | tênis, padel, beach tennis | games vencidos (6-4) |

**Formatos que quem organiza escolhe** (o primeiro de cada linha é o padrão
do DIA DE JOGO, pensado para partida curta com rodízio):

| Esporte | Formatos (id gravado) | Regra do 40 a 40 (id gravado) |
|---|---|---|
| Tênis | 1 set até 6 (`set1`), set curto até 4 (`short4`), pro set até 8 (`pro8`), melhor de 3 sets (`sets3`), melhor de 3 com o 3º em match tie-break de 10 (`sets3_mtb`), por pontos (`points`) | com vantagem (`ad`, padrão) ou sem (`noad`) |
| Padel | os mesmos do tênis | ponto de ouro (`golden`, padrão), com vantagem (`ad`) ou star point (`star`) |
| Beach tennis | os mesmos do tênis | sem vantagem (`noad`), regra única |
| Badminton | 1 game de 21 (`1x21`), melhor de 3 de 21 (`3x21`), 1 game de 15 (`1x15`), melhor de 3 de 15 (`3x15`) | não se aplica |
| Tênis de mesa | melhor de 3 sets de 11 (`3x11`), 1 set (`1x11`), melhor de 5 (`5x11`), melhor de 7 (`7x11`) | não se aplica |
| Squash | melhor de 3 games de 11 (`3x11`), 1 game (`1x11`), melhor de 5 (`5x11`) | não se aplica |

O badminton chama a parcial de "game" e o squash também; tênis de mesa, tênis,
padel e beach tennis chamam de "set". A tela usa o nome do esporte
(`pieceLabel`, `piecesWord`, `unitWord`). **Pickleball não tem formato**:
`scoringFormats(pickleball)` é vazio, nada aparece e nada é gravado.

**Onde mora.** `game_days.scoring = { format, deuce }`, opcional. Ausente vale
o padrão do esporte. Leia SEMPRE por `scoringOf(dia)` (ou, na tela,
`useDayScoring()`): formato que sobrou de outro esporte vale o padrão do
esporte atual. Grava só `updateGameDay({ scoring })`, que normaliza por
`scoringPatch` (só ids do esporte do dia; sem nada válido, `null`). Trocar o
esporte do dia derruba o formato gravado. Os ids de formato e de regra são
gravados: nunca renomeie.

**O jogo é gravado do mesmo jeito** (`games/domain/gameSets.js`, docs/25
§12): com uma parcial, `score_*` é o placar dela; com duas ou mais, `score_*`
são as parciais vencidas, `sets` o placar de cada uma e `points_*` o total (de
pontos ou de games). A única novidade é a marca `mtb: true` no set que foi
match tie-break: ele vale UM game para quem venceu no total (os 10 pontos
dele não são games) e aparece entre colchetes, como no tênis
("6-4 · 3-6 · [10-8]"). O teto de parciais do domínio subiu de 5 para 7
(melhor de 7 do tênis de mesa); a tela para no teto do formato
(`scoringOf(dia).maxSets`, 5 no pickleball como sempre).

**Na tela.**

- `SetScoreEditor` (quadra, telão, correção, criação manual, grade): mostra o
  formato do dia e a unidade, abre o placar em branco já com as parciais que o
  formato pede (duas num melhor de 3), chama cada linha pelo nome do esporte e
  marca o match tie-break na linha decisiva.
- **O placar fora da regra do formato é avisado, nunca barrado**
  (`setIssue`): jogo de dia de jogo é combinado na quadra (tempo curto, set
  encurtado). A tela diz a regra e "Se foi combinado diferente, pode salvar
  assim". O que continua barrado é o de sempre: parcial empatada e parciais
  que não definem vencedor.
- Ranking do dia: "Saldo de games" e "Games sofridos" nos esportes de games.
- Regras do dia (`describeGameDayRules`): linha "Como se conta" com o formato
  e a regra do 40 a 40.
- Configurações do dia, parte "Como se joga": "Como se conta o placar" (e "No
  40 a 40" quando o esporte tem mais de uma regra). Fica editável mesmo com
  partidas lançadas: o formato muda o que a tela espera daqui para frente, e
  os resultados já lançados não mudam.
- As telas recebem o placar do dia por contexto (`DayScoringProvider`, montado
  no `GameDayModule` e no telão). O organizador legado do clube não tem
  provedor e segue com o placar de sempre.

**O que esta parte não fez, de propósito.**

- Torneio e liga com o placar do esporte: etapa 6, sobre este mesmo catálogo
  (lá o padrão é o da partida oficial: melhor de 3 sets no tênis e no padel,
  3º set em match tie-break no beach tennis, melhor de 5 no tênis de mesa e
  no squash).
- Conferir a regra do 40 a 40: ela é informada nas regras do dia, e a
  plataforma não acompanha ponto a ponto.
- Badminton: o padrão do dia segue 21 pontos, como no plano aprovado. A BWF
  aprovou o 3×15 como sistema oficial a partir de 4 de janeiro de 2027; o
  formato já está na lista, e trocar o padrão é mudar uma palavra no catálogo.

## 5G. Simples ou duplas como padrão de cada esporte (etapa 5, segunda parte)

Tênis de mesa e squash são, antes de tudo, jogos de um contra um. Num dia de
jogo desses esportes a partida **começa em simples**; nos outros (e no
pickleball) segue começando em duplas. É só o ponto de partida: "Duplas |
Simples" continua em cada quadra e no sorteio do Americano, em todo esporte.

**Como funciona.**

- O catálogo responde `startsInSingles(id)` (`sports.js`) e o dia de jogo,
  `defaultKindOf(dia)` (`games/domain/gameKind.js`).
- No Play e no Americano aprimorado a quadra já "lembrava" o tipo do último
  jogo dela (`courtKindsFromGames`, docs/25 §11.3). O que mudou é a quadra
  que **ainda não teve jogo**: ela vale o padrão do esporte do dia. Por isso
  a conta leva sempre o dia, `courtKindsFromGames(jogos, quadras, dia)`, e na
  tela `useCourtKinds(jogos, quadras, dia)`. O serviço (`kindForCourt` e as
  duas rodadas) faz a mesma conta com o dia lido do banco: o que a tela
  anuncia é o que o serviço cria.
- No Americano de grade o seletor do sorteio abre no padrão do esporte; no
  jogo montado à mão do Americano aprimorado, sem quadra livre, idem.
- Nada é gravado no dia: o tipo segue morando em cada jogo (`games.kind` e o
  número de atletas por lado). Dia sem esporte gravado é pickleball e segue
  em duplas, bit a bit como antes.
- No simples a dupla vinculada não vale e o ranking do dia é separado por
  tipo, como já era (docs/25 §11).

**O que não mudou, de propósito.** Mexicano e Rei da Quadra seguem só em
duplas (é o que define os dois formatos). O organizador legado do clube não
tem esporte e segue em duplas. O dia de jogo ainda diz "quadra" no tênis de
mesa; a troca da palavra por "mesa" fica para a revisão de textos (etapa 10).

## 5H. A modalidade do torneio com esporte (etapa 6, primeira parte)

No torneio, o esporte é da **modalidade**, não do torneio: o mesmo torneio
pode ter duplas de pickleball e duplas de beach tennis (um aberto de arena,
um evento de clube). Quem não escolhe nada cria uma modalidade de pickleball,
e com as flags desligadas nada aparece nem é gravado.

**Como funciona.**

- **A modalidade** guarda `tournament_modalities.sport` (opcional; pickleball
  não grava). Cria por `...sportField(data.sport)` e edita por
  `sportPatch(...)` (`modalityService.js`). O formulário de "Nova modalidade"
  (`V2TournamentModalitiesTab`) pergunta o esporte no topo com `SportPicker`,
  já no esporte ativo de quem cria (`useNewSportChoice`).
- **O esporte não muda depois de inscritos ou jogos.** `updateModality`
  confere no banco (`modalityInUse`: algum jogo, ou alguma inscrição que não
  esteja cancelada) e recusa dizendo o que fazer (criar outra modalidade).
  Nível, placar e ranking daquela gente são do esporte em que se inscreveram.
  Editar sem trocar o esporte não grava o campo.
- **O que é só do pickleball sai da modalidade de outro esporte**: o formato
  de equipes (`team_config`), a escolha de enviar ao DUPR (`dupr_submit`) e a
  categoria de pickleball adaptado (`adapted_class`). O formulário não os
  oferece e o serviço os zera (`soDoPickleball`), na criação e na troca.
- **Cada jogo leva a CÓPIA do esporte da modalidade**
  (`tournament_matches.sport`, opcional; pickleball não grava). Ela é posta
  nos três lugares em que um jogo nasce: o sorteio (`persistMatches`), o
  avanço da chave e das rodadas (`autoAdvanceBracket`/avanço de fase) e o
  jogo de complemento (`phaseService`). A troca de grupo refaz o jogo
  mantendo a cópia (`KEEP_FIELDS` de `groupSwap.js`), e duplicar o torneio
  copia o esporte da modalidade.
- **Por que a cópia.** Ranking, rating, DUPR e estatísticas leem
  `tournament_matches` aos milhares, sem ler a modalidade. Com a cópia, cada
  soma de pickleball deixa o jogo de outro esporte de fora com uma linha, e
  sem nenhuma leitura a mais.

**O que deixa o jogo de outro esporte de fora** (os esportes não se
misturam, regra de ouro 4; ranking por esporte é a etapa 7):

| Onde | Como |
|---|---|
| Ranking da plataforma (ELO/nacional, 2.0–8.0, duplas) e gamificação do servidor | `normalizeMatches` (`functions/platformRankings.js`) pula o jogo com `sport`; o gatilho `recomputeRankingOnTournamentMatch` nem recalcula |
| Rating antigo por torneio | `functions/ranking.js` |
| Ranking interno do clube | `functions/clubRanking.js` e o gatilho `recomputeClubRankingOnTournamentMatch` |
| Envio automático ao DUPR | `buildCandidates` (`functions/duprSubmissions.js`) |
| Planilha do DUPR | `normalizeExportMatches` (`rating/domain/duprMatchExport.js`) |
| Perfil e Meu desempenho | `buildPlayerStats` (`performance/domain/playerStats.js`) tira a categoria de outro esporte |
| Confronto direto | `getPlayerH2HRecords` |
| Rankings derivados no navegador | `listFinishedEngineMatches` (`ratingService.js`) |
| Ranking da casa da arena | `tournamentHouseEvents` (`arenas/domain/houseRanking.js`) |
| Ranking oficial da federação | o botão de enviar o resultado some (`FederationResultButton`) e `sendFederationResult` recusa |

**O que segue valendo em todo esporte:** inscrição, sorteio, fases, chaves,
horários e quadras, telão, página pública, impressão, pódio, cartão de
campeões, estante de troféus e o histórico de torneios da pessoa. A
modalidade mostra o selo do esporte (`SportBadges`) na lista de modalidades,
na página dela, no resumo do torneio e no histórico; na página pública, na
impressão e nas listas em texto o nome do esporte entra antes do formato
quando não é pickleball.

**O que ainda NÃO existe (próximas partes da etapa 6).** A categoria e os
cabeças do sorteio já são os do esporte (§5I) e o placar também (§5J). O
"Sugerir modalidades" cria só modalidades de pickleball. A liga não tem
esporte. A impressão `rankingCatchUp` conta todo jogo de torneio encerrado,
então um resultado de outro esporte pode custar uma conferência a mais (sem
mudar nenhum número).

## 5I. A categoria e o nível do jogador no esporte da modalidade (etapa 6, segunda parte)

Duas coisas falam de nível numa modalidade de torneio: a **categoria** dela
(`tournament_modalities.skill_level`: para quem ela é) e o **nível de cada
jogador inscrito** (`tournament_registrations.player_a_level`/`player_b_level`:
o que ordena os cabeças e equilibra o sorteio). No pickleball as duas seguem
como sempre. Numa modalidade de outro esporte as duas usam os níveis **daquele
esporte**, com os nomes dele (o catálogo da etapa 3, `sportLevels.js`).

**Por que uma fonte só.** O id `pro` existe na tabela de nivelamento do
pickleball e na lista de vários esportes, e `beginner`/`open` existem nas
faixas oficiais. Uma tela ou conta que lê esses campos pela lista do
pickleball não dá erro: mostra o nome errado e ordena os cabeças pela tabela
errada. Por isso tudo passa por `tournament/domain/modalityLevel.js`.

| Pergunta | Função |
|---|---|
| Com que categoria a modalidade nasce | `defaultModalityLevel(modality)`: pickleball intermediária, outro esporte OPEN |
| O que o seletor de categoria oferece | `modalityLevelOptions(modality, atual)`: pickleball as faixas oficiais; outro esporte os níveis dele mais OPEN |
| Nome da categoria e do termo | `modalityLevelLabel(modality)` ("3ª classe") e `modalityLevelTerm(modality)` ("Classe", "Categoria", "Rating") |
| O que o seletor de nível do jogador oferece | `playerLevelOptions(modality, { gender, current })` |
| Nome, posição e número do nível do jogador | `playerLevelLabel`, `playerLevelRank` (−1 = desconhecido), `playerLevelValue` (régua de 2 a 8, `null` = desconhecido) |
| O par de níveis de uma inscrição para a força | `registrationLevelMeta(modality, reg, { doubles })` |

**Como funciona.**

- **A categoria.** "Nova modalidade" troca a lista ao trocar o esporte e volta
  a categoria para OPEN quando a escolhida não é daquele esporte; o rótulo do
  campo usa o termo do esporte. Toda tela que mostra a categoria usa
  `modalityLevelLabel` (lista de modalidades, página da modalidade, resumo do
  torneio, histórico, jogos do evento). O valor que a modalidade já tem nunca
  sai do seletor.
- **A inscrição leva a cópia do esporte** (`tournament_registrations.sport`,
  opcional; pickleball não grava), posta por `createRegistration` com
  `sportField(sportOf(modality))` e mantida ao duplicar o torneio. É por ela
  que o reivindicar da vaga no login e o servidor sabem de que esporte é o
  nível, sem ler a modalidade. Zero regra nova: a regra de criação da
  inscrição não tem lista fechada de campos.
- **O nível do jogador.** A tela de inscrição e o lápis da inscrição oferecem
  os níveis do esporte da modalidade (`playerLevelOptions`); quem se inscreve
  já vem com o nível que declarou naquele esporte (`declaredLevelIn(perfil,
  modalidade, nívelDePickleball)`, em `sports.js`). O mesmo vale para o atleta
  escolhido pela organização (`platformUserToPlayerFields(conta, modalidade)`),
  para a dupla convidada (`publicProfileToPartnerFields(perfil, modalidade)`),
  para a vaga reivindicada no login (`registrationService`) e para a troca do
  provisório pela conta no servidor (`nivelDoCadastro` em
  `functions/registrationLink.js`). Quem não declarou nível naquele esporte
  fica sem nível: **o de pickleball nunca entra no lugar**.
- **Cabeças e equilíbrio do sorteio.** Em modalidade de outro esporte o
  sorteio não consulta DUPR, rating nem ELO: `loadUnifiedLevels` busca o nível
  declarado no esporte (`fetchSportLevelValues`, espelho público) e, na falta,
  usa o nível gravado na inscrição (`playerLevelValue`). A força do inscrito
  (`combinedStrength`) recebe só o número, nunca o código
  (`registrationLevelMeta`), no sorteio (`drawService`), no avanço de fase
  (`phaseService`) e na prévia e na entrada direta (`registrationToEntrant`
  com `modality`).
- **O aviso de nível** da inscrição compara a categoria com o nível declarado
  naquele esporte (`sportLevelWarning` em `eligibility.js`); categoria OPEN ou
  nível desconhecido de um dos lados não avisa. Segue sendo só aviso.
- **Sugerir duplas** numa modalidade de outro esporte equilibra pelo nível
  declarado nele e não consulta a régua do pickleball.
- **A vaga reservada** (`placeholders.js`) só leva a categoria como nível do
  jogador quando ela é um nível de jogador daquele esporte.

**O que não muda.** Modalidade de pickleball: bit a bit como antes. Nada
antigo é migrado: inscrição sem `sport` é de pickleball.

**O que ainda NÃO existe.** A sugestão de modalidades por esporte e a liga
com esporte (próximas partes da etapa 6). A planilha de inscrições leva o
código do nível como foi gravado.

## 5J. O placar do esporte no torneio (etapa 6, terceira parte)

Até aqui a modalidade de outro esporte era lançada com a regra do pickleball
(11, 15 ou 21 pontos, 2 de diferença): um 6-4 de tênis era recusado. Agora o
placar de cada fase segue o esporte da modalidade, pelo MESMO catálogo do dia
de jogo (`src/core/domain/sportScoring.js`, §5F).

**O formato é da FASE.** Cada fase de uma modalidade de outro esporte tem o
seu formato em `stages[].scoring_override = { format, deuce }` (os mesmos ids
do catálogo; os campos `target_score` e `sets_per_match` do pickleball seguem
no mesmo objeto e não valem para o outro esporte). Sem formato na fase vale o
padrão de TORNEIO do esporte, que é diferente do padrão do dia de jogo:

| Esporte | Padrão do torneio (`tour`) | Padrão do dia de jogo (`day`) |
|---|---|---|
| Tênis | melhor de 3 sets (`sets3`) | 1 set |
| Padel | melhor de 3 sets (`sets3`) | 1 set |
| Beach tennis | melhor de 3 sets, com o 3º em match tie-break de 10 (`sets3_mtb`) | 1 set |
| Badminton | melhor de 3 games de 21 (`3x21`) | 1 game de 21 |
| Tênis de mesa | melhor de 5 sets de 11 (`5x11`) | melhor de 3 |
| Squash | melhor de 5 games de 11 (`5x11`) | melhor de 3 |

Quem organiza troca o formato em cada fase, ao editar a modalidade
(`PhasesEditor`, "Pontuação da fase": seletor "Formato do placar" e, nos
esportes de games com mais de uma regra, "No 40 a 40"). É comum a fase de
grupos ser mais curta que as finais, e por isso a escolha é por fase.

**A fonte é UMA.** `phaseSportScoring(esporte, fase)`
(`tournament/domain/scoring.js`) devolve o placar do esporte na fase (`null`
no pickleball), e `resolveStageScoringConfig(modalidade, torneio, i)`, que já
era o ponto único de onde toda tela e todo serviço tiram a pontuação da fase,
passa a devolver também `sport_scoring` (o objeto do catálogo), com
`sets_per_match` igual ao número de parciais do formato. Três coisas que não
podem regredir:

1. **O formato é lido só da própria fase.** `modality.scoring_override` é uma
   cópia antiga da fase 1 e não vale para as outras; e formato que sobrou de
   outro esporte vale o padrão. Ninguém lê `scoring_override.format` fora de
   `scoring.js` (há guarda).
2. **A regra oficial é AVISADA, nunca imposta**, como no dia de jogo. No
   outro esporte ganha a parcial quem fez mais (`getGameWinner`); só o empate
   é recusado. O que não fecha com o formato (um set de tênis 5-3, um match
   tie-break 7-5) aparece como aviso no lançamento (`gameIssue`), e o
   resultado é gravado. Torneio amador encurta set por chuva e por horário, e
   barrar o lançamento deixaria o jogo sem resultado.
3. **O match tie-break vale UM set e UM game.** A parcial que foi match
   tie-break é gravada com `mtb: true` (`stampGames`, em `recordMatchResult`)
   e conta 1 a 0 em toda soma: saldo do jogo (`getMatchResult`), games a favor
   e contra da classificação, confronto direto, Mexicano e jogo de
   complemento. A soma é UMA, `gamesTotal(jogo.games, lado)`; ninguém soma as
   parciais por conta própria (há guarda). É o procedimento de desempate de
   grupos da USTA e da LTA (§11). A marca fica no jogo: se a fase mudar de
   formato depois, o jogo já lançado segue contando igual.

**A classificação fala a língua do esporte.** Nos esportes de games e sets
(tênis, padel, beach tennis) as colunas são "Sets", "GF" e "GC" (games a
favor e contra), com uma nota embaixo da tabela; no badminton e no squash a
coluna das parciais é "Games" e os pontos seguem "PF" e "PC"; o tênis de mesa
fica com "Sets", "PF" e "PC". Os nomes saem de `standingsWords` e valem na
tabela do aplicativo, na página pública e na impressão; cada fase da
classificação estruturada leva o fato `scoring: { unit, piece }` (ou `null`
no pickleball). Os critérios de desempate são os mesmos de sempre (`docs/26`): no
esporte de games, "saldo" e "pontos a favor" são contados em games.

**No lançamento.** As linhas do diálogo de resultado chamam "Set 1",
"Game 1" ou "Match tie-break" (`pieceLabel`), e o número de linhas é o do
formato. Na linha da fase (página da modalidade, lista de modalidades e
resumo do editor) sai só o formato do esporte: as regras brasileiras e
americanas são do pickleball (`phaseScoringLine`).

**O que não muda.** Modalidade de pickleball: bit a bit como antes
(`sport_scoring` ausente, mesma validação, mesmas colunas). O formato de
equipes continua só do pickleball. Nada antigo é migrado: jogo de outro
esporte lançado antes desta parte (com a regra do pickleball) segue como foi
gravado. O servidor não mudou: os jogos de outro esporte já ficavam fora das
somas do pickleball (§5H).

**O que ainda NÃO existe.** O telão do torneio mostra só o saldo. A sugestão
de modalidades por esporte e a liga com esporte são as próximas partes da
etapa 6.

## 5K. "Sugerir modalidades" por esporte (etapa 6, quarta parte)

O planejador (docs/61 §12, flag `format_planner`) passa a planejar no esporte
que a pessoa escolhe no topo, no evento de clube (`EventPlannerDialog`) e no
torneio avulso (`TournamentPlannerDialog`). O estado mora em UM hook,
`usePlannerGame` (`src/v2/components/planner/usePlannerGame.js`), e o cartão
em `GameEditor` (`PlannerParts.jsx`).

**O esporte.** Vem do esporte ativo (`useNewSportChoice`). Com um esporte só
liberado o cartão não aparece e o planejamento é o de pickleball de sempre,
bit a bit.

**O ritmo de jogo.** As opções são as do esporte (`matchPaces`,
`src/modules/planner/domain/sportPlan.js`): para cada formato de placar do
esporte (`scoringFormats`), a duração média de um jogo, e mais "Outro (minutos)"
(`CUSTOM_PACE`). O id do ritmo é o id do formato de placar; trocar o esporte
volta ao padrão dele (`paceFor`). Ao implementar, o formato escolhido vai
para cada fase da modalidade (`stages[].scoring_override.format`, §5J) e para o
dia de jogo (`game_days.scoring`, §5F) — no pickleball nada muda.

**Os níveis.** No pickleball o planejador separa pelo nível 2.0–8.0 de sempre.
Em outro esporte as faixas são os níveis declarados NAQUELE esporte
(`planBandCount`, `planBandOf`, `planBandText`): no evento, o nível de cada
pessoa vem de `useSportLevels(uids, sport)` (`useMyUnifiedLevel.js`, sobre
`fetchSportLevelValues`, a mesma fonte dos cabeças do torneio, §5I); no torneio
avulso a pessoa conta quantas espera por faixa (`peopleFromCounts(…, { bands })`).
Quem não declarou o nível no esporte não barra ninguém (entra no grupo
menor). A modalidade criada leva a categoria do esporte (`skillLevelOf`, os ids
de `modalityLevelOptions`) e o nível de pickleball nunca entra no lugar.

**Simples ou duplas.** Em outro esporte o cartão tem "Duplas | Simples"
(`GameKindToggle`), e tênis de mesa e squash começam em simples
(`startsInSingles`, §5G). Em simples só entram os formatos de dupla do
planejador com uma pessoa por lado (`evaluateFormat(…, { singles })`, rótulos
de `planFormatLabel`), cada inscrição é de uma pessoa e o dia de jogo é o
Americano aprimorado de simples.

**O que é criado.** `scenarioActions(cenário, { sport, pace })` espalha
`sportField(sport)` na modalidade e no dia de jogo e o placar em cada fase; o
dia de jogo recebe o formato por `updateGameDay({ scoring })` ANTES de entrar
na data do evento (se falhar, o dia é desfeito, `plannerApplyService.js`).
O planejamento guardado (`event_planner`, só pelo servidor) ganhou `sport` e
`singles`, opcionais: o rascunho de pickleball segue igual
(`limparRascunho` em `functions/eventPlanner.js`).

**O que não muda.** Pickleball: mesmos ritmos (11 e 15 pontos), mesmas faixas
de nível, mesmas sugestões (o teste de 300 eventos segue verde). "Sugerir
duplas" e a sugestão de grupos do Play seguem só onde já valiam: o Play e as
duplas usam o nível do esporte do dia (§5D).

## 5L. A liga com esporte (etapa 6, quinta parte)

A liga é um módulo próprio, ao lado do torneio (docs/57), e passa a poder ser
de outro esporte. O esporte é da LIGA inteira: todas as divisões jogam o
mesmo esporte.

**Onde se escolhe.** No assistente de criação (`V2CreateLeague`), no passo do
formato, pelo `SportPicker` sobre `useNewSportChoice` — só com mais de um
esporte liberado; com um só, nada aparece e a liga é de pickleball como
sempre. Trocar o esporte no assistente recomeça as divisões (a régua de nível
de um não vale no outro). O esporte **não muda depois de criada a liga**: não
está na lista de campos que a edição aceita (`camposDaLiga`).

**O que o servidor confere** (`functions/leagues.js`). `leagues.sport` é
opcional e pickleball não grava nada. Outro esporte só entra com a flag dele
ligada (`esporteDaLiga`: `sport_<id>` em `platform_settings/global`, sem
escrever o id); o formato de equipes (MiLP) é recusado ("O formato de equipes
é só do pickleball"); `dupr_submit` é descartado na criação e na edição; e a
regra de nível de cada divisão tem de ser do esporte (`P.ruleKinds(sport)`).

**As divisões.** No pickleball, as regras de sempre (faixa oficial, DUPR,
soma do DUPR). Em outro esporte só duas: aberta ou `sport_level` — uma lista
de níveis do esporte (`rule.levels`, ids de `core/domain/sportLevels.js`, até
20) e `allow_unrated`. A tela (`DivisionFields` com `sport`) pede "De" e "Até"
nos níveis do esporte, do mais fraco ao mais forte, e grava a lista entre os
dois; "Uma divisão por nível do esporte" (`suggestedSportDivisions`) cria uma
divisão por nível, menos no tênis de mesa (níveis demais para uma liga). A
conta da regra é a mesma no aplicativo (`leagueDivisions.js`,
`divisionRuleKinds`) e no servidor (`leaguePolicy.js`), com paridade: cada
atleta da inscrição precisa ter declarado um nível da lista
(`out_of_level`); sem nível declarado, entra só com `allow_unrated`
(`missing_level`). A inscrição guarda o nível declarado (`players[].level`,
lido como `sportLevelsOf`: só vale o de um esporte que a pessoa ainda tem na
lista) e nunca o DUPR (`dupr: null`). A prévia "cabe na divisão" lê o mesmo do
perfil (`playerFromProfile`, `leagueUi.jsx`). O texto da regra sai de
`divisionRuleText(divisão, sport)`: "5ª classe a 3ª classe".

**O que fica de fora das somas do pickleball.** `isLeagueRankingEligible`
(aplicativo e servidor, paridade) devolve falso para liga com esporte: os
jogos dela não entram no ranking, no rating nem no DUPR
(`loadLeagueGames` os pula), e `leagueGamesOfPlayer` não os leva a Meus
jogos nem ao recorde do atleta (os números por esporte são da etapa 7). A
liga de outro esporte segue em tudo o que não soma: agenda ("Próximos"),
Carreira, "Precisa de você" e troféus dos três primeiros de cada divisão.

**O placar.** É o da liga de sempre: até 5 parciais por jogo, quem fez mais
em cada uma ganha a parcial e quem ganhou mais parciais ganha o jogo
(`validateResult`). Serve para sets de tênis e padel (6–4, 7–6) e games de
badminton, squash e tênis de mesa até melhor de 5. O formato de placar por
esporte (§5F/§5J) e o melhor de 7 do tênis de mesa **ainda não** existem na
liga.

**Onde aparece.** O selo do esporte no cartão da liga (`SportBadges` em
`V2Leagues`) e o chip no topo da liga (`V2League`), que aparece mesmo com a
flag desligada (o que está gravado nunca some).

## 5M. O ranking de cada esporte (etapa 7, primeira a quarta partes)

Cada esporte tem um ranking próprio, e os esportes nunca se misturam: o
ranking de pickleball segue o de sempre (nacional, 2.0–8.0, duplas, DUPR), e
o de cada outro esporte é calculado só com os jogos dele.

**O servidor** (`functions/sportRankings.js`, chamado na mesma passada de
`recomputeAllPlatformRankings`). Descobre os esportes que têm jogos
(`esportesDosJogos`: `tournament_matches.sport`, `club_event_games.sport` e
`leagues.sport`) e, para cada um, normaliza só os jogos daquele esporte
(`normalizeMatches(..., sport)`: o filtro é `doEsporte`, e sem `sport` ele é o
de sempre — só os jogos sem esporte), aplica a regra do W.O. do admin e roda o
MESMO motor do ranking nacional (`computeRatings`, estilo Elo) — sem semente
de nível: todo mundo começa igual. O match tie-break conta como UM game no
saldo (`parcial`). Grava `sport_rankings/{esporte}_{uid}` (`idDaLinha`):
`sport`, `uid`, `rating`, `peak_rating`, `games`, `wins`, `losses`,
`points_for/against/balance`, `tournaments`, `position`, o nome e a foto
públicos e `sport_level` (o nível declarado no esporte, do espelho público).
Linha que sobrou de uma passada anterior é apagada (`apagarOrfaos`). Conta
excluída fica fora, como no ranking de pickleball. A liga de outro esporte
entra pelo mesmo `loadLeagueGames` (`bySport`), só nos status que contam; a
contagem de jogos lidos (`lidos`) inclui as ligas de todo esporte, igual à
conferência de atraso (`rankingCatchUp.js`), senão a conferência acharia
diferença a cada vez.

**Os gatilhos.** O jogo de torneio com esporte agora também pede a passada
(`recomputeRankingOnTournamentMatch`), e a liga de outro esporte também conta
em `recomputeRankingOnLeagueChange`. O ranking do clube, o envio ao DUPR e o
ranking oficial de federação seguem pulando o jogo com esporte.

**A regra.** As seis coleções públicas de ranking (`player_ratings`,
`rating_history`, `player_skill_ratings`, `skill_rating_history`,
`doubles_rankings` e `sport_rankings`) são UMA regra só, de leitura
(`match /{c}/{d}` com `c in [...]`): nenhuma escrita é concedida, só o
servidor grava. Eram quatro blocos iguais; juntá-los liberou espaço no teto de
tamanho das regras.

**A tela** (`/ranking`, `V2Ranking`). Com mais de um esporte liberado, o
`SportPicker` "Esporte do ranking" aparece no topo (abre no esporte ativo,
`useSportFilter`). Pickleball mostra a tela de sempre; outro esporte mostra
`SportRankingView` (`useSportRanking(sport)` → `listSportRanking`, consulta de
uma igualdade, `where('sport', '==', …)`, zero índice): posição, nome, cidade,
o nível declarado com o nome do esporte (`sportLevelTerm`), jogos, V–D, saldo
e rating, busca por nome, cidade ou estado, "Como funciona este ranking?",
carregando, vazio e erro com "Tentar de novo" (falha nunca vira "ainda não há
jogos"). Com as flags desligadas nada muda: sem seletor, a tela é a de sempre.

**O dia de jogo** (terceira parte). Quem organiza publica o dia de outro
esporte como publica o de pickleball ("Resultados no ranking", que diz que o
ranking é o do esporte, separado do pickleball, sem DUPR nem ranking do
clube). O espelho em `club_event_games` leva a cópia do esporte
(`buildGameDayMatch`: `...sportField(sportOf(gameDay))`), e é por ela que tudo
o que soma para o pickleball pula o jogo: no servidor `normalizeMatches` (o
filtro `doEsporte`), `duprSubmissions` e o ranking do clube
(`normalizeClubEventGame`); no aplicativo `listFinishedEngineMatches`,
`normalizeFinishedGames`, a planilha do DUPR e `listPublishedGameDayGamesFor`
(perfil, "Meu desempenho" e confronto direto). O esporte do dia publicado
continua sem poder ser trocado. A gamificação conta o jogo em todo esporte
(XP é um só por pessoa).

**Os números da pessoa** (quarta parte). O perfil público e "Meu
desempenho" ganham o bloco "Outros esportes" (`SportStatsCard`,
`src/v2/components/rating/`): uma linha por esporte em que a pessoa jogou,
com a posição, o rating, os jogos e as vitórias do ranking daquele esporte
(`listSportRankingsOf(uid)` / `useSportRankingsOf`, consulta `uid ==`, uma
igualdade). Os números de cima seguem só de pickleball, e o bloco diz isso.
Ele só consulta com algum esporte liberado ou com a pessoa tendo marcado
outro esporte no perfil (flags desligadas e só pickleball: nada muda), não
aparece sem linha e diz quando a consulta falha. O troféu e o cartão de
campeão de uma categoria de outro esporte dizem o esporte na frente
("Tênis · Simples", `withSportLabel` em `trophies/domain/trophies.js`, usado
pela estante e pelo pódio); pickleball fica como sempre.

**O que fica de pickleball, de propósito.** O confronto direto, o ranking da
casa da arena e as curvas de rating seguem só de pickleball: o confronto
direto por esporte e o ranking da casa por esporte ficam para quando houver
pedido (os jogos já levam o esporte, então nada precisa ser regravado).

## 5N. Professor, clube e federação com esporte (etapa 8)

**Professor.** O professor diz os esportes que ensina no cadastro
("Esportes que ensina", `coaches.sports`, gravado por `sportsPatch`: só
pickleball não grava nada e apaga a lista antiga). A lista de professores
ganha o filtro "Filtrar por esporte" (`useSportFilter` + `coachTeaches`), o
cartão e o perfil mostram os esportes (`SportBadges`). O pedido de aula
pergunta o esporte só quando o professor ensina mais de um
(`useSportChoice(sportsOf(coach))`), e a aula guarda `coach_lessons.sport`
(`sportField` em `normalizeLesson`); a agenda do professor e as aulas do
aluno mostram o esporte da aula. Clínica e pacote também guardam o esporte
(`coach_clinics.sport`, `coach_packages.sport`, escolha "Esporte da
clínica"/"Esporte do pacote"). Nenhuma regra mudou: a regra do professor
e a do pedido de aula já aceitavam campos novos.

**Clube.** O clube diz os esportes que joga ("Esportes do clube" na Central
→ Dados, `clubs.sports`, gravado por `sportsPatch` em `updateClub`). A lista
de clubes filtra por esporte e o cartão e a página do clube mostram os
esportes. O evento e o dia de jogo do clube já escolhem o esporte no próprio
dia de jogo (§5C), então nada mudou neles.

**Federação.** A federação é de UM esporte (`federations.sport`, opcional;
sem ele é pickleball). Ele é escolhido no pedido de abertura ("Esporte da
federação", só aparece com algum esporte liberado) e depois não muda: está
em `fedLocked()` na regra, e só a plataforma o altera. O selo da federação
mostra o esporte. O ranking oficial é do esporte DELA: o botão "Enviar ao
ranking" só aparece na categoria do mesmo esporte (`FederationResultButton`),
o envio recusa a de outro esporte (`sendFederationResult`) e o servidor
confere de novo, lendo o esporte da modalidade (`mesmoEsporte` em
`functions/federationRanking.js`: categoria de outro esporte não lança
ponto). A rede nacional também é de um esporte: a federação só se filia à
confederação do mesmo esporte (`canOpenLink`, cliente e servidor com
paridade), então o ranking nacional nunca soma esportes diferentes.

## 5O. Mercado, divulgação, busca, início e métricas (etapa 9)

**Mercado.** O anúncio diz para quais esportes serve ("Para quais esportes"
no editor, `market_listings.sports`, gravado por `sportsPatch` em
`validateListingInput`; só pickleball apaga a lista antiga com
`deleteField`). Sem lista o anúncio é de pickleball (`sportsOf`). A busca
ganha o filtro "Esporte" (`filters.sport`, na URL `?esporte=`; `todos` ou
valor inválido = sem filtro, `esporteDaBusca`) com a contagem de cada
esporte, e a cópia da busca no servidor (`functions/marketSearch.js`) faz a
mesma conta, então as buscas salvas e o aviso "preço baixou" seguem iguais
(paridade em `marketSearch.parity.test.js`). A vitrine abre no esporte ativo
da pessoa (`useSportFilter`) e diz "Mostrando os produtos de X", com "Ver de
todos os esportes" (grava `esporte=todos`). A página do anúncio mostra os
esportes (`SportBadges`).

**Divulgação.** A campanha da plataforma e o aviso em massa do admin ganham
o público "Por esporte" (`PROMO_AUDIENCE.SPORT`, `audience_detail.sport`):
quem marcou o esporte no perfil (quem nunca escolheu conta como pickleball).
A opção só aparece com algum esporte liberado (`audiencesFor(emissor, {
multi })`); a contagem antes de enviar é a de sempre (`platformRecipients`).
Cupom e banner continuam por região: o desconto não é de um esporte.

**Busca geral.** A busca do cabeçalho acha atleta, arena e clube também pelo
nome do esporte ("tênis") e mostra os esportes que não são pickleball no
subtítulo (`globalSearch.js`).

**Início.** O card "Ranking" mostra o ranking do esporte ATIVO: fora do
pickleball, a posição, o rating e os jogos da pessoa no `sport_rankings`
daquele esporte (`useSportRankingsOf`), com "Você ainda não tem jogos de X
que contam no ranking" só quando a consulta respondeu.

**Métricas do admin.** Painel admin → Visão geral ganha "Por esporte"
(`AdminSportMetrics`, `sportMetricsService.js`): para cada esporte liberado
além do pickleball, quantas pessoas, arenas, clubes, professores, anúncios,
modalidades de torneio, dias de jogo e ligas o têm. São contagens do servidor
(`getCountFromServer`) com igualdade ou `array-contains`, sem índice novo;
contagem que falhou aparece como "—", nunca zero.

## 5P. Textos, ajuda e documentos legais (etapa 10)

**Documentos legais.** Termos de Uso, Política de Privacidade, Riscos e
responsabilidade, Política de uso, Termos do Mercado e Termos do professor
falam da comunidade dos esportes de raquete, não só do pickleball, e a
privacidade cita os esportes e o nível declarado em cada um. A vigência foi
para 2026-12-16, sem trocar a `version` (ninguém é parado para aceitar de
novo); as traduções de cortesia foram refeitas. Detalhe em
`docs/20-SEGURANCA-E-PRIVACIDADE/07-DOCUMENTOS-LEGAIS.md` §4.1.

**Textos gerais.** O que vale para todo esporte deixou de dizer
"pickleball": a vitrine e o carrinho do Mercado ("Tudo para jogar"), o item
Mercado do menu, a lista de professores, o convite de evento, a página das
federações e o pedido de abertura, o grupo "Se você trabalha com o esporte"
dos cards do início, o cartão de campeões ("um dia inteiro de jogo"), o
torneio sem descrição ("Torneio") e a descrição da página pública da
federação, que diz o esporte DELA. Ficam com "pickleball" de propósito o que
é do pickleball: regras, história, conduta, nivelamento, DUPR, Centro de
Treino, pickleball adaptado, o avatar, a experiência no pickleball do
cadastro, o desempate da USA Pickleball e o texto de divulgação do site e do
convite de indicação (a marca segue PickleRush e o pickleball em primeiro,
decisão do dono). A descrição do site (`index.html`, manifesto) segue a de
pickleball até o primeiro esporte ser liberado.

**Ajuda.** O artigo "Esportes que você joga e o nível em cada um" conta o
bloco "Outros esportes", o ranking do esporte ativo no início e o filtro por
esporte de professores, clubes e Mercado; o artigo do Mercado chama a vitrine
de "produtos esportivos". Os tutoriais e as dicas dos formatos (Play,
Americano, torneio) valem para todo esporte, e os de pickleball (golpes,
regras) seguem só dele.

## 6. As peças de tela (`src/v2/components/sports/`)

| Peça | Uso |
|---|---|
| `SportPicker` | escolher esportes: vários (`multiple`, padrão) ou um só, com a opção "todos" (`allLabel`) e, com `mine`, só os esportes da pessoa mais "Mais esportes". Não desenha nada com menos de duas opções. Com `options`, a lista vem da coisa (os esportes que a quadra ou a arena recebe), não das flags: é assim na reserva |
| `SportBadges` | os esportes de uma coisa, como selos. Não desenha nada quando a tela não precisa falar de esporte (`shows`) |

| `SportsFields` | os esportes de uma PESSOA e o nível em cada um (cadastro e perfil); controlado, não grava nada |
| `AthleteSports` | os esportes de uma pessoa com o nível, como selos (perfil público, Minha área, lista de atletas, admin) |
| `ActiveSportSwitcher` | o seletor do esporte ativo (cabeçalho e gaveta do celular) |
| `SportPlayersFinder` | "Encontrar jogadores" num esporte que não é pickleball (§5E) |

As duas primeiras moram em `SportChips.jsx`. Toda tela que escolher ou mostrar
esporte usa estas peças. Nunca escreva outra lista de esportes numa tela.

**Revisão de usabilidade (2026-12-16).** Com os sete esportes ligados, cada
filtro de lista eram quatro linhas de botões no celular antes da lista. Desde
então o filtro de UMA escolha das listas (arenas, vagas, professores, clubes,
atletas, encontrar jogadores, ranking) recebe `mine`, o terceiro valor de
`useSportFilter()` (os esportes da pessoa): mostra "Todos", os esportes dela e o
escolhido, mais "Mais esportes (N)", que abre o resto (`compactSportChoices`;
esconder um só não vale o toque, e quem nunca marcou esporte vê o pickleball).
Os seletores de formulário (`multiple`) seguem mostrando todos. No perfil, o
cartão "Esportes que você joga" fica logo depois da identidade, e quem não
joga pickleball não vê o DUPR nem o nivelamento, que são dele — a não ser que
já tenha algo gravado ali (a experiência vira "no seu esporte", como no
cadastro). No "Jogar" do início, quem joga mais de um esporte vê o esporte de
cada jogo na linha.

## 7. As etapas

| # | Etapa | Situação |
|---|---|---|
| 1 | Fundação (catálogo, flags) e quadras | **publicada** (§2 a §6) |
| 2 | Reserva por esporte | **publicada** (§5A) |
| 3 | Atleta: esportes que joga, nível por esporte e esporte ativo | **publicada** (§5B) |
| 4 | Jogar no dia a dia (dia de jogo, jogo aberto, convites) | **publicada** em três partes: dia de jogo e convite com esporte (§5C), o nível do esporte no sorteio e nos grupos do Play (§5D) e o jogo aberto da arena e "Encontrar jogadores" por esporte (§5E) |
| 5 | Placar de cada esporte (games e sets) | **publicada** em duas partes: o placar do dia de jogo por esporte (§5F) e simples ou duplas como padrão de cada esporte (§5G) |
| 6 | Torneio e liga | **publicada** em cinco partes: a modalidade do torneio com esporte (§5H), a categoria e o nível do jogador no esporte (§5I), o placar do esporte no torneio (§5J), a sugestão de modalidades por esporte (§5K) e a liga com esporte (§5L). Fica para depois: o formato de placar por esporte na liga |
| 7 | Ranking e desempenho por esporte | publicada: o ranking de cada esporte com os jogos de torneio, de liga e de dia de jogo publicado, o bloco "Outros esportes" no perfil e em "Meu desempenho" e o esporte no troféu (§5M). Confronto direto e ranking da casa seguem só de pickleball |
| 8 | Professor, clube e federação | publicada: o professor com os esportes que ensina e o filtro da lista, a aula, a clínica e o pacote com esporte, o clube com esportes e o filtro da lista, e a federação de um esporte, com o ranking oficial e a rede nacional só dele (§5N) |
| 9 | Lojas, divulgação e busca | publicada: o anúncio do Mercado com esportes e o filtro da busca, a campanha e o aviso em massa "Por esporte", a busca geral pelo nome do esporte, o ranking do esporte ativo no início e as métricas "Por esporte" no painel do admin (§5O) |
| 10 | Textos, ajuda e documentos legais | publicada: documentos legais para os esportes de raquete (sem novo aceite), textos gerais sem "pickleball" onde valem para todo esporte e a ajuda dos esportes atualizada (§5P) |
| 11 | Revisão geral | publicada: varredura do que ainda supõe pickleball (os guardas de soma, ranking e nível seguem travando), exclusão de conta com o ranking de cada esporte, exportação conferida e teste de navegador com o ranking de um esporte de cada família (§9) |

**O que ainda é só de pickleball, mesmo com uma flag de esporte ligada:** a
o formato de equipes do torneio (a modalidade já diz o esporte, a categoria
é a dele, o placar também e a sugestão de modalidades planeja nele, §5H a
§5K), o formato de equipes da liga (§5L), o confronto direto e o ranking da
casa da arena (§5M), o cupom e o banner (que são por região, §5O) e a descrição do site (§5P). Ligar uma flag hoje
serve para as arenas marcarem as quadras e receberem reservas do esporte,
para cada pessoa dizer que joga o esporte e em que nível, e para criar dias
de jogo, jogos abertos e convites do esporte, com o sorteio, os grupos do
Play e a faixa do jogo aberto no nível do esporte, e para achar quem joga o
esporte em "Encontrar jogadores", com o placar do dia de jogo contado como
o esporte conta (§5F). A lista de espera de horário
(`booking_waitlist`) e as métricas da arena ainda não separam por esporte.

## 8. Dados

| Onde | Campo | Tipo | Observação |
|---|---|---|---|
| `arena_courts/{id}` | `sports` | lista de ids | opcional; ausente = pickleball |
| `arena_courts/{id}` | `surface_type` | texto | três valores novos: `sand`, `clay`, `synthetic_grass` |
| `arenas/{id}` | `sports` | lista de ids | opcional; cópia derivada das quadras; ausente = pickleball |
| `arena_bookings/{id}` | `sport` | id | opcional (etapa 2); ausente = pickleball; só é gravado quando a quadra não é só de pickleball |
| `users/{uid}` | `sports` | lista de ids | opcional (etapa 3); ausente = pickleball |
| `users/{uid}` | `sport_levels` | mapa esporte → id do nível | opcional (etapa 3); leia por `sportLevelsOf` |
| `athlete_profiles/{uid}` | `sports`, `sport_levels` | como em `users` | opcional (etapa 3); só quando a pessoa escolheu esportes |
| `game_days/{id}` | `sport` | id | opcional (etapa 4); ausente ou `null` = pickleball; pickleball nunca é gravado |
| `open_games/{id}` | `sport` | id | opcional (etapa 4); como no dia de jogo. O convite de um dia de jogo copia o do dia |
| `game_days/{id}` | `scoring` | `{ format, deuce }` | opcional (etapa 5, §5F); ids do catálogo de placar; ausente = padrão do esporte; pickleball nunca grava; leia por `scoringOf` |
| `game_days/{id}/games/{id}` | `sets[].mtb` | booleano | opcional (etapa 5); marca o set que foi match tie-break (vale um game no total) |
| `tournament_modalities/{id}` | `sport` | id | opcional (etapa 6, §5H); ausente ou `null` = pickleball; pickleball nunca é gravado; não muda com inscritos ou jogos |
| `tournament_matches/{id}` | `sport` | id | opcional (etapa 6, §5H); cópia do esporte da modalidade, posta quando o jogo nasce; pickleball nunca é gravado |
| `tournament_registrations/{id}` | `sport` | id | opcional (etapa 6, §5I); cópia do esporte da modalidade, posta quando a inscrição nasce; diz de que esporte é `player_*_level`; pickleball nunca é gravado |
| `tournament_modalities/{id}` | `stages[].scoring_override.format`, `.deuce` | ids | opcional (etapa 6, §5J); o formato do placar do esporte na fase; ausente = padrão de torneio do esporte; leia por `phaseSportScoring`/`resolveStageScoringConfig` |
| `event_planner/{id}` | `sport`, `singles` | id, booleano | opcionais (etapa 6, §5K); o esporte e o jogo de simples do planejamento; só o servidor grava; ausentes = pickleball em duplas |
| `leagues/{id}` | `sport` | id | opcional (etapa 6, §5L); o esporte da liga inteira; só o servidor grava, conferindo a flag; não muda depois de criada; pickleball nunca é gravado |
| `leagues/{id}` | `divisions[].rule` `{ kind: 'sport_level', levels, allow_unrated }` | ids, booleano | opcional (etapa 6, §5L); só em liga de outro esporte; os níveis do esporte que a divisão aceita |
| `leagues/{id}` | `entries[].players[].level` | id | opcional (etapa 6, §5L); o nível declarado no esporte da liga, no lugar de `dupr` |
| `sport_rankings/{esporte}_{uid}` | coleção nova | documento | etapa 7, §5M; o ranking de cada esporte que não é pickleball; só o servidor grava, leitura pública; refeito a cada passada do ranking |
| `club_event_games/{id}` | `sport` | id | opcional (etapa 7, §5M); cópia do esporte do dia de jogo no espelho publicado; pickleball nunca é gravado |
| `coaches/{uid}` | `sports` | lista de ids | opcional (etapa 8, §5N); os esportes que o professor ensina; só pickleball não grava nada |
| `coach_lessons/{id}`, `coach_clinics/{id}`, `coach_packages/{id}` | `sport` | id | opcional (etapa 8, §5N); o esporte da aula, da clínica e do pacote; pickleball nunca é gravado |
| `clubs/{id}` | `sports` | lista de ids | opcional (etapa 8, §5N); os esportes do clube; só pickleball não grava nada |
| `federations/{id}` | `sport` | id | opcional (etapa 8, §5N); o esporte da federação, escolhido no pedido; em `fedLocked()`; pickleball nunca é gravado |
| `market_listings/{id}` | `sports` | lista de ids | opcional (etapa 9, §5O); os esportes do anúncio; só pickleball não grava nada |
| `promo_campaigns/{id}` | `audience_detail.sport` | id | opcional (etapa 9, §5O); o esporte do público "Por esporte" (`audience: 'esporte'`) |
| `tournament_matches/{id}` | `games[].mtb` | booleano | opcional (etapa 6, §5J); marca a parcial que foi match tie-break (vale um set e um game nas somas) |
| `arena_open_slots/{id}` | `sport` | id | opcional (etapa 4, §5E); cópia do esporte do dia de jogo do jogo aberto; pickleball nunca é gravado |
| `arena_open_slots/{id}` | `min_level`, `max_level` | número | campos que já existiam. Em jogo aberto de outro esporte guardam os números dos níveis do esporte (§5E) |
| `game_days/{id}/participants/{id}` | `play_level` | texto ou número | campo que já existia. Em dia de outro esporte (§5D): `null` para quem tem conta; para o convidado avulso, o número do nível do esporte |
| `game_days/{id}` | `play_groups[].level_min`, `level_max`, `max_level_gap` | número | campos que já existiam. Em dia de outro esporte guardam os números dos níveis do esporte (§5D) |

Uma coleção nova (`sport_rankings`, etapa 7) e nenhum índice nem Cloud
Function nova (a `eventInvite` só deixou de gravar o nível de pickleball em dia
de outro esporte; na etapa 6 as funções de ranking, do ranking do clube e do
envio ao DUPR passaram a pular o jogo de torneio com `sport`; na etapa 7 a
passada do ranking ganhou o ranking de cada esporte). A regra das coleções de
ranking virou uma só, de leitura, que inclui a nova (§5M). Nada do que existia
foi migrado.

## 9. Guardas e testes

- `src/core/guards/multiEsportes.test.js`: nenhum arquivo fora do catálogo
  escreve o id de um esporte; ninguém escreve `.sport ||` / `.sports ??` nem
  compara `.sport === '…'` (a leitura é `sportOf`/`sportsOf`); o grupo
  "Esportes" do painel tem exatamente as flags do catálogo; toda flag
  `sport_*` é de um esporte do catálogo.
- `src/core/domain/sports.test.js`: as regras 1 a 3.
- `src/modules/arenas/domain/court.test.js`: esportes e pisos da quadra, a
  cópia da arena.
- `src/v2/components/arenas/V2CourtsTab.runtime.test.jsx`: com as flags
  desligadas o formulário é o de antes e não grava `sports`; com uma ligada o
  seletor aparece e grava; sem esporte marcado não salva; esporte gravado
  aparece mesmo com a flag desligada.
- `tests/rules/multiEsportes.rules.test.js` (emulador): quem gere a arena,
  dono ou não, grava `sports` na quadra e na arena com as regras de hoje; o
  atleta não. É a prova de que a etapa 1 não precisou de regra nova. Etapa 2:
  o atleta pede e o gestor lança a reserva com `sport`, e dizer o esporte não
  abre o que a regra fecha (o atleta segue sem confirmar a própria reserva).
  Etapa 3: a pessoa grava `sports` e `sport_levels` no próprio cadastro e no
  espelho, ninguém grava os de outra pessoa, e dizer os esportes não abre
  campo de poder.
- `src/modules/arenas/domain/bookingSport.test.js`: o que a reserva grava em
  cada tipo de quadra, e os quatro criadores de reserva passando pela regra.
- `src/v2/components/arenas/bookingCalendarOccupancy.runtime.test.jsx`: arena
  de um esporte só não mostra o seletor; com dois, a ocupação do calendário é
  só a das quadras do esporte escolhido.
- Etapa 3: `src/core/domain/sportLevels.test.js` (os ids de nível de cada
  esporte, congelados; rótulos; `sportLevelsOf`),
  `src/core/lib/profileValidation.test.js` (o que o cadastro exige de quem
  joga cada esporte), `publicProfile.test.js` (o espelho só leva esportes de
  quem escolheu), `V2OnboardingWizard.runtime.test.jsx` (flags desligadas:
  nada é perguntado nem gravado; quem não joga pickleball pula o nível de
  pickleball) e `src/v2/components/sports/esportesDoAtleta.runtime.test.jsx`
  (o cartão do perfil, o seletor do esporte ativo e o filtro das listas). No
  guarda `multiEsportes.test.js`: `.sport_levels` só por `sportLevelsOf`, e o
  catálogo de níveis fora do pacote inicial.
- Etapa 4: `src/modules/games/domain/gameDaySport.test.js` (pickleball não
  grava nada; o esporte do dia da arena sai das quadras; o "Jogar" carrega e
  filtra o esporte; a linha do ranking), `gameDaySettings.runtime.test.jsx`
  (sem esporte liberado nada aparece nas três origens; trocar grava; o gravado
  aparece com a flag desligada; com partidas trava; na arena as opções vêm das
  quadras), o guarda `multiEsportes.test.js` (tudo o que soma jogos de dia de
  jogo segue só do pickleball; o dia e o convite gravam por
  `sportField`/`sportPatch`) e o emulador (quem cria grava e troca o esporte
  do dia e do convite; quem só participa não).
- Etapa 4, segunda parte: `sportLevels.test.js` (o mais fraco vale 2 e o
  mais forte 8 em todo esporte; "até N níveis" deixa passar N e barra N+1),
  `modules/games/domain/dayLevels.test.js` (a escala de pickleball é a de
  antes; a do esporte, os chips e os avisos de faixa),
  `gameDayService.sportLevels.test.js` (o que o participante guarda; trocar o
  esporte limpa grupos e participantes), o guarda `multiEsportes.test.js`
  (todo sorteio passa o dia; nenhuma tela monta a lista de níveis por conta
  própria),
  `unifiedLevelService.sport.test.js` (o nível sai do esporte do dia, nunca do
  pickleball), `playGroups.runtime.test.jsx` (o cartão e o editor de grupos
  num dia de outro esporte) e `functions/eventInvite.test.js` (a entrada pelo
  link).
- Etapa 4, terceira parte: `arenas/domain/openMatch.test.js` (a faixa com o
  nível como função e o nome do nível do esporte),
  `openMatchService.linked.test.js` (a vitrine e o dia nascem com o esporte e
  o pickleball não grava nada; a peneira usa o nível do esporte; editar sem
  pedir não troca; com partidas trava; trocar pelo dia espelha e limpa a
  faixa), `openMatchGameDay.runtime.test.jsx` (o formulário e os cartões num
  jogo aberto de outro esporte), `playDiscovery.test.js`,
  `athletes/domain/sportPlayers.test.js`,
  `v2/pages/findPlayersPorEsporte.runtime.test.jsx` e o guarda
  `multiEsportes.test.js` (as telas de jogo aberto não usam o nível de
  pickleball direto; o serviço grava por `sportField`/`sportPatch`; a lista
  de jogadores por esporte não lê ranking).
- Etapa 5, primeira parte: `core/domain/sportScoring.test.js` (o catálogo,
  os padrões, formato de outro esporte, `scoringPatch` e os avisos de cada
  regra: set até 6, set curto, pro set, match tie-break, pontos com e sem
  teto), `gameSets.test.js` (o match tie-break vale um game),
  `setScoreEditor.runtime.test.jsx` (a tela em cada esporte),
  `gameDaySettings.runtime.test.jsx` (a escolha do formato),
  `gameDayRules.test.js`, `gameDayService.sportLevels.test.js` (o serviço
  normaliza e derruba o formato na troca de esporte) e o guarda
  `multiEsportes.test.js` (nenhuma tela do dia lê `.scoring` direto; módulo e
  telão montam o provedor).
- Etapa 5, segunda parte: `gameKind.test.js` (o padrão de cada esporte; dia
  sem esporte segue em duplas), `gameDayService.singles.test.js` (a próxima
  partida e a rodada de um dia de tênis de mesa nascem em simples; a escolha
  da tela vence) e o guarda `multiEsportes.test.js` (toda chamada de
  `courtKindsFromGames`/`useCourtKinds` leva o dia).
- Etapa 6, primeira parte: `modalityService.sport.test.js` (pickleball não
  grava; outro esporte tira equipes, DUPR e adaptado; não troca com inscrito
  ou jogo), `matchService.test.js` (o jogo novo leva a cópia),
  `groupSwap.test.js` e `duplication.test.js` (a cópia segue),
  `functions/platformRankings.test.js` e `functions/duprSubmissions.test.js`
  (o servidor pula o jogo), `playerStats.test.js`, `duprMatchExport.test.js`
  e `houseRanking.test.js` (o aplicativo também) e o guarda
  `multiEsportes.test.js` (todo criador de jogo espalha o esporte; toda soma
  de pickleball tem o filtro).
- Etapa 6, segunda parte: `modalityLevel.test.js` (a categoria e o nível do
  jogador em cada esporte; o `pro` de um esporte não é lido pela tabela do
  outro; a força do inscrito, o aviso de nível, o cadastro que vira inscrição
  e a cópia na duplicação), `functions/registrationLink.test.js` (o servidor
  leva o nível daquele esporte e ignora o esporte que a pessoa largou) e o
  guarda `multiEsportes.test.js` (nenhuma tela de torneio usa a lista de
  pickleball; a força sai de `registrationLevelMeta`; a inscrição leva a
  cópia).
- Etapa 6, terceira parte: `scoring.sport.test.js` (o pickleball não muda; o
  padrão de torneio de cada esporte; o formato é da fase e a cópia antiga na
  modalidade não vale; ganha a parcial quem fez mais e o fora do formato é
  aviso; o match tie-break vale um set e um game no jogo e na classificação;
  as colunas de cada esporte), `sportScoring.test.js` (a base `tour`) e o
  guarda `multiEsportes.test.js` (ninguém soma parciais fora de `gamesTotal`;
  o formato da fase só por `phaseSportScoring`; o resultado é gravado com a
  marca; as três tabelas usam `standingsWords`).
- Etapa 6, quarta parte: `sportPlan.test.js` (ritmos e faixas de cada
  esporte, o pickleball igual, simples só com formatos de uma pessoa por lado,
  modalidade e dia de jogo criados com o esporte e o placar),
  `TournamentPlannerDialog.runtime.test.jsx` e
  `EventPlannerDialog.runtime.test.jsx` (o cartão só com mais de um esporte;
  níveis do esporte no lugar do DUPR), `plannerApplyService.test.js` (o placar
  do dia antes da data; falhou, o dia é desfeito) e `eventPlanner.test.js` do
  servidor (o rascunho guarda `sport`/`singles` e recusa id inválido).
- Etapa 6, quinta parte: `functions/leagues.test.js` ("liga de outro
  esporte": flag, `sport` gravado, `dupr_submit` apagado, equipes e regra de
  DUPR recusadas, inscrição pelo nível declarado e o esporte que não muda),
  `leaguePolicy.parity.test.js` (a regra `sport_level` nos dois lados),
  `leagueRanking.test.js` e `leagueRankingGames.test.js` (a liga de outro
  esporte fora do ranking e dos números do atleta).
- Etapa 7, quarta parte: `SportStatsCard.runtime.test.jsx` (flags desligadas
  e só pickleball não consulta; uma linha por esporte; quem marcou outro
  esporte consulta; falha é dita) e `trophies.test.js` (o troféu de outro
  esporte diz o esporte).
- Etapa 7, terceira parte: `gameDayRanking.test.js` (o espelho leva a cópia
  do esporte; pickleball não grava nada), `gameDaySport.test.js` (o dia de
  outro esporte também diz "Só depois de publicado") e o guarda
  `multiEsportes.test.js` (cada leitor do espelho que soma para o pickleball
  pula o jogo com esporte, nos dois lados).
- Etapa 7, primeira e segunda partes: `functions/sportRankings.test.js`
  (esportes achados nos jogos, ordem e nível das linhas, conta excluída fora),
  `platformRankings.test.js` (com `sport`, só os jogos daquele esporte; o match
  tie-break vale um game; a passada de pickleball ignora o jogo com esporte),
  `tests/rules/misc.rules.test.js` (`sport_rankings` legível por todos e
  recusada para escrita, até do admin), o guarda de `diaDeJogoUniforme.test.js`
  (a regra única das coleções de ranking não concede escrita e nenhuma ganha
  bloco próprio) e `SportRankingView.runtime.test.jsx` (ordem do servidor,
  nível do esporte, "(você)" e falha que não vira vazio).
- `tests/e2e/esportes.spec.js` (navegador de verdade, `@emuladores`): o gestor
  marca o esporte da quadra, a arena entra no filtro da lista e, com a flag
  desligada de novo, o esporte sai do filtro e o gravado continua na página
  (computador e celular rodam juntos sobre o mesmo documento de flags, então
  cada um usa um esporte só seu); e o atleta, que não gere a arena, escolhe o
  esporte, vê o horário tomado sem o nome de quem reservou, pede o seguinte e
  encontra a reserva com o esporte em Minhas reservas. O mesmo arquivo cobre o
  nível do esporte no perfil (tênis), o esporte do dia de jogo e, desde a
  etapa 11, o ranking de um esporte de cada família (padel, de games; squash,
  de pontos) lido por uma conta que não é admin.
- Etapa 9: `search.test.js` e `functions/marketSearch.parity.test.js` (filtro
  `?esporte=` igual nos dois lados), `promo.test.js` (público "Por esporte" e
  `audiencesFor`) e `globalSearch.test.js` (busca pelo nome do esporte).
- Etapa 11: `functions/accountDeletion.test.js` (a linha de `sport_rankings`
  sai na exclusão de conta). A exportação já leva `users.sports`,
  `users.sport_levels` e o `sport` das aulas, inscrições e reservas; o ranking
  de cada esporte é dado público derivado e, como o ranking de pickleball, não
  entra no arquivo.

## 10. Ajuda

Artigo "Esportes de cada quadra" (parte Arena da Central de Ajuda), que
aparece com qualquer uma das flags de esporte ligada. Desde a etapa 2 ele
também explica a reserva por esporte. Etapa 3: artigo "Esportes que você joga
e o nível em cada um" (parte Começar aqui, mesmas flags), sugerido em "Ajuda
para esta tela" ao editar o perfil. Etapa 4: artigo "Dia de jogo e convite
de outros esportes" (parte Atleta, antes de "Organizar o seu próprio dia de
jogo", mesmas flags); desde a segunda parte ele explica o nível do esporte no
sorteio e nos grupos do Play, e desde a terceira o jogo aberto da arena e
"Encontrar jogadores" por esporte. Etapa 5: o mesmo artigo explica o placar
de cada esporte e onde se escolhe o formato, e que tênis de mesa e squash
começam em simples. Etapa 6: artigo "Torneio com modalidades de outros
esportes" (parte Atleta, depois de "Organizar um torneio", mesmas flags), que
diz também o que ainda usa os nomes e as regras do pickleball; desde a
terceira parte ele explica o placar de cada fase, onde trocar o formato e as
colunas GF e GC da classificação, e desde a quarta parte o "Sugerir
modalidades" no esporte escolhido. Quinta parte: artigo "Liga de outro
esporte" (logo depois, mesmas flags): divisões pelo nível do esporte,
inscrição, placar e o que fica só no pickleball. Etapa 7: os avisos dos
artigos de esportes, de torneio e de liga dizem que os jogos com placar de
torneio, de liga e de dia de jogo publicado formam o ranking do esporte, na
tela de Ranking, e que o perfil e "Meu desempenho" ainda mostram os números
de pickleball.

## 11. Fontes da pesquisa

Pontuação e categorias consultadas para o plano (as regras de cada esporte
entram no código nas etapas 3 e 5, e são reconferidas no documento oficial
antes de programar):

- Beach tennis: regulamento de beach tennis da Federação Paulista de Tênis
  (2025), regras do beach tennis da Federação Paranaense (2023) e o
  regulamento do ITF Beach Tennis World Tour 2026.
- Tênis (classes): regulamento de torneios abertos da Federação Paulista de
  Tênis (2026) e regulamento geral da Federação Paranaense de Tênis.
- Padel: regras do padel da FIP (dezembro de 2025, com o "star point") e as
  categorias amadoras do Campeonato Brasileiro (COBRAPA).
- Badminton: BWF, sistema 3×15 aprovado em abril de 2026; séries da CBBd.
- Tênis de mesa: Manual da CBTM 2026 (rating por letra).
- Squash: WSF (pontuação PAR até 11) e o regulamento da Federação de Squash
  do Paraná (2025), para as classes.

Reconferidas ao programar o placar (etapa 5, 2026-12-15):

- Padel, star point (vantagem até duas vezes; no terceiro 40 a 40, um ponto
  decide), aprovado pela FIP em 28/11/2025 e em vigor em 2026:
  <https://www.padelfip.com/2025/12/between-innovation-and-tradition-introducing-the-star-point-the-scoring-system-that-appeals-to-everyone/>
  e o livro de regras <https://www.padelfip.com/wp-content/uploads/2025/12/FIP_Rules-of-Padel.pdf>.
- Badminton, 3×15 (games de 15, dois de diferença a partir de 14 iguais, teto
  de 21), aprovado pela BWF em 25/04/2026 e em vigor em 04/01/2027; o 3×21
  (teto de 30) segue como alternativa:
  <https://bwfbadminton.com/news-single/2026/04/25/bwf-members-approve-3x15-scoring-system>
  e <https://bwfbadminton.com/news-single/2026/04/26/key-changes-under-the-3x15-scoring-system>.

Para o placar do torneio (etapa 6, terceira parte, 2026-12-15):

- Match tie-break na classificação de grupos (vale um set e um game no
  saldo), procedimento de desempate de grupos da USTA:
  <https://ustageorgia.com/wp-content/uploads/2023/12/Adult_Tournament_Officials_breaking_round_robin_ties.pdf>
  e o guia de eventos em grupos da LTA:
  <https://www.lta.org.uk/4ac71c/siteassets/about-lta/file/round-robin-events.pdf>.
- Beach tennis, melhor de 3 sets sem vantagem com o 3º em match tie-break de
  10 pontos: guia da ITF <https://www.itftennis.com/en/news-and-media/articles/a-guide-to-beach-tennis/>
  e o regulamento do ITF Beach Tennis World Tour 2026
  <https://www.itftennis.com/media/15517/2026-beach-tennis-world-tour-regulations.pdf>.

Os nomes de nível da etapa 3 (§5B) saíram dessas mesmas fontes: categorias
PRO, A, B e C da CBT no beach tennis (D e Iniciante são dos circuitos
locais), classes das federações estaduais no tênis, categorias da COBRAPA no
padel, séries da CBBd no badminton, letras do rating da CBTM no tênis de mesa
(O até A no masculino, J até A no feminino) e classes das federações
estaduais no squash. Os nomes variam um pouco entre federações; a lista é a
mais comum no Brasil e a pessoa escolhe a que mais se aproxima da sua.
