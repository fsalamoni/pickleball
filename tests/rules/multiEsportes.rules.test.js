/**
 * MULTI ESPORTES, etapa 1 (docs/62): a quadra diz quais esportes recebe e a
 * arena guarda a cópia. A etapa promete ZERO regra nova — este teste prova
 * que as regras de sempre deixam passar exatamente as duas escritas que o
 * serviço faz (`updateArenaCourt` e `syncArenaSports`), para o gestor que NÃO
 * é o dono inclusive, e seguem recusando quem não gere a arena.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, addDoc, getDocs, query, where, collection, serverTimestamp } from 'firebase/firestore';

const DONO = 'dono_uid';
const GESTOR = 'gestor_uid';
const ATLETA = 'atleta_uid';
const ARENA = 'arena_1';
const QUADRA = 'quadra_1';
const ESPORTES = ['pickleball', 'beach_tennis'];

let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'picklerush-multi-esportes-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await testEnv?.cleanup(); });

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const uid of [DONO, GESTOR, ATLETA]) await setDoc(doc(db, 'users', uid), { uid, role: 'user' });
    await setDoc(doc(db, 'arenas', ARENA), { name: 'Arena 1', owner_id: DONO });
    for (const uid of [DONO, GESTOR]) {
      await setDoc(doc(db, 'arena_managers', `${ARENA}_${uid}`), { arena_id: ARENA, user_id: uid });
    }
    await setDoc(doc(db, 'arena_courts', QUADRA), { arena_id: ARENA, name: 'Quadra 1', court_type: 'outdoor', is_active: true });
  });
});

const como = (uid) => testEnv.authenticatedContext(uid).firestore();

describe('esportes da quadra e a cópia na arena (zero regra nova)', () => {
  it.each([['o dono', DONO], ['o gestor que não é dono', GESTOR]])('%s marca os esportes da quadra e copia para a arena', async (_n, uid) => {
    const db = como(uid);
    await assertSucceeds(updateDoc(doc(db, 'arena_courts', QUADRA), {
      name: 'Quadra de areia', surface_type: 'sand', sports: ESPORTES, updated_at: serverTimestamp(),
    }));
    await assertSucceeds(updateDoc(doc(db, 'arenas', ARENA), { sports: ESPORTES }));
  });

  it('o gestor cria uma quadra já com os esportes', async () => {
    await assertSucceeds(addDoc(collection(como(GESTOR), 'arena_courts'), {
      arena_id: ARENA, name: 'Quadra 2', court_type: 'indoor', is_active: true, sports: ['padel'],
    }));
  });

  it('quem não gere a arena não mexe nos esportes da quadra nem da arena', async () => {
    const db = como(ATLETA);
    await assertFails(updateDoc(doc(db, 'arena_courts', QUADRA), { sports: ['tennis'] }));
    await assertFails(updateDoc(doc(db, 'arenas', ARENA), { sports: ['tennis'] }));
  });
});

describe('o esporte da reserva (etapa 2, zero regra nova)', () => {
  const horario = [{ date: '2027-01-10', start: '19:00', end: '20:00' }];

  it('o atleta pede a reserva dizendo o esporte', async () => {
    await assertSucceeds(addDoc(collection(como(ATLETA), 'arena_bookings'), {
      arena_id: ARENA, athlete_id: ATLETA, court_id: QUADRA, sport: 'beach_tennis',
      slots: horario, status: 'requested', payment_status: 'none', agreed_price: null,
    }));
  });

  it('o gestor lança a reserva manual com o esporte', async () => {
    await assertSucceeds(addDoc(collection(como(GESTOR), 'arena_bookings'), {
      arena_id: ARENA, athlete_id: null, court_id: QUADRA, sport: 'padel',
      slots: horario, status: 'confirmed', manual: true,
    }));
  });

  // 🐞 A reserva guarda nome, contato e valor: só o gestor lista as da arena.
  // O atleta recebe a OCUPAÇÃO do servidor (`arenaBookedSlots`, docs/23 §16) —
  // a tela consultava a coleção direto e o pedido dele morria aqui.
  it('o atleta não lista as reservas da arena; o gestor lista', async () => {
    const daArena = (uid) => query(collection(como(uid), 'arena_bookings'), where('arena_id', '==', ARENA));
    await assertFails(getDocs(daArena(ATLETA)));
    await assertSucceeds(getDocs(daArena(GESTOR)));
  });

  it('dizer o esporte não abre o que a regra fecha: o atleta não confirma a própria reserva', async () => {
    await assertFails(addDoc(collection(como(ATLETA), 'arena_bookings'), {
      arena_id: ARENA, athlete_id: ATLETA, court_id: QUADRA, sport: 'padel',
      slots: horario, status: 'confirmed', payment_status: 'none', agreed_price: null,
    }));
  });
});

// Etapa 3 (docs/62 §5B): a pessoa grava os esportes que joga e o nível em cada
// um no próprio cadastro e no espelho público — com as regras de sempre.
describe('esportes e nível por esporte da pessoa (etapa 3, zero regra nova)', () => {
  const escolha = { sports: ['pickleball', 'padel'], sport_levels: { padel: 'c5' } };

  it('o dono grava no próprio cadastro e no espelho público', async () => {
    const db = como(ATLETA);
    await assertSucceeds(setDoc(doc(db, 'users', ATLETA), escolha, { merge: true }));
    await assertSucceeds(setDoc(doc(db, 'athlete_profiles', ATLETA), { user_id: ATLETA, platform_name: 'Atleta', ...escolha }, { merge: true }));
  });

  it('ninguém grava os esportes de outra pessoa', async () => {
    const db = como(GESTOR);
    await assertFails(setDoc(doc(db, 'users', ATLETA), escolha, { merge: true }));
    await assertFails(setDoc(doc(db, 'athlete_profiles', ATLETA), escolha, { merge: true }));
  });

  it('dizer os esportes não abre campo de poder', async () => {
    await assertFails(setDoc(doc(como(ATLETA), 'users', ATLETA), { ...escolha, role: 'platform_admin' }, { merge: true }));
  });
});

// Etapa 4 (docs/62 §5C): o dia de jogo e o convite dizem o esporte. O campo é
// opcional e entra pelas regras de sempre: quem cria grava, mais ninguém.
describe('o esporte do dia de jogo e do convite (etapa 4, zero regra nova)', () => {
  const dia = { title: 'Racha', created_by: ATLETA, member_uids: [ATLETA], visibility: 'public', date: '2026-12-20' };

  it('quem cria o dia de jogo grava e troca o esporte', async () => {
    const db = como(ATLETA);
    await assertSucceeds(setDoc(doc(db, 'game_days', 'gd_bt'), { ...dia, sport: 'beach_tennis' }));
    await assertSucceeds(updateDoc(doc(db, 'game_days', 'gd_bt'), { sport: 'padel' }));
    await assertSucceeds(updateDoc(doc(db, 'game_days', 'gd_bt'), { sport: null }));
  });

  it('quem só participa não troca o esporte do dia', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'game_days', 'gd_alheio'), { ...dia, created_by: DONO, member_uids: [DONO, ATLETA] });
    });
    await assertFails(updateDoc(doc(como(ATLETA), 'game_days', 'gd_alheio'), { sport: 'beach_tennis' }));
  });

  it('o convite leva o esporte, e só quem o criou o muda', async () => {
    await assertSucceeds(setDoc(doc(como(ATLETA), 'open_games', 'og_bt'), { created_by: ATLETA, status: 'open', sport: 'beach_tennis' }));
    await assertFails(updateDoc(doc(como(GESTOR), 'open_games', 'og_bt'), { sport: 'padel' }));
  });
});
