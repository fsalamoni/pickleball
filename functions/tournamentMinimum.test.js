/**
 * MÍNIMO DE INSCRITOS e JUNÇÃO no servidor (docs/26 §21, Parte 4): a régua é a
 * mesma da tela (paridade) e as ações juntam, desfazem, cancelam e reabrem só
 * o que devem, só para quem organiza e só com a flag ligada.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import * as C from '@/modules/tournament/domain/modalityMinimum.js';

const require = createRequire(import.meta.url);
const S = require('./tournamentMinimumPolicy.js');
const M = require('./tournamentMinimum.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

// Gerador determinístico (sem Math.random: o teste tem de repetir igual).
function sorteador(semente) {
  let s = semente;
  return (n) => { s = (s * 1103515245 + 12345) % 2147483648; return s % n; };
}
const um = (r, lista) => lista[r(lista.length)];

function cenario(semente) {
  const r = sorteador(semente);
  const qtd = 2 + r(6);
  const modalities = Array.from({ length: qtd }, (_, i) => {
    const m = {
      id: `m${i}`, name: `Mod ${i}`,
      gender_category: um(r, ['open', 'male', 'female', 'mixed', undefined]),
      age_category: um(r, ['open', '35plus', '50plus', 'u19', undefined]),
      format: um(r, ['singles', 'doubles']),
      max_entries: um(r, [null, -1, 4, 8, 16]),
    };
    if (r(3) > 0) {
      m.minimum_plan = {
        count: um(r, [undefined, 2, 3, 4, 6]),
        action: um(r, ['ask', 'cancel', 'merge', 'keep', 'x']),
        targets: r(2) ? [`m${r(qtd)}`, `m${r(qtd)}`] : [],
        only_if_target_below: r(2) === 0,
        respect_capacity: r(2) === 0,
        fallback: um(r, ['ask', 'cancel']),
        auto: r(2) === 0,
      };
    }
    if (r(4) === 0) m.format_rule = { snapshot: { minimum: { count: um(r, [2, 3, 5]), action: um(r, ['ask', 'merge', 'cancel']), auto: r(2) === 0 } } };
    if (r(8) === 0) m.closed = { kind: um(r, ['cancelled', 'merged']) };
    if (r(8) === 0) m.minimum_ack = { at_ms: 1 };
    return m;
  });
  const registrations = Array.from({ length: r(25) }, (_, i) => ({
    id: `r${i}`, modality_id: `m${r(qtd)}`,
    status: um(r, ['pending_payment', 'confirmed', 'checked_in', 'waitlist', 'cancelled', 'withdrawn']),
  }));
  const played = modalities.filter(() => r(6) === 0).map((m) => m.id);
  return { modalities, registrations, played };
}

describe('paridade cliente × servidor', () => {
  it('as constantes são as mesmas', () => {
    ['MINIMUM_PLAN_ACTION', 'MINIMUM_FALLBACK', 'CLOSED_KIND', 'MERGE_BLOCK', 'MINIMUM_REASON', 'MAX_MERGE_TARGETS'].forEach((k) => {
      expect(S[k]).toEqual(C[k]);
    });
  });

  it('o mesmo plano, os mesmos bloqueios e o mesmo mínimo em 400 torneios sorteados', () => {
    for (let s = 1; s <= 400; s += 1) {
      const c = cenario(s);
      expect(S.planMinimum(c)).toEqual(C.planMinimum(c));
      c.modalities.forEach((a) => {
        expect(S.effectiveMinimum(a)).toEqual(C.effectiveMinimum(a));
        c.modalities.forEach((b) => expect(S.mergeBlockers(a, b, c)).toEqual(C.mergeBlockers(a, b, c)));
      });
    }
  });
});

describe('as ações', () => {
  const ctx = (db) => ({ db, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (n) => n }, now: 1_000_000 });
  const ADMIN = { uid: 'org' };
  const semente = (extra = {}) => ({
    'platform_settings/global': { feature_flags: { tournament_format_patterns: true } },
    'tournaments/t1': { name: 'Copa', creator_uid: 'org', status: 'registrations_closed' },
    'tournament_modalities/fem': { tournament_id: 't1', name: '50+ Feminina', gender_category: 'female', age_category: '50plus', format: 'doubles', entry_fee_cents: 5000, minimum_plan: { count: 4, action: 'merge', targets: ['aberta'], auto: true } },
    'tournament_modalities/aberta': { tournament_id: 't1', name: 'Aberta', gender_category: 'open', age_category: 'open', format: 'doubles', entry_fee_cents: 8000 },
    'tournament_registrations/r1': { tournament_id: 't1', modality_id: 'fem', status: 'confirmed', player_a_user_id: 'ana', player_b_user_id: 'bia' },
    'tournament_registrations/r2': { tournament_id: 't1', modality_id: 'fem', status: 'pending_payment', player_a_user_id: 'cris' },
    'tournament_registrations/r3': { tournament_id: 't1', modality_id: 'fem', status: 'withdrawn', player_a_user_id: 'dani' },
    'tournament_registrations/r4': { tournament_id: 't1', modality_id: 'aberta', status: 'confirmed', player_a_user_id: 'edu' },
    ...extra,
  });
  const doc = (db, p) => db.store.docs.get(p);
  const avisos = (db) => [...db.store.docs.entries()].filter(([p]) => p.startsWith('notifications/')).map(([, d]) => d);

  it('juntar leva só as inscrições vivas, fecha a origem e guarda o registro; desfazer devolve tudo', async () => {
    const db = createFakeDb(semente());
    const r = await M.acao(ctx(db), ADMIN, { action: 'merge', tournamentId: 't1', from: 'fem', to: 'aberta' });
    expect(r.merged).toBe(2);
    expect(doc(db, 'tournament_registrations/r1')).toMatchObject({ modality_id: 'aberta', merged_from: 'fem', merged_fee_cents: 5000 });
    expect(doc(db, 'tournament_registrations/r3').modality_id).toBe('fem');
    expect(doc(db, 'tournament_modalities/fem').closed).toMatchObject({ kind: 'merged', into: 'aberta' });
    const log = doc(db, 'tournament_modalities/aberta').merge_log;
    expect(log).toHaveLength(1);
    expect(avisos(db).map((a) => a.user_id).sort()).toEqual(['ana', 'bia', 'cris']);

    await M.acao(ctx(db), ADMIN, { action: 'unmerge', tournamentId: 't1', to: 'aberta', logId: log[0].id });
    expect(doc(db, 'tournament_registrations/r1').modality_id).toBe('fem');
    expect(doc(db, 'tournament_registrations/r1').merged_fee_cents).toBeUndefined();
    expect(doc(db, 'tournament_modalities/fem').closed).toBeUndefined();
    expect(doc(db, 'tournament_modalities/aberta').merge_log[0].undone_at_ms).toBe(1_000_000);
    await expect(M.acao(ctx(db), ADMIN, { action: 'unmerge', tournamentId: 't1', to: 'aberta', logId: log[0].id })).rejects.toMatchObject({ code: 'not-found' });
  });

  it('com as inscrições abertas, não junta, não cancela nem mantém (o número ainda muda)', async () => {
    const aberto = { 'tournaments/t1': { name: 'Copa', creator_uid: 'org', status: 'registrations_open' } };
    for (const data of [
      { action: 'merge', from: 'fem', to: 'aberta' },
      { action: 'cancel', modalityId: 'fem' },
      { action: 'keep', modalityId: 'fem' },
      { action: 'apply_all' },
    ]) {
      const db = createFakeDb(semente(aberto));
      await expect(M.acao(ctx(db), ADMIN, { ...data, tournamentId: 't1' })).rejects.toMatchObject({ code: 'failed-precondition' });
      expect(doc(db, 'tournament_registrations/r1').modality_id).toBe('fem');
    }
    // Encerramento vencido entre uma passada do servidor e outra já vale como encerrado.
    const vencido = { 'tournaments/t1': { name: 'Copa', creator_uid: 'org', status: 'registrations_open', registration_closes_ms: 999_000 } };
    const db = createFakeDb(semente(vencido));
    await expect(M.acao(ctx(db), ADMIN, { action: 'merge', tournamentId: 't1', from: 'fem', to: 'aberta' })).resolves.toMatchObject({ merged: 2 });
  });

  it('não junta em destino que não aceita, nem desfaz depois que o destino tem jogo', async () => {
    const db = createFakeDb(semente({ 'tournament_modalities/masc': { tournament_id: 't1', name: 'Masc', gender_category: 'male', format: 'doubles' } }));
    await expect(M.acao(ctx(db), ADMIN, { action: 'merge', tournamentId: 't1', from: 'fem', to: 'masc' })).rejects.toMatchObject({ code: 'failed-precondition' });
    const { log_id: logId } = await M.acao(ctx(db), ADMIN, { action: 'merge', tournamentId: 't1', from: 'fem', to: 'aberta' });
    db.store.docs.set('tournament_matches/j1', { tournament_id: 't1', modality_id: 'aberta' });
    await expect(M.acao(ctx(db), ADMIN, { action: 'unmerge', tournamentId: 't1', to: 'aberta', logId })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('cancelar marca a origem do cancelamento e reabrir devolve a situação de antes', async () => {
    const db = createFakeDb(semente());
    await M.acao(ctx(db), ADMIN, { action: 'cancel', tournamentId: 't1', modalityId: 'fem', reason: 'Poucas duplas' });
    expect(doc(db, 'tournament_registrations/r2')).toMatchObject({ status: 'cancelled', cancel_origin: 'modality', cancelled_prev_status: 'pending_payment' });
    expect(doc(db, 'tournament_registrations/r3').status).toBe('withdrawn');
    expect(doc(db, 'tournament_modalities/fem').closed).toMatchObject({ kind: 'cancelled', reason: 'Poucas duplas' });
    await M.acao(ctx(db), ADMIN, { action: 'reopen', tournamentId: 't1', modalityId: 'fem' });
    expect(doc(db, 'tournament_registrations/r2').status).toBe('pending_payment');
    expect(doc(db, 'tournament_registrations/r1').status).toBe('confirmed');
    expect(doc(db, 'tournament_registrations/r1').cancel_origin).toBeUndefined();
    expect(doc(db, 'tournament_modalities/fem').closed).toBeUndefined();
  });

  it('com o torneio em andamento não reabre', async () => {
    const db = createFakeDb(semente());
    await M.acao(ctx(db), ADMIN, { action: 'cancel', tournamentId: 't1', modalityId: 'fem' });
    doc(db, 'tournaments/t1').status = 'in_progress';
    await expect(M.acao(ctx(db), ADMIN, { action: 'reopen', tournamentId: 't1', modalityId: 'fem' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('"manter assim" tira a modalidade do plano, e "voltar a perguntar" a devolve', async () => {
    const db = createFakeDb(semente());
    await M.acao(ctx(db), ADMIN, { action: 'keep', tournamentId: 't1', modalityId: 'fem' });
    expect(S.planMinimum(await M.carregar(ctx(db), 't1'))).toEqual([]);
    await M.acao(ctx(db), ADMIN, { action: 'keep', tournamentId: 't1', modalityId: 'fem', keep: false });
    expect(S.planMinimum(await M.carregar(ctx(db), 't1'))).toHaveLength(1);
  });

  it('no encerramento faz sozinho só o que o plano marcou e avisa quem organiza', async () => {
    const db = createFakeDb(semente({ 'tournament_modalities/sub': { tournament_id: 't1', name: 'Sub', format: 'doubles', minimum_plan: { count: 2, action: 'cancel' } } }));
    const feitos = await M.aoEncerrar(ctx(db), 't1');
    expect(feitos.map((f) => f.id)).toEqual(['fem']);
    expect(doc(db, 'tournament_modalities/sub').closed).toBeUndefined();
    const aviso = avisos(db).find((a) => a.user_id === 'org' && a.link === '/torneios/t1/gerenciar?secao=resumo');
    // Fez uma e a "Sub" (cancelar sem "fazer sozinho") espera a decisão.
    expect(aviso.message).toContain('1 modalidade(s) foram juntadas ou canceladas');
    expect(aviso.message).toContain('1 espera(m) a sua decisão');
  });

  it('no encerramento, sem nada automático, avisa o que espera decisão', async () => {
    const db = createFakeDb(semente());
    await M.acao(ctx(db), ADMIN, { action: 'keep', tournamentId: 't1', modalityId: 'fem' });
    db.store.docs.set('tournament_modalities/sub', { tournament_id: 't1', name: 'Sub', format: 'doubles', minimum_plan: { count: 2, action: 'ask' } });
    expect(await M.aoEncerrar(ctx(db), 't1')).toEqual([]);
    expect(avisos(db).find((a) => a.user_id === 'org').message).toContain('ficaram abaixo do mínimo');
  });

  it('aplicar tudo segue o plano inteiro, inclusive o que pede confirmação', async () => {
    const db = createFakeDb(semente({ 'tournament_modalities/sub': { tournament_id: 't1', name: 'Sub', format: 'doubles', minimum_plan: { count: 2, action: 'cancel' } } }));
    const { done } = await M.acao(ctx(db), ADMIN, { action: 'apply_all', tournamentId: 't1' });
    expect(done.map((f) => f.action).sort()).toEqual(['cancel', 'merge']);
  });

  it('quem não organiza, ação desconhecida e flag desligada são recusados', async () => {
    const db = createFakeDb(semente());
    await expect(M.acao(ctx(db), { uid: 'ana' }, { action: 'cancel', tournamentId: 't1', modalityId: 'fem' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(M.acao(ctx(db), ADMIN, { action: 'constructor', tournamentId: 't1' })).rejects.toMatchObject({ code: 'invalid-argument' });
    db.store.docs.set('tournament_admins/t1_ana', { tournament_id: 't1', user_id: 'ana' });
    await M.acao(ctx(db), { uid: 'ana' }, { action: 'keep', tournamentId: 't1', modalityId: 'fem' });
    db.store.docs.set('platform_settings/global', { feature_flags: {} });
    await expect(M.acao(ctx(db), ADMIN, { action: 'keep', tournamentId: 't1', modalityId: 'fem' })).rejects.toMatchObject({ code: 'failed-precondition' });
    expect(await M.aoEncerrar(ctx(db), 't1')).toEqual([]);
  });
});
