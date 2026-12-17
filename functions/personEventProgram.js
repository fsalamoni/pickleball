/**
 * A PROGRAMAÇÃO DO EVENTO DE PESSOA (docs/65 §3.4–3.5): as atividades e os
 * dias de jogo do evento. Tudo mora no próprio `person_events/{id}` (a coleção
 * não tem regra; só este servidor grava):
 *   - `schedule[]`: as atividades (abertura, credenciamento, congresso
 *     técnico, clínica…), com a régua `normalizeSchedule` (cópia no cliente,
 *     paridade). Cada uma diz se vai para a página (`public`).
 *   - `game_day_ids[]`: os dias de jogo do evento. São dias de jogo COMUNS
 *     (`game_days`), geridos onde sempre foram; o evento só os aponta. Nada é
 *     gravado no dia de jogo, e tirar do evento não apaga nada.
 *
 * Ações (pela callable `eventManage`), todas só de quem ORGANIZA o evento:
 *   - `pe_schedule` `{ id, schedule }`: grava a lista inteira.
 *   - `pe_game_day_link` `{ id, game_day_id }`: só um dia de jogo que a pessoa
 *     CRIOU (ou o admin da plataforma), ativo e que não é de clube (esse mora
 *     no evento do clube).
 *   - `pe_game_day_unlink` `{ id, game_day_id }`.
 */
const P = require('./personEventPolicy.js');
const { resolveTarget } = require('./eventTargets.js');
const { FederationError } = require('./federations.js');

const COL = 'person_events';
const KINDS = ['person_event'];
const MAX_DIAS = 10;

const falha = (code, msg) => { throw new FederationError(code, msg); };
const ts = (ctx) => ctx.Timestamp.fromMillis(ctx.now);
const idValido = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && !v.includes('/');

async function alvoQueOrganiza(ctx, actor, id) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const alvo = await resolveTarget(ctx, actor, { kind: 'person_event', id }, KINDS);
  if (!alvo.canModerate) falha('permission-denied', 'Só quem organiza o evento cuida da programação.');
  return alvo;
}

function auditoria(ctx, w, actor, action, entityId, details = {}) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: 'person_event', entity_id: entityId, actor_uid: actor.uid, details, created_at: ts(ctx),
  });
}

async function schedule(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const v = P.normalizeSchedule(data.schedule);
  if (v.error) falha('invalid-argument', v.error);
  const w = ctx.db.batch();
  w.update(ctx.db.collection(COL).doc(alvo.id), { schedule: v.value, updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'person_event_schedule_saved', alvo.id, { count: v.value.length });
  await w.commit();
  return { ok: true, schedule: v.value };
}

async function linkGameDay(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const gid = data.game_day_id;
  if (!idValido(gid)) falha('invalid-argument', 'Escolha um dia de jogo.');
  const atuais = Array.isArray(alvo.doc.game_day_ids) ? alvo.doc.game_day_ids : [];
  if (atuais.includes(gid)) return { ok: true, already: true };
  if (atuais.length >= MAX_DIAS) falha('failed-precondition', 'No máximo 10 dias de jogo por evento.');
  const s = await ctx.db.collection('game_days').doc(gid).get();
  if (!s.exists) falha('not-found', 'Dia de jogo não encontrado.');
  const gd = s.data();
  if (gd.created_by !== actor.uid && !actor.isPlatformAdmin) falha('permission-denied', 'Só quem criou o dia de jogo pode pô-lo num evento.');
  if (gd.status === 'archived') falha('failed-precondition', 'Este dia de jogo foi arquivado.');
  if (gd.club_id) falha('failed-precondition', 'Dia de jogo de clube fica no evento do clube.');
  const w = ctx.db.batch();
  w.update(ctx.db.collection(COL).doc(alvo.id), { game_day_ids: ctx.FieldValue.arrayUnion(gid), updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'person_event_game_day_linked', alvo.id, { game_day_id: gid });
  await w.commit();
  return { ok: true };
}

async function unlinkGameDay(ctx, actor, data) {
  const alvo = await alvoQueOrganiza(ctx, actor, data.id);
  const gid = data.game_day_id;
  if (!idValido(gid)) falha('invalid-argument', 'Escolha um dia de jogo.');
  const w = ctx.db.batch();
  w.update(ctx.db.collection(COL).doc(alvo.id), { game_day_ids: ctx.FieldValue.arrayRemove(gid), updated_ms: ctx.now });
  auditoria(ctx, w, actor, 'person_event_game_day_unlinked', alvo.id, { game_day_id: gid });
  await w.commit();
  return { ok: true };
}

/**
 * Os dias de jogo do evento para a tela: quem organiza vê todos (e os que
 * sumiram ou foram arquivados, marcados, para poder tirar); os outros, só os
 * ativos e públicos.
 */
async function diasDoEvento(ctx, ev, organiza) {
  const ids = (Array.isArray(ev && ev.game_day_ids) ? ev.game_day_ids : []).filter(idValido).slice(0, MAX_DIAS);
  if (!ids.length) return [];
  const docs = await ctx.db.getAll(...ids.map((id) => ctx.db.collection('game_days').doc(id)));
  const out = [];
  docs.forEach((s, i) => {
    if (!s.exists) {
      if (organiza) out.push({ id: ids[i], missing: true });
      return;
    }
    const g = s.data();
    const arquivado = g.status === 'archived';
    if (!organiza && (arquivado || g.visibility !== 'public')) return;
    out.push({
      id: s.id,
      title: g.title || '',
      date: g.date || null,
      time: g.time || null,
      location: g.location || '',
      format: g.format || '',
      visibility: g.visibility || 'public',
      archived: arquivado,
    });
  });
  return out.sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')) || String(a.time || '').localeCompare(String(b.time || '')));
}

const ACOES = {
  pe_schedule: schedule,
  pe_game_day_link: linkGameDay,
  pe_game_day_unlink: unlinkGameDay,
};

module.exports = { ACOES, MAX_DIAS, diasDoEvento };
