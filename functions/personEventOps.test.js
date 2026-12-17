/**
 * A ORGANIZAÇÃO no evento de pessoa (docs/65 §4.3): administradores que o dono
 * escolhe, e a operação do dia (presença, aviso a um grupo, lembretes,
 * duplicar) pelas MESMAS ações do evento de clube, com `kind: 'person_event'`.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const O = require('./eventOps.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 16, 15, 0, 0);
const HORA = 60 * 60 * 1000;
const PE = 'person_event';

function cenario({ flag = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { events_for_all: flag } },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'users/caio': { full_name: 'Caio' },
    'users/duda': { full_name: 'Duda' },
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const chamar = (db, uid, data, now) => M.manage(ctx(db, now), { uid }, data);
const doc = (db, p) => db.store.docs.get(p);
const avisos = (db, uid) => [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === uid).map(([p, d]) => ({ id: p, ...d }));

async function publicado(db, extra = {}) {
  const { id } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Festa', starts_ms: NOW + 24 * HORA, city: 'Porto Alegre', state: 'rs', ...extra } });
  await chamar(db, 'dono', { action: 'pe_publish', id });
  return id;
}

describe('administradores do evento de pessoa', () => {
  it('só o dono escolhe; quem entra é avisado e organiza; não troca a lista nem exclui', async () => {
    const db = cenario();
    const id = await publicado(db);
    await expect(chamar(db, 'bia', { action: 'pe_admins_set', id, uids: ['bia'] })).rejects.toThrow(/criou/);
    await expect(chamar(db, 'dono', { action: 'pe_admins_set', id, uids: ['fantasma'] })).rejects.toThrow(/conta/);
    const r = await chamar(db, 'dono', { action: 'pe_admins_set', id, uids: ['bia', 'dono'] });
    expect(r.admins.map((a) => a.uid)).toEqual(['bia']);
    expect(doc(db, `event_admins/person_event_${id}`)).toMatchObject({ kind: PE, event_id: id, uids: ['bia'] });
    expect(avisos(db, 'bia').map((a) => a.link)).toEqual([`/eventos/${id}/gerir`]);
    // Bia organiza: vê a lista de quem organiza e muda o evento…
    expect((await chamar(db, 'bia', { action: 'pe_get', id })).role).toMatchObject({ organizer: true, owner: false });
    await chamar(db, 'bia', { action: 'pe_update', id, event: { title: 'Festa de verão' } });
    expect(doc(db, `person_events/${id}`).title).toBe('Festa de verão');
    // …mas não troca os administradores nem exclui.
    await expect(chamar(db, 'bia', { action: 'pe_admins_set', id, uids: ['bia', 'caio'] })).rejects.toThrow(/criou/);
    await expect(chamar(db, 'bia', { action: 'pe_delete', id })).rejects.toThrow(/criou/);
    // Aparece nos "meus" de quem administra, marcado.
    const meus = (await chamar(db, 'bia', { action: 'pe_list', scope: 'mine' })).events;
    expect(meus.map((e) => [e.id, e.admin])).toEqual([[id, true]]);
  });

  it('no máximo 10, e só com a flag', async () => {
    const db = cenario();
    const id = await publicado(db);
    await expect(chamar(db, 'dono', { action: 'pe_admins_set', id, uids: Array.from({ length: 11 }, (_, i) => `u${i}`) })).rejects.toThrow(/10/);
    db.store.docs.set('platform_settings/global', { feature_flags: {} });
    await expect(chamar(db, 'dono', { action: 'pe_admins_set', id, uids: ['bia'] })).rejects.toThrow(/disponíveis/);
  });

  it('excluir o evento leva a lista junto', async () => {
    const db = cenario();
    const id = await publicado(db);
    await chamar(db, 'dono', { action: 'pe_admins_set', id, uids: ['bia'] });
    await chamar(db, 'dono', { action: 'pe_delete', id });
    expect(doc(db, `event_admins/person_event_${id}`)).toBeUndefined();
  });
});

describe('operação do dia no evento de pessoa', () => {
  it('presença só de quem vai; aviso conta antes e vai a quem respondeu', async () => {
    const db = cenario();
    const id = await publicado(db);
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    await chamar(db, 'caio', { action: 'pe_attend', id, going: false });
    await chamar(db, 'dono', { action: 'pe_invite', id, uids: ['duda'] });
    await expect(chamar(db, 'bia', { action: 'checkin', kind: PE, id, uid: 'bia' })).rejects.toThrow(/organiza/);
    await expect(chamar(db, 'dono', { action: 'checkin', kind: PE, id, uid: 'caio' })).rejects.toThrow(/confirmou/);
    const r = await chamar(db, 'dono', { action: 'checkin', kind: PE, id, uid: 'bia' });
    expect(Object.keys(r.checkins)).toEqual(['bia']);
    expect(doc(db, `event_ops/person_event_${id}`)).toMatchObject({ kind: PE, event_id: id, checkin_uids: ['bia'] });
    const prev = await chamar(db, 'dono', { action: 'notice_preview', kind: PE, id });
    expect(prev.counts).toMatchObject({ all: 2, going: 1, invited: 1, unpaid: 0 });
    const n = await chamar(db, 'dono', { action: 'notify', kind: PE, id, segment: 'going', message: 'Tragam água!' });
    expect(n.count).toBe(1);
    expect(avisos(db, 'bia').some((a) => a.message === 'Tragam água!' && a.link === `/eventos/${id}`)).toBe(true);
  });

  it('o evento de clube segue sem o kind (nada mudou para ele)', async () => {
    const db = cenario();
    await expect(chamar(db, 'dono', { action: 'ops', id: 'nao-existe' })).rejects.toThrow(/disponível/);
  });

  it('lembrete "é amanhã" sai da data do evento, uma vez, só com a flag do evento de pessoa', async () => {
    const db = cenario();
    const id = await publicado(db);
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    await chamar(db, 'dono', { action: 'reminders_set', kind: PE, id, on: true });
    expect((await O.reminders(ctx(db))).avisos).toBe(1);
    expect(avisos(db, 'bia').map((a) => a.id)).toContain(`notifications/evr_${id}_inicio_bia_amanha`);
    expect((await O.reminders(ctx(db, NOW + HORA))).avisos).toBe(0);
    db.store.docs.set('platform_settings/global', { feature_flags: { event_operations: true } });
    expect((await O.reminders(ctx(db))).avisos).toBe(0);
  });

  it('duplicar copia os ajustes e os administradores para outro evento do mesmo dono', async () => {
    const db = cenario();
    const velho = await publicado(db);
    await chamar(db, 'dono', { action: 'pe_admins_set', id: velho, uids: ['bia'] });
    await chamar(db, 'dono', { action: 'reminders_set', kind: PE, id: velho, on: true });
    db.store.docs.set(`walls/person_event_${velho}`, { enabled: true, post_mode: 'organizers', comments: false });
    const { id: novo } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Festa 2', starts_ms: NOW + 400 * HORA } });
    await expect(chamar(db, 'bia', { action: 'copy_from', kind: PE, id: novo, from: velho })).rejects.toThrow(/organiza/);
    const r = await chamar(db, 'dono', { action: 'copy_from', kind: PE, id: novo, from: velho });
    expect(r.copied).toEqual(['wall', 'admins', 'ops']);
    expect(doc(db, `event_admins/person_event_${novo}`)).toMatchObject({ kind: PE, uids: ['bia'] });
    expect(doc(db, `person_events/${novo}`).wall_on).toBe(true);
    expect(doc(db, `event_ops/person_event_${novo}`)).toMatchObject({ kind: PE, reminders_on: true });
  });
});

describe('duplicar com escolhas (docs/65 §7.1)', () => {
  it('equipe volta como convite, tarefas abertas com o prazo andando, parceiros sem valor, local sem o andamento', async () => {
    const db = cenario();
    db.store.docs.set('platform_settings/global', { feature_flags: { events_for_all: true, event_partners: true, event_venue: true } });
    db.store.docs.set('athlete_profiles/bia', { name: 'Bia' });
    const velho = await publicado(db);
    const e = { kind: PE, id: velho };
    await chamar(db, 'dono', { action: 'team_member_save', ...e, member: { uid: 'bia', name: 'Bia', roles: ['referee'] } });
    await chamar(db, 'bia', { action: 'team_respond', ...e, accept: true });
    await chamar(db, 'dono', { action: 'team_member_save', ...e, member: { name: 'Seu Zé', roles: ['courts'] } });
    await chamar(db, 'dono', { action: 'team_task_save', ...e, task: { title: 'Comprar bolas', due: '2026-12-10', assignees: ['u_bia'], col: 'done', checklist: [{ text: 'Cotar', done: true }] } });
    await chamar(db, 'dono', { action: 'partner_save', ...e, partner: { name: 'Loja X', type: 'sponsor', status: 'closed', money: 'receive', installments: [{ due: '2026-12-01', amount_cents: 50000 }], counterparts: [{ text: 'Logo na camisa', due: '2026-12-05' }], show_public: true } });
    await chamar(db, 'dono', { action: 'venue_save', ...e, venue: { kind: 'outside', name: 'Parque', show_public: true, materials: [{ name: 'Rede', qty: 2, status: 'got', loan: true }] } });
    const { id: novo } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Festa 2', starts_ms: NOW + 400 * HORA } });
    const r = await chamar(db, 'dono', { action: 'copy_from', kind: PE, id: novo, from: velho, include: ['team', 'board', 'partners', 'venue', 'inventado'] });
    expect(r.copied).toEqual(expect.arrayContaining(['team', 'board', 'partners', 'venue']));
    const ops = doc(db, `event_ops/person_event_${novo}`);
    expect(ops.team.map((m) => [m.name, m.status])).toEqual([['Bia', 'invited'], ['Seu Zé', 'active']]);
    expect(ops.team_uids).toEqual(['bia']);
    expect(avisos(db, 'bia').some((a) => a.link === `/eventos/${novo}/gerir?aba=equipe`)).toBe(true);
    const tarefas = [...db.store.docs.entries()].filter(([p]) => p.startsWith(`event_tasks/person_event_${novo}__`)).map(([, d]) => d);
    expect(tarefas).toHaveLength(1);
    expect(tarefas[0]).toMatchObject({ title: 'Comprar bolas', col: 'todo', done: false, due: '2026-12-26', assignees: ['u_bia'], assignee_uids: [] });
    expect(tarefas[0].checklist[0].done).toBe(false);
    const parc = [...db.store.docs.entries()].filter(([p]) => p.startsWith(`event_partners/person_event_${novo}__`)).map(([, d]) => d);
    expect(parc).toHaveLength(1);
    expect(parc[0]).toMatchObject({ name: 'Loja X', status: 'talking', installments: [], show_public: false });
    expect(parc[0].counterparts).toEqual([expect.objectContaining({ text: 'Logo na camisa', due: '' })]);
    expect(doc(db, `event_venue/person_event_${novo}`).materials[0]).toMatchObject({ name: 'Rede', status: 'needed', loan: false });
    expect(doc(db, `person_events/${novo}`).venue_public).toMatchObject({ name: 'Parque' });
  });

  it('sem escolha, nada disso vai (como antes)', async () => {
    const db = cenario();
    db.store.docs.set('athlete_profiles/bia', { name: 'Bia' });
    const velho = await publicado(db);
    await chamar(db, 'dono', { action: 'team_member_save', kind: PE, id: velho, member: { uid: 'bia', name: 'Bia', roles: ['referee'] } });
    const { id: novo } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Festa 2', starts_ms: NOW + 400 * HORA } });
    await chamar(db, 'dono', { action: 'copy_from', kind: PE, id: novo, from: velho });
    expect(doc(db, `event_ops/person_event_${novo}`)).toBeUndefined();
  });
});

describe('painel do evento e "Precisa de você" (docs/65 §4.4)', () => {
  it('quem organiza escolhe os cartões e a ordem; só ids conhecidos; null volta ao padrão; duplicar leva junto', async () => {
    const db = cenario();
    const id = await publicado(db);
    expect((await chamar(db, 'dono', { action: 'ops', kind: PE, id })).panel).toBeNull();
    await expect(chamar(db, 'bia', { action: 'panel_set', kind: PE, id, panel: ['tarefas'] })).rejects.toThrow(/organiza/);
    await expect(chamar(db, 'dono', { action: 'panel_set', kind: PE, id, panel: 'tarefas' })).rejects.toThrow(/cartões/);
    const r = await chamar(db, 'dono', { action: 'panel_set', kind: PE, id, panel: ['tarefas', 'inventado', 'participantes', 'tarefas'] });
    expect(r.panel).toEqual(['tarefas', 'participantes']);
    expect((await chamar(db, 'dono', { action: 'ops', kind: PE, id })).panel).toEqual(['tarefas', 'participantes']);
    const { id: novo } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Festa 2', starts_ms: NOW + 400 * HORA } });
    expect((await chamar(db, 'dono', { action: 'copy_from', kind: PE, id: novo, from: id })).copied).toEqual(['ops']);
    expect(doc(db, `event_ops/person_event_${novo}`).panel).toEqual(['tarefas', 'participantes']);
    await chamar(db, 'dono', { action: 'panel_set', kind: PE, id, panel: null });
    expect((await chamar(db, 'dono', { action: 'ops', kind: PE, id })).panel).toBeNull();
    expect(O.PANEL_CARDS).toEqual(['participantes', 'presenca', 'tarefas', 'equipe', 'financeiro', 'parceiros', 'programacao', 'competicoes']);
  });

  it('tabs_set: abas desligadas no evento, só quem organiza, e o duplicar as leva (docs/65 §7.4)', async () => {
    const db = cenario();
    const id = await publicado(db);
    expect((await chamar(db, 'dono', { action: 'ops', kind: PE, id })).tabs_off).toEqual([]);
    await expect(chamar(db, 'bia', { action: 'tabs_set', kind: PE, id, off: ['parceiros'] })).rejects.toThrow(/organiza/);
    await expect(chamar(db, 'dono', { action: 'tabs_set', kind: PE, id, off: 'parceiros' })).rejects.toThrow(/abas/);
    const r = await chamar(db, 'dono', { action: 'tabs_set', kind: PE, id, off: ['parceiros', 'geral', 'local', 'parceiros'] });
    expect(r.tabs_off).toEqual(['parceiros', 'local']);
    const { id: novo } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Festa 2', starts_ms: NOW + 400 * HORA } });
    await chamar(db, 'dono', { action: 'copy_from', kind: PE, id: novo, from: id });
    expect(doc(db, `event_ops/person_event_${novo}`).tabs_off).toEqual(['parceiros', 'local']);
    expect((await chamar(db, 'dono', { action: 'tabs_set', kind: PE, id, off: [] })).tabs_off).toEqual([]);
  });

  it('team_mine: só as minhas tarefas abertas (do prazo mais perto) e os convites de equipe sem resposta', async () => {
    const db = cenario();
    db.store.docs.set('athlete_profiles/bia', { name: 'Bia' });
    db.store.docs.set('athlete_profiles/caio', { name: 'Caio' });
    const id = await publicado(db);
    const k = { kind: PE, id };
    await chamar(db, 'dono', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['volunteer'] } });
    await chamar(db, 'dono', { action: 'team_member_save', ...k, member: { uid: 'caio', name: 'Caio', roles: ['courts'] } });
    await chamar(db, 'bia', { action: 'team_respond', ...k, accept: true });
    await chamar(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'Bolas', assignees: ['u_bia'], due: '2026-12-20' } });
    await chamar(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'Troféus', assignees: ['u_bia'], due: '2026-12-10' } });
    await chamar(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'Som', assignees: ['u_bia'] } });
    const g = await chamar(db, 'dono', { action: 'team_get', ...k });
    await chamar(db, 'bia', { action: 'team_task_move', ...k, task_id: g.tasks.find((x) => x.title === 'Som').id, col: 'done' });
    const bia = await chamar(db, 'bia', { action: 'team_mine' });
    expect(bia.tasks.map((x) => x.title)).toEqual(['Troféus', 'Bolas']);
    expect(bia.tasks[0]).toMatchObject({ event: 'Festa', link: `/eventos/${id}/gerir?aba=tarefas`, due: '2026-12-10' });
    expect(bia.invites).toEqual([]);
    const caio = await chamar(db, 'caio', { action: 'team_mine' });
    expect(caio).toMatchObject({ tasks: [], invites: [{ event: 'Festa', link: `/eventos/${id}/gerir?aba=equipe` }] });
    db.store.docs.set('platform_settings/global', { feature_flags: {} });
    expect(await chamar(db, 'bia', { action: 'team_mine' })).toMatchObject({ tasks: [], invites: [] });
    await expect(M.manage(ctx(db), null, { action: 'team_mine' })).rejects.toThrow(/Entre/);
  });
});
