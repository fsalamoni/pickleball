/**
 * A EQUIPE DO TORNEIO COM AS ÁREAS DA GESTÃO (docs/65 §10.2): quem administra
 * o torneio aparece na equipe e recebe tarefas; cada aba vira uma atribuição
 * (pela função ou só da pessoa); o servidor copia as áreas para
 * `tournament_staff`, que as regras e as ferramentas leem; quem monta a
 * equipe sem administrar só dá o que tem.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const S = require('./tournamentStaff.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const T = { kind: 'tournament', id: 't1' };

function cenario() {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { tournament_org_tools: true } },
    'athlete_profiles/bia': { name: 'Bia' },
    'athlete_profiles/caio': { name: 'Caio' },
    'athlete_profiles/davi': { name: 'Davi' },
    'athlete_profiles/adm': { name: 'Adm Beto' },
    'tournaments/t1': { name: 'Open', creator_uid: 'dono', status: 'published', org_tools: true },
    'tournament_admins/t1_dono': { tournament_id: 't1', user_id: 'dono', user_name: 'Dona Ana', role: 'owner' },
    'tournament_admins/t1_adm': { tournament_id: 't1', user_id: 'adm', user_name: 'Adm Beto', role: 'admin' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const call = (db, uid, data) => M.manage(ctx(db), { uid }, data);
const staff = (db, uid) => db.store.docs.get(`tournament_staff/t1_${uid}`);

async function entra(db, uid, member, por = 'dono') {
  await call(db, por, { action: 'team_member_save', ...T, member: { uid, name: uid, ...member } });
  await call(db, uid, { action: 'team_respond', ...T, accept: true });
}

describe('equipe do torneio com as áreas da gestão', () => {
  it('quem administra aparece na equipe (sem repetir) e pode ser responsável por tarefa', async () => {
    const db = cenario();
    await entra(db, 'adm', { roles: ['referee'] });
    const g = await call(db, 'dono', { action: 'team_get', ...T });
    const adm = g.team.filter((m) => m.uid === 'adm');
    expect(adm).toHaveLength(1);
    expect(adm[0]).toMatchObject({ admin: true, owner: false, roles: ['referee'] });
    expect(g.team.find((m) => m.uid === 'dono')).toMatchObject({ id: 'u_dono', name: 'Dona Ana', admin: true, owner: true, status: 'active' });
    await call(db, 'adm', { action: 'team_task_save', ...T, task: { title: 'Mesa', assignees: ['u_dono'] } });
    const tarefa = [...db.store.docs.entries()].find(([k]) => k.startsWith('event_tasks/'))[1];
    expect(tarefa.assignee_uids).toEqual(['dono']);
    // O admin vê as próprias tarefas como "eu".
    expect((await call(db, 'dono', { action: 'team_get', ...T })).me).toBe('u_dono');
  });

  it('as áreas saem da função E da pessoa, só de quem aceitou, e somem sem as ferramentas', async () => {
    const db = cenario();
    await call(db, 'dono', { action: 'team_roles_save', ...T, roles: [], grants: { referee: ['results', 'draw', 'checkin'] } });
    await call(db, 'dono', { action: 'team_member_save', ...T, member: { uid: 'bia', name: 'Bia', roles: ['referee'], grants: ['registrations'] } });
    expect(staff(db, 'bia')).toBeUndefined();
    await call(db, 'bia', { action: 'team_respond', ...T, accept: true });
    expect(staff(db, 'bia')).toMatchObject({ tournament_id: 't1', uid: 'bia', areas: ['registrations', 'draw', 'results'] });
    // Desligar as ferramentas (ou a flag) tira as áreas.
    db.store.docs.set('tournaments/t1', { ...db.store.docs.get('tournaments/t1'), org_tools: false });
    await S.syncStaff(ctx(db), 't1');
    expect(staff(db, 'bia')).toBeUndefined();
  });

  it('a ferramenta confere a área: parceiros só com "Patrocínio e fornecedores"', async () => {
    const db = cenario();
    await entra(db, 'bia', { roles: ['volunteer'] });
    await expect(call(db, 'bia', { action: 'partners_list', ...T })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(db, 'dono', { action: 'team_member_save', ...T, member: { id: 'u_bia', name: 'Bia', roles: ['volunteer'], grants: ['partners'] } });
    expect((await call(db, 'bia', { action: 'partners_list', ...T })).ok).toBe(true);
  });

  it('quem monta a equipe sem administrar só dá o que tem e não mexe em quem tem mais', async () => {
    const db = cenario();
    await entra(db, 'bia', { roles: ['volunteer'], grants: ['team', 'draw'] });
    await call(db, 'bia', { action: 'team_member_save', ...T, member: { uid: 'caio', name: 'Caio', roles: ['volunteer'], grants: ['draw'] } });
    await expect(call(db, 'bia', { action: 'team_member_save', ...T, member: { uid: 'davi', name: 'Davi', roles: ['volunteer'], grants: ['finance'] } }))
      .rejects.toMatchObject({ code: 'permission-denied' });
    await entra(db, 'davi', { roles: ['volunteer'], grants: ['finance'] });
    await expect(call(db, 'bia', { action: 'team_member_remove', ...T, member_id: 'u_davi' })).rejects.toMatchObject({ code: 'permission-denied' });
    await call(db, 'bia', { action: 'team_member_remove', ...T, member_id: 'u_caio' });
    // Funções e o que cada uma libera seguem só de quem organiza.
    await expect(call(db, 'bia', { action: 'team_roles_save', ...T, roles: [] })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('o torneio apagado leva as áreas junto', async () => {
    const db = cenario();
    await entra(db, 'bia', { roles: ['volunteer'], grants: ['draw'] });
    expect(staff(db, 'bia')).toBeTruthy();
    await S.cleanupStaff(ctx(db), 't1');
    expect(staff(db, 'bia')).toBeUndefined();
  });

  it('a equipe montada com a flag desligada passa a valer quando o admin a liga', async () => {
    const db = cenario();
    await entra(db, 'bia', { roles: ['referee'], grants: ['results'] });
    db.store.docs.set('platform_settings/global', { feature_flags: { tournament_org_tools: false } });
    await S.syncStaff(ctx(db), 't1');
    expect(staff(db, 'bia')).toBeUndefined();
    const ligou = { feature_flags: { tournament_org_tools: true } };
    expect(S.flagOrgTools(ligou)).toBe(true);
    expect(S.flagOrgTools({ feature_flags: {} })).toBe(false);
    db.store.docs.set('platform_settings/global', ligou);
    expect(await S.syncAllStaff(ctx(db))).toMatchObject({ torneios: 1, gravados: 1 });
    expect(staff(db, 'bia').areas).toContain('results');
  });
});
