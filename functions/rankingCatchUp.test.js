/**
 * Recuperação dos rankings — o gatilho que não disparou.
 *
 * O caso real (2026-09-22): as funções foram apagadas pelo deploy de outro
 * aplicativo do mesmo projeto Firebase, um dia de jogo foi publicado nessa
 * janela e o ranking 2.0–8.0 ficou sem ele. Quando as funções voltaram, nada
 * recalculou, porque nada novo foi escrito.
 *
 * O que estes testes prendem:
 *  1. a primeira execução depois do deploy (sem impressão gravada) RECALCULA;
 *  2. resultado novo, resultado apagado ou torneio que mudou de elegibilidade
 *     RECALCULA;
 *  3. em dia, NÃO recalcula — passada à toa custa escrita e suja o histórico;
 *  4. a passada e a recuperação medem do MESMO jeito (uma função só).
 */
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  impressaoDosResultados, precisaRecuperar, recuperarSeFaltou,
  motivoDaConferencia, CONFERENCIA_PERIODICA_MS,
} = require('./rankingCatchUp.js');

const impressao = (over = {}) => impressaoDosResultados({
  partidasTorneio: 120, jogosEvento: 232, assinatura: 't1:1|t2:2', ...over,
});

describe('impressaoDosResultados', () => {
  it('guarda as duas contagens e um hash curto da assinatura', () => {
    const i = impressao();
    expect(i.tournament_matches).toBe(120);
    expect(i.club_event_games).toBe(232);
    expect(i.signature_hash).toMatch(/^[0-9a-f]{40}$/);
  });

  it('mesma entrada, mesma impressão (a passada e a recuperação batem)', () => {
    expect(impressao()).toEqual(impressao());
  });

  it('assinatura longa não vira documento gigante', () => {
    const longa = Array.from({ length: 500 }, (_, k) => `t${k}:${k}:0`).join('|');
    expect(impressao({ assinatura: longa }).signature_hash).toHaveLength(40);
  });

  it('entrada ausente vira zero, nunca NaN', () => {
    const i = impressaoDosResultados({});
    expect(i.tournament_matches).toBe(0);
    expect(i.club_event_games).toBe(0);
  });
});

describe('precisaRecuperar', () => {
  it('⭐ sem impressão anterior (primeira vez depois do deploy) recupera', () => {
    expect(precisaRecuperar(null, impressao())).toBe(true);
    expect(precisaRecuperar(undefined, impressao())).toBe(true);
  });

  it('⭐ dia de jogo publicado sem passada (12 jogos a mais) recupera', () => {
    expect(precisaRecuperar(impressao({ jogosEvento: 220 }), impressao())).toBe(true);
  });

  it('jogo apagado também recupera (a contagem desceu)', () => {
    expect(precisaRecuperar(impressao({ jogosEvento: 240 }), impressao())).toBe(true);
  });

  it('partida de torneio decidida sem passada recupera', () => {
    expect(precisaRecuperar(impressao({ partidasTorneio: 119 }), impressao())).toBe(true);
  });

  it('torneio que mudou de elegibilidade recupera', () => {
    expect(precisaRecuperar(impressao({ assinatura: 't1:1' }), impressao())).toBe(true);
  });

  it('jogo de liga decidido, ou liga cancelada, sem passada recupera', () => {
    expect(precisaRecuperar(impressao({ jogosLiga: 3 }), impressao({ jogosLiga: 4 }))).toBe(true);
    expect(precisaRecuperar(impressao({ assinaturaLigas: 'L1:running' }), impressao({ assinaturaLigas: 'L1:cancelled' }))).toBe(true);
    expect(precisaRecuperar(impressao({ jogosLiga: 4, assinaturaLigas: 'L1:running' }), impressao({ jogosLiga: 4, assinaturaLigas: 'L1:running' }))).toBe(false);
  });

  it('⭐ em dia, NÃO recupera', () => {
    expect(precisaRecuperar(impressao(), impressao())).toBe(false);
  });
});

/** Banco mínimo: só o documento do trabalhador de ranking. `gravados` guarda os `set`. */
function bancoCom(worker, gravados = []) {
  return {
    collection: (nome) => ({
      doc: (id) => ({
        get: async () => {
          const existe = nome === 'platform_settings' && id === 'ranking_worker' && worker !== undefined;
          return { exists: existe, data: () => worker };
        },
        set: async (dados) => { gravados.push(dados); },
      }),
    }),
  };
}

const HORA = 60 * 60 * 1000;
const AGORA = Date.UTC(2026, 11, 1, 12);

describe('motivoDaConferencia — por ocorrência, não por relógio', () => {
  it('nunca conferiu: confere', () => {
    expect(motivoDaConferencia({}, AGORA)).toBe('sem-registro');
    expect(motivoDaConferencia(undefined, AGORA)).toBe('sem-registro');
  });

  it('⭐ conferida há 30 min e nada aconteceu: NÃO lê a base (era a cada 30 min, sempre)', () => {
    expect(motivoDaConferencia({ last_catchup_ms: AGORA - 0.5 * HORA }, AGORA)).toBeNull();
  });

  it('⭐ a vigilância recriou funções apagadas: confere na hora', () => {
    expect(motivoDaConferencia({ last_catchup_ms: AGORA - HORA, catchup_requested_ms: AGORA - 60_000 }, AGORA)).toBe('pedido');
  });

  it('pedido antigo, já atendido, não conta de novo', () => {
    expect(motivoDaConferencia({ last_catchup_ms: AGORA - HORA, catchup_requested_ms: AGORA - 2 * HORA }, AGORA)).toBeNull();
  });

  it('⭐ a última passada falhou depois da conferência: confere', () => {
    const w = { last_catchup_ms: AGORA - HORA, last_run_at: AGORA - 2 * HORA, last_error_at: { toMillis: () => AGORA - 0.2 * HORA } };
    expect(motivoDaConferencia(w, AGORA)).toBe('falha');
  });

  it('erro velho, com passada boa depois, não conta', () => {
    const w = { last_catchup_ms: AGORA - HORA, last_error_at: AGORA - 0.5 * HORA, last_run_at: AGORA - 0.2 * HORA };
    expect(motivoDaConferencia(w, AGORA)).toBeNull();
  });

  it('⭐ passada que começou e morreu no meio (lease preso): confere', () => {
    const w = { last_catchup_ms: AGORA - HORA, running_since: { toMillis: () => AGORA - 20 * 60_000 } };
    expect(motivoDaConferencia(w, AGORA)).toBe('lease-preso');
  });

  it('passada em curso há poucos minutos não é lease preso', () => {
    const w = { last_catchup_ms: AGORA - HORA, running_since: AGORA - 3 * 60_000 };
    expect(motivoDaConferencia(w, AGORA)).toBeNull();
  });

  it('rede de segurança: a cada 6 h confere de qualquer jeito', () => {
    expect(motivoDaConferencia({ last_catchup_ms: AGORA - CONFERENCIA_PERIODICA_MS }, AGORA)).toBe('periodica');
  });
});

const silencioso = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

describe('recuperarSeFaltou', () => {
  it('⭐ em dia: não chama o recálculo', async () => {
    const requestRankingRecompute = vi.fn();
    const res = await recuperarSeFaltou(bancoCom({ last_result: { fingerprint: impressao() } }), {
      requestRankingRecompute, lerImpressao: async () => impressao(), logger: silencioso,
    });
    expect(res).toEqual({ ran: false, reason: 'em-dia' });
    expect(requestRankingRecompute).not.toHaveBeenCalled();
  });

  it('⭐ faltou passada: pede o recálculo com motivo próprio (vai para o log)', async () => {
    const requestRankingRecompute = vi.fn(async () => ({ ran: true, passadas: 1 }));
    const db = bancoCom({ last_result: { fingerprint: impressao({ jogosEvento: 220 }) } });
    const res = await recuperarSeFaltou(db, {
      requestRankingRecompute, lerImpressao: async () => impressao(), logger: silencioso,
    });
    expect(res).toEqual({ ran: true, reason: 'recalculado' });
    expect(requestRankingRecompute).toHaveBeenCalledWith(db, 'recuperacao-agendada', { logger: silencioso });
  });

  it('⭐ worker nunca gravou impressão (passadas antigas): recalcula uma vez', async () => {
    const requestRankingRecompute = vi.fn(async () => ({ ran: true }));
    await recuperarSeFaltou(bancoCom({ last_result: { matchesUsed: 328 } }), {
      requestRankingRecompute, lerImpressao: async () => impressao(), logger: silencioso,
    });
    expect(requestRankingRecompute).toHaveBeenCalledTimes(1);
  });

  it('sem documento de worker nenhum: recalcula', async () => {
    const requestRankingRecompute = vi.fn(async () => ({ ran: true }));
    await recuperarSeFaltou(bancoCom(undefined), {
      requestRankingRecompute, lerImpressao: async () => impressao(), logger: silencioso,
    });
    expect(requestRankingRecompute).toHaveBeenCalledTimes(1);
  });

  it('⭐ sem motivo: lê só o documento do trabalhador (nem a lista de torneios)', async () => {
    const requestRankingRecompute = vi.fn();
    const lerImpressao = vi.fn();
    const res = await recuperarSeFaltou(bancoCom({ last_catchup_ms: AGORA - HORA }), {
      requestRankingRecompute, lerImpressao, logger: silencioso, agoraMs: AGORA,
    });
    expect(res).toEqual({ ran: false, reason: 'sem-motivo' });
    expect(lerImpressao).not.toHaveBeenCalled();
    expect(requestRankingRecompute).not.toHaveBeenCalled();
  });

  it('com motivo: confere e marca a conferência (com o motivo)', async () => {
    const gravados = [];
    await recuperarSeFaltou(bancoCom({ last_result: { fingerprint: impressao() } }, gravados), {
      requestRankingRecompute: vi.fn(), lerImpressao: async () => impressao(), logger: silencioso, agoraMs: AGORA,
    });
    expect(gravados).toEqual([{ last_catchup_ms: AGORA, last_catchup_reason: 'sem-registro' }]);
  });

  it('recálculo já em curso (lease): devolve coalesced, sem erro', async () => {
    const requestRankingRecompute = vi.fn(async () => ({ ran: false, reason: 'coalesced' }));
    const res = await recuperarSeFaltou(bancoCom({}), {
      requestRankingRecompute, lerImpressao: async () => impressao(), logger: silencioso,
    });
    expect(res).toEqual({ ran: false, reason: 'coalesced' });
  });
});
