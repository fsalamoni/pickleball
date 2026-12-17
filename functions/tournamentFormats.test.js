/**
 * PADRÕES DE FORMATO no servidor (docs/26 §21): a régua é a mesma da tela
 * (paridade) e o gatilho troca as fases da modalidade conforme o número de
 * inscrições ativas, só até o sorteio.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import {
  FACTORY_PATTERNS, buildFormatRule, followPatch, normalizePattern, MINIMUM_ACTION,
} from '@/modules/tournament/domain/formatPatterns.js';
import { ACTIVE_REGISTRATION_STATUSES } from '@/modules/tournament/domain/checkin.js';
import { TOURNAMENT_STAGE_TYPE as T, PHASE_DIVISION_MODE } from '@/modules/tournament/domain/constants.js';

const require = createRequire(import.meta.url);
const S = require('./tournamentFormatsPolicy.js');
const G = require('./tournamentFormats.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const rr = { type: T.ROUND_ROBIN, division_mode: PHASE_DIVISION_MODE.SINGLE };
const grupos = [{ type: T.GROUPS, division_mode: PHASE_DIVISION_MODE.GROUP_COUNT, group_count: 2 }, { type: T.KNOCKOUT }];
const MEU = normalizePattern({
  id: 'x', name: 'Meu', minimum: { count: 4, action: MINIMUM_ACTION.MERGE },
  bands: [{ from: 4, to: 5, stages: [rr], match_duration_minutes: 25 }, { from: 6, to: 8, stages: grupos }],
});
// A fotografia como volta do Firestore: JSON puro.
const foto = (p) => JSON.parse(JSON.stringify(buildFormatRule({ origin: 'tournament', pattern: p })));

describe('paridade cliente × servidor', () => {
  it('as mesmas situações contam como inscrição ativa', () => {
    expect([...S.ATIVAS].sort()).toEqual([...ACTIVE_REGISTRATION_STATUSES].sort());
  });

  it('o mesmo ajuste para todo número de inscritos e todo formato de partida', () => {
    [MEU, ...FACTORY_PATTERNS].forEach((p) => {
      const regra = foto(p);
      const partidas = [[], [rr], ...p.bands.map((b) => b.stages)];
      for (let n = 0; n <= 40; n += 1) {
        partidas.forEach((stages) => {
          const m = { format_rule: regra, stages, match_duration_minutes: 20 };
          expect(S.ajusteDoPadrao(m, n)).toEqual(followPatch(m, n));
        });
      }
    });
  });
});

describe('o gatilho da inscrição', () => {
  const ctx = (db) => ({ db, FieldValue: FakeFieldValue });
  const semente = (extra = {}) => ({
    'tournament_modalities/m1': { tournament_id: 't1', format_rule: foto(MEU), stages: MEU.bands[0].stages, match_duration_minutes: 25 },
    ...Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`tournament_registrations/r${i}`, { modality_id: 'm1', status: i < 5 ? 'confirmed' : 'pending_payment' }])),
    ...extra,
  });

  it('a sexta inscrição confirmada leva a modalidade para a faixa de grupos', async () => {
    const db = createFakeDb(semente());
    await G.onRegistrationWritten(ctx(db), null, { modality_id: 'm1', status: 'confirmed' });
    expect(db.store.docs.get('tournament_modalities/m1').stages).toEqual(MEU.bands[0].stages);
    db.store.docs.get('tournament_registrations/r5').status = 'confirmed';
    await G.onRegistrationWritten(ctx(db), { modality_id: 'm1', status: 'pending_payment' }, { modality_id: 'm1', status: 'confirmed' });
    const m = db.store.docs.get('tournament_modalities/m1');
    expect(m.stages).toEqual(MEU.bands[1].stages);
    expect(m.format_rule.applied_count).toBe(6);
  });

  it('depois do sorteio nada muda', async () => {
    const db = createFakeDb(semente({ 'tournament_registrations/r5': { modality_id: 'm1', status: 'confirmed' }, 'tournament_matches/j1': { modality_id: 'm1' } }));
    await G.seguirPadrao(ctx(db), 'm1');
    expect(db.store.docs.get('tournament_modalities/m1').stages).toEqual(MEU.bands[0].stages);
  });

  it('modalidade sem padrão e mudança que não muda a contagem: nada', async () => {
    const db = createFakeDb({ 'tournament_modalities/m2': { stages: [rr] } });
    expect(await G.seguirPadrao(ctx(db), 'm2')).toBeNull();
    const igual = { modality_id: 'm1', status: 'confirmed', player_a_name: 'A' };
    await G.onRegistrationWritten(ctx(db), igual, { ...igual, player_a_name: 'B' });
  });
});
