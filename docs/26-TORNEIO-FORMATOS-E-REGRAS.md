# Torneio: formatos, grupos, classificação e chaves

> A referência completa de **como um torneio se organiza** no PickleRush — e
> de tudo o que o administrador do torneio pode mudar.
>
> Leia junto: `docs/12-TEAM-TOURNAMENTS.md` (equipes),
> `docs/13-NIVEL-UNIFICADO.md` (a régua 2.0–8.0 dos sorteios) e
> `docs/18-RANKINGS.md` (quando o resultado conta).

---

## 0. O princípio

**Existe um padrão bom, e o administrador pode mudar tudo.**

A plataforma traz as regras do regulamento (USA Pickleball) e as práticas dos
circuitos como PADRÃO — quem não quer pensar nisso aperta sortear e o torneio
sai certo. E traz, ao lado de cada uma, o controle para trocá-la, com a
explicação do que a troca causa.

Isso não é indecisão: torneio amador tem regulamento próprio, patrocinador,
quadra contada e público que espera uma coisa específica. Uma plataforma que
impõe um único jeito obriga quem organiza a mentir no papel ou a fazer conta no
caderno.

**Nada aqui é obrigatório.** Todo campo de configuração é aditivo: em branco,
a fase se comporta exatamente como se comportava antes de o campo existir.

---

## 1. Os formatos de fase

| Formato | O que é | Bom para |
|---|---|---|
| **Pontos corridos** | todos contra todos, uma tabela só | até ~10 inscritos, dia inteiro garantido |
| **Fase de grupos** | vários todos-contra-todos em paralelo | o padrão de torneio com mais de 12 |
| **Chave (mata-mata)** | eliminação simples | fase final, ou torneio curto |
| **Dupla eliminação** | só sai com duas derrotas | quando ninguém pode ir embora com um jogo |
| **Suíço** | pareia quem tem campanha parecida, sem eliminar | muitos inscritos e pouca quadra |
| **Americano** | rotação de parceiros: joga com todos | confraternização, individual |
| **Mexicano** | rotação por classificação a cada rodada | nivelamento dinâmico |

Cada um tem um explicador em tela (`formatExplain.js`) que, para o número REAL
de inscritos, mostra quantos jogos saem, quantas rodadas, quantos byes, e o que
não fecha.

**Onde está o código do sorteio** (`src/modules/tournament/`):
`services/drawService.js` chama `generateDraw` (`domain/draw.js`), que despacha
pelo formato da fase para `buildKnockoutBracket`, `distributeGroups` +
`buildGroupMatches`, `buildRoundRobinMatches` e `buildAmericanoRotation` (no
próprio `draw.js`), `buildDoubleEliminationBracket` (`doubleElimination.js`),
`pairSwissRound` (`swiss.js`) e `buildMexicanoFirstRound` (`mexicano.js`); o
Americano em etapas sai de `firstEtapaDraw` (`americanoEtapas.js`). As peças
comuns (`seededRng`, `shuffle`, `nextPowerOfTwo`, `bracketSeedOrder`,
`seedSlot`) moram em `domain/drawPrimitives.js` e são reexportadas por
`draw.js`. Modalidade de várias fases sorteia por `buildPhaseDraw`
(`domain/phaseDraw.js`, chamado por `services/phaseService.js`), que reaproveita
o mesmo `generateDraw`.

---

## 2. Formar grupos com QUALQUER número de inscritos

### 2.1. O problema

Chegam 19. Em quantos grupos se divide? A plataforma respondia mal: dividia em
qualquer número e, quando os grupos saíam desiguais, avisava *"para grupos do
mesmo tamanho, use um número de inscritos múltiplo de 4"*. Isso não é conselho —
é pedir para alguém desistir da inscrição.

**Grupo desigual é o caso normal.** O que ele exige não é um inscrito a mais: é
a regra de comparação certa (§4.2).

### 2.2. O planejador

`groupPlan.js` faz a conta ao contrário: dado o que existe, mostra as divisões
possíveis com o que cada uma custa.

| Tamanho | Jogos por atleta | Leitura |
|---|---|---|
| 2 | 1 | não é grupo — quem perde vai embora depois de um jogo. **Bloqueado** |
| 3 | 2 | curto; com **ida e volta** vira 4 |
| **4** | **3** | o padrão dos circuitos |
| **5** | **4** | ótimo quando há quadra sobrando |
| 6 | 5 | pesado: 15 jogos no grupo |
| 7+ | 6+ | o grupo vira o torneio inteiro |

Exemplo real, 19 inscritos com 2 passando por grupo:

```
4 grupos [5+5+5+4] · 36 jogos · 8 classificados → chave de 8 cheia    ← sugerido
6 grupos [4+3+3+3+3+3] · 21 jogos · 12 classificados → chave de 16, 4 byes
5 grupos [4+4+4+4+3] · 27 jogos · 10 classificados → chave de 16, 6 byes
1 grupo [19] · 171 jogos
```

A tela de sorteio mostra isso **antes** de clicar, com o número real de
inscritos, e as alternativas ao lado.

### 2.3. Ida e volta

Fase de grupos e pontos corridos aceitam **1 ou 2 turnos**. Existe para o grupo
pequeno: com 3 atletas a ida dá 2 jogos e a ida e volta dá 4 — que é o que quem
paga inscrição espera. A volta repete os mesmos confrontos com os lados
invertidos, numerando as rodadas em seguida.

### 2.4. Tamanhos escritos à mão

O administrador pode escrever `6, 5, 5` e a plataforma não discute. Se o número
de inscritos mudar até a véspera, a lista é **ajustada** para caber (engorda ou
enxuga do último grupo para o primeiro) — ninguém fica de fora e ninguém é
sorteado sem existir. Se o encolhimento produzir grupo de menos de 2, cai no
equilíbrio automático: melhor um plano viável do que honrar uma lista que virou
impossível.

### 2.5. Como os grupos são preenchidos

Sorteio determinístico pela semente, equilibrando **tamanho** (diferença máxima
de 1, salvo tamanhos manuais), **gênero** e **nível** (serpentina pela régua
unificada 2.0–8.0). Ver `grouping.js` e `docs/13-NIVEL-UNIFICADO.md`.

---

## 3. Classificação dentro do grupo

### 3.1. A ordem oficial

É a sequência do regulamento (USA Pickleball 12.C.4):

1. mais **vitórias**;
2. **confronto direto** entre os empatados;
3. **saldo de pontos** em todos os jogos do grupo;
4. **saldo no confronto direto**;
5. mais **pontos a favor**;
6. menos **pontos sofridos**.

> 🐞 **O que faltava.** A plataforma pulava do 1 direto para o 3: dois
> empatados em vitórias eram separados pelo saldo GERAL, mesmo quando um tinha
> ganhado do outro em quadra. É a reclamação nº 1 de quadra — *"mas eu ganhei
> dele"* — e quem organizava não tinha como explicar, porque a tela mostrava o
> resultado certo de uma conta errada. E a regra vivia DUPLICADA em dois
> arquivos, as duas cópias igualmente erradas.

### 3.2. Empate de três ou mais: a mini-tabela

Com dois empatados, "confronto direto" é o jogo entre eles. Com três ou mais,
olha-se os jogos **entre os empatados** como um torneio à parte.

E o recorte é recalculado a cada nível: quando um critério parte o bloco, os
que continuam empatados são comparados de novo **a partir do primeiro
critério, só entre eles**. Sem isso, "B ganhou de C" deixaria de valer só
porque A estava na conversa e já saiu.

Quem não se enfrentou (desistência, fase interrompida): o critério é **pulado**,
nunca inventado.

**O confronto direto só vale com o recorte COMPLETO** (2026-12-13,
`headToHeadComplete` em `core/domain/tiebreak.js`): todos os empatados já
jogaram entre si, e o mesmo número de vezes. É a leitura da USA Pickleball
12.C.4.b ("matches won among the tied teams") num grupo que ainda está
jogando, no Americano (em que nem todos se enfrentam) e na liga em andamento.

> 🐞 **O que acontecia.** A regra antiga aceitava o confronto direto se
> *alguém* do bloco tivesse jogado com outro do bloco. Quem ainda não tinha
> enfrentado nenhum dos empatados entrava na mini-tabela com **zero vitórias**
> e caía para trás de quem tinha saldo pior. Exemplo real (grupo em
> andamento): P2, P3 e P4 com 2 vitórias; P2 venceu P4 e P3 não tinha jogado
> com nenhum dos dois. A tabela mostrava **P2 (saldo −5), P3 (+15), P4 (+9)**.
> Agora o confronto direto é pulado ali e o saldo decide: **P3, P4, P2**.
> Medido antes da correção com 3.000 grupos sorteados: no grupo completo, toda
> "inversão de saldo" era confronto direto legítimo; no grupo incompleto, 70
> eram este defeito.

### 3.2a. "Por que fulano está na frente?" — a tela explica

Embaixo de cada tabela de grupo (gestão, página pública `/p/:id`, impressão)
e da tabela da liga aparece **"Como os empates foram decididos"**
(`v2/components/competition/TiebreakNotes.jsx`): para cada par vizinho com o
mesmo número de vitórias (na liga, os mesmos pontos), o critério que os
separou — "Ana à frente de Bia — confronto direto." — ou que seguem empatados
em tudo. O critério sai da MESMA conta da ordem (`rankWithTiebreakReasons`
grava `tiebreak_next` em cada linha; `explainTiebreaks` monta o texto), então a
explicação nunca diverge da tabela. O quadro não aparece quando nenhum empate
precisou de desempate, nem nas modalidades de equipes (critérios próprios do
formato de equipes). O telão não mostra o quadro (espaço), mas usa a mesma
ordem.

### 3.3. A ordem é do administrador

Nove critérios disponíveis, montados na ordem que quiser, com quatro ordens
prontas:

| Preset | Quando usar |
|---|---|
| **Oficial (USA Pickleball)** | torneio sancionado, ou na dúvida |
| **Confronto direto acima de tudo** | torneio pequeno, em que todos viram todos os jogos |
| **Aproveitamento** | grupos desiguais ou com desistência no meio |
| **Saldo acima do confronto direto** | quem prefere premiar quem vence com folga |

Critérios: vitórias · confronto direto · saldo · saldo no confronto direto ·
pontos a favor · pontos sofridos · **aproveitamento (%)** · **saldo por
partida** · **saldo de games/sets**.

Fonte única em `tiebreak.js` (desde 2026-11-12 em `src/core/domain/`, porque a liga usa a mesma; o caminho do torneio reexporta; o editor da ordem é `v2/components/competition/TiebreakOrderEditor.jsx`, o mesmo da liga) — a mesma regra vale na classificação do grupo, no
ranking da modalidade e na progressão entre fases.

**A ORDEM é do TORNEIO, não da fase** (2026-11-14, pedido do dono): uma só, em
Gestão → Geral → **Classificação e desempate** (`tournaments.tiebreak_order`),
vale em todas as modalidades e fases — grupos, pontos corridos, americano, a
tabela, o avanço de fase e o pódio. Quem resolve é `effectiveTiebreakOrder`
(`domain/tournamentTiebreak.js`): ordem do torneio → a gravada na fase
(torneio antigo) → a oficial. **Nada foi migrado**: torneio antigo segue com a
ordem que cada fase tinha até o organizador salvar a do torneio; se as fases
divergem, a aba Geral e a capa dizem isso modalidade a modalidade
(`tournamentTiebreakSummary`). A capa, a aba de classificação e as informações
da modalidade mostram a ordem REAL (antes a capa tinha um texto fixo —
vitórias → saldo → pontos — que nem era a ordem oficial). Modalidade de
equipes segue os critérios do formato de equipes; o mata-mata não usa
desempate. A **comparação entre grupos** continua por fase. Torneio novo nasce
com a ordem oficial gravada; a cópia de torneio leva a ordem (ou, se a origem
tinha ordens diferentes por fase, não grava nenhuma e as fases copiadas seguem
com as suas).

A **página pública** (`/p/:id`) e a **impressão** (`/torneios/:id/imprimir`)
também dizem, embaixo da classificação, a ordem que a classificou
(`v2/components/tournament/TiebreakCaption.jsx`, sobre
`effectiveTiebreakOrder`): uma linha quando todas as fases seguem a mesma
ordem, uma por fase no torneio antigo que ainda diverge — no papel, a regra
tem de ir junto com a tabela. Os nomes dos critérios saem traduzidos
(`describeTiebreakOrder` passa por `t()`). O guia de formatos
(`/torneios/formatos`) e o texto do Americano em etapas mandam o organizador
à aba Geral, não mais à fase. Nas dicas, o guia "Escolher a ordem de
desempate do torneio" (`desempate-do-torneio`) leva da aba Geral à capa.

---

## 4. Quem passa de fase

### 4.1. Classificados

- **por grupo**: um número para todos (`qualifiers_per_group`);
- **por grupo, um a um**: `2, 2, 1` — passam 2 do grupo de 5 e 1 do de 3
  (`qualifiers_by_group`);
- **por gênero**: os melhores M e F de cada grupo (`qualifier_mode`).

### 4.2. Comparar quem veio de grupos DIFERENTES

Três escolas, todas em uso de verdade:

| Método | O que faz | Quando |
|---|---|---|
| **Aproveitamento** (padrão) | vitórias e saldo ÷ partidas jogadas | grupos de tamanhos diferentes. É o que os circuitos de pickleball usam |
| **Absoluto** | vitórias e saldo crus | só é justo com grupos do MESMO tamanho |
| **Descartar o último** | tira o jogo contra o último colocado do grupo, igualando o nº de partidas | regra da FIFA/UEFA; mais rigorosa, mais difícil de explicar na beira da quadra |

E, **antes de qualquer um deles, vem a COLOCAÇÃO**: todos os 1ºs, depois todos
os 2ºs. Um 2º nunca passa à frente de um 1º, por melhor que tenha sido a
campanha — o 1º ganhou o grupo dele, e o grupo é a prova que o torneio ofereceu.

> Com 19 em 4 grupos: quem está no grupo de 5 joga 4 partidas e quem está no de
> 4 joga 3. Comparar vitórias absolutas faz 3-em-4 (75%) passar à frente de
> 3-em-3 (100%) — e o segundo não perdeu para ninguém.

### 4.3. Repescagem (os "melhores terceiros")

Quando os classificados diretos não fecham uma chave, as vagas que faltam vão
para os melhores NÃO classificados.

```
10 classificados → chave de 16 com 6 byes
                   repescar 6 → chave de 16 cheia
                   2 classificados a menos → chave de 8 cheia
```

Só concorre quem ficou **exatamente na colocação seguinte ao corte** — e o
corte é o DE CADA GRUPO quando os classificados variam por grupo. Um 4º de um
grupo forte não entra na frente de um 3º de um grupo fraco: o torneio não tem
como provar que ele é melhor. A repescagem premia a melhor campanha **entre
iguais**.

O administrador pode fixar outra colocação (`wildcard_from_position`) quando o
regulamento dele repesca de outro lugar.

### 4.4. Como a próxima fase recebe

- **por grupo da fase anterior** (o 1º do A enfrenta o 2º do B…);
- **fundindo grupos** (A+B → AB);
- **juntando todos e redividindo**.

E os classificados podem virar **duplas** (mista por grupo, ou os 2 melhores do
grupo) — é assim que um torneio individual vira de duplas na fase seguinte.

---

## 5. ⭐ Entrar direto numa fase (pular fases)

Nem todo mundo entra no mesmo ponto. É comum, e o administrador precisa poder
dizer isso:

- **cabeças que pulam a eliminatória**: os 8 melhores entram direto na chave
  principal e os outros disputam um pré-torneio pelas vagas restantes — o
  modelo de qualificatória dos circuitos grandes;
- **campeão defendendo título** que entra direto nas quartas;
- **grupo que só peneira**: 20 inscritos, 12 jogam a primeira fase por 4 vagas,
  e 8 já estão na segunda;
- **convidados da organização** que entram numa fase específica.

### 5.1. Como funciona

Quem entra direto na fase 3 **pula as fases 1 e 2**: não aparece no sorteio
delas, não conta para os grupos delas, e a classificação delas não fala dele.
Ele aparece quando a fase dele começa, **como cabeça** — à frente de todos os
classificados na ordem da chave, que é o ponto de ter esperado.

Dois modos:

- **os N melhores cabeças** — pelo nível/ranking usado no sorteio;
- **uma lista escolhida a dedo** — para campeão, convidado, ou qualquer
  critério que não seja o ranking.

### 5.2. As regras que isto respeita

- **uma pessoa entra uma vez só**. Declarada em duas fases, vale a **mais
  cedo** — e um aviso é emitido, porque vantagem duplicada por engano de
  configuração não pode passar em silêncio;
- **a 1ª fase precisa continuar com ao menos 2**. Se a configuração esvaziar a
  primeira fase, é ERRO na tela, não um sorteio impossível na hora H;
- numa próxima fase de GRUPOS, os diretos são **espalhados** um por grupo —
  amontoá-los criaria um grupo da morte por acidente.

### 5.3. Onde se configura

Na **aba de sorteio**, onde os nomes existem — o editor de formato pode ser
usado antes de haver qualquer inscrição. O painel mostra, acima de tudo, o
RESULTADO: *"2 entram direto na fase 2 (Ana, Bruno), pulando 1 fase; 12 começam
na 1ª fase"*.

---

## 6. Chaves (mata-mata)

### 6.1. A ordem canônica

Cada número de cabeça ocupa uma posição fixa, pela regra clássica (a cada dobra
de tamanho, `s` vira o par `s` × `m+1−s`):

```
tamanho 2 → [1, 2]
tamanho 4 → [1, 4, 2, 3]              (1×4 e 2×3)
tamanho 8 → [1, 8, 4, 5, 2, 7, 3, 6]  (1×8, 4×5, 2×7, 3×6)
```

Isso garante as duas propriedades que se espera de uma chave: **o nº 1 estreia
contra o mais fraco** e **o nº 1 e o nº 2 só podem se encontrar na final**.

### 6.2. ⭐ Chave incompleta: os byes vão para os cabeças

Quando o número de inscritos não é potência de 2, quem recebe bye são os
**melhores cabeças** — é a regra do DUPR, e recompensa quem foi bem no ranking.

Sai de graça da ordem canônica: todos entram pela posição do seu número, as
posições vazias são as dos números altos, e cada uma delas é o par de um número
baixo.

> 🐞 **Dois defeitos reais, no mesmo lugar.** A sequência canônica estava
> espelhada (produzia 1×5, 3×7, 4×8, 2×6 numa chave de 8 — o nº 1 pegava o nº 5
> na estreia). E os não-cabeças eram despejados nos slots vazios da esquerda
> para a direita, o que amontoava todo mundo na metade de cima e deixava pares
> inteiros vazios: **uma chave de 16 com 9 inscritos nascia com TRÊS partidas de
> ninguém contra ninguém**, gravadas como W.O. no banco, e um único bye dado a
> quem calhasse. Agora são sempre exatamente `tamanho − inscritos` byes, e zero
> partidas fantasma — para todo n de 2 a 33, com teste.

Na tela, um lado vazio numa partida de bye diz **"Passa direto (bye)"** — e não
"A definir", que fazia parecer que faltava sortear um adversário que nunca ia
existir.

---

## 7. O que é configurável, e onde

| Configuração | Onde | Padrão |
|---|---|---|
| Formato da fase | editor de formato | pontos corridos |
| Divisão em grupos (único / nº / máx. por grupo) | editor de formato | único |
| **Tamanhos dos grupos à mão** | editor → regras avançadas | equilíbrio automático |
| **Turnos (ida / ida e volta)** | editor de formato | só ida |
| Cabeças-de-chave | editor de formato | 0 (sorteio livre) |
| Classificados por grupo | editor de formato | 2 |
| **Classificados grupo a grupo** | editor → regras avançadas | o mesmo para todos |
| Critério (geral / por gênero) | editor de formato | geral |
| **Repescagem (vagas)** | editor de formato | 0 |
| **Repescagem (de qual colocação)** | editor → regras avançadas | automático |
| **Ordem dos critérios de desempate** | **aba Geral do torneio** (uma para todas as modalidades) | oficial |
| **Comparação entre grupos** | editor → regras avançadas | aproveitamento |
| Alimentação da próxima fase | editor de formato | juntar todos |
| Formar duplas com os classificados | editor de formato | não |
| Chaveamento (clássico / cruzado) | editor de formato | clássico |
| Disputa de 3º lugar | editor de formato | não |
| **Entrada direta (pular fases)** | **aba de sorteio** | ninguém |
| Pontuação (games, pontos, vantagem) | editor de formato | do torneio |

---

## 8. Receitas

**Torneio de clube, 16 duplas, um sábado**
4 grupos de 4 · passam 2 · chave de 8. Padrões em tudo.

**19 inscritos, e todos querem jogar bastante**
4 grupos [5+5+5+4] · passam 2 · chave de 8. 36 jogos, 3 ou 4 por atleta.

**11 inscritos e três quadras**
3 grupos [4+4+3] com **ida e volta** no grupo de 3 · passam 2 · repescar 2 →
chave de 8 cheia.

**Qualificatória: 24 inscritos, 8 cabeças esperam**
Fase 1: grupos com os 16 não-cabeças, passam 8. Fase 2: chave de 16 com
**entrada direta de 8 cabeças**. Os cabeças jogam a partir das oitavas.

**Campeão defendendo título**
Entrada direta **manual** na fase das quartas, escolhendo o nome.

**Grupos desiguais e regulamento próprio**
Tamanhos à mão (`6, 5, 5`), classificados grupo a grupo (`2, 2, 1`), comparação
por **descartar o último**, desempate com **confronto direto acima de tudo**.

**Torneio relâmpago, 12 inscritos, 2 horas**
Suíço com 4 rodadas — ninguém é eliminado e todos jogam o mesmo tanto.

---

## 9. Banco de dados

**Zero coleção, zero índice, zero regra, zero migração.**

Tudo mora em `tournament_modalities/{id}.stages[]`, que não tem lista fechada
de campos na regra (`allow create, update, delete: if isTournamentAdmin(...)`).
Campos novos, todos opcionais:

| Campo | Padrão | Efeito quando ausente |
|---|---|---|
| `round_robin_legs` | 1 | só ida, como sempre |
| `custom_group_sizes` | `[]` | equilíbrio automático |
| `qualifiers_by_group` | `[]` | o mesmo número para todos |
| `wildcard_slots` | 0 | sem repescagem |
| `wildcard_from_position` | 0 | a colocação seguinte ao corte |
| `tiebreak_order` | `[]` | LEGADO: só vale enquanto o torneio não tem `tournaments.tiebreak_order` |
| `cross_group_method` | `rate` | aproveitamento |
| `direct_entry` | `{mode:'none'}` | ninguém pula fase |

`normalizePhase` preenche os padrões na leitura, então uma modalidade gravada
antes desta onda se comporta exatamente como antes.

---

## 10. Ao mexer nesta área, cuidado com

1. **Não escreva um segundo comparador de classificação.** Ele é um só, em
   `tiebreak.js`, e vale na classificação do grupo, no ranking da modalidade e
   na progressão entre fases. Já houve duas cópias, as duas erradas.
2. **Não compare grupos de tamanhos diferentes por número absoluto** sem que o
   administrador tenha escolhido isso. O padrão é taxa, e é o padrão por um
   motivo aritmético.
3. **Não preencha uma chave da esquerda para a direita.** Todo mundo entra pela
   posição canônica do seu número; é isso que põe o bye no lugar certo e
   impede par vazio.
4. **Não deixe um campo novo sem padrão inerte.** Toda configuração desta área
   é aditiva: em branco, comportamento de antes.
5. **Não esconda a regra do usuário.** Classificação que ninguém consegue
   explicar vira discussão na beira da quadra. Toda configuração tem texto ao
   lado dizendo o que ela causa.
6. **Não presuma que quem entra direto jogou as fases anteriores.** Ele não
   aparece no sorteio delas, e a exclusão acontece na origem
   (`planPhaseEntries`), não como remendo em cada tela.

---

## 11. A tela de sorteio: o que está em vigor e o que vai acontecer

> Acrescentado na **Onda AU**, que fechou o buraco deixado pela AT.

### 11.1 🐞 A aba de sorteio tem dois ramos, e o controle novo caiu no errado

`V2TournamentDrawTab` escolhe o ramo por `stages.length`:

| inscritos em… | ramo | arquivo |
|---|---|---|
| **uma** fase | `ModalityDrawBlock` | dentro de `V2TournamentDrawTab.jsx` |
| **várias** fases | `MultiPhaseDrawBlock` | `modules/tournament/components/` |

A Onda AT montou o **planejador de grupos** (`StageExplanation`) e a **entrada
direta** (`DirectEntryPanel`) só no primeiro. E `DirectEntryPanel` começa com:

```js
if (fases.length < 2) return null;   // pular fase exige fase para pular
```

Ou seja: a entrada direta — a funcionalidade-título daquela onda — foi montada
**exatamente no ramo onde ela nunca renderiza**, e ficou ausente do ramo de
várias fases, que é o único em que ela significa alguma coisa. Nenhum teste de
comportamento pegava: cada tela, isolada, funcionava.

É a mesma família do console de marketing da Onda AJ (módulo ligado, tela
inalcançável) e das quatro cópias do `handleDraw` da Onda AS. A correção é a
mesma: montar nos dois **e** travar com guarda de fonte
(`src/core/guards/torneioRegras.test.js`).

### 11.2 As regras da fase aparecem onde se age sobre ela

A configuração mora em **Modalidades**; o sorteio acontece em **Sorteio**. Com
oito controles novos, chegar no botão sem nenhum eco do que foi configurado é
convidar o organizador a voltar na outra tela para conferir — ou a sortear sem
saber.

`describePhaseRules(fase, { isFirst, isLast, groupCount })`
(`domain/phaseRules.js`) traduz a fase em linhas `{ label, value, help,
changed }`, e `PhaseRulesSummary` as mostra. Duas decisões:

- **Por padrão só aparece o que o organizador MUDOU.** Repetir o padrão da
  plataforma para todo mundo vira paredão de texto que ninguém lê. "Ver todas
  as regras" abre a lista inteira, com o porquê de cada uma.
- **Linha que não se aplica SOME**, não vira "—": repescagem não existe na
  última fase, entrada direta não existe na primeira, comparação entre grupos
  não existe com um grupo só.

### 11.3 "Gerar próxima fase" deixou de ser caixa-preta

É o botão mais irreversível do torneio: classifica os grupos pela ordem de
desempate configurada, compara quem veio de grupos desiguais, chama os
repescados, encaixa quem entra direto e sorteia a fase seguinte — tudo de uma
vez, e antes não dizia nada.

Agora `NextPhasePreview` mostra, antes do clique, **quem passa**, **quem entra
por repescagem** e **quem entra direto**, nome por nome.

⚠️ **A prévia e o avanço saem da MESMA função.** `previewPhaseAdvance`
(`domain/phaseAdvancePreview.js`) é chamada pela tela e pelo serviço. É a lição
do dia de jogo, onde a previsão de quadra e o sorteio divergiram e a tela
anunciava uma partida enquanto a quadra recebia outra — aqui o estrago seria
anunciar quem vai à próxima fase de um torneio. Um guarda de fonte reprova
quem chamar `buildNextPhaseEntrants` por fora.

A prévia também **não afirma o que ainda não sabe**: com jogos por decidir, ela
diz isso em vez de apresentar um resultado parcial como definitivo.

### 11.4 A cadeia morta do console V1

Dez componentes de torneio (`TournamentAdminPanel` e as cinco abas que ele
montava, mais `ModalityGallery`, `MyUpcomingMatches`,
`ParticipationHistoryCard`, `TournamentOverviewTab`, `TournamentRankingTab`)
estavam no repositório **sem nenhum caminho a partir de `main.jsx`** e fora do
bundle. Entre eles, `TournamentDrawTab.jsx` — uma segunda cópia da aba de
sorteio, que importava o mesmo `MultiPhaseDrawBlock`.

Cópia morta de tela viva é armadilha de divergência: é o caso do
`V2GameDayOrganizer` da Onda AS. Removidas.

> Sobra um órfão conhecido: `services/courtService.js`, inalcançável mas
> descrito no README do módulo como parte da arquitetura de agendamento. Ficou,
> de propósito — apagar um serviço que a documentação promete é decisão maior
> que apagar tela órfã.

### 11.5 🐞 O tutorial ensinava uma regra revogada

A Onda AR mudou o gatilho do ranking de torneio do **encerramento** para o
**lançamento** do resultado. O tutorial continuou afirmando o contrário, com
ênfase:

> *"Torneio privado ou ainda em andamento não pontua no ranking geral. É de
> propósito."*

E a central de ajuda dizia o mesmo ("torneios PÚBLICOS e ENCERRADOS"). Os dois
foram corrigidos, e um guarda compara o que a ajuda afirma contra
`RANKING_ELIGIBLE_STATUSES`. Ver `docs/18-RANKINGS.md` §3.

Tutorial errado é pior que tutorial nenhum: quem segue passo a passo conclui
que está fazendo algo errado — aqui, ia procurar um botão de "encerrar" para
liberar um ranking que já estava atualizado.

## 12. Depois desta onda: 2 turnos de verdade e o Americano em etapas

Os **turnos** (`round_robin_legs`) passaram a valer também numa modalidade de
VÁRIAS fases e no Americano, e a tabela da tela passou a usar a ordem de
desempate da fase (antes só quem avançava a usava). E há um formato novo, o
**Americano aprimorado em etapas** (flag `tournament_americano_etapas`). Ver
`docs/37-TORNEIO-ETAPAS-TURNOS-E-CHECKIN.md`.

## 13. O mata-mata anda sozinho, confronto a confronto (2026-10-12)

Pedido: *"a geração do mata-mata em torneios funcione de forma perfeita, com
as chaves separadas e organizadas e as próximas de forma automática, chave a
chave… faça valer para todos"*.

**🐞 O que havia.** A rodada seguinte só nascia quando TODOS os jogos da
rodada atual terminavam, e só pelo botão "Avançar". E a árvore rotulava as
colunas pela maior rodada GRAVADA: logo depois do sorteio de 8, a 1ª rodada
aparecia como "Final" e o resto da chave não existia na tela. Com duas fases
de mata-mata, as duas chaves se misturavam numa árvore só.

**Agora.**
- `knockoutNextRound` (`domain/progression.js`) olha a ÁRVORE: o jogo `p` da
  rodada `r + 1` nasce quando os jogos `2p − 1` e `2p` da rodada `r` estão
  decididos — sem esperar o resto da rodada. A disputa de 3º lugar nasce com
  as duas semifinais. Resultado refeito atualiza o confronto seguinte que
  ainda não começou (`updates`); confronto com placar nunca é tocado.
- `autoAdvanceBracket` (`services/matchService.js`) roda sozinho depois de
  cada resultado (`recordMatchResult` e o confronto de equipes) e depois de
  cada sorteio de mata-mata (byes em cascata: dois cabeças que passaram direto
  já se enfrentam). Falha aqui nunca derruba o resultado: o botão "Avançar"
  faz a mesma conta. Vale para mata-mata e dupla eliminação.
- `buildBracketColumns` (`domain/bracketLayout.js`) monta a chave INTEIRA a
  partir do tamanho da 1ª rodada: colunas Oitavas → Final desde o sorteio,
  cada jogo numerado ("Jogo 5"), as vagas futuras dizendo de onde vêm
  ("Vencedor do jogo 3") e o 3º lugar separado (`thirdPlace`).
- Uma árvore por FASE, na aba de resultados (que abre na chave quando todas
  as fases são mata-mata) e na página pública `/p/:id`.

**Para todos**: nada foi gravado de novo. A conta sai dos jogos que já
existem, então os torneios em andamento passam a andar sozinhos no próximo
resultado lançado. **Banco: zero** — nenhuma coleção, campo, índice ou regra.

## 14. Mata-mata é diagrama, nunca tabela (2026-10-12)

Pedido: *"mata mata não deve ficar em tabela ou lista, deve ficar no formato de
diagrama, com as chaves montadas em desenho levando para as outras etapas…
todas as chaves da fase mata mata interligadas e preparadas"*.

**O que havia.** Na aba de resultados a chave só abria sozinha quando TODAS as
fases eram mata-mata; num torneio de grupos + mata-mata a fase final aparecia
como lista (havia um botão "Lista | Chave"). No ranking (gestão, página pública
e impressão) a fase de mata-mata virava tabela de vitórias e saldo. E a
"árvore" eram colunas soltas, sem linhas.

**Agora.**
- `buildKnockoutDiagram` (`domain/bracketLayout.js`) dá a chave pronta para
  desenhar: cada célula diz de onde vêm os lados (`refs` — "Vencedor do jogo 3",
  "Perdedor do jogo 5") e quem a alimenta (`feeders`, que viram as linhas);
  a vaga do 3º lugar aparece antes do jogo existir (`thirdPlace` da fase); na
  **dupla eliminação** a repescagem vem desenhada embaixo, com a grande final;
  e o **campeão** fecha a chave. `layoutBracketColumns` põe cada jogo no meio
  dos dois que o alimentam.
- `V2BracketTree` desenha: cartões de altura fixa, linhas em colchete (o
  caminho de quem avançou fica escuro), coluna "Campeão", rolagem lateral no
  celular. Com `onMatchClick`, cada jogo é um botão.
- `isKnockoutStage(fase, jogos)` é a pergunta única. Fase de mata-mata vira
  chave em TODO lugar: aba de resultados (quem organiza toca no jogo e tem as
  mesmas ações da lista — lançar, iniciar, desfazer, placar ao vivo, equipes),
  ranking, página pública `/p/:id` e impressão (`larguraMax` encolhe a chave
  para caber na folha). Grupos e rodadas seguem em tabela. O botão "Lista |
  Chave" saiu: a visão em colunas de RODADAS dos grupos saiu junto.

**Banco: zero.** Só aparência; nenhuma conta de classificação mudou.

## 15. A tabela e o pódio são UMA conta (2026-12-06)

**O defeito.** "O ranking e os vencedores que aparecem na gestão estão
diferentes." Eram contas diferentes para a mesma pergunta:

- a **tabela** (aba Ranking, `/p/:id`, impressão) classificava grupo a grupo,
  com os critérios de equipes nas modalidades de equipe;
- o **pódio** (resultados, cartões, troféus, ranking da casa, envio à
  federação) juntava TODOS os grupos da última fase numa tabela só, sempre
  com os critérios individuais — e na **dupla eliminação** classificava por
  vitórias, não pela grande final;
- o **histórico do atleta** ("1º de 12", títulos e pódios do perfil, "Seu
  último torneio" no início) usava uma terceira: todas as fases somadas por
  vitórias. Quem ganhou mais jogos nos grupos e perdeu a final aparecia "1º";
- a **dupla formada** numa fase seguinte virava duas linhas com os mesmos
  números, e o pódio dava 1º a um e 2º ao outro;
- num **empate absoluto** quem decide é a ordem de entrada, e cada tela a
  tirava de uma consulta diferente.

**Agora.**
- `phaseStandings` (`domain/phaseStandings.js`) é a fonte única das tabelas
  de UMA fase: grupo único (modalidade ou Americano em etapas) ⇒ uma tabela;
  grupos gravados ⇒ uma por grupo; sem eles, uma por `m.group`. Critérios de
  equipes quando há `team_config`; ordem de desempate do TORNEIO
  (`effectiveTiebreakOrder`); jogos ordenados por fase, rodada, posição e id
  antes de tudo (o empate absoluto não depende mais da consulta). Fora dos
  formatos de rotação, um LADO é um participante: a dupla formada é UMA linha e
  as duas inscrições dividem a colocação.
- `computeModalityRankingStructured` (a tabela) e `modalityPlacement` (o
  pódio) chamam `phaseStandings`. Com vários grupos na última fase, a
  colocação final é `phaseFinalOrder`: por colocação no grupo e, dentro dela,
  pelo método de comparação entre grupos da fase (§4.2).
- **Mata-mata:** colocação só com a final DECIDIDA (antes, uma semifinal
  decidida com a outra pendente virava "final", e uma tabela da chave por
  vitórias dava posições). **Dupla eliminação:** 1º e 2º pela grande final
  (GF-2 quando a chave dos perdedores vence a GF-1), 3º quem perde a final da
  chave dos perdedores, 4º quem perde a rodada anterior; com `allRounds`, as
  rodadas anteriores da chave dos perdedores dividem posições.
- **Histórico do atleta** (`participationService`): a colocação é a do
  `modalityPlacement` e só existe com a categoria ENCERRADA
  (`isModalityComplete`); em andamento a linha mostra V/D e "Em andamento",
  nunca "3º de 12". Os títulos e pódios do perfil e da gamificação
  (`buildPlayerStats`) saem daí. `computeModalityRanking` (a tabela única por
  vitórias) e `useModalityRanking` foram apagados.
- Guarda em `src/core/guards/torneioRegras.test.js`; os empates estão em
  `domain/phaseStandings.test.js`.

**Banco: zero.** Tudo é derivado na hora. O que já foi GRAVADO com a conta
antiga não foi reescrito: conquistas já desbloqueadas e resultados já
enviados ao ranking oficial de uma federação continuam como estão (mudar dado
gravado é decisão do dono). XP e estatísticas da gamificação são refeitos
pelo próprio motor na próxima visita.

## 16. Exceção à regra: o Americano que não fecha (2026-12-09)

Com a flag `format_exceptions` (desligada por padrão), um Americano cujo
número de atletas não fecha (6, 7, 10, 11, 14, 15…) pode ser sorteado com a
**exceção do jogo de complemento**. A escala tem todas as duplas menos uma, e
depois a dupla que sobrou faz um jogo a mais. A organização escolhe contra
quem ela joga (os dois últimos, dois sorteados ou dois escolhidos) e como esse
jogo conta na tabela (descartar o pior jogo, contar tudo ou só para a dupla).
Rating e DUPR seguem contando todos os jogos. O aviso "Exceção à regra"
aparece em toda tela que mostra a fase. A descrição completa está em
`docs/61-SUGESTAO-E-EXCECOES.md`. O campo novo é `stages[].exceptions`, e a
regra continua sem lista fechada (§9).

Na mesma flag, em **pontos corridos e grupos**, quem desiste no meio da fase
pode entrar na exceção de **desistência**: os jogos que faltavam viram W.O.,
quem desistiu sai da classificação e não avança, e por padrão os jogos com ele
não contam na tabela de ninguém (regra da USA Pickleball 12.C.4.a; a
organização pode manter os já disputados). As saídas que os formatos já
tinham (grupos desiguais, grupo de 3 com ida e volta, repescagem, suíço ímpar,
Mexicano com folga) passam a aparecer com o aviso "Exceção à regra" na
classificação. Ver `docs/61` §7–§8.

Ainda na mesma flag: o **Americano em etapas** com número que não fecha (6, 7,
11…) usa grupos de 6 ou 7 com o jogo de complemento em cada etapa, e o
**mata-mata** ganha o **lucky loser** (o vencedor que desiste antes do jogo
seguinte dá a vaga a quem perdeu, gravado em `lucky_loser_out`) e a **chave
de consolação** (quem perde o primeiro jogo disputa uma segunda chave, jogos
com `bracket: 'cons'`, fora do pódio). Ver `docs/61` §9–§11.

## 17. As quadras do local, modalidade por modalidade (2026-12-12)

🐞 O pedido do Flavio: "nas configurações de cada modalidade, cada uma tem uma
quadra e todas aparecem como quadra 1. Sendo que são 3 quadras disponíveis e
cada modalidade será em uma." O agendamento numerava as quadras de cada
modalidade de 1 em diante, então três modalidades simultâneas iam todas para a
"Quadra 1" — nos jogos, na chamada, no telão e para os atletas.

- **Campo opcional `tournament_modalities.court_numbers`** (inteiros 1–50): as
  quadras do LOCAL que a modalidade usa. Com a lista, a contagem de quadras é o
  tamanho dela e o agendamento (`assignSchedule` → `buildCourts(count, numbers)`)
  grava `court: "Quadra 3"` e `court_index: 3`. Ausente, tudo como antes
  (Quadra 1, 2…). **Nada foi migrado.**
- **Onde se escolhe**: Modalidades → editar → "Quais quadras do local
  (opcional)" (`ModalityCourtsField`, aceita `3`, `1, 2`, `4-6`). Lista mal
  digitada diz o que não entendeu e não salva.
- **Quadra repetida no mesmo horário**: o formulário e o topo da aba avisam
  (`ModalityCourtConflicts`) quando duas modalidades cujos horários se
  sobrepõem (`modalityCourtWindow`: data, início e fim; sem fim, só a primeira
  rodada — início + duração do jogo —, para não acusar a modalidade da manhã e
  a da tarde) estão na mesma quadra — marcada de propósito ou por padrão (as
  duas sem lista, ambas na Quadra 1). Encostar não é sobrepor; sem horário não
  se afirma conflito. É aviso, não bloqueio: pode ser de propósito.
- **Mudou as quadras depois do sorteio**: ao salvar, os jogos ainda NÃO
  encerrados passam para as quadras novas (`remapMatchCourts` +
  `remapModalityMatchCourts`), na mesma posição; jogo encerrado fica onde
  aconteceu. Se a QUANTIDADE de quadras mudou, nada é remapeado e a tela pede
  para re-sortear.
- Duplicar modalidade copia a lista; o controle de linhas do torneio lista as
  quadras que as modalidades usam (`tournamentCourts`); "Implementar este
  cenário" (docs/61 §12.4) dá a cada parte do mesmo turno as suas quadras, em
  sequência.
- Zero regra nova: `tournament_modalities` não tem lista fechada de campos.
  Conta das listas no núcleo (`core/domain/courtNumbers.js`).

## 18. Trocar duas pessoas de grupo depois do sorteio (2026-12-13)

O pedido do Flavio: "substituir pessoas que estão em grupos já sorteados por
outras pessoas de outros grupos e refazer os jogos dos grupos". Antes só dava
para MOVER alguém (o grupo de origem perde um, o de destino ganha um), e isso
regerava TODOS os jogos da fase, apagando todos os placares.

- **Onde**: aba Sorteio → **Editar grupos** → em cada pessoa, **"Trocar
  com…"** lista quem está nos OUTROS grupos. Vale nos dois ramos da aba (fase
  única e modalidade em várias fases) pelo MESMO componente,
  `GroupSwapSelect`. "Mover para" continua como era.
- **O que acontece** (`planGroupSwap`, `tournament/domain/groupSwap.js`): A
  vai para o grupo de B e B para o de A, cada um no LUGAR do outro, e os jogos
  dos dois são refeitos trocando um nome pelo outro — "A × X" vira "B × X",
  no mesmo horário e na mesma quadra. Como num grupo todos se enfrentam, isso
  devolve exatamente os jogos da nova composição, e a agenda não ganha
  conflito (cada um passa a jogar só no novo grupo).
- **Placares**: jogo de A ou de B volta a "agendado" e sem placar (o
  resultado foi com a outra pessoa). `rebuiltSwapMatch` mantém só a estrutura
  e o horário (id, fase, grupo, rodada, posição, horário, quadra, marca de
  exceção) e zera placar, W.O., vencedor, substituto, lucky loser e as etapas
  do confronto de equipes. Jogo dos dois grupos sem A nem B fica com o placar;
  os outros grupos não são tocados. A confirmação diz quantos jogos são
  refeitos e quantos placares voltam a zero ANTES de gravar, pela mesma conta
  que o serviço usa.
- **Quem pode ser trocado**: participante do mesmo tipo (atleta por atleta,
  dupla por dupla; numa dupla os membros também são trocados nos jogos que
  guardam os atletas). Recusa com o torneio bloqueado e quando a fase
  seguinte já foi gerada (a classificação desta já foi usada para formá-la).
- **Gravação**: `swapGroupEntrants` (`drawService.js`) grava num lote só os
  dois `tournament_groups` (`participants`, e `entrants` quando o grupo os
  tem) e os jogos refeitos (mesmo id); auditoria `group_entrants_swapped`.
  Zero campo, coleção, índice ou regra novos.

## 19. A modalidade diz o esporte (2026-12-15)

Com uma flag `sport_*` ligada, "Nova modalidade" pergunta o esporte no topo
(`SportPicker`, no esporte ativo de quem cria). O esporte é da modalidade:
o mesmo torneio pode ter categorias de esportes diferentes. Sem escolha, é
pickleball, e nada é gravado.

- **Trava**: com alguma inscrição não cancelada ou algum jogo, o esporte não
  muda mais (`updateModality` confere no banco e recusa com o motivo).
- **Só do pickleball**: formato de equipes, envio ao DUPR, pickleball
  adaptado e ranking oficial de federação. A modalidade de outro esporte não
  os oferece, e o serviço os zera.
- **Jogos**: cada jogo nasce com a cópia do esporte e fica fora de todo
  ranking e estatística de pickleball (`docs/18` §13).
- **Categoria e cabeças**: a categoria da modalidade usa os níveis do esporte
  dela (mais OPEN, que é como ela nasce), o nível de cada inscrito também, e
  os cabeças e o equilíbrio do sorteio saem do nível declarado naquele
  esporte, nunca do DUPR, do rating ou do nível de pickleball (`docs/62` §5I).
- **Placar**: cada fase tem o formato do esporte (melhor de 3 sets no tênis
  e no padel, com o 3º em match tie-break no beach tennis, pontos nos
  demais), escolhido em "Pontuação da fase". Ganha a parcial quem fez mais, e
  o que foge do formato é avisado no lançamento, nunca barrado. O match
  tie-break vale um set e um game, e a classificação conta games ("GF" e
  "GC") onde o esporte conta games. Os critérios de desempate são os mesmos
  (`docs/62` §5J).

Zero coleção, índice ou regra novos: `tournament_modalities.sport` e
`tournament_matches.sport`, opcionais.

## 20. Descrição com parágrafos e formatação (2026-12-16)

**O pedido.** A descrição do torneio (e da liga) aparecia como um bloco só na
capa, na página "Visão geral", na página pública `/p/:id` e nos cartões da
lista: as quebras de linha que o organizador digitou sumiam.

**O que mudou — sem flag, para todos (decisão do Flavio, 2026-12-16).**

- **Escrever.** A "Descrição" do torneio (criar e aba Geral da gestão) e as
  "Observações" da modalidade usam o MESMO editor da descrição de evento
  (`MarkdownEditor`, docs/59 §2), embrulhado em `CompetitionTextField`
  (`src/v2/components/competition/CompetitionText.jsx`): barra com título,
  negrito, listas, citação, link, tabela e linha, "Prévia" e contador.
  Limites: descrição 5.000 (`COMPETITION_TEXT_MAX`), observações da
  modalidade 2.000 (`MODALITY_NOTES_MAX`; eram 500). Enter quebra a linha;
  linha em branco começa parágrafo — a dica fica embaixo do rótulo.
- **Ler.** Quem desenha é UM componente: `CompetitionText` (=
  `MarkdownContent` com `preserveBreaks`, `skipHtml`, sem
  `dangerouslySetInnerHTML`). Na Visão geral o texto vai no bloco "Sobre o
  torneio" (`CompetitionAbout`, âncora `#torneio-sobre`, tom escuro por
  `tone="dark"`); na página pública, `ExpandableCompetitionText` mostra o
  primeiro parágrafo e "Ler a descrição completa".
- **Capa.** O hero mostra só um resumo (`textSummary`, `core/domain/richText.js`):
  o primeiro parágrafo que não é título, sem marcação, com as quebras simples
  mantidas, até 4 linhas / 280 caracteres. Se ficou texto de fora, aparece
  "Ler a descrição completa", que leva a `/torneios/:id/visao-geral#torneio-sobre`
  (`moreTo` do `CompetitionHero`).
- **Cartões e meta.** O cartão da lista e a descrição da página pública para
  buscadores usam `plainTextExcerpt` (uma linha, sem marcação); o
  calendário (.ics) leva o texto sem marcação, linhas mantidas (`stripMarkdown`).

**Liga.** O mesmo, com "Sobre a liga" (`#liga-sobre`) e capa em
`/ligas/:id#liga-sobre`; o servidor guarda até 5.000 (eram 2.000,
`functions/leagues.js`).

**Banco.** Zero coleção, regra, índice ou campo: o mesmo `description`
(e `notes`) em texto. **Nada migrado**: texto antigo, sem marcação, aparece
com as quebras de linha que já tinha (`preserveLineBreaks`). Avisos e
comunicados seguem texto simples (vão para notificação e WhatsApp).

## 21. Padrões de formato por número de inscritos (2026-12-16/17)

Pedido do dono: o torneio (e a plataforma, no Painel admin) guarda PADRÕES
que dizem como a modalidade é jogada conforme o número de inscritos — "até
3: juntar ou cancelar; 4 a 5: todos contra todos; 6 a 7: dois grupos e
mata-mata…" — e a modalidade escolhe um deles, um da plataforma ou configura
à mão. Plano aprovado em 2026-12-16 (fora do repositório:
`/mnt/project-files/torneios/plano-formatos-padrao.md`), em cinco partes.

**O que já existe (parte 1): só a regra, sem tela e sem banco.**
`tournament/domain/formatPatterns.js`:

- Um padrão = nome, descrição, a que serve (`applies.kinds`: simples,
  duplas, equipes; `applies.sport` opcional), o **mínimo** (`minimum.count`
  e `minimum.action`: a organização decide, cancelar, juntar ou jogar assim
  mesmo; `auto` = "fazer sozinho", só para cancelar e juntar), as **faixas**
  (`bands[]`: `from`, `to` — `null` = sem teto —, as MESMAS `stages[]` da
  modalidade, `match_duration_minutes` e uma nota), os valores que podem vir
  prontos para a modalidade (`defaults`: vagas, valor, quadras, DUPR,
  observações — `null` = em aberto) e se é público.
- `validatePattern`: faixa sobreposta é erro; buraco entre faixas é AVISO
  (aquele número fica para a modalidade); as fases de cada faixa passam por
  `validatePhases` para cada tipo de modalidade a que o padrão serve; a 1ª
  fase é conferida número a número da faixa (grupo com menos de 3, Americano
  que não fecha sem a exceção do complemento); entrada direta por lista de
  nomes é recusada e grupos escritos à mão só valem numa faixa de um número só.
- `patternOutcome(padrão, n)`: `below` (vale o mínimo), `band` (as fases da
  faixa) ou `open` (nenhuma faixa: fica para a modalidade);
  `simulatePattern` monta o quadro de vários números.
- `buildFormatRule` faz a FOTOGRAFIA que a modalidade vai guardar
  (`origin`, `pattern_id`, `version`, `name`, `snapshot`): mudar o padrão
  depois não muda modalidade já criada.
- Padrões de fábrica (`FACTORY_PATTERNS`, valem enquanto
  `platform_settings/tournament_formats` não existir — `platformPatterns`):
  **Padrão PickleRush** (simples e duplas: 4 ida e volta; 5–6 todos contra
  todos; 7–10 dois grupos + mata-mata com 3º; 11–12 três grupos + 2 melhores
  terceiros; 13–16 quatro grupos; 17–24 grupos de até 5; 25+ dupla
  eliminação), **Americano PickleRush** (simples: 4–5 grupo único; 8–10 e
  12+ em etapas, grupos de 4; desde a versão 2, 6–7 em grupo único e 11 em
  etapas com a exceção do **jogo de complemento** — docs/61 §3.1 — e nenhum
  número de 4 a 40 em aberto) e
  **Equipes PickleRush** (3–5 todos contra todos; 6–8 dois grupos + final;
  9+ grupos de até 4). Mínimo: 4 (3 nas equipes), a organização decide.
  Placar: o padrão da fase (11 pontos, vantagem de 2, 1 set).

**Parte 2: onde se montam os padrões (flag `tournament_format_patterns`,
desligada).**

- **No torneio**: aba **Padrões** da gestão (`?secao=padroes`, logo depois
  de Modalidades; só aparece com a flag — sem ela, o endereço cai na aba
  inicial). Grava a lista em `tournaments.format_patterns` pelo
  `updateTournament` de sempre (a regra do torneio já deixa a organização
  mudar o documento — nenhuma regra nova). Dá para copiar um padrão da
  plataforma para editar. Duplicar o torneio leva os padrões junto
  (`duplicatedTournamentFields`).
- **Na plataforma**: Painel admin → Torneios → **Formatos padrão**
  (`?tab=format-patterns`), lista em `platform_settings/tournament_formats`
  (`patterns`; leitura pública, escrita só do admin, como todo
  `platform_settings`). Sem lista gravada valem os de fábrica; "Voltar aos
  de fábrica" apaga a lista. Não depende da flag: o admin prepara antes de
  ligar. Toda gravação vai à Auditoria (`tournament_format_patterns_changed`).
  Leitura que falha mostra o erro e não oferece salvar (gravaria por cima).
- **A tela é UMA** (`v2/components/tournament/formatPatterns/`):
  `FormatPatternsManager` (lista, novo, editar, duplicar, remover, copiar) e
  `FormatPatternEditor` (nome, descrição, a que serve, esporte só com mais
  de um esporte liberado, mínimo e "fazer sozinho", faixas com o MESMO
  `PhasesEditor` da modalidade, o que vem pronto, público, e o simulador
  "com N inscritos fica assim", `outcomeLine`). Erros da `validatePattern`
  impedem usar o padrão; avisos só informam. Editar um padrão sobe a
  `version` (`withNextVersion`) só quando algo mudou.

**Parte 3: a modalidade escolhe o padrão e o segue até o sorteio** (mesma
flag).

- **No formulário da modalidade**, acima das fases, "De onde vem o formato"
  (`FormatRuleField`, carregado sob demanda): configurar à mão (como sempre),
  um padrão do torneio ou um da plataforma — só os que servem para o tipo e o
  esporte da modalidade (`patternsFor`). Escolhido, a modalidade grava a
  FOTOGRAFIA em `tournament_modalities.format_rule` (`buildFormatRule`) e as
  fases/duração da faixa do número de inscrições confirmadas agora
  (`followedBand`; abaixo do mínimo, a 1ª faixa). Numa modalidade nova, os
  `defaults` do padrão preenchem vagas, valor, quadras, DUPR e observações —
  e a pessoa pode mudar tudo. Se o padrão mudou depois da escolha, aparece
  "Usar a versão nova"; a modalidade segue a cópia que guardou até alguém
  tocar.
- **Seguindo o padrão, o editor de fases some**: o formato é o da faixa.
  "Editar as fases à mão a partir daqui" larga o padrão (`format_rule`
  vira `null`) e abre o editor com as fases que estavam valendo. Com a flag
  desligada, salvar uma modalidade que tinha padrão o mantém, a menos que
  as fases tenham sido mudadas à mão (aí o vínculo cai — senão o servidor
  desfaria a mudança).
- **O servidor acompanha os inscritos** (`tournamentFormatFollow`, gatilho
  em `tournament_registrations`, `functions/tournamentFormats.js`): quando
  uma inscrição entra, sai ou muda de modalidade, a modalidade com
  `format_rule` e **sem nenhum jogo** recebe as fases e a duração da faixa
  do número de inscrições ativas (confirmada ou com check-in) e
  `format_rule.applied_count`. Não grava se nada mudou. Com jogo criado,
  nunca mais mexe: depois do sorteio vale o que foi sorteado. A conta é
  `ajusteDoPadrao` (`functions/tournamentFormatsPolicy.js`), cópia de
  `followPatch` com teste de paridade número a número. Fora de qualquer
  faixa (buraco) ou sem padrão, nada é gravado.
- **Na aba Sorteio**, se o gatilho ainda não tiver alcançado (ou a lista de
  inscrições mudou agora), um aviso diz o formato que o padrão pede para o
  número atual e oferece **Aplicar antes de sortear** (`FormatRuleDrawNotice`,
  nos DOIS ramos — uma e várias fases —, acima do bloco). Só aparece com as
  inscrições e os jogos carregados e sem jogo nenhum.

**Parte 4: o mínimo de inscritos — juntar, cancelar, manter e desfazer**
(mesma flag; decisões do dono D3–D5 e o pedido de 2026-12-16 20:47: "local
apropriado para indicar com qual ou quais seriam juntados", "aviso no painel
e botão para autorizar", "possível desfazer").

- **O plano da modalidade** (`tournament_modalities.minimum_plan`, opcional,
  `normalizeMinimumPlan`): `count`, `action` (`ask` = avisar e a organização
  decide, `merge`, `cancel`, `keep`), `targets` (até 5 modalidades de
  destino, em ordem de preferência), `only_if_target_below` (só junta se a
  outra também ficou abaixo), `respect_capacity` (não passa das vagas do
  destino, padrão sim), `fallback` (sem destino que sirva: perguntar ou
  cancelar) e `auto` ("fazer sozinho" no encerramento, só para juntar e
  cancelar). Sem plano, vale o mínimo do padrão seguido (`effectiveMinimum`).
  No formulário é o `MinimumPlanField` (carregado sob demanda, logo depois de
  "De onde vem o formato"); os destinos oferecidos são só os COMPATÍVEIS
  (`mergeBlockers`: mesmo esporte e tipo, gênero e idade que aceitem quem
  vem — a feminina vai para a aberta, nunca para a masculina; 35+ vai para a
  livre, nunca o contrário), e o campo diz quantas ficaram de fora e por quê.
- **Quem conta**: inscrição confirmada, com check-in OU aguardando pagamento
  (`countsForMinimum`). Confere-se no **encerramento das inscrições** (D3).
- **A conta é UMA**: `planMinimum` (`tournament/domain/modalityMinimum.js`,
  cópia no servidor em `functions/tournamentMinimumPolicy.js` com paridade em
  400 cenários). Ela anda modalidade a modalidade levando em conta as
  junções que ela mesma já planejou (duas fracas que se juntam param de
  contar como "abaixo"). Destino que a organização não marcou é **sugestão da
  plataforma** (a mais abrangente: aberta antes de específica, depois a mais
  cheia) e nunca é feito sozinho (D2).
- **No Painel do torneio** (`?secao=resumo`), acima de "Precisa de você", o
  `MinimumBoard` (só com modalidades, inscrições e jogos carregados):
  "Modalidades abaixo do mínimo" com, para cada uma, o que o plano manda,
  **Juntar agora** (com escolha do destino entre os compatíveis e uma
  confirmação que diz quantas inscrições vão e o que acontece com quem já
  pagou), **Cancelar a modalidade** (motivo opcional, vai no aviso) e
  **Manter assim**; "Aplicar as N sugestões" quando há duas ou mais. Embaixo,
  "Junções e cancelamentos feitos", com **Desfazer** (até o destino ter
  jogo), **Reabrir** (até o torneio começar) e **Voltar a perguntar**. O
  "Precisa de você" ganha a linha "N modalidade(s) abaixo do mínimo".
- **Só depois de encerradas as inscrições** (pedido do dono, 2026-12-19):
  antes disso o número de inscritos ainda muda, então o quadro e a linha do
  "Precisa de você" não aparecem enquanto a janela estiver em rascunho,
  "em breve" ou aberta (`registrationsSettled`, `domain/registrationWindow.js`).
  O servidor confere de novo: `merge`, `cancel`, `keep` e `apply_all` são
  recusados enquanto o status é rascunho/publicado/inscrições abertas e o
  encerramento (`registration_closes_ms`) não passou. Desfazer e reabrir
  seguem livres.
- **Tudo pelo servidor**: callable `tournamentFormats`
  (`functions/tournamentMinimum.js`; ações `merge`, `unmerge`, `cancel`,
  `reopen`, `keep`, `apply_all`), só para quem organiza (criador,
  `tournament_admins`, admin da plataforma) e com a flag ligada. **Zero regra
  nova**: mexe nas inscrições de outras pessoas, então nunca pelo navegador.
- **Juntar (D5)**: as inscrições vivas mudam de `modality_id` e guardam
  `merged_from`, `merged_log_id` e, se a origem cobrava, `merged_fee_cents`
  (o valor da origem — com a sacola, nunca se cobra a diferença do destino
  mais caro). A origem fica `closed: { kind: 'merged', into, … }` e o destino
  guarda `merge_log[]` (ids das inscrições, quem, quando). Cada pessoa é
  avisada e pode pedir para sair. A tela mostra "Exceção à regra ·
  categorias juntadas" no destino (`ModalityClosedNote`).
- **Cancelar (D4)**: as inscrições viram `cancelled` com
  `cancel_origin: 'modality'` e `cancelled_prev_status`; com a sacola, quem
  pagou é sempre devolvido (a regra de "ficar com o valor depois do prazo"
  não vale quando quem cancelou foi a organização). A modalidade fica
  `closed: { kind: 'cancelled', reason, … }`.
- **Desfazer**: a junção volta as inscrições (as do `merge_log`) para a
  origem e marca a entrada `undone_at_ms` (nada é apagado); reabrir devolve
  cada inscrição à situação anterior. Os dois avisam as pessoas.
- **Modalidade fechada** (cancelada ou juntada) não recebe inscrição em
  nenhuma tela nem serviço (`modalityBlockReason`, `createRegistration`,
  inscrição de equipe) e, no Sorteio, aparece só com o aviso — nada de
  sorteio numa modalidade que não existe mais.
- **No encerramento** (`tournamentScheduleNotify`, quando o status vira
  `registrations_closed`): `aoEncerrar` faz o que o plano marcou "fazer
  sozinho" e manda UM aviso a quem organiza com o que foi feito e o que
  espera decisão, levando ao Painel.

**Parte 5: o padrão público, a ajuda e as dicas** (mesma flag, D8).

- **"Formato pelo número de inscritos"** (`TournamentFormatRules`,
  `v2/components/tournament/formatPatterns/`): os padrões do torneio marcados
  como públicos e os que alguma modalidade segue com a cópia pública, cada
  um com "Vale para: …" (as modalidades), o mínimo, a ação abaixo dele e as
  faixas. A lista sai de `publicPatternsOf(torneio, modalidades)`
  (`formatPatterns.js`) — zero banco: o documento do torneio e as
  modalidades que a página já leu. Aparece na Visão geral (depois do
  critério de classificação), na página pública `/p/:id` e na impressão;
  com as modalidades falhando, não aparece (não dá para dizer quais seguem o
  padrão). Sem nada público, não desenha nada: "não público" só quer dizer
  que não aparece. Como nas ligas, a flag gateia CRIAR, não ver — padrão
  público já gravado segue aparecendo com a flag desligada.
- `PatternSummary` saiu para um arquivo próprio, leve (sem o editor), que o
  editor, o campo da modalidade e as páginas públicas importam.
- **Ajuda**: artigo "Formatos padrão pelo número de inscritos"
  (`formatos-padrao`, `flags: ['tournament_format_patterns']`), na pista
  de `/torneios/*/gerenciar`. **Dicas**: guias `torneio-formatos-padrao`
  (aba Padrões → "Novo padrão", âncora `padroes-novo`) e
  `modalidade-padrao-formato` (`modalidade-padrao-formato`,
  `modalidade-minimo`, `painel-minimo`). A seção pública tem a âncora
  `torneio-formatos` (`#torneio-formatos`).

Com a parte 5 o plano está completo.

### 21.8 O padrão do torneio (2026-12-19)

Pedido do dono: se o torneio tem um padrão, a modalidade não precisa de
formato próprio — ela usa o padrão do torneio e as fases saem do número de
inscritos. Quem organiza escolhe se o padrão vale para todas, algumas ou
nenhuma modalidade; as demais têm **formato específico**.

- **Onde**: aba Padrões, cartão **Padrão do torneio**
  (`TournamentDefaultFormatCard`, âncora `torneio-padrao-do-torneio`): o
  padrão (do torneio ou da plataforma, ou "Nenhum") e uma chave por
  modalidade, com "Todas" e "Nenhuma". Modalidade fechada (juntada ou
  cancelada), já sorteada ou de tipo/esporte que o padrão não cobre fica
  travada, com o motivo.
- **Dados** (zero coleção, regra, índice ou função):
  `tournaments.format_default = { origin: 'tournament'|'platform', pattern_id }`
  (opcional) e, na modalidade que segue, a mesma `format_rule` de sempre com
  `from_tournament: true`. As fases e a duração saem da faixa do número de
  inscritos ativos (`defaultFollowPatch` → `followedBand`); depois o
  `tournamentFormatFollow` segue ajustando até o sorteio, como em qualquer
  padrão seguido. Tirar a modalidade do padrão (ou escolher "Nenhum") apaga
  só a `format_rule`: ela fica com formato específico, com as fases que tem.
- **Mudar o padrão do torneio** (revisão de 2026-12-19): editar, na lista da
  aba Padrões, o padrão que é o padrão do torneio leva a versão nova às
  modalidades que o seguem e não foram sorteadas, ao salvar
  (`TournamentFormatPatternsTab`) — elas não têm formato próprio. As que
  seguem um padrão por escolha própria continuam guardando a cópia. Trocar
  o padrão do torneio por um que não serve a uma modalidade que o seguia a
  passa a formato específico ao salvar o cartão (`defaultFollowPatch` devolve
  `{ format_rule: null }`), em vez de deixá-la marcada com o padrão antigo.
  Padrão da plataforma: a versão nova aparece no cartão como "N modalidades
  mudam ao salvar". O regulamento nomeia o padrão escolhido HOJE, nunca o de
  uma modalidade sorteada que seguia o anterior.
- **Na modalidade**: o campo do formato abre em "Seguir o padrão do torneio:
  {nome}" e diz que ela não tem formato próprio; as outras opções aparecem
  como "Formato específico: …". Modalidade nova já nasce seguindo o padrão
  do torneio (`formNovo`, quando o padrão cobre o tipo e o esporte). Padrão
  que não serve para a modalidade é dito em âmbar.
- **No regulamento** (§28, seção Formato): "O formato padrão deste torneio é
  …", quais modalidades o seguem e quais têm formato específico definido
  pela organização (`defaultCoverage`); a lista de padrões inclui os que
  alguma modalidade segue mesmo sem marcar como público
  (`publicPatternsOf(…, { includeUsed: true })`), porque fazem parte de como
  o formato é definido. A frase do mínimo diz que juntar ou cancelar só é
  decidido depois do encerramento. Com um regulamento já publicado, o
  Painel mostra "a configuração mudou" — é o esperado: publique a versão
  nova ou uma errata.
- Funções puras em `formatPatterns.js`: `defaultPatternOf`,
  `followsTournamentDefault`, `defaultRuleFor`, `defaultFollowPatch`,
  `defaultCoverage` (com testes).

## 22. As listas do torneio: faixa etária, idade, nível, gênero e formato (2026-12-16)

Pedido do Flavio: a lista de faixas etárias da plataforma é o padrão, e cada
torneio pode montar a sua (e as outras listas). O plano aprovado está em
`/mnt/project-files/torneios/plano-listas-do-torneio.md` (fora do
repositório) e sai em partes; esta seção diz o que JÁ existe.

### 22.1 A fonte única da faixa etária

`modules/tournament/domain/tournamentLists.js` responde o que a faixa de uma
modalidade quer dizer:

- **Catálogo** (`AGE_BRACKETS`, ids gravados, nunca renomeie): Open, Sub-10,
  Sub-12, Sub-14, Sub-16, Sub-18, Sub-19, 19+, 30+, 35+, 40+, 45+, 50+, 55+,
  60+, 65+, 70+, 75+, 80+, 85+ e 90+. "Sub-N" é até N−1 anos (o Sub-19 de
  sempre é 18 anos ou menos, como nas confederações brasileiras); "N+" é N
  anos ou mais (`AGE_RULE`).
- **Lista padrão** (`DEFAULT_AGE_LIST`): a de sempre — Open, Sub-19, 35+,
  50+, 60+, 70+. É o que o seletor da modalidade oferece hoje
  (`ageCategoryChoices`, com a regra ao lado: "Sub-19 · até 18 anos"); a
  faixa que a modalidade já tem entra sempre.
- **Linha própria do torneio**: `age_category: 'custom'` com a fotografia
  `age_label`/`age_min`/`age_max` na modalidade (`ageCategoryFields`, usado
  por `createModality`/`updateModality`; voltar ao catálogo apaga a
  fotografia). Linha sem nome, sem regra ou com mínimo > máximo não é aceita,
  e uma gravada inválida nunca barra ninguém. A tela para criar a linha
  própria é a próxima parte (aba Listas).
- **Mostrar** é `ageCategoryText(modalidade)` / `ageCategoryLabel(id)`;
  **conferir idade** é `ageCategoryOf`. Ler `AGE_CATEGORY_LABELS` fora da
  fonte é reprovado pelo guarda `src/core/guards/listasDoTorneio.test.js`
  (para a linha própria, o mapa daria vazio).

### 22.2 Como a idade é contada (aba Geral)

Com a flag `tournament_lists` (default OFF), a aba Geral do torneio ganha
"Idade nas faixas etárias", com duas opções que valem para **todas** as
modalidades com faixa etária (pedido do Flavio, 2026-12-16):

| `tournaments.age_ref` | Quando a idade é contada |
|---|---|
| ausente ou `today` | **Idade na inscrição** — a de sempre |
| `dec31` | **Idade no ano** — a idade que a pessoa completa até 31/12 do ano do torneio (ano de `starts_at`; sem data, o ano de agora) |

`dec31` é a regra da USA Pickleball (idade em 31/12 do ano do torneio) e a
convenção das confederações brasileiras. Torneio criado com a flag ligada já
nasce `dec31`; salvar a aba Geral só grava `age_ref` quando ele muda. A conta
é `ageReferenceDate`, usada por `evaluatePlayerEligibility(m, perfil,
{ tournament })`; com `dec31` a mensagem diz a data ("exige idade mínima de
50 anos em 31/12/2027"). Inscrição já feita não é refeita. Como antes, a
conferência de idade é um aviso da tela de inscrição (a organização pode
inscrever fora da faixa), não uma regra do banco.

### 22.3 O que repercute fora do torneio

- **Ranking oficial da federação**: a classe é `gênero_idade_formato`. Faixa
  do catálogo vai como sempre. A **linha própria é exceção à regra** e não
  vai: o botão "Enviar ao ranking oficial" vira o aviso "Exceção à regra ·
  faixa etária própria", `sendFederationResult` recusa e o servidor
  (`faixaPropria` em `functions/federationRanking.js`) não lança pontos.
- **Carreira**: o seletor de idade da Carreira segue com a lista padrão (os
  mesmos ids); os nomes saem de `ageCategoryLabel`.
- **Duplicar torneio** copia `age_ref` e, na modalidade, a fotografia da
  linha própria.

Zero coleção, índice ou regra novos: `tournaments.age_ref` e
`tournament_modalities.age_label`/`age_min`/`age_max`, opcionais. Nada antigo
foi migrado.

### 22.4 A aba Listas e o padrão da plataforma

Com a flag `tournament_lists`, Gerenciar torneio ganha a aba **Listas**
(`?secao=listas`, `V2TournamentListsTab`, carregada sob demanda; flag
desligada, o endereço cai em Geral). Para cada lista que o seletor da
modalidade usa — **faixa etária**, **nível** (uma por esporte do torneio),
**gênero** e **formato** — a organização escolhe "Usar o padrão" ou "Lista
própria do torneio":

- **Faixa etária**: itens do catálogo (Sub-10 a Sub-19, Open, 35+ a 90+), os
  pacotes prontos (`AGE_PRESETS`: padrão, juniores Sub-10 a Sub-18, seniores
  de 5 em 5 anos) e linhas próprias com nome e idade mínima e/ou máxima. A
  ordem da lista é a ordem do seletor (↑ ↓, até `LIST_MAX_ITEMS` = 30).
- **Nível**: as categorias do esporte (`modalityLevelOptions`), em qualquer
  ordem, e categorias próprias só com o nome. A modalidade grava
  `skill_level: 'other'` + `level_label` (≤ 40), o mesmo `other` que já
  existia; a plataforma não confere o nível de quem se inscreve nela.
- **Gênero** e **formato**: quais aparecem (ao menos um fica marcado). O
  formato "equipes" segue de fora quando o esporte não tem equipes.

Gravado em `tournaments.lists = { v: 1, age: { items }, level: { <esporte>:
{ items } }, gender: { items }, format: { items } }`, tudo opcional e
normalizado por `normalizeTournamentLists` (lista ausente = o padrão; o
conjunto inteiro de gênero/formato é gravado como padrão). Quem vale é
`resolveTournamentLists(torneio, padrão, { on })`: flag desligada ⇒ as listas
de sempre; senão a do torneio, depois a do admin, depois a de sempre.

**O seletor da modalidade** (`V2TournamentModalitiesTab`) lê as listas por
`useTournamentLists` e monta as opções por `ageCategoryChoices`,
`modalityLevelChoices`, `genderChoices` e `formatChoices`. Uma regra não pode
regredir: **o valor que a modalidade já tem aparece sempre**, mesmo fora da
lista — tirar um item da lista nunca apaga nem troca o que foi gravado. A
modalidade nova nasce com o primeiro item de cada lista. A linha própria
vira na modalidade a fotografia `age_category: 'custom'` + `age_label`/
`age_min`/`age_max` (§22.1); mudar a lista depois não muda a modalidade. A
aba mostra quantas modalidades usam cada item (`listUsage`).

**O padrão da plataforma**: Painel admin → Torneios → **Listas padrão**
(`AdminTournamentListsTab`, não depende da flag) grava
`platform_settings/tournament_lists = { v, age?, level?, updated_at,
updated_by }` (só faixa etária e nível; regra de `platform_settings` que já
existia: lê todo mundo, escreve o admin) e registra
`tournament_lists_default_changed` na auditoria. Sem o documento vale o de
sempre; com ele falhando a aba Listas avisa e usa o de sempre.

**Duplicar torneio** copia `lists`; a modalidade copia `level_label`.

Zero coleção, índice ou regra novos: `tournaments.lists`,
`tournament_modalities.level_label` e o documento
`platform_settings/tournament_lists`, todos opcionais. Nada migrado.

### 22.5 Perguntas da inscrição e a planilha das respostas

Na mesma aba Listas (mesma flag), o cartão **Perguntas da inscrição**
(`QuestionsEditor`) monta até 10 perguntas: escolher uma opção (até 12
opções, separadas por vírgula), sim ou não, ou resposta curta (até 200
caracteres), cada uma obrigatória ou não. O cartão avisa que a LGPD trata
saúde, religião e documentos como dados sensíveis e aponta a pergunta que
parece pedir um deles (`sensitiveQuestions`; avisa, não bloqueia). Salvar
grava `tournaments.registration_questions` (`normalizeQuestions`, ids `q1…`
estáveis: o id é a chave das respostas já gravadas, então mudar o texto de
uma pergunta não perde respostas).

**Quem se inscreve** responde no formulário da modalidade
(`ModalityRegistrationDialog` → `RegistrationQuestionFields`): as perguntas do
jogador A e, na dupla, as do jogador B "se souber". As obrigatórias só valem
para o jogador A e só para o atleta — quem organiza pode inscrever sem as
respostas. O serviço (`createRegistration`) confere as respostas pelas
perguntas LIDAS DO BANCO e grava `{ a, b }` em
`tournament_registrations/{rid}/private/answers` (`registrationAnswersService`),
a mesma subcoleção privada do contato: lê e grava quem organiza e quem é da
inscrição; o documento público da inscrição não muda. Falhou a gravação das
respostas, a inscrição fica (como o contato).

**Quem organiza** vê na aba Inscrições o resumo "Respostas das perguntas"
(`RegistrationAnswersSummary`: quantas pessoas pediram cada opção, contando os
dois lados das inscrições confirmadas) e baixa as respostas na planilha de
sempre ("Exportar inscrições"), com uma coluna por pergunta e jogador. Resposta
que não deu para ler é dita no resumo e no aviso da planilha — nunca vira
"ninguém respondeu".

Não faz (ainda): a inscrição por **equipes** não tem as perguntas, e o atleta
não edita as respostas depois de enviar (quem organiza vê o que foi enviado).
Duplicar o torneio copia as perguntas, nunca as respostas. Zero regra, índice
ou coleção novos.

### 22.6 Gerar modalidades a partir das listas

Com a flag ligada, a aba Modalidades ganha **Gerar modalidades** (só quem
organiza, e só com a lista de modalidades carregada — sem ela a prévia diria
que nenhuma existe). O diálogo (`GenerateModalitiesDialog`, carregado sob
demanda) mostra as listas do torneio como caixas de marcar — formato (sem
equipes, que seguem uma a uma em "Nova modalidade"), gênero, faixa etária e
nível do esporte escolhido — com o primeiro item de cada uma já marcado, mais
vagas e valor da inscrição comuns a todas (opcionais).

A prévia é a conta pura `generateModalities` (`domain/modalityGenerator.js`):
uma linha por combinação, com o nome montado das partes ("Duplas Masculino
50+ 3.5"; a faixa "Open" não entra no nome) e editável, e uma caixa para
desmarcar. Simples misto não existe e fica de fora (a prévia diz quantas);
nome igual ao de uma modalidade que já existe, ou repetido no lote (sem
diferença de maiúscula e espaço), aparece "já existe" e nasce desmarcado; acima
de 60 combinações a prévia corta e avisa. Os campos de idade e de
nível saem de `ageChoiceFields`/`levelChoiceFields` — os mesmos de "Nova
modalidade", então a faixa própria e a categoria própria valem igual.

**Criar** chama o mesmo `createModality` de "Nova modalidade", uma por vez,
com a fase padrão do formato (`defaultPhase`) e o esporte escolhido; o botão
diz "Criando X de N". Se uma falhar, para ali e diz quantas já foram criadas
(as criadas ficam; nada é desfeito). Depois cada modalidade se edita como
qualquer outra. Zero regra, índice ou campo novos.

## 23. Inscritos e vagas de cada modalidade (2026-12-17)

**O defeito.** A página da modalidade listava só "Inscritos confirmados" para
todo mundo, inclusive para quem organiza: a inscrição aguardando pagamento (a
sacola cria a inscrição como `pending_payment`, docs/64) só aparecia no
Financeiro. E o cartão da modalidade enchia a barra pelas confirmadas enquanto
o "lotado" contava as pendentes.

**Hoje.** A conta é UMA, `tournament/domain/registrantsView.js`, e a peça
`ModalityRegistrants` (`src/v2/components/tournament/`) desenha — na aba
Inscrição da modalidade (`/torneios/:id/modalidade/:mid?aba=inscricao`) e na
página pública `/p/:id`:

- **Vagas, sempre e para todos** (`modalitySeats`, sobre
  `countOccupiedRegistrations`): "12 de 16 vagas ocupadas · 4 livres", e
  quantas estão confirmadas, aguardando pagamento ou confirmação e na lista de
  espera. Pendente ocupa vaga. O cartão da modalidade (Visão geral) usa a
  mesma conta na caixa "Vagas" e leva a "Ver inscritos".
- **Quem organiza** (criador, `tournament_admins`, admin da plataforma) vê
  todas as inscrições ativas, com a situação de cada uma (confirmada, check-in,
  aguardando pagamento, pagamento informado, nº da lista de espera) e o atalho
  "Gerir inscrições". Sem flag: é a correção.
- **A própria pessoa** vê sempre a sua inscrição, com a situação.
- **O público** vê o que o torneio escolheu em
  `tournaments.registrants_visibility` (opcional; aba Geral → "Inscritos
  visíveis ao público", flag `tournament_registrants_view`, default OFF):
  `confirmed` (padrão e o de sempre: nomes dos confirmados), `all` (nomes de
  todos com a situação — para quem procura dupla ou adversário) ou `count`
  (só os números). Ausente ou flag desligada = `confirmed` na página da
  modalidade; na `/p/:id`, com a flag desligada, só os números (a página não
  mostrava nomes antes do sorteio).

**O que é e o que não é sigilo.** `tournament_registrations` segue com leitura
pública (o quadro, a impressão e o telão leem dali) e o sorteio mostra os
nomes de qualquer jeito: "só os números" é uma escolha de TELA, não segredo
no banco — o texto da configuração diz isso. Contato, e-mail, telefone e
nascimento nunca aparecem (moram em `private/`). Zero regra, índice ou
coleção nova.

**Admin da plataforma.** `useIsTournamentAdmin` passa a responder sim para o
admin da plataforma, então ele abre a gestão de qualquer torneio (a regra e o
servidor já o deixavam editar) e escolhe a visibilidade como quem organiza.

## 24. Transferir uma inscrição para outra modalidade (2026-12-17)

Pedido do Flavio: "o admin do torneio deve ter um meio de transferir a
inscrição do atleta/dupla para outra modalidade, no painel de administração dos
inscritos". **Sem flag, zero regra, índice ou campo novos.**

**Onde**: gestão do torneio → aba **Inscrições** → ícone ⇄ ("Transferir para
outra modalidade") na linha da inscrição. Só aparece para quem organiza, com o
torneio tendo mais de uma modalidade e a inscrição não cancelada nem desistente.
O diálogo (`TransferRegistrationDialog`, carregado sob demanda) lista as outras
modalidades, cada uma com as vagas e com **o que impede** a troca (e por quê) ou
**os avisos** — e só deixa confirmar uma que recebe a inscrição.

**A conta é uma só**, `checkTransfer` (`domain/registrationTransfer.js`): a tela
a usa para mostrar, e o serviço `transferRegistration`
(`services/registrationService.js`) a refaz com o banco relido (inscrição, as
duas modalidades, as inscrições do destino, os jogos do torneio e os grupos da
origem) antes de gravar. Impede:

- inscrição cancelada ou desistente (faz-se uma nova);
- modalidade de destino cancelada ou juntada (`isModalityClosed`);
- formato diferente (simples, duplas, equipes) ou outro esporte;
- inscrição que já está em jogo sorteado ou em grupo gravado da origem — sair
  dali deixaria a chave com um buraco; refaz-se o sorteio sem ela primeiro;
- jogador que já tem inscrição ativa no destino;
- gênero que não serve no destino (`genderRegistrationErrors`).

Avisa (e deixa seguir): destino lotado (a inscrição entra na **lista de
espera**), destino já sorteado (fica fora dos jogos até refazer o sorteio),
valor da inscrição diferente (sem a sacola) ou "a sacola recalcula sozinha"
(com ela: o gatilho `tournamentBagSync` olha `modality_id`), faixa etária
diferente e nível pela tabela de padronização (docs/13 §9): acima é permitido,
abaixo é exceção da organização.

**O que muda no documento**: `modality_id`, `seed: null` e, com o destino
lotado, `status: 'waitlist'`. Jogadores, contato privado, respostas e
pagamento seguem os mesmos. Fica um `audit_logs` `registration_transferred`
(origem, destino, status) e os jogadores com conta recebem o aviso "Inscrição
transferida". A regra de `tournament_registrations` já deixa quem administra o
torneio gravar a inscrição dele.

Na mesma aba, cada linha diz quando o nível registrado do jogador não confere
com a categoria (`registrationLevelGaps`): "acima — é permitido" em cinza e
"Exceção à regra: … joga abaixo do nível registrado" em âmbar (só quem
organiza inscreve abaixo, decisão do Flavio de 2026-12-17).

Testes: `registrationTransfer.test.js`.

## 25. A página do torneio sem repetição, e "Classificação" (2026-12-17)

Pedido do Flavio, com a página de um torneio real na mão: o local da capa era
o da aba Geral e não o da aba Local; o segundo cartão repetia local, datas,
prazo e acesso com a frase "Tudo o que atletas e organização precisam ler
primeiro" (que, numa página publicada, só passa insegurança); e o cartão do
desempate dizia "Como o **ranking** é calculado" — o que ele explica é a
**classificação** da competição.

**O nome certo.** A ordem dos inscritos dentro de um torneio é a
**classificação** (em inglês, *standings*); "ranking" é a lista da
plataforma entre torneios (docs/18). Os regulamentos brasileiros falam em
"classificação" e "critérios de desempate", e as regras oficiais chamam a
ordem do grupo de *standings* e os critérios de *tiebreakers* (USA Pickleball,
regra 12.C.4; Pickleball Canada 2026). Por isso: a aba `?tab=ranking` se chama
**Classificação** (o valor da URL segue, é contrato), o cartão é "Como a
classificação é definida" (`TiebreakCard`), e os textos de duplicar, arquivar,
inscrições e histórico dizem "classificação". Quando **todas** as modalidades
são chave (mata-mata) e nenhuma é de equipes, o cartão não lista critérios de
desempate: diz que avança quem vence cada jogo, até a final.

**Os critérios são os que a organização escolheu** (pedido do Flavio,
2026-12-17: "o texto não pode ser padrão e imutável"). O cartão lista a ordem
de `tournamentTiebreakSummary` (a do torneio, aba Geral → Classificação e
desempate; no torneio antigo, a das fases) e diz de onde ela veio, por
`tiebreakPresetOf` (`core/domain/tiebreak.js`): "Ordem de desempate escolhida
pela organização: Oficial (USA Pickleball)" (ou outra ordem pronta), "montada
pela própria organização" quando não bate com nenhuma pronta, e "a organização
não mudou a ordem, então vale a da plataforma" quando o torneio não tem ordem
gravada. O rodapé só cita o confronto direto quando ele está na ordem. As
modalidades de equipes têm critérios do formato, que a organização não muda, e
o cartão diz isso. Na liga, o cartão diz se a ordem é da organização da liga
(`standings.tiebreak_order`) ou a padrão.

**Uma informação, um lugar.**

| O quê | Onde fica | Saiu de |
|---|---|---|
| Local | capa (fato "Local", link para o cartão) + cartão Local da Visão geral (mapa) | "Local da competição" do cartão escuro |
| Datas | capa (`tournamentPeriodLabel`, "17 – 18 de jan. de 2027", `formatRange` no idioma ativo) | "Datas" do cartão escuro |
| Inscrições | selo de situação + fato "Inscrições" ("Até qua., 06 de jan., 20:42", `registrationFactText`) | "Inscrições até" do cartão escuro e a nota "Inscrições abertas até…" |
| Acesso (público/privado) | só quem organiza vê o selo, e a aba Geral | selo para todos + "Acesso" do cartão escuro |
| Modalidades | a lista da Visão geral | os atalhos sob a capa (seguem nas OUTRAS abas) e o quadro "Modalidades" |
| Texto completo | "Sobre o torneio", só quando há mais que o primeiro parágrafo (`textSummary().more`) | — |

O cartão escuro da Visão geral saiu no §26: as inscrições confirmadas foram
para a linha sob "Escolha sua modalidade" e as regras do jogo para o cartão
recolhido "Regras e classificação". A liga recebeu a mesma limpeza (`LeagueOverview`: saíram o título, as
inscrições, o acesso, o local e a pontuação, que o cartão do critério já
mostra). Na gestão, a faixa escura "Hub administrativo · Controle a operação
do torneio/da temporada" saiu para quem organiza (o cabeçalho "Gestão do
torneio/da liga" já diz onde a pessoa está; ela fica no torneio de evento e
para a equipe, onde explica algo), e a aba Geral perdeu os três números que
repetiam o selo, o campo Acesso e a aba Equipe ("Dados do torneio" e
"Situação do torneio" no lugar dos títulos de antes).

**Inscritos da modalidade** (§23): a linha das vagas não repete "Inscritos:"
(o título já diz), o detalhe "N confirmadas" só aparece quando há pendente ou
lista de espera, e "só os números" é dito uma vez.

O local é UMA conta, `resolvedPlace` (docs/66 §6). Testes:
`venuePlace.test.js`, `tournamentPeriod.test.js`.

## 26. A página do torneio guia o jogador até a inscrição (2026-12-17)

Pedido do Flavio: "há muitas informações na cara… precisa de um design que
guie o usuário a se inscrever, a encontrar o que ele quer saber, mas que não
encha de informações que talvez ele ainda nem queira saber" e "pense como um
jogador que procura o torneio para se inscrever". O que o jogador procura,
nesta ordem (pesquisa: Ticket Tailor e asp.events sobre páginas de evento,
Baymard sobre venda de ingressos, as páginas de torneio do
pickleballtournaments.com, USA Pickleball Nationals e RunSignup): **posso
jogar e quanto custa** (modalidades, nível, idade, valor, vagas), **quando e
onde**, **até quando me inscrevo** — e só depois regras e desempate. As boas
páginas têm UM botão principal visível sem rolar, um botão fixo no celular e
revelam o detalhe aos poucos.

**O que mudou na `/torneios/:id` (Visão geral)** — `V2Tournament.jsx` e
`V2OverviewBlock.jsx`; `/p/:id` (V1) ficou como estava nesta parte (redesenhado na §27):

- **Capa** (opcional): a imagem que a organização sobe em Gerir → Geral →
  "Capa e patrocinadores" (`TournamentPageImagesCard`) aparece no topo da
  capa escura (`CompetitionHero` prop `cover`; 16:9 no celular, 3:1 no
  computador). Lida só por `coverOf` (`tournament/domain/coverImage.js`,
  que aceita só link do Storage do projeto e exige a descrição). Medidas
  ditas antes do envio (`TOURNAMENT_COVER_SPEC`: 1800 × 600 ideal, mínimo
  900 × 300, até 1 MB, máx. 5 MB; o celular mostra só o meio).
- **Um botão principal** na capa, escolhido pela situação: "Minha
  participação" (quem já está inscrito, com `tournament_personal_view`),
  "Ver modalidades e se inscrever" (inscrições abertas e há modalidade),
  "Jogos e resultados" (em andamento ou encerrado) ou "Ver modalidades".
  Ele rola até a lista (`rolarAte`) ou leva à Visão geral com
  `#torneio-modalidades`. Ao lado só "Compartilhar link"; código, calendário,
  visão pública e telão foram para o menu **"Mais"**.
- **Modalidades primeiro**: a Visão geral abre em "Escolha sua modalidade"
  (`#torneio-modalidades`) com uma linha de resumo — quantas modalidades,
  quantas inscrições confirmadas e, com inscrições abertas, o valor
  (`entryPriceText(entryPriceRange(…))`: "Inscrição gratuita", "A partir de
  R$ 60,00"…; com a sacola, a faixa da sacola). Depois vêm patrocinadores,
  "Sobre o torneio" + Local lado a lado no computador, a premiação e, no fim,
  **"Regras e classificação" recolhido** (regras do jogo, como a
  classificação é definida e os formatos). O link `#torneio-criterio` ou
  `#torneio-formatos` abre o cartão sozinho.
- **Barra fixa no celular** (`TournamentRegisterBar`): com inscrições
  abertas, na Visão geral, para quem ainda não está inscrito — "Inscrever-se",
  o valor e o prazo, e "Ver modalidades". Some quando a lista já está na tela
  ou acima dela (`IntersectionObserver`), para não cobrir o que a pessoa lê.

Zero coleção, zero regra, zero índice. Campos novos opcionais em
`tournaments`: `cover_image_url`, `cover_image_alt`, `cover_image_path`,
`cover_image_width`, `cover_image_height` (docs/05). Duplicar leva a capa e a
descrição dela. Testes: `coverImage.test.js`, `bagPriceView.test.js`.

## 27. A credencial do torneio, nas duas páginas (2026-12-18)

Pedido do Flavio: "Quero um redesign moderno, responsivo, interativo, fácil de
compreender e de usar… Página publica e página da plataforma mesmo". A §26
pôs as modalidades primeiro; esta parte refaz o topo das DUAS páginas — a do
aplicativo (`/torneios/:id`, `V2Tournament.jsx`) e o link público
(`/p/:id`, `src/pages/PublicTournament.jsx`) — com as mesmas peças.

- **A credencial** (`TournamentPass.jsx`, regra pura em
  `tournament/domain/tournamentPass.js`, com teste): o cartão que, no
  computador, fica na coluna da direita da capa e sobe sobre a imagem; no
  celular, logo abaixo do nome. Diz o MOMENTO (`passMoment`: rascunho, em
  breve, inscrições abertas, encerradas, em andamento, encerrado,
  cancelado), um contador em destaque ("Encerram em 19 dias", "Abrem em 3
  horas", "Começa amanhã" — `passCountdown`), o valor (`entryPriceValue`),
  as vagas que sobram com a barra de preenchimento (`passSeats`, sobre
  `finderStatsFrom`; consulta que falhou ⇒ não afirma vagas) e UM botão
  verde-limão escolhido por `passAction`. Âncora `#torneio-credencial`, dica
  `data-dica="torneio-credencial"`; o botão segue `torneio-chamada`.
- **`CompetitionHero`** ganhou `meta` (datas e local sob o nome) e `aside`
  (a credencial). Sem `aside` (a liga) nada muda. `moreTo` que começa com
  `#` vira âncora da própria página.
- **Página do aplicativo**: quem organiza vê uma faixa própria acima da capa
  ("Você organiza este torneio" e "Gerenciar torneio"); a capa fica para
  quem chega para jogar. Ações da capa: Compartilhar, Adicionar à agenda e
  "Mais". No explorador de modalidades, agrupar e ordenar foram para o
  diálogo Filtros ("Organizar a lista"), e cada linha mostra nome e valor em
  cima, os detalhes embaixo e "serve para você" e vagas no pé. O valor saiu
  do resumo (está na credencial). A barra fixa do celular diz "Escolher
  modalidade".
- **Link público `/p/:id`**: a mesma capa (com a imagem) e a mesma
  credencial. Com inscrições abertas, o botão é "Inscrever-se no torneio" e
  leva a `/torneios/:id/visao-geral#torneio-modalidades` (sem conta, passa
  pelo login e volta); em andamento, "Jogos e resultados"/"Ver a
  classificação" rolam até as modalidades. Ordem: capa → Modalidades →
  patrocínio → local → premiação → regras → "Sobre o torneio" (o texto
  inteiro, só quando a capa mostra só o começo) → fotos. Cada modalidade
  mostra **uma parte por vez** — Classificação, Chave, Jogos, Inscritos —,
  só as que têm o que mostrar; abre na classificação (ou na chave) quando há
  jogo e nos inscritos antes disso. No celular, a barra fixa
  (`TournamentRegisterBar`, `withNav={false}`, "Continuar") aparece depois
  que a credencial sai da tela. Saíram do topo o código, a situação repetida
  e o selo "Visão pública". Impressão e telão não mudaram.

Zero coleção, zero regra, zero índice, nenhuma flag nova. Pesquisa que
orientou (páginas de evento que vendem): um botão principal acima da
dobra, barra fixa no celular, preço/vagas/prazo cedo e o resto sob pedido —
tickettailor.com, asp.events, baymard.com (event ticketing UX),
pickleballtournaments.com, usapickleball.org (nationals FAQ).

## 28. O regulamento do torneio (2026-12-18, flag `tournament_regulation`)

Pedido do Flavio: o torneio precisa de uma página de regulamento, e a gestão
de um espaço para construir, importar e aprovar o regulamento — com um modelo
padrão que leve em conta toda a configuração do torneio. O plano aprovado
(`/mnt/project-files/torneios/plano-regulamento-do-torneio.md`, fora do
repositório) tem quatro partes, e **as quatro existem**: 1 (modelo gerado),
2 (rascunho, aprovação, versões e erratas), 3 (página pública, aceite e aviso
no Painel) e 4 (aprovação da federação, modelo do admin e ajuda, §28.3).

**O modelo gerado** é a régua pura `buildRegulation({ tournament,
modalities, dayRules })` (`tournament/domain/regulation.js`, com teste). Ela
devolve `{ sections: [{ id, title, blocks, fingerprint }] }` e **não lê nada
do banco**: tudo sai do torneio e das modalidades que a tela já tem, pelas
MESMAS funções que as telas usam — `describePhaseRules`/`normalizePhases`
(fases), `tournamentTiebreakSummary`/`describeTiebreakOrder` (desempate),
`describePhaseExceptions` (exceções), `effectiveMinimum`/`isModalityClosed`
(mínimo, juntar e cancelar), `publicPatternsOf`/`describeStages` (formato que
depende do número de inscritos), `ageCategoryOf`/`ageReferenceText` (faixa
etária), `modalityLevelLabel`, `bagOf`/`modalityPriceView`/`tiersText`
(valores e devolução da sacola), `awardsOf`/`awardsByModality` (premiação),
`resolveStageScoringConfig`/`phaseScoringLine` (contagem), `resolvedPlace`
(local), `isDefaultSport` (outros esportes) e `federation_sanction`
(chancela, ranking oficial, filiados). Nunca escreva a regra de novo no
regulamento: mudou a régua, o texto muda junto.

As 21 seções, nesta ordem (`REGULATION_SECTIONS`; os ids serão gravados nas
próximas partes — nunca renomeie): apresentação, regras do jogo, modalidades
e categorias, quem pode jogar, inscrições, valores e pagamento, desistência,
transferência, mínimo de inscritos/junção/cancelamento, formato de disputa,
cabeças de chave e sorteio, desempate, horários/chamada/W.O., exceções,
ranking/rating/DUPR/federação, premiação, local, conduta/arbitragem/protestos,
imagem e dados pessoais, antidopagem (só no torneio chancelado) e alterações.
Seção sem dado **some** (sem premiação, sem exceção, sem mínimo…); nada é
inventado. Modalidades com as mesmas fases aparecem juntas no formato. Fatos
que o texto afirma, conferidos no código: só a organização cancela e
transfere inscrição; transferir depois do sorteio pede novo sorteio; os
cabeças vão um por grupo antes dos demais e os byes vão aos melhores cabeças;
confronto direto entre quem não se enfrentou é pulado; torneio privado não
conta no ranking.

As **regras do dia** (W.O. 15 min, aquecimento 2 min, 1 tempo técnico,
autoarbitragem, remarcação só por acordo, protesto em 30 min) são
`DAY_RULES_DEFAULTS`; o rascunho guarda só o que quem organiza mudou
(`dayRulesOf` completa com o padrão) e cada uma pode ser "não dizer nada"
(número `null`, texto vazio) — a seção some ou perde a frase.

Cada seção leva uma **impressão** (`fingerprint`, FNV-1a dos DADOS que a
geraram, não do texto): é o que as próximas partes vão comparar para avisar
"a configuração mudou depois da aprovação".

**Na gestão**: aba **Regulamento** (`?secao=regulamento`,
`TournamentRegulationTab`, lazy), depois de Resultados. Mostra o modelo com
índice (`RegulationDocument`, o mesmo desenho que a página pública vai usar),
"Copiar o texto" (`regulationText`) e "Imprimir ou salvar em PDF" (a folha
`cartao-folha-raiz recibo-folha`, sempre no claro). Modalidades que não
carregaram ⇒ `V2ErrorState`, nunca um regulamento sem elas. A equipe vê a aba
com a atribuição nova **Regulamento** (`regulation`, nos dois lados:
`eventTeam.js` ↔ `functions/eventTeamPolicy.js`).

### 28.1 Rascunho, aprovação, versões e erratas (parte 2)

**Tudo pelo servidor**, sem regra nova no Firestore: ações `reg_get`,
`reg_save`, `reg_submit`, `reg_approve`, `reg_return` e `reg_errata` da
callable `eventManage` (`functions/tournamentRegulation.js`, régua em
`functions/tournamentRegulationPolicy.js`; limites com paridade contra
`tournament/domain/regulationDraft.js` em `tournamentRegulation.parity.test.js`).
Quem entra é `resolveTarget` com o alvo `tournament` e a área `regulation`;
**aprovar, devolver e publicar errata só quem organiza** (criador,
`tournament_admins`, admin da plataforma) — a equipe com a área prepara e
envia, mas não aprova. Com a flag desligada, tudo é recusado.

**O rascunho** (`tournament_regulations/{tid}`, sem regra) tem a origem —
`generated` (o modelo), `external_text` (texto próprio com formatação,
Markdown, até 60 mil caracteres) ou `external_pdf` (PDF até 10 MB) —, as
regras do dia mudadas, o texto editado por seção (`edits`, só ids de
`REGULATION_SECTIONS`), até 10 seções próprias (`custom`, depois de uma
seção ou no fim), o PDF enviado e `require_second`. A tela monta as seções
por `applyDraft`: a seção editada fica `edited: true` e **mantém a impressão
da configuração** (é a configuração, não o texto, que vai dizer se ficou
para trás). "Voltar ao gerado" apaga a edição. O PDF sobe para
`torneio-regulamento/{uid}/` (regra de Storage nova: só o dono, só PDF, até
10 MB) e o servidor só aceita arquivo NOVO da pasta de quem salva.

**Aprovar.** "Enviar para aprovação" congela o conteúdo que a tela montou
(`pending.content_json` + SHA-256) e avisa quem organiza. Quem aprova manda
o SHA-256 que viu: se o rascunho mudou no meio, é recusado. Por padrão
quem criou o torneio aprova sozinho ("Aprovar e publicar", num passo que
salva e congela); com `require_second` são **duas pessoas diferentes** e o
dono é uma delas (`approvalsComplete`). Regulamento próprio (texto ou PDF)
só é aprovado com a conferência marcada ("bate com a configuração"), e a
aba mostra o modelo gerado ao lado para comparar. "Devolver com um pedido"
exige a nota e avisa quem enviou. Salvar de novo desfaz o pedido.

**Publicar** cria a versão `tournament_regulation_versions/{tid}_v{n}` (sem
regra): conteúdo, SHA-256, a cópia oficial em JSON em
`torneio-regulamento-oficial/{tid}/v{n}.json` (link público com token) e,
no PDF, a cópia oficial `v{n}.pdf` com o SHA-256 do arquivo (conferido pelo
tipo e tamanho que o Storage diz). Da 2ª versão em diante exige o **motivo**,
guarda o que mudou seção a seção (`changesBetween`: mudou, entrou, saiu) e
avisa os inscritos (`origin: 'server'`, texto por `tx`). O espelho público é
`tournaments.regulation_public = { version, published_ms, url, sha256,
origin, file_url?, file_sha256?, errata[], fingerprints, day_rules }` (§28.2). **Publicado não se edita**: corrige-se com **errata** (texto,
motivo e a seção, até 30 por versão; avisa os inscritos) ou com nova versão.

**Ninguém guarda nome**: só uids (quem enviou, aprovou, devolveu, publicou
a errata). `reg_get` resolve os nomes na leitura e conta excluída aparece
como "Conta removida". Na exclusão de conta a pasta de envio sai junto e a
versão publicada fica (é do torneio); apagar o torneio apaga rascunho,
versões e a pasta oficial (`cleanupRegulation`, no gatilho de limpeza do
torneio). Auditoria: `tournament_regulation_saved|submitted|approved|
published|returned|errata`.

**Na aba**: situação (em vigor, esperando, devolvido, mudanças não salvas),
os botões de cada papel, o editor (`RegulationEditor`: origem, segunda
aprovação, regras do dia recolhidas, seções com "Editar o texto"/"Voltar ao
gerado", seções próprias, texto ou PDF), a prévia do que vai ser aprovado
(ou do que espera aprovação), copiar/imprimir e o histórico
(`RegulationHistory`: versões com motivo, o que mudou, quem aprovou,
SHA-256, cópia oficial, erratas e o formulário de errata).

### 28.2 A página pública, o aceite e o aviso no Painel (parte 3)

**A página.** Com uma versão publicada, a página do torneio ganha a aba
**Regulamento** (`/torneios/:id/regulamento`, a mesma rota de abas) e a
`/p/:id` ganha a seção "Regulamento" (`#torneio-regulamento`, botão "Ler o
regulamento (versão N)" que só então carrega o conteúdo). Sem versão
publicada (ou com a flag desligada), nem a aba nem a seção aparecem. As duas
montam o mesmo `TournamentRegulationPublic` (lazy), que lê pela callable
**sem login** `tournamentRegulationPublic` (`publicView` em
`functions/tournamentRegulation.js`) — não pela cópia em JSON do Storage, que
o navegador não pode buscar sem CORS. Ela devolve só o que o torneio público
mostra: nada com o torneio em rascunho, arquivado, sem versão ou com a flag
desligada (`found: false`, a mesma resposta para tudo), e **nenhum uid**. Na
tela: a versão e se está em vigor, a data, "O que mudou" (motivo), o código de
integridade (SHA-256), as erratas, o índice e o texto (o mesmo
`RegulationDocument` da gestão; texto próprio por `MarkdownContent`; PDF com
"Abrir o PDF" e o SHA-256 do arquivo), a cópia oficial em JSON, imprimir/PDF e
o histórico de versões com "Ver esta versão" (a versão antiga diz que não é a
que vale hoje). Falha da consulta ⇒ `V2ErrorState` com "Tentar de novo".

**O espelho** (`tournaments.regulation_public`) passou a ser REGRAVADO inteiro
a cada publicação (antes era `merge`, que deixaria o `file_url` de uma versão
em PDF na versão seguinte) e leva também `fingerprints` (`id:impressão` das
seções geradas) e `day_rules`. O link do aviso aos inscritos agora abre
`/torneios/:id/regulamento`.

**O aceite.** Na inscrição feita pela própria pessoa, com versão publicada,
aparece "Li e aceito o regulamento (versão N)" com o link "Ler o
regulamento"; o botão só libera marcado. A inscrição grava
`regulation_ack = { version, at_ms }` (`regulationAck` em
`regulationDraft.js`, chamado por `createRegistration`): só a versão EM VIGOR
(versão velha é recusada com "o regulamento foi atualizado") e **nunca pela
equipe** — quem organiza inscrevendo outra pessoa não aceita por ela. Zero
regra nova: a regra de criação da inscrição já aceita o campo de quem cria;
por isso o aceite é uma **declaração de quem se inscreve**, conferida no
serviço e não imposta pela regra. Nova versão avisa os inscritos e não pede
aceite de novo (decisão D4 do plano). Inscrições antigas ficam sem o campo.

**O aviso no Painel.** O Painel do torneio compara as impressões gravadas no
espelho com as de agora (`regulationDrift` em `regulation.js`, montando o
modelo com as regras do dia publicadas) e, se alguma seção mudou, apareceu ou
sumiu, mostra "A configuração mudou em N seções desde o regulamento
publicado" com "Resolver" levando à aba Regulamento (`tournamentNeeds`,
`regulationChanged`). Regulamento próprio (texto ou PDF) não tem impressão e
não gera o aviso; seção editada à mão mantém a impressão da configuração.
Sem nenhuma versão publicada, o Painel só lembra, em azul, "Ainda não há
regulamento publicado" (`regulationMissing`): não trava publicar o torneio
nem abrir inscrições (decisão D3).

### 28.3 A federação aprova, o modelo do admin e a ajuda (parte 4)

**Torneio chancelado.** Com a chancela APROVADA (`federation_id` e
`federation_sanction.status === 'approved'`), cada versão precisa também da
aprovação da equipe de competições da federação (permissão `competitions` ou
`admin` em `federation_staff`). A conta é UMA, `approvalsComplete(approvals,
requireSecond, requireFederation)` (`functions/tournamentRegulationPolicy.js`):
a aprovação da federação é marcada `federation: true` em `approvals[]` e **não
conta como pessoa da organização** — o dono continua obrigatório e a segunda
pessoa, se exigida, também. A ordem é livre: a federação pode aprovar antes;
quem completa a conta publica. Quando a organização termina e falta só a
federação, o servidor avisa a equipe da federação (link para a Central →
Competições → Chancelas); quando a federação aprova primeiro, avisa a
organização.

Na Central da federação, a aba Chancelas mostra "Regulamentos para aprovar"
(`FedRegulationApprovals`, lazy, só com a flag) com o texto (ou o PDF), o
SHA-256 visto e "Aprovar pela federação" / "Devolver à organização" (nota de
pelo menos 3 letras). Tudo pelas ações `reg_fed_list`, `reg_fed_approve`,
`reg_fed_return` e `reg_fed_file` da `eventManage`
(`functions/tournamentRegulation.js`), que exigem as flags
`tournament_regulation` **e** `federations`, a permissão na federação e o
torneio chancelado POR ELA. O PDF pendente vai em base64 pela ação
`reg_fed_file` (até 7 MB): a regra do Storage não deixa a federação ler a
pasta de quem organiza. A aprovação confere o SHA-256 visto, como a da
organização. Devolver grava `return_federation: true` e limpa aprovações e
pedido; a aba Regulamento do torneio mostra "Devolvido pela federação". A
errata segue só da organização (não muda o texto aprovado). Zero regra nova.

**O modelo do admin.** Painel admin → Torneios → **Modelo do regulamento**
(`AdminRegulationModelTab`) grava `platform_settings/tournament_regulation_model`
(regra de `platform_settings` que já existia: lê quem tem conta, escreve o
admin): as regras do dia e o texto das seções `conduta`, `imagem` e
`alteracoes`. A régua é `normalizeRegulationModel`
(`tournament/domain/regulationModel.js`, com teste): só chaves conhecidas,
números inteiros ≥ 0, textos no limite do rascunho. **É ponto de partida
copiado, nunca referência viva**: o rascunho de um torneio copia o modelo só
quando ainda não foi salvo (`draftFromModel`); mudar o modelo não reescreve
regulamento nenhum. Modelo que não carregou é dito na aba Regulamento ("o
rascunho parte só da configuração"), e a tela do admin com a leitura falhando
não oferece salvar. Mudança auditada (`tournament_regulation_model_changed`).

**A ajuda.** Artigo "O regulamento do torneio" (`regulamento-do-torneio`) e
guia "Montar e publicar o regulamento do torneio" (`torneio-regulamento`,
âncoras `torneio-aba-regulamento` e `torneio-regulamento`), os dois com
`flags: ['tournament_regulation']`; o artigo entra em "Ajuda para esta tela"
na gestão e nas abas do torneio.

Fontes que orientaram o conteúdo: USA Pickleball Official Rulebook 2026
(W.O., tempos técnicos, conduta, protestos), regulamentos publicados de
circuitos e federações (seções de inscrição, desistência, W.O., arbitragem,
imagem) e a LGPD (Lei 13.709/2018) para imagem e dados pessoais.

## 29. A página do torneio com cor e quadra (2026-12-18)

Pedido do Flavio: "Implemente esse design, mas não estrague a estrutura
completa da plataforma" — o desenho aprovado no canvas (capa clara com a
quadra desenhada, datas em linha do tempo, abas escuras e uma cor por
categoria). Valem as mesmas rotas, abas, dados e fluxos de inscrição; só a
aparência mudou, nas DUAS páginas (`V2Tournament.jsx` e
`src/pages/PublicTournament.jsx`).

- **Capa clara** (substituída pela `TournamentHero` na §30) — `CompetitionHero` ganhou a prop `light`: fundo de papel,
  faixa de cima com a capa enviada ou, sem capa, a quadra de pickleball
  desenhada em SVG (`CourtArt`, sem arquivo e sem banco), título
  `PAGE_TITLE` e cada item de `meta` como pílula com o ícone num círculo de
  cor (`tone`: `blue` para "Quando", `amber` para "Onde", `violet` para o
  evento). Os botões da capa usam `HERO_ACTION_LIGHT` e os links
  `heroLinkClass(true)`. Sem `light`, a capa escura de sempre.
- **Linha das datas** — `TournamentDatesStrip`
  (`v2/components/tournament/TournamentDates.jsx`) logo abaixo da capa:
  inscrições abrem, inscrições encerram, prazo do pagamento e dias de jogo,
  com o que já passou marcado, o momento atual em destaque e o próximo em
  escuro. A conta é `tournamentMilestones` (`domain/pageLook.js`, com
  teste): usa `registration_opens_ms`/`registration_closes_ms`/
  `payment_deadline_ms` e, no torneio antigo, `registration_deadline`; o
  prazo de pagamento igual ao encerramento não se repete; torneio cancelado
  ou com menos de duas datas não mostra a linha.
- **Abas escuras** — `CompetitionTabs` ganhou `variant="dark"` (barra
  `bg-ink`, aba ativa em papel). Sem a prop, a barra clara de sempre.
- **Cor por categoria** — `modalityTone` (`domain/pageLook.js`) lê a faixa
  pela tabela de padronização (`categoryBand`/`bandOfNumber`): Iniciante
  verde, Intermediário azul, Avançado laranja, PRO violeta, OPEN tinta.
  O desenho é UM, `levelTone.jsx` (`LevelPill`, `levelStyleOf`): a pílula
  com o nome da categoria (`modalityLevelLabel`) e a faixa colorida à
  esquerda do cartão, no cartão da Visão geral (`ModalityCard`, que também
  pinta o troféu e a barra de vagas — `CapacityBar` ganhou `barClass`), na
  linha do explorador (`ModalityRow`) e no bloco de cada modalidade do
  `/p/:id`. Modalidade de outro esporte ou sem categoria fica neutra (o
  nível de outro esporte não é a régua do pickleball). O laranja da
  categoria é cor de identidade, não de estado: `levelTone.jsx` é isento no
  `dividaDeDesign.test.js` com esse motivo (o âmbar segue sendo o aviso).

**O que não mudou de propósito.** A liga usa as mesmas peças
(`CompetitionHero`, `CompetitionTabs`) e não passa `light` nem `variant`:
segue idêntica. Impressão e telão não mudaram. O carrinho com várias
modalidades do desenho NÃO foi feito: a inscrição é por modalidade, com
dupla ou equipe no diálogo próprio, e a sacola (docs/64) já soma o total —
um segundo carrinho seria uma segunda porta de inscrição. Zero coleção,
zero regra, zero índice, nenhuma flag nova.

## 30. A página do torneio igual ao desenho aprovado (2026-12-18)

Pedido do Flavio: "O design que está no site está ainda muito diferente do que
esse que você desenvolveu aqui. Por favor, aplique o novo design, apenas não
mude a barra lateral e as barras superiores." A §29 tinha adaptado peças
existentes; esta parte segue o desenho do canvas. Barra lateral, barra de
busca do topo e abas de Competir ficaram como estavam; rotas, dados e fluxos de
inscrição também.

- **Capa** — `TournamentHero` (`v2/components/tournament/TournamentHero.jsx`)
  no lugar da `CompetitionHero` nas duas páginas (`V2Tournament.jsx` e
  `src/pages/PublicTournament.jsx`): a situação numa pílula
  (`TournamentStatusPill`, em `TournamentPass.jsx`) e os selos, o nome em
  tamanho de cartaz (isento no `larguraDePagina.test.js` com motivo), o
  resumo, os cartões "Quando", "Onde" (leva ao mapa: rota na página do app,
  `#torneio-local` no link público) e "Evento", as ações, e à direita a
  quadra desenhada (ou a capa enviada) com a credencial sobreposta.
- **Credencial** — `TournamentPass` virou o cartão branco do desenho: o
  contador grande com o número destacado, "até {quando}", a barra de vagas, o
  valor e o botão. Na página do app o botão diz "Escolher minhas modalidades"
  e desce até os cartões.
- **Datas** — `TournamentDatesStrip` em grade: um ponto e uma linha por
  marco, o que passou em verde com ✓, o momento atual em destaque com "Agora".
- **Abas** — a barra escura acompanha a rolagem a partir do tablet
  (`sm:sticky`); no celular ela quebra em linhas e fica no lugar (presa no
  alto cobriria a tela).
- **Escolher modalidades** — na Visão geral, "Escolha suas modalidades" com
  filtros "Para mim" (só com perfil), "Todas" e os tipos presentes, e um
  cartão por modalidade (`ModalityChooser.jsx`): categoria colorida, quando
  joga, vagas, se serve para a pessoa (`modalityFit`) e "Detalhes" (o MESMO
  cartão completo de antes, num diálogo). Tocar no cartão o escolhe; a
  barra escura de baixo (`ChooserCart`) soma o valor (`chosenTotalCents`, que
  respeita a sacola por número de inscrições) e "Inscrever" abre o diálogo de
  inscrição da primeira escolhida — a inscrição continua por modalidade, com
  dupla ou equipe, e a que foi feita sai da escolha sozinha. Não dá para
  escolher modalidade lotada, já inscrita, com convite de dupla esperando,
  bloqueada ou que não serve; com as vagas sem carregar nada é escolhível e a
  tela avisa. Enquanto houver escolha, a barra de inscrição do celular
  (`TournamentRegisterBar`) sai para não haver duas.
- **Muitas modalidades** — com o explorador ligado e 6 ou mais modalidades,
  "Busca e filtros" troca os cartões pelo explorador da §19 (que abre sozinho
  quando o endereço já traz os filtros dele).

**Limpeza.** A capa clara da §29 (`light`, a quadra em SVG, os fatos em
pílula, `cover`, `meta`, `aside`) saiu da `CompetitionHero`, que voltou a ser
só a capa escura da liga — sem mudança para a liga. Zero coleção, regra,
índice ou flag nova.

## 31. O desenho em todas as páginas do torneio, e a gestão em outro tom (2026-12-18)

Pedido do Flavio: "deve fazer o redesign em todas as páginas do torneio que
são acessadas por usuários" e "ajustes de design condizentes nas páginas de
admin do torneio, mas com tonalidade um pouco diferente para que se possa
observar claramente que se está no ambiente admin". A §30 tinha levado o
desenho só à Visão geral. Barra lateral e barras superiores seguem como
estavam; rotas, dados e fluxos também. Zero coleção, regra, índice ou flag.

**O que o atleta vê**

- **Abas do torneio** (Jogos, Classificação, Minha participação, Acompanhar,
  Regulamento, Fotos) — a capa vira a faixa compacta
  (`TournamentHero compact`): miniatura da capa ou da quadra, situação, nome,
  data e local, e UM botão ácido que leva à aba da chamada principal (some
  quando a pessoa já está nela). A linha das datas fica só na Visão geral.
  Com poucas modalidades, Jogos e Classificação mostram atalhos com o ponto da
  cor da categoria (`levelStyleOf`).
- **Jogos** — para quem não edita, os jogos são cartões em grade (1, 2 ou 3
  colunas) com o placar em caixas por game e o game vencido em tinta
  (`ScoreBoxes` em `V2MatchesBlock.jsx`); a tabela de computador ficou só para
  quem edita. O mesmo cartão vale na página pública `/p/:id` (`PlacarDoLado`).
- **Página da modalidade** (`/torneios/:id/modalidades/:mid`) — a capa
  escura deu lugar à `TournamentHero` com a credencial da modalidade: vagas
  livres ou lotada, a barra de vagas na cor da categoria, o valor (fora da
  sacola) e "Inscrever-se"; abas escuras (`CompetitionTabs variant="dark"`).
  Os selos de formato, gênero e idade não se repetem dentro da Visão geral
  (`V2ModalityInfoContent hideBadges`).
- **Lista de torneios** — `CompetitionCard` ganhou `media`: a faixa de cima
  com a capa enviada ou a quadra desenhada; o nome quebra em até duas linhas
  em vez de cortar.
- **Abas escuras no celular** — botões mais justos (`px-3.5`, `sm:px-5`):
  cabem em duas linhas em vez de três.

**O que é da gestão (tom próprio)**

A área de quem organiza usa tinta com azul — nunca o ácido da página do
atleta — para que se saiba de relance onde se está:

- `CompetitionAdminHeader` (cabeçalho da gestão do torneio e da liga): fundo
  tinta com grade fina, barra azul à esquerda, selo azul "Gestão do torneio" e
  a frase "Área da organização: só quem organiza vê esta página." O link de
  voltar fica acima dele.
- `CompetitionAdminHub` com o brilho e o selo em azul.
- Na página do torneio, a faixa "Você organiza este torneio" é tinta com o
  botão "Gerenciar torneio" em azul (`data-dica="torneio-gerenciar"`
  mantido).

## 32. Montar a modalidade por fases e etapas (partes 1 a 5 no ar, 2026-12-18)

Pedido do dono: montar o torneio ponto a ponto — a Fase 1 com uma etapa de
grupos, a Fase 2 com as rodadas do mata-mata, e cada jogo dizendo de onde vem
cada lado ("1º do Grupo A", "melhor 2º colocado", "vencedor do J3",
"perdedor do J5"). Assim o 1º do A pode entrar direto na semifinal. Plano em
`/mnt/project-files/torneios/plano-montagem-por-etapas.md` (fora do repositório).

**Parte 1 — a regra, sem tela (estado atual).** Nada aparece na tela e nada é
gravado de outro jeito; a modalidade antiga segue idêntica.

- O modelo continua em `tournament_modalities.stages[]` (zero coleção, regra,
  índice ou migração). Cada item é uma **etapa**; a **fase** é só um rótulo
  opcional (`phase_no`, `phase_name`). O nome da etapa é o `name` de sempre.
- Tipo novo de etapa: `knockout_round` (UMA rodada de mata-mata), com
  `slots: [{ a, b, final?, third_place? }]` e `auto_links` (padrão `true`).
  O editor antigo não oferece esse tipo; `validatePhases` o aceita em toda
  inscrição. Até 12 etapas por modalidade (`MAX_STAGES_PER_MODALITY`; o editor
  antigo segue com 6).
- **Origens** (os ids são gravados — nunca renomeie): `group {stage, group, pos}`,
  `best {stage, pos, rank}` (o rank-ésimo melhor daquela colocação entre os
  grupos, sem contar quem já foi citado um a um), `winner`/`loser {stage, game}`
  (`game` = posição do jogo na etapa, a partir de 1), `seed {seed}`, `pick {id}`.
  Normalização leve em `domain/stageBuilderConfig.js` (sem imports, para
  `phases.js` não entrar em ciclo); a regra em `domain/stageBuilder.js`.
- **Gerar a eliminatória a partir dos grupos** (`eliminationFromFeeder`): os
  classificados entram por camada (1ºs, 2ºs…, repescagem por último) nas
  posições canônicas da chave (`bracketSeedOrder`), e cada um vai para a vaga
  que adia ao máximo o reencontro com quem veio do mesmo grupo. Quem ficaria
  sem adversário (bye) entra **direto** na rodada seguinte — é assim que o 1º
  do A e o do B esperam na semifinal com 9 inscritos em 3 grupos. Com 4 grupos
  e 2 por grupo sai o cruzamento clássico (1ºA × 2ºB, 1ºD × 2ºC, 1ºB × 2ºA,
  1ºC × 2ºD). Divisão "até N por grupo" não sabe quantos grupos haverá: a
  ligação fica para o sorteio (`issue`).
- **Conferência** (`validateStageLinks`): lado sem origem, jogo que não existe
  ou vem depois, grupo que não existe, a mesma origem em dois jogos, mais de
  uma final ou nenhuma, grupos depois do mata-mata (ainda não aceito); aviso
  para o vencedor que não segue para lugar nenhum.
- **Quem é quem** (`resolveSource`/`resolveRound`): grupo e melhor colocado só
  com a classificação da etapa FECHADA (senão `pending`); o vencedor sai de
  `advancingIds` (respeita o lucky loser), o perdedor de `matchLoserIds`.
- **Colocação** (`stagePlacements`): campeão e vice pela final marcada; 3º e 4º
  pelo jogo de 3º lugar ou, sem ele, os semifinalistas dividem o 3º;
  `allRounds` dá as demais (perder a d rodadas da final = 2^d + 1).
- **Desenho** (`buildStageDiagram`): o mesmo formato de `buildKnockoutDiagram`
  (colunas, células, `feeders`, 3º lugar e campeão), com a referência nova
  `{ tipo: 'origem', texto }` para quem entra direto.

**Parte 2 — o editor e o regulamento (flag `tournament_stage_builder`, padrão
desligada).** O dono pediu liberdade total: o exemplo dele (1º do A direto na
semifinal) é UM caso, não a estrutura. Nada é fixo: até 12 etapas, de qualquer
tipo, e qualquer origem em cada lado; só o que não fecha é recusado.

- **Quem decide qual editor abre**: a modalidade já montada
  (`isStageBuilt(stages)`) abre SEMPRE no editor por etapas, com a flag ligada
  ou não (o que foi montado continua editável). A flag só decide como a
  modalidade NOVA nasce (`initialStages(format)`: uma fase com uma etapa de
  grupos) e se aparece "Passar para a montagem por etapas" nas antigas. A
  conversão (`toStageBuilt`) só é oferecida enquanto a modalidade não tem jogo
  (consulta de jogos carregada e vazia — falha não conta como vazio); o
  mata-mata inteiro vira rodadas ligadas e cada fase antiga vira uma fase.
- **O editor** (`modules/tournament/components/StageBuilderEditor.jsx`): fases
  com nome opcional; em cada fase, etapas com tipo (Grupos, Mata-mata,
  Americano e "Mais formatos": Suíço, Mexicano, Dupla eliminação, Americano em
  etapas — `stageTypeChoices`, compatível com o formato da modalidade) e nome.
  A etapa de grupos/Americano usa os MESMOS campos do editor antigo
  (`PhaseFields` em `PhasesEditor.jsx`, em modo `builder`: sem "formato da
  fase" e sem entrada direta, que aqui é a própria ligação dos lados; sem
  "quem passa" quando a etapa seguinte é mata-mata montado, porque quem passa
  está escrito nos jogos). A rodada de mata-mata lista os jogos: cada lado
  escolhe de onde vem (`sourceOptions`: colocação no grupo, melhores entre os
  grupos, vencedor/perdedor de um jogo anterior, cabeça de chave, escolha a
  dedo), marca final e 3º lugar, acrescenta/tira jogos e "Ligar à rodada
  anterior". "Montar eliminatória completa" (`buildFullElimination`, com ou sem
  3º lugar) cria as rodadas depois da última etapa e substitui o mata-mata que
  já estiver no fim.
- **Ligação automática**: rodada criada sozinha tem `auto_links: true` e é
  refeita quando a etapa que a alimenta muda de estrutura (número de grupos,
  classificados, repescagem — `refreshAutoRounds`, mantendo o nome dado às
  rodadas). Mexer num lado grava `auto_links: false` e a rodada passa a valer
  exatamente como ficou. "Inscritos esperados" só serve para prever grupos e
  chave na tela.
- **Conferência ao salvar**: `validateStageLinks` reprova o que não fecha (o
  primeiro erro vira aviso e nada é gravado); avisos só aparecem na caixa
  "Confira". A prévia "Como fica a chave" é o `V2BracketTree` com o desenho
  pronto de `buildStageDiagram` (prop `diagram`).
- **Formatos padrão** (§21): a faixa usa o MESMO editor
  (`FormatPatternEditor`); `validatePattern` passa as ligações de cada faixa por
  `validateStageLinks` e recusa lado escolhido a dedo (`pick`, não serve num
  padrão). `describeStages` usa o nome da rodada ("Semifinal").
- **Regulamento** (§28): modalidade montada sai etapa por etapa — "Fase 1 ·
  Classificatória — Fase de grupos", "Fase 2 — Semifinal" — e cada rodada de
  mata-mata jogo a jogo (`describeKnockoutRounds`: "J2: 1º do Grupo A ×
  Vencedor do J1", "(final)", "(disputa de 3º lugar)"), com "Entram direto
  nesta etapa: …" e, na rodada automática que depende do número real de
  grupos, que os confrontos são refeitos no sorteio na mesma lógica. A faixa de
  padrão montada também sai detalhada ("Faixa 9, etapa por etapa:"). A
  contagem por etapa usa o mesmo rótulo.
**Parte 3 — o torneio andando.** A aba de sorteio manda toda
modalidade montada para o ramo de várias fases (`MultiPhaseDrawBlock`, com ou
sem a flag, e mesmo com uma etapa só). A regra está em `planStageGames`
(domínio puro) e a gravação em `services/stageBuiltService.js`:

- **Cada jogo do mata-mata nasce sozinho quando os DOIS lados estão
  definidos** — pela classificação dos grupos fechados, pelo vencedor/perdedor
  de um jogo, pelo cabeça ou pela escolha a dedo. Lado sem adversário (bye)
  nasce como W.O. e o presente segue. Nada de rodada inteira de uma vez: o J2
  da semifinal pode sair antes do J1.
- **Grupos → mata-mata, sozinho** (pedido do Flavio, 2026-12-18: "tudo que
  for automático fica realmente automático e tudo que precisar de sorteio fica
  manual"). A cada resultado (`advanceBracketAfterResult` →
  `autoAdvanceBracket` → `syncStageBuiltGames`), a classificação das etapas de
  grupos FECHADAS é calculada e os jogos do mata-mata que já têm os dois lados
  nascem — nenhum clique. A prévia ("Quem vai para o mata-mata",
  `previewStageBuilt`) mostra o que entrou, e a correção de um placar de grupo
  troca quem estava num jogo ainda sem placar. Sozinho, nada é gravado com o
  torneio bloqueado ou com um escolhido a dedo que jogou as etapas anteriores;
  vaga "a dedo" sem nome só espera. Para isso fica o botão de reserva **"Gerar
  o mata-mata agora"** (`confirm`), que recusa dizendo o motivo.
- **Jogo com placar nunca é tocado** (`isLockedStageGame`). Jogo sem placar
  cuja origem ficou indefinida (resultado desfeito) sai; o que mudou de lado é
  corrigido no lugar. Re-sortear os grupos com o mata-mata já tendo placar é
  recusado; sem placar, o mata-mata é apagado e as rodadas automáticas são
  refeitas com o número real de grupos antes da conferência.
- **Mata-mata como 1ª etapa**: "Sortear a chave" (`drawStageBuiltKnockout`)
  ordena os cabeças pelo nível (sorteio só entre quem empata,
  `orderSeedEntrants`), refaz as rodadas automáticas para o número real de
  inscritos (byes para os melhores cabeças), grava a ordem em
  `tournament_modalities.stage_seeds` e cria a 1ª rodada. Re-sortear com jogo
  de placar exige que a tela tenha visto os jogos (`canDiscardStageMatches`).
- **Escolha a dedo** (`pick`): quem organiza escolhe a inscrição de cada vaga
  no painel "Quem entra a dedo no mata-mata" (no lugar da entrada direta do
  ramo antigo); essa inscrição não entra no sorteio das etapas anteriores.
- **Próxima fase do ramo antigo, sozinha quando não há sorteio**
  (`nextPhaseNeedsDraw`, domínio puro). Depois de cada resultado,
  `autoAdvancePhaseIfReady` gera a fase seguinte quando a atual fechou (a
  mesma conferência do botão, `stageNotClosedReason`), a seguinte ainda não
  tem jogos e o torneio não está bloqueado. Automático: chave (mata-mata
  simples ou dupla eliminação, que só cruzam colocações), grupos herdados
  (`group_keep`), grupos juntados (`group_merge`) e fase de grupo único.
  **Manual** ("Sortear a próxima fase"): grupos novos sorteados entre os
  classificados (`pool_all` com divisão em grupos) e os formatos de rodízio
  (Americano, Mexicano, Suíço, Americano em etapas), cujo sorteio de duplas e
  grupos é sorteio de verdade. O botão "Gerar próxima fase agora" segue como
  reserva, e a fase sem jogos diz se sai sozinha ou se depende de sorteio.
- Na etapa de mata-mata não há "Avançar rodada", "Gerar próxima fase",
  repescagem nem exceções de formato: tudo anda pelos jogos. O jogo aparece
  como "Jogo N" da etapa.
- **Pódio e fim da modalidade**: `modalityPlacement` usa `stagePlacements`
  (campeão e vice pela final, 3º pelo jogo de 3º ou dividido) e
  `isModalityComplete` só fecha com a final decidida (`stageBuiltComplete`).

**Parte 4 — o desenho em todo lugar.** A modalidade montada vira UMA chave
ligada, com todas as rodadas de mata-mata, em toda tela que mostra a
modalidade. A resposta é uma só, `modalityBrackets` (`domain/modalityBrackets.js`,
puro): na montada, uma entrada com o desenho de `stageDiagramFromMatches`
(número de grupos tirado dos próprios jogos); nas outras, uma chave por fase de
mata-mata, como antes. Cada vaga diz de onde vem ("1º do Grupo A",
"Vencedor do jogo 3") e a chave aparece já antes de os jogos do mata-mata
existirem, com a nota "Cada jogo do mata-mata nasce sozinho quando os dois
lados estão definidos".

- **Resultados** (`V2ModalityMatches`, usado na gestão, na página do torneio,
  na página da modalidade e no evento): as etapas de antes seguem fase a fase;
  as rodadas de mata-mata viram a seção "Mata-mata". Tocar num jogo abre as
  mesmas ações, e o placar é o da fase DO JOGO (`scoringConfig` pode ser uma
  função do jogo).
- **Classificação** (`V2ModalityRanking`) e **equipes** (`TeamModalityView`):
  a tabela dos grupos e, no fim, a chave "Mata-mata".
- **Página pública `/p/:id` e impressão**: a mesma chave (`PublicTournament`,
  `PrintTournament`).
- **Telão** (`buildTournamentTelaoSlides`): uma tela "chave" para a modalidade
  montada (`diagram` na tela), já antes do mata-mata; as rodadas seguintes não
  repetem a tela. O zoom sai da primeira coluna do desenho.
- **Minha participação**: "Ver a chave" mostra a chave montada, e o que vem
  pela frente segue a VAGA (`projecaoMontada` em `personalTimeline.js`): se
  vencer, o próximo jogo e contra quem; se perder, a disputa de 3º lugar
  quando há; nos grupos, "Quem se classificar entra no mata-mata sozinho";
  fora do mata-mata, "Não seguiu para o mata-mata". No ramo antigo, a fase que
  terminou diz se a próxima sai sozinha ou depende do sorteio da organização
  (`nextPhaseNeedsDraw`).
- **Regulamento**, seção "Cabeças de chave e sorteio": com mais de uma fase,
  diz que a próxima é gerada sozinha com os classificados, aponta as
  modalidades em que a organização sorteia a fase seguinte (grupos ou duplas
  novos) e, na montada, que cada jogo do mata-mata nasce sozinho. A impressão
  dessa seção não mudou (o texto sai das fases, que já entram no Formato), então
  regulamento aprovado não acusa mudança.

### Parte 5 — padrões de fábrica, ajuda, dicas e celular

- **Padrões de fábrica por etapas** (`factoryPatternsByStages` em
  `formatPatterns.js`): com a flag `tournament_stage_builder` ligada, os três
  padrões da plataforma (`pr_padrao`, `pr_americano`, `pr_equipes`) chegam com
  TODAS as faixas montadas por etapas (`patternByStages` → `toStageBuilt`):
  cada fase antiga vira uma fase com a sua etapa, e a chave vira as rodadas
  ligadas aos grupos (`auto_links`), refeitas no sorteio pelo número REAL de
  grupos. Mesmos ids e faixas.
- **Editor de padrões sempre por etapas** (correção de 2026-12-19): com a
  flag, o `FormatPatternEditor` (torneio e Painel admin) abre QUALQUER padrão
  por `patternByStages`, inclusive os gravados no formato antigo pelo admin ou
  pelo torneio. Assim toda faixa é editada no `StageBuilderEditor` (nova fase,
  etapas dentro da fase, origem de cada lado). Nada muda no banco até
  "Salvar". Antes só as faixas de fábrica com chave abriam assim; o resto
  caía no editor antigo de fases. Quem troca é o hook
  `usePlatformFormatPatterns` (`select`), só quando o admin NÃO gravou uma
  lista própria (`custom`); `platformPatterns(doc, { stageBuilder })` é a mesma
  regra para quem chama o domínio. Flag desligada: os de sempre. Nada gravado
  muda — a modalidade já criada guarda a fotografia dela (`format_rule`), e o
  servidor (`functions/tournamentFormats.js`) só copia as fases da faixa.
- **Ajuda**: artigo "Montar a modalidade por fases e etapas" (Atleta, flag
  `tournament_stage_builder`, na pista de `/torneios/*/gerenciar`), que diz o
  que é AUTOMÁTICO (o mata-mata nasce e anda sozinho) e o que é SORTEIO (1ª
  etapa, grupos novos, rodízios).
- **Dicas**: guia `torneio-montagem-por-etapas` com as âncoras `etapas-editor`,
  `etapas-nova-fase`, `etapas-eliminatoria` (`StageBuilderEditor`) e
  `etapas-previa-matamata` (`StageBuiltAdvancePanel`, nos dois estados). O
  tutorial do torneio já dizia, desde a parte 3, que a próxima fase sai sozinha.
- **Celular**: no editor, os seletores de origem e de tipo e as marcas
  Final / 3º lugar ganham 44 px de toque em ponteiro grosso (`coarse:`).

## 33. Classificação idêntica em todo lugar, e nada em dobro (revisão de 2026-12-19)

**Regra do dono.** Classificação, colocação, grupos e resultados têm de ser
IDÊNTICOS em todo lugar onde aparecem (tabela da gestão, `/p/:id`, impressão,
telão, Minha participação, pódio, troféus, histórico, envio à federação,
prévia de "quem passa" e o avanço que grava a próxima fase), seguindo os
critérios de desempate e as regras do torneio.

**O que divergia.**
- O **avanço** (`rankStageGroups`, também usado pelo mata-mata montado por
  etapas) e a **prévia** (`NextPhasePreview`) remontavam os grupos cada um do
  seu jeito: sem grupos gravados faziam um "Grupo único" com os ids dos jogos
  (e só os jogos marcados "Grupo único" entravam), não tratavam a dupla
  formada como UMA linha e não seguiam o `division_mode: 'single'`. A prévia
  ainda contava só os jogos com situação "concluído". Quem a tabela mostrava
  em 2º podia avançar como 3º.
- No **empate absoluto** (todos os critérios iguais) quem decidia era a ordem
  em que a lista chegava — e cada tela a montava de um jeito (grupos gravados
  na ordem do sorteio, jogos na ordem da consulta).
- Alguém **gravado no grupo sem jogo nenhum** entrava na tabela de uma tela
  (com saldo 0, à frente de quem perdeu) e não na do pódio, mudando a
  colocação dos outros.

**Agora.**
- `rankedGroupsForAdvance` (`domain/phaseStandings.js`) é a tabela da tela
  (`phaseStandings`) no formato do avanço; `rankStageGroups` e a prévia só
  chamam ela, com os dados das inscrições (gênero, nível) juntados por id.
- `rankEntrantsInGroup` põe os participantes numa ordem FIXA antes de
  classificar (`compareEntrantKey`: o código da inscrição) e
  `rankAcrossGroups` usa a mesma ordem no empate absoluto entre grupos — o
  "sorteio" do empate absoluto é o mesmo em toda tela.
- Com grupos gravados, a tabela tem só quem está nos jogos do grupo (o mesmo
  conjunto que a conta sem grupos gravados enxerga).
- Prova em `domain/classificacaoUnica.test.js`: a mesma fase montada de cinco
  jeitos dá a mesma tabela, o mesmo avanço e a mesma prévia; o pódio da fase
  final de grupos é a ordem final da tabela. Guarda em
  `core/guards/torneioRegras.test.js`.

**Nada em dobro.**
- Os jogos que o avanço cria (próxima rodada da chave, suíço, Mexicano,
  etapa do Americano) e os do mata-mata montado por etapas têm **id fixo por
  vaga** (`{modalidade}_f{fase}_{chave}_{grupo}_r{rodada}_p{posição}` e
  `{modalidade}_e{etapa}_j{jogo}`): dois resultados lançados ao mesmo tempo
  escrevem o MESMO documento em vez de criar dois jogos iguais. Vaga que já
  tem jogo não é escrita de novo. Jogos antigos (id sorteado) seguem como
  estão; nada foi migrado.
- A **próxima fase automática** é reservada numa transação
  (`tournament_modalities.auto_advance_lease`, vence em 2 min): só o primeiro
  resultado final gera a fase. O botão "Gerar próxima fase" não passa pela
  reserva.

## 34. De onde vem quem forma os próximos GRUPOS (2026-12-19)

O mata-mata já dizia, vaga a vaga, de onde vem cada lado ("1º do Grupo A",
"melhor 2º"). Os grupos da fase seguinte ganharam a mesma escolha: grupos,
pontos corridos e Americano divididos em vários grupos (juntando todos os
classificados) e a 1ª etapa do Americano em etapas. A escolha é da PRÓXIMA
fase, no cartão dela ("Como os grupos desta fase são montados",
`GroupCompositionField`), oferecida com a flag `tournament_stage_builder`
(já gravada, aparece sempre).

- **Sorteio equilibrado por nível** (padrão, nada gravado): o de sempre, todos
  num pote, serpentina por nível e gênero (`assignBalancedGroups`).
- **Sorteio por colocação (potes)**, `group_composition: 'pots'`: pote 1 com
  os 1ºs, pote 2 com os 2ºs…; cada grupo recebe um de cada pote, sorteado, e
  dois do mesmo grupo de origem só caem juntos se não houver outro jeito. É o
  modelo dos sorteios por potes com restrição de origem (Copa do Mundo:
  [potes e restrições](https://www.si.com/soccer/2026-world-cup-group-stage-draw-pots-how-seeding-works),
  [cabeças de chave de 2022](https://en.wikipedia.org/wiki/2022_FIFA_World_Cup_seeding)),
  da [serpentina](https://en.wikipedia.org/wiki/Serpentine_system) e dos
  sorteios com restrições ([arXiv 2505.13106](https://arxiv.org/html/2505.13106v2)).
- **Montar vaga a vaga**, `group_composition: 'manual'` + `group_seats`: a
  organização diz, grupo a grupo, "1º do Grupo A", "melhor 2º", "2º melhor 3º"
  ou "Sorteada". O "melhor Nº" usa a comparação entre grupos de sempre
  (`rankAcrossGroups`, aproveitamento), sem contar quem já foi citado por
  grupo. Vaga sorteada e quem não foi citado entram pelos potes; grupo com
  mais vagas que o tamanho da fase cresce e os outros diminuem. Vaga repetida
  ou de grupo que não existe aparece em vermelho no cartão (`validateSeats`).

Regras (`domain/groupComposition.js`, `groupCompositionConfig.js`):
`composeNextGroups` devolve `null` no padrão (o caminho antigo segue igual);
a prévia "quem passa" e o avanço usam a MESMA conta
(`buildNextPhaseEntrants`); no Americano em etapas, `firstEtapaDraw` aceita os
grupos montados só se tiverem os tamanhos que o formato fecha
(`etapaSizesOf`), senão vale o plano de etapas de sempre, e nenhum
`tournament_groups` é gravado. A escolha entra no resumo da fase e no
regulamento (linha "Montagem dos grupos", `compositionLine`), só quando foge
do padrão. Nada migrado: fase sem o campo segue no sorteio equilibrado. As
etapas 2 em diante do Americano em etapas seguem refeitas pelo formato (máximo
de encontros inéditos), de propósito.
