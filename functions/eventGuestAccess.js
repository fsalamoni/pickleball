/**
 * O CONVIDADO DE FORA DO CLUBE nos dias de jogo do evento (docs/59 §4.2).
 *
 * Quem recebe convite para um evento de clube (pelo link, pelo e-mail, chamado
 * da plataforma por quem participa, ou administrador nomeado) lê o evento, as
 * datas e a conversa pelas regras de sempre (`isEventInvitee`). O dia de jogo
 * de cada data, não: o `game_days` do clube só abre para quem é do clube ou
 * está em `member_uids`. Sem isto, a aba "Organização de jogos" dava erro para
 * o convidado de fora, e o dia não aparecia nos dias de jogo dele.
 *
 * Por isso o servidor põe o convidado de fora do clube nos dias de jogo do
 * evento como CONVIDADO do dia (`invited_uids` + `member_uids`, o mesmo
 * desenho do dia de jogo do atleta: ler e continuar vendo depois de sair), com
 * a cópia `event_guest_uids` para saber o que veio do evento. Ler não dá poder
 * nenhum; entrar para jogar segue pelo "Vou" da data (`eventInvite` →
 * `date_join`). Não depende de flag: é a garantia de acesso de quem já foi
 * convidado.
 *
 * Quando: a cada convite criado ou apagado (gatilho `eventInviteSeats`), em
 * todo dia de jogo novo do evento (`eventAdminsGameDay`) e ao abrir o evento
 * (ação `role` de `eventManage`), que conserta o convite anterior a esta regra
 * sem migração nenhuma.
 */

const lista = (v) => (Array.isArray(v) ? v : []);
const junta = (a, uids) => [...new Set([...lista(a), ...uids])];

/** O que muda num dia de jogo ao DAR acesso a `uids` (null = nada a mudar). */
function concederNoDia(gd, uids) {
  const novos = uids.filter((u) => u && u !== gd.created_by);
  if (!novos.length) return null;
  const falta = (campo) => novos.some((u) => !lista(gd[campo]).includes(u));
  if (!falta('member_uids') && !falta('invited_uids') && !falta('event_guest_uids')) return null;
  return {
    member_uids: junta(gd.member_uids, novos),
    invited_uids: junta(gd.invited_uids, novos),
    event_guest_uids: junta(gd.event_guest_uids, novos),
  };
}

/**
 * O que muda ao TIRAR o acesso de `uid` (o convite saiu). Só desfaz o que o
 * EVENTO deu: quem joga no dia, quem o organiza e quem o criou continuam
 * lendo — a pessoa pode estar em quadra.
 */
function revogarNoDia(gd, uid, { joga = false } = {}) {
  if (!lista(gd.event_guest_uids).includes(uid)) return null;
  const fica = joga || gd.created_by === uid || lista(gd.admin_uids).includes(uid);
  const patch = {
    event_guest_uids: lista(gd.event_guest_uids).filter((u) => u !== uid),
    invited_uids: lista(gd.invited_uids).filter((u) => u !== uid),
  };
  if (!fica) patch.member_uids = lista(gd.member_uids).filter((u) => u !== uid);
  return patch;
}

const diasDoEvento = (ctx, eventId) => ctx.db.collection('game_days').where('club_event_id', '==', String(eventId)).get();

/** Quem, entre `uids`, NÃO é do clube (é quem precisa do acesso pelo evento). */
async function deFora(ctx, clubId, uids) {
  if (!clubId || !uids.length) return [];
  const snaps = await Promise.all(uids.map((u) => ctx.db.collection('club_members').doc(`${clubId}_${u}`).get()));
  return uids.filter((u, i) => !snaps[i].exists);
}

async function evento(ctx, eventId) {
  const s = await ctx.db.collection('club_events').doc(String(eventId)).get();
  return s.exists ? s.data() : null;
}

/** Dá a `uid` (convidado de fora do clube) o acesso a todos os dias de jogo do evento. */
async function conceder(ctx, eventId, uid, ev = null) {
  const e = ev || (await evento(ctx, eventId));
  if (!e || !uid) return 0;
  if (!(await deFora(ctx, e.club_id, [uid])).length) return 0;
  const snap = await diasDoEvento(ctx, eventId);
  let n = 0;
  for (const d of snap.docs) {
    const patch = concederNoDia(d.data(), [uid]);
    if (!patch) continue;
    await d.ref.update(patch);
    n += 1;
  }
  return n;
}

async function revogar(ctx, eventId, uid) {
  if (!eventId || !uid) return 0;
  const snap = await diasDoEvento(ctx, eventId);
  let n = 0;
  for (const d of snap.docs) {
    if (!lista(d.data().event_guest_uids).includes(uid)) continue;
    const jogando = await d.ref.collection('participants').where('user_id', '==', uid).limit(1).get();
    const patch = revogarNoDia(d.data(), uid, { joga: !jogando.empty });
    if (!patch) continue;
    await d.ref.update(patch);
    n += 1;
  }
  return n;
}

/** Gatilho do convite: criado ⇒ concede; apagado ⇒ revoga. Mudar a resposta não muda o acesso. */
async function onInviteWritten(ctx, before, after) {
  if (!before && after && after.event_id && after.user_id) return conceder(ctx, after.event_id, after.user_id);
  if (before && !after && before.event_id && before.user_id) return revogar(ctx, before.event_id, before.user_id);
  return 0;
}

/** Dia de jogo NOVO do evento: já nasce com os convidados de fora do clube. */
async function onGameDayCreated(ctx, gameDayId, gd) {
  if (!gd || !gd.club_event_id) return false;
  const ev = await evento(ctx, gd.club_event_id);
  if (!ev) return false;
  const convites = await ctx.db.collection('event_invites').where('event_id', '==', String(gd.club_event_id)).get();
  const uids = [...new Set(convites.docs.map((c) => c.data().user_id).filter(Boolean))];
  const fora = await deFora(ctx, ev.club_id, uids);
  const ref = ctx.db.collection('game_days').doc(String(gameDayId));
  const atual = await ref.get();
  const patch = concederNoDia(atual.exists ? atual.data() : gd, fora);
  if (!patch) return false;
  await ref.update(patch);
  return true;
}

module.exports = { concederNoDia, revogarNoDia, conceder, revogar, onInviteWritten, onGameDayCreated };
