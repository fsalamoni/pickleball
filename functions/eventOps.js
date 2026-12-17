/**
 * OPERAÇÃO DO EVENTO (docs/59 §9; docs/65 §4.3): presença no dia, aviso para
 * um grupo, lembretes automáticos, tarefas simples da organização e duplicar o
 * evento para a próxima edição. Vale no evento de CLUBE (flag
 * `event_operations`) e no evento de PESSOA (`data.kind: 'person_event'`, flag
 * `events_for_all`); no de pessoa, quem respondeu mora em `person_event_people`.
 *
 * `event_ops/{club_event|person_event}_{id}` NÃO tem regra: só este servidor grava (o
 * `firestore.rules` está no teto). As ações entram pela callable `eventManage`
 * (mesmo papel: quem ORGANIZA, decidido por `eventTargets.js`); os lembretes
 * saem da varredura `eventReminders`, com id determinístico (nunca repetem).
 */
const {
  resolveTarget, colDoAlvo, TOOL_KINDS, toolKind, toolsOn, inscritosDoTorneio, podeArea,
} = require('./eventTargets.js');
const { tx, textoDoAviso, i18nDoAviso } = require('./avisoI18n.js');
const { FederationError } = require('./federations.js');
const FP = require('./eventFinancePolicy.js');
const SP = require('./eventSeatsPolicy.js');
const WP = require('./eventWallPolicy.js');

const COL = 'event_ops';
/** Limites — cópia em `src/modules/events/domain/ops.js` (paridade em `eventOps.test.js`). */
const LIMITS = Object.freeze({ TASKS_MAX: 60, TASK_TEXT_MAX: 120, WHO_MAX: 40, NOTICE_MAX: 500, NOTICE_GAP_MS: 10 * 60 * 1000, NOTICES_KEPT: 20 });
/** Para quem vai o aviso. Gravado no histórico: nunca renomeie. */
const SEGMENTS = Object.freeze(['all', 'going', 'invited', 'maybe', 'waitlist', 'unpaid']);
const HORA = 60 * 60 * 1000;
/**
 * Os cartões do PAINEL do evento (docs/65 §4.4), na ordem padrão. Gravados na
 * escolha de quem organiza (`event_ops.panel`): nunca renomeie. Cópia em
 * `src/modules/events/domain/eventPanel.js` (paridade em `personEventOps.test.js`).
 */
const PANEL_CARDS = Object.freeze(['participantes', 'presenca', 'tarefas', 'equipe', 'financeiro', 'parceiros', 'programacao', 'competicoes']);
/**
 * As abas de "Gerir evento" que quem organiza pode DESLIGAR neste evento
 * (docs/65 §7.4, `event_ops.tabs_off`). Desligar só tira a aba da gestão e o
 * cartão do Painel: nada é apagado e religar traz tudo de volta. Ids gravados
 * (cópia em `events/domain/eventPanel.js`, com paridade): nunca renomeie.
 */
const OPTIONAL_TABS = Object.freeze(['programacao', 'presenca', 'avisos', 'equipe', 'tarefas', 'financeiro', 'parceiros', 'local', 'competicoes']);
function normalizeTabsOff(v) {
  return Array.isArray(v) ? [...new Set(v.map(String).filter((x) => OPTIONAL_TABS.includes(x)))] : [];
}
/** A escolha gravada: só ids conhecidos, sem repetir; `null` = o padrão (todos, na ordem). */
function normalizePanel(v) {
  if (!Array.isArray(v)) return null;
  return [...new Set(v.map(String).filter((x) => PANEL_CARDS.includes(x)))];
}

const falha = (code, msg) => { throw new FederationError(code, msg); };
const texto = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

/** A flag de cada evento: o de clube tem a dele; o de pessoa vive atrás de `events_for_all` (docs/65 §4.3). */
/** No torneio, a `tournament_org_tools` libera todas as ferramentas (`toolsOn`, docs/65 §10). */
const FLAG = { club_event: 'event_operations', person_event: 'events_for_all', tournament: 'tournament_org_tools' };
const kindDe = toolKind;
const ligadaEm = (flags, kind) => toolsOn(flags, kind, FLAG[kind] || FLAG.club_event);

async function flagsGlobais(ctx) {
  const s = await ctx.db.collection('platform_settings').doc('global').get();
  return (s.exists && s.data().feature_flags) || {};
}

async function flagLigada(ctx, kind = 'club_event') {
  return ligadaEm(await flagsGlobais(ctx), kind);
}

/**
 * Quem organiza; com `grant`, também quem é da equipe com a função que o
 * libera (docs/65 §8.4: "checkin" marca a presença).
 */
async function organiza(ctx, actor, data, { grant = null } = {}) {
  if (!actor || !actor.uid) falha('unauthenticated', 'Entre na sua conta.');
  const kind = kindDe(data);
  if (!(await flagLigada(ctx, kind))) falha('failed-precondition', 'A operação de eventos não está disponível.');
  const alvo = await resolveTarget(ctx, actor, { kind, id: data.id }, TOOL_KINDS);
  // No torneio a equipe tem ÁREAS (docs/65 §10.2): avisos e lembretes são de "Avisos aos inscritos".
  const daEquipe = alvo.kind === 'tournament' ? podeArea(alvo, 'notices')
    : Boolean(grant && await require('./eventTeam.js').concede(ctx, alvo.key, actor.uid, grant));
  if (!alvo.canModerate && !daEquipe) {
    falha('permission-denied', 'Só quem organiza o evento faz isso.');
  }
  return alvo;
}

/** Quem respondeu ao evento, no formato das respostas do evento de clube (`event_invites`). */
async function respostas(ctx, alvo) {
  // No torneio não há convite nem resposta: quem "vai" são os INSCRITOS.
  if (alvo.kind === 'tournament') return inscritosDoTorneio(ctx, alvo.id);
  if (alvo.kind === 'person_event') {
    const snap = await ctx.db.collection('person_event_people').where('event_id', '==', alvo.id).get();
    return snap.docs.map((d) => d.data()).map((p) => ({ user_id: p.user_id, status: p.status }));
  }
  const snap = await ctx.db.collection('event_invites').where('event_id', '==', alvo.id).get();
  return snap.docs.map((d) => d.data());
}

async function respostaDe(ctx, alvo, uid) {
  if (alvo.kind === 'tournament') return (await inscritosDoTorneio(ctx, alvo.id)).find((x) => x.user_id === uid) || null;
  const col = alvo.kind === 'person_event' ? 'person_event_people' : 'event_invites';
  const s = await ctx.db.collection(col).doc(`${alvo.id}_${uid}`).get();
  return s.exists ? s.data() : null;
}

async function lerOps(ctx, key) {
  const s = await ctx.db.collection(COL).doc(key).get();
  const d = s.exists ? s.data() : {};
  return {
    checkins: d.checkins && typeof d.checkins === 'object' ? d.checkins : {},
    tasks: Array.isArray(d.tasks) ? d.tasks : [],
    notices: Array.isArray(d.notices) ? d.notices : [],
    reminders_on: d.reminders_on === true,
    reminders_off: normalizeRemindersOff(d.reminders_off),
    last_notice_ms: Number(d.last_notice_ms) || 0,
    panel: normalizePanel(d.panel),
    tabs_off: normalizeTabsOff(d.tabs_off),
  };
}

function base(alvo, ctx) {
  return { kind: alvo.kind, event_id: alvo.id, club_id: alvo.clubId || null, updated_ms: ctx.now };
}

function auditoria(ctx, batch, actor, action, alvo, details) {
  batch.set(ctx.db.collection('audit_logs').doc(), {
    log_number: Number(`${ctx.now}${Math.floor(Math.random() * 900 + 100)}`),
    action, entity_type: alvo.kind, entity_id: alvo.id, actor_uid: actor.uid, details, created_at: ctx.Timestamp.fromMillis(ctx.now),
  });
}

function paraTela(ops) {
  return {
    checkins: Object.fromEntries(Object.entries(ops.checkins).map(([u, c]) => [u, { ms: c.ms || 0 }])),
    tasks: ops.tasks.map((x) => ({ id: x.id, text: x.text, who: x.who || '', done: x.done === true })),
    notices: ops.notices.map((n) => ({ ms: n.ms, segment: n.segment, count: n.count })),
    reminders_on: ops.reminders_on,
    reminders_off: ops.reminders_off,
    next_notice_ms: ops.last_notice_ms ? ops.last_notice_ms + LIMITS.NOTICE_GAP_MS : 0,
    panel: ops.panel,
    tabs_off: ops.tabs_off,
  };
}

async function ops(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data);
  return { ok: true, ...paraTela(await lerOps(ctx, alvo.key)) };
}

/**
 * Quem é de cada grupo: as respostas do evento e, para "não pagou", o
 * financeiro ligado. No torneio, `modalityId` recorta os grupos aos inscritos
 * daquela modalidade ("avisar só a Dupla Mista 4.0").
 */
async function destinatarios(ctx, alvo, modalityId = '') {
  const [inv, fin, dues] = await Promise.all([
    respostas(ctx, alvo),
    ctx.db.collection('event_finance').doc(alvo.key).get(),
    ctx.db.collection('event_dues').where('target_key', '==', alvo.key).get(),
  ]);
  const por = { all: new Set(), going: new Set(), invited: new Set(), maybe: new Set(), waitlist: new Set(), unpaid: new Set() };
  inv.forEach((x) => {
    if (!x.user_id || x.status === 'not_going') return;
    por.all.add(x.user_id);
    if (por[x.status]) por[x.status].add(x.user_id);
  });
  if (fin.exists && fin.data().enabled === true) {
    dues.docs.forEach((d) => { const x = d.data(); if (x.payer_uid && FP.dueBalance(x) > 0) por.unpaid.add(x.payer_uid); });
  }
  if (alvo.kind === 'tournament' && modalityId) {
    const daModalidade = new Set(inv.filter((x) => x.modality_id === modalityId).map((x) => x.user_id));
    Object.keys(por).forEach((k) => { por[k] = new Set([...por[k]].filter((u) => daModalidade.has(u))); });
  }
  return por;
}

/** A modalidade pedida (só no torneio), conferida contra o próprio torneio. */
async function modalidadePedida(ctx, alvo, data) {
  const id = String((data && data.modality_id) || '').slice(0, 128);
  if (!id || alvo.kind !== 'tournament') return '';
  const m = await ctx.db.collection('tournament_modalities').doc(id).get();
  if (!m.exists || String(m.data().tournament_id) !== alvo.id) falha('invalid-argument', 'Modalidade inválida.');
  return id;
}

async function noticePreview(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data);
  const por = await destinatarios(ctx, alvo, await modalidadePedida(ctx, alvo, data));
  return { ok: true, counts: Object.fromEntries(SEGMENTS.map((s) => [s, por[s].size])) };
}

async function notify(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data);
  if (!SEGMENTS.includes(data.segment)) falha('invalid-argument', 'Escolha para quem vai o aviso.');
  const msg = String(data.message == null ? '' : data.message).trim().slice(0, LIMITS.NOTICE_MAX);
  if (msg.length < 3) falha('invalid-argument', 'Escreva o aviso.');
  const atual = await lerOps(ctx, alvo.key);
  if (atual.last_notice_ms && ctx.now - atual.last_notice_ms < LIMITS.NOTICE_GAP_MS) {
    falha('resource-exhausted', 'Espere alguns minutos entre um aviso e outro.');
  }
  const por = await destinatarios(ctx, alvo, await modalidadePedida(ctx, alvo, data));
  const uids = [...por[data.segment]].filter((u) => u !== actor.uid);
  if (!uids.length) falha('failed-precondition', 'Ninguém neste grupo para avisar.');
  const title = alvo.kind === 'tournament'
    ? tx('Aviso do torneio "{torneio}"', { torneio: alvo.title })
    : tx('Aviso do evento "{evento}"', { evento: alvo.title });
  // O texto é da organização: vai como está; só o título é traduzido.
  const i18n = i18nDoAviso({ title });
  for (let i = 0; i < uids.length; i += 400) {
    const w = ctx.db.batch();
    uids.slice(i, i + 400).forEach((u) => w.set(ctx.db.collection('notifications').doc(), {
      user_id: u, title: textoDoAviso(title), message: msg, ...(i18n ? { i18n } : {}),
      type: 'generic', link: alvo.link, read: false, archived: false, sent_by: actor.uid, // texto de quem organiza: vale como aviso de pessoa, não do servidor
      created_at: ctx.Timestamp.fromMillis(ctx.now),
    }));
    await w.commit();
  }
  const w = ctx.db.batch();
  const notices = [{ ms: ctx.now, segment: data.segment, count: uids.length }, ...atual.notices].slice(0, LIMITS.NOTICES_KEPT);
  w.set(ctx.db.collection(COL).doc(alvo.key), { ...base(alvo, ctx), notices, last_notice_ms: ctx.now }, { merge: true });
  auditoria(ctx, w, actor, 'event_notice_sent', alvo, { segment: data.segment, count: uids.length });
  await w.commit();
  return { ok: true, count: uids.length };
}

/**
 * A lista do dia para quem marca a presença sem organizar (docs/65 §8.4):
 * quem confirmou, com nome e foto, e as marcas — nada de contato nem pagamento.
 */
const semPresencaNoTorneio = (alvo) => {
  if (alvo.kind === 'tournament') falha('failed-precondition', 'No torneio, a presença é o check-in das inscrições.');
};

async function checkinPeople(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data, { grant: 'checkin' });
  semPresencaNoTorneio(alvo);
  const pessoa = alvo.kind === 'person_event'
    ? (p) => ({ user_id: p.user_id, user_name: p.name || 'Atleta', user_photo: p.photo || '', status: p.status })
    : (p) => ({ user_id: p.user_id, user_name: p.user_name || 'Atleta', user_photo: p.user_photo || '', status: p.status, party_count: Array.isArray(p.party) ? p.party.length : 0 });
  const col = alvo.kind === 'person_event' ? 'person_event_people' : 'event_invites';
  const snap = await ctx.db.collection(col).where('event_id', '==', alvo.id).get();
  const people = snap.docs.map((d) => d.data()).filter((p) => p.status === 'going' && p.user_id).map(pessoa);
  const ops = await lerOps(ctx, alvo.key);
  return { ok: true, people, checkins: paraTela(ops).checkins };
}

async function checkin(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data, { grant: 'checkin' });
  semPresencaNoTorneio(alvo);
  const uid = String(data.uid || '').slice(0, 128);
  if (!uid) falha('invalid-argument', 'Escolha quem chegou.');
  const present = data.present !== false;
  const inv = await respostaDe(ctx, alvo, uid);
  if (present && (!inv || inv.status !== 'going')) falha('failed-precondition', 'Só quem confirmou presença entra na lista do dia.');
  const ref = ctx.db.collection(COL).doc(alvo.key);
  const res = await ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    const d = s.exists ? s.data() : {};
    const checkins = { ...(d.checkins || {}) };
    // Sem quem marcou: a marca não guarda outra pessoa (a exclusão de conta não precisa caçá-la).
    if (present) checkins[uid] = { ms: ctx.now };
    else delete checkins[uid];
    t.set(ref, { ...base(alvo, ctx), checkins, checkin_uids: Object.keys(checkins) }, { merge: true });
    return checkins;
  });
  return { ok: true, checkins: Object.fromEntries(Object.entries(res).map(([u, c]) => [u, { ms: c.ms }])) };
}

/** As tarefas mudam uma de cada vez, numa transação: duas pessoas da organização não se atropelam. */
async function mudarTarefas(ctx, actor, data, fn) {
  const alvo = await organiza(ctx, actor, data);
  const ref = ctx.db.collection(COL).doc(alvo.key);
  const tasks = await ctx.db.runTransaction(async (t) => {
    const s = await t.get(ref);
    const atuais = s.exists && Array.isArray(s.data().tasks) ? s.data().tasks : [];
    const novas = fn(atuais);
    t.set(ref, { ...base(alvo, ctx), tasks: novas }, { merge: true });
    return novas;
  });
  return { ok: true, tasks: tasks.map((x) => ({ id: x.id, text: x.text, who: x.who || '', done: x.done === true })) };
}

const taskAdd = (ctx, actor, data) => mudarTarefas(ctx, actor, data, (atuais) => {
  const text = texto(data.text, LIMITS.TASK_TEXT_MAX);
  if (!text) falha('invalid-argument', 'Escreva a tarefa.');
  if (atuais.length >= LIMITS.TASKS_MAX) falha('resource-exhausted', 'Tarefas demais (até 60). Apague as feitas.');
  return [...atuais, { id: `t${ctx.now.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`, text, who: texto(data.who, LIMITS.WHO_MAX), done: false }];
});

const taskToggle = (ctx, actor, data) => mudarTarefas(ctx, actor, data, (atuais) => {
  if (!atuais.some((x) => x.id === data.task_id)) falha('not-found', 'Tarefa não encontrada.');
  return atuais.map((x) => (x.id === data.task_id ? { ...x, done: x.done !== true, done_ms: x.done !== true ? ctx.now : null } : x));
});

const taskRemove = (ctx, actor, data) => mudarTarefas(ctx, actor, data, (atuais) => atuais.filter((x) => x.id !== data.task_id));

/** Os lembretes que dá para desligar um a um (docs/65 §8.1); ausente = todos ligados. */
const REMINDER_KINDS = ['amanha', 'responder', 'pagar'];
const normalizeRemindersOff = (v) => (Array.isArray(v) ? REMINDER_KINDS.filter((k) => v.includes(k)) : []);

async function remindersSet(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data);
  const on = data.on === true;
  // `off` é opcional: sem ele, a escolha de cada lembrete fica como estava.
  const off = data.off === undefined ? undefined : normalizeRemindersOff(data.off);
  if (data.off !== undefined && !Array.isArray(data.off)) falha('invalid-argument', 'Diga quais lembretes ficam desligados.');
  const w = ctx.db.batch();
  w.set(ctx.db.collection(COL).doc(alvo.key), {
    ...base(alvo, ctx), reminders_on: on, ...(off ? { reminders_off: off } : {}),
  }, { merge: true });
  auditoria(ctx, w, actor, 'event_reminders_set', alvo, { on, ...(off ? { off } : {}) });
  await w.commit();
  return { ok: true, reminders_on: on, ...(off ? { reminders_off: off } : {}) };
}

/**
 * PAINEL (docs/65 §4.4): quais cartões aparecem e em que ordem, para o evento.
 * `panel: null` volta ao padrão. Cada pessoa ainda esconde um cartão só para
 * si, no navegador (zero banco).
 */
async function panelSet(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data);
  const panel = data.panel === null ? null : normalizePanel(data.panel);
  if (data.panel !== null && !panel) falha('invalid-argument', 'Escolha os cartões do painel.');
  const w = ctx.db.batch();
  w.set(ctx.db.collection(COL).doc(alvo.key), { ...base(alvo, ctx), panel }, { merge: true });
  auditoria(ctx, w, actor, 'event_panel_set', alvo, { panel });
  await w.commit();
  return { ok: true, panel };
}

/** As abas desligadas neste evento (`[]` liga todas de novo). */
async function tabsSet(ctx, actor, data) {
  const alvo = await organiza(ctx, actor, data);
  if (!Array.isArray(data.off)) falha('invalid-argument', 'Diga quais abas ficam desligadas.');
  const off = normalizeTabsOff(data.off);
  const w = ctx.db.batch();
  w.set(ctx.db.collection(COL).doc(alvo.key), { ...base(alvo, ctx), tabs_off: off }, { merge: true });
  auditoria(ctx, w, actor, 'event_tabs_set', alvo, { off });
  await w.commit();
  return { ok: true, tabs_off: off };
}

/**
 * DUPLICAR: o evento novo já foi criado pela tela (`createClubEvent`, como
 * qualquer evento); aqui ele recebe os AJUSTES do anterior — vagas e
 * acompanhantes, o financeiro (categorias, extras, Pix, tesoureiros), os
 * administradores, os lembretes e as tarefas (desmarcadas). Nada de quem
 * participou, pagou ou lançou vai junto, nem prazos (são de outra data).
 */
const INCLUDE = Object.freeze(['team', 'board', 'partners', 'venue']);

async function copyFrom(ctx, actor, data) {
  const novo = await organiza(ctx, actor, data);
  // O torneio tem a sacola (preço por quantidade) no financeiro: copiar por aqui a perderia.
  if (novo.kind === 'tournament') falha('failed-precondition', 'O torneio não copia ajustes por aqui.');
  if (!novo.owner) falha('permission-denied', 'Só quem criou o evento novo copia os ajustes.');
  // O evento de origem é do MESMO tipo (clube com clube, pessoa com pessoa).
  const velho = await resolveTarget(ctx, actor, { kind: novo.kind, id: data.from }, TOOL_KINDS);
  if (!velho.canModerate) falha('permission-denied', 'Você não organiza o evento de origem.');
  if (velho.clubId !== novo.clubId || velho.id === novo.id) falha('invalid-argument', 'Copie de um evento do mesmo clube.');
  const doc = ctx.db.collection(colDoAlvo(novo)).doc(novo.id);
  const [seats, fin, adm, op, mural] = await Promise.all([
    ctx.db.collection('event_settings').doc(velho.key).get(),
    ctx.db.collection('event_finance').doc(velho.key).get(),
    ctx.db.collection('event_admins').doc(velho.key).get(),
    lerOps(ctx, velho.key),
    ctx.db.collection('walls').doc(velho.key).get(),
  ]);
  const w = ctx.db.batch();
  const copiado = [];
  // O mural: a escolha (ligado, quem publica, comentários), nunca as publicações.
  if (mural.exists) {
    const m = WP.normalizeWallSettings(mural.data());
    w.set(ctx.db.collection('walls').doc(novo.key), { ...m, updated_ms: ctx.now, updated_by: actor.uid });
    w.set(doc, { wall_on: m.enabled }, { merge: true });
    copiado.push('wall');
  }
  if (seats.exists) {
    const s = SP.normalizeSettings(seats.data());
    w.set(ctx.db.collection('event_settings').doc(novo.key), {
      capacity: s.capacity, companions_max: s.companions_max, respond_by_ms: null, updated_ms: ctx.now, updated_by: actor.uid,
    });
    copiado.push('seats');
  }
  if (fin.exists) {
    const r = FP.normalizeFinance({ ...fin.data(), enabled: false });
    if (r.settings) {
      const enabled = fin.data().enabled === true && r.settings.categories.length > 0;
      w.set(ctx.db.collection('event_finance').doc(novo.key), {
        ...r.settings, enabled, pay_by_ms: null, target_kind: novo.kind, target_id: novo.id, updated_ms: ctx.now, updated_by: actor.uid,
      });
      // O sinal público do financeiro no documento do evento (como `eventFinance` grava).
      w.set(doc, { finance_on: enabled }, { merge: true });
      copiado.push('finance');
    }
  }
  const dono = novo.doc.created_by || novo.doc.owner_uid;
  const admins = adm.exists && Array.isArray(adm.data().uids) ? adm.data().uids.filter((u) => u !== dono) : [];
  if (admins.length) {
    // No clube, só quem segue membro; o evento de pessoa não tem clube.
    const membros = novo.clubId ? await Promise.all(admins.map((u) => ctx.db.collection('club_members').doc(`${novo.clubId}_${u}`).get())) : null;
    const ficam = membros ? admins.filter((u, i) => membros[i].exists) : admins;
    if (ficam.length) {
      w.set(ctx.db.collection('event_admins').doc(novo.key), {
        kind: novo.kind, event_id: novo.id, club_id: novo.clubId || null, uids: ficam, updated_ms: ctx.now, updated_by: actor.uid,
      });
      copiado.push('admins');
    }
  }
  if (op.reminders_on || op.tasks.length || op.panel || op.tabs_off.length) {
    w.set(ctx.db.collection(COL).doc(novo.key), {
      ...base(novo, ctx), reminders_on: op.reminders_on,
      ...(op.reminders_off.length ? { reminders_off: op.reminders_off } : {}),
      tasks: op.tasks.map((x) => ({ id: x.id, text: x.text, who: x.who || '', done: false })),
      ...(op.panel ? { panel: op.panel } : {}),
      ...(op.tabs_off.length ? { tabs_off: op.tabs_off } : {}),
    }, { merge: true });
    copiado.push('ops');
  }
  // O que a pessoa escolheu levar além dos ajustes (docs/65 §7.1): equipe,
  // quadro e tarefas, parceiros (como contatos) e o local. Sem escolha, nada disso.
  const inc = new Set((Array.isArray(data.include) ? data.include : []).filter((x) => INCLUDE.includes(x)));
  const extras = [];
  if (inc.has('team') || inc.has('board')) {
    const r = await require('./eventTeam.js').copiarEquipe(ctx, actor, velho, novo, { team: inc.has('team'), board: inc.has('board') });
    extras.push(...r.escritas);
    copiado.push(...r.copiado);
  }
  if (inc.has('partners')) {
    const r = await require('./eventPartners.js').copiarParceiros(ctx, velho, novo);
    if (r.length) { extras.push(...r); copiado.push('partners'); }
  }
  if (inc.has('venue')) {
    const r = await require('./eventVenue.js').copiarLocal(ctx, actor, velho, novo);
    if (r.length) { extras.push(...r); copiado.push('venue'); }
  }
  auditoria(ctx, w, actor, 'event_duplicated', novo, { from: velho.id, copied: copiado });
  await w.commit();
  // Até 300 tarefas e 200 parceiros: em lotes (o lote do Firestore vai até 500).
  for (let i = 0; i < extras.length; i += 400) {
    const b = ctx.db.batch();
    extras.slice(i, i + 400).forEach(([ref, dados, opts]) => (opts ? b.set(ref, dados, opts) : b.set(ref, dados)));
    await b.commit();
  }
  return { ok: true, copied: copiado };
}

/** "2026-12-05T19:00" (hora de Brasília, como a tela grava) → ms. */
function msDaData(v) {
  const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(String(v || ''));
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}:00-03:00`);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * Os lembretes de UM evento: o que a varredura manda agora. Janelas largas
 * (a varredura roda de hora em hora e uma falha alcança na seguinte); o id
 * determinístico não deixa repetir.
 *   - "é amanhã": a data começa entre 20 h e 28 h daqui, para quem vai;
 *   - "responda": o prazo de resposta vence nas próximas 48 h, para quem não respondeu;
 *   - "pague": o prazo de pagamento vence nas próximas 72 h, para quem deve.
 */
function lembretesDoEvento({ alvo, now, dates, invites, settings, finance, dues, off = [] }) {
  const fila = [];
  const desligado = new Set(normalizeRemindersOff(off));
  const link = alvo.link;
  const pagar = alvo.payLink || `${link}?aba=financeiro`;
  const vai = invites.filter((i) => i.status === 'going' && i.user_id);
  (desligado.has('amanha') ? [] : dates).forEach((dt) => {
    const ms = dt.ms || msDaData(dt.date_time);
    if (!ms || ms <= now + 20 * HORA || ms > now + 28 * HORA) return;
    const naoVai = new Set(dt.recusas || []);
    vai.filter((i) => !naoVai.has(i.user_id)).forEach((i) => fila.push({
      id: `evr_${alvo.id}_${dt.id}_${i.user_id}_amanha`, uid: i.user_id,
      title: tx('Amanhã: {evento}', { evento: alvo.title }),
      message: tx('O evento é amanhã. Confira o horário e o local na página do evento.'), link,
    }));
  });
  const s = SP.normalizeSettings(settings || {});
  if (!desligado.has('responder') && s.respond_by_ms && s.respond_by_ms > now && s.respond_by_ms <= now + 48 * HORA) {
    invites.filter((i) => i.status === 'invited' && i.user_id).forEach((i) => fila.push({
      id: `evr_${alvo.id}_${i.user_id}_responder_${s.respond_by_ms}`, uid: i.user_id,
      title: tx('Responda ao convite: {evento}', { evento: alvo.title }),
      message: tx('O prazo para dizer se vai termina em breve.'), link,
    }));
  }
  const prazo = !desligado.has('pagar') && finance && finance.enabled === true ? Number(finance.pay_by_ms) : 0;
  if (prazo && prazo > now && prazo <= now + 72 * HORA) {
    dues.filter((d) => d.payer_uid && FP.dueBalance(d) > 0 && !d.declared_ms).forEach((d) => fila.push({
      id: `evr_${alvo.id}_${d.payer_uid}_pagar_${prazo}`, uid: d.payer_uid,
      title: tx('Pagamento do evento {evento}', { evento: alvo.title }),
      message: tx('O prazo de pagamento termina em breve. O Pix está na página do evento.'), link: pagar,
    }));
  }
  return fila;
}

/**
 * O que a varredura precisa de UM evento com lembretes ligados. O de clube tem
 * as datas na subcoleção; o de pessoa, uma data só (`starts_ms`), e quem vai
 * em `person_event_people`. Evento apagado, cancelado ou em rascunho: nada.
 */
async function dadosDoLembrete(ctx, doc) {
  const { db } = ctx;
  const op = doc.data();
  const eventId = String(op.event_id);
  const [fin, dues] = await Promise.all([
    db.collection('event_finance').doc(doc.id).get(),
    db.collection('event_dues').where('target_key', '==', doc.id).get(),
  ]);
  const comum = { finance: fin.exists ? fin.data() : null, dues: dues.docs.map((d) => d.data()), off: op.reminders_off };
  if (op.kind === 'tournament') {
    const ev = await db.collection('tournaments').doc(eventId).get();
    if (!ev.exists) return null;
    const e = ev.data();
    if (['draft', 'cancelled', 'finished'].includes(e.status) || e.archived === true) return null;
    // O 1º dia às 8 h de Brasília: o "é amanhã" sai na véspera, de manhã à noite.
    const dia = String(e.starts_at || '').slice(0, 10);
    const ms = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? msDaData(`${dia}T08:00`) : null;
    return {
      ...comum,
      alvo: { id: eventId, title: String(e.name || 'Torneio').slice(0, 80), link: `/torneios/${eventId}`, payLink: `/torneios/${eventId}` },
      dates: ms ? [{ id: 'inicio', ms }] : [],
      invites: await inscritosDoTorneio(ctx, eventId),
      settings: null,
    };
  }
  if (op.kind === 'person_event') {
    const ev = await db.collection('person_events').doc(eventId).get();
    if (!ev.exists || ev.data().status !== 'published' || ev.data().hidden === true) return null;
    const e = ev.data();
    const people = await db.collection('person_event_people').where('event_id', '==', eventId).get();
    return {
      ...comum,
      alvo: { id: eventId, title: String(e.title || 'Evento').slice(0, 80), link: `/eventos/${eventId}` },
      dates: Number(e.starts_ms) ? [{ id: 'inicio', ms: Number(e.starts_ms) }] : [],
      invites: people.docs.map((d) => d.data()),
      settings: null,
    };
  }
  const ev = await db.collection('club_events').doc(eventId).get();
  if (!ev.exists) return null;
  const e = ev.data();
  const [dSnap, iSnap, set] = await Promise.all([
    db.collection('club_events').doc(eventId).collection('dates').get(),
    db.collection('event_invites').where('event_id', '==', eventId).get(),
    db.collection('event_settings').doc(doc.id).get(),
  ]);
  const proximas = dSnap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((d) => { const ms = msDaData(d.date_time); return ms && ms > ctx.now + 20 * HORA && ms <= ctx.now + 28 * HORA; });
  // Quem disse "não vou" para AQUELA data não recebe o "é amanhã".
  for (const d of proximas) {
    const r = await db.collection('club_events').doc(eventId).collection('date_rsvps').where('date_id', '==', d.id).get();
    d.recusas = r.docs.map((x) => x.data()).filter((x) => x.status === 'not_going').map((x) => x.user_id);
  }
  return {
    ...comum,
    alvo: { id: eventId, title: String(e.title || 'Evento').slice(0, 80), link: `/clubes/${e.club_id}/eventos/${eventId}` },
    dates: proximas, invites: iSnap.docs.map((d) => d.data()), settings: set.exists ? set.data() : null,
  };
}

/** Varredura (de hora em hora): os eventos com lembretes ligados (cada tipo com a sua flag). */
async function reminders(ctx) {
  const flags = await flagsGlobais(ctx);
  if (!TOOL_KINDS.some((k) => ligadaEm(flags, k))) return { avisos: 0, desligada: true };
  const { db } = ctx;
  const ligados = await db.collection(COL).where('reminders_on', '==', true).get();
  let avisos = 0;
  for (const doc of ligados.docs) {
    const eventId = doc.data().event_id;
    if (!ligadaEm(flags, doc.data().kind || 'club_event')) continue;
    try {
      const dados = await dadosDoLembrete(ctx, doc);
      if (!dados) continue;
      const fila = lembretesDoEvento({ ...dados, now: ctx.now }).filter((a) => a.id.length <= 300 && !a.id.includes('/'));
      for (let i = 0; i < fila.length; i += 200) {
        const lote = fila.slice(i, i + 200);
        const existe = await Promise.allSettled(lote.map((a) => db.collection('notifications').doc(a.id).get()));
        const batch = db.batch();
        let n = 0;
        lote.forEach((a, j) => {
          if (existe[j].status !== 'fulfilled' || existe[j].value.exists) return;
          const i18n = i18nDoAviso({ title: a.title, message: a.message });
          batch.set(db.collection('notifications').doc(a.id), {
            user_id: a.uid, title: textoDoAviso(a.title), message: textoDoAviso(a.message), ...(i18n ? { i18n } : {}),
            type: 'generic', link: a.link, read: false, archived: false, origin: 'server', created_at: ctx.Timestamp.fromMillis(ctx.now),
          });
          n += 1;
        });
        if (n) await batch.commit();
        avisos += n;
      }
    } catch (err) {
      // Um evento que falha não segura os outros; a próxima varredura tenta de novo.
      if (ctx.logger) ctx.logger.error('eventReminders: evento', { eventId, err: String(err && err.message) });
    }
  }
  return { avisos, eventos: ligados.size };
}

/** O evento foi APAGADO: a operação sai junto. */
async function cleanupOps(ctx, eventId) {
  await ctx.db.collection(COL).doc(`club_event_${eventId}`).delete();
}

const ACOES = {
  ops,
  notice_preview: noticePreview,
  notify,
  checkin,
  checkin_people: checkinPeople,
  task_add: taskAdd,
  task_toggle: taskToggle,
  task_remove: taskRemove,
  reminders_set: remindersSet,
  panel_set: panelSet,
  tabs_set: tabsSet,
  copy_from: copyFrom,
};

module.exports = { ACOES, reminders, cleanupOps, lembretesDoEvento, msDaData, COL, LIMITS, SEGMENTS, PANEL_CARDS, normalizePanel, OPTIONAL_TABS, normalizeTabsOff, REMINDER_KINDS };
