import { describe, it, expect } from 'vitest';
import { buildDataExport, dataExportFilename } from './dataExport.js';

describe('buildDataExport', () => {
  it('monta o pacote com contagens e metadados', () => {
    const out = buildDataExport({
      uid: 'u1',
      profile: { id: 'u1', platform_name: 'Ana', city: 'Floripa' },
      registrations: [{ id: 'r1' }, { id: 'r2' }],
      bookings: [{ id: 'b1' }],
      lessons: [],
    });
    expect(out.schema).toBe('picklerush.data-export.v1');
    expect(out.user_id).toBe('u1');
    expect(out.profile.platform_name).toBe('Ana');
    expect(out.profile.id).toBeUndefined(); // id removido do perfil
    expect(out.counts).toEqual({ registrations: 2, bookings: 1, lessons: 0 });
  });

  it('converte Timestamps (toDate) para ISO', () => {
    const ts = { toDate: () => new Date('2026-08-01T10:00:00Z') };
    const out = buildDataExport({ uid: 'u1', profile: {}, registrations: [{ id: 'r', created_at: ts }] });
    expect(out.registrations[0].created_at).toBe('2026-08-01T10:00:00.000Z');
  });

  it('tolera entradas ausentes', () => {
    const out = buildDataExport({});
    expect(out.counts).toEqual({ registrations: 0, bookings: 0, lessons: 0 });
  });
});

describe('buildDataExport — treino, metas e o que ficou de fora', () => {
  const ts = { toDate: () => new Date('2026-10-01T12:00:00Z') };

  it('sem treino nem metas, o pacote é o de sempre', () => {
    const out = buildDataExport({ uid: 'u1' });
    expect(out).not.toHaveProperty('training');
    expect(out).not.toHaveProperty('goals');
    expect(out.incomplete).toEqual([]);
  });

  it('⭐ inclui o treino com as contagens, e converte datas em qualquer profundidade', () => {
    const out = buildDataExport({
      uid: 'u1',
      goals: [{ id: 'g1', created_at: ts }],
      training: {
        items: [{ id: 'i1', media: [{ path: 'treino/u1/a.webp', added_at: ts }] }],
        sessions: [{ id: 's1', comments: [{ id: 'c1', created_at: ts }] }],
        plans: [{ id: 'p1' }],
        meta: { routine: { days: [1] }, updated_at: ts },
        shares: { sent: [{ id: 'e1' }], received: [{ id: 'e2' }, { id: 'e3' }] },
        questions: [{ id: 'q1', messages: [{ id: 'm1' }] }],
        reports: [{ id: 'r1' }],
        media_paths: ['treino/u1/a.webp', null],
      },
    });
    expect(out.goals[0].created_at).toBe('2026-10-01T12:00:00.000Z');
    expect(out.training.items[0].media[0].added_at).toBe('2026-10-01T12:00:00.000Z');
    expect(out.training.sessions[0].comments[0].created_at).toBe('2026-10-01T12:00:00.000Z');
    expect(out.training.meta.updated_at).toBe('2026-10-01T12:00:00.000Z');
    expect(out.training.media_paths).toEqual(['treino/u1/a.webp']);
    expect(out.training.not_included[0]).toMatch(/diário dos seus alunos/);
    expect(out.training.counts).toEqual({
      items: 1, sessions: 1, plans: 1, shares_sent: 1, shares_received: 2, questions: 1, reports: 1, media: 1,
    });
  });

  it('⭐ o que falhou vai escrito, sem repetir', () => {
    const out = buildDataExport({ uid: 'u1', incomplete: ['Diário de treino', 'Diário de treino', '', 'Reservas de quadra'] });
    expect(out.incomplete).toEqual(['Diário de treino', 'Reservas de quadra']);
  });

  it('treino vazio vem com listas vazias, não ausente', () => {
    const out = buildDataExport({ uid: 'u1', training: {} });
    expect(out.training.meta).toBeNull();
    expect(out.training.shares).toEqual({ sent: [], received: [] });
    expect(out.training.counts.items).toBe(0);
  });
});

describe('dataExportFilename', () => {
  it('normaliza o nome e inclui a data', () => {
    const fn = dataExportFilename('Ana Clára');
    expect(fn).toMatch(/^picklerush-ana-clara-\d{4}-\d{2}-\d{2}\.json$/);
  });
});

describe('exportação: o Mercado', () => {
  it('entra só quando coletado, com as contagens', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('market');
    const out = buildDataExport({
      uid: 'u1',
      market: { orders: [{ id: 'o1', created_at: { toDate: () => new Date('2026-10-01T12:00:00Z') } }], selling: [{ seller: { id: 'athlete_u1' }, listings: [] }], media_paths: ['mercado/u1/a.webp', 3] },
    });
    expect(out.market.orders[0].created_at).toBe('2026-10-01T12:00:00.000Z');
    expect(out.market.media_paths).toEqual(['mercado/u1/a.webp']);
    expect(out.market.counts).toMatchObject({ orders: 1, selling_as: 1, media: 1, offers: 0 });
  });
});

describe('exportação: as associações em clubes', () => {
  it('entra só quando coletada, com as datas em ISO e a contagem de clubes', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('club_associations');
    const out = buildDataExport({
      uid: 'u1',
      clubAssociations: { clubs: [{ club_id: 'c1', club_name: 'Clube Um', aff: { id: 'u1', status: 'active', created_at: { toDate: () => new Date('2026-10-01T12:00:00Z') } }, charges: [] }] },
    });
    expect(out.club_associations.clubs[0].aff.created_at).toBe('2026-10-01T12:00:00.000Z');
    expect(out.club_associations.counts).toEqual({ clubs: 1 });
    expect(out.club_associations.not_included.join(' ')).toContain('voto');
  });

  it('coletada e vazia vem com lista vazia, não ausente', () => {
    expect(buildDataExport({ uid: 'u1', clubAssociations: { clubs: [] } }).club_associations).toMatchObject({ clubs: [], counts: { clubs: 0 } });
  });
});

describe('exportação: e-mails e mensagens enviados', () => {
  it('entra só quando coletado', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('messages');
    const out = buildDataExport({ uid: 'u1', messages: [{ id: 'n1_email', channel: 'email', to: 'a***@b.com' }] });
    expect(out.messages).toEqual([{ id: 'n1_email', channel: 'email', to: 'a***@b.com' }]);
  });
});

describe('exportação: Ligas', () => {
  it('entra só quando coletada, com as ligas e as inscrições', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('leagues');
    const leagues = [{ id: 'l1', name: 'Liga de Verão', organizes: false, entries: [{ id: 'e1', division_id: 'd1', players: [{ uid: 'u1', name: 'Ana' }] }] }];
    expect(buildDataExport({ uid: 'u1', leagues }).leagues).toEqual(leagues);
  });
});

describe('exportação: pagamentos de evento', () => {
  it('entra só quando coletada, com as participações que a pessoa paga', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('event_finance');
    const dues = [{ id: 'game_day_g1__u1', target_key: 'game_day_g1', amount_cents: 5000, paid_cents: 5000, status: 'paid', payments: [] }];
    expect(buildDataExport({ uid: 'u1', eventFinance: dues }).event_finance).toEqual(dues);
  });
});

describe('exportação: Carreira', () => {
  it('entra só quando coletada, com os torneios de fora e as fotos', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('career');
    const out = buildDataExport({ uid: 'u1', career: { events: [{ id: 'u1_a', name: 'Open' }], photos: ['carreira/u1/a.webp'] } });
    expect(out.career.events).toEqual([{ id: 'u1_a', name: 'Open' }]);
    expect(out.career.photos).toEqual(['carreira/u1/a.webp']);
    expect(out.career.counts).toMatchObject({ events: 1, photos: 1 });
    const zero = { events: 0, partners: 0, partner_reports: 0, partner_invites: 0, public: 0, ranks: 0, photos: 0 };
    expect(buildDataExport({ uid: 'u1', career: {} }).career.counts).toEqual(zero);
  });

  it('⭐ leva TUDO o que o serviço coleta: dupla, denúncias que fez, convites, vitrine e ranking', () => {
    const career = {
      events: [{ id: 'u1_a' }],
      partners: [{ id: 'u1_a__u2', feedback: { text: 'boa' } }],
      partnerReports: [{ id: 'u1_a__u2__owner', reporter_uid: 'u1', reason: 'ofensa' }],
      partnerInvites: [{ id: 'hash', owner_uid: 'u1' }],
      public: [{ id: 'u1_u1_a', name: 'Open' }],
      ranks: [{ id: 'u1_r', position: 12 }],
      photos: ['carreira/u1/a.webp'],
    };
    const out = buildDataExport({ uid: 'u1', career }).career;
    expect(out.partners).toEqual(career.partners);
    expect(out.partner_reports).toEqual(career.partnerReports);
    expect(out.partner_invites).toEqual(career.partnerInvites);
    expect(out.public).toEqual(career.public);
    expect(out.ranks).toEqual(career.ranks);
    expect(Object.values(out.counts)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    // Dito no arquivo: o que é denúncia SOBRE a pessoa não sai.
    expect(out.not_included.join(' ')).toMatch(/sobre você/);
  });
});

describe('exportação: gamificação', () => {
  it('⭐ entra só quando coletada, com as datas em ISO e o que não foi exportado de propósito', () => {
    expect(buildDataExport({ uid: 'u1' })).not.toHaveProperty('gamification');
    const ts = { toDate: () => new Date('2026-11-01T12:00:00Z') };
    const out = buildDataExport({ uid: 'u1', gamification: { xp_grants: [{ id: 'g', xp: 500, serverAt: ts }], reputation: null } });
    expect(out.gamification.xp_grants).toEqual([{ id: 'g', xp: 500, serverAt: '2026-11-01T12:00:00.000Z' }]);
    expect(out.gamification.reputation).toBeNull();
    expect(out.gamification.not_included.length).toBeGreaterThan(0);
  });
});
