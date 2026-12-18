/**
 * O REGULAMENTO do torneio no SERVIDOR (docs/26 §28) contra Firestore e
 * Storage falsos: só com a flag e com a área; quem organiza sozinho aprova e
 * publica num passo; com "segunda aprovação", o dono e mais alguém; nova
 * versão pede motivo e avisa os inscritos; o PDF vai para a pasta oficial com
 * SHA-256; errata só de quem organiza; nada guarda nome.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import crypto from 'node:crypto';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const R = require('./tournamentRegulation.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 18, 15, 0, 0);
const T = { kind: 'tournament', id: 't1' };

function fakeBucket(arquivos = {}) {
  const store = new Map(Object.entries(arquivos).map(([p, { bytes, contentType }]) => [p, { bytes: Buffer.from(bytes), meta: { contentType, size: String(Buffer.from(bytes).length), metadata: {} } }]));
  const file = (name) => ({
    name,
    async getMetadata() { if (!store.has(name)) throw new Error('404'); return [store.get(name).meta]; },
    async copy(dest) { const o = store.get(name); store.set(dest.name, { bytes: Buffer.from(o.bytes), meta: { ...o.meta, metadata: {} } }); },
    createReadStream() { return Readable.from([store.get(name).bytes]); },
    async setMetadata(m) { const o = store.get(name); o.meta = { ...o.meta, ...m, metadata: { ...o.meta.metadata, ...(m.metadata || {}) } }; },
    async save(data, opts) { store.set(name, { bytes: Buffer.from(data), meta: { contentType: opts.contentType, size: String(Buffer.byteLength(data)), metadata: {} } }); },
    async delete() { store.delete(name); },
  });
  const deleteFiles = async ({ prefix }) => { [...store.keys()].filter((k) => k.startsWith(prefix)).forEach((k) => store.delete(k)); };
  return { name: 'proj.appspot.com', file, store, deleteFiles };
}

const PDF = 'torneio-regulamento/dono/r1.pdf';

function cenario(flags = { tournament_regulation: true }) {
  const db = createFakeDb({
    'platform_settings/global': { feature_flags: flags },
    'tournaments/t1': { name: 'Open de Verão', creator_uid: 'dono', status: 'published' },
    'tournament_admins/t1_adm': { tournament_id: 't1', user_id: 'adm' },
    'tournament_staff/t1_eq': { tournament_id: 't1', user_id: 'eq', areas: ['regulation'] },
    'tournament_staff/t1_out': { tournament_id: 't1', user_id: 'out', areas: ['draw'] },
    'tournament_registrations/r1': { tournament_id: 't1', status: 'confirmed', player_a_user_id: 'ana', player_b_user_id: 'bia', modality_id: 'm1' },
    'users/dono': { platform_name: 'Dona do Torneio' },
    'users/adm': { platform_name: 'Admin' },
  });
  const bucket = fakeBucket({ [PDF]: { bytes: '%PDF regulamento', contentType: 'application/pdf' } });
  return { db, bucket };
}
const ctx = ({ db, bucket }) => ({ db, bucket, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) } });
const call = (c, uid, data) => M.manage(ctx(c), { uid }, { ...T, ...data });
const avisos = (c) => [...c.db.store.docs.entries()].filter(([k]) => k.startsWith('notifications/')).map(([, v]) => v);

const CONTEUDO = {
  title: 'Open de Verão', subtitle: '20 a 22/01/2027',
  sections: [
    { id: 'apresentacao', title: 'Apresentação', fingerprint: 'abc12345', blocks: [{ kind: 'p', text: 'Este regulamento vale.' }] },
    { id: 'desempate', title: 'Classificação e desempate', fingerprint: 'def67890', blocks: [{ kind: 'list', items: ['Vitórias', 'Confronto direto'] }] },
  ],
};

describe('regulamento do torneio no servidor', () => {
  it('só com a flag e com a área Regulamento', async () => {
    const c = cenario({});
    await expect(call(c, 'dono', { action: 'reg_get' })).rejects.toMatchObject({ code: 'failed-precondition' });
    c.db.store.docs.set('platform_settings/global', { feature_flags: { tournament_regulation: true } });
    await expect(call(c, 'out', { action: 'reg_get' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(c, 'zz', { action: 'reg_get' })).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await call(c, 'eq', { action: 'reg_get' })).draft).toBeNull();
    expect((await call(c, 'eq', { action: 'reg_get' })).me).toEqual({ approve: false, owner: false });
  });

  it('quem organiza sozinho aprova e publica num passo; o espelho e a cópia pública saem juntos', async () => {
    const c = cenario();
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated', day_rules: { wo_minutes: 10, ball: 'Franklin X-40' }, edits: { apresentacao: 'Texto meu.' } } });
    const r = await call(c, 'dono', { action: 'reg_approve', content: CONTEUDO });
    expect(r.published).toBe(1);
    const pub = c.db.store.docs.get('tournaments/t1').regulation_public;
    expect(pub).toMatchObject({ version: 1, origin: 'generated', errata: [] });
    const json = c.bucket.store.get('torneio-regulamento-oficial/t1/v1.json').bytes.toString();
    expect(pub.sha256).toBe(crypto.createHash('sha256').update(json).digest('hex'));
    expect(pub.url).toContain(encodeURIComponent('torneio-regulamento-oficial/t1/v1.json'));
    const v = c.db.store.docs.get('tournament_regulation_versions/t1_v1');
    expect(v.approved_by).toEqual([{ uid: 'dono', at_ms: NOW }]);
    expect(JSON.stringify(v)).not.toContain('Dona do Torneio'); // nada guarda nome
    expect(r.names.dono).toBe('Dona do Torneio');
    expect(r.draft.status).toBe('published');
    expect(avisos(c)).toEqual([]); // a 1ª versão não avisa ninguém
  });

  it('a equipe envia; com segunda aprovação, o dono e outra pessoa; o que mudou invalida', async () => {
    const c = cenario();
    await call(c, 'eq', { action: 'reg_save', draft: { origin: 'generated', require_second: true } });
    // A equipe não aprova, só envia.
    await expect(call(c, 'eq', { action: 'reg_approve', content: CONTEUDO })).rejects.toMatchObject({ code: 'permission-denied' });
    const s = await call(c, 'eq', { action: 'reg_submit', content: CONTEUDO });
    const sha = s.draft.pending.sha256;
    expect(avisos(c).map((a) => a.user_id).sort()).toEqual(['adm', 'dono']);
    await expect(call(c, 'adm', { action: 'reg_approve', sha256: 'outro' })).rejects.toMatchObject({ code: 'aborted' });
    const a1 = await call(c, 'adm', { action: 'reg_approve', sha256: sha });
    expect(a1.published).toBeUndefined(); // falta o dono
    await expect(call(c, 'adm', { action: 'reg_approve', sha256: sha })).rejects.toMatchObject({ code: 'failed-precondition' });
    const a2 = await call(c, 'dono', { action: 'reg_approve', sha256: sha });
    expect(a2.published).toBe(1);
    expect(c.db.store.docs.get('tournament_regulation_versions/t1_v1').approved_by.map((x) => x.uid)).toEqual(['adm', 'dono']);
  });

  it('devolver volta ao rascunho com a nota e avisa quem enviou', async () => {
    const c = cenario();
    await call(c, 'eq', { action: 'reg_save', draft: { origin: 'generated' } });
    await call(c, 'eq', { action: 'reg_submit', content: CONTEUDO });
    await expect(call(c, 'dono', { action: 'reg_return', note: '' })).rejects.toMatchObject({ code: 'invalid-argument' });
    const r = await call(c, 'dono', { action: 'reg_return', note: 'Falta a bola oficial' });
    expect(r.draft).toMatchObject({ status: 'returned', return_note: 'Falta a bola oficial', return_by: 'dono' });
    expect(avisos(c).some((a) => a.user_id === 'eq' && a.origin === 'server')).toBe(true);
  });

  it('nova versão pede motivo, lista o que mudou e avisa os inscritos', async () => {
    const c = cenario();
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated' } });
    await call(c, 'dono', { action: 'reg_approve', content: CONTEUDO });
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated' } });
    const novo = { ...CONTEUDO, sections: [CONTEUDO.sections[0], { ...CONTEUDO.sections[1], blocks: [{ kind: 'p', text: 'Só vitórias.' }] }, { id: 'cx', title: 'Uniforme', custom: true, blocks: [{ kind: 'p', text: 'Camisa do clube.' }] }] };
    await expect(call(c, 'dono', { action: 'reg_approve', content: novo })).rejects.toMatchObject({ code: 'invalid-argument' });
    const r = await call(c, 'dono', { action: 'reg_approve', content: novo, reason: 'Desempate simplificado' });
    expect(r.published).toBe(2);
    expect(c.db.store.docs.get('tournament_regulation_versions/t1_v2').changes).toEqual([
      { id: 'desempate', title: 'Classificação e desempate', kind: 'changed' },
      { id: 'cx', title: 'Uniforme', kind: 'added' },
    ]);
    expect(avisos(c).map((a) => a.user_id).sort()).toEqual(['ana', 'bia']);
    expect(r.versions.map((v) => v.version)).toEqual([2, 1]);
    expect(r.current.version).toBe(2);
  });

  it('PDF externo: só da pasta de quem envia, conferido e copiado com SHA-256', async () => {
    const c = cenario();
    await expect(call(c, 'adm', { action: 'reg_save', draft: { origin: 'external_pdf', external_file: { path: PDF, name: 'reg.pdf', size: 10 } } }))
      .rejects.toMatchObject({ code: 'permission-denied' });
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'external_pdf', external_file: { path: PDF, name: 'reg.pdf', size: 10 } } });
    await expect(call(c, 'dono', { action: 'reg_approve', content: { title: 'Open' } })).rejects.toMatchObject({ code: 'failed-precondition' }); // sem conferir
    await call(c, 'dono', { action: 'reg_approve', content: { title: 'Open' }, checked: true });
    const pub = c.db.store.docs.get('tournaments/t1').regulation_public;
    expect(pub.file_sha256).toBe(crypto.createHash('sha256').update('%PDF regulamento').digest('hex'));
    expect(c.bucket.store.has(PDF)).toBe(false);
    expect(c.bucket.store.has('torneio-regulamento-oficial/t1/v1.pdf')).toBe(true);
    // A nova versão reaproveita o PDF oficial sem apagar a v1.
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'external_pdf', external_file: c.db.store.docs.get('tournament_regulations/t1').external_file } });
    await call(c, 'dono', { action: 'reg_approve', content: { title: 'Open' }, checked: true, reason: 'Data corrigida' });
    expect(c.bucket.store.has('torneio-regulamento-oficial/t1/v1.pdf')).toBe(true);
    expect(c.bucket.store.has('torneio-regulamento-oficial/t1/v2.pdf')).toBe(true);
  });

  it('errata: só quem organiza, com motivo; vai ao espelho e avisa os inscritos', async () => {
    const c = cenario();
    await expect(call(c, 'dono', { action: 'reg_errata', errata: { text: 'x', reason: 'y' } })).rejects.toMatchObject({ code: 'failed-precondition' });
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated' } });
    await call(c, 'dono', { action: 'reg_approve', content: CONTEUDO });
    await expect(call(c, 'eq', { action: 'reg_errata', errata: { text: 'Onde se lê 15, leia-se 10.', reason: 'Erro de digitação' } })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(call(c, 'dono', { action: 'reg_errata', errata: { text: 'Onde se lê 15, leia-se 10.' } })).rejects.toMatchObject({ code: 'invalid-argument' });
    await call(c, 'dono', { action: 'reg_errata', errata: { text: 'Onde se lê 15, leia-se 10.', reason: 'Erro de digitação', section_id: 'desempate' } });
    expect(c.db.store.docs.get('tournaments/t1').regulation_public.errata).toEqual([
      { text: 'Onde se lê 15, leia-se 10.', reason: 'Erro de digitação', section_id: 'desempate', at_ms: NOW },
    ]);
    expect(avisos(c).map((a) => a.user_id).sort()).toEqual(['ana', 'bia']);
  });

  it('página pública: sem conta, só publicado, sem uid; histórico e versão antiga; espelho com as impressões', async () => {
    const c = cenario();
    expect(await R.publicView(ctx(c), { id: 't1' })).toEqual({ found: false }); // nada publicado
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated', day_rules: { wo_minutes: 10 } } });
    await call(c, 'dono', { action: 'reg_approve', content: CONTEUDO });
    const pub = c.db.store.docs.get('tournaments/t1').regulation_public;
    expect(pub.fingerprints).toEqual(['apresentacao:abc12345', 'desempate:def67890']);
    expect(pub.day_rules.wo_minutes).toBe(10);
    await call(c, 'dono', { action: 'reg_approve', content: { ...CONTEUDO, title: 'Open de Verão 2' }, reason: 'Novo horário' });
    const v = await R.publicView(ctx(c), { id: 't1' });
    expect(v).toMatchObject({ found: true, version: 2, current_version: 2, reason: 'Novo horário', tournament: { id: 't1', name: 'Open de Verão' } });
    expect(v.history.map((h) => h.version)).toEqual([2, 1]);
    expect(JSON.stringify(v)).not.toContain('dono'); // nenhum uid
    expect((await R.publicView(ctx(c), { id: 't1', version: 1 })).content.title).toBe('Open de Verão');
    expect(await R.publicView(ctx(c), { id: 't1', version: 9 })).toEqual({ found: false });
    const avisoNovo = avisos(c).find((a) => a.title || a.message);
    expect(avisoNovo.link).toBe('/torneios/t1/regulamento');
    c.db.store.docs.set('tournaments/t1', { ...c.db.store.docs.get('tournaments/t1'), status: 'draft' });
    expect(await R.publicView(ctx(c), { id: 't1' })).toEqual({ found: false });
    c.db.store.docs.set('tournaments/t1', { ...c.db.store.docs.get('tournaments/t1'), status: 'published' });
    c.db.store.docs.set('platform_settings/global', { feature_flags: {} });
    expect(await R.publicView(ctx(c), { id: 't1' })).toEqual({ found: false });
  });

  it('torneio chancelado: a federação também aprova, e só a equipe de competições DELA', async () => {
    const c = cenario({ tournament_regulation: true, federations: true });
    c.db.store.docs.set('tournaments/t1', { ...c.db.store.docs.get('tournaments/t1'), federation_id: 'fgp', federation_sanction: { status: 'approved', federation_acronym: 'FGP' } });
    c.db.store.docs.set('federation_staff/fgp_comp', { federation_id: 'fgp', user_id: 'comp', role: 'competitions' });
    c.db.store.docs.set('federation_staff/fgp_fin', { federation_id: 'fgp', user_id: 'fin', role: 'treasurer' });
    c.db.store.docs.set('federation_staff/out_outra', { federation_id: 'out', user_id: 'outra', role: 'competitions' });
    const fed = (uid, data) => M.manage(ctx(c), { uid }, { federationId: 'fgp', ...data });
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated' } });
    // O dono aprova: não publica, falta a federação — e ela é avisada.
    const a = await call(c, 'dono', { action: 'reg_approve', content: CONTEUDO });
    expect(a.published).toBeUndefined();
    expect(a.federation).toEqual({ id: 'fgp', name: 'FGP', approved: false, waiting: true });
    expect(avisos(c).map((x) => x.user_id)).toEqual(['comp']);
    expect(avisos(c)[0].link).toBe('/federacoes/fgp/gerir?aba=chancelas');
    // Sem a permissão, ou de outra federação: recusado.
    await expect(fed('fin', { action: 'reg_fed_list' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(M.manage(ctx(c), { uid: 'outra' }, { federationId: 'out', action: 'reg_fed_approve', id: 't1', sha256: 'x' })).rejects.toMatchObject({ code: 'not-found' });
    const lista = await fed('comp', { action: 'reg_fed_list' });
    expect(lista.items).toHaveLength(1);
    expect(lista.items[0]).toMatchObject({ id: 't1', organizer_done: true, federation_done: false });
    const sha = lista.items[0].pending.sha256;
    await expect(fed('comp', { action: 'reg_fed_approve', id: 't1', sha256: 'outro' })).rejects.toMatchObject({ code: 'aborted' });
    const r = await fed('comp', { action: 'reg_fed_approve', id: 't1', sha256: sha });
    expect(r.published).toBe(1);
    expect(r.items).toEqual([]);
    expect(c.db.store.docs.get('tournament_regulation_versions/t1_v1').approved_by.map((x) => x.uid)).toEqual(['dono', 'comp']);
    // Sem a flag das federações, nada disso existe.
    c.db.store.docs.set('platform_settings/global', { feature_flags: { tournament_regulation: true } });
    await expect(fed('comp', { action: 'reg_fed_list' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });

  it('a federação pode aprovar antes e devolver com nota', async () => {
    const c = cenario({ tournament_regulation: true, federations: true });
    c.db.store.docs.set('tournaments/t1', { ...c.db.store.docs.get('tournaments/t1'), federation_id: 'fgp', federation_sanction: { status: 'approved' } });
    c.db.store.docs.set('federation_staff/fgp_comp', { federation_id: 'fgp', user_id: 'comp', role: 'competitions' });
    const fed = (uid, data) => M.manage(ctx(c), { uid }, { federationId: 'fgp', ...data });
    await call(c, 'eq', { action: 'reg_save', draft: { origin: 'generated' } });
    const s = await call(c, 'eq', { action: 'reg_submit', content: CONTEUDO });
    const sha = s.draft.pending.sha256;
    const f = await fed('comp', { action: 'reg_fed_approve', id: 't1', sha256: sha });
    expect(f.published).toBeUndefined();
    await expect(fed('comp', { action: 'reg_fed_approve', id: 't1', sha256: sha })).rejects.toMatchObject({ code: 'failed-precondition' });
    expect((await call(c, 'dono', { action: 'reg_approve', sha256: sha })).published).toBe(1);
    // Nova versão: a federação devolve.
    await call(c, 'eq', { action: 'reg_submit', content: { ...CONTEUDO, title: 'v2' }, reason: 'Novo horário' });
    await expect(fed('comp', { action: 'reg_fed_return', id: 't1', note: '' })).rejects.toMatchObject({ code: 'invalid-argument' });
    await fed('comp', { action: 'reg_fed_return', id: 't1', note: 'Falta o antidoping' });
    expect(c.db.store.docs.get('tournament_regulations/t1')).toMatchObject({ status: 'returned', return_note: 'Falta o antidoping', return_federation: true });
    // O PDF próprio que espera aprovação chega à federação pela resposta.
    await expect(fed('comp', { action: 'reg_fed_file', id: 't1' })).rejects.toMatchObject({ code: 'not-found' });
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'external_pdf', external_file: { path: PDF, name: 'reg.pdf', size: 10 } } });
    await call(c, 'dono', { action: 'reg_submit', content: { title: 'Open', subtitle: '' }, reason: 'PDF da FGP' });
    const arq = await fed('comp', { action: 'reg_fed_file', id: 't1' });
    expect(Buffer.from(arq.base64, 'base64').toString()).toBe('%PDF regulamento');
  });

  it('o torneio apagado leva o regulamento e as cópias', async () => {
    const c = cenario();
    await call(c, 'dono', { action: 'reg_save', draft: { origin: 'generated' } });
    await call(c, 'dono', { action: 'reg_approve', content: CONTEUDO });
    await R.cleanupRegulation(ctx(c), 't1');
    expect(c.db.store.docs.has('tournament_regulations/t1')).toBe(false);
    expect(c.db.store.docs.has('tournament_regulation_versions/t1_v1')).toBe(false);
    expect(c.bucket.store.has('torneio-regulamento-oficial/t1/v1.json')).toBe(false);
  });
});
