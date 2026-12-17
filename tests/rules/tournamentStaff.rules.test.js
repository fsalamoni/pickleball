/**
 * A EQUIPE DO TORNEIO, PARTE A PARTE (docs/65 §10.2): quem é da equipe mexe
 * só nas áreas que tem — a cópia `tournament_staff/{tid}_{uid}` que só o
 * servidor grava. Quem administra segue com tudo; sem área, nada.
 */
import { readFileSync } from 'node:fs';
import { beforeAll, afterAll, beforeEach, describe, it } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const TID = 't1';
let testEnv;

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'picklerush-tournament-staff-test',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
});
afterAll(async () => { await testEnv?.cleanup(); });

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'tournaments', TID), { name: 'Open', creator_uid: 'dono', status: 'draft', org_tools: true });
    await setDoc(doc(db, 'tournament_admins', `${TID}_dono`), { tournament_id: TID, user_id: 'dono', role: 'owner' });
    await setDoc(doc(db, 'tournament_staff', `${TID}_arb`), { tournament_id: TID, uid: 'arb', areas: ['draw', 'results'] });
    await setDoc(doc(db, 'tournament_staff', `${TID}_sec`), { tournament_id: TID, uid: 'sec', areas: ['registrations', 'general'] });
    await setDoc(doc(db, 'tournament_matches', 'j1'), { tournament_id: TID, score_a: 0 });
    await setDoc(doc(db, 'tournament_registrations', 'r1'), { tournament_id: TID, modality_id: 'm1', status: 'confirmed', created_by: 'dono' });
  });
});

const como = (uid) => testEnv.authenticatedContext(uid).firestore();

describe('equipe do torneio parte a parte', () => {
  it('sorteio e resultados: jogos sim, inscrições e modalidades não', async () => {
    const db = como('arb');
    await assertSucceeds(updateDoc(doc(db, 'tournament_matches', 'j1'), { score_a: 11 }));
    await assertSucceeds(setDoc(doc(db, 'tournament_groups', 'g1'), { tournament_id: TID, name: 'A' }));
    await assertFails(setDoc(doc(db, 'tournament_registrations', 'r2'), { tournament_id: TID, modality_id: 'm1', status: 'confirmed', created_by: 'x' }));
    await assertFails(setDoc(doc(db, 'tournament_modalities', 'm2'), { tournament_id: TID, name: 'Nova' }));
    // "Resultados" trava/destrava os resultados no torneio, mas não liga as ferramentas.
    await assertSucceeds(updateDoc(doc(db, 'tournaments', TID), { results_locked: true }));
    await assertFails(updateDoc(doc(db, 'tournaments', TID), { org_tools: false }));
  });

  it('inscrições e geral: inscreve por outros, muda o torneio, mas não liga/desliga as ferramentas', async () => {
    const db = como('sec');
    await assertSucceeds(setDoc(doc(db, 'tournament_registrations', 'r2'), { tournament_id: TID, modality_id: 'm1', status: 'confirmed', created_by: 'x' }));
    await assertSucceeds(updateDoc(doc(db, 'tournament_registrations', 'r1'), { status: 'cancelled' }));
    await assertSucceeds(updateDoc(doc(db, 'tournaments', TID), { name: 'Open de Verão' }));
    await assertFails(updateDoc(doc(db, 'tournaments', TID), { org_tools: false }));
    await assertFails(updateDoc(doc(db, 'tournament_matches', 'j1'), { score_a: 5 }));
    await assertSucceeds(updateDoc(doc(como('dono'), 'tournaments', TID), { org_tools: false }));
  });

  it('a equipe vê o torneio em rascunho; quem não é da equipe, não', async () => {
    await assertSucceeds(getDoc(doc(como('arb'), 'tournaments', TID)));
    await assertFails(getDoc(doc(como('estranho'), 'tournaments', TID)));
  });

  it('sem área, nada; e ninguém grava as áreas pelo navegador', async () => {
    const db = como('estranho');
    await assertFails(updateDoc(doc(db, 'tournament_matches', 'j1'), { score_a: 3 }));
    await assertFails(setDoc(doc(como('dono'), 'tournament_staff', `${TID}_estranho`), { tournament_id: TID, uid: 'estranho', areas: ['draw'] }));
    await assertFails(setDoc(doc(db, 'tournament_staff', `${TID}_estranho`), { tournament_id: TID, uid: 'estranho', areas: ['draw'] }));
    await assertFails(getDoc(doc(como('arb'), 'tournament_staff', `${TID}_arb`)));
  });
});
