/**
 * Ranking de clube — o que acorda o recálculo e o que ele grava (docs/60, etapa 2).
 *
 * Prende: (1) jogo sorteado/em andamento e campo que a conta não lê NÃO
 * recalculam; (2) o perfil só recalcula os clubes que precisam; (3) a escrita
 * grava só a diferença (linha igual fica, sumida é apagada); (4) rajadas viram
 * poucas passadas, e uma falha solta o lease.
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  jogoMudouRanking, membroMudouRanking, clubesDoPerfilAfetados, DECIDIDO,
  CAMPOS_JOGO_CLUBE, CAMPOS_JOGO_EVENTO, CAMPOS_PARTIDA,
  writeClubInternalRankings, requestClubRankingRecompute,
} = require('./clubRanking.js');

describe('jogoMudouRanking', () => {
  const fim = { status: 'finished', winner_side: 'a', score_a: 11, score_b: 7, side_a_ids: ['u1'], side_b_ids: ['u2'], club_id: 'c1' };

  it('sorteio e jogo em andamento não recalculam', () => {
    expect(jogoMudouRanking(null, { status: 'scheduled' }, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(false);
    expect(jogoMudouRanking({ status: 'scheduled' }, { status: 'in_progress', court: 2 }, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(false);
    expect(jogoMudouRanking({ score_a: 0, score_b: 0 }, { score_a: 0, score_b: 0, side_a: [{ id: 'p' }] }, CAMPOS_JOGO_CLUBE, DECIDIDO.jogoClube)).toBe(false);
  });

  it('decidir, desfazer, apagar ou corrigir o placar recalculam', () => {
    expect(jogoMudouRanking({ status: 'scheduled' }, fim, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(true);
    expect(jogoMudouRanking(fim, { ...fim, status: 'scheduled' }, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(true);
    expect(jogoMudouRanking(fim, null, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(true);
    expect(jogoMudouRanking(fim, { ...fim, score_b: 9 }, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(true);
  });

  it('campo que a conta não lê não recalcula', () => {
    expect(jogoMudouRanking(fim, { ...fim, published_at: 123, note: 'x' }, CAMPOS_JOGO_EVENTO, DECIDIDO.jogoEvento)).toBe(false);
  });

  it('partida de torneio: W.O. conta como decidida; sem vencedor, não', () => {
    const wo = { status: 'walkover', winner_side: 'b', side_a_ids: ['r1'], side_b_ids: ['r2'] };
    expect(jogoMudouRanking(null, wo, CAMPOS_PARTIDA, DECIDIDO.partida)).toBe(true);
    expect(jogoMudouRanking(null, { status: 'finished' }, CAMPOS_PARTIDA, DECIDIDO.partida)).toBe(false);
  });
});

describe('membroMudouRanking e clubesDoPerfilAfetados', () => {
  it('membro: entrar, sair e trocar recalculam; mudar o papel não', () => {
    expect(membroMudouRanking(null, { club_id: 'c', user_id: 'u' })).toBe(true);
    expect(membroMudouRanking({ club_id: 'c', user_id: 'u' }, null)).toBe(true);
    expect(membroMudouRanking({ club_id: 'c', user_id: 'u', role: 'member' }, { club_id: 'c', user_id: 'u', role: 'admin' })).toBe(false);
  });

  it('perfil: nome/foto ⇒ todos os clubes; entrar/sair ⇒ só aquele; o resto ⇒ nenhum', () => {
    const p = { club_ids: ['a', 'b'], full_name: 'Ana', photo_url: 'x', city: 'POA' };
    expect(clubesDoPerfilAfetados(p, { ...p, city: 'SP', level: 3 })).toEqual([]);
    expect(clubesDoPerfilAfetados(p, { ...p, photo_url: 'y' }).sort()).toEqual(['a', 'b']);
    expect(clubesDoPerfilAfetados(p, { ...p, club_ids: ['b', 'c'] }).sort()).toEqual(['a', 'c']);
    expect(clubesDoPerfilAfetados(null, p).sort()).toEqual(['a', 'b']);
  });
});

/** Banco falso: coleções em memória + lote que registra o que gravou. */
function bancoFalso(inicial = {}) {
  const docs = new Map(Object.entries(inicial));
  const gravados = [];
  const ref = (col, id) => ({ id, path: `${col}/${id}`, set: async (d) => { docs.set(`${col}/${id}`, { ...(docs.get(`${col}/${id}`) || {}), ...d }); } });
  const db = {
    docs,
    gravados,
    collection: (col) => ({
      doc: (id) => ref(col, id),
      where: (campo, _op, valor) => ({
        get: async () => ({
          docs: Array.from(docs.entries())
            .filter(([p, d]) => p.startsWith(`${col}/`) && d[campo] === valor)
            .map(([p, d]) => ({ ref: ref(col, p.slice(col.length + 1)), data: () => d })),
        }),
      }),
    }),
    batch: () => {
      const ops = [];
      return {
        set: (r, d) => ops.push(['set', r.path, d]),
        delete: (r) => ops.push(['delete', r.path]),
        commit: async () => { gravados.push(...ops); },
      };
    },
    runTransaction: async (fn) => fn({
      get: async (r) => ({ exists: docs.has(r.path), data: () => docs.get(r.path) }),
      set: (r, d) => { docs.set(r.path, { ...(docs.get(r.path) || {}), ...d }); },
    }),
  };
  return db;
}

const linha = (uid, wins) => ({ user_id: uid, display_name: uid, photo_url: null, games: 2, wins, losses: 2 - wins, points_for: 20, points_against: 18, points_balance: 2, win_rate: wins / 2 });
const gravada = (uid, wins) => ({
  id: `c1_${uid}`, club_id: 'c1', user_id: uid, display_name: uid, photo_url: null, games: 2, wins, losses: 2 - wins,
  points_for: 20, points_against: 18, points_balance: 2, win_rate: wins / 2, scope: 'internal', updated_at: { seconds: 1 },
});

describe('writeClubInternalRankings — só a diferença', () => {
  it('linha igual fica; mudada é gravada; sumida é apagada', async () => {
    const db = bancoFalso({
      'club_internal_ratings/c1_u1': gravada('u1', 1),
      'club_internal_ratings/c1_u2': gravada('u2', 1),
      'club_internal_ratings/c1_saiu': gravada('saiu', 0),
    });
    const r = await writeClubInternalRankings(db, 'c1', { individual_internal: [linha('u1', 1), linha('u2', 2)] });
    expect(r).toEqual({ gravadas: 1, apagadas: 1, iguais: 1 });
    expect(db.gravados.map(([t, p]) => `${t} ${p}`).sort()).toEqual([
      'delete club_internal_ratings/c1_saiu',
      'set club_internal_ratings/c1_u2',
    ]);
  });

  it('nada mudou ⇒ nenhuma escrita', async () => {
    const db = bancoFalso({ 'club_internal_ratings/c1_u1': gravada('u1', 1) });
    const r = await writeClubInternalRankings(db, 'c1', { individual_internal: [linha('u1', 1)] });
    expect(r).toEqual({ gravadas: 0, apagadas: 0, iguais: 1 });
    expect(db.gravados).toEqual([]);
  });
});

describe('requestClubRankingRecompute — rajadas', () => {
  const quieto = { error: vi.fn(), info: vi.fn() };

  it('com recálculo em curso, só marca pendente', async () => {
    const db = bancoFalso({ 'club_ranking_worker/c1': { running_since_ms: 1000 } });
    const recalcular = vi.fn();
    const r = await requestClubRankingRecompute(db, 'c1', { recalcular, agora: () => 2000, logger: quieto });
    expect(r).toEqual({ ran: false, reason: 'coalesced' });
    expect(recalcular).not.toHaveBeenCalled();
    expect(db.docs.get('club_ranking_worker/c1').pending).toBe(true);
  });

  it('pedido que chega no meio vira UMA passada a mais, e o lease é solto', async () => {
    const db = bancoFalso();
    let primeira = true;
    const recalcular = vi.fn(async () => {
      if (primeira) { primeira = false; db.docs.get('club_ranking_worker/c1').pending = true; }
    });
    const r = await requestClubRankingRecompute(db, 'c1', { recalcular, agora: () => 5000, logger: quieto });
    expect(r).toEqual({ ran: true, passadas: 2 });
    expect(db.docs.get('club_ranking_worker/c1')).toMatchObject({ running_since_ms: null, pending: false });
  });

  it('lease abandonado (passou do prazo) é tomado de novo', async () => {
    const db = bancoFalso({ 'club_ranking_worker/c1': { running_since_ms: 1 } });
    const recalcular = vi.fn();
    const r = await requestClubRankingRecompute(db, 'c1', { recalcular, agora: () => 10 * 60 * 1000, logger: quieto });
    expect(r.ran).toBe(true);
  });

  it('falha no recálculo solta o lease e propaga o erro', async () => {
    const db = bancoFalso();
    const recalcular = vi.fn(async () => { throw new Error('quebrou'); });
    await expect(requestClubRankingRecompute(db, 'c1', { recalcular, agora: () => 1, logger: quieto })).rejects.toThrow('quebrou');
    expect(db.docs.get('club_ranking_worker/c1')).toMatchObject({ running_since_ms: null, last_error: 'quebrou' });
  });
});
