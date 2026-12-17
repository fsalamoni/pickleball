/**
 * A EQUIPE DO TORNEIO NO BANCO (docs/65 §10.2): `tournament_staff/{torneio}_{uid}`
 * = `{ tournament_id, uid, areas[] }`, as atribuições de quem é da equipe —
 * a soma das funções e do que é só da pessoa, copiada da equipe gravada em
 * `event_ops/tournament_{id}`. Só o servidor grava (a coleção não tem regra:
 * o cliente nem lê). As regras do Firestore leem por `tA()` e as ferramentas
 * do servidor por `alvoTorneio` (`eventTargets.js`): uma fonte só.
 *
 * Refeito a cada mudança da equipe (`eventTeam.js`) e quando o torneio liga
 * ou desliga as ferramentas de organização (`tournamentScheduleNotify`).
 * Sem as ferramentas (ou com a flag `tournament_org_tools` desligada no
 * momento da conta), ninguém tem área: só quem administra o torneio mexe.
 */
const P = require('./eventTeamPolicy.js');

const COL = 'tournament_staff';

/** `{ uid: [áreas] }` de quem está ATIVO na equipe e tem ao menos uma área. */
function staffAreas(ops) {
  const d = ops && typeof ops === 'object' ? ops : {};
  const roles = Array.isArray(d.team_roles) ? d.team_roles : [];
  const grants = P.normalizeRoleGrants(d.team_role_grants, [...P.ROLES, ...roles.map((r) => r.id)], 'tournament');
  const out = {};
  (Array.isArray(d.team) ? d.team : []).forEach((m) => {
    if (!m || !m.uid) return;
    const areas = P.grantsOf(m, grants).filter((g) => P.TOURNAMENT_GRANTS.includes(g));
    if (areas.length) out[m.uid] = areas;
  });
  return out;
}

async function syncStaff(ctx, tid) {
  const id = String(tid || '');
  if (!id || id.includes('/')) return { gravados: 0, apagados: 0 };
  const [tSnap, oSnap, gSnap, atuais] = await Promise.all([
    ctx.db.collection('tournaments').doc(id).get(),
    ctx.db.collection('event_ops').doc(`tournament_${id}`).get(),
    ctx.db.collection('platform_settings').doc('global').get(),
    ctx.db.collection(COL).where('tournament_id', '==', id).get(),
  ]);
  const flag = Boolean(gSnap.exists && (gSnap.data().feature_flags || {}).tournament_org_tools === true);
  const ligado = flag && tSnap.exists && tSnap.data().org_tools === true && tSnap.data().origin !== 'club_event';
  const mapa = ligado && oSnap.exists ? staffAreas(oSnap.data()) : {};
  const w = ctx.db.batch();
  let gravados = 0;
  let apagados = 0;
  Object.entries(mapa).forEach(([uid, areas]) => {
    w.set(ctx.db.collection(COL).doc(`${id}_${uid}`), { tournament_id: id, uid, areas, updated_ms: ctx.now });
    gravados += 1;
  });
  atuais.docs.forEach((d) => {
    if (Object.hasOwn(mapa, String(d.data().uid || ''))) return;
    w.delete(d.ref);
    apagados += 1;
  });
  if (gravados || apagados) await w.commit();
  return { gravados, apagados };
}

/** Quem é da equipe tem esta área no torneio? (a mesma cópia que as regras leem) */
async function temArea(ctx, tid, uid, area) {
  if (!uid || !tid) return false;
  const s = await ctx.db.collection(COL).doc(`${tid}_${uid}`).get();
  return Boolean(s.exists && Array.isArray(s.data().areas) && s.data().areas.includes(area));
}

/**
 * O admin ligou ou desligou `tournament_org_tools`: refaz as áreas de todo
 * torneio com as ferramentas ligadas (a equipe montada antes passa a valer —
 * ou deixa de valer — sem ninguém precisar salvar de novo). Uma igualdade
 * só, sem índice; roda só quando a flag muda.
 */
const flagOrgTools = (doc) => Boolean(doc && (doc.feature_flags || {}).tournament_org_tools === true);
async function syncAllStaff(ctx) {
  const snap = await ctx.db.collection('tournaments').where('org_tools', '==', true).get();
  let gravados = 0;
  let apagados = 0;
  for (const d of snap.docs) {
    const r = await syncStaff(ctx, d.id);
    gravados += r.gravados;
    apagados += r.apagados;
  }
  return { torneios: snap.size, gravados, apagados };
}

/** O torneio foi apagado: as áreas saem junto. */
async function cleanupStaff(ctx, tid) {
  const snap = await ctx.db.collection(COL).where('tournament_id', '==', String(tid)).get();
  if (!snap.size) return;
  const w = ctx.db.batch();
  snap.docs.forEach((d) => w.delete(d.ref));
  await w.commit();
}

module.exports = { COL, staffAreas, syncStaff, syncAllStaff, flagOrgTools, cleanupStaff, temArea };
