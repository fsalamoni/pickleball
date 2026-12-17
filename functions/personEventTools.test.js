/**
 * As ferramentas do evento no EVENTO DE PESSOA (docs/65 §2.4): o mural, o
 * financeiro e o convite por link aceitam `person_event` com as mesmas
 * permissões da página (quem organiza, quem vai); o link abre o evento "só
 * convidados" e o "Vou" pelo link é a mesma conta das vagas; apagar o evento
 * leva as ferramentas junto, mas nunca dinheiro registrado.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const W = require('./eventWall.js');
const F = require('./eventFinance.js');
const I = require('./eventInvite.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 17, 15, 0, 0);
const DIA = 24 * 60 * 60 * 1000;

function cenario() {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { events_for_all: true, event_wall: true, event_finance: true, event_invite_links: true } },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'users/caio': { full_name: 'Caio' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const quem = (uid) => ({ uid });
const pe = (db, uid, data) => M.manage(ctx(db), quem(uid), data);
const mural = (db, uid, id, data) => W.wall(ctx(db), quem(uid), { kind: 'person_event', id, ...data });
const fin = (db, uid, id, data) => F.finance(ctx(db), quem(uid), { kind: 'person_event', id, ...data });
const convite = (db, uid, data) => I.invite(ctx(db), uid ? quem(uid) : null, data);
const doc = (db, p) => db.store.docs.get(p);

async function publicado(db, extra = {}) {
  const { id } = await pe(db, 'dono', { action: 'pe_create', event: { title: 'Churrasco do grupo', starts_ms: NOW + 7 * DIA, city: 'Recife', state: 'PE', ...extra } });
  await pe(db, 'dono', { action: 'pe_publish', id });
  return id;
}

const AJUSTES = {
  enabled: true, pix_key: 'ana@pix.com', receiver_name: 'Ana', city: 'Recife',
  categories: [{ id: 'adulto', name: 'Adulto', price_cents: 5000, kind: 'adult', plays: true }],
  extras: [], treasurers: [], transparency: 'staff',
};

describe('evento de pessoa: mural', () => {
  it('quem organiza liga (o sinal vai ao evento); quem vai publica; quem só vê lê', async () => {
    const db = cenario();
    const id = await publicado(db);
    await expect(mural(db, 'bia', id, { action: 'list' })).rejects.toThrow(/desligado/);
    await mural(db, 'dono', id, { action: 'settings', settings: { enabled: true } });
    expect(doc(db, `person_events/${id}`).wall_on).toBe(true);
    expect((await pe(db, 'bia', { action: 'pe_get', id })).event.wall_on).toBe(true);
    await expect(mural(db, 'caio', id, { action: 'post', text: 'oi' })).rejects.toMatchObject({ code: 'permission-denied' });
    await pe(db, 'bia', { action: 'pe_attend', id, going: true });
    await mural(db, 'bia', id, { action: 'post', text: 'Levo a sobremesa!' });
    const l = await mural(db, 'caio', id, { action: 'list' });
    expect(l.posts.map((p) => p.text)).toEqual(['Levo a sobremesa!']);
  });
});

describe('evento de pessoa: financeiro', () => {
  it('quem organiza liga; só quem vai escolhe; o aviso à organização leva à gestão', async () => {
    const db = cenario();
    const id = await publicado(db);
    await expect(fin(db, 'bia', id, { action: 'save', settings: AJUSTES })).rejects.toThrow(/organiza/);
    await fin(db, 'dono', id, { action: 'save', settings: AJUSTES });
    expect(doc(db, `person_events/${id}`).finance_on).toBe(true);
    await expect(fin(db, 'bia', id, { action: 'choose', lines: [{ cat: 'adulto', qty: 1 }] })).rejects.toThrow(/participa/);
    await pe(db, 'bia', { action: 'pe_attend', id, going: true });
    const r = await fin(db, 'bia', id, { action: 'choose', lines: [{ cat: 'adulto', qty: 1 }] });
    expect(r.due.amount_cents).toBe(5000);
    await fin(db, 'bia', id, { action: 'declare' });
    const aviso = [...db.store.docs.values()].find((d) => d.user_id === 'dono' && d.link);
    expect(aviso.link).toBe(`/eventos/${id}/gerir?aba=financeiro`);
  });

  it('com dinheiro registrado o evento não se apaga; sem nada, as ferramentas saem junto', async () => {
    const db = cenario();
    const id = await publicado(db);
    await fin(db, 'dono', id, { action: 'save', settings: AJUSTES });
    await pe(db, 'bia', { action: 'pe_attend', id, going: true });
    await fin(db, 'bia', id, { action: 'choose', lines: [{ cat: 'adulto', qty: 1 }] });
    await pe(db, 'bia', { action: 'pe_attend', id, going: false });
    await expect(pe(db, 'dono', { action: 'pe_delete', id })).rejects.toThrow(/financeiro/);

    const id2 = await publicado(db);
    await mural(db, 'dono', id2, { action: 'settings', settings: { enabled: true } });
    await mural(db, 'dono', id2, { action: 'post', text: 'Bem-vindos' });
    await convite(db, 'dono', { action: 'link_create', kind: 'person_event', id: id2 });
    await pe(db, 'dono', { action: 'pe_delete', id: id2 });
    const sobrou = [...db.store.docs.entries()].filter(([p, d]) => d.wall === `person_event_${id2}` || d.target === `person_event_${id2}` || p === `walls/person_event_${id2}`);
    expect(sobrou).toEqual([]);
  });
});

describe('evento de pessoa: convite por link', () => {
  it('só com o evento no ar; o link abre o "só convidados" e o "Vou" respeita as vagas', async () => {
    const db = cenario();
    const { id: rascunho } = await pe(db, 'dono', { action: 'pe_create', event: { title: 'Rascunho', starts_ms: NOW + DIA } });
    await expect(convite(db, 'dono', { action: 'link_create', kind: 'person_event', id: rascunho })).rejects.toThrow(/Publique/);

    const id = await publicado(db, { visibility: 'invite', capacity: 1 });
    await expect(convite(db, 'bia', { action: 'link_create', kind: 'person_event', id })).rejects.toMatchObject({ code: 'permission-denied' });
    const { link } = await convite(db, 'dono', { action: 'link_create', kind: 'person_event', id });
    await expect(pe(db, 'bia', { action: 'pe_get', id })).rejects.toThrow(/aberto/);

    const semConta = await convite(db, null, { action: 'peek', token: link.token });
    expect(semConta).toMatchObject({ valid: true, kind: 'person_event', title: 'Churrasco do grupo', event_id: id, my: null });

    const p = await convite(db, 'bia', { action: 'peek', token: link.token });
    expect(p.my).toEqual({ status: 'invited', organizer: false });
    expect((await pe(db, 'bia', { action: 'pe_get', id })).event.title).toBe('Churrasco do grupo');

    expect(await convite(db, 'bia', { action: 'respond', token: link.token, answer: 'going' })).toEqual({ kind: 'person_event', status: 'going', event_id: id });
    expect(doc(db, `person_event_people/${id}_bia`)).toMatchObject({ status: 'going', source: 'link' });
    expect(doc(db, `person_events/${id}`).going_count).toBe(1);
    await expect(convite(db, 'caio', { action: 'respond', token: link.token, answer: 'going' })).rejects.toThrow(/vagas/);
  });
});
