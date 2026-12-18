/**
 * O que a página do torneio precisa saber para se desenhar (docs/26 §28):
 * a COR de cada modalidade pela categoria e as DATAS que importam ao jogador,
 * em ordem, com o que já passou e o que vem a seguir. Só leitura, zero banco.
 */
import { categoryBand, bandOfNumber } from '@/core/domain/levelStandard';
import { instanteEmMs, instanteDoDiaEmMs } from '@/core/domain/instant';
import { isDefaultSport } from '@/core/domain/sports';
import { GENDER_CATEGORY, MODALITY_FORMAT, TOURNAMENT_STATUS } from './constants';
import { modalityPriceView, tierPrice } from './bag';

/** As cores das categorias (o desenho do Flavio, 2026-12-18). */
export const LEVEL_TONE = Object.freeze({
  BEGINNER: 'beginner',
  INTERMEDIATE: 'intermediate',
  ADVANCED: 'advanced',
  PRO: 'pro',
  OPEN: 'open',
});

const TOM_DA_FAIXA = {
  beginner: LEVEL_TONE.BEGINNER,
  intermediate: LEVEL_TONE.INTERMEDIATE,
  intermediate_a: LEVEL_TONE.INTERMEDIATE,
  intermediate_b: LEVEL_TONE.INTERMEDIATE,
  advanced: LEVEL_TONE.ADVANCED,
  pro: LEVEL_TONE.PRO,
};

/**
 * A cor da modalidade pela categoria (`skill_level`, e o nome na categoria
 * própria). Sem categoria, categoria que não se entende ou modalidade de outro
 * esporte (a régua é a do pickleball): `null`, e a tela usa a cor neutra.
 * @param {{ skill_level?: string, level_label?: string, sport?: string }|null} modality
 * @param {string} [label] o nome da categoria como a tela mostra
 */
export function modalityTone(modality, label = '') {
  if (!modality?.skill_level || !isDefaultSport(modality)) return null;
  const r = categoryBand(modality.skill_level, label || modality.level_label || '');
  if (!r) return null;
  if (r.open) return LEVEL_TONE.OPEN;
  const faixa = r.band || bandOfNumber(r.range?.[0]);
  return TOM_DA_FAIXA[faixa] || null;
}

const MEIO_DIA = 12 * 3600 * 1000;
const valido = (ms) => Number.isFinite(ms) && ms > 0;

/**
 * As datas do torneio em ordem: abertura e encerramento das inscrições, prazo
 * do pagamento e os dias de jogo. Cada uma com `state`: `done` (passou), `now`
 * (está valendo — os dias de jogo), `next` (a próxima) ou `later`.
 * Com menos de duas datas não há linha do tempo: a capa já diz a única. Torneio
 * cancelado também não tem.
 * @returns {Array<{ key: 'opens'|'closes'|'payment'|'play', ms: number, endMs?: number, state: 'done'|'now'|'next'|'later' }>}
 */
export function tournamentMilestones(tournament, agora = Date.now()) {
  if (!tournament || tournament.status === TOURNAMENT_STATUS.CANCELLED) return [];
  const marcos = [];
  const abre = instanteEmMs(tournament.registration_opens_ms);
  if (valido(abre)) marcos.push({ key: 'opens', ms: abre });
  let fecha = instanteEmMs(tournament.registration_closes_ms);
  // O prazo antigo é só o dia: vale até o fim dele.
  if (!valido(fecha) && tournament.registration_deadline) fecha = instanteDoDiaEmMs(tournament.registration_deadline) + MEIO_DIA - 1;
  if (valido(fecha)) marcos.push({ key: 'closes', ms: fecha });
  const paga = instanteEmMs(tournament.payment_deadline_ms);
  if (valido(paga) && paga !== fecha) marcos.push({ key: 'payment', ms: paga });
  const ini = instanteDoDiaEmMs(tournament.starts_at);
  const fim = instanteDoDiaEmMs(tournament.ends_at);
  if (valido(ini) || valido(fim)) {
    const um = valido(ini) ? ini : fim;
    // O dia é guardado ao meio-dia: o jogo vai da meia-noite do primeiro ao fim do último.
    marcos.push({ key: 'play', ms: um - MEIO_DIA, endMs: (valido(fim) && fim > um ? fim : um) + MEIO_DIA - 1 });
  }
  if (marcos.length < 2) return [];
  marcos.sort((a, b) => a.ms - b.ms);
  let proximaMarcada = false;
  return marcos.map((m) => {
    const fimDoMarco = m.endMs ?? m.ms;
    if (fimDoMarco < agora) return { ...m, state: 'done' };
    if (m.endMs && m.ms <= agora) { proximaMarcada = true; return { ...m, state: 'now' }; }
    if (!proximaMarcada) { proximaMarcada = true; return { ...m, state: 'next' }; }
    return { ...m, state: 'later' };
  });
}

/**
 * O "tipo" da modalidade nas pílulas da página (docs/26 §30): simples, duplas,
 * mistas (duplas de categoria mista) ou equipes.
 * @returns {'simples'|'duplas'|'mistas'|'equipes'}
 */
export function choiceKind(m) {
  if (m?.team_config) return 'equipes';
  if (m?.format === MODALITY_FORMAT.SINGLES) return 'simples';
  return m?.gender_category === GENDER_CATEGORY.MIXED ? 'mistas' : 'duplas';
}

/**
 * Quanto custam as modalidades ESCOLHIDAS na página, na ordem da escolha
 * (centavos). Pela sacola por contagem, cada uma entra no degrau seguinte às
 * `before` inscrições que a pessoa já tem; fora dela, o valor da modalidade.
 * É a estimativa da barra: o diálogo de inscrição mostra a conta da sacola.
 */
export function chosenTotalCents(sacola, chosen = [], before = 0) {
  let total = 0;
  let n = before;
  for (const m of chosen) {
    const v = modalityPriceView(sacola, m);
    if (v.kind === 'bag') { n += 1; total += tierPrice(sacola.tiers, n); } else if (v.kind === 'fee') total += v.cents;
  }
  return total;
}
