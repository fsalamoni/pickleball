/**
 * EQUIPE E TAREFAS do evento — de clube e de pessoa (docs/65 §4), pela
 * callable `eventManage`. Tudo só do servidor (as regras estão no teto):
 *   - a equipe, as funções próprias e o quadro moram em `event_ops/{chave}`
 *     (`team[]`, `team_uids[]`, `team_roles[]`, `board`), o documento de
 *     operação que o evento já tem;
 *   - as tarefas, em `event_tasks/{chave}__{id}` (sem regra), uma por
 *     documento, para o quadro grande não estourar o documento.
 * A chave é a do alvo (`club_event_{id}` ou `person_event_{id}`). Quem
 * organiza faz tudo; quem é da equipe e tem conta (situação `active`) vê a
 * equipe e as tarefas e move as SUAS. Flag: `event_operations` no evento de
 * clube e `events_for_all` no evento de pessoa.
 */
const {
  resolveTarget, colDoAlvo, TOOL_KINDS, toolKind, toolsOn, linkDaGestao, torneioDoAlvo,
} = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');
const P = require('./eventTeamPolicy.js');
const { syncStaff } = require('./tournamentStaff.js');

const OPS = 'event_ops';
const TASKS = 'event_tasks';
/** Os modelos de tarefas guardados pela PESSOA (docs/65 §8.3), `{uid}`, sem regra: só o servidor. */
const MY_TPL = 'event_task_templates';
/** No clube a flag da operação; no evento de pessoa a `events_for_all`; no torneio a `tournament_org_tools` (`toolsOn`). */
const FLAG = { club_event: 'event_operations', person_event: 'events_for_all', tournament: 'tournament_org_tools' };
const ligadaEm = (flags, kind) => toolsOn(flags, kind, FLAG[kind] || FLAG.club_event);

const falha = (code, msg) => { throw new FederationError(code, msg); };
const novoId = (ctx, p) => `${p}${ctx.now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

async function flagLigada(ctx, kind) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return ligadaEm(s.exists ? s.data().feature_flags : {}, kind);
}

/** A pessoa na equipe do evento (convidada ou ativa), ou `null`. */
async function daEquipe(ctx, key, uid) {
  if (!uid) return null;
  const s = await ctx.db.collection(OPS).doc(key).get();
  const team = s.exists && Array.isArray(s.data().team) ? s.data().team : [];
  return team.find((m) => m.uid === uid) || null;
}

function lerEquipe(d, kind = d.kind) {
  const roles = Array.isArray(d.team_roles) ? d.team_roles : [];
  return {
    team: Array.isArray(d.team) ? d.team : [],
    roles,
    board: d.board && Array.isArray(d.board.columns) ? d.board : P.DEFAULT_BOARD,
    // O que cada função libera (docs/65 §8.4); ausente = nada além de Equipe e Tarefas.
    grants: P.normalizeRoleGrants(d.team_role_grants, [...P.ROLES, ...roles.map((r) => r.id)], kind),
  };
}

/**
 * No TORNEIO, quem o administra (quem criou e `tournament_admins`) também é
 * da equipe (docs/65 §10.2): entra na lista como pessoa ativa, com o selo
 * "administra", e pode ser responsável por tarefas. O id é o de sempre de
 * quem tem conta (`u_{uid}`), então quem já estava na equipe não se repete.
 */
async function comAdmins(ctx, alvo, team) {
  if (alvo.kind !== 'tournament') return team;
  const snap = await ctx.db.collection('tournament_admins').where('tournament_id', '==', alvo.id).get();
  const dono = String(alvo.doc.creator_uid || '');
  const admins = new Map(snap.docs.map((d) => [String(d.data().user_id || ''), String(d.data().user_name || '')]));
  if (dono && !admins.has(dono)) admins.set(dono, '');
  admins.delete('');
  const marca = (m) => (m.uid && admins.has(m.uid) ? { ...m, admin: true, owner: m.uid === dono } : m);
  const naEquipe = new Set(team.map((m) => m.uid).filter(Boolean));
  const extras = [...admins].filter(([uid]) => !naEquipe.has(uid))
    .map(([uid, name]) => ({ id: `u_${uid}`, uid, name: name || 'Organizador', roles: [], status: 'active', admin: true, owner: uid === dono }));
  return [...team.map(marca), ...extras];
}

/** Depois de mudar a equipe do torneio, as áreas que as regras leem (`tournament_staff`). */
const refazerAreas = (ctx, alvo) => (alvo.kind === 'tournament' ? syncStaff(ctx, alvo.id) : null);

/**
 * A pessoa ATIVA da equipe tem a concessão `grant` neste evento? (docs/65
 * §8.4). Usada pela presença (`eventOps`) e pelo financeiro (`eventFinance`).
 */
async function grantsDaPessoa(ctx, key, uid) {
  if (!uid) return [];
  const s = await ctx.db.collection(OPS).doc(key).get();
  if (!s.exists) return [];
  const eq = lerEquipe(s.data());
  return P.grantsOf(eq.team.find((m) => m.uid === uid), eq.grants);
}
const concede = async (ctx, key, uid, grant) => (await grantsDaPessoa(ctx, key, uid)).includes(grant);

const linkDasTarefas = (alvo) => linkDaGestao(alvo, 'tarefas');
const linkDaEquipe = (alvo) => linkDaGestao(alvo, 'equipe');

/**
 * Quem chama e o que pode: `org` (organiza) ou `me` (a pessoa da equipe).
 * `{ org: true }` exige quem organiza; `{ ativo: false }` aceita a convidada.
 */
async function acesso(ctx, actor, data, { org = false, ativo = true } = {}) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const kind = toolKind(data);
  if (!(await flagLigada(ctx, kind))) falha('failed-precondition', 'A equipe e as tarefas não estão disponíveis.');
  const alvo = await resolveTarget(ctx, actor, { kind, id: data.id }, TOOL_KINDS);
  const ref = ctx.db.collection(OPS).doc(alvo.key);
  const s = await ref.get();
  const d = s.exists ? s.data() : {};
  const eq = lerEquipe(d, alvo.kind);
  const pessoas = await comAdmins(ctx, alvo, eq.team);
  const me = pessoas.find((m) => m.uid === actor.uid) || null;
  const my_grants = P.grantsOf(me, eq.grants);
  // `org: 'team'`: quem organiza OU quem tem a atribuição "Montar a equipe" (só no torneio).
  const montaEquipe = org === 'team' && alvo.kind === 'tournament' && my_grants.includes('team');
  const pode = alvo.canModerate || montaEquipe || (!org && me && (me.status === 'active' || !ativo));
  if (!pode) falha('permission-denied', org ? 'Só quem organiza o evento faz isso.' : 'Você não está na equipe deste evento.');
  return { alvo, ref, d, ...eq, pessoas, me, org: Boolean(alvo.canModerate), my_grants };
}

/**
 * Quem monta a equipe sem administrar só dá o que ELE tem (docs/65 §10.2):
 * as atribuições da pessoa (pela função e as próprias) cabem nas suas.
 */
function cabeNasMinhas(a, membro) {
  if (a.org) return;
  const dela = P.grantsOf({ ...membro, status: 'active' }, a.grants);
  if (!dela.every((g) => a.my_grants.includes(g))) {
    falha('permission-denied', 'Você só pode dar a alguém as atribuições que você tem.');
  }
}

/**
 * Criar, editar e apagar tarefas (docs/65 §8.4): quem organiza, quem tem a
 * função com "tarefas" liberado, ou quem COORDENA as modalidades da tarefa
 * (todas as modalidades envolvidas — a de antes e a de agora — são dela).
 */
function podeMexerNasTarefas(a, modalidades) {
  if (a.org || a.my_grants.includes('tasks')) return;
  const minhas = (a.me && a.me.modalities) || [];
  const ok = minhas.length && modalidades.length && modalidades.every((m) => m && minhas.includes(m));
  if (!ok) falha('permission-denied', 'Só quem organiza, quem tem a função liberada ou quem coordena a modalidade mexe nesta tarefa.');
}

function base(alvo, ctx) {
  return { kind: alvo.kind, event_id: alvo.id, ...(alvo.clubId ? { club_id: alvo.clubId } : {}), updated_ms: ctx.now };
}

function auditoria(ctx, w, actor, action, alvo, details) {
  w.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: alvo.kind, entity_id: alvo.id, actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

function aviso(ctx, w, uid, { title, message, link }) {
  const i18n = i18nDoAviso({ title, message });
  w.set(ctx.db.collection('notifications').doc(), {
    user_id: uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
    type: 'generic', link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

/** A pessoa como a tela vê: o contato só para quem organiza. */
const membroParaTela = (m, org) => ({
  id: m.id, uid: m.uid || null, name: m.name, roles: m.roles || [], status: m.status, modalities: m.modalities || [],
  grants: m.grants || [],
  ...(m.admin ? { admin: true, owner: m.owner === true } : {}),
  ...(org && m.contact ? { contact: m.contact } : {}),
});

const tarefaParaTela = (id, x) => ({
  id, title: x.title, desc: x.desc || '', assignees: x.assignees || [], due: x.due || null,
  priority: x.priority || 'normal', labels: x.labels || [], checklist: x.checklist || [], col: x.col,
  amount_cents: Number.isInteger(x.amount_cents) ? x.amount_cents : null, modality_id: x.modality_id || '',
  history: (x.history || []).map((h) => ({ ms: h.ms, by: h.by, what: h.what, col: h.col || null })),
  created_ms: x.created_ms || 0, updated_ms: x.updated_ms || 0,
});

/** As modalidades do torneio do evento (id e nome), para ligar a tarefa a uma delas (docs/65 §8.2). */
async function modalidadesDoEvento(ctx, alvo) {
  const tid = await torneioDoAlvo(ctx, alvo);
  if (!tid) return [];
  const s = await ctx.db.collection('tournament_modalities').where('tournament_id', '==', String(tid)).get();
  return s.docs.map((d) => ({ id: d.id, name: String(d.data().name || '') }));
}

async function tarefasDo(ctx, key) {
  const snap = await ctx.db.collection(TASKS).where('target_key', '==', key).get();
  return snap.docs;
}

/** O 1º dia do evento (`AAAA-MM-DD`, horário de Brasília) para contar os prazos dos modelos. */
async function diaDoEvento(ctx, alvo) {
  if (alvo.kind === 'tournament') {
    const d = String((alvo.doc && alvo.doc.starts_at) || '').slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
  }
  if (alvo.kind === 'person_event') {
    const ms = Number(alvo.doc.starts_ms);
    return ms > 0 ? new Date(ms - 3 * 3600000).toISOString().slice(0, 10) : null;
  }
  const snap = await ctx.db.collection('club_events').doc(alvo.id).collection('dates').get();
  const dias = snap.docs.map((d) => String(d.data().date_time || '').slice(0, 10)).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort();
  return dias[0] || null;
}

async function get(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { ativo: false });
  if (!a.org && a.me.status === 'invited') {
    // Convidada: só o convite, para aceitar ou recusar.
    return { ok: true, org: false, invite: { roles: a.me.roles, title: a.alvo.title }, me: a.me.id, roles: a.roles };
  }
  const docs = await tarefasDo(ctx, a.alvo.key);
  return {
    ok: true,
    org: a.org,
    me: a.me ? a.me.id : null,
    team: a.pessoas.map((m) => membroParaTela(m, a.org)),
    roles: a.roles,
    grants: a.grants,
    my_grants: a.my_grants,
    board: a.board,
    tasks: docs.map((d) => tarefaParaTela(d.id.split('__')[1], d.data())),
    // As tarefas simples de antes (só do evento de clube) seguem como estão, sem migração.
    legacy_tasks: a.org && Array.isArray(a.d.tasks) && a.d.tasks.length > 0,
    event_day: a.org ? await diaDoEvento(ctx, a.alvo) : null,
    modalities: await modalidadesDoEvento(ctx, a.alvo),
  };
}

/** Muda a equipe numa transação (duas pessoas da organização não se atropelam). */
async function mudarEquipe(ctx, a, fn) {
  return ctx.db.runTransaction(async (t) => {
    const s = await t.get(a.ref);
    const team = lerEquipe(s.exists ? s.data() : {}, a.alvo.kind).team;
    const nova = fn(team);
    t.set(a.ref, { ...base(a.alvo, ctx), team: nova, team_uids: nova.map((m) => m.uid).filter(Boolean) }, { merge: true });
    return nova;
  });
}

async function memberSave(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { org: 'team' });
  const m = data.member || {};
  const n = P.normalizeMember(m, { customRoleIds: a.roles.map((r) => r.id), kind: a.alvo.kind });
  if (n.error) falha('invalid-argument', n.error);
  cabeNasMinhas(a, n.value);
  if (n.value.modalities.length) {
    const doEvento = new Set((await modalidadesDoEvento(ctx, a.alvo)).map((x) => x.id));
    if (!n.value.modalities.every((x) => doEvento.has(x))) falha('invalid-argument', 'Essa modalidade não é do torneio deste evento.');
  }
  let novo = null;
  if (!m.id) {
    const uid = m.uid ? String(m.uid).slice(0, 128) : null;
    let name = n.value.name;
    if (uid) {
      const perfil = await ctx.db.collection('athlete_profiles').doc(uid).get();
      if (!perfil.exists) falha('not-found', 'Pessoa não encontrada.');
      name = String(perfil.data().name || perfil.data().display_name || name).slice(0, P.LIMITS.name);
    }
    novo = {
      id: uid ? `u_${uid}` : novoId(ctx, 'x'), uid, name, roles: n.value.roles, contact: a.org ? n.value.contact : '',
      modalities: n.value.modalities, grants: n.value.grants, status: uid && uid !== actor.uid ? 'invited' : 'active', since_ms: ctx.now,
    };
  }
  const team = await mudarEquipe(ctx, a, (atual) => {
    if (novo) {
      if (atual.some((x) => x.id === novo.id)) falha('already-exists', 'Esta pessoa já está na equipe.');
      if (atual.length >= P.LIMITS.members) falha('resource-exhausted', `Até ${P.LIMITS.members} pessoas na equipe.`);
      return [...atual, novo];
    }
    const antes = atual.find((x) => x.id === m.id);
    if (!antes) falha('not-found', 'Pessoa não encontrada na equipe.');
    cabeNasMinhas(a, antes);
    // O nome de quem tem conta vem do perfil; muda só o de quem é de fora. O
    // contato só quem organiza vê — quem só monta a equipe não o apaga.
    return atual.map((x) => (x.id === m.id ? {
      ...x, roles: n.value.roles, contact: a.org ? n.value.contact : (x.contact || ''), modalities: n.value.modalities,
      grants: n.value.grants, ...(x.uid ? {} : { name: n.value.name }),
    } : x));
  });
  await refazerAreas(ctx, a.alvo);
  const w = ctx.db.batch();
  if (novo && novo.status === 'invited') {
    aviso(ctx, w, novo.uid, {
      title: tx('Convite para a equipe: {evento}', { evento: a.alvo.title }),
      message: tx('Você foi chamado para a equipe do evento. Abra para aceitar ou recusar.'),
      link: linkDaEquipe(a.alvo),
    });
  }
  auditoria(ctx, w, actor, novo ? 'event_team_member_added' : 'event_team_member_updated', a.alvo, { member: novo ? novo.id : m.id, roles: n.value.roles, grants: n.value.grants });
  await w.commit();
  return { ok: true, team: (await comAdmins(ctx, a.alvo, team)).map((x) => membroParaTela(x, a.org)) };
}

/** Quem sai deixa as tarefas abertas "sem responsável". */
async function soltarTarefas(ctx, a, memberId, uid) {
  const docs = await tarefasDo(ctx, a.alvo.key);
  const w = ctx.db.batch();
  let n = 0;
  docs.forEach((d) => {
    const x = d.data();
    if (!(x.assignees || []).includes(memberId)) return;
    w.update(d.ref, { assignees: x.assignees.filter((y) => y !== memberId), assignee_uids: (x.assignee_uids || []).filter((y) => y !== uid), updated_ms: ctx.now });
    n += 1;
  });
  if (n) await w.commit();
  return n;
}

async function memberRemove(ctx, actor, data) {
  const proprio = data.member_id === `u_${actor.uid}`;
  const a = await acesso(ctx, actor, data, { org: proprio ? false : 'team', ativo: false });
  const alvoM = a.team.find((x) => x.id === data.member_id);
  if (!alvoM) falha('not-found', 'Pessoa não encontrada na equipe.');
  if (!proprio) cabeNasMinhas(a, alvoM);
  const team = await mudarEquipe(ctx, a, (atual) => atual.filter((x) => x.id !== data.member_id));
  await refazerAreas(ctx, a.alvo);
  // Quem administra o torneio continua na equipe (pelo selo): as tarefas dele ficam.
  const segue = a.pessoas.some((x) => x.id === alvoM.id && x.admin);
  const soltas = segue ? 0 : await soltarTarefas(ctx, a, alvoM.id, alvoM.uid);
  const w = ctx.db.batch();
  auditoria(ctx, w, actor, proprio ? 'event_team_left' : 'event_team_member_removed', a.alvo, { member: alvoM.id, tasks_released: soltas });
  await w.commit();
  return { ok: true, team: (await comAdmins(ctx, a.alvo, team)).map((x) => membroParaTela(x, a.org)), released: soltas };
}

async function respond(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { ativo: false });
  const convite = a.team.find((m) => m.uid === actor.uid);
  if (!convite) falha('not-found', 'Não há convite para você neste evento.');
  if (data.accept !== true) return memberRemove(ctx, actor, { ...data, member_id: convite.id });
  await mudarEquipe(ctx, a, (atual) => atual.map((x) => (x.id === convite.id ? { ...x, status: 'active', since_ms: ctx.now } : x)));
  await refazerAreas(ctx, a.alvo);
  const w = ctx.db.batch();
  auditoria(ctx, w, actor, 'event_team_joined', a.alvo, { member: convite.id });
  await w.commit();
  return { ok: true, status: 'active' };
}

async function rolesSave(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { org: true });
  const n = P.normalizeRoles(data.roles);
  if (n.error) falha('invalid-argument', n.error);
  const ids = [...P.ROLES, ...n.value.map((r) => r.id)];
  const validas = new Set(ids);
  // `grants` é opcional: sem ele, o que cada função libera segue como está (só some o da função apagada).
  if (data.grants !== undefined && (!data.grants || typeof data.grants !== 'object' || Array.isArray(data.grants))) {
    falha('invalid-argument', 'Diga o que cada função libera.');
  }
  const grants = await ctx.db.runTransaction(async (t) => {
    const s = await t.get(a.ref);
    const eq = lerEquipe(s.exists ? s.data() : {}, a.alvo.kind);
    const team = eq.team.map((m) => ({ ...m, roles: (m.roles || []).filter((r) => validas.has(r)) }));
    const g = P.normalizeRoleGrants(data.grants !== undefined ? data.grants : eq.grants, ids, a.alvo.kind);
    t.set(a.ref, { ...base(a.alvo, ctx), team_roles: n.value, team, team_role_grants: g }, { merge: true });
    return g;
  });
  await refazerAreas(ctx, a.alvo);
  if (data.grants !== undefined) {
    const w = ctx.db.batch();
    auditoria(ctx, w, actor, 'event_team_grants_set', a.alvo, { grants });
    await w.commit();
  }
  return { ok: true, roles: n.value, grants };
}

async function boardSave(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { org: true });
  const n = P.normalizeBoard(data.board);
  if (n.error) falha('invalid-argument', n.error);
  const ids = n.value.columns.map((c) => c.id);
  // Tarefa numa coluna que saiu vai para a primeira.
  const docs = await tarefasDo(ctx, a.alvo.key);
  const w = ctx.db.batch();
  docs.forEach((d) => {
    const x = d.data();
    const col = ids.includes(x.col) ? x.col : ids[0];
    const done = col === n.value.done_col;
    if (col !== x.col || done !== (x.done === true)) w.update(d.ref, { col, done });
  });
  w.set(a.ref, { ...base(a.alvo, ctx), board: n.value }, { merge: true });
  await w.commit();
  return { ok: true, board: n.value };
}

const historico = (x, ctx, actor, what, extra = {}) => ({
  history: [{ ms: ctx.now, by: `u_${actor.uid}`, what, ...extra }, ...(x.history || [])].slice(0, P.LIMITS.history),
  history_uids: [...new Set([actor.uid, ...(x.history_uids || [])])].slice(0, 30),
});

async function taskSave(ctx, actor, data) {
  const a = await acesso(ctx, actor, data);
  const n = P.normalizeTask(data.task, { memberIds: a.pessoas.map((m) => m.id), colIds: a.board.columns.map((c) => c.id) });
  if (n.error) falha('invalid-argument', n.error);
  podeMexerNasTarefas(a, [n.value.modality_id]);
  if (n.value.modality_id && !(await modalidadesDoEvento(ctx, a.alvo)).some((m) => m.id === n.value.modality_id)) {
    falha('invalid-argument', 'Essa modalidade não é do torneio deste evento.');
  }
  const uidDe = (id) => (a.pessoas.find((m) => m.id === id && m.status === 'active') || {}).uid;
  const assigneeUids = n.value.assignees.map(uidDe).filter(Boolean);
  const done = n.value.col === a.board.done_col;
  const tid = data.task_id ? String(data.task_id).replace(/[^a-z0-9]/gi, '').slice(0, 20) : null;
  let antes = [];
  if (tid) {
    const ref = ctx.db.collection(TASKS).doc(`${a.alvo.key}__${tid}`);
    antes = await ctx.db.runTransaction(async (t) => {
      const s = await t.get(ref);
      if (!s.exists) falha('not-found', 'Tarefa não encontrada.');
      const x = s.data();
      podeMexerNasTarefas(a, [n.value.modality_id, x.modality_id]);
      t.update(ref, { ...n.value, assignee_uids: assigneeUids, done, updated_ms: ctx.now, ...historico(x, ctx, actor, 'edited') });
      return x.assignee_uids || [];
    });
  } else {
    const docs = await tarefasDo(ctx, a.alvo.key);
    if (docs.length >= P.LIMITS.tasks) falha('resource-exhausted', `Até ${P.LIMITS.tasks} tarefas por evento.`);
    await ctx.db.collection(TASKS).doc(`${a.alvo.key}__${novoId(ctx, 't')}`).set({
      target_key: a.alvo.key, kind: a.alvo.kind, event_id: a.alvo.id, title_event: a.alvo.title, link: linkDasTarefas(a.alvo),
      ...n.value, assignee_uids: assigneeUids, done, created_ms: ctx.now, updated_ms: ctx.now,
      history: [], history_uids: [], ...historico({}, ctx, actor, 'created'),
    });
  }
  // Quem passou a ser responsável é avisado (quem fez a mudança, não).
  const novos = assigneeUids.filter((u) => !antes.includes(u) && u !== actor.uid);
  if (novos.length) {
    const w = ctx.db.batch();
    novos.forEach((u) => aviso(ctx, w, u, {
      title: tx('Nova tarefa: {tarefa}', { tarefa: n.value.title }),
      message: tx('Você é responsável por uma tarefa do evento "{evento}".', { evento: a.alvo.title }),
      link: linkDasTarefas(a.alvo),
    }));
    await w.commit();
  }
  return { ok: true };
}

/** Mover e marcar item: quem organiza ou quem é responsável pela tarefa. */
async function mudarTarefa(ctx, actor, data, fn) {
  const a = await acesso(ctx, actor, data);
  const tid = String(data.task_id || '').replace(/[^a-z0-9]/gi, '').slice(0, 20);
  const ref = ctx.db.collection(TASKS).doc(`${a.alvo.key}__${tid}`);
  await ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    if (!s.exists) falha('not-found', 'Tarefa não encontrada.');
    const x = s.data();
    // Quem é responsável mexe na sua; o resto, como em editar (docs/65 §8.4).
    if (!(a.me && (x.assignees || []).includes(a.me.id))) podeMexerNasTarefas(a, [x.modality_id]);
    t.update(ref, { ...fn(x, a), updated_ms: ctx.now });
  });
  return { ok: true };
}

const taskMove = (ctx, actor, data) => mudarTarefa(ctx, actor, data, (x, a) => {
  if (!a.board.columns.some((c) => c.id === data.col)) falha('invalid-argument', 'Coluna inválida.');
  return { col: data.col, done: data.col === a.board.done_col, ...historico(x, ctx, actor, 'moved', { col: data.col }) };
});

const taskCheck = (ctx, actor, data) => mudarTarefa(ctx, actor, data, (x) => {
  const itens = x.checklist || [];
  if (!itens.some((i) => i.id === data.item_id)) falha('not-found', 'Item não encontrado.');
  return { checklist: itens.map((i) => (i.id === data.item_id ? { ...i, done: data.done === true } : i)), ...historico(x, ctx, actor, 'checked') };
});

async function taskDelete(ctx, actor, data) {
  const a = await acesso(ctx, actor, data);
  const tid = String(data.task_id || '').replace(/[^a-z0-9]/gi, '').slice(0, 20);
  const ref = ctx.db.collection(TASKS).doc(`${a.alvo.key}__${tid}`);
  if (!a.org && !a.my_grants.includes('tasks')) {
    const s = await ref.get();
    podeMexerNasTarefas(a, [s.exists ? s.data().modality_id : '']);
  }
  await ref.delete();
  return { ok: true };
}

/** Os modelos da pessoa (lista crua do documento). */
async function meusModelos(ctx, uid) {
  const s = await ctx.db.collection(MY_TPL).doc(uid).get();
  return s.exists && Array.isArray(s.data().templates) ? s.data().templates : [];
}

/** "Meus modelos": nome e quantas tarefas, de quem chama. */
async function templatesMine(ctx, actor) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const lista = await meusModelos(ctx, actor.uid);
  return { ok: true, templates: lista.map((x) => ({ id: x.id, name: x.name, count: (x.tasks || []).length, tasks: x.tasks || [], created_ms: x.created_ms || 0 })) };
}

/** "Guardar como modelo": as tarefas deste quadro viram um modelo de quem organiza. */
async function templateSave(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { org: true });
  const docs = (await tarefasDo(ctx, a.alvo.key)).map((d) => d.data()).sort((x, y) => (x.created_ms || 0) - (y.created_ms || 0));
  const n = P.templateFromTasks(docs, await diaDoEvento(ctx, a.alvo), data.name);
  if (n.error) falha('invalid-argument', n.error);
  const ref = ctx.db.collection(MY_TPL).doc(actor.uid);
  await ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    const lista = s.exists && Array.isArray(s.data().templates) ? s.data().templates : [];
    if (lista.length >= P.LIMITS.myTemplates) falha('resource-exhausted', `Até ${P.LIMITS.myTemplates} modelos. Apague um para guardar outro.`);
    t.set(ref, { uid: actor.uid, templates: [...lista, { id: novoId(ctx, 'm'), ...n.value, created_ms: ctx.now }], updated_ms: ctx.now });
  });
  return { ok: true, count: n.value.tasks.length };
}

async function templateDelete(ctx, actor, data) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const ref = ctx.db.collection(MY_TPL).doc(actor.uid);
  await ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    const lista = s.exists && Array.isArray(s.data().templates) ? s.data().templates : [];
    t.set(ref, { uid: actor.uid, templates: lista.filter((x) => x.id !== String(data.template_id || '')), updated_ms: ctx.now });
  });
  return { ok: true };
}

/**
 * "Aplicar modelo": ACRESCENTA as tarefas do modelo, com prazo contado do 1º
 * dia do evento. `template` é um modelo pronto (`torneio`, `evento`) ou um da
 * pessoa (`u:<id>`, docs/65 §8.3).
 */
async function templateApply(ctx, actor, data) {
  const a = await acesso(ctx, actor, data, { org: true });
  const dia = await diaDoEvento(ctx, a.alvo);
  const id = String(data.template || '');
  let lista;
  if (id.startsWith('u:')) {
    const tpl = (await meusModelos(ctx, actor.uid)).find((x) => x.id === id.slice(2));
    lista = tpl ? P.myTemplateTasks(tpl, dia) : null;
  } else {
    lista = P.templateTasks(id, dia);
  }
  if (!lista) falha('invalid-argument', 'Modelo desconhecido.');
  const docs = await tarefasDo(ctx, a.alvo.key);
  if (docs.length + lista.length > P.LIMITS.tasks) falha('resource-exhausted', `Até ${P.LIMITS.tasks} tarefas por evento.`);
  const col = a.board.columns[0].id;
  const w = ctx.db.batch();
  lista.forEach((x, i) => {
    w.set(ctx.db.collection(TASKS).doc(`${a.alvo.key}__t${ctx.now.toString(36)}${i.toString(36)}`), {
      target_key: a.alvo.key, kind: a.alvo.kind, event_id: a.alvo.id, title_event: a.alvo.title, link: linkDasTarefas(a.alvo),
      title: x.title, desc: '', assignees: [], assignee_uids: [], due: x.due, priority: x.priority || 'normal', labels: x.labels || [], checklist: x.checklist || [],
      amount_cents: Number.isInteger(x.amount_cents) ? x.amount_cents : null, modality_id: '',
      col, done: col === a.board.done_col, created_ms: ctx.now, updated_ms: ctx.now, ...historico({}, ctx, actor, 'created'),
    });
  });
  auditoria(ctx, w, actor, 'event_tasks_template', a.alvo, { template: data.template, count: lista.length });
  await w.commit();
  return { ok: true, count: lista.length };
}

/**
 * Varredura (de hora em hora, junto dos lembretes do evento): a véspera do
 * prazo, para cada responsável com conta. Uma consulta de igualdade (o prazo
 * é amanhã); id determinístico, nunca repete.
 */
async function dueReminders(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  const flags = (s.exists && s.data().feature_flags) || {};
  if (!TOOL_KINDS.some((k) => ligadaEm(flags, k))) return { avisos: 0, desligada: true };
  const hoje = new Date(ctx.now - 3 * 3600000).toISOString().slice(0, 10);
  const amanha = P.addDays(hoje, 1);
  const snap = await ctx.db.collection(TASKS).where('due', '==', amanha).get();
  const fila = [];
  snap.docs.forEach((d) => {
    const x = d.data();
    if (x.done === true || !ligadaEm(flags, x.kind || 'club_event')) return;
    (x.assignee_uids || []).forEach((u) => fila.push({ id: `evt_${d.id}_${u}_${amanha}`.replace(/\//g, '_').slice(0, 300), uid: u, x }));
  });
  let avisos = 0;
  for (let i = 0; i < fila.length; i += 200) {
    const lote = fila.slice(i, i + 200);
    const existe = await Promise.allSettled(lote.map((f) => ctx.db.collection('notifications').doc(f.id).get()));
    const w = ctx.db.batch();
    let n = 0;
    lote.forEach((f, j) => {
      if (existe[j].status !== 'fulfilled' || existe[j].value.exists) return;
      const title = tx('Prazo amanhã: {tarefa}', { tarefa: f.x.title });
      const message = tx('A tarefa do evento "{evento}" vence amanhã.', { evento: f.x.title_event || '' });
      const i18n = i18nDoAviso({ title, message });
      w.set(ctx.db.collection('notifications').doc(f.id), {
        user_id: f.uid, title: textoDoAviso(title), message: textoDoAviso(message), ...(i18n ? { i18n } : {}),
        type: 'generic', link: f.x.link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
      });
      n += 1;
    });
    if (n) await w.commit();
    avisos += n;
  }
  return { avisos, tarefas: snap.size };
}

/**
 * "PRECISA DE VOCÊ" (Minha área, docs/65 §4.4): as tarefas abertas em que a
 * pessoa é responsável e os convites para equipes que ela ainda não
 * respondeu, de todos os eventos (só dos tipos com a flag ligada). Sem `id`:
 * cada linha leva o link para a aba que resolve. Quem chama só vê o seu.
 */
async function mine(ctx, actor) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  const flags = (s.exists && s.data().feature_flags) || {};
  const ligado = (kind) => ligadaEm(flags, kind || 'club_event');
  if (!TOOL_KINDS.some(ligado)) return { ok: true, tasks: [], invites: [] };
  const [tSnap, oSnap] = await Promise.all([
    ctx.db.collection(TASKS).where('assignee_uids', 'array-contains', actor.uid).limit(300).get(),
    ctx.db.collection(OPS).where('team_uids', 'array-contains', actor.uid).limit(100).get(),
  ]);
  const tasks = tSnap.docs.map((d) => d.data()).filter((x) => x.done !== true && ligado(x.kind))
    .map((x) => ({ title: x.title, due: x.due || null, priority: x.priority || 'normal', event: x.title_event || '', link: x.link || '' }))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const pendentes = oSnap.docs.map((d) => d.data()).filter((d) => ligado(d.kind)
    && (d.team || []).some((m) => m.uid === actor.uid && m.status === 'invited'));
  const invites = await Promise.all(pendentes.map(async (d) => {
    const alvo = { kind: d.kind, id: d.event_id, clubId: d.club_id || null };
    const ev = await ctx.db.collection(colDoAlvo(alvo)).doc(d.event_id).get();
    return ev.exists ? { event: ev.data().title || '', link: linkDaEquipe(alvo) } : null;
  }));
  return { ok: true, tasks, invites: invites.filter(Boolean) };
}

/** O evento foi APAGADO: as tarefas saem junto (a equipe mora no `event_ops`, que sai com ele). */
async function cleanupTasks(ctx, key) {
  const docs = await tarefasDo(ctx, key);
  for (let i = 0; i < docs.length; i += 400) {
    const w = ctx.db.batch();
    docs.slice(i, i + 400).forEach((d) => w.delete(d.ref));
    await w.commit();
  }
}

/**
 * DUPLICAR (docs/65 §7.1): a equipe e as funções próprias, o quadro e as
 * tarefas vão para o evento novo. Quem tem conta volta como CONVITE (aceita de
 * novo, é outra edição) e é avisado; quem não tem conta entra como estava. As
 * tarefas vão todas abertas, na 1ª coluna, sem histórico e com o checklist
 * desmarcado; o prazo anda junto com a data do evento (`dias`, a diferença
 * entre os dois 1ºs dias) e fica em branco quando ela não é conhecida.
 * Devolve as escritas, para quem chama gravar em lotes.
 */
async function copiarEquipe(ctx, actor, velho, novo, { team = false, board = false } = {}) {
  const s = await ctx.db.collection(OPS).doc(velho.key).get();
  const eq = lerEquipe(s.exists ? s.data() : {}, velho.kind);
  const escritas = [];
  const copiado = [];
  const equipe = team ? eq.team.map((m) => ({
    id: m.id, uid: m.uid || null, name: m.name, roles: m.roles || [], contact: m.contact || '', modalities: [],
    ...(Array.isArray(m.grants) && m.grants.length ? { grants: m.grants } : {}),
    status: m.uid && m.uid !== actor.uid ? 'invited' : 'active', since_ms: ctx.now,
  })) : [];
  const ops = {};
  if (team && (equipe.length || eq.roles.length)) {
    Object.assign(ops, { team: equipe, team_uids: equipe.map((m) => m.uid).filter(Boolean), team_roles: eq.roles, team_role_grants: eq.grants });
    copiado.push('team');
  }
  if (board && s.exists && s.data().board) { ops.board = eq.board; }
  if (Object.keys(ops).length) escritas.push([ctx.db.collection(OPS).doc(novo.key), { ...base(novo, ctx), ...ops }, { merge: true }]);
  equipe.filter((m) => m.status === 'invited').forEach((m) => {
    const i18n = i18nDoAviso({ title: tx('Convite para a equipe: {evento}', { evento: novo.title }), message: tx('Você foi chamado para a equipe do evento. Abra para aceitar ou recusar.') });
    escritas.push([ctx.db.collection('notifications').doc(), {
      user_id: m.uid, title: textoDoAviso(tx('Convite para a equipe: {evento}', { evento: novo.title })),
      message: textoDoAviso(tx('Você foi chamado para a equipe do evento. Abra para aceitar ou recusar.')), ...(i18n ? { i18n } : {}),
      type: 'generic', link: linkDaEquipe(novo), read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
    }]);
  });
  if (board) {
    const docs = (await tarefasDo(ctx, velho.key)).slice(0, P.LIMITS.tasks);
    const [d0, d1] = await Promise.all([diaDoEvento(ctx, velho), diaDoEvento(ctx, novo)]);
    const dias = d0 && d1 ? Math.round((Date.parse(`${d1}T12:00:00Z`) - Date.parse(`${d0}T12:00:00Z`)) / 86400000) : null;
    const ficam = new Set(equipe.map((m) => m.id));
    const ativos = new Map(equipe.filter((m) => m.status === 'active' && m.uid).map((m) => [m.id, m.uid]));
    const col = eq.board.columns[0].id;
    docs.forEach((d, i) => {
      const x = d.data();
      const assignees = (x.assignees || []).filter((a) => ficam.has(a));
      escritas.push([ctx.db.collection(TASKS).doc(`${novo.key}__t${ctx.now.toString(36)}${i.toString(36)}`), {
        target_key: novo.key, kind: novo.kind, event_id: novo.id, title_event: novo.title, link: linkDasTarefas(novo),
        title: x.title, desc: x.desc || '', assignees, assignee_uids: assignees.map((a) => ativos.get(a)).filter(Boolean),
        due: x.due && dias !== null ? P.addDays(x.due, dias) : null, priority: x.priority || 'normal', labels: x.labels || [],
        checklist: (x.checklist || []).map((c) => ({ id: c.id, text: c.text, done: false })),
        // O valor segue; a modalidade não (é de OUTRO torneio).
        amount_cents: Number.isInteger(x.amount_cents) ? x.amount_cents : null, modality_id: '',
        col, done: col === eq.board.done_col, created_ms: ctx.now, updated_ms: ctx.now, ...historico({}, ctx, actor, 'created'),
      }]);
    });
    if (docs.length || ops.board) copiado.push('board');
  }
  return { escritas, copiado };
}

/** Exclusão de conta: a pessoa sai da equipe (com o contato) e das tarefas. */
function patchOps(d, uid) {
  if (!Array.isArray(d.team_uids) || !d.team_uids.includes(uid)) return null;
  const team = (d.team || []).filter((m) => m.uid !== uid);
  return { team, team_uids: team.map((m) => m.uid).filter(Boolean) };
}
function patchTask(d, uid) {
  const mexe = (d.assignee_uids || []).includes(uid) || (d.history_uids || []).includes(uid);
  if (!mexe) return null;
  return {
    assignees: (d.assignees || []).filter((a) => a !== `u_${uid}`),
    assignee_uids: (d.assignee_uids || []).filter((u) => u !== uid),
    history: (d.history || []).map((h) => (h.by === `u_${uid}` ? { ...h, by: null } : h)),
    history_uids: (d.history_uids || []).filter((u) => u !== uid),
  };
}

const ACOES = {
  team_get: get,
  team_mine: mine,
  team_member_save: memberSave,
  team_member_remove: memberRemove,
  team_respond: respond,
  team_roles_save: rolesSave,
  team_board_save: boardSave,
  team_task_save: taskSave,
  team_task_move: taskMove,
  team_task_check: taskCheck,
  team_task_delete: taskDelete,
  team_template_apply: templateApply,
  team_templates_mine: templatesMine,
  team_template_save: templateSave,
  team_template_delete: templateDelete,
};

module.exports = { ACOES, daEquipe, concede, grantsDaPessoa, dueReminders, cleanupTasks, patchOps, patchTask, copiarEquipe, comAdmins, TASKS, MY_TPL };
