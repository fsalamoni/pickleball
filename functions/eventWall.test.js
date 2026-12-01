/**
 * Mural do evento no SERVIDOR contra um Firestore falso: quem vê e quem
 * publica (as permissões de quem lê o evento), fotos só da própria pasta,
 * curtir, comentar com aviso ao autor, denúncia que oculta na terceira pessoa,
 * moderação de quem organiza, o dia de jogo de clube indo para o evento, a
 * lista sem uid de ninguém e a limpeza quando o evento é apagado.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const W = require('./eventWall.js');
const { createFakeDb, FakeFieldValue } = require('../tests/fakes/fakeFirestore.cjs');

const NOW = Date.UTC(2026, 10, 30, 15, 0, 0);
const ORG = { uid: 'org' };
const ANA = { uid: 'ana' };
const BIA = { uid: 'bia' };
const CAU = { uid: 'cau' };
const DUD = { uid: 'dud' };
const FORA = { uid: 'fora' };
const BUCKET = 'proj.appspot.com';
const foto = (uid, nome = 'a.jpg') => {
  const path = `uploads/${uid}/mural/${nome}`;
  return { path, url: `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=x` };
};

function cenario({ flag = true } = {}) {
  const apagados = [];
  const db = createFakeDb({
    'platform_settings/global': { feature_flags: { event_wall: flag } },
    'users/ana': { platform_name: 'Ana Souza', photo_url: 'https://x/ana.jpg' },
    'users/bia': { full_name: 'Bia Lima' },
    'users/org': { platform_name: 'Organizador' },
    'club_events/ev1': { club_id: 'c1', created_by: 'org', title: 'Confraternização', visibility: 'private' },
    'club_members/c1_org': { club_id: 'c1', user_id: 'org', role: 'member' },
    'club_members/c1_ana': { club_id: 'c1', user_id: 'ana', role: 'member' },
    'club_members/c1_adm': { club_id: 'c1', user_id: 'adm', role: 'admin' },
    'event_invites/ev1_ana': { event_id: 'ev1', user_id: 'ana', status: 'going' },
    'event_invites/ev1_bia': { event_id: 'ev1', user_id: 'bia', status: 'invited' },
    'event_invites/ev1_cau': { event_id: 'ev1', user_id: 'cau', status: 'going' },
    'event_invites/ev1_dud': { event_id: 'ev1', user_id: 'dud', status: 'going' },
    'game_days/gdc': { club_id: 'c1', club_event_id: 'ev1', created_by: 'org', member_uids: ['org'] },
    'game_days/gd1': { created_by: 'org', member_uids: ['org', 'ana'], visibility: 'public', title: 'Play de sábado' },
    // Os murais dos cenários já foram ligados por quem organiza (o padrão é desligado).
    'walls/club_event_ev1': { enabled: true },
    'walls/game_day_gd1': { enabled: true },
  });
  const bucket = { name: BUCKET, file: (p) => ({ delete: async () => { apagados.push(p); } }) };
  return { db, bucket, apagados };
}
const ctx = (c) => ({ db: c.db, bucket: c.bucket, now: NOW, FieldValue: FakeFieldValue, Timestamp: { fromMillis: (ms) => ({ ms }) }, logger: { info() {}, warn() {} } });
const EV = { kind: 'club_event', id: 'ev1' };
const chamar = (c, actor, data) => W.wall(ctx(c), actor, { ...EV, ...data });
const docs = (c, col) => [...c.db.store.docs.entries()].filter(([p]) => p.startsWith(`${col}/`)).map(([p, d]) => ({ id: p.split('/')[1], ...d }));
const avisos = (c) => docs(c, 'notifications');

describe('mural: quem vê e quem publica', () => {
  it('convidado publica com texto e fotos da própria pasta; a lista não entrega uid', async () => {
    const c = cenario();
    const r = await chamar(c, ANA, { action: 'post', text: 'Que dia!', photos: [foto('ana')] });
    expect(docs(c, 'wall_posts')[0]).toMatchObject({ wall: 'club_event_ev1', author_id: 'ana', author_name: 'Ana Souza', text: 'Que dia!' });
    const l = await chamar(c, BIA, { action: 'list' });
    expect(l).toMatchObject({ can_post: true, can_moderate: false, total: 1 });
    expect(l.posts[0]).toMatchObject({ id: r.post.id, mine: false, photos: [foto('ana').url], like_count: 0 });
    expect(JSON.stringify(l)).not.toContain('"ana"');
  });

  it('evento privado: membro do clube sem convite não vê; quem é de fora também não', async () => {
    const c = cenario();
    c.db.store.docs.set('club_members/c1_eva', { club_id: 'c1', user_id: 'eva', role: 'member' });
    await expect(chamar(c, { uid: 'eva' }, { action: 'list' })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(chamar(c, FORA, { action: 'post', text: 'oi' })).rejects.toMatchObject({ code: 'permission-denied' });
    c.db.store.docs.set('club_events/ev1', { ...c.db.store.docs.get('club_events/ev1'), visibility: 'public' });
    expect((await chamar(c, { uid: 'eva' }, { action: 'list' })).can_post).toBe(true);
  });

  it('foto de outra pessoa, de outra pasta ou de outro bucket é recusada', async () => {
    const c = cenario();
    await expect(chamar(c, ANA, { action: 'post', photos: [foto('bia')] })).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(chamar(c, ANA, { action: 'post', photos: [{ path: 'uploads/ana/avatar/a.jpg', url: foto('ana').url }] })).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(chamar(c, ANA, { action: 'post', photos: [{ ...foto('ana'), url: 'https://evil.example/x.jpg' }] })).rejects.toMatchObject({ code: 'invalid-argument' });
    await expect(chamar(c, ANA, { action: 'post', text: '   ' })).rejects.toMatchObject({ code: 'invalid-argument' });
  });

  it('"só quem organiza publica": convidado lê e não publica; o admin do clube publica', async () => {
    const c = cenario();
    await chamar(c, ORG, { action: 'settings', settings: { post_mode: 'organizers' } });
    await expect(chamar(c, ANA, { action: 'post', text: 'oi' })).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await chamar(c, ANA, { action: 'list' })).can_post).toBe(false);
    await chamar(c, { uid: 'adm' }, { action: 'post', text: 'Programação: 9h' });
    await expect(chamar(c, ANA, { action: 'settings', settings: { post_mode: 'all' } })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('o mural é escolha de cada evento: desligado, só quem organiza chega; ligar não desfaz os ajustes e grava o sinal', async () => {
    const c = cenario();
    c.db.store.docs.delete('walls/club_event_ev1');
    await expect(chamar(c, ANA, { action: 'list' })).rejects.toMatchObject({ code: 'failed-precondition' });
    await expect(chamar(c, ANA, { action: 'post', text: 'oi' })).rejects.toMatchObject({ code: 'failed-precondition' });
    const l = await chamar(c, ORG, { action: 'list' });
    expect(l).toMatchObject({ can_post: false, can_moderate: true, settings: { enabled: false } });
    await chamar(c, ORG, { action: 'settings', settings: { post_mode: 'organizers' } });
    await chamar(c, ORG, { action: 'settings', settings: { enabled: true } });
    expect(c.db.store.docs.get('walls/club_event_ev1')).toMatchObject({ enabled: true, post_mode: 'organizers', comments: true });
    expect(c.db.store.docs.get('club_events/ev1').wall_on).toBe(true);
    expect((await chamar(c, ANA, { action: 'list' })).can_post).toBe(false);
    await chamar(c, ORG, { action: 'settings', settings: { enabled: false } });
    expect(c.db.store.docs.get('club_events/ev1').wall_on).toBe(false);
    await expect(chamar(c, ANA, { action: 'list' })).rejects.toMatchObject({ code: 'failed-precondition' });
    expect(docs(c, 'audit_logs').map((a) => a.action)).toEqual(['wall_enabled', 'wall_disabled']);
  });

  it('flag desligada: nada funciona, menos a exportação dos próprios dados', async () => {
    const c = cenario({ flag: false });
    await expect(chamar(c, ANA, { action: 'list' })).rejects.toMatchObject({ code: 'failed-precondition' });
    expect(await chamar(c, ANA, { action: 'mine' })).toMatchObject({ ok: true, posts: [], comments: [] });
  });
});

describe('mural: curtir e comentar', () => {
  it('curtir duas vezes conta uma; descurtir tira', async () => {
    const c = cenario();
    const { post } = await chamar(c, ANA, { action: 'post', text: 'Foto do pódio' });
    await chamar(c, BIA, { action: 'like', postId: post.id });
    const r = await chamar(c, BIA, { action: 'like', postId: post.id });
    expect(r).toMatchObject({ liked: true, like_count: 1 });
    expect((await chamar(c, BIA, { action: 'list' })).posts[0]).toMatchObject({ liked: true, like_count: 1 });
    expect(await chamar(c, BIA, { action: 'unlike', postId: post.id })).toMatchObject({ liked: false, like_count: 0 });
  });

  it('comentário avisa o autor (não a si mesmo), conta e some quando apagado', async () => {
    const c = cenario();
    const { post } = await chamar(c, ANA, { action: 'post', text: 'Quem leva bola?' });
    await chamar(c, BIA, { action: 'comment', postId: post.id, text: 'Eu levo!' });
    await chamar(c, ANA, { action: 'comment', postId: post.id, text: 'Valeu' });
    expect(avisos(c).filter((a) => a.user_id === 'ana')).toHaveLength(1);
    expect(avisos(c)[0]).toMatchObject({ title: 'Bia Lima comentou sua publicação', link: '/clubes/c1/eventos/ev1?aba=mural', origin: 'server' });
    const l = await chamar(c, CAU, { action: 'comments', postId: post.id });
    expect(l.comments.map((x) => x.text)).toEqual(['Eu levo!', 'Valeu']);
    expect(docs(c, 'wall_posts')[0].comment_count).toBe(2);
    await expect(chamar(c, CAU, { action: 'comment_remove', commentId: l.comments[0].id })).rejects.toMatchObject({ code: 'permission-denied' });
    await chamar(c, ORG, { action: 'comment_remove', commentId: l.comments[0].id });
    expect(docs(c, 'wall_posts')[0].comment_count).toBe(1);
  });

  it('comentários fechados: ninguém comenta', async () => {
    const c = cenario();
    const { post } = await chamar(c, ANA, { action: 'post', text: 'oi' });
    await chamar(c, ORG, { action: 'settings', settings: { comments: false } });
    await expect(chamar(c, BIA, { action: 'comment', postId: post.id, text: 'x' })).rejects.toMatchObject({ code: 'failed-precondition' });
  });
});

describe('mural: moderação', () => {
  it('três pessoas diferentes denunciam e o post sai do ar; quem organiza vê, é avisado uma vez e restaura', async () => {
    const c = cenario();
    const { post } = await chamar(c, ANA, { action: 'post', text: 'propaganda' });
    await expect(chamar(c, ANA, { action: 'report', postId: post.id })).rejects.toMatchObject({ code: 'failed-precondition' });
    await chamar(c, BIA, { action: 'report', postId: post.id });
    await chamar(c, BIA, { action: 'report', postId: post.id });
    await chamar(c, CAU, { action: 'report', postId: post.id });
    expect((await chamar(c, BIA, { action: 'list' })).total).toBe(1);
    expect(await chamar(c, DUD, { action: 'report', postId: post.id })).toMatchObject({ hidden: true });
    expect((await chamar(c, BIA, { action: 'list' })).total).toBe(0);
    expect((await chamar(c, ANA, { action: 'list' })).posts[0]).toMatchObject({ hidden: true, mine: true });
    const mod = await chamar(c, ORG, { action: 'list' });
    expect(mod.posts[0]).toMatchObject({ hidden: true, reports: 3 });
    const paraQuemOrganiza = avisos(c).filter((a) => a.title === 'Publicação denunciada no mural');
    expect(paraQuemOrganiza.map((a) => a.user_id).sort()).toEqual(['adm', 'org']);
    await chamar(c, ORG, { action: 'restore', postId: post.id });
    expect((await chamar(c, BIA, { action: 'list' })).total).toBe(1);
  });

  it('quem organiza fixa e remove (com aviso ao autor e as fotos apagadas); outro participante não', async () => {
    const c = cenario();
    await chamar(c, ANA, { action: 'post', text: 'primeiro' });
    const { post } = await chamar(c, ANA, { action: 'post', text: 'segundo', photos: [foto('ana')] });
    await expect(chamar(c, BIA, { action: 'pin', postId: post.id })).rejects.toMatchObject({ code: 'permission-denied' });
    await expect(chamar(c, BIA, { action: 'remove', postId: post.id })).rejects.toMatchObject({ code: 'permission-denied' });
    await chamar(c, BIA, { action: 'comment', postId: post.id, text: 'legal' });
    await chamar(c, ORG, { action: 'remove', postId: post.id });
    expect(docs(c, 'wall_posts')).toHaveLength(1);
    expect(docs(c, 'wall_comments')).toHaveLength(0);
    expect(c.apagados).toEqual([foto('ana').path]);
    expect(avisos(c).some((a) => a.user_id === 'ana' && a.title === 'Uma publicação sua saiu do mural')).toBe(true);
    expect(docs(c, 'audit_logs').some((a) => a.action === 'wall_post_removed')).toBe(true);
  });

  it('o fixado vem primeiro', async () => {
    const c = cenario();
    const { post: a } = await chamar(c, ANA, { action: 'post', text: 'antigo' });
    await W.wall({ ...ctx(c), now: NOW + 1000 }, ANA, { ...EV, action: 'post', text: 'novo' });
    expect((await chamar(c, ANA, { action: 'list' })).posts.map((p) => p.text)).toEqual(['novo', 'antigo']);
    await chamar(c, ORG, { action: 'pin', postId: a.id });
    expect((await chamar(c, ANA, { action: 'list' })).posts.map((p) => p.text)).toEqual(['antigo', 'novo']);
  });

  it('só o autor edita', async () => {
    const c = cenario();
    const { post } = await chamar(c, ANA, { action: 'post', text: 'erro' });
    await expect(chamar(c, ORG, { action: 'edit', postId: post.id, text: 'x' })).rejects.toMatchObject({ code: 'permission-denied' });
    await chamar(c, ANA, { action: 'edit', postId: post.id, text: 'certo' });
    expect(docs(c, 'wall_posts')[0]).toMatchObject({ text: 'certo', edited_ms: NOW });
  });
});

describe('mural: dia de jogo', () => {
  it('o dia de jogo de clube usa o mural do evento', async () => {
    const c = cenario();
    await W.wall(ctx(c), ANA, { kind: 'game_day', id: 'gdc', action: 'post', text: 'pelo dia' });
    expect(docs(c, 'wall_posts')[0].wall).toBe('club_event_ev1');
  });

  it('dia público: qualquer conta vê; só quem está no dia publica', async () => {
    const c = cenario();
    const GD = { kind: 'game_day', id: 'gd1' };
    await W.wall(ctx(c), ANA, { ...GD, action: 'post', text: 'bora' });
    const l = await W.wall(ctx(c), FORA, { ...GD, action: 'list' });
    expect(l).toMatchObject({ can_post: false, can_comment: false, total: 1 });
    await expect(W.wall(ctx(c), FORA, { ...GD, action: 'post', text: 'oi' })).rejects.toMatchObject({ code: 'permission-denied' });
  });

  it('publicação de um mural não é mexida pelo outro', async () => {
    const c = cenario();
    const { post } = await W.wall(ctx(c), ANA, { kind: 'game_day', id: 'gd1', action: 'post', text: 'x' });
    await expect(chamar(c, ORG, { action: 'remove', postId: post.id })).rejects.toMatchObject({ code: 'not-found' });
  });
});

describe('mural: dados', () => {
  it('exportação traz o que a pessoa escreveu; apagar o evento leva o mural junto', async () => {
    const c = cenario();
    const { post } = await chamar(c, ANA, { action: 'post', text: 'meu post', photos: [foto('ana')] });
    await chamar(c, ANA, { action: 'comment', postId: post.id, text: 'meu comentário' });
    const m = await chamar(c, ANA, { action: 'mine' });
    expect(m.posts.map((p) => p.text)).toEqual(['meu post']);
    expect(m.comments.map((p) => p.text)).toEqual(['meu comentário']);
    const r = await W.cleanupWall(ctx(c), 'club_event_ev1');
    expect(r).toEqual({ posts: 1, comments: 1 });
    expect(docs(c, 'wall_posts')).toHaveLength(0);
    expect(c.apagados).toEqual([foto('ana').path]);
  });
});
