/**
 * Planejamento do evento no SERVIDOR (docs/61 §12.5): rascunho só de quem
 * organiza e com a flag; a pergunta do turno só quando ligada; cada um
 * responde por si e nunca vê a resposta dos outros; exclusão de conta tira a
 * pessoa. Paridade dos limites com a tela.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { PLANNER_DRAFT_LIMITS } from '../src/modules/planner/domain/draft.js';
import { ALL_TURNS } from '../src/modules/planner/domain/planner.js';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const P = require('./eventPlanner.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 9, 15, 0, 0);
const membro = (uid, role = 'member') => ({ [`club_members/c1_${uid}`]: { club_id: 'c1', user_id: uid, role }, [`users/${uid}`]: { full_name: uid.toUpperCase() } });

function cenario({ flag = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { format_planner: flag } },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Torneio interno', visibility: 'public' },
    ...membro('org'), ...membro('ana'), ...membro('bia'),
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const chamar = (db, uid, data) => M.manage(ctx(db), { uid }, { id: 'ev1', ...data });
const doc = (db) => db.store.docs.get('event_planner/club_event_ev1');

const rascunho = {
  turns: [{ id: 'manha', label: 'Manhã', start: '08:00', end: '12:00', courts: 4 }, { id: 'tarde', label: 'Tarde', start: '14:00', end: '18:00', courts: 3 }],
  pace: '11', custom_minutes: 20, priorities: ['max_games'], formats: ['americano'],
  overrides: { ana: { turn: 'manha', gender: 'female' } },
  extras: [{ id: 'sim-1', name: 'Zé', gender: 'male', turn: 'tarde' }],
};

describe('planejamento do evento', () => {
  it('limites e o turno do dia todo são os mesmos na tela e no servidor', () => {
    expect(PLANNER_DRAFT_LIMITS).toEqual({ ...P.LIMITS });
    expect(ALL_TURNS).toBe(P.ALL_TURNS);
  });

  it('rascunho: só quem organiza, e só com a flag', async () => {
    await expect(chamar(cenario(), 'ana', { action: 'planner_get' })).rejects.toThrow(/organiza/);
    await expect(chamar(cenario({ flag: false }), 'org', { action: 'planner_get' })).rejects.toThrow(/disponível/);
    expect(await chamar(cenario(), 'org', { action: 'planner_get' })).toMatchObject({ ok: true, draft: null, ask_turn: false, answers: {} });
  });

  it('guarda o rascunho limpo e o devolve', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'planner_save', draft: { ...rascunho, overrides: { ...rascunho.overrides, 'x/y': { turn: 'manha' }, bia: { turn: 'noite' } } }, ask_turn: true });
    const r = await chamar(db, 'org', { action: 'planner_get' });
    expect(r.draft.turns.map((x) => x.id)).toEqual(['manha', 'tarde']);
    // uid inválido sai; turno que não existe não é guardado.
    expect(r.draft.overrides).toEqual({ ana: { turn: 'manha', gender: 'female' } });
    expect(r.draft.extras[0]).toMatchObject({ name: 'Zé', turn: 'tarde', include: true });
    expect(r.ask_turn).toBe(true);
    expect(doc(db).person_uids).toEqual(['ana']);
  });

  it('guarda o esporte e o jogo de simples do planejamento (docs/62 §5K); id estranho não entra', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'planner_save', draft: { ...rascunho, sport: 'tennis', singles: true } });
    expect((await chamar(db, 'org', { action: 'planner_get' })).draft).toMatchObject({ sport: 'tennis', singles: true });
    await chamar(db, 'org', { action: 'planner_save', draft: { ...rascunho, sport: 'a b/c', singles: 'sim' } });
    const r = await chamar(db, 'org', { action: 'planner_get' });
    expect(r.draft.sport).toBeUndefined();
    expect(r.draft.singles).toBeUndefined();
  });

  it('a pergunta do turno: desligada, quem participa não vê nada nem responde', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'planner_save', draft: rascunho, ask_turn: false });
    expect(await chamar(db, 'ana', { action: 'planner_turns' })).toMatchObject({ ask: false, turns: [] });
    await expect(chamar(db, 'ana', { action: 'planner_turn_set', turn: 'manha' })).rejects.toThrow(/perguntando/);
  });

  it('ligada: cada um responde por si, vê só a própria resposta, e quem organiza vê todas', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'planner_save', draft: rascunho, ask_turn: true });
    await expect(chamar(db, 'ana', { action: 'planner_turn_set', turn: 'noite' })).rejects.toThrow(/inválido/);
    await chamar(db, 'ana', { action: 'planner_turn_set', turn: 'tarde' });
    await chamar(db, 'bia', { action: 'planner_turn_set', turn: ALL_TURNS });
    const ana = await chamar(db, 'ana', { action: 'planner_turns' });
    expect(ana).toMatchObject({ ask: true, mine: 'tarde' });
    expect(ana.turns.map((x) => x.label)).toEqual(['Manhã', 'Tarde']);
    expect(ana.answers).toBeUndefined();
    expect((await chamar(db, 'org', { action: 'planner_get' })).answers).toEqual({ ana: 'tarde', bia: ALL_TURNS });
    // Salvar de novo o rascunho não apaga as respostas.
    await chamar(db, 'org', { action: 'planner_save', draft: rascunho, ask_turn: true });
    expect((await chamar(db, 'org', { action: 'planner_get' })).answers).toEqual({ ana: 'tarde', bia: ALL_TURNS });
    expect(doc(db).person_uids.sort()).toEqual(['ana', 'bia']);
  });

  it('quem não participa não responde', async () => {
    const db = cenario();
    db.store.docs.set('club_events/ev1', { club_id: 'c1', created_by: 'org', title: 'Privado', visibility: 'private' });
    await chamar(db, 'org', { action: 'planner_save', draft: rascunho, ask_turn: true });
    await expect(M.manage(ctx(db), { uid: 'zed' }, { id: 'ev1', action: 'planner_turn_set', turn: 'manha' })).rejects.toThrow(/participa/);
  });

  it('exclusão de conta tira a marca e a resposta da pessoa', async () => {
    const db = cenario();
    await chamar(db, 'org', { action: 'planner_save', draft: rascunho, ask_turn: true });
    await chamar(db, 'ana', { action: 'planner_turn_set', turn: 'tarde' });
    const p = P.patchPlanner(doc(db), 'ana');
    expect(p.answers).toEqual({});
    expect(p.draft.overrides).toEqual({});
    expect(p.person_uids).toEqual([]);
    expect(P.patchPlanner(doc(db), 'zed')).toBeNull();
  });
});
