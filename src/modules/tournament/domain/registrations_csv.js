/**
 * Domínio puro de exportação de inscrições em CSV (flag registrations_csv).
 *
 * Recebe as inscrições + modalidades + rótulos e devolve uma string CSV com BOM
 * (para o Excel pt-BR reconhecer UTF-8) e separador `;` (padrão brasileiro).
 * Sem I/O — o download é responsabilidade da UI.
 */
import { resolveRegistrationContact } from './registrationContact.js';
import { answerColumns, answerText, normalizeAnswers } from './registrationQuestions.js';
import { t, tk } from '@/core/i18n';

const BOM = String.fromCharCode(0xFEFF);
const SEP = ';';

/** Escapa um campo CSV: aspas duplas quando há separador, aspas ou quebra. */
export function csvField(value) {
  const s = String(value ?? '');
  if (s.includes(SEP) || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Monta uma linha CSV a partir de um array de campos. */
export function csvRow(fields) {
  return fields.map(csvField).join(SEP);
}

const HEADERS = [
  tk('Modalidade'), tk('Inscrição'), tk('Jogador A'), tk('E-mail A'), tk('Nível A'),
  tk('Jogador B'), tk('E-mail B'), tk('Nível B'), tk('Status'), tk('Provisória'), tk('Pagamento'),
];

/**
 * Gera o conteúdo CSV das inscrições.
 * @param {Array} registrations
 * @param {object} opts
 * @param {Array} [opts.modalities] para mapear modality_id → nome
 * @param {Record<string,string>} [opts.statusLabels]
 * @param {Record<string,string>} [opts.paymentLabels]
 * @param {Map<string,object>} [opts.contacts] P0-02 — contato por id da
 *   inscrição, vindo da subcoleção privada. Ausente, cai no campo público
 *   (inscrições legadas), então o CSV do organizador nunca fica sem e-mail.
 * @param {Array} [opts.questions] perguntas da inscrição (docs/26 §22.5)
 * @param {Map<string,object>} [opts.answers] respostas por id da inscrição
 * @returns {string} CSV (com BOM)
 */
export function buildRegistrationsCsv(registrations = [], opts = {}) {
  const {
    modalities = [], statusLabels = {}, paymentLabels = {}, contacts = null,
    questions = [], answers = null,
  } = opts;
  const extras = answerColumns(questions);
  const respostas = (r) => {
    if (!extras.length) return [];
    const a = normalizeAnswers(questions, answers?.get?.(r.id));
    return extras.map(({ q, slot }) => answerText(q, a[slot]?.[q.id]));
  };
  const modalityName = new Map(modalities.map((m) => [m.id, m.name]));
  const contatoDe = (r) => resolveRegistrationContact(r, contacts?.get?.(r.id) || null);

  const rows = (registrations || []).map((r) => csvRow([
    modalityName.get(r.modality_id) || r.modality_name || '',
    r.label || `${r.player_a_name || ''}${r.player_b_name ? ` / ${r.player_b_name}` : ''}`,
    r.player_a_name || '',
    contatoDe(r).player_a_email || '',
    r.player_a_level || '',
    r.player_b_name || '',
    contatoDe(r).player_b_email || '',
    r.player_b_level || '',
    statusLabels[r.status] || r.status || '',
    r.is_provisional ? t('Sim') : '',
    r.payment_status ? (paymentLabels[r.payment_status] || r.payment_status) : '',
    ...respostas(r),
  ]));

  return BOM + [csvRow([...HEADERS.map((h) => t(h)), ...extras.map((c) => c.header)]), ...rows].join('\r\n');
}

/** Nome de arquivo do CSV a partir do nome do torneio. */
export function registrationsCsvFilename(tournamentName) {
  const base = String(tournamentName || 'torneio')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 50) || 'torneio';
  return `inscricoes-${base}.csv`;
}
