/**
 * PLANEJAMENTO DO EVENTO (flag `format_planner`, docs/61 §12.5): o rascunho
 * do "Sugerir modalidades" — turnos, quadras, ritmo, o que importa e a
 * categoria/turno de cada pessoa — e, quando quem organiza liga, a pergunta
 * "em que turno você joga?" a quem participa.
 *
 * `event_planner/club_event_{id}` NÃO tem regra: só este servidor grava e lê
 * (o `firestore.rules` está no teto, e o turno de cada pessoa não vai para
 * coleção de leitura ampla). As ações entram pela callable `eventManage`:
 *   - `planner_get` / `planner_save`: só quem ORGANIZA (`eventTargets.js`).
 *   - `planner_turns` / `planner_turn_set`: quem participa vê os turnos e a
 *     PRÓPRIA resposta, e responde por si — nunca vê a de outra pessoa.
 * `person_uids` acompanha quem aparece no rascunho, para a exclusão de conta.
 */
const { resolveTarget } = require('./eventTargets.js');
const { FederationError } = require('./federations.js');

const COL = 'event_planner';
/** Limites — cópia em `src/modules/planner/domain/draft.js` (paridade em `eventPlanner.test.js`). */
const LIMITS = Object.freeze({ TURNS_MAX: 3, LABEL_MAX: 40, COURTS_MAX: 30, PEOPLE_MAX: 600, EXTRAS_MAX: 60, NAME_MAX: 60, IDS_MAX: 12 });
/** O turno de quem fica o evento todo (o mesmo `ALL_TURNS` da tela). */
const ALL_TURNS = 'dia';
const GENEROS = ['', 'male', 'female'];
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);
const inteiro = (v, min, max, padrao) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao;
};

async function flagLigada(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return Boolean(s.exists && (s.data().feature_flags || {}).format_planner === true);
}

async function alvo(ctx, actor, data, { organizar }) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  if (!(await flagLigada(ctx))) falha('failed-precondition', 'O planejamento de modalidades não está disponível.');
  const a = await resolveTarget(ctx, actor, { kind: 'club_event', id: data.id });
  if (organizar && !a.canModerate) falha('permission-denied', 'Só quem organiza o evento faz isso.');
  if (!organizar && !a.participates) falha('permission-denied', 'Só quem participa do evento responde.');
  return a;
}

const ids = (lista) => [...new Set((Array.isArray(lista) ? lista : []).map(String).filter((x) => ID.test(x)))].slice(0, LIMITS.IDS_MAX);

/** O rascunho que veio da tela, limpo: o que não reconhece, descarta. */
function limparRascunho(d) {
  const src = d && typeof d === 'object' ? d : {};
  const vistos = new Set();
  const turns = (Array.isArray(src.turns) ? src.turns : [])
    .filter((x) => x && ID.test(String(x.id)) && String(x.id) !== ALL_TURNS && !vistos.has(String(x.id)) && vistos.add(String(x.id)))
    .slice(0, LIMITS.TURNS_MAX)
    .map((x) => ({
      id: String(x.id),
      label: texto(x.label, LIMITS.LABEL_MAX) || 'Turno',
      start: HORA.test(x.start) ? x.start : '08:00',
      end: HORA.test(x.end) ? x.end : '12:00',
      courts: inteiro(x.courts, 1, LIMITS.COURTS_MAX, 1),
    }));
  const turnos = new Set([ALL_TURNS, ...turns.map((x) => x.id)]);
  const pessoa = (o) => {
    const out = {};
    if (typeof o.include === 'boolean') out.include = o.include;
    if (GENEROS.includes(o.gender)) out.gender = o.gender;
    if (turnos.has(o.turn)) out.turn = o.turn;
    return out;
  };
  const overrides = Object.fromEntries(
    Object.entries(src.overrides && typeof src.overrides === 'object' ? src.overrides : {})
      .filter(([uid, o]) => UID.test(uid) && o && typeof o === 'object')
      .slice(0, LIMITS.PEOPLE_MAX)
      .map(([uid, o]) => [uid, pessoa(o)])
      .filter(([, o]) => Object.keys(o).length),
  );
  const extras = (Array.isArray(src.extras) ? src.extras : [])
    .filter((x) => x && ID.test(String(x.id)) && texto(x.name, LIMITS.NAME_MAX))
    .slice(0, LIMITS.EXTRAS_MAX)
    .map((x) => ({ id: String(x.id), name: texto(x.name, LIMITS.NAME_MAX), include: x.include !== false, gender: GENEROS.includes(x.gender) ? x.gender : '', turn: turnos.has(x.turn) ? x.turn : ALL_TURNS }));
  return {
    // O esporte do planejamento e o jogo de simples (docs/62 §5K): só entram
    // quando vieram — o rascunho de pickleball segue igual ao de sempre.
    ...(typeof src['sport'] === 'string' && ID.test(src['sport']) ? { sport: src['sport'] } : {}),
    ...(src.singles === true ? { singles: true } : {}),
    turns,
    pace: ID.test(String(src.pace || '')) ? String(src.pace) : '11',
    custom_minutes: inteiro(src.custom_minutes, 5, 240, 20),
    priorities: ids(src.priorities),
    formats: ids(src.formats),
    overrides,
    extras,
  };
}

async function ler(ctx, key) {
  const s = await ctx.db.collection(COL).doc(key).get();
  const d = s.exists ? s.data() : {};
  return {
    draft: d.draft && typeof d.draft === 'object' ? d.draft : null,
    ask_turn: d.ask_turn === true,
    answers: d.answers && typeof d.answers === 'object' ? d.answers : {},
    updated_ms: Number(d.updated_ms) || 0,
  };
}

const personUids = (draft, answers) => [...new Set([...Object.keys((draft && draft.overrides) || {}), ...Object.keys(answers || {})])];
const respostas = (answers) => Object.fromEntries(Object.entries(answers).map(([u, a]) => [u, a && a.turn]).filter(([, t]) => t));

async function plannerGet(ctx, actor, data) {
  const a = await alvo(ctx, actor, data, { organizar: true });
  const p = await ler(ctx, a.key);
  return { ok: true, draft: p.draft, ask_turn: p.ask_turn, answers: respostas(p.answers), updated_ms: p.updated_ms };
}

async function plannerSave(ctx, actor, data) {
  const a = await alvo(ctx, actor, data, { organizar: true });
  const draft = limparRascunho(data.draft);
  const ref = ctx.db.collection(COL).doc(a.key);
  const askTurn = data.ask_turn === true && draft.turns.length > 0;
  await ctx.db.runTransaction(async (tr) => {
    const s = await tr.get(ref);
    const answers = s.exists && s.data().answers && typeof s.data().answers === 'object' ? s.data().answers : {};
    tr.set(ref, {
      kind: 'club_event', event_id: a.id, club_id: a.clubId, draft, ask_turn: askTurn, answers,
      person_uids: personUids(draft, answers), updated_ms: ctx.now, updated_by: actor.uid,
    });
  });
  return { ok: true, draft, ask_turn: askTurn, updated_ms: ctx.now };
}

/** O que quem participa vê: se a pergunta está ligada, os turnos e a PRÓPRIA resposta. */
async function plannerTurns(ctx, actor, data) {
  const a = await alvo(ctx, actor, data, { organizar: false });
  const p = await ler(ctx, a.key);
  const turns = p.draft && Array.isArray(p.draft.turns) ? p.draft.turns : [];
  if (!p.ask_turn || !turns.length) return { ok: true, ask: false, turns: [], mine: null };
  const minha = p.answers[actor.uid] && p.answers[actor.uid].turn;
  return {
    ok: true,
    ask: true,
    turns: turns.map((x) => ({ id: x.id, label: x.label, start: x.start, end: x.end })),
    mine: minha === ALL_TURNS || turns.some((x) => x.id === minha) ? minha : null,
  };
}

async function plannerTurnSet(ctx, actor, data) {
  const a = await alvo(ctx, actor, data, { organizar: false });
  const ref = ctx.db.collection(COL).doc(a.key);
  await ctx.db.runTransaction(async (tr) => {
    const s = await tr.get(ref);
    const d = s.exists ? s.data() : {};
    const turns = d.draft && Array.isArray(d.draft.turns) ? d.draft.turns : [];
    if (d.ask_turn !== true || !turns.length) falha('failed-precondition', 'A organização não está perguntando o turno.');
    if (data.turn !== ALL_TURNS && !turns.some((x) => x.id === data.turn)) falha('invalid-argument', 'Turno inválido.');
    const answers = { ...(d.answers || {}), [actor.uid]: { turn: data.turn, ms: ctx.now } };
    tr.update(ref, { answers, person_uids: personUids(d.draft, answers) });
  });
  return { ok: true, mine: data.turn };
}

/** O evento foi APAGADO: o planejamento sai junto. */
async function cleanupPlanner(ctx, eventId) {
  await ctx.db.collection(COL).doc(`club_event_${eventId}`).delete();
}

/** Exclusão de conta: a pessoa sai do rascunho (categoria/turno marcados e a resposta dela). */
function patchPlanner(d, uid) {
  if (!Array.isArray(d.person_uids) || !d.person_uids.includes(uid)) return null;
  const answers = { ...(d.answers || {}) };
  delete answers[uid];
  const overrides = { ...((d.draft && d.draft.overrides) || {}) };
  delete overrides[uid];
  const draft = d.draft ? { ...d.draft, overrides } : d.draft;
  return { answers, draft: draft || null, person_uids: d.person_uids.filter((u) => u !== uid) };
}

const ACOES = {
  planner_get: plannerGet,
  planner_save: plannerSave,
  planner_turns: plannerTurns,
  planner_turn_set: plannerTurnSet,
};

module.exports = { ACOES, cleanupPlanner, patchPlanner, limparRascunho, COL, LIMITS, ALL_TURNS };
