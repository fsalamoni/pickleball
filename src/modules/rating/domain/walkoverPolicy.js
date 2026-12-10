/**
 * COMO O W.O. CONTA NO RANKING DA PLATAFORMA — decisão do admin
 * (`platform_settings/ranking_policy`, campo `walkover`; docs/18 §12).
 *
 * W.O. não tem placar, então nunca entra no 2.0–8.0 (ele mede pelo placar) nem
 * vai ao DUPR (o DUPR ignora forfeits). O que o admin decide é o resto, POR
 * MOTIVO do W.O.:
 *
 *  - ranking nacional (ELO): conta inteiro, conta pela metade (meio K) ou não conta;
 *  - ranking de duplas (vitórias/derrotas): conta ou não conta.
 *
 * O motivo é um fato que quem organiza registra (`wo_reason` no jogo); a
 * consequência é a regra da plataforma — o organizador não decide se conta.
 * W.O. sem motivo (todos os antigos) vale como "outro".
 *
 * Sem o documento vale `as_today` — o que sempre foi: W.O. conta inteiro. Nada
 * muda no ranking até o admin escolher.
 *
 * ⚠️ CÓPIA no servidor: `functions/walkoverPolicy.js` (paridade em
 * `functions/walkoverPolicy.parity.test.js`). Mexer num lado só quebra o teste.
 */

export const WO_REASON = Object.freeze({
  NO_SHOW: 'no_show',
  WITHDRAWAL: 'withdrawal',
  INJURY: 'injury',
  OTHER: 'other',
});

/** Ordem de exibição; os ids são gravados (`wo_reason`): nunca renomeie. */
export const WO_REASONS = Object.freeze([WO_REASON.NO_SHOW, WO_REASON.WITHDRAWAL, WO_REASON.INJURY, WO_REASON.OTHER]);

export const WO_ELO = Object.freeze({ FULL: 'full', HALF: 'half', NONE: 'none' });
export const WO_DOUBLES = Object.freeze({ COUNT: 'count', NONE: 'none' });

const ELO_WEIGHT = Object.freeze({ full: 1, half: 0.5, none: 0 });

const todos = (elo, doubles) => Object.freeze(Object.fromEntries(
  WO_REASONS.map((r) => [r, Object.freeze({ elo, doubles })]),
));

/** Modelos prontos do cartão do admin. Os ids são gravados (`preset`). */
export const WO_PRESETS = Object.freeze({
  as_today: todos(WO_ELO.FULL, WO_DOUBLES.COUNT),
  recommended: Object.freeze({
    no_show: Object.freeze({ elo: WO_ELO.HALF, doubles: WO_DOUBLES.COUNT }),
    withdrawal: Object.freeze({ elo: WO_ELO.NONE, doubles: WO_DOUBLES.NONE }),
    injury: Object.freeze({ elo: WO_ELO.NONE, doubles: WO_DOUBLES.NONE }),
    other: Object.freeze({ elo: WO_ELO.HALF, doubles: WO_DOUBLES.COUNT }),
  }),
  dupr_like: todos(WO_ELO.NONE, WO_DOUBLES.NONE),
});

export const WO_PRESET_IDS = Object.freeze(['as_today', 'recommended', 'dupr_like']);

export const DEFAULT_WALKOVER_POLICY = WO_PRESETS.as_today;

/** Motivo gravado → um dos conhecidos (ausente ou desconhecido = "outro"). */
export function normalizeWoReason(reason) {
  return WO_REASONS.includes(reason) ? reason : WO_REASON.OTHER;
}

/** A regra inteira, com o padrão no que faltar ou vier fora da lista. */
export function normalizeWalkoverPolicy(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  WO_REASONS.forEach((r) => {
    const item = src[r] && typeof src[r] === 'object' ? src[r] : {};
    const padrao = DEFAULT_WALKOVER_POLICY[r];
    out[r] = {
      elo: Object.prototype.hasOwnProperty.call(ELO_WEIGHT, item.elo) ? item.elo : padrao.elo,
      doubles: item.doubles === WO_DOUBLES.COUNT || item.doubles === WO_DOUBLES.NONE ? item.doubles : padrao.doubles,
    };
  });
  return out;
}

/**
 * O que fazer com um W.O. deste motivo.
 * @returns {{ eloWeight: number, doubles: boolean }}
 */
export function walkoverTreatment(policy, reason) {
  const p = normalizeWalkoverPolicy(policy);
  const item = p[normalizeWoReason(reason)];
  return { eloWeight: ELO_WEIGHT[item.elo], doubles: item.doubles === WO_DOUBLES.COUNT };
}

/** O modelo pronto que a regra é (ou `null`, quando o admin personalizou). */
export function matchingWoPreset(policy) {
  const p = normalizeWalkoverPolicy(policy);
  return WO_PRESET_IDS.find((id) => WO_REASONS.every((r) => (
    WO_PRESETS[id][r].elo === p[r].elo && WO_PRESETS[id][r].doubles === p[r].doubles
  ))) || null;
}
