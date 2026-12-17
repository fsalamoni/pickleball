/**
 * EQUIPE E TAREFAS do evento (docs/65 §4): quem organiza monta a equipe e o
 * quadro; quem é da equipe aceita o convite, vê as tarefas e move as suas;
 * quem sai deixa as tarefas sem responsável; a véspera do prazo avisa uma vez.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const T = require('./eventTeam.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);

function cenario(flags = { events_for_all: true, event_operations: true }) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: flags },
    'users/dono': { full_name: 'Dona Ana' },
    'athlete_profiles/bia': { name: 'Bia Souza' },
    'athlete_profiles/caio': { name: 'Caio' },
    'club_members/c1_org': { club_id: 'c1', user_id: 'org', role: 'admin' },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Churrasco', visibility: 'public' },
    'club_events/ev1/dates/d1': { date_time: '2027-02-10T09:00' },
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const call = (db, uid, data) => M.manage(ctx(db), { uid }, data);

async function eventoDePessoa(db) {
  const { id } = await call(db, 'dono', { action: 'pe_create', event: { title: 'Festival', starts_ms: Date.UTC(2027, 0, 30, 15) } });
  return id;
}

describe('equipe do evento', () => {
  it('convida quem tem conta (nome do perfil), a pessoa aceita e passa a ver as tarefas', async () => {
    const db = cenario();
    const id = await eventoDePessoa(db);
    const k = { kind: 'person_event', id };
    const r = await call(db, 'dono', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'qualquer', roles: ['finance'] } });
    expect(r.team[0]).toMatchObject({ id: 'u_bia', name: 'Bia Souza', status: 'invited' });
    const avisos = [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === 'bia');
    expect(avisos).toHaveLength(1);
    // Convidada: abre o evento em rascunho e vê só o convite.
    expect((await call(db, 'bia', { action: 'pe_get', id })).role.staff).toBe('invited');
    expect((await call(db, 'bia', { action: 'team_get', ...k })).invite).toBeTruthy();
    await call(db, 'bia', { action: 'team_respond', ...k, accept: true });
    const g = await call(db, 'bia', { action: 'team_get', ...k });
    expect(g.me).toBe('u_bia');
    expect(g.team[0].contact).toBeUndefined();
    // Quem é da equipe não mexe na equipe.
    await expect(call(db, 'bia', { action: 'team_member_save', ...k, member: { name: 'Zé', roles: ['volunteer'] } })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('pessoa de fora só com nome, contato visto só por quem organiza; funções próprias', async () => {
    const db = cenario();
    const id = await eventoDePessoa(db);
    const k = { kind: 'person_event', id };
    await call(db, 'dono', { action: 'team_roles_save', ...k, roles: [{ id: 'c_dj', name: 'DJ' }] });
    const r = await call(db, 'dono', { action: 'team_member_save', ...k, member: { name: 'Zé do som', roles: ['c_dj'], contact: '51 9999' } });
    expect(r.team[0]).toMatchObject({ uid: null, status: 'active', contact: '51 9999', roles: ['c_dj'] });
    await expect(call(db, 'dono', { action: 'team_member_save', ...k, member: { name: 'X', roles: ['inventada'] } })).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('sem a flag do tipo de evento, nada', async () => {
    const db = cenario({ events_for_all: true, event_operations: false });
    await expect(call(db, 'org', { action: 'team_get', kind: 'club_event', id: 'ev1' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });
});

describe('tarefas do evento', () => {
  it('modelo com prazos contados da data, responsável avisado, só o responsável move a sua', async () => {
    const db = cenario();
    const k = { kind: 'club_event', id: 'ev1' };
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['volunteer'] } });
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'caio', name: 'Caio', roles: ['courts'] } });
    await call(db, 'bia', { action: 'team_respond', ...k, accept: true });
    await call(db, 'caio', { action: 'team_respond', ...k, accept: true });
    const m = await call(db, 'org', { action: 'team_template_apply', ...k, template: 'evento' });
    expect(m.count).toBe(10);
    let g = await call(db, 'org', { action: 'team_get', ...k });
    expect(g.event_day).toBe('2027-02-10');
    expect(g.tasks.find((x) => x.title === 'Fechar as contas').due).toBe('2027-02-13');

    await call(db, 'org', { action: 'team_task_save', ...k, task: { title: 'Levar as bolas', assignees: ['u_bia'], due: '2027-02-09' } });
    g = await call(db, 'org', { action: 'team_get', ...k });
    const bolas = g.tasks.find((x) => x.title === 'Levar as bolas');
    expect(bolas.col).toBe('todo');
    const aviso = [...db.store.docs.values()].find((d) => d.user_id === 'bia' && /Levar as bolas/.test(d.title || ''));
    expect(aviso).toBeTruthy();
    await expect(call(db, 'caio', { action: 'team_task_move', ...k, task_id: bolas.id, col: 'done' })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(db, 'bia', { action: 'team_task_move', ...k, task_id: bolas.id, col: 'done' });
    g = await call(db, 'caio', { action: 'team_get', ...k });
    expect(g.tasks.find((x) => x.id === bolas.id)).toMatchObject({ col: 'done' });
    expect(g.tasks.find((x) => x.id === bolas.id).history[0]).toMatchObject({ what: 'moved', by: 'u_bia' });
  });

  it('quem sai deixa a tarefa sem responsável; coluna apagada manda as tarefas para a primeira', async () => {
    const db = cenario();
    const k = { kind: 'club_event', id: 'ev1' };
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['volunteer'] } });
    await call(db, 'bia', { action: 'team_respond', ...k, accept: true });
    await call(db, 'org', { action: 'team_task_save', ...k, task: { title: 'Som', assignees: ['u_bia'], col: 'doing' } });
    await call(db, 'bia', { action: 'team_member_remove', ...k, member_id: 'u_bia' });
    let g = await call(db, 'org', { action: 'team_get', ...k });
    expect(g.team).toHaveLength(0);
    expect(g.tasks[0].assignees).toEqual([]);
    await call(db, 'org', { action: 'team_board_save', ...k, board: { mode: 'list', columns: [{ id: 'a', name: 'Pendente' }, { id: 'b', name: 'Pronto' }], done_col: 'b' } });
    g = await call(db, 'org', { action: 'team_get', ...k });
    expect(g.board.mode).toBe('list');
    expect(g.tasks[0].col).toBe('a');
  });

  it('valor previsto e modalidade: só modalidade do torneio do evento (docs/65 §8.2)', async () => {
    const db = cenario();
    const id = await eventoDePessoa(db);
    const k = { kind: 'person_event', id };
    db.store.docs.set(`person_events/${id}`, { ...db.store.docs.get(`person_events/${id}`), tournament_id: 't1' });
    db.store.docs.set('tournament_modalities/m1', { tournament_id: 't1', name: 'Dupla mista' });
    db.store.docs.set('tournament_modalities/m9', { tournament_id: 't9', name: 'De outro' });
    await call(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'Bolas', amount_cents: 12000, modality_id: 'm1' } });
    const g = await call(db, 'dono', { action: 'team_get', ...k });
    expect(g.modalities).toEqual([{ id: 'm1', name: 'Dupla mista' }]);
    expect(g.tasks[0]).toMatchObject({ amount_cents: 12000, modality_id: 'm1' });
    await expect(call(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'X', modality_id: 'm9' } })).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(call(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'X', amount_cents: -1 } })).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('modelo da pessoa: guarda o quadro (prazo relativo), aplica noutro evento e apaga (docs/65 §8.3)', async () => {
    const db = cenario();
    const k = { kind: 'club_event', id: 'ev1' }; // 1º dia: 2027-02-10
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['volunteer'] } });
    await call(db, 'org', { action: 'team_task_save', ...k, task: { title: 'Som', due: '2027-02-08', priority: 'high', assignees: ['u_bia'], amount_cents: 30000, checklist: [{ text: 'cabos', done: true }] } });
    await expect(call(db, 'org', { action: 'team_template_save', ...k, name: 'x' })).rejects.toMatchObject({ code: 'invalid-argument' });
    await call(db, 'org', { action: 'team_template_save', ...k, name: 'Meu churrasco' });
    const mine = await call(db, 'org', { action: 'team_templates_mine' });
    expect(mine.templates).toHaveLength(1);
    expect(mine.templates[0].tasks[0]).toEqual({ title: 'Som', d: -2, priority: 'high', labels: [], checklist: ['cabos'], amount_cents: 30000 });
    // Outra pessoa não vê nem usa o modelo.
    expect((await call(db, 'bia', { action: 'team_templates_mine' })).templates).toEqual([]);
    db.store.docs.set('club_events/ev2', { club_id: 'c1', created_by: 'org', title: 'Festa', visibility: 'public' });
    db.store.docs.set('club_events/ev2/dates/d1', { date_time: '2027-05-01T09:00' });
    const k2 = { kind: 'club_event', id: 'ev2' };
    await call(db, 'org', { action: 'team_template_apply', ...k2, template: `u:${mine.templates[0].id}` });
    const g = await call(db, 'org', { action: 'team_get', ...k2 });
    expect(g.tasks[0]).toMatchObject({ title: 'Som', due: '2027-04-29', priority: 'high', assignees: [], amount_cents: 30000 });
    expect(g.tasks[0].checklist).toEqual([{ id: 'i1', text: 'cabos', done: false }]);
    await expect(call(db, 'org', { action: 'team_template_apply', ...k2, template: 'u:nada' })).rejects.toMatchObject({ code: 'invalid-argument' });
    await call(db, 'org', { action: 'team_template_delete', template_id: mine.templates[0].id });
    expect((await call(db, 'org', { action: 'team_templates_mine' })).templates).toEqual([]);
  });

  it('a véspera do prazo avisa o responsável uma vez só', async () => {
    const db = cenario();
    const k = { kind: 'club_event', id: 'ev1' };
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['volunteer'] } });
    await call(db, 'bia', { action: 'team_respond', ...k, accept: true });
    await call(db, 'org', { action: 'team_task_save', ...k, task: { title: 'Gelo', assignees: ['u_bia'], due: '2026-12-18' } });
    await call(db, 'org', { action: 'team_task_save', ...k, task: { title: 'Feita', assignees: ['u_bia'], due: '2026-12-18', col: 'done' } });
    expect((await T.dueReminders(ctx(db))).avisos).toBe(1);
    expect((await T.dueReminders(ctx(db))).avisos).toBe(0);
  });

  it('exclusão de conta tira a pessoa da equipe e das tarefas', () => {
    expect(T.patchOps({ team_uids: ['bia'], team: [{ id: 'u_bia', uid: 'bia' }, { id: 'x1', uid: null }] }, 'bia'))
      .toEqual({ team: [{ id: 'x1', uid: null }], team_uids: [] });
    expect(T.patchTask({ assignees: ['u_bia'], assignee_uids: ['bia'], history: [{ by: 'u_bia' }], history_uids: ['bia'] }, 'bia'))
      .toEqual({ assignees: [], assignee_uids: [], history: [{ by: null }], history_uids: [] });
    expect(T.patchTask({ assignee_uids: [], history_uids: [] }, 'bia')).toBeNull();
  });
});


describe('o que cada função libera e quem coordena a modalidade (docs/65 §8.4)', () => {
  it('função com tarefas, presença e financeiro: só a pessoa ativa, e só o que a função libera', async () => {
    const db = cenario();
    db.store.docs.set('event_invites/ev1_ana', { event_id: 'ev1', user_id: 'ana', user_name: 'Ana', status: 'going' });
    const k = { kind: 'club_event', id: 'ev1' };
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['volunteer'] } });
    await call(db, 'org', { action: 'team_member_save', ...k, member: { uid: 'caio', name: 'Caio', roles: ['courts'] } });
    // Convidada ainda não aceitou: nada liberado.
    await call(db, 'org', { action: 'team_roles_save', ...k, roles: [], grants: { volunteer: ['tasks', 'checkin', 'inventada'], courts: ['finance'] } });
    await expect(call(db, 'bia', { action: 'checkin_people', ...k })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(db, 'bia', { action: 'team_respond', ...k, accept: true });
    await call(db, 'caio', { action: 'team_respond', ...k, accept: true });
    const g = await call(db, 'bia', { action: 'team_get', ...k });
    expect(g.my_grants).toEqual(['tasks', 'checkin']);
    expect(g.grants).toEqual({ volunteer: ['tasks', 'checkin'], courts: ['finance'] });
    expect((await call(db, 'bia', { action: 'role', id: 'ev1' })).grants).toEqual(['tasks', 'checkin']);
    // Tarefas: cria sem organizar.
    await call(db, 'bia', { action: 'team_task_save', ...k, task: { title: 'Gelo' } });
    // Presença: a lista do dia sem contato e a marca.
    const p = await call(db, 'bia', { action: 'checkin_people', ...k });
    expect(p.people).toEqual([{ user_id: 'ana', user_name: 'Ana', user_photo: '', status: 'going', party_count: 0 }]);
    expect((await call(db, 'bia', { action: 'checkin', ...k, uid: 'ana' })).checkins.ana).toBeTruthy();
    // Caio: financeiro sim (vira tesoureiro), presença e tarefas não.
    expect((await call(db, 'caio', { action: 'role', id: 'ev1' })).treasurer).toBe(true);
    await expect(call(db, 'caio', { action: 'checkin', ...k, uid: 'ana' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(db, 'caio', { action: 'team_task_save', ...k, task: { title: 'Xis' } })).rejects.toMatchObject({ code: 'permission-denied' });
    // Quem é da equipe não muda o que as funções liberam.
    await expect(call(db, 'bia', { action: 'team_roles_save', ...k, roles: [], grants: {} })).rejects.toMatchObject({ code: 'permission-denied' });
    // Salvar as funções sem `grants` mantém o que já valia.
    expect((await call(db, 'org', { action: 'team_roles_save', ...k, roles: [] })).grants).toEqual({ volunteer: ['tasks', 'checkin'], courts: ['finance'] });
    await expect(call(db, 'org', { action: 'team_roles_save', ...k, roles: [], grants: ['tasks'] })).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('quem coordena uma modalidade mexe só nas tarefas dela', async () => {
    const db = cenario();
    const id = await eventoDePessoa(db);
    const k = { kind: 'person_event', id };
    db.store.docs.set(`person_events/${id}`, { ...db.store.docs.get(`person_events/${id}`), tournament_id: 't1' });
    db.store.docs.set('tournament_modalities/m1', { tournament_id: 't1', name: 'Mista' });
    db.store.docs.set('tournament_modalities/m2', { tournament_id: 't1', name: 'Simples' });
    await expect(call(db, 'dono', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['referee'], modalities: ['m9'] } })).rejects.toMatchObject({ code: 'invalid-argument' });
    await call(db, 'dono', { action: 'team_member_save', ...k, member: { uid: 'bia', name: 'Bia', roles: ['referee'], modalities: ['m1'] } });
    await call(db, 'bia', { action: 'team_respond', ...k, accept: true });
    await call(db, 'dono', { action: 'team_task_save', ...k, task: { title: 'Árbitros da simples', modality_id: 'm2' } });
    await call(db, 'bia', { action: 'team_task_save', ...k, task: { title: 'Árbitros da mista', modality_id: 'm1' } });
    await expect(call(db, 'bia', { action: 'team_task_save', ...k, task: { title: 'Sem modalidade' } })).rejects.toMatchObject({ code: 'permission-denied' });
    const g = await call(db, 'bia', { action: 'team_get', ...k });
    expect(g.team[0].modalities).toEqual(['m1']);
    const mista = g.tasks.find((x) => x.modality_id === 'm1');
    const simples = g.tasks.find((x) => x.modality_id === 'm2');
    // Não passa a tarefa de outra modalidade para a dela, nem a dela para outra.
    await expect(call(db, 'bia', { action: 'team_task_save', ...k, task_id: simples.id, task: { title: 'Minha', modality_id: 'm1' } })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(db, 'bia', { action: 'team_task_save', ...k, task_id: mista.id, task: { title: 'Outra', modality_id: 'm2' } })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(db, 'bia', { action: 'team_task_move', ...k, task_id: mista.id, col: 'doing' });
    await expect(call(db, 'bia', { action: 'team_task_move', ...k, task_id: simples.id, col: 'doing' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(db, 'bia', { action: 'team_task_delete', ...k, task_id: simples.id })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(db, 'bia', { action: 'team_task_delete', ...k, task_id: mista.id });
    expect((await call(db, 'dono', { action: 'team_get', ...k })).tasks).toHaveLength(1);
  });
});
