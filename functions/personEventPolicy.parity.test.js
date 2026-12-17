/**
 * PARIDADE cliente × servidor do EVENTO DE PESSOA (docs/65 §2): os mesmos ids
 * gravados, os mesmos limites e a mesma normalização. Mexer num lado só
 * reprova — a tela aceitaria o que o servidor recusa (ou o contrário).
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import {
  PERSON_EVENT_LIMITS, PERSON_EVENT_ORGANIZER_TYPES, PERSON_EVENT_REPORT_REASONS, PERSON_EVENT_STATUS, PERSON_EVENT_VISIBILITY,
  isListedPersonEvent, isPersonEventOver, normalizePersonEventInput, personEventHasSeat,
} from '@/modules/events/domain/personEvent.js';
import { SCHEDULE_KINDS, SCHEDULE_LIMITS, normalizeSchedule } from '@/modules/events/domain/eventSchedule.js';

const require = createRequire(import.meta.url);
const s = require('./personEventPolicy.js');

describe('paridade do evento de pessoa', () => {
  it('os mesmos ids e limites', () => {
    expect([...s.STATUS]).toEqual([...PERSON_EVENT_STATUS]);
    expect([...s.VISIBILITY]).toEqual([...PERSON_EVENT_VISIBILITY]);
    expect([...s.ORGANIZER_TYPES]).toEqual([...PERSON_EVENT_ORGANIZER_TYPES]);
    expect([...s.REPORT_REASONS]).toEqual([...PERSON_EVENT_REPORT_REASONS]);
    expect({ ...s.LIMITS }).toEqual({ ...PERSON_EVENT_LIMITS });
  });

  it('as duas normalizações devolvem o mesmo', () => {
    const casos = [
      [{ title: '  Festa  ', starts_ms: 10, ends_ms: 20, state: 'rs', capacity: '12', page: { color: '#AABBCC' } }, {}],
      [{ title: 'ab', starts_ms: 10 }, {}],
      [{ title: 'Festa', starts_ms: 20, ends_ms: 10 }, {}],
      [{ title: 'Festa' }, {}],
      [{ capacity: 99999, visibility: 'outro', page: { color: 'azul', show_people: false } }, { partial: true }],
      [{ description: 'x'.repeat(6000) }, { partial: true }],
      [{}, { partial: true }],
    ];
    casos.forEach(([raw, op]) => expect(normalizePersonEventInput(raw, op)).toEqual(s.normalizeEventInput(raw, op)));
  });

  it('lista, fim e vagas com a mesma conta', () => {
    const eventos = [
      { status: 'published', visibility: 'public', starts_ms: 100, capacity: 2, going_count: 1 },
      { status: 'published', visibility: 'invite', starts_ms: 100, ends_ms: 500, capacity: 1, going_count: 1 },
      { status: 'draft', starts_ms: 100 },
      { status: 'published', hidden: true, starts_ms: 100 },
    ];
    eventos.forEach((ev) => {
      expect(isListedPersonEvent(ev)).toBe(s.isListed(ev));
      expect(personEventHasSeat(ev)).toBe(s.hasSeat(ev));
      [0, 400, 100 + s.DIA + 1].forEach((now) => expect(isPersonEventOver(ev, now)).toBe(s.isOver(ev, now)));
    });
  });

  it('a programação com a mesma conta (tipos, limites, normalização)', () => {
    expect([...s.SCHEDULE_KINDS]).toEqual([...SCHEDULE_KINDS]);
    expect({ ...s.SCHEDULE_LIMITS }).toEqual({ ...SCHEDULE_LIMITS });
    const casos = [
      [{ id: 'x1', kind: 'clinic', title: ' Clínica  de saque ', starts_ms: 50, ends_ms: 80, place: 'Quadra 1', public: false }, { kind: 'outro', kind_label: 'Sorteio', title: 'Brindes', starts_ms: 10 }],
      [{ id: 'dup', title: 'A1', starts_ms: 5 }, { id: 'dup', title: 'A2', starts_ms: 5 }, { id: 'a1', title: 'A3', starts_ms: 1 }],
      [{ title: 'x', starts_ms: 1 }],
      [{ title: 'Festa', starts_ms: 20, ends_ms: 10 }],
      [{ title: 'Festa' }],
      Array.from({ length: 41 }, (_, i) => ({ title: `A${i}`, starts_ms: i + 1 })),
      'nada',
    ];
    casos.forEach((c) => expect(normalizeSchedule(c)).toEqual(s.normalizeSchedule(c)));
    const r = s.normalizeSchedule(casos[1]).value;
    expect(new Set(r.map((a) => a.id)).size).toBe(3);
    expect(s.publicSchedule(s.normalizeSchedule(casos[0]).value).map((a) => a.title)).toEqual(['Brindes']);
  });
});
