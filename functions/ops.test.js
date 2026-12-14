/**
 * Ocorrências por gravidade (docs/60 §4): agrupar, classificar, subir de
 * gravidade e avisar o admin sem virar enxurrada.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ops = require('./ops.js');
const {
  limparMensagem, assinatura, proximoEstado, registrarOcorrencia, instalarNoLogger,
  vigiar, esvaziar, pausado, acaoDoPainel, P1_REAVISO_MS, JANELA_MS, freado, ocorrenciaDoOrcamento,
} = ops;

const MIN = 60 * 1000;
const T0 = Date.UTC(2026, 11, 1, 12);

describe('assinatura e limpeza', () => {
  it('o que varia (números, ids, e-mails) não separa a mesma falha', () => {
    expect(limparMensagem('Falha no clube 3f9aK2mX8pQ7rT1vW4yZ6bN0 com ana@x.com após 120 ms'))
      .toBe('Falha no clube <id> com <email> após # ms');
    expect(assinatura('f', 'timeout em 30 s')).toBe(assinatura('f', 'timeout em 45 s'));
    expect(assinatura('f', 'timeout')).not.toBe(assinatura('g', 'timeout'));
    expect(limparMensagem('sumiram: tournamentScheduleWorker')).toBe('sumiram: tournamentScheduleWorker');
  });
});

describe('proximoEstado', () => {
  const e = { origem: 'f', mensagem: 'quebrou' };

  it('P1 avisa na primeira vez e não repete antes de 6 h', () => {
    const a = proximoEstado(null, { ...e, gravidade: 'P1' }, T0);
    expect(a.avisar).toBe(true);
    expect(proximoEstado(a.doc, { ...e, gravidade: 'P1' }, T0 + 10 * MIN).avisar).toBe(false);
    expect(proximoEstado(a.doc, { ...e, gravidade: 'P1' }, T0 + P1_REAVISO_MS).avisar).toBe(true);
  });

  it('P2 avisa só ao chegar a 3 na janela, uma vez por janela', () => {
    let s = proximoEstado(null, { ...e, gravidade: 'P2' }, T0);
    expect(s.avisar).toBe(false);
    s = proximoEstado(s.doc, { ...e, gravidade: 'P2' }, T0 + MIN);
    expect(s.avisar).toBe(false);
    s = proximoEstado(s.doc, { ...e, gravidade: 'P2' }, T0 + 2 * MIN);
    expect(s.avisar).toBe(true);
    s = proximoEstado(s.doc, { ...e, gravidade: 'P2' }, T0 + 3 * MIN);
    expect(s.avisar).toBe(false);
  });

  it('P3 não avisa; com 10 na janela vira P2 e avisa', () => {
    const s = proximoEstado(null, { ...e, gravidade: 'P3', n: 9 }, T0);
    expect(s.avisar).toBe(false);
    const s2 = proximoEstado(s.doc, { ...e, gravidade: 'P3' }, T0 + MIN);
    expect(s2.doc.gravidade).toBe('P2');
    expect(s2.avisar).toBe(true);
  });

  it('P2 que segue repetindo há mais de 1 h vira P1', () => {
    let s = proximoEstado(null, { ...e, gravidade: 'P2', n: 3 }, T0);
    s = proximoEstado(s.doc, { ...e, gravidade: 'P2', n: 2 }, T0 + JANELA_MS + MIN);
    expect(s.doc.gravidade).toBe('P2'); // janela nova, só 2
    s = proximoEstado(s.doc, { ...e, gravidade: 'P2' }, T0 + JANELA_MS + 2 * MIN);
    expect(s.doc.gravidade).toBe('P1');
    expect(s.avisar).toBe(true);
  });

  it('P4 só registra; resolvida que volta reabre', () => {
    const s = proximoEstado(null, { ...e, gravidade: 'P4', n: 50 }, T0);
    expect(s.avisar).toBe(false);
    const fechada = { ...s.doc, status: 'resolved', resolved_ms: T0 + MIN };
    const volta = proximoEstado(fechada, { ...e, gravidade: 'P1' }, T0 + 2 * MIN);
    expect(volta.doc).toMatchObject({ status: 'open', reopened: true, count: 51, resolved_ms: null });
    expect(volta.avisar).toBe(true);
  });
});

/** Banco falso com transação, lote e consulta por um campo. */
function bancoFalso({ admins = ['adm1'] } = {}) {
  const docs = new Map();
  const notificacoes = [];
  const ref = (col, id) => ({ col, id, path: `${col}/${id}`, get: async () => ({ exists: docs.has(`${col}/${id}`), data: () => docs.get(`${col}/${id}`) }), set: async (d, o) => { docs.set(`${col}/${id}`, o && o.merge ? { ...(docs.get(`${col}/${id}`) || {}), ...d } : d); } });
  let auto = 0;
  return {
    docs,
    notificacoes,
    collection: (col) => ({
      doc: (id) => ref(col, id || `auto${(auto += 1)}`),
      add: async (d) => { docs.set(`${col}/auto${(auto += 1)}`, d); },
      where: (campo, op, valor) => ({
        get: async () => {
          if (col === 'users') return { empty: admins.length === 0, size: admins.length, docs: admins.map((id) => ({ id })) };
          const lista = Array.from(docs.entries()).filter(([p, d]) => p.startsWith(`${col}/`)
            && (op === '==' ? d[campo] === valor : d[campo] != null && d[campo] >= valor));
          return { docs: lista.map(([p, d]) => ({ id: p.slice(col.length + 1), data: () => d })) };
        },
      }),
    }),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, d) => docs.set(r.path, d) }),
    batch: () => {
      const ops_ = [];
      return { set: (r, d) => ops_.push(d), commit: async () => { notificacoes.push(...ops_); } };
    },
  };
}

describe('registrarOcorrencia', () => {
  beforeEach(() => ops.__reset());

  it('P1 grava e avisa cada admin (aviso essencial, origem do servidor)', async () => {
    const db = bancoFalso({ admins: ['a1', 'a2'] });
    const r = await registrarOcorrencia({ origem: 'deploy', mensagem: 'funções sumiram', gravidade: 'P1' }, { db, agora: () => T0 });
    expect(r).toMatchObject({ gravada: true, avisar: true });
    expect(db.notificacoes).toHaveLength(2);
    expect(db.notificacoes[0]).toMatchObject({ user_id: 'a1', origin: 'server', essential: true, type: 'ops_incident', link: '/admin/painel?tab=ocorrencias' });
  });

  it('rajada na mesma instância grava uma vez por minuto e soma o resto', async () => {
    const db = bancoFalso();
    const e = { origem: 'f', mensagem: 'x', gravidade: 'P3' };
    await registrarOcorrencia(e, { db, agora: () => T0 });
    for (let i = 1; i <= 5; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      expect((await registrarOcorrencia(e, { db, agora: () => T0 + i * 1000 })).gravada).toBe(false);
    }
    const r = await registrarOcorrencia(e, { db, agora: () => T0 + MIN });
    expect(r.doc.count).toBe(7);
  });

  it('falha do banco não lança', async () => {
    const db = { collection: () => ({ doc: () => ({}) }), runTransaction: async () => { throw new Error('fora'); } };
    await expect(registrarOcorrencia({ origem: 'f', mensagem: 'x' }, { db, agora: () => T0 })).resolves.toMatchObject({ gravada: false });
  });
});

describe('ligações: logger.error e vigiar', () => {
  beforeEach(() => ops.__reset());

  it('logger.error de qualquer módulo vira P3, e a execução espera o registro', async () => {
    const db = bancoFalso();
    const logger = { error: vi.fn(), warn: vi.fn() };
    const original = logger.error;
    instalarNoLogger(logger, { db: () => db });
    instalarNoLogger(logger, { db: () => db }); // idempotente
    logger.error('Falha ao recalcular o clube abc', new Error('timeout'));
    expect(original).toHaveBeenCalledTimes(1);
    await esvaziar();
    const [doc] = Array.from(db.docs.values());
    expect(doc).toMatchObject({ gravidade: 'P3', mensagem: 'Falha ao recalcular o clube abc — timeout' });
  });

  it('handler que termina com erro vira P2; erro ignorado não; o erro segue', async () => {
    const db = bancoFalso();
    instalarNoLogger({ error: vi.fn(), warn: vi.fn() }, { db: () => db });
    const fabrica = (opts, h) => h;
    const comErro = vigiar(fabrica)({}, async () => { throw new Error('quebrou'); });
    await expect(comErro({})).rejects.toThrow('quebrou');
    expect(Array.from(db.docs.values())[0]).toMatchObject({ gravidade: 'P2', mensagem: 'terminou com erro: quebrou' });

    class Resposta extends Error {}
    const ignorado = vigiar(fabrica, { ignorar: (e) => e instanceof Resposta })({}, async () => { throw new Resposta('sem permissão'); });
    await expect(ignorado({})).rejects.toThrow('sem permissão');
    expect(db.docs.size).toBe(1);
  });

  it('fábrica sem handler no fim passa direto', () => {
    const fabrica = vi.fn(() => 'x');
    expect(vigiar(fabrica)({ a: 1 })).toBe('x');
  });
});

describe('freio de laço e orçamento', () => {
  beforeEach(() => ops.__reset());

  it('freado: conta por documento numa janela de 1 min', () => {
    const m = new Map();
    for (let i = 0; i < 3; i += 1) expect(freado(m, 'a', 3, T0 + i)).toBe(false);
    expect(freado(m, 'a', 3, T0 + 10)).toBe(true);
    expect(freado(m, 'b', 3, T0 + 10)).toBe(false); // outro documento, outra conta
    expect(freado(m, 'a', 3, T0 + MIN)).toBe(false); // janela nova
  });

  it('gatilho que passa do limite no MESMO documento é pulado e abre P1', async () => {
    const db = bancoFalso();
    instalarNoLogger({ error: vi.fn(), warn: vi.fn() }, { db: () => db });
    const h = vi.fn(async () => 'ok');
    const gatilho = vigiar((opts, fn) => fn, { freio: 2 })({}, h);
    await gatilho({ document: 'x/1' });
    await gatilho({ document: 'x/2' });
    await gatilho({ document: 'x/1' });
    expect(h).toHaveBeenCalledTimes(3);
    expect(await gatilho({ document: 'x/1' })).toBeUndefined();
    expect(h).toHaveBeenCalledTimes(3);
    const [doc] = Array.from(db.docs.values());
    expect(doc.gravidade).toBe('P1');
    expect(doc.mensagem).toMatch(/^freio de laço/);
  });

  it('sem freio (agenda, chamada) nunca pula', async () => {
    const h = vi.fn(async () => 'ok');
    const f = vigiar((opts, fn) => fn)({}, h);
    for (let i = 0; i < 5; i += 1) await f({ document: 'x/1' }); // eslint-disable-line no-await-in-loop
    expect(h).toHaveBeenCalledTimes(5);
  });

  it('orçamento: só a mensagem que cruzou um limite vira ocorrência', () => {
    expect(ocorrenciaDoOrcamento({ costAmount: 10, budgetAmount: 100 })).toBeNull();
    expect(ocorrenciaDoOrcamento(null)).toBeNull();
    expect(ocorrenciaDoOrcamento({ alertThresholdExceeded: 0.5, costAmount: 50, budgetAmount: 100, currencyCode: 'BRL' }))
      .toMatchObject({ origem: 'orcamento', gravidade: 'P2', detalhe: 'BRL 50.00 de 100.00' });
    expect(ocorrenciaDoOrcamento({ alertThresholdExceeded: 0.9 }).gravidade).toBe('P1');
    const estourou = ocorrenciaDoOrcamento({ alertThresholdExceeded: 1.2 });
    expect(estourou).toMatchObject({ gravidade: 'P1', mensagem: 'o gasto do mês passou do orçamento' });
  });
});

describe('interruptores e painel', () => {
  beforeEach(() => ops.__reset());

  it('pausado lê platform_settings/ops com cache e não pausa se a leitura falhar', async () => {
    const db = bancoFalso();
    db.docs.set('platform_settings/ops', { paused: { avatar_ai: true } });
    expect(await pausado(db, 'avatar_ai', T0)).toBe(true);
    db.docs.set('platform_settings/ops', { paused: {} });
    expect(await pausado(db, 'avatar_ai', T0 + 1000)).toBe(true); // cache
    expect(await pausado(db, 'avatar_ai', T0 + 2 * MIN)).toBe(false);
    ops.__reset();
    const quebrado = { collection: () => ({ doc: () => ({ get: async () => { throw new Error('x'); } }) }) };
    expect(await pausado(quebrado, 'avatar_ai', T0)).toBe(false);
  });

  it('lista abertas e resolvidas recentes; resolve com nota', async () => {
    const db = bancoFalso();
    const id = 'a'.repeat(24);
    db.docs.set(`ops_incidents/${id}`, { status: 'open', gravidade: 'P2' });
    db.docs.set(`ops_incidents/${'b'.repeat(24)}`, { status: 'resolved', resolved_ms: T0 - 1000 });
    const l = await acaoDoPainel(db, 'adm', { action: 'list' }, T0);
    expect(l.open).toHaveLength(1);
    expect(l.resolved).toHaveLength(1);
    expect(await acaoDoPainel(db, 'adm', { action: 'resolve', id, note: 'corrigido no #450' }, T0)).toEqual({ ok: true });
    expect(db.docs.get(`ops_incidents/${id}`)).toMatchObject({ status: 'resolved', resolved_by: 'adm', resolved_note: 'corrigido no #450' });
    expect(await acaoDoPainel(db, 'adm', { action: 'resolve', id: '../x' }, T0)).toEqual({ ok: false, error: 'id' });
  });

  it('pausa só interruptor conhecido, com motivo, auditoria e efeito na hora', async () => {
    const db = bancoFalso();
    expect(await pausado(db, 'avatar_ai', T0)).toBe(false);
    expect(await acaoDoPainel(db, 'adm', { action: 'pause', key: 'tudo', on: true, reason: 'gasto alto' }, T0)).toEqual({ ok: false, error: 'key' });
    expect(await acaoDoPainel(db, 'adm', { action: 'pause', key: 'avatar_ai', on: true, reason: '' }, T0)).toEqual({ ok: false, error: 'reason' });
    expect(await acaoDoPainel(db, 'adm', { action: 'pause', key: 'avatar_ai', on: true, reason: 'conta da OpenAI disparou' }, T0, { name: 'Ana' })).toEqual({ ok: true });
    expect(await pausado(db, 'avatar_ai', T0 + 1000)).toBe(true); // o cache local é limpo
    const auditoria = Array.from(db.docs.entries()).find(([p]) => p.startsWith('audit_logs/'))[1];
    expect(auditoria).toMatchObject({ action: 'ops_pause_on', actor_name: 'Ana', details: { key: 'avatar_ai' } });
    const l = await acaoDoPainel(db, 'adm', { action: 'list' }, T0);
    expect(l.paused).toEqual({ avatar_ai: true, external_messaging: false, dupr_submit: false });
  });
});
