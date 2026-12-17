import { describe, it, expect } from 'vitest';
import {
  eventDueGuests, eventGuestCompanions, eventPlayerPool, pickEventTournament, eventTournamentLinks, eventTelaoScreens, eventTelaoPlaylist,
} from './eventGames.js';
import { attendCategories, attendTotals, categoryOf, companionHosts, companionPlays, ownSeatUids, seatSummary, selfEntry } from './seats.js';

describe('participantes do evento para as modalidades', () => {
  it('convidados e quem respondeu numa data, um por conta, quem confirmou primeiro', () => {
    const pool = eventPlayerPool({
      invites: [
        { user_id: 'ana', user_name: 'Ana', status: 'invited' },
        { user_id: 'bia', user_name: 'Bia', status: 'going', user_photo: 'https://x/b.png' },
        { user_id: 'caio', user_name: 'Caio', status: 'not_going' },
      ],
      rsvps: [
        { user_id: 'ana', user_name: 'Ana', status: 'going' },
        { user_id: 'duda', user_name: 'Duda', status: 'maybe' },
        { user_id: 'eva', user_name: 'Eva', status: 'not_going' },
      ],
      athletes: [{ id: 'ana', display_name: 'Ana Souza', leveling_level: 'intermediario', competition_gender: 'female', city: 'POA', state: 'RS' }],
    });
    expect(pool.map((p) => [p.uid, p.status])).toEqual([['ana', 'going'], ['bia', 'going'], ['duda', 'maybe']]);
    expect(pool[0]).toMatchObject({ name: 'Ana Souza', leveling_level: 'intermediario', competition_gender: 'female', city: 'POA' });
    expect(pool[1].photo_url).toBe('https://x/b.png');
  });

  it('sem fontes, lista vazia', () => {
    expect(eventPlayerPool()).toEqual([]);
    expect(eventGuestCompanions()).toEqual([]);
  });

  it('acompanhantes: a conta que joga entra com o status de quem levou (a resposta dela vale); sem conta só na sugestão', () => {
    const invites = [
      { user_id: 'ana', user_name: 'Ana', status: 'going', party: [
        { id: 'c1', kind: 'adult', name: 'Bia', uid: 'bia' },
        { id: 'c2', kind: 'child', name: 'Lia' },
        { id: 'c3', kind: 'adult', name: 'Zé', plays: false },
        { id: 'c4', kind: 'adult', name: 'Caio', uid: 'caio' },
        { id: 'c5', kind: 'adult', name: 'Duda', uid: 'duda', plays: false },
      ] },
      { user_id: 'bia', user_name: 'Bia', status: 'invited' },
      { user_id: 'caio', user_name: 'Caio', status: 'not_going' },
      { user_id: 'eva', user_name: 'Eva', status: 'invited', party: [{ id: 'c1', kind: 'adult', name: 'Fred' }] },
    ];
    expect(eventPlayerPool({ invites }).map((p) => [p.uid, p.status])).toEqual([['ana', 'going'], ['bia', 'going'], ['eva', 'invited']]);
    expect(eventGuestCompanions(invites)).toEqual([
      { id: 'party_ana_c2', name: 'Lia', kind: 'child', plays: false, status: 'going', host_uid: 'ana', host_name: 'Ana' },
      { id: 'party_ana_c3', name: 'Zé', kind: 'adult', plays: false, status: 'going', host_uid: 'ana', host_name: 'Ana' },
    ]);
  });
});

describe('quem aparece só numa participação paga (docs/59 §6.1)', () => {
  const dues = [
    {
      id: 'd1', payer_name: 'Ana', status: 'open',
      lines: [{ cat: 'joga', plays: true, kind: 'adult', qty: 3 }, { cat: 'crianca', plays: false, kind: 'child', qty: 1 }],
      people: [{ id: 'p1', cat: 'joga', uid: 'ana', name: 'Ana' }, { id: 'p2', cat: 'joga', uid: 'bia', name: 'Bia' }, { id: 'p3', cat: 'joga', name: 'Léo' }, { id: 'p4', cat: 'crianca', name: 'Nina' }],
    },
    { id: 'd2', payer_name: 'Caio', status: 'cancelled', lines: [{ cat: 'joga', plays: true, qty: 1 }], people: [{ id: 'p1', cat: 'joga', uid: 'caio', name: 'Caio' }] },
  ];
  it('a conta que joga entra como quem vai; cancelada e quem disse "não vou" ficam fora', () => {
    const invites = [{ user_id: 'bia', user_name: 'Bia', status: 'not_going' }];
    const pool = eventPlayerPool({ invites, dues });
    expect(pool.map((p) => [p.uid, p.status])).toEqual([['ana', 'going']]);
  });
  it('sem conta entra como acompanhante, sem repetir quem já veio do convite', () => {
    expect(eventDueGuests(dues).map((g) => [g.id, g.name, g.kind, g.plays, g.host_name])).toEqual([
      ['due_d1_p3', 'Léo', 'adult', true, 'Ana'], ['due_d1_p4', 'Nina', 'child', false, 'Ana'],
    ]);
    expect(eventDueGuests(dues, [{ name: 'leo' }]).map((g) => g.name)).toEqual(['Nina']);
    expect(eventDueGuests()).toEqual([]);
  });
});

describe('acompanhantes na régua das vagas (cliente)', () => {
  it('quem joga, quem levou quem, e ninguém conta duas vezes', () => {
    expect([companionPlays({ kind: 'adult' }), companionPlays({ kind: 'child' }), companionPlays({ kind: 'child', plays: true })]).toEqual([true, false, true]);
    const lista = [
      { user_id: 'ana', uid: 'ana', user_name: 'Ana', status: 'going', queue_ms: 1, party: [{ uid: 'bia' }, { name: 'Lia' }] },
      { user_id: 'bia', uid: 'bia', status: 'going', queue_ms: 2, party: [] },
      { user_id: 'caio', uid: 'caio', status: 'maybe', party: [{ uid: 'davi' }] },
    ];
    expect([...ownSeatUids(lista)]).toEqual(['ana', 'bia']);
    expect(seatSummary(lista, 10)).toMatchObject({ taken: 3 });
    const hosts = companionHosts(lista);
    expect(hosts.get('bia').host.user_name).toBe('Ana');
    expect(hosts.has('davi')).toBe(false);
  });
});

describe('o torneio do evento', () => {
  const ev = { id: 'e1', club_id: 'c1' };
  it('só o do mesmo clube, o mais antigo, nunca arquivado', () => {
    const lista = [
      { id: 'b', club_event_id: 'e1', club_id: 'c1', created_at_ms: 20 },
      { id: 'a', club_event_id: 'e1', club_id: 'c1', created_at_ms: 10, archived: true },
      { id: 'x', club_event_id: 'e1', club_id: 'outro', created_at_ms: 1 },
      { id: 'c', club_event_id: 'e1', club_id: 'c1', created_at_ms: 30 },
    ];
    expect(pickEventTournament(lista, ev).id).toBe('b');
    expect(pickEventTournament([], ev)).toBeNull();
    expect(pickEventTournament(lista, null)).toBeNull();
  });

  it('os links levam ao evento (gestão na aba Jogos)', () => {
    expect(eventTournamentLinks({ origin: 'club_event', club_event_id: 'e1', club_id: 'c1' })).toEqual({
      manage: '/clubes/c1/eventos/e1/gerir?aba=jogos', page: '/clubes/c1/eventos/e1', telao: '/clubes/c1/eventos/e1/telao',
    });
    // Sem a origem gravada pelo servidor, não é torneio de evento de clube.
    expect(eventTournamentLinks({ club_event_id: 'e1', club_id: 'c1' })).toBeNull();
    expect(eventTournamentLinks({ club_id: 'c1' })).toBeNull();
    // Evento de pessoa (docs/65 §3): a gestão na aba Competições.
    expect(eventTournamentLinks({ event_id: 'p1', event_title: 'Festival' })).toEqual({
      manage: '/eventos/p1/gerir?aba=competicoes', page: '/eventos/p1', telao: null, title: 'Festival',
    });
  });
});

describe('eventTelaoPlaylist', () => {
  it('telas do torneio e, depois, só os dias de jogo de hoje', () => {
    const agora = new Date('2026-12-12T15:00:00').getTime();
    const { screens } = eventTelaoScreens({
      tournament: { id: 't1' },
      dates: [
        { id: 'd1', game_day_id: 'g1', date_time: '2026-12-05T09:00:00' },
        { id: 'd2', game_day_id: 'g2', date_time: '2026-12-12T09:00:00' },
      ],
      now: agora,
    });
    const lista = eventTelaoPlaylist({ tournamentSlides: [{ key: 'andamento:1', kind: 'andamento' }], screens, now: agora });
    expect(lista.map((s) => [s.key, s.kind])).toEqual([['andamento:1', 'andamento'], ['g:g2', 'dia_de_jogo']]);
    expect(lista[1].id).toBe('g2');
    expect(eventTelaoPlaylist()).toEqual([]);
  });

  it('a programação junta as modalidades e os dias de jogo de hoje, em ordem de início', () => {
    const agora = new Date('2026-12-12T09:00:00').getTime();
    const tarde = new Date('2026-12-12T14:00:00').getTime();
    const { screens } = eventTelaoScreens({
      dates: [{ id: 'd', game_day_id: 'g1', date_time: '2026-12-12T14:00:00', note: 'Play da tarde' }],
      now: agora,
    });
    const lista = eventTelaoPlaylist({
      tournamentSlides: [{ key: 'agenda', kind: 'agenda', rows: [] }, { key: 'proximos:1', kind: 'proximos' }],
      agendaRows: [{ key: 'm:a', name: 'Mista', startsAt: agora, courts: [1], status: 'andamento' }],
      screens,
      now: agora,
    });
    // a programação do torneio sozinho sai: a do evento a substitui
    expect(lista.map((s) => s.key)).toEqual(['proximos:1', 'g:g1', 'agenda']);
    expect(lista[2].rows.map((r) => [r.key, r.name, r.status])).toEqual([['m:a', 'Mista', 'andamento'], ['g:g1', 'Play da tarde', 'a_comecar']]);
    expect(lista[1].at).toBe(tarde);
    // uma parte só: sem programação
    expect(eventTelaoPlaylist({ screens, now: agora }).map((s) => s.key)).toEqual(['g:g1']);
  });
});

describe('eventTelaoScreens', () => {
  const agora = new Date('2026-12-12T15:00:00').getTime();
  const datas = [
    { id: 'd2', game_day_id: 'g2', date_time: '2026-12-12T09:00:00' },
    { id: 'd1', game_day_id: 'g1', date_time: '2026-12-05T09:00:00' },
    { id: 'd3', date_time: '2026-12-01T09:00:00' },
  ];
  it('torneio primeiro, dias de jogo por data, data simples fora, abre no dia de hoje', () => {
    const { screens, initial } = eventTelaoScreens({ tournament: { id: 't1' }, dates: datas, now: agora });
    expect(screens.map((x) => x.key)).toEqual(['t:t1', 'g:g1', 'g:g2']);
    expect(initial).toBe(2);
  });
  it('sem jogo hoje abre na primeira; sem nada, lista vazia', () => {
    expect(eventTelaoScreens({ tournament: { id: 't1' }, dates: datas, now: new Date('2026-12-20T10:00:00').getTime() }).initial).toBe(0);
    expect(eventTelaoScreens({}).screens).toEqual([]);
  });
});

describe('categoria da confirmação', () => {
  const cats = attendCategories([
    { id: 'a', name: 'Adulto', price_cents: 5000, kind: 'adult', plays: true },
    { id: 'n', name: 'Só churrasco', price_cents: 3000, kind: 'adult', plays: false },
    { id: 'k', name: 'Criança', price_cents: 0, kind: 'child', plays: false },
  ]);
  it('a escolhida vale; sem ela (ou se saiu), a equivalente pelo tipo e por quem joga', () => {
    expect(categoryOf({ cat: 'n' }, cats).id).toBe('n');
    expect(categoryOf({ cat: 'sumiu', kind: 'child' }, cats).id).toBe('k');
    expect(categoryOf({ kind: 'adult', plays: false }, cats).id).toBe('n');
    expect(categoryOf(selfEntry({ self_kind: 'adult' }), cats).id).toBe('a');
    expect(categoryOf({}, [])).toBeNull();
  });
  it('totais por categoria: só quem vai, e quem tem lugar próprio não conta duas vezes', () => {
    const invites = [
      { user_id: 'ana', status: 'going', self_cat: 'a', party: [{ cat: 'k', kind: 'child' }, { cat: 'a', kind: 'adult', uid: 'bia' }] },
      { user_id: 'bia', status: 'going', self_cat: 'n' },
      { user_id: 'caio', status: 'maybe', self_cat: 'a' },
      { user_id: 'davi', status: 'going' },
    ];
    expect(attendTotals(invites, cats)).toEqual([
      { id: 'a', name: 'Adulto', count: 2 }, { id: 'n', name: 'Só churrasco', count: 1 }, { id: 'k', name: 'Criança', count: 1 },
    ]);
    expect(attendTotals([], cats)).toEqual([]);
  });
  it('quem confirmou numa categoria que não joga entra na lista marcado como não joga', () => {
    const pool = eventPlayerPool({ invites: [
      { user_id: 'ana', user_name: 'Ana', status: 'going', self_plays: false },
      { user_id: 'bia', user_name: 'Bia', status: 'going' },
    ] });
    expect(pool.map((p) => [p.uid, p.plays])).toEqual([['ana', false], ['bia', true]]);
  });
});
