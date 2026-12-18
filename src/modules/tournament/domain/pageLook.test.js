import { describe, it, expect } from 'vitest';
import { Timestamp } from 'firebase/firestore';
import { modalityTone, tournamentMilestones, LEVEL_TONE, choiceKind, chosenTotalCents } from './pageLook';

describe('choiceKind — as pílulas de tipo', () => {
  it('simples, duplas, mistas e equipes', () => {
    expect(choiceKind({ format: 'singles' })).toBe('simples');
    expect(choiceKind({ format: 'doubles', gender_category: 'male' })).toBe('duplas');
    expect(choiceKind({ format: 'doubles', gender_category: 'mixed' })).toBe('mistas');
    expect(choiceKind({ format: 'doubles', team_config: { size: 4 } })).toBe('equipes');
  });
});

describe('chosenTotalCents — o total da barra', () => {
  const sacola = { mode: 'count', tiers: [6000, 4000], modality_kinds: { c: 'own' } };
  it('na contagem, cada escolha entra no degrau seguinte', () => {
    expect(chosenTotalCents(sacola, [{ id: 'a' }, { id: 'b' }])).toBe(10000);
    expect(chosenTotalCents(sacola, [{ id: 'a' }], 1)).toBe(4000);
  });
  it('fora da contagem vale o valor da modalidade; sem sacola, a soma', () => {
    expect(chosenTotalCents(sacola, [{ id: 'c', entry_fee_cents: 2500 }])).toBe(2500);
    expect(chosenTotalCents(null, [{ id: 'a', entry_fee_cents: 3000 }, { id: 'b' }])).toBe(3000);
  });
});

describe('modalityTone — a cor da modalidade pela categoria', () => {
  it('as faixas oficiais e os nomes antigos', () => {
    expect(modalityTone({ skill_level: '2.000-2.999' })).toBe(LEVEL_TONE.BEGINNER);
    expect(modalityTone({ skill_level: '3.000-3.499' })).toBe(LEVEL_TONE.INTERMEDIATE);
    expect(modalityTone({ skill_level: '3.500-3.999' })).toBe(LEVEL_TONE.INTERMEDIATE);
    expect(modalityTone({ skill_level: 'advanced' })).toBe(LEVEL_TONE.ADVANCED);
    expect(modalityTone({ skill_level: '4.500+' })).toBe(LEVEL_TONE.PRO);
    expect(modalityTone({ skill_level: 'elite' })).toBe(LEVEL_TONE.PRO);
    expect(modalityTone({ skill_level: 'open' })).toBe(LEVEL_TONE.OPEN);
  });

  it('a categoria própria pelo nome, inclusive só com números', () => {
    expect(modalityTone({ skill_level: 'other', level_label: 'Intermediário B' })).toBe(LEVEL_TONE.INTERMEDIATE);
    expect(modalityTone({ skill_level: 'other', level_label: '4.0 a 4.5' })).toBe(LEVEL_TONE.ADVANCED);
    expect(modalityTone({ skill_level: 'other', level_label: 'Sub-15 Kids' })).toBeNull();
  });

  it('sem categoria ou de outro esporte: neutra', () => {
    expect(modalityTone({})).toBeNull();
    expect(modalityTone(null)).toBeNull();
    expect(modalityTone({ skill_level: 'advanced', sport: 'tennis' })).toBeNull();
  });
});

describe('tournamentMilestones — as datas do torneio em ordem', () => {
  const dia = (s, h = 12) => new Date(`${s}T${String(h).padStart(2, '0')}:00:00`).getTime();
  const torneio = {
    status: 'registrations_open',
    registration_opens_ms: dia('2027-01-05', 9),
    registration_closes_ms: dia('2027-02-10', 18),
    payment_deadline_ms: dia('2027-02-12', 18),
    starts_at: '2027-02-20',
    ends_at: '2027-02-22',
  };

  it('ordena e marca o que passou, o próximo e o resto', () => {
    const m = tournamentMilestones(torneio, dia('2027-01-20'));
    expect(m.map((x) => x.key)).toEqual(['opens', 'closes', 'payment', 'play']);
    expect(m.map((x) => x.state)).toEqual(['done', 'next', 'later', 'later']);
  });

  it('durante os dias de jogo: "now" até o fim do último dia', () => {
    expect(tournamentMilestones(torneio, dia('2027-02-20', 8)).at(-1).state).toBe('now');
    expect(tournamentMilestones(torneio, dia('2027-02-22', 23)).at(-1).state).toBe('now');
    expect(tournamentMilestones(torneio, dia('2027-02-23', 1)).at(-1).state).toBe('done');
  });

  it('lê Timestamp do banco e o prazo antigo só com o dia', () => {
    const m = tournamentMilestones({
      registration_opens_ms: Timestamp.fromMillis(dia('2027-01-05', 9)),
      registration_deadline: '2027-02-10',
      starts_at: '2027-02-20',
    }, dia('2027-02-10', 22));
    expect(m.map((x) => x.key)).toEqual(['opens', 'closes', 'play']);
    expect(m[1].state).toBe('next'); // o dia 10 ainda não acabou
  });

  it('com uma data só, ou cancelado, não há linha do tempo', () => {
    expect(tournamentMilestones({ starts_at: '2027-02-20' })).toEqual([]);
    expect(tournamentMilestones({ ...torneio, status: 'cancelled' })).toEqual([]);
    expect(tournamentMilestones(null)).toEqual([]);
  });

  it('o pagamento igual ao encerramento não se repete', () => {
    const m = tournamentMilestones({ ...torneio, payment_deadline_ms: torneio.registration_closes_ms }, 0);
    expect(m.map((x) => x.key)).toEqual(['opens', 'closes', 'play']);
  });
});
