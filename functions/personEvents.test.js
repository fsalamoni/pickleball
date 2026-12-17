/**
 * O EVENTO DE PESSOA no servidor (docs/65 §2): qualquer conta cria com a
 * flag, nasce rascunho, "Organizado por" é só atribuição conferida, a lista
 * da região só leva o publicado aberto, as vagas valem numa transação, o
 * evento só para convidados barra quem não foi chamado, e o admin oculta.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 16, 15, 0, 0);
const DIA = 24 * 60 * 60 * 1000;

function cenario({ flag = true } = {}) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: { events_for_all: flag } },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
    'users/caio': { full_name: 'Caio' },
    'users/duda': { full_name: 'Duda' },
    'users/adm': { full_name: 'Admin' },
    'clubs/c1': { name: 'Clube Um' },
    'club_members/c1_dono': { club_id: 'c1', user_id: 'dono', role: 'admin' },
    'club_members/c1_bia': { club_id: 'c1', user_id: 'bia', role: 'member' },
  });
}
const ctx = (db) => ({ db, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const quem = (uid) => ({ uid, isPlatformAdmin: uid === 'adm' });
const chamar = (db, uid, data) => M.manage(ctx(db), quem(uid), data);
const doc = (db, p) => db.store.docs.get(p);
const avisos = (db, uid) => [...db.store.docs.entries()].filter(([p, d]) => p.startsWith('notifications/') && d.user_id === uid).map(([, d]) => d);
const evento = (extra = {}) => ({ title: 'Festa de fim de ano', starts_ms: NOW + 7 * DIA, city: 'Porto Alegre', state: 'rs', ...extra });

async function criar(db, uid = 'dono', extra = {}, organizer) {
  const r = await chamar(db, uid, { action: 'pe_create', event: evento(extra), organizer });
  return r.id;
}

describe('evento de pessoa: criar e publicar', () => {
  it('qualquer conta cria com a flag; nasce rascunho, organizado pela própria pessoa', async () => {
    const db = cenario();
    const id = await criar(db, 'bia');
    expect(doc(db, `person_events/${id}`)).toMatchObject({
      status: 'draft', listed: false, owner_uid: 'bia', state: 'RS', organizer: { type: 'athlete', id: 'bia', name: 'Bia' },
    });
    await expect(chamar(db, 'caio', { action: 'pe_get', id })).rejects.toThrow(/aberto/);
    expect((await chamar(db, 'bia', { action: 'pe_get', id })).role).toEqual({ organizer: true, owner: true, staff: null, admins: [], grants: [] });
  });

  it('sem a flag ninguém cria (o admin da plataforma sim); o que existe segue', async () => {
    const db = cenario({ flag: false });
    await expect(criar(db, 'bia')).rejects.toThrow(/liberada/);
    const id = await criar(db, 'adm');
    await chamar(db, 'adm', { action: 'pe_publish', id });
    expect((await chamar(db, 'bia', { action: 'pe_get', id })).event.status).toBe('published');
  });

  it('"Organizado por" um clube só para quem administra o clube', async () => {
    const db = cenario();
    const id = await criar(db, 'dono', {}, { type: 'club', id: 'c1' });
    expect(doc(db, `person_events/${id}`).organizer).toEqual({ type: 'club', id: 'c1', name: 'Clube Um' });
    await expect(criar(db, 'bia', {}, { type: 'club', id: 'c1' })).rejects.toThrow(/responde/);
  });

  it('valida o que entra: nome curto e fim antes do começo', async () => {
    const db = cenario();
    await expect(criar(db, 'bia', { title: 'ab' })).rejects.toThrow(/3 letras/);
    await expect(criar(db, 'bia', { ends_ms: NOW })).rejects.toThrow(/fim/);
  });

  it('publicado e aberto entra na região; só convidados e oculto, não', async () => {
    const db = cenario();
    const aberto = await criar(db);
    const fechado = await criar(db, 'dono', { visibility: 'invite' });
    await chamar(db, 'dono', { action: 'pe_publish', id: aberto });
    await chamar(db, 'dono', { action: 'pe_publish', id: fechado });
    const regiao = await chamar(db, 'caio', { action: 'pe_list', scope: 'region' });
    expect(regiao.events.map((e) => e.id)).toEqual([aberto]);
    const meus = await chamar(db, 'dono', { action: 'pe_list', scope: 'mine' });
    expect(meus.events.map((e) => e.id).sort()).toEqual([aberto, fechado].sort());
  });

  it('o evento que já passou sai da região', async () => {
    const db = cenario();
    const id = await criar(db, 'dono', { starts_ms: NOW - 3 * DIA });
    await chamar(db, 'dono', { action: 'pe_publish', id });
    expect((await chamar(db, 'caio', { action: 'pe_list', scope: 'region' })).events).toEqual([]);
  });
});

describe('evento de pessoa: quem vai', () => {
  it('"Vou" e "Não vou" contam as vagas numa transação', async () => {
    const db = cenario();
    const id = await criar(db, 'dono', { capacity: 1 });
    await expect(chamar(db, 'bia', { action: 'pe_attend', id, going: true })).rejects.toThrow(/aberto|publicado/);
    await chamar(db, 'dono', { action: 'pe_publish', id });
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    expect(doc(db, `person_events/${id}`).going_count).toBe(1);
    await expect(chamar(db, 'caio', { action: 'pe_attend', id, going: true })).rejects.toThrow(/vagas/);
    await chamar(db, 'bia', { action: 'pe_attend', id, going: false });
    expect(doc(db, `person_events/${id}`).going_count).toBe(0);
    await chamar(db, 'caio', { action: 'pe_attend', id, going: true });
    const g = await chamar(db, 'bia', { action: 'pe_get', id });
    expect(g.people.map((p) => p.uid)).toEqual(['caio']);
    expect((await chamar(db, 'caio', { action: 'pe_list', scope: 'going' })).events[0]).toMatchObject({ id, my_status: 'going' });
  });

  it('só convidados: quem não foi chamado nem vê; o convite do rascunho é avisado ao publicar', async () => {
    const db = cenario();
    const id = await criar(db, 'dono', { visibility: 'invite' });
    await chamar(db, 'dono', { action: 'pe_invite', id, uids: ['bia'] });
    expect(avisos(db, 'bia')).toHaveLength(0);
    await chamar(db, 'dono', { action: 'pe_publish', id });
    expect(avisos(db, 'bia')[0]).toMatchObject({ link: `/eventos/${id}`, origin: 'server' });
    await expect(chamar(db, 'caio', { action: 'pe_get', id })).rejects.toThrow(/aberto/);
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    expect(doc(db, `person_event_people/${id}_bia`).status).toBe('going');
  });

  it('a página pode esconder quem vai (quem organiza continua vendo)', async () => {
    const db = cenario();
    const id = await criar(db, 'dono', { page: { show_people: false } });
    await chamar(db, 'dono', { action: 'pe_publish', id });
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    expect((await chamar(db, 'caio', { action: 'pe_get', id })).people).toBeUndefined();
    expect((await chamar(db, 'dono', { action: 'pe_get', id })).people).toHaveLength(1);
  });

  it('quem organiza tira alguém da lista e a contagem acompanha', async () => {
    const db = cenario();
    const id = await criar(db);
    await chamar(db, 'dono', { action: 'pe_publish', id });
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    await expect(chamar(db, 'caio', { action: 'pe_remove', id, uid: 'bia' })).rejects.toThrow(/organiza/);
    await chamar(db, 'dono', { action: 'pe_remove', id, uid: 'bia' });
    expect(doc(db, `person_events/${id}`).going_count).toBe(0);
    expect(doc(db, `person_event_people/${id}_bia`)).toBeUndefined();
  });
});

describe('evento de pessoa: voltar, cancelar e apagar', () => {
  it('com gente confirmada não volta a rascunho nem apaga; cancelar avisa quem ia', async () => {
    const db = cenario();
    const id = await criar(db);
    await chamar(db, 'dono', { action: 'pe_publish', id });
    await chamar(db, 'bia', { action: 'pe_attend', id, going: true });
    await expect(chamar(db, 'dono', { action: 'pe_unpublish', id })).rejects.toThrow(/cancele/);
    await expect(chamar(db, 'dono', { action: 'pe_delete', id })).rejects.toThrow(/cancele/);
    await expect(chamar(db, 'dono', { action: 'pe_cancel', id, reason: 'x' })).rejects.toThrow(/motivo/);
    await chamar(db, 'dono', { action: 'pe_cancel', id, reason: 'Chuva forte prevista' });
    expect(doc(db, `person_events/${id}`)).toMatchObject({ status: 'cancelled', listed: false });
    expect(avisos(db, 'bia')[0].message).toContain('Chuva forte prevista');
    await expect(chamar(db, 'caio', { action: 'pe_attend', id, going: true })).rejects.toThrow(/cancelado/);
  });

  it('sem ninguém confirmado, o dono apaga o evento e as fichas', async () => {
    const db = cenario();
    const id = await criar(db);
    await chamar(db, 'dono', { action: 'pe_invite', id, uids: ['bia'] });
    await chamar(db, 'dono', { action: 'pe_delete', id });
    expect(doc(db, `person_events/${id}`)).toBeUndefined();
    expect(doc(db, `person_event_people/${id}_bia`)).toBeUndefined();
  });
});

describe('evento de pessoa: denúncia e moderação', () => {
  it('denunciar uma vez; o admin oculta com motivo, avisa o dono e o evento sai da região', async () => {
    const db = cenario();
    const id = await criar(db);
    await chamar(db, 'dono', { action: 'pe_publish', id });
    await chamar(db, 'bia', { action: 'pe_report', id, reason: 'spam' });
    await chamar(db, 'bia', { action: 'pe_report', id, reason: 'fake' });
    await expect(chamar(db, 'dono', { action: 'pe_report', id, reason: 'spam' })).rejects.toThrow(/próprio/);
    const lista = await chamar(db, 'adm', { action: 'pe_admin_list' });
    expect(lista.events[0]).toMatchObject({ id, reports_count: 1, reasons: ['spam'] });
    await expect(chamar(db, 'bia', { action: 'pe_admin_list' })).rejects.toThrow(/admin/);
    await expect(chamar(db, 'adm', { action: 'pe_admin_hide', id, hidden: true })).rejects.toThrow(/motivo/);
    await chamar(db, 'adm', { action: 'pe_admin_hide', id, hidden: true, reason: 'Propaganda enganosa' });
    expect(avisos(db, 'dono')[0].message).toContain('Propaganda enganosa');
    expect((await chamar(db, 'caio', { action: 'pe_list', scope: 'region' })).events).toEqual([]);
    await expect(chamar(db, 'caio', { action: 'pe_get', id })).rejects.toThrow(/aberto/);
    // O dono continua vendo, com o motivo.
    expect((await chamar(db, 'dono', { action: 'pe_get', id })).event).toMatchObject({ hidden: true, hidden_reason: 'Propaganda enganosa' });
    await chamar(db, 'adm', { action: 'pe_admin_hide', id, hidden: false });
    expect(doc(db, `person_events/${id}`)).toMatchObject({ hidden: false, listed: true, reports: [] });
  });
});
