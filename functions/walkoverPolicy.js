/**
 * Como o W.O. conta no ranking da plataforma (decisão do admin em
 * `platform_settings/ranking_policy.walkover`; docs/18 §11).
 *
 * ⚠️ CÓPIA de `src/modules/rating/domain/walkoverPolicy.js` (o pacote de
 * Functions é publicado isolado). Paridade em `walkoverPolicy.parity.test.js`.
 */

const WO_REASONS = Object.freeze(['no_show', 'withdrawal', 'injury', 'other']);
const ELO_WEIGHT = Object.freeze({ full: 1, half: 0.5, none: 0 });

const todos = (elo, doubles) => Object.freeze(Object.fromEntries(
  WO_REASONS.map((r) => [r, Object.freeze({ elo, doubles })]),
));

const WO_PRESETS = Object.freeze({
  as_today: todos('full', 'count'),
  recommended: Object.freeze({
    no_show: Object.freeze({ elo: 'half', doubles: 'count' }),
    withdrawal: Object.freeze({ elo: 'none', doubles: 'none' }),
    injury: Object.freeze({ elo: 'none', doubles: 'none' }),
    other: Object.freeze({ elo: 'half', doubles: 'count' }),
  }),
  dupr_like: todos('none', 'none'),
});

const DEFAULT_WALKOVER_POLICY = WO_PRESETS.as_today;

function normalizeWoReason(reason) {
  return WO_REASONS.includes(reason) ? reason : 'other';
}

function normalizeWalkoverPolicy(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  WO_REASONS.forEach((r) => {
    const item = src[r] && typeof src[r] === 'object' ? src[r] : {};
    const padrao = DEFAULT_WALKOVER_POLICY[r];
    out[r] = {
      elo: Object.prototype.hasOwnProperty.call(ELO_WEIGHT, item.elo) ? item.elo : padrao.elo,
      doubles: item.doubles === 'count' || item.doubles === 'none' ? item.doubles : padrao.doubles,
    };
  });
  return out;
}

function walkoverTreatment(policy, reason) {
  const p = normalizeWalkoverPolicy(policy);
  const item = p[normalizeWoReason(reason)];
  return { eloWeight: ELO_WEIGHT[item.elo], doubles: item.doubles === 'count' };
}

module.exports = {
  WO_REASONS, WO_PRESETS, DEFAULT_WALKOVER_POLICY,
  normalizeWoReason, normalizeWalkoverPolicy, walkoverTreatment,
};
