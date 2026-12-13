/**
 * Exclusão de cadastro — a PSEUDONIMIZAÇÃO, com as especificações reais.
 *
 * Cada campo aqui foi conferido no código que escreve a coleção. Os testes
 * protegem as armadilhas que um olhar rápido não vê:
 *
 *  1. ⭐ o rótulo "A / B" da inscrição é RECALCULADO (e o dos grupos também);
 *  2. ⭐ no jogo, `slot.id` é id de PARTICIPANTE, não uid — e o uid é gravado
 *     no lado, senão o ranking confunde dois "Atleta removido";
 *  3. ⭐ mensagem perde o CONTEÚDO e os anexos (o arquivo foi apagado);
 *  4. ⭐ a outra pessoa da dupla, da conversa, da reserva fica intacta.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  patchRegistration, patchGameSides, patchMessage, patchConversation, patchBooking,
  patchInternalTournament, patchPairRanking, consolidarOps, executeAccountDeletion,
  REMOVED_ATHLETE, REMOVED_USER, REMOVED_MESSAGE,
} = require('../functions/accountDeletion.js');
const {
  createFakeDb, createFakeAuth, createFakeBucket, FakeFieldValue,
} = require('../tests/fakes/fakeFirestore.cjs');

describe('patchRegistration', () => {
  const dupla = {
    player_a_user_id: 'x', player_a_name: 'Ana', player_a_photo: 'p', player_a_email: 'a@x.com', player_a_email_lc: 'a@x.com',
    player_b_user_id: 'y', player_b_name: 'Bia', label: 'Ana / Bia',
  };

  it('⭐ troca o lado da pessoa e RECALCULA o rótulo', () => {
    expect(patchRegistration(dupla, 'x')).toEqual({
      player_a_name: REMOVED_ATHLETE, player_a_photo: null, player_a_email: null, player_a_email_lc: null,
      label: `${REMOVED_ATHLETE} / Bia`,
    });
  });

  it('lado B também', () => {
    expect(patchRegistration(dupla, 'y').label).toBe(`Ana / ${REMOVED_ATHLETE}`);
  });

  it('individual: rótulo é o nome só', () => {
    const r = patchRegistration({ player_a_user_id: 'x', player_a_name: 'Ana', label: 'Ana' }, 'x');
    expect(r.label).toBe(REMOVED_ATHLETE);
  });

  it('⭐ time: troca o membro e NÃO mexe no rótulo (é o nome do time)', () => {
    const time = { members: [{ user_id: 'x', name: 'Ana', photo_url: 'p' }, { user_id: 'y', name: 'Bia' }], label: 'Os Craques' };
    const r = patchRegistration(time, 'x');
    expect(r.members[0]).toEqual({ user_id: 'x', name: REMOVED_ATHLETE, photo_url: null });
    expect(r.members[1].name).toBe('Bia');
    expect(r.label).toBeUndefined();
  });

  it('e-mails migrados saem da inscrição pública', () => {
    const r = patchRegistration({ player_a_user_id: 'x', player_a_name: 'Ana', migrated_from_emails: ['a@x.com'] }, 'x');
    expect(r.migrated_from_emails).toEqual([]);
  });

  it('inscrição de outra pessoa: nada', () => {
    expect(patchRegistration(dupla, 'z')).toBeNull();
  });
});

describe('patchGameSides — o id do lado NÃO é uid', () => {
  it('⭐ reconhece pelo id de participante e GRAVA o uid no lado', () => {
    const jogo = { side_a: [{ id: 'p1', name: 'Ana' }, { id: 'p2', name: 'Bia' }], side_b: [] };
    const r = patchGameSides(jogo, 'x', new Set(['p1']));
    expect(r.side_a[0]).toEqual({ id: 'p1', name: REMOVED_ATHLETE, user_id: 'x' });
    expect(r.side_a[1]).toEqual({ id: 'p2', name: 'Bia' });
  });

  it('reconhece pelo user_id e limpa a foto', () => {
    const r = patchGameSides({ side_b: [{ id: 'p9', user_id: 'x', name: 'Ana', photo_url: 'f' }] }, 'x');
    expect(r.side_b[0]).toEqual({ id: 'p9', user_id: 'x', name: REMOVED_ATHLETE, photo_url: null });
  });

  it('⭐ um participante com id igual a OUTRO uid não é confundido', () => {
    // `id` só vale como uid quando é igual ao uid de quem sai.
    expect(patchGameSides({ side_a: [{ id: 'y', name: 'Bia' }] }, 'x', new Set())).toBeNull();
  });
});

describe('mensagens e conversas', () => {
  it('⭐ a mensagem perde o conteúdo e os anexos', () => {
    const r = patchMessage({ sender_id: 'x', sender_name: 'Ana', sender_photo: 'f', text: 'oi', attachments: [{ url: 'u' }] }, 'x');
    expect(r).toEqual({ sender_name: REMOVED_USER, sender_photo: null, text: REMOVED_MESSAGE, attachments: [] });
  });

  it('mensagem de outra pessoa não muda', () => {
    expect(patchMessage({ sender_id: 'y', text: 'oi' }, 'x')).toBeNull();
  });

  it('a conversa troca o membro e a última mensagem, se for dele', () => {
    const conv = {
      members: [{ uid: 'x', name: 'Ana', photo_url: 'f' }, { uid: 'y', name: 'Bia' }],
      last_message: { sender_id: 'x', sender_name: 'Ana', text: 'tchau', has_attachments: true, at_ms: 1 },
    };
    const r = patchConversation(conv, 'x');
    expect(r.members).toEqual([{ uid: 'x', name: REMOVED_USER, photo_url: null }, { uid: 'y', name: 'Bia' }]);
    expect(r.last_message).toEqual({ sender_id: 'x', sender_name: REMOVED_USER, text: REMOVED_MESSAGE, has_attachments: false, at_ms: 1 });
  });
});

describe('patchBooking', () => {
  it('⭐ titular e participante (inclusive quem recusou); valor intacto', () => {
    const b = {
      athlete_id: 'x', athlete_name: 'Ana', athlete_photo: 'f', price: 80,
      participants: [{ athlete_id: 'x', name: 'Ana', photo: 'f', status: 'declined' }, { athlete_id: 'y', name: 'Bia' }],
    };
    const r = patchBooking(b, 'x');
    expect(r.athlete_name).toBe(REMOVED_ATHLETE);
    expect(r.athlete_photo).toBeNull();
    expect(r.participants[0]).toEqual({ athlete_id: 'x', name: REMOVED_ATHLETE, photo: null, status: 'declined' });
    expect(r.participants[1].name).toBe('Bia');
    expect(r.price).toBeUndefined();
  });

  it('reserva de professor (athlete_id nulo) não é tocada pelo titular', () => {
    expect(patchBooking({ athlete_id: null, athlete_name: 'Prof' }, 'x')).toBeNull();
  });
});

describe('torneio interno e ranking de dupla', () => {
  it('troca elenco e classificação final', () => {
    const r = patchInternalTournament({
      roster: [{ user_id: 'x', name: 'Ana', photo_url: 'f' }],
      final_standings: [{ user_id: 'x', name: 'Ana', position: 1 }],
    }, 'x');
    expect(r.roster[0].name).toBe(REMOVED_ATHLETE);
    expect(r.final_standings[0]).toEqual({ user_id: 'x', name: REMOVED_ATHLETE, position: 1 });
  });

  it('nomes e fotos em vetor PARALELO aos ids', () => {
    const r = patchPairRanking({ player_ids: ['y', 'x'], display_names: ['Bia', 'Ana'], photos: ['p', 'q'] }, 'x');
    expect(r.display_names).toEqual(['Bia', REMOVED_ATHLETE]);
    expect(r.photos).toEqual(['p', null]);
  });

  it('players[] do ranking de duplas', () => {
    const r = patchPairRanking({ player_ids: ['x', 'y'], players: [{ uid: 'x', name: 'Ana', photo: 'f' }, { uid: 'y', name: 'Bia' }] }, 'x');
    expect(r.players[0]).toEqual({ uid: 'x', name: REMOVED_ATHLETE, photo: null });
  });
});

describe('consolidarOps', () => {
  const ref = (path) => ({ path });

  it('junta trocas no mesmo documento', () => {
    const r = consolidarOps([
      { type: 'update', ref: ref('a/1'), data: { x: 1 } },
      { type: 'update', ref: ref('a/1'), data: { y: 2 } },
    ]);
    expect(r).toEqual([{ type: 'update', ref: ref('a/1'), data: { x: 1, y: 2 } }]);
  });

  it('⭐ não troca documento que também vai ser apagado (o lote falharia)', () => {
    const r = consolidarOps([
      { type: 'update', ref: ref('a/1'), data: { x: 1 } },
      { type: 'delete', ref: ref('a/1') },
      { type: 'delete', ref: ref('a/1') },
    ]);
    expect(r).toEqual([{ type: 'delete', ref: ref('a/1') }]);
  });
});

/* ======================================================= cascata inteira == */

describe('⭐ a cascata com as especificações REAIS', () => {
  const X = 'x';
  const seed = () => ({
    'users/x': { uid: X, full_name: 'Ana Teste', email: 'ana@example.com' },
    'athlete_profiles/x': { uid: X },
    // inscrição de dupla + contato privado + grupo que copia o rótulo
    'tournament_registrations/r1': {
      tournament_id: 't1', player_a_user_id: X, player_a_name: 'Ana Teste', player_a_email: 'ana@example.com',
      player_b_user_id: 'y', player_b_name: 'Bia Real', label: 'Ana Teste / Bia Real',
    },
    'tournament_registrations/r1/private/contact': { player_a_email: 'ana@example.com', player_a_email_lc: 'ana@example.com', player_b_email: 'bia@gmail.com' },
    'tournament_groups/g1': { tournament_id: 't1', entrants: [{ id: 'r1', label: 'Ana Teste / Bia Real' }, { id: 'r2', label: 'Outra' }] },
    // dia de jogo: participante + jogo em que o lado usa o id do PARTICIPANTE
    'game_days/d1': { created_by: 'y', member_uids: [X, 'y'], status: 'active' },
    'game_days/d1/participants/px': { user_id: X, name: 'Ana Teste', photo_url: 'f' },
    'game_days/d1/participants/py': { user_id: 'y', name: 'Bia Real' },
    'game_days/d1/games/j1': { side_a: [{ id: 'px', name: 'Ana Teste' }], side_b: [{ id: 'py', name: 'Bia Real', user_id: 'y' }] },
    // controle de linhas: a câmera e as marcações da pessoa, na quadra e no dia (antigo)
    'game_days/d1/line_courts/court-2': { line_control: true, updated_by: 'y' },
    'game_days/d1/line_courts/court-2/line_cams/x_fundo_a': { uid: X, name: 'Ana Teste', position: 'fundo_a' },
    'game_days/d1/line_courts/court-2/line_cams/y_rede_1': { uid: 'y', name: 'Bia Real', position: 'rede_1' },
    'game_days/d1/line_courts/court-2/line_calls/k1': { uid: X, position: 'fundo_a', kind: 'bounce', call: 'out' },
    'game_days/d1/line_courts/court-2/line_calls/k2': { uid: 'y', position: 'rede_1', kind: 'volley', call: 'fault' },
    'game_days/d1/line_calls/k0': { uid: X, position: 'fundo_a', kind: 'bounce', call: 'in' },
    // ⭐ filmou sem estar nas listas: o dia da arena que ela gere (não é
    // membro) e a quadra de um torneio de que ela não é da equipe
    'game_days/d9': { created_by: 'y', arena_id: 'a1', member_uids: ['y'], status: 'active' },
    'game_days/d9/line_courts/court-1/line_cams/x_topo': { uid: X, name: 'Ana Teste', position: 'topo' },
    'game_days/d9/line_courts/court-1/line_calls/k9': { uid: X, position: 'topo', kind: 'bounce', call: 'out' },
    'tournament_line_courts/t9_c1/line_cams/x_fundo_b': { uid: X, name: 'Ana Teste', position: 'fundo_b' },
    // mural do evento: o post dela (com o comentário de outra pessoa), o
    // comentário dela no post de outra pessoa, a curtida e a denúncia
    'wall_posts/w1': { wall: 'club_event_e1', author_id: X, text: 'meu', likes: ['y'], comment_count: 1 },
    'wall_comments/wc1': { wall: 'club_event_e1', post_id: 'w1', author_id: 'y', text: 'oi' },
    'wall_posts/w2': { wall: 'club_event_e1', author_id: 'y', text: 'dela', likes: [X, 'z'], reported_by: [X], comment_count: 2 },
    'wall_comments/wc2': { wall: 'club_event_e1', post_id: 'w2', author_id: X, text: 'meu comentário' },
    'wall_comments/wc3': { wall: 'club_event_e1', post_id: 'w2', author_id: 'z', text: 'outro' },
    // conversa
    'conversations/c1': { member_ids: [X, 'y'], members: [{ uid: X, name: 'Ana Teste' }, { uid: 'y', name: 'Bia Real' }] },
    'conversations/c1/messages/m1': { sender_id: X, sender_name: 'Ana Teste', text: 'segredo', attachments: [] },
    'conversations/c1/messages/m2': { sender_id: 'y', sender_name: 'Bia Real', text: 'oi' },
    // fórum
    'club_forum_threads/f1': { author_id: 'y', author_name: 'Bia Real', participant_ids: ['y', X] },
    'club_forum_threads/f1/comments/k1': { author_id: X, author_name: 'Ana Teste', body: 'concordo' },
    'club_forum_threads/f1/poll_votes/x': { user_id: X, option: 1 },
    // reserva retida
    'arena_bookings/b1': { athlete_id: X, athlete_name: 'Ana Teste', price: 90 },
    // evento de clube achado pela presença (que depois é apagada)
    'club_event_rsvps/e1_x': { event_id: 'e1', user_id: X },
    'club_events/e1': { created_by: 'y', created_by_name: 'Bia Real' },
    'club_events/e1/participants/q1': { user_id: X, name: 'Ana Teste' },
    'club_events/e1/date_rsvps/d_x': { user_id: X },
  });

  async function rodar() {
    const db = createFakeDb(seed());
    const ctx = { db, auth: createFakeAuth([X], { log: db.store.log }), bucket: createFakeBucket([]) };
    const r = await executeAccountDeletion(ctx, X, {
      actor: { uid: 'admin', email: 'dono@x.com' }, reason: 'teste', hojeISO: '2026-09-24', FieldValue: FakeFieldValue,
    });
    return { db, r, get: (p) => db.store.docs.get(p) };
  }

  it('exclui', async () => {
    const { r } = await rodar();
    expect(r.status).toBe('deleted');
  });

  it('⭐ inscrição: lado trocado, rótulo recalculado, e-mail privado apagado, grupo atualizado', async () => {
    const { get } = await rodar();
    expect(get('tournament_registrations/r1').label).toBe(`${REMOVED_ATHLETE} / Bia Real`);
    expect(get('tournament_registrations/r1').player_a_email).toBeNull();
    expect(get('tournament_registrations/r1/private/contact')).toEqual({
      player_a_email: null, player_a_email_lc: null, player_b_email: 'bia@gmail.com',
    });
    expect(get('tournament_groups/g1').entrants).toEqual([
      { id: 'r1', label: `${REMOVED_ATHLETE} / Bia Real` }, { id: 'r2', label: 'Outra' },
    ]);
  });

  it('⭐ dia de jogo: participante e jogo pseudonimizados; a outra pessoa intacta', async () => {
    const { get } = await rodar();
    expect(get('game_days/d1/participants/px')).toEqual({ user_id: X, name: REMOVED_ATHLETE, photo_url: null });
    expect(get('game_days/d1/participants/py').name).toBe('Bia Real');
    const jogo = get('game_days/d1/games/j1');
    expect(jogo.side_a[0]).toEqual({ id: 'px', name: REMOVED_ATHLETE, user_id: X });
    expect(jogo.side_b[0].name).toBe('Bia Real');
  });

  it('⭐ mural do evento: o post dela some (os comentários dos outros ficam); no post dos outros saem o comentário, a curtida e a denúncia', async () => {
    const { get } = await rodar();
    expect(get('wall_posts/w1')).toBeUndefined();
    expect(get('wall_comments/wc1').text).toBe('oi');
    expect(get('wall_comments/wc2')).toBeUndefined();
    expect(get('wall_comments/wc3').text).toBe('outro');
    expect(get('wall_posts/w2')).toMatchObject({ text: 'dela', likes: ['z'], reported_by: [], comment_count: 1 });
  });

  it('⭐ controle de linhas: a câmera e as marcações da pessoa saem, em toda quadra; as dos outros ficam', async () => {
    const { get } = await rodar();
    expect(get('game_days/d1/line_courts/court-2/line_cams/x_fundo_a')).toBeUndefined();
    expect(get('game_days/d1/line_courts/court-2/line_calls/k1')).toBeUndefined();
    expect(get('game_days/d1/line_calls/k0')).toBeUndefined();
    expect(get('game_days/d1/line_courts/court-2/line_cams/y_rede_1').name).toBe('Bia Real');
    expect(get('game_days/d1/line_courts/court-2/line_calls/k2').call).toBe('fault');
    expect(get('game_days/d1/line_courts/court-2').line_control).toBe(true);
  });

  it('⭐ controle de linhas: acha a câmera de quem filmou SEM estar nas listas (gestor da arena, fora da equipe)', async () => {
    const { get } = await rodar();
    expect(get('game_days/d9/line_courts/court-1/line_cams/x_topo')).toBeUndefined();
    expect(get('game_days/d9/line_courts/court-1/line_calls/k9')).toBeUndefined();
    expect(get('tournament_line_courts/t9_c1/line_cams/x_fundo_b')).toBeUndefined();
  });

  it('⭐ controle de linhas: mais marcações que o teto ⇒ exclusão PARCIAL (a próxima rodada apaga o resto)', async () => {
    const db = createFakeDb({
      ...seed(),
      ...Object.fromEntries(Array.from({ length: 401 }, (_, i) => [`game_days/d1/line_courts/court-2/line_calls/m${i}`, { uid: X, kind: 'bounce', call: 'in' }])),
    });
    const ctx = { db, auth: createFakeAuth([X], { log: db.store.log }), bucket: createFakeBucket([]) };
    const r = await executeAccountDeletion(ctx, X, {
      actor: { uid: 'admin', email: 'dono@x.com' }, reason: 'teste', hojeISO: '2026-09-24', FieldValue: FakeFieldValue,
    });
    expect(r.status).toBe('partial');
  });

  it('⭐ controle de linhas: a busca que FALHA (sem o índice de grupo) deixa a exclusão parcial, não "nada a apagar"', async () => {
    const db = createFakeDb(seed());
    db.collectionGroup = () => { throw Object.assign(new Error('FAILED_PRECONDITION: requires an index'), { code: 9 }); };
    const ctx = { db, auth: createFakeAuth([X], { log: db.store.log }), bucket: createFakeBucket([]) };
    const r = await executeAccountDeletion(ctx, X, {
      actor: { uid: 'admin', email: 'dono@x.com' }, reason: 'teste', hojeISO: '2026-09-24', FieldValue: FakeFieldValue,
    });
    expect(r.status).toBe('partial');
    expect(db.store.docs.get('users/x')).toBeUndefined();
  });

  it('⭐ conversa: a mensagem da pessoa perde o conteúdo; a da outra fica', async () => {
    const { get } = await rodar();
    expect(get('conversations/c1/messages/m1').text).toBe(REMOVED_MESSAGE);
    expect(get('conversations/c1/messages/m2').text).toBe('oi');
    expect(get('conversations/c1').members[0].name).toBe(REMOVED_USER);
  });

  it('fórum: comentário fica sem autor, voto some, tópico alheio intacto', async () => {
    const { get } = await rodar();
    expect(get('club_forum_threads/f1/comments/k1')).toEqual({ author_id: X, author_name: REMOVED_USER, body: 'concordo' });
    expect(get('club_forum_threads/f1/poll_votes/x')).toBeUndefined();
    expect(get('club_forum_threads/f1').author_name).toBe('Bia Real');
  });

  it('⭐ evento achado pela presença que é APAGADA: a descoberta vem antes da escrita', async () => {
    const { get } = await rodar();
    expect(get('club_event_rsvps/e1_x')).toBeUndefined();
    expect(get('club_events/e1/participants/q1').name).toBe(REMOVED_ATHLETE);
    expect(get('club_events/e1/date_rsvps/d_x')).toBeUndefined();
    expect(get('club_events/e1').created_by_name).toBe('Bia Real');
  });

  it('reserva retida com o valor', async () => {
    const { get } = await rodar();
    expect(get('arena_bookings/b1')).toEqual({ athlete_id: X, athlete_name: REMOVED_ATHLETE, price: 90 });
  });

  it('⭐ nenhum documento de OUTRA pessoa foi apagado', async () => {
    const { db } = await rodar();
    const apagados = db.store.log.filter(([t]) => t === 'delete').map(([, p]) => p);
    expect(apagados.sort()).toEqual([
      'athlete_profiles/x',
      'club_event_rsvps/e1_x',
      'club_events/e1/date_rsvps/d_x',
      'club_forum_threads/f1/poll_votes/x',
      // O selo público de professor credenciado é da própria pessoa (id = uid).
      'federation_coach_badges/x',
      // A câmera e as marcações do controle de linhas são da própria pessoa (uid).
      'game_days/d1/line_calls/k0',
      'game_days/d1/line_courts/court-2/line_calls/k1',
      'game_days/d1/line_courts/court-2/line_cams/x_fundo_a',
      'game_days/d9/line_courts/court-1/line_calls/k9',
      'game_days/d9/line_courts/court-1/line_cams/x_topo',
      'tournament_line_courts/t9_c1/line_cams/x_fundo_b',
      'users/x',
      // O post e o comentário dela no mural do evento.
      'wall_comments/wc2',
      'wall_posts/w1',
    ].sort());
  });
});

describe('correções nas contas de eventos (docs/59 §6 e §7.1)', () => {
  const { PSEUDO_SPECS } = require('../functions/accountDeletion.js');
  const spec = (col, campo) => PSEUDO_SPECS.find((s) => s.col === col && s.wheres.some(([f]) => f === campo));

  it('o lançamento corrigido fica, sem o nome de quem corrigiu', () => {
    const s = spec('event_ledger', 'editor_uids');
    const d = { created_by: 'y', created_by_name: 'Y', edited_by: 'x', edited_by_name: 'X', editor_uids: ['x', 'y'], edits: [{ by: 'x', by_name: 'X', reason: 'r' }, { by: 'y', by_name: 'Y' }] };
    expect(s.patch(d, 'x')).toEqual({ edited_by_name: REMOVED_USER, edits: [{ by: 'x', by_name: REMOVED_USER, reason: 'r' }, { by: 'y', by_name: 'Y' }] });
    expect(s.patch({ created_by: 'y', created_by_name: 'Y' }, 'x')).toBeNull();
  });

  it('a correção de pagamento fica, sem o nome de quem corrigiu', () => {
    const s = spec('event_dues', 'editor_uids');
    const d = { editor_uids: ['x'], payments: [{ id: 'p1', amount_cents: 10, edits: [{ by: 'x', by_name: 'X', before: { amount_cents: 1 } }] }, { id: 'p2' }] };
    expect(s.patch(d, 'x').payments[0].edits[0]).toEqual({ by: 'x', by_name: REMOVED_USER, before: { amount_cents: 1 } });
    expect(s.patch(d, 'z')).toBeNull();
  });
});
