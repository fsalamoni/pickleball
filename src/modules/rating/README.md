# `rating/` — Ranking nacional + duplas + matchmaking

Ranking nacional, ranking de duplas (Onda 3), head-to-head, matchmaking.

## Status
- **Páginas V2**: `V2Ranking`, `V2DoublesRanking` (Onda 3), `V2FindPlayers`
- **Domain**: `headToHead`, `doublesRanking`, `matchmaking` (puros, testados)
- **Cloud Functions** (region SP): os gatilhos `recomputeRankingOn*` e a
  recuperação agendada `catchUpPlatformRankings` — **o servidor é o único
  escritor** dos rankings; o cliente só lê (ver `docs/18-RANKINGS.md` §8.1)
- **Tests**: 50+

## Schema
- `player_ratings/{userId_format}` — `user_id`, `format`, `rating`, `games_played`
- `rating_history/{id}` — mudanças no rating ao longo do tempo
- `sport_rankings/{esporte}_{uid}` — o ranking de cada esporte que não é
  pickleball (só o servidor grava; `listSportRanking`/`useSportRanking`, tela
  `SportRankingView`; as linhas de uma pessoa por `listSportRankingsOf`/
  `useSportRankingsOf`, bloco `SportStatsCard` no perfil e em Meu desempenho;
  `docs/62-MULTI-ESPORTES.md` §5M)

## Feature flags
- `PLAYER_RATING` — rating individual
- `DOUBLES_RANKING` — ranking de duplas (Onda 3)
- `RATING_HISTORY` — histórico
- `HEAD_TO_HEAD` — comparação 1:1
- `MATCHMAKING` — compatibilidade

## Onde achar mais
- `docs/06-MODULES.md` § rating

## Wave C (Sprint 15, 2026-07-27) — dias de jogo no ranking

> ⚠️ **Histórico.** O `recomputeAllRatings` do cliente descrito abaixo **não
> existe mais** (2026-09-24): era um segundo escritor que gravava só ELO e
> duplas. O cálculo vive em `functions/platformRankings.js`, com as mesmas
> duas fontes, e a regra recusa escrita de ranking vinda do navegador.

`recomputeAllRatings` agora lê **duas coleções** em paralelo:

1. **`tournament_matches`** — jogos de torneio. Mantém o filtro de
   "ranking oficial" (público + encerrado) via
   `eligibleTournamentIdsForRanking`.
2. **`club_event_games`** (NOVO) — espelhamento de jogos decididos de
   **dias de jogo** (Wave C). **Sem filtro de torneio** — sempre
   conta. O publicador (criador do evento + admins do clube) é
   responsável por ligar a chave `publish_to_ranking` no dia de jogo.

Jogos de `club_event_game` são processados em 4b com `side_a_ids`/
`side_b_ids` já como uids (não passam por `tournament_registrations`).
O `source` (no payload final do motor) é `club_event_game`, o que
permite rankings derivados distinguirem a origem dos pontos.

O `recomputeAllRatings` é acionado automaticamente (best-effort, com
`force: true`) após publish/unpublish via
`rankingPublishingService`. Falhas são logadas; o estado das
publicações não depende do resultado do recálculo.

## Governança DUPR — exportação de partidas (flag `dupr_match_export`)

> **Torneio chancelado por federação** (`docs/50` §45): quem manda as
> partidas dele ao DUPR é a federação (Central → Competições → "Planilha
> DUPR", `loadTournamentDuprExport` + `tournamentDuprExport`). A exportação
> geral abaixo as deixa de fora (`sentByFederation`) e diz quantas.

Aba **Admin → Governança → Exportar DUPR**
(`src/v2/components/admin/AdminDuprExportTab.jsx`). Duas listas com
papéis distintos:

1. **Partidas do filtro** — busca em todo o histórico de partidas
   decididas (data, torneio, dia de jogo, clube, evento, atleta, tipo,
   origem, situação DUPR). Serve para procurar e para corrigir a
   situação de qualquer partida.
2. **Aptas a exportar para lançar no DUPR** — a *lista de exportação*.
   Monta-se **sozinha**: partida PRONTA (todos os jogadores com
   `dupr_id`) + situação `pending` + não retirada à mão. O botão
   **Baixar CSV do DUPR** fica nesta lista e leva **exatamente** estas
   partidas — os filtros da busca não influenciam o arquivo.

Nas duas listas o admin marca partidas (todas ou algumas) e aplica em
massa: *pendente*, *exportada*, *lançada no DUPR* e *não lançar no
DUPR*. Na lista de exportação há ainda **Excluir da lista** (e, na
busca, **Devolver à lista de exportação**), que mexe só em
`queue_removed` — a situação DUPR da partida NÃO muda.

**A seleção é do admin, não da tabela**: trocar um filtro nunca
desmarca uma partida que saiu da vista, e a ação em massa continua
valendo para ela (a barra de ações mostra quantas estão fora do
recorte).

### Arquivos

| Camada | Arquivo | Papel |
|---|---|---|
| domain | `domain/duprMatchExport.js` | normalização das partidas, linhas e CSV (27 colunas) |
| domain | `domain/duprReconcile.js` | situações, conferência com o DUPR, **lista de exportação** e upserts do ledger |
| domain | `domain/duprSelection.js` | seleção persistente (imutável, sobrevive aos filtros) |
| domain | `domain/duprExportView.js` | ordenação e paginação das tabelas |
| services | `services/duprExportService.js` | I/O: carga da base, ledger `dupr_export_log`, auditoria |
| hooks | `hooks/useDuprExport.js` | React Query (dados, ledger, mutações) |
| UI | `v2/components/admin/dupr/DuprMatchesTable.jsx` | tabela com seleção, ordenação e paginação |
| UI | `v2/components/admin/dupr/DuprBulkActions.jsx` | barra de ações em massa |

Precedência das situações: `excluded` > `confirmed` > `submitted` >
`exported` > `pending`. Só a ação MANUAL do admin (`force`) pode
rebaixar uma situação; o registro automático do download nunca rebaixa.
Nenhuma partida é alterada — as únicas escritas são no ledger
`dupr_export_log` e em `audit_logs`.

---

## Nível unificado nos sorteios (2026-09-04)

`domain/unifiedLevel.js` + `services/unifiedLevelService.js` equiparam as quatro
descrições de força do atleta numa régua só — a do DUPR, **2.0 – 8.0** — e
definem a prioridade usada por **todos os sorteios da plataforma**:

1. **DUPR informado** no perfil (`athlete_profiles.dupr_rating`);
2. **rating 2.0–8.0 da plataforma** (`player_skill_ratings`), se houver jogos;
3. **ELO do ranking nacional** (`player_ratings`), se houver jogos;
4. **nível declarado no formulário**, convertido para a mesma régua.

As fontes 2 e 3 são ignoradas com zero jogos: ali o valor guardado é só a
semente, que veio do nível declarado de qualquer jeito.

A conversão ELO → 2.0–8.0 usa âncoras derivadas da própria semente da plataforma
(`seedFromLevelOrdinal` × `LEVEL_TABLE`), o que dá uma propriedade testável:
**um atleta que nunca jogou converte de volta exatamente para o nível que
declarou.**

**Leitura pura, sem impacto no banco**: nenhuma coleção nova, nenhum campo novo,
nenhum índice novo (as três coleções são lidas por id de documento), nenhuma
regra alterada, nenhuma escrita.

### Como usar

```js
import { fetchUnifiedLevelsByParticipant } from '@/modules/rating/services/unifiedLevelService';

let levels = null;
try {
  levels = await fetchUnifiedLevelsByParticipant(participants);
} catch {
  levels = null; // best-effort: o sorteio acontece mesmo sem os níveis
}
```

Detalhes, garantias e efeito medido: **`docs/13-NIVEL-UNIFICADO.md`**.

---

## Atualização automática dos rankings (2026-09-11; revisto em 2026-09-24)

**Todo resultado publicado atualiza os três rankings na hora**: ELO/nacional
(`player_ratings`), rating estilo DUPR (`player_skill_ratings`) e duplas
(`doubles_rankings`). Quem faz isso são gatilhos do Firestore em
`functions/index.js`, e não o navegador — materializar ranking é escrita que só
o admin pode fazer, e quem publica um dia de jogo quase nunca é o admin (antes,
a tentativa do cliente era recusada pela regra e morria num `catch`).

- Recálculo: `functions/platformRankings.js` (uma leitura, três rankings).
- **Recuperação agendada** (`catchUpPlatformRankings`, a cada 30 min,
  `functions/rankingCatchUp.js`): se entrou resultado sem passada — gatilho
  perdido com as funções fora do ar —, recalcula. Em dia, não grava nada.
- **O cliente não grava ranking**: `ratingService`/`duprRatingService` só leem,
  e a regra recusa até o admin. O painel admin mostra a última passada do
  servidor (`describeRankingWorker`, `domain/rankingWorkerStatus.js`).
- Rajadas são coalescidas por um lease em `platform_settings/ranking_worker`.
- **Ranking de duplas** classifica por **aproveitamento → vitórias → derrotas →
  saldo**; a regra é `compareDoublesRows` em `domain/doublesRanking.js`, e a
  `position` gravada no banco é a que a tela mostra (a página não reordena).
- Os motores existem duas vezes (cliente e Functions, que é publicado isolado).
  `functions/engines/parity.test.js` prova que são idênticos sobre 400
  partidas — **mexeu num lado, mexa no outro**.
- **W.O.** (docs/18 §12): quanto vale no nacional e no de duplas é a regra do
  admin por motivo — `domain/walkoverPolicy.js` (cópia em
  `functions/walkoverPolicy.js`, paridade), lida e salva por
  `services/rankingPolicyService.js` + `hooks/useWalkoverPolicy.js`; "pela
  metade" é `match.weight` 0,5 no ELO. Nunca entra no 2.0–8.0 nem no DUPR.

Detalhes: `docs/18-RANKINGS.md`.
