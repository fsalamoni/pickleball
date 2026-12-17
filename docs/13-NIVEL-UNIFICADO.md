# 13 — Nível unificado nos sorteios

> **Uma régua só para todos os sorteios da plataforma.**
> Antes, cada sorteio usava o nível declarado no formulário do atleta. Agora todos
> usam a mesma escala **2.0 – 8.0**, alimentada pela melhor fonte disponível.

---

## 1. O problema

A plataforma passou a ter quatro descrições diferentes da força de um atleta:

| Fonte | Escala | Onde vive |
|---|---|---|
| DUPR informado no perfil | 2.0 – 8.0 | `athlete_profiles/{uid}.dupr_rating` |
| Rating estilo DUPR da plataforma | 2.0 – 8.0 | `player_skill_ratings/{uid}.doubles_rating` |
| Rating ELO do ranking nacional | 800 – 1600 | `player_ratings/{uid}.rating` |
| Nível declarado no formulário | USAP 1.0 – 5.0+ | `athlete_profiles/{uid}.leveling_level` |

Os sorteios usavam só a última. E não adianta trocar de fonte sem equiparar as
escalas: comparar um ELO de 1200 com um nível declarado `avancado` não equilibra
nada — são réguas diferentes medindo a mesma coisa.

---

## 2. A solução

### 2.1 A régua canônica é a do DUPR (2.0 – 8.0)

Escolhida porque duas das quatro fontes já vivem nela, é a que o atleta entende e
é a que a plataforma exibe.

### 2.2 A prioridade

Definida pela **qualidade da evidência**, do melhor para o pior:

| # | Fonte | Quando é usada |
|---|---|---|
| 1 | **DUPR informado** | sempre que houver — é medição externa |
| 2 | **Rating 2.0–8.0 da plataforma** | se o atleta já tem jogos (`doubles_games > 0`) |
| 3 | **ELO do ranking nacional** | se o atleta já tem jogos (`games > 0`) |
| 4 | **Nível declarado no formulário** | último recurso — mas **convertido para a mesma régua** |

Os níveis 2 e 3 são ignorados quando o atleta tem **zero jogos**: nesse caso o
valor guardado é apenas a *semente*, que por sua vez foi derivada do nível
declarado. Usá-lo seria dar ares de medição a um palpite.

### 2.3 A equiparação das escalas

`src/modules/rating/domain/unifiedLevel.js`.

- **USAP → 2.0–8.0**: pela `usapToRating` que a plataforma já usava.
- **ELO → 2.0–8.0**: por interpolação linear por partes entre âncoras derivadas
  da **própria semente da plataforma** (`seedFromLevelOrdinal` × `LEVEL_TABLE`).

Essa segunda escolha dá uma propriedade verificável, e há um teste para ela:

> **Ponto fixo** — um atleta que nunca jogou tem ELO igual à sua semente.
> Converter essa semente de volta devolve exatamente o nível que ele declarou.

Ou seja: as quatro fontes descrevendo o mesmo "intermediário" caem dentro de
0,2 ponto umas das outras. Há um teste que verifica isso também.

### 2.4 Limite conhecido

A escala DUPR começa em 2.0. Os níveis `iniciante_1` (USAP 1.0–1.5) e
`iniciante_2` (USAP 2.0) portanto colapsam os dois em **2.0** — não é um bug, é o
piso da régua. Na prática não muda sorteio: são os dois níveis mais baixos e
continuam sendo os mais baixos.

---

## 3. Onde isso é aplicado

| Superfície | Arquivo | O que mudou |
|---|---|---|
| **Dia de jogo — Americano** | `clubs/domain/gameDayDraw.js` | novo custo de desequilíbrio de nível na formação das duplas, e ordenação por nível com jitter em metade das tentativas |
| **Dia de jogo — Mexicano** | `clubs/domain/gameDayFormats.js` | o clássico 1&4 vs 2&3 passa a valer de verdade: os quatro da quadra são ordenados por nível |
| **Dia de jogo — Rei da Quadra** | `clubs/domain/gameDayFormats.js` | rodada 1 sai escalonada (quadra 1 = a mais forte) e com duplas equilibradas |
| **Dia de jogo — Play** | `games/domain/gamePlay.js` | `playLevelValue` passa a resolver na régua unificada |
| **Torneios** | `tournament/domain/seeding.js` + `services/drawService.js` | o seeding usa o nível unificado quando disponível |

### 3.1 Os organizadores de dia de jogo

`AthleteGameDayOrganizer` (o módulo — atleta, arena e clube) e
`GameDayOrganizer` (o legado do clube, só nas datas anteriores à Onda AS)
sorteiam por `buildGameDayDraw`, que busca os níveis com
`fetchUnifiedLevelsByParticipant(participants)` antes de sortear.
A leitura é **best-effort**: se falhar, o sorteio acontece do mesmo jeito, só
sem equilibrar por nível.

### 3.2 O caso do Play

Aqui havia um bug real. `playLevelValue` só sabia extrair dígitos da string do
formulário — então `intermediario` e `avancado` caíam os dois no padrão 3.0
(o equilíbrio por nível do Play **não existia de fato**) e `iniciante_1` virava
1.0, um número de outra escala. Agora os IDs do formulário são convertidos, e o
nível unificado, quando existe, tem prioridade.

### 3.3 Dia de jogo de outro esporte (2026-12-15)

A régua unificada é de **pickleball**. Num dia de jogo de outro esporte
(`game_days.sport`) ela não é usada: `fetchUnifiedLevelsByParticipant(
participantes, dia)` devolve o nível que cada pessoa declarou NAQUELE esporte,
convertido para um número de 2 a 8 pela posição na lista do esporte
(`sportLevelValue`). Quem não declarou fica sem nível. DUPR, rating e ELO não
entram. Ver `docs/62-MULTI-ESPORTES.md` §5D.

---

## 4. As garantias que NÃO podem ser quebradas

Estas são estruturais, não calibragem — há teste para cada uma.

1. **O nível nunca vence uma parceria inédita.** No Americano, o peso do nível
   (`W_LEVEL = 2`) e o teto do espalhamento de quadra (`MAX_COURT_SPREAD_COST = 9`)
   ficam **por construção** abaixo do peso de repetir uma dupla (`W_PARTNER = 10`).
   Variedade continua acima de equilíbrio.
2. **Sem nível não é nível zero.** `Number(null)` é `0`, que é finito — sem guarda
   explícita, "sem nível" viraria o piso da régua e o atleta entraria no sorteio
   como o mais fraco de todos. Todas as funções guardam `== null` antes de
   converter. Quem não tem nível entra pela **mediana** do grupo.
3. **O nível não decide quem fica de fora.** No Rei da Quadra, quem joga é
   escolhido pelo sorteio **antes** de qualquer ordenação por nível.
4. **Sem níveis, o comportamento é byte a byte o de antes.** Há teste comparando
   a saída com e sem o parâmetro `levels`.
5. **As duas réguas nunca se misturam numa mesma comparação.** No seeding de
   torneio, ou todos os inscritos são comparados pelo nível unificado, ou todos
   pelo ordinal do nível declarado — nunca metade de cada.
6. **A dupla fixa e a dupla mista continuam acima do nível** no formato Play.

---

## 5. Efeito medido

Americano, 10 sorteios × 6 rodadas, 12 atletas espalhados de 2,5 a 5,5, 3 quadras:

| Métrica | Antes | Depois | |
|---|---|---|---|
| Desequilíbrio médio da dupla | 0,79 | **0,49** | −38 % |
| Amplitude de nível dentro da quadra | 2,08 | **1,78** | −14 % |
| Parcerias repetidas | 0,0 % | 0,6 % | custo aceito e limitado por construção (§4.1) |

---

## 6. Impacto no banco de dados

**Nenhum.** A resolução do nível é feita **em memória**, no momento do sorteio.

- Nenhuma coleção nova.
- Nenhum campo novo.
- Nenhum índice novo — as três coleções são lidas **por id de documento**.
- Nenhuma regra de segurança alterada: `player_ratings` e `player_skill_ratings`
  já são de leitura pública; `athlete_profiles` já é legível por autenticado.
- Nenhuma escrita: `unifiedLevelService` é read-only por princípio.

Custo: lotes de 30 (o limite do `in` do Firestore), três consultas por lote.
**Sem teto de atletas** desde 2026-12-01 — o corte em 300 deixava quem vinha
depois com nível "desconhecido", sem aviso (ex.: o "buscar parceiro" da arena
só olhava os 120 primeiros do diretório). `useUnifiedLevels` guarda o
resultado por 5 min.

---

## 7. Arquivos

```
src/modules/rating/domain/unifiedLevel.js          # a régua e a prioridade (puro)
src/modules/rating/domain/unifiedLevel.test.js     # 27 testes
src/modules/rating/services/unifiedLevelService.js # leitura das 3 coleções

src/modules/clubs/domain/gameDayDraw.js            # Americano
src/modules/clubs/domain/gameDayDrawLevels.test.js
src/modules/clubs/domain/gameDayFormats.js         # Mexicano + Rei da Quadra
src/modules/clubs/domain/gameDayFormatsLevels.test.js
src/modules/games/domain/gamePlay.js               # Play
src/modules/games/domain/gamePlayLevels.test.js
src/modules/tournament/domain/seeding.js           # torneios
src/modules/tournament/services/drawService.js
```

---

## 8. Como adotar em uma superfície nova

```js
import { fetchUnifiedLevelsByParticipant } from '@/modules/rating/services/unifiedLevelService';

// Best-effort: um sorteio precisa acontecer mesmo com o ranking fora do ar.
let levels = null;
try {
  // O segundo argumento é o DIA: é ele que diz o esporte (§3.3).
  levels = await fetchUnifiedLevelsByParticipant(participants, gameDay);
} catch {
  levels = null;
}
```

Para uids em vez de participantes, use `fetchUnifiedLevelValues(uids, { side })`.
Use `side: 'doubles'` (padrão) para formar duplas — usar o rating de simples para
montar duplas compararia habilidades diferentes.

---

## 9. A tabela de padronização: quem serve numa CATEGORIA (decisão do Flavio, 2026-12-17)

A régua unificada acima responde "quanto joga esta pessoa" (um número, para
sortear). A inscrição numa categoria pergunta outra coisa: "esta pessoa É
iniciante, intermediária, avançada ou PRO?". Para isso existe a tabela de
padronização, `src/core/domain/levelStandard.js`:

| faixa | DUPR ou nível 2–8 da plataforma | declarou no cadastro |
|---|---|---|
| Iniciante | até 2,999 | iniciante (qualquer degrau) |
| Intermediário | 3,000 a 3,999 | intermediário ou intermediário plus |
| Intermediário básico (A) | 3,000 a 3,499 | intermediário |
| Intermediário plus (B) | 3,500 a 3,999 | intermediário plus (ou intermediário) |
| Avançado | 4,000 a 4,499 | avançado |
| PRO | 4,500 em diante | PRO ou Open (5.0+) |

- **Serve quem confere em QUALQUER um dos três**: o nível declarado, o DUPR ou
  o nível 2–8 MEDIDO pela plataforma (`platformSkillLevel`, só com jogos;
  `fetchUnifiedLevels` o devolve em `platform` mesmo quando o DUPR vence, e
  `useMyUnifiedLevel().platform` o leva à tela).
- Os intervalos são **fechados embaixo e abertos em cima**: 3,999 é
  intermediário e 4,000 já é avançado; nenhum número cai entre duas faixas.
- A categoria pode ser a faixa oficial (`levelBrackets.js`), a descritiva, a
  antiga (`intermediate_plus` = plus, `elite` = PRO) ou um **nome próprio**
  (`other` + `level_label`, ex.: "Intermediário A", "Inter B", "3.0 a 3.5",
  "4.5+"): `categoryBand` entende todos. OPEN e o nome que não diz nível
  servem para todo mundo.
- Nenhum confere: decide o mais confiável que se conhece (DUPR → nível 2–8 →
  declarado). Categoria **acima** do nível ⇒ pode se inscrever, com aviso;
  **abaixo** ⇒ a própria pessoa não se inscreve, só a organização (que vê o
  apontamento como aviso).
- Quem usa: `levelGap`/`evaluatePlayerEligibility`/`registrationLevelGaps`
  (`tournament/domain/eligibility.js`) — a inscrição e o explorador de
  modalidades. Nada é gravado nem migrado. A liga segue conferindo só as
  faixas numéricas pelo `bracketRange` (com paridade no servidor).

🐞 Por que existe: a régua antiga da inscrição tratava "Intermediário" como o
PONTO 3,0 (`SKILL_LEVEL_USAP_RANGE`) e comparava o nível declarado por códigos
que o cadastro não usa (`intermediate` × `intermediario`). Um intermediário com
DUPR 3,27 era avisado de que o nível dele era "superior" ao da categoria.
