/**
 * Grava um cenário do "Sugerir modalidades" no evento (docs/61 §12.4) pelos
 * MESMOS caminhos que a organização usa à mão: o torneio do evento pelo
 * servidor (`games_tournament`), `createModality` + `createRegistration`, e o
 * dia de jogo do clube (`createClubGameDay` + a data do evento). Nenhuma regra
 * nova: quem organiza o evento já pode tudo isso.
 *
 * É passo a passo e retomável: `progress` (mutado aqui) guarda o que já foi
 * criado em cada ação; se a rede cair no meio, "Continuar" chama de novo com o
 * mesmo `progress` e só faz o que falta, e "Desfazer" apaga o que foi criado.
 */
import { createAuditLog } from '@/core/services/auditService';
import { openEventTournament } from '@/modules/events/services/eventGamesService';
import { createModality, deleteModality } from '@/modules/tournament/services/modalityService';
import { createRegistration, deleteRegistration, listRegistrations } from '@/modules/tournament/services/registrationService';
import { listAllMatchesForModality } from '@/modules/tournament/services/matchService';
import { createClubGameDay, discardClubGameDay, archiveClubGameDay } from '@/modules/games/services/clubGameDayService';
import { addGameDayParticipant, listGameDayGames, updateGameDay } from '@/modules/games/services/gameDayService';
import { addEventDate, deleteEventDate } from '@/modules/clubs/services/clubService';
import { GD_PARTICIPANT_SOURCE } from '@/modules/games/domain/gameDay';
import { PLAN_ACTION } from '../domain/implement';
import { t } from '@/core/i18n';

/** Quantos passos (cada criação e cada pessoa) as ações dão — para a barra de progresso. */
export const stepsOf = (actions) => actions.reduce((s, a) => s + 1 + a.people.length, 0);

/**
 * No torneio avulso (docs/61 §12.6) não há evento: `tournamentId` já vem, e
 * só modalidades são criadas.
 *
 * @param {{ event?: object|null, club?: object|null, tournamentId?: string|null, actions: object[], progress: object, actor: object, onStep?: (feitos: number) => void }} p
 * @returns {Promise<Array<{ kind: string, id: string, dateId?: string, name: string }>>} o que foi criado
 */
export async function applyPlannerActions({
  event = null, club = null, tournamentId: doTorneio = null, actions, progress, actor, onStep = () => {},
}) {
  let feitos = 0;
  const passo = () => { feitos += 1; onStep(feitos); };
  if (!event && actions.some((a) => a.kind !== PLAN_ACTION.MODALITY)) throw new Error(t('Dia de jogo só se cria dentro de um evento.'));
  let tournamentId = progress.tournamentId || doTorneio || null;
  if (!tournamentId && actions.some((a) => a.kind === PLAN_ACTION.MODALITY)) {
    const r = await openEventTournament(event.id, { create: true });
    tournamentId = r?.tournament_id;
    if (!tournamentId) throw new Error(t('Não foi possível criar o torneio do evento.'));
    progress.tournamentId = tournamentId;
  }
  for (const a of actions) {
    const st = progress[a.key] || (progress[a.key] = { done: [] });
    if (a.kind === PLAN_ACTION.MODALITY) {
      if (!st.id) st.id = await createModality(tournamentId, a.modality, actor);
      passo();
      for (const p of a.people) {
        if (!st.done.includes(p.user_id)) {
          await createRegistration({
            tournament_id: tournamentId,
            modality_id: st.id,
            player_a: { user_id: p.user_id, name: p.name, level: p.levelCode, competition_gender: p.gender, photo_url: p.photo_url },
          }, actor);
          st.done.push(p.user_id);
        }
        passo();
      }
    } else {
      if (!st.id) {
        const { id } = await createClubGameDay({ clubId: club?.id || event.club_id, club, event, input: a.gameDay }, actor);
        try {
          // O formato do placar do esporte (docs/62 §5K) entra pela porta de sempre do dia —
          // antes da data, para uma falha aqui não deixar uma data apontando para o nada.
          if (a.gameDay.scoring) await updateGameDay(id, { scoring: a.gameDay.scoring }, actor);
          st.dateId = await addEventDate(event.id, {
            club_id: club?.id || event.club_id || '', date_time: a.gameDay.date_time, note: a.gameDay.note, game_day_id: id,
          }, actor);
        } catch (err) {
          await discardClubGameDay(id);
          throw err;
        }
        st.id = id;
      }
      passo();
      for (const p of a.people) {
        if (!st.done.includes(p.user_id)) {
          await addGameDayParticipant(st.id, {
            user_id: p.user_id, name: p.name, photo_url: p.photo_url,
            source: GD_PARTICIPANT_SOURCE.INVITED, play_level: p.levelCode, play_gender: p.gender,
          }, actor);
          st.done.push(p.user_id);
        }
        passo();
      }
    }
  }
  const criados = createdOf(actions, progress);
  await createAuditLog({
    action: 'planner_applied',
    actor,
    details: { club_event_id: event?.id || null, tournament_id: tournamentId, created: criados.map((c) => ({ kind: c.kind, id: c.id })) },
  }).catch(() => {});
  return criados;
}

/** O que já existe por causa desta aplicação (mesmo que ela tenha parado no meio). */
export function createdOf(actions, progress) {
  return actions
    .filter((a) => progress[a.key]?.id)
    .map((a) => ({ kind: a.kind, id: progress[a.key].id, dateId: progress[a.key].dateId, name: a.name }));
}

/**
 * Desfaz: apaga o que foi criado, menos o que já tem jogo (modalidade sorteada
 * ou dia de jogo com partida) — esse fica, e a tela diz qual.
 */
export async function undoPlannerActions({ event, created, actor }) {
  const removed = [];
  const kept = [];
  for (const c of [...created].reverse()) {
    if (c.kind === PLAN_ACTION.MODALITY) {
      if ((await listAllMatchesForModality(c.id)).length) { kept.push(c); continue; }
      for (const r of await listRegistrations(c.id)) await deleteRegistration(r.id, actor);
      await deleteModality(c.id, actor);
    } else {
      if ((await listGameDayGames(c.id)).length) { kept.push(c); continue; }
      await archiveClubGameDay(c.id, actor);
      if (c.dateId && event) await deleteEventDate(event.id, c.dateId);
    }
    removed.push(c);
  }
  await createAuditLog({
    action: 'planner_undone',
    actor,
    details: { club_event_id: event?.id || null, removed: removed.map((c) => c.id), kept: kept.map((c) => c.id) },
  }).catch(() => {});
  return { removed, kept };
}
