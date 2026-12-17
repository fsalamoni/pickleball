/**
 * PARCEIROS E CONTRATOS do evento (docs/65 §5): só quem organiza; parcela paga
 * entra sozinha nas contas do evento (e a que falta, prevista); contas fechadas
 * travam o dinheiro; parcela paga não some nem impede apagar calado.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const M = require('./eventManage.js');
const F = require('./eventFinance.js');
const Pa = require('./eventPartners.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 11, 16, 15, 0, 0);
const HORA = 60 * 60 * 1000;
const PE = 'person_event';

function cenario(flags = { events_for_all: true, event_partners: true, event_finance: true }) {
  return createFakeDb({
    'platform_settings/global': { feature_flags: flags },
    'users/dono': { full_name: 'Dona Ana' },
    'users/bia': { full_name: 'Bia' },
  });
}
const ctx = (db, now = NOW) => ({ db, now, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {}, error() {} } });
const chamar = (db, uid, data) => M.manage(ctx(db), { uid }, data);
const fin = (db, uid, id, data) => F.finance(ctx(db), { uid }, { kind: PE, id, ...data });

async function evento(db) {
  const { id } = await chamar(db, 'dono', { action: 'pe_create', event: { title: 'Open de verão', starts_ms: NOW + 30 * 24 * HORA, city: 'Porto Alegre', state: 'rs' } });
  return id;
}

const PATROCINIO = {
  name: 'Loja do Saque', type: 'sponsor', status: 'closed', tier: 'Ouro',
  contact: { person: 'Rui', phone: '51 99999-0000', email: 'Rui@Loja.com', site: 'https://loja.com' },
  installments: [{ due: '2026-12-01', amount_cents: 50000 }, { due: '2027-01-10', amount_cents: 50000 }],
  counterparts: [{ text: 'Logo na camiseta', due: '2026-12-10' }],
};

describe('parceiros do evento', () => {
  it('só quem organiza, e só com a flag', async () => {
    const db = cenario();
    const id = await evento(db);
    await expect(chamar(db, 'bia', { action: 'partners_list', kind: PE, id })).rejects.toThrow(/organiza/);
    db.store.docs.set('platform_settings/global', { feature_flags: { events_for_all: true } });
    await expect(chamar(db, 'dono', { action: 'partners_list', kind: PE, id })).rejects.toThrow(/disponíveis/);
  });

  it('cadastra, marca o pagamento e as contas do evento somam sozinhas', async () => {
    const db = cenario();
    const id = await evento(db);
    const { partner_id: pid } = await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: PATROCINIO });
    const salvo = db.store.docs.get(`event_partners/person_event_${id}__${pid}`);
    expect(salvo).toMatchObject({ target_key: `person_event_${id}`, money: 'receive', category: 'sponsorship', tier: 'Ouro' });
    expect(salvo.contact.email).toBe('rui@loja.com');
    const l = await chamar(db, 'dono', { action: 'partners_list', kind: PE, id });
    expect(l.partners[0]).not.toHaveProperty('target_key');
    // 01/12 venceu sem pagar: atrasada; a contrapartida de 10/12 também.
    expect(l.summary).toMatchObject({ count: 1, to_receive_cents: 100000, overdue_installments: 1, late_counterparts: 1 });

    await chamar(db, 'dono', { action: 'partner_pay', kind: PE, id, partner_id: pid, installment_id: 'p1', date: '2026-12-05' });
    await expect(chamar(db, 'dono', { action: 'partner_pay', kind: PE, id, partner_id: pid, installment_id: 'p2', date: '2027-01-01' })).rejects.toThrow(/futuro/);
    await chamar(db, 'dono', { action: 'partner_counterpart', kind: PE, id, partner_id: pid, counterpart_id: 'c1' });

    await fin(db, 'dono', id, { action: 'save', settings: { enabled: true, categories: [{ id: 'a', name: 'Atleta', price_cents: 1000 }] } });
    const f = await fin(db, 'dono', id, { action: 'get' });
    const auto = f.ledger.filter((x) => x.auto);
    expect(auto.map((x) => [x.auto, x.amount_cents, x.planned])).toEqual([['partner_planned', 50000, true], ['partner', 50000, false]]);
    expect(f.accounts).toMatchObject({ other_income_cents: 50000, planned_income_cents: 50000 });
    expect(f.accounts.income_by_category).toMatchObject({ sponsorship: 50000 });
  });

  it('parcela paga não muda nem some; apagar o parceiro pede desfazer antes', async () => {
    const db = cenario();
    const id = await evento(db);
    const { partner_id: pid } = await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: PATROCINIO });
    await chamar(db, 'dono', { action: 'partner_pay', kind: PE, id, partner_id: pid, installment_id: 'p1' });
    const s = db.store.docs.get(`event_partners/person_event_${id}__${pid}`);
    const mudar = { ...PATROCINIO, installments: [{ id: 'p1', due: '2026-12-01', amount_cents: 1 }, s.installments[1]] };
    await expect(chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner_id: pid, partner: mudar })).rejects.toThrow(/desfaça/);
    await expect(chamar(db, 'dono', { action: 'partner_delete', kind: PE, id, partner_id: pid })).rejects.toThrow(/desfaça/);
    // O evento com parcela paga não é excluído: cancela.
    await expect(chamar(db, 'dono', { action: 'pe_delete', id })).rejects.toThrow(/cancele/);
    await chamar(db, 'dono', { action: 'partner_pay', kind: PE, id, partner_id: pid, installment_id: 'p1', undo: true });
    await chamar(db, 'dono', { action: 'partner_delete', kind: PE, id, partner_id: pid });
    expect(db.store.docs.get(`event_partners/person_event_${id}__${pid}`)).toBeUndefined();
  });

  it('com as contas fechadas o dinheiro não muda, mas o resto sim', async () => {
    const db = cenario();
    const id = await evento(db);
    const { partner_id: pid } = await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: PATROCINIO });
    db.store.docs.set(`event_finance/person_event_${id}`, { closing: { closed_ms: NOW } });
    await expect(chamar(db, 'dono', { action: 'partner_pay', kind: PE, id, partner_id: pid, installment_id: 'p1' })).rejects.toThrow(/fechadas/);
    const s = db.store.docs.get(`event_partners/person_event_${id}__${pid}`);
    await expect(chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner_id: pid, partner: { ...s, status: 'declined' } })).rejects.toThrow(/fechadas/);
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner_id: pid, partner: { ...s, notes: 'Renovar em 2027' } });
    expect(db.store.docs.get(`event_partners/person_event_${id}__${pid}`).notes).toBe('Renovar em 2027');
  });

  it('responsável só da organização ou da equipe; a exclusão de conta solta', async () => {
    const db = cenario();
    const id = await evento(db);
    const { partner_id: pid } = await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { name: 'Gráfica', type: 'supplier', responsible_uid: 'bia' } });
    expect(db.store.docs.get(`event_partners/person_event_${id}__${pid}`).responsible_uid).toBe('');
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner_id: pid, partner: { name: 'Gráfica', type: 'supplier', responsible_uid: 'dono' } });
    const d = db.store.docs.get(`event_partners/person_event_${id}__${pid}`);
    expect(d).toMatchObject({ responsible_uid: 'dono', responsible_name: 'Dona Ana', money: 'pay', category: 'balls' });
    expect(Pa.patchPartner(d, 'dono')).toEqual({ responsible_uid: '', responsible_name: '' });
    expect(Pa.patchPartner(d, 'bia')).toBeNull();
  });

  it('as cotas de patrocínio: só quem organiza grava, a lista devolve e duplicar leva (docs/65 §8.5)', async () => {
    const db = cenario();
    const id = await evento(db);
    const tiers = [{ name: 'Master', amount_cents: 300000, counterparts: ['Nome no evento', 'Logo na camiseta'] }, { name: 'Apoio' }];
    await expect(chamar(db, 'bia', { action: 'partner_tiers_save', kind: PE, id, tiers })).rejects.toThrow(/organiza/);
    await expect(chamar(db, 'dono', { action: 'partner_tiers_save', kind: PE, id, tiers: [{ name: 'A' }, { name: 'a' }] })).rejects.toThrow(/nome/);
    const r = await chamar(db, 'dono', { action: 'partner_tiers_save', kind: PE, id, tiers });
    expect(r.tiers.map((x) => x.id)).toEqual(['t1', 't2']);
    expect(db.store.docs.get(`event_ops/person_event_${id}`).partner_tiers[0]).toMatchObject({ name: 'Master', amount_cents: 300000 });
    expect((await chamar(db, 'dono', { action: 'partners_list', kind: PE, id })).tiers).toEqual(r.tiers);
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { name: 'Gráfica', type: 'supplier', segment: 'Camisetas' } });
    expect((await chamar(db, 'dono', { action: 'partners_list', kind: PE, id })).partners[0].segment).toBe('Camisetas');
    const novo = await evento(db);
    await chamar(db, 'dono', { action: 'copy_from', kind: PE, id: novo, from: id, include: ['partners'] });
    expect(db.store.docs.get(`event_ops/person_event_${novo}`).partner_tiers).toEqual(r.tiers);
  });

  it('excluir o evento leva os parceiros junto', async () => {
    const db = cenario();
    const id = await evento(db);
    const { partner_id: pid } = await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { name: 'Rádio', type: 'media' } });
    await chamar(db, 'dono', { action: 'pe_delete', id });
    expect(db.store.docs.get(`event_partners/person_event_${id}__${pid}`)).toBeUndefined();
  });

  it('a vitrine: só o patrocínio fechado e marcado vai ao evento e ao torneio', async () => {
    const db = cenario();
    const id = await evento(db);
    const LOGO = 'https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/uploads%2Fdono%2Fpatrocinio%2Flogo.png?alt=media';
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { ...PATROCINIO, show_public: true, logo_url: LOGO, presents: 'event' } });
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { name: 'Em conversa', type: 'sponsor', status: 'talking', show_public: true } });
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { name: 'Fornecedor', type: 'supplier', status: 'closed', show_public: true } });
    const ev = db.store.docs.get(`person_events/${id}`);
    expect(ev.sponsors).toHaveLength(1);
    expect(ev.sponsors[0]).toMatchObject({ name: 'Loja do Saque', presents: 'event', logo_url: LOGO, link: 'https://loja.com', tier: 'Ouro' });
    expect(ev.sponsors[0]).not.toHaveProperty('contact');
    expect(ev.sponsors[0]).not.toHaveProperty('installments');
    // O torneio criado depois já nasce com a vitrine; solto do evento, perde.
    const { tournament_id: tid } = await chamar(db, 'dono', { action: 'pe_tournament', id, create: true });
    expect(db.store.docs.get(`tournaments/${tid}`).sponsors).toHaveLength(1);
    const g = await chamar(db, 'dono', { action: 'pe_get', id });
    expect(g.event.sponsors).toHaveLength(1);
    await chamar(db, 'dono', { action: 'pe_detach_tournament', id });
    expect(db.store.docs.get(`tournaments/${tid}`).sponsors).toBeUndefined();
    // Logo de fora da pasta de patrocínio é recusada.
    await expect(chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { name: 'Marca X', type: 'sponsor', logo_url: 'https://exemplo.com/a.png' } })).rejects.toThrow(/logo/);
  });

  it('o relatório ao patrocinador: só contagens do evento, do torneio e da modalidade que ele apresenta', async () => {
    const db = cenario();
    const id = await evento(db);
    const { tournament_id: tid } = await chamar(db, 'dono', { action: 'pe_tournament', id, create: true });
    const docs = {
      'tournament_modalities/m1': { tournament_id: tid, name: 'Mista 3.5' },
      'tournament_modalities/m2': { tournament_id: tid, name: 'Masculina' },
      'tournament_registrations/r1': { tournament_id: tid, modality_id: 'm1', status: 'confirmed', player_a_user_id: 'a', player_b_user_id: 'b' },
      'tournament_registrations/r2': { tournament_id: tid, modality_id: 'm2', status: 'checked_in', player_a_user_id: 'a', player_b_user_id: 'c' },
      'tournament_registrations/r3': { tournament_id: tid, modality_id: 'm2', status: 'cancelled', player_a_user_id: 'd' },
      'tournament_matches/j1': { tournament_id: tid, modality_id: 'm1', status: 'finished' },
      'tournament_matches/j2': { tournament_id: tid, modality_id: 'm2', status: 'scheduled' },
      [`person_event_people/${id}_a`]: { event_id: id, user_id: 'a', status: 'going' },
      [`person_event_people/${id}_x`]: { event_id: id, user_id: 'x', status: 'maybe' },
    };
    Object.entries(docs).forEach(([k, v]) => db.store.docs.set(k, v));
    await chamar(db, 'dono', { action: 'partner_save', kind: PE, id, partner: { ...PATROCINIO, presents: 'modality', modality_id: 'm1' } });
    const { partners } = await chamar(db, 'dono', { action: 'partners_list', kind: PE, id });
    const r = await chamar(db, 'dono', { action: 'partner_report', kind: PE, id, partner_id: partners[0].id });
    expect(r.numbers).toEqual({ going: 1, registrations: 2, athletes: 3, matches_played: 1, modalities: 2, modality: { name: 'Mista 3.5', registrations: 1, athletes: 2, matches_played: 1 } });
    await expect(chamar(db, 'outro', { action: 'partner_report', kind: PE, id, partner_id: partners[0].id })).rejects.toThrow();
  });
});
