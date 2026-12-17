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
});
