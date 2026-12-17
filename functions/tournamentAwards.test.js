/**
 * PREMIAÇÃO E BRINDES do torneio (docs/65 §11): só quem organiza, só com a
 * flag; a vitrine pública não leva custo; o que falta comprar entra nas
 * contas como previsão; comprado, sai.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const Partners = require('./eventPartners.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const T = { kind: 'tournament', id: 't1' };

function cenario(flags = { tournament_org_tools: true }) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: flags },
    'tournaments/t1': { name: 'Open de Verão', creator_uid: 'dono', status: 'published', starts_at: '2027-01-20' },
    'tournament_admins/t1_adm': { tournament_id: 't1', user_id: 'adm' },
    'tournament_modalities/m1': { tournament_id: 't1', name: 'Dupla Mista 4.0' },
    'tournament_modalities/fora': { tournament_id: 'outro', name: 'De outro torneio' },
    'event_partners/tournament_t1__pa1': { target_key: 'tournament_t1', name: 'Loja', type: 'supplier' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const call = (db, uid, data) => M.manage(ctx(db), { uid }, data);

describe('premiação do torneio', () => {
  it('só com a flag e só quem organiza', async () => {
    const db = cenario({});
    await expect(call(db, 'dono', { action: 'awards_list', ...T })).rejects.toMatchObject({ code: 'failed-precondition' });
    db.store.docs.set('platform_settings/global', { feature_flags: { tournament_org_tools: true } });
    await expect(call(db, 'bia', { action: 'awards_list', ...T })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(db, 'dono', { action: 'awards_list', kind: 'person_event', id: 'x' })).rejects.toBeTruthy();
    expect((await call(db, 'adm', { action: 'awards_list', ...T })).awards).toEqual([]);
  });

  it('confere modalidade e parceiro; a vitrine vai ao torneio sem custo nem anotação', async () => {
    const db = cenario();
    await expect(call(db, 'dono', { action: 'award_save', ...T, award: { kind: 'medal', place: '1', qty: 2, modality_id: 'fora' } }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(call(db, 'dono', { action: 'award_save', ...T, award: { kind: 'kit', place: 'all', qty: 2, source: 'partner', partner_id: 'zz' } }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    const r = await call(db, 'dono', { action: 'award_save', ...T, award: { kind: 'medal', place: '1', qty: 2, modality_id: 'm1', unit_cents: 1500, show_public: true, notes: 'Loja X' } });
    await call(db, 'dono', { action: 'award_save', ...T, award: { kind: 'kit', place: 'all', qty: 30, source: 'partner', partner_id: 'pa1' } });
    const pub = db.store.docs.get('tournaments/t1').awards_public;
    expect(pub).toEqual([{ id: r.award.id, kind: 'medal', name: 'Medalha · 1º lugar', modality_id: 'm1', place: '1' }]);
    // Editar mantém o id; apagar o único público tira o campo.
    await call(db, 'dono', { action: 'award_save', ...T, award_id: r.award.id, award: { ...r.award, status: 'ready' } });
    expect((await call(db, 'dono', { action: 'awards_list', ...T })).awards.find((a) => a.id === r.award.id).status).toBe('ready');
    await call(db, 'dono', { action: 'award_delete', ...T, award_id: r.award.id });
    const v = db.store.docs.get('tournaments/t1').awards_public; // o banco falso guarda a marca de apagar
    expect(v === undefined || v.__delete === true).toBe(true);
    await expect(call(db, 'dono', { action: 'award_delete', ...T, award_id: r.award.id })).rejects.toMatchObject({ code: 'not-found' });
  });

  it('acrescentar vários é tudo ou nada', async () => {
    const db = cenario();
    await expect(call(db, 'dono', { action: 'awards_add', ...T, awards: [{ kind: 'medal', place: '1', qty: 2 }, { kind: 'xpto' }] }))
      .rejects.toMatchObject({ code: 'invalid-argument' });
    expect((await call(db, 'dono', { action: 'awards_list', ...T })).awards).toEqual([]);
    const r = await call(db, 'dono', { action: 'awards_add', ...T, awards: [{ kind: 'medal', place: '1', qty: 2, modality_id: 'm1' }, { kind: 'medal', place: '2', qty: 2, modality_id: 'm1' }] });
    expect(new Set(r.awards.map((a) => a.id)).size).toBe(2);
  });

  it('nas contas: o que falta comprar como previsão, na data do torneio; comprado sai', async () => {
    const db = cenario();
    const r = await call(db, 'dono', { action: 'award_save', ...T, award: { kind: 'trophy', place: '1', qty: 3, unit_cents: 4000, modality_id: 'm1' } });
    let l = await Partners.entradasDasContas(ctx(db), 'tournament_t1');
    expect(l).toEqual([expect.objectContaining({ id: `award:${r.award.id}`, kind: 'expense', category: 'trophies', date: '2027-01-20', amount_cents: 12000, planned: true, auto: 'award_planned', modality_id: 'm1' })]);
    await call(db, 'dono', { action: 'award_save', ...T, award_id: r.award.id, award: { ...r.award, status: 'ready' } });
    l = await Partners.entradasDasContas(ctx(db), 'tournament_t1');
    expect(l).toEqual([]);
  });
});
