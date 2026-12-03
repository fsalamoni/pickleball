/**
 * O torneio do evento de clube no SERVIDOR (docs/59 §12): só quem organiza o
 * evento cria e abre; a equipe do torneio segue quem organiza o evento; o
 * torneio de outro clube nunca é "o do evento"; e a pontuação e o desempate
 * padrão são os do cliente (paridade).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { DEFAULT_SCORING_CONFIG, normalizeScoringConfig } from '@/modules/tournament/domain/scoring';
import { DEFAULT_TIEBREAK_ORDER } from '@/core/domain/tiebreak';
import { TOURNAMENT_STATUS, VISIBLE_TOURNAMENT_STATUSES } from '@/modules/tournament/domain/constants';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const G = require('./eventGames.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 3, 15, 0, 0);
const membro = (uid, role = 'member') => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });

function cenario({ flag = true, visibility = 'public' } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { event_games: flag, event_admins: true } },
    'clubs/c1': { name: 'Clube Um', city: 'Porto Alegre', state: 'RS' },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Copa do Clube', visibility, location: 'Quadras', starts_at: '2026-12-20T09:00' },
    ...membro('org'), ...membro('ana'), ...membro('bia'), ...membro('chefe', 'admin'),
    'users/fora': { full_name: 'Fora' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const chamar = (db, uid, data) => M.manage(ctx(db), { uid }, { id: 'ev1', ...data });
const doc = (db, p) => db.store.docs.get(p);
const equipe = (db, tid) => [...db.store.docs.entries()].filter(([p]) => p.startsWith(`tournament_admins/${tid}_`)).map(([, d]) => d.user_id).sort();

describe('torneio do evento', () => {
  it('quem organiza cria; o torneio nasce do evento, fechado, com a equipe do evento', async () => {
    const db = cenario();
    const r = await chamar(db, 'org', { action: 'games_tournament', create: true });
    const t = doc(db, `tournaments/${r.tournament_id}`);
    expect(t).toMatchObject({
      name: 'Copa do Clube', club_event_id: 'ev1', club_id: 'c1', club_name: 'Clube Um', city: 'Porto Alegre', state: 'RS',
      venue: 'Quadras', starts_at: '2026-12-20', status: 'registrations_closed', visibility: 'public', creator_uid: 'org', origin: 'club_event',
    });
    expect(equipe(db, r.tournament_id)).toEqual(['chefe', 'org']);
    expect(doc(db, `tournament_admins/${r.tournament_id}_org`).role).toBe('owner');
    // Chamar de novo devolve o MESMO torneio (não cria outro).
    expect((await chamar(db, 'chefe', { action: 'games_tournament', create: true })).tournament_id).toBe(r.tournament_id);
    expect([...db.store.docs.keys()].filter((p) => p.startsWith('tournaments/'))).toHaveLength(1);
  });

  it('evento privado ⇒ torneio privado (fora das listas e do ranking)', async () => {
    const db = cenario({ visibility: 'private' });
    const r = await chamar(db, 'org', { action: 'games_tournament', create: true });
    expect(doc(db, `tournaments/${r.tournament_id}`).visibility).toBe('private');
  });

  it('só quem organiza; criar exige a flag; sem create não cria', async () => {
    const db = cenario({ flag: false });
    await expect(chamar(db, 'ana', { action: 'games_tournament', create: true })).rejects.toThrow(/organiza/);
    await expect(chamar(db, 'fora', { action: 'games_tournament' })).rejects.toThrow();
    expect(await chamar(db, 'org', { action: 'games_tournament' })).toEqual({ ok: true, tournament_id: null });
    await expect(chamar(db, 'org', { action: 'games_tournament', create: true })).rejects.toThrow(/disponível/);
  });

  it('a equipe segue os administradores do evento; quem o torneio nomeou fica', async () => {
    const db = cenario();
    const { tournament_id: tid } = await chamar(db, 'org', { action: 'games_tournament', create: true });
    db.store.docs.set(`tournament_admins/${tid}_fora`, { tournament_id: tid, user_id: 'fora', role: 'admin' });
    await chamar(db, 'org', { action: 'admins_set', uids: ['ana'] });
    expect(equipe(db, tid)).toEqual(['ana', 'chefe', 'fora', 'org']);
    await chamar(db, 'org', { action: 'admins_set', uids: [] });
    expect(equipe(db, tid)).toEqual(['chefe', 'fora', 'org']);
  });

  it('torneio de OUTRO clube com o mesmo `club_event_id` não é o do evento', async () => {
    const db = cenario();
    db.store.docs.set('tournaments/intruso', { id: 'intruso', club_event_id: 'ev1', club_id: 'outro', creator_uid: 'fora', created_at_ms: 1 });
    const r = await chamar(db, 'org', { action: 'games_tournament', create: true });
    expect(r.tournament_id).not.toBe('intruso');
    expect(equipe(db, 'intruso')).toEqual([]);
  });
});

describe('paridade com o cliente', () => {
  it('pontuação e desempate padrão de um torneio novo', () => {
    expect(G.SCORING_PADRAO).toEqual(normalizeScoringConfig(DEFAULT_SCORING_CONFIG));
    expect(G.DESEMPATE_PADRAO).toEqual([...DEFAULT_TIEBREAK_ORDER]);
  });
  it('o status inicial é visível (não é rascunho) e existe no cliente', () => {
    expect(G.STATUS_INICIAL).toBe(TOURNAMENT_STATUS.REGISTRATIONS_CLOSED);
    expect(VISIBLE_TOURNAMENT_STATUSES).toContain(G.STATUS_INICIAL);
  });
});
