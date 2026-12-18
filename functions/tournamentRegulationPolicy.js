/**
 * RÉGUA do regulamento do torneio (docs/26 §28) — lado do servidor.
 *
 * O que o rascunho aceita (origem, regras do dia, textos editados, seções
 * próprias, texto e PDF externos), a forma do conteúdo congelado numa versão
 * e a lista do que mudou de uma versão para a outra. Pura: sem Firebase.
 *
 * Os ids das seções e as chaves das regras do dia são os de
 * `src/modules/tournament/domain/regulation.js` (paridade em
 * `tournamentRegulation.parity.test.js`): são gravados, nunca renomeie.
 */
const crypto = require('node:crypto');

const SECTION_IDS = Object.freeze([
  'apresentacao', 'regras', 'modalidades', 'elegibilidade', 'inscricoes', 'valores', 'desistencia',
  'transferencia', 'minimo', 'formato', 'sorteio', 'desempate', 'horarios', 'excecoes', 'ranking',
  'premiacao', 'local', 'conduta', 'imagem', 'antidopagem', 'alteracoes',
]);

const ORIGINS = Object.freeze(['generated', 'external_text', 'external_pdf']);

/** Regras do dia: número (mín., máx.), escolha ou texto. `null` = "não dizer nada". */
const DAY_RULES = Object.freeze({
  wo_minutes: { int: [0, 120] },
  warmup_minutes: { int: [0, 30] },
  timeouts: { int: [0, 5] },
  refereeing: { one: ['self', 'finals', 'all'] },
  reschedule: { one: ['agreement', 'never'] },
  reschedule_notice_hours: { int: [0, 168] },
  protest_minutes: { int: [0, 240] },
  ball: { text: 120 },
  dress: { text: 160 },
  director: { text: 120 },
  referee_director: { text: 120 },
});

const LIMITS = Object.freeze({
  sectionText: 8000,
  customSections: 10,
  externalText: 60000,
  title: 160,
  note: 500,
  errataText: 2000,
  errata: 30,
  contentBytes: 400000,
  blocks: 80,
  items: 200,
  rows: 300,
  cell: 1000,
  pdfBytes: 10 * 1024 * 1024,
});

const UPLOAD_PREFIX = 'torneio-regulamento/';
const OFFICIAL_PREFIX = 'torneio-regulamento-oficial/';

const texto = (v, max) => String(v == null ? '' : v).replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').trim().slice(0, max);
const linha = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

function normalizeDayRules(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const out = {};
  for (const [k, spec] of Object.entries(DAY_RULES)) {
    if (!(k in r)) continue;
    const v = r[k];
    if (v === null || v === '') { out[k] = spec.text ? '' : null; continue; }
    if (spec.int) {
      const n = Number(v);
      if (!Number.isInteger(n) || n < spec.int[0] || n > spec.int[1]) return { error: `Valor inválido em "${k}".` };
      out[k] = n;
    } else if (spec.one) {
      if (!spec.one.includes(v)) return { error: `Valor inválido em "${k}".` };
      out[k] = v;
    } else out[k] = linha(v, spec.text);
  }
  return { value: out };
}

const idValido = (v) => /^[a-z0-9]{1,16}$/.test(String(v || ''));

/**
 * O rascunho. `generateId` dá o id da seção própria nova. Devolve
 * `{ value }` ou `{ error }`. O dono do arquivo é conferido por quem chama.
 */
function normalizeDraft(raw, { generateId } = {}) {
  const d = raw && typeof raw === 'object' ? raw : {};
  const origin = ORIGINS.includes(d.origin) ? d.origin : 'generated';
  const dr = normalizeDayRules(d.day_rules);
  if (dr.error) return dr;
  const edits = {};
  if (d.edits && typeof d.edits === 'object') {
    for (const [k, v] of Object.entries(d.edits)) {
      if (!SECTION_IDS.includes(k)) continue;
      const tx = texto(v, LIMITS.sectionText);
      if (tx) edits[k] = tx;
    }
  }
  const custom = [];
  for (const c of Array.isArray(d.custom) ? d.custom.slice(0, LIMITS.customSections + 1) : []) {
    const title = linha(c && c.title, LIMITS.title);
    const body = texto(c && c.text, LIMITS.sectionText);
    if (!title || !body) return { error: 'Cada seção própria precisa de título e texto.' };
    const after = SECTION_IDS.includes(c.after) ? c.after : '';
    custom.push({ id: idValido(c.id) ? c.id : (generateId ? generateId(custom.length) : `c${custom.length}`), title, text: body, after });
  }
  if (custom.length > LIMITS.customSections) return { error: `Até ${LIMITS.customSections} seções próprias.` };
  const external_text = texto(d.external_text, LIMITS.externalText);
  let external_file = null;
  if (d.external_file && typeof d.external_file === 'object') {
    const path = String(d.external_file.path || '');
    if (!path.startsWith(UPLOAD_PREFIX) && !path.startsWith(OFFICIAL_PREFIX)) return { error: 'Envie o arquivo de novo.' };
    external_file = { path: path.slice(0, 300), name: linha(d.external_file.name, 120) || 'regulamento.pdf', size: Math.max(0, Number(d.external_file.size) || 0) };
  }
  if (origin === 'external_text' && !external_text) return { error: 'Cole o texto do regulamento.' };
  if (origin === 'external_pdf' && !external_file) return { error: 'Envie o PDF do regulamento.' };
  return {
    value: {
      origin, day_rules: dr.value, edits, custom, external_text, external_file,
      require_second: d.require_second === true,
    },
  };
}

function normalizeBlock(b) {
  if (!b || typeof b !== 'object') return null;
  if (b.kind === 'p') { const tx = texto(b.text, LIMITS.sectionText); return tx ? { kind: 'p', text: tx } : null; }
  if (b.kind === 'list') {
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, LIMITS.items).map((x) => texto(x, LIMITS.cell)).filter(Boolean);
    return items.length ? { kind: 'list', items } : null;
  }
  if (b.kind === 'table') {
    const cel = (r) => (Array.isArray(r) ? r : []).slice(0, 12).map((x) => linha(x, LIMITS.cell));
    const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, LIMITS.rows).map(cel);
    return rows.length ? { kind: 'table', head: cel(b.head), rows } : null;
  }
  return null;
}

/**
 * O conteúdo que a tela montou e vai ser aprovado e publicado como está.
 * O servidor confere a FORMA e o tamanho; o texto é de quem organiza.
 */
function normalizeContent(raw, origin) {
  const c = raw && typeof raw === 'object' ? raw : {};
  const out = { title: linha(c.title, 200), subtitle: linha(c.subtitle, 200), origin };
  if (origin === 'generated') {
    const sections = [];
    for (const s of (Array.isArray(c.sections) ? c.sections : []).slice(0, SECTION_IDS.length + LIMITS.customSections)) {
      const id = String((s && s.id) || '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);
      const title = linha(s && s.title, 200);
      const blocks = (Array.isArray(s && s.blocks) ? s.blocks : []).slice(0, LIMITS.blocks).map(normalizeBlock).filter(Boolean);
      if (!id || !title || !blocks.length) continue;
      sections.push({
        id, title, blocks,
        ...(s.fingerprint ? { fingerprint: String(s.fingerprint).replace(/[^0-9a-f]/gi, '').slice(0, 16) } : {}),
        ...(s.edited === true ? { edited: true } : {}),
        ...(s.custom === true ? { custom: true } : {}),
      });
    }
    if (!sections.length) return { error: 'O regulamento está vazio.' };
    out.sections = sections;
  } else if (origin === 'external_text') {
    out.text = texto(c.text, LIMITS.externalText);
    if (!out.text) return { error: 'Cole o texto do regulamento.' };
  }
  if (Buffer.byteLength(JSON.stringify(out), 'utf8') > LIMITS.contentBytes) return { error: 'O regulamento passou do tamanho máximo.' };
  return { value: out };
}

/** SHA-256 do conteúdo (o JSON exatamente como fica guardado). */
const contentHash = (json) => crypto.createHash('sha256').update(json, 'utf8').digest('hex');

/** As partes comparáveis de um conteúdo: as seções, ou o texto/arquivo inteiro. */
function partes(c) {
  if (!c) return new Map();
  if (c.origin === 'generated') return new Map((c.sections || []).map((s) => [s.id, { title: s.title, v: JSON.stringify([s.title, s.blocks]) }]));
  if (c.origin === 'external_text') return new Map([['texto', { title: 'Texto do regulamento', v: c.text }]]);
  return new Map([['arquivo', { title: 'Arquivo do regulamento', v: (c.file && c.file.sha256) || '' }]]);
}

/** O que mudou da versão anterior para esta: seção a seção. */
function changesBetween(anterior, atual) {
  if (!anterior) return [];
  const a = partes(anterior);
  const b = partes(atual);
  const out = [];
  b.forEach((x, id) => {
    if (!a.has(id)) out.push({ id, title: x.title, kind: 'added' });
    else if (a.get(id).v !== x.v) out.push({ id, title: x.title, kind: 'changed' });
  });
  a.forEach((x, id) => { if (!b.has(id)) out.push({ id, title: x.title, kind: 'removed' }); });
  if (anterior.origin !== atual.origin) out.unshift({ id: 'origem', title: 'Forma do regulamento', kind: 'changed' });
  return out.slice(0, 60);
}

/**
 * As aprovações bastam? Sempre a de quem é DONO do torneio (quem criou ou o
 * admin da plataforma); com `require_second`, também a de outra pessoa que
 * organiza o torneio.
 */
/**
 * As aprovações bastam? Sempre a de um DONO; com `requireSecond`, duas
 * pessoas diferentes de quem organiza; no torneio chancelado
 * (`requireFederation`), também a da equipe de competições da federação
 * (`federation: true`), que não conta como pessoa da organização.
 */
function approvalsComplete(approvals, requireSecond, requireFederation = false) {
  const lista = Array.isArray(approvals) ? approvals : [];
  const daOrganizacao = lista.filter((a) => a.federation !== true);
  const temDono = daOrganizacao.some((a) => a.owner === true);
  const pessoas = new Set(daOrganizacao.map((a) => a.uid));
  const federacao = !requireFederation || lista.some((a) => a.federation === true);
  return temDono && (!requireSecond || pessoas.size >= 2) && federacao;
}

function normalizeErrata(raw, sectionIds) {
  const e = raw && typeof raw === 'object' ? raw : {};
  const text = texto(e.text, LIMITS.errataText);
  const reason = linha(e.reason, LIMITS.note);
  if (text.length < 3) return { error: 'Escreva a errata.' };
  if (reason.length < 3) return { error: 'Diga o motivo da errata.' };
  const section_id = (sectionIds || []).includes(e.section_id) ? e.section_id : '';
  return { value: { text, reason, section_id } };
}

module.exports = {
  SECTION_IDS, ORIGINS, DAY_RULES, LIMITS, UPLOAD_PREFIX, OFFICIAL_PREFIX,
  normalizeDayRules, normalizeDraft, normalizeContent, contentHash, changesBetween, approvalsComplete, normalizeErrata,
};
