/**
 * PADRÕES DE FORMATO — a régua do servidor (docs/26 §21). Cópia de
 * `followPatch` (src/modules/tournament/domain/formatPatterns.js), com teste de
 * paridade em tournamentFormatsPolicy.parity.test.js: mexer num lado só quebra
 * o teste.
 *
 * A modalidade que segue um padrão guarda a FOTOGRAFIA dele já normalizada
 * (`format_rule.snapshot`); aqui só se escolhe a faixa pelo número de inscritos.
 */

/** As situações de inscrição que jogam (`ACTIVE_REGISTRATION_STATUSES`). */
const ATIVAS = Object.freeze(['confirmed', 'checked_in']);

const emOrdem = (v) => {
  if (Array.isArray(v)) return v.map(emOrdem);
  if (v && typeof v === 'object') return Object.fromEntries(Object.keys(v).sort().map((k) => [k, emOrdem(v[k])]));
  return v;
};
const mesmo = (a, b) => JSON.stringify(emOrdem(a)) === JSON.stringify(emOrdem(b));

function faixaPara(foto, n) {
  const k = Math.max(0, Math.floor(Number(n)) || 0);
  const minimo = foto && foto.minimum && Number.isFinite(foto.minimum.count) ? foto.minimum.count : 2;
  if (k < minimo) return null;
  const faixas = Array.isArray(foto && foto.bands) ? foto.bands : [];
  return faixas.find((b) => k >= b.from && (b.to == null || k <= b.to)) || null;
}

/** O que mudar na modalidade com `n` inscritos ativos; `null` = nada. */
function ajusteDoPadrao(modalidade, n) {
  const foto = modalidade && modalidade.format_rule && modalidade.format_rule.snapshot;
  if (!foto) return null;
  const faixa = faixaPara(foto, n);
  if (!faixa) return null;
  const ajuste = {};
  if (!mesmo(modalidade.stages || [], faixa.stages || [])) ajuste.stages = faixa.stages || [];
  const dur = faixa.match_duration_minutes;
  if (dur && dur !== modalidade.match_duration_minutes) ajuste.match_duration_minutes = dur;
  return Object.keys(ajuste).length > 0 ? ajuste : null;
}

module.exports = { ATIVAS, faixaPara, ajusteDoPadrao };
