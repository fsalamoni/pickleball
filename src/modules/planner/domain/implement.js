/**
 * "Implementar" (docs/61 §12.4): de um cenário sugerido, o que criar no
 * evento — a mesma coisa que a organização faria à mão em "Novo jogo".
 *
 *  · Americano, Americano em etapas e Mexicano → modalidade de SIMPLES no
 *    torneio do evento, com cada pessoa inscrita individualmente.
 *  · Duplas (pontos corridos, grupos e chave, chave com consolação) →
 *    modalidade de DUPLAS, vazia: as duplas entram pela inscrição de sempre.
 *  · Dia de jogo → um dia de jogo (Americano aprimorado) na data e no início
 *    do turno, com as pessoas dentro.
 *
 * Outro esporte (docs/62 §5K): a modalidade e o dia de jogo nascem com o
 * esporte, a categoria é a do esporte (o grupo de um nível só) e o ritmo
 * escolhido vira o formato do placar de cada fase. Em jogo de SIMPLES, pontos
 * corridos, grupos e chave e chave com consolação são modalidades de simples,
 * com cada pessoa inscrita.
 *
 * Puro: devolve as AÇÕES; quem grava é `services/plannerApplyService.js`. Os
 * nomes vão ao banco e por isso são em português (como todo dado gravado).
 * Pessoa acrescentada só na simulação (`extra`) não tem conta: fica de fora e
 * a tela diz quem.
 */
import { TOURNAMENT_STAGE_TYPE, PHASE_DIVISION_MODE, MODALITY_FORMAT, GENDER_CATEGORY, SKILL_LEVEL } from '@/modules/tournament/domain/constants';
import { EXCEPTION_KIND } from '@/modules/tournament/domain/americanoExceptions';
import { LEVEL_BRACKETS, bracketRange } from '@/core/domain/levelBrackets';
import { GAME_DAY_FORMAT } from '@/modules/clubs/domain/gameDayFormats';
import { sportField } from '@/core/domain/sports';
import { PLAN_EXCEPTION, PLAN_FORMAT } from './formats';
import { paceScoring, planBandLevelId, planBandText } from './sportPlan';

export const PLAN_ACTION = Object.freeze({ MODALITY: 'modality', GAME_DAY: 'game_day' });

const NOME_DO_FORMATO = Object.freeze({
  [PLAN_FORMAT.AMERICANO]: 'Americano',
  [PLAN_FORMAT.AMERICANO_ETAPAS]: 'Americano em etapas',
  [PLAN_FORMAT.MEXICANO]: 'Mexicano',
  [PLAN_FORMAT.ROUND_ROBIN_PAIRS]: 'Duplas em pontos corridos',
  [PLAN_FORMAT.GROUPS_KNOCKOUT]: 'Duplas: grupos e chave',
  [PLAN_FORMAT.KNOCKOUT_CONSOLATION]: 'Duplas: chave com consolação',
  [PLAN_FORMAT.PLAY]: 'Dia de jogo',
});

const NOME_EM_SIMPLES = Object.freeze({
  [PLAN_FORMAT.ROUND_ROBIN_PAIRS]: 'Simples em pontos corridos',
  [PLAN_FORMAT.GROUPS_KNOCKOUT]: 'Simples: grupos e chave',
  [PLAN_FORMAT.KNOCKOUT_CONSOLATION]: 'Simples: chave com consolação',
  [PLAN_FORMAT.PLAY]: 'Dia de jogo de simples',
});
const nomeDoFormato = (seg) => (seg.singles && NOME_EM_SIMPLES[seg.format]) || NOME_DO_FORMATO[seg.format];

const SIMPLES = new Set([PLAN_FORMAT.AMERICANO, PLAN_FORMAT.AMERICANO_ETAPAS, PLAN_FORMAT.MEXICANO]);
const nivelPt = (n) => Number(n).toFixed(3).replace('.', ',');

/** "Feminina · 3,500 a 3,999" (ou "Feminina · 3ª a 1ª classe") — o nome do grupo de pessoas, em português. */
export function segmentNamePt(seg, sport) {
  const cat = seg.gender === 'female' ? 'Feminina' : seg.gender === 'male' ? 'Masculina' : 'Todos';
  const doEsporte = planBandText(sport, seg, { pt: true });
  if (doEsporte) return `${cat} · ${doEsporte}`;
  if (seg.levelMin == null && seg.levelMax == null) return cat;
  if (seg.levelMin == null) return `${cat} · até ${nivelPt(seg.levelMax)}`;
  if (seg.levelMax == null) return `${cat} · ${nivelPt(seg.levelMin)} ou mais`;
  return `${cat} · ${nivelPt(seg.levelMin)} a ${nivelPt(seg.levelMax)}`;
}

/** A faixa oficial quando o grupo é exatamente uma; senão "aberta". */
function skillLevelOf(seg, sport) {
  // Outro esporte: a categoria é a dele (um nível só) ou aberta — nunca uma faixa de DUPR.
  if (sportField(sport).sport) return planBandLevelId(sport, seg) || SKILL_LEVEL.OPEN;
  // Sem piso no grupo = a régua começa em 2,000.
  const faixa = LEVEL_BRACKETS.find((b) => {
    const r = bracketRange(b);
    return r && r.min === (seg.levelMin ?? 2) && (r.max ?? null) === (seg.levelMax ?? null);
  });
  return seg.levelMin == null && seg.levelMax == null ? SKILL_LEVEL.OPEN : (faixa || SKILL_LEVEL.OPEN);
}

const complemento = (seg) => (seg.exception === PLAN_EXCEPTION.COMPLEMENT ? [{ kind: EXCEPTION_KIND.AMERICANO_COMPLEMENT }] : []);

/** As fases do torneio para o formato (o que o motor do torneio já sabe jogar). */
export function stagesFor(seg) {
  switch (seg.format) {
    case PLAN_FORMAT.AMERICANO:
      return [{ type: TOURNAMENT_STAGE_TYPE.AMERICANO, division_mode: PHASE_DIVISION_MODE.SINGLE, exceptions: complemento(seg) }];
    case PLAN_FORMAT.AMERICANO_ETAPAS:
      return [{ type: TOURNAMENT_STAGE_TYPE.AMERICANO_ETAPAS, max_per_group: 4, etapa_count: seg.etapas || 2, exceptions: complemento(seg) }];
    case PLAN_FORMAT.MEXICANO:
      return [{ type: TOURNAMENT_STAGE_TYPE.MEXICANO }];
    case PLAN_FORMAT.ROUND_ROBIN_PAIRS:
      return [{ type: TOURNAMENT_STAGE_TYPE.ROUND_ROBIN, division_mode: PHASE_DIVISION_MODE.SINGLE }];
    case PLAN_FORMAT.GROUPS_KNOCKOUT:
      return [
        {
          type: TOURNAMENT_STAGE_TYPE.GROUPS,
          division_mode: PHASE_DIVISION_MODE.GROUP_COUNT,
          group_count: (seg.groups || []).length || 2,
          custom_group_sizes: seg.groups || [],
          qualifiers_per_group: 2,
        },
        { type: TOURNAMENT_STAGE_TYPE.KNOCKOUT },
      ];
    case PLAN_FORMAT.KNOCKOUT_CONSOLATION:
      return [{ type: TOURNAMENT_STAGE_TYPE.KNOCKOUT, exceptions: [{ kind: EXCEPTION_KIND.CONSOLATION }] }];
    default:
      return [];
  }
}

/**
 * As ações para criar o cenário.
 *
 * @param {object} scenario um cenário de `suggestScenarios`
 * @param {{
 *   turns: Array<{ id: string, label?: string, start: string, end: string }>,
 *   date: string,            // 'AAAA-MM-DD'
 *   matchMinutes: number,
 *   people: Map<string, { name: string, photo_url?: string, levelCode?: string|null, gender?: string|null, extra?: boolean }>,
 *   register?: boolean,      // false no torneio avulso: ninguém é inscrito
 *   sport?: string,          // o esporte do planejamento (ausente = pickleball)
 *   pace?: string,           // o ritmo escolhido (formato de placar do esporte)
 * }} ctx
 */
export function scenarioActions(scenario, {
  turns = [], date, matchMinutes, people = new Map(), register = true, sport, pace,
} = {}) {
  const acoes = [];
  const esporte = sportField(sport);
  const placar = paceScoring(sport, pace);
  // O ritmo vira o formato do placar de cada fase (sem ele valeria a partida inteira do esporte).
  const comPlacar = (fases) => (placar ? fases.map((f) => ({ ...f, scoring_override: placar })) : fases);
  const variosTurnos = (scenario?.turns || []).filter((t) => t.segments.length).length > 1;
  (scenario?.turns || []).forEach((tr) => {
    const turno = turns.find((t) => t.id === tr.turnId) || {};
    // As partes do MESMO turno jogam ao mesmo tempo: cada uma recebe as suas
    // quadras do local, em sequência (docs/26 §17) — sem isso todas nasciam
    // na "Quadra 1".
    let proximaQuadra = 1;
    tr.segments.forEach((seg, i) => {
      const n = Math.max(1, Number(seg.courts) || 1);
      const courtNumbers = Array.from({ length: n }, (_, k) => proximaQuadra + k);
      proximaQuadra += n;
      const nome = [variosTurnos ? turno.label : null, segmentNamePt(seg, sport), nomeDoFormato(seg)].filter(Boolean).join(' · ');
      // Torneio avulso (`register: false`): as pessoas são só contagens — a
      // modalidade nasce vazia e ninguém "fica de fora".
      const comConta = register ? seg.people.filter((id) => people.get(id) && !people.get(id).extra) : [];
      const semConta = register ? seg.people.filter((id) => !comConta.includes(id)).map((id) => people.get(id)?.name || id) : [];
      const pessoa = (id) => {
        const p = people.get(id);
        return { user_id: id, name: p.name, photo_url: p.photo_url || null, levelCode: p.levelCode || null, gender: p.gender || null };
      };
      const base = { key: `${tr.turnId}-${i}`, turnId: tr.turnId, name: nome, format: seg.format, exception: seg.exception || null, skipped: semConta };
      if (seg.format === PLAN_FORMAT.PLAY) {
        acoes.push({
          ...base,
          kind: PLAN_ACTION.GAME_DAY,
          gameDay: { date_time: `${date}T${turno.start}`, format: GAME_DAY_FORMAT.AMERICANO_LIVE, play_courts: seg.courts, court_numbers: courtNumbers, note: nome, ...esporte, ...(placar ? { scoring: placar } : {}) },
          people: comConta.map(pessoa),
        });
        return;
      }
      // Inscrição por pessoa: nos formatos de dupla que roda e em todo jogo de simples.
      const simples = SIMPLES.has(seg.format) || seg.singles === true;
      acoes.push({
        ...base,
        kind: PLAN_ACTION.MODALITY,
        modality: {
          name: nome.slice(0, 80),
          format: simples ? MODALITY_FORMAT.SINGLES : MODALITY_FORMAT.DOUBLES,
          gender_category: seg.gender === 'female' ? GENDER_CATEGORY.FEMALE : seg.gender === 'male' ? GENDER_CATEGORY.MALE : GENDER_CATEGORY.OPEN,
          skill_level: skillLevelOf(seg, sport),
          ...esporte,
          max_entries: simples ? seg.people.length : (seg.pairs || Math.floor(seg.people.length / 2)),
          stages: comPlacar(stagesFor(seg)),
          court_count: seg.courts,
          court_numbers: courtNumbers,
          match_duration_minutes: matchMinutes,
          play_date: date,
          play_start_time: turno.start,
          play_end_time: turno.end,
          notes: 'Criada por "Sugerir modalidades".',
        },
        // Duplas: a modalidade nasce vazia — quem joga com quem é a inscrição (ou "Sugerir duplas").
        people: simples ? comConta.map(pessoa) : [],
        pairsLater: !simples,
      });
    });
  });
  return acoes;
}

/** Quantas coisas o cenário cria — o resumo antes de confirmar. */
export function actionsSummary(actions = []) {
  return {
    modalities: actions.filter((a) => a.kind === PLAN_ACTION.MODALITY).length,
    gameDays: actions.filter((a) => a.kind === PLAN_ACTION.GAME_DAY).length,
    registrations: actions.filter((a) => a.kind === PLAN_ACTION.MODALITY).reduce((s, a) => s + a.people.length, 0),
    pairsLater: actions.filter((a) => a.pairsLater).length,
    skipped: [...new Set(actions.flatMap((a) => a.skipped))],
  };
}
