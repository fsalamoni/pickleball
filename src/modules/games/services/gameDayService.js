/**
 * Serviço do "Dia de jogo do atleta" (flag athlete_game_day).
 *
 * Coleções (aditivas):
 *  - game_days/{id}                    — o dia de jogo (dono, visibilidade, membros)
 *  - game_days/{id}/participants/{pid} — participantes do dia
 *  - game_days/{id}/games/{gid}        — jogos sorteados/avulsos do dia
 *  - open_games (kind='game_day')      — convite público em "Procura-se jogo"
 *  - club_event_games                  — espelho dos resultados no ranking (reuso)
 *
 * Todas as listagens usam `where` simples + ordenação em memória (sem índice
 * composto), seguindo o padrão do projeto.
 */

import {
  collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc,
  query, where, orderBy, limit, serverTimestamp, writeBatch, arrayUnion, arrayRemove,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';
import { createAuditLog } from '@/core/services/auditService';
import { notifyUsers, NOTIFICATION_TYPE } from '@/core/services/notificationService';
import {
  normalizeGameDayInput, gameDayCreationDate, computeMemberUids, GAME_DAY_STATUS,
  GD_PARTICIPANT_SOURCE, isPublicGameDay, GAME_DAY_VISIBILITY, normalizePlayCourts,
} from '../domain/gameDay.js';
import { GAME_DAY_MANAGE_MODE } from '../domain/gameDayRoles.js';
import { isClubGameDay } from '../domain/clubGameDay.js';
import {
  buildGameDayRankingMatches, gameDayRankingId, GAME_DAY_DATE_ID,
  sealParticipantUidIntoGames,
} from '../domain/gameDayRanking.js';
import {
  computePlayOrder, buildPlayNextMatch, assignPlaySides,
  nextFreePlayCourt, freePlayCourts, pickSwapReplacement, isEligibleSwapReplacement,
  PLAY_GAME_STATUS, PLAY_SLOTS, playSkipFields, skipAfterNewGame,
} from '../domain/gamePlay.js';
import {
  GAME_KIND, courtKindsFromGames, gameKindOf, kindOfCourt, mergeCourtKinds, normalizeGameKind,
  slotsForKind, withoutPartnerLinks,
} from '../domain/gameKind.js';
import {
  buildPlayHistory, buildPlayNextMatchBalanced, makePartnerRepeatCounter,
  drawPlayRoundForFreeCourts,
} from '../domain/playRotation.js';
import {
  normalizePlayGroupsConfig, validatePlayGroups, isPlayGroupsActive, groupById, groupForEntry,
  groupSnapshot, withLevels, NO_GROUP,
} from '../domain/playGroups.js';
import { makeGroupsDrawer, explainGroups, describeNoMatch } from '../domain/playGroupsDraw.js';
import { PERMANENT_FEATURE } from '@/core/featureFlags';
import { isDefaultSport, sportField, sportOf, sportPatch } from '@/core/domain/sports.js';
import { scoringPatch } from '@/core/domain/sportScoring.js';
import { getPlatformSettings } from '@/core/services/platformSettingsService';
import { fetchUnifiedLevelsByParticipant } from '@/modules/rating/services/unifiedLevelService';
import { mirrorGameToMyGame, sourceGameToMyGame, gameDayMirrorId } from '../domain/myGames.js';
import {
  drawNextAmericanoLiveMatch, americanoLiveInCourtIds,
  drawAmericanoLiveRoundForFreeCourts,
} from '../domain/americanoLive.js';
import { GAME_DAY_FORMAT } from '@/modules/clubs/domain/gameDayFormats.js';
import { todayISO } from '@/modules/arenas/domain/calendar.js';
import { slotMirrorFromGameDay } from '@/modules/arenas/domain/openMatchGameDay.js';
import { playGenderOf } from '@/modules/athletes/domain/profileMeta.js';
import { resultFromSets } from '../domain/gameSets.js';
import { GAME_DAY_LINK_FIELDS, LINKED_VISIBILITY, canLinkGameDay, gameDayLinks, isLinkedGameDay } from '../domain/gameDayLink.js';
import { t, tk, tx } from '@/core/i18n';

const COL = 'game_days';
// O jogo aberto ligado a este dia de jogo (Onda CA). Escrito direto aqui, e
// não pelo serviço do jogo aberto, para não criar um ciclo de import entre os
// dois módulos.
const COL_OPEN_SLOTS = 'arena_open_slots';
const COL_OPEN = 'open_games';
const COL_RANKING = 'club_event_games';
const SUB_PARTICIPANTS = 'participants';
const SUB_GAMES = 'games';

function displayName(u, p) {
  return p?.platform_name || p?.full_name || u?.displayName || u?.email || 'Atleta';
}

/* ------------------------------ Dia de jogo ----------------------------- */

/** Cria um dia de jogo do atleta autenticado (+ convite público se aplicável). */
export async function createGameDay(input, actor, profile) {
  if (!actor?.uid) throw new Error(t('É preciso estar autenticado.'));
  // Sem data escolhida, vale o dia em que o dia de jogo é criado.
  const { valid, errors, value } = normalizeGameDayInput(input, { defaultDate: todayISO() });
  if (!valid) throw new Error(Object.values(errors)[0] || t('Dados inválidos.'));

  const id = doc(collection(db, COL)).id;
  const creatorName = displayName(actor, profile);
  const creatorPhoto = profile?.photo_url || actor?.photoURL || null;
  const payload = {
    id,
    ...value,
    created_by: actor.uid,
    creator_name: creatorName,
    creator_photo: creatorPhoto,
    member_uids: [actor.uid],
    invited_uids: [],
    // Administradores NOMEADOS. O criador não entra aqui: ele é administrador
    // por ser o criador, e assim não há como se remover por acidente.
    admin_uids: [],
    status: GAME_DAY_STATUS.ACTIVE,
    publish_to_ranking: false,
    published_count: 0,
    open_game_id: null,
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
  };
  await setDoc(doc(db, COL, id), payload);

  // Dia de jogo público → publica convite em "Procura-se jogo".
  let openGameId = null;
  if (isPublicGameDay(value)) {
    openGameId = await publishGameDayInvite({ id, ...value }, actor, creatorName, creatorPhoto);
    await updateDoc(doc(db, COL, id), { open_game_id: openGameId, updated_at: serverTimestamp() });
  }

  await createAuditLog({ action: 'game_day_created', actor, details: { game_day_id: id, visibility: value.visibility } });
  return { id, openGameId };
}

export async function getGameDay(id) {
  if (!db || !id) return null;
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

/** Lista os dias de jogo visíveis ao atleta (criador + membros). */
export async function listMyGameDays(uid) {
  if (!db || !uid) return [];
  const snap = await getDocs(query(collection(db, COL), where('member_uids', 'array-contains', uid)));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((g) => g.status !== GAME_DAY_STATUS.ARCHIVED)
    .sort((a, b) => Number(b.created_at_ms || 0) - Number(a.created_at_ms || 0));
}

/**
 * TODOS os dias de jogo, do criado mais recente ao mais antigo — só para o
 * Painel admin (a regra deixa só o admin da plataforma ler sem filtro). Um
 * `orderBy` sozinho, sem `where`: índice de campo único, nenhum composto.
 * ponytail: corta nos `max` mais recentes; paginar com `startAfter` quando
 * houver mais dias do que isso.
 */
export async function listAllGameDaysForAdmin({ max = 500 } = {}) {
  if (!db) return [];
  const snap = await getDocs(query(collection(db, COL), orderBy('created_at_ms', 'desc'), limit(max)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Os dias de jogo PÚBLICOS dos próximos dias — do atleta e da ARENA — para o
 * "Jogar" do início e o Procura-se jogo.
 *
 * ⚠️ A forma da consulta é contrato, em DOIS sentidos:
 *  - `visibility == 'public'` é o que a regra de `game_days` consegue provar
 *    para uma consulta (sem ele o Firestore recusa para todo mundo menos o
 *    admin — a lição da Onda CB);
 *  - `date IN [os próximos dias]` é uma lista de IGUALDADES, que o Firestore
 *    serve juntando os índices de campo único — **sem índice composto**. Uma
 *    faixa (`date >= hoje`) com a igualdade exigiria um índice novo, e aí
 *    seria mexer no banco. Conferido na produção com a mesma forma de consulta.
 *
 * @param {{ dias: string[] }} p os dias ('YYYY-MM-DD'), no máximo 30
 */
export async function listUpcomingPublicGameDays({ dias = [] } = {}) {
  const janela = [...new Set(dias)].filter(Boolean).slice(0, 30);
  if (!db || janela.length === 0) return [];
  const snap = await getDocs(query(
    collection(db, COL),
    where('visibility', '==', GAME_DAY_VISIBILITY.PUBLIC),
    where('date', 'in', janela),
  ));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((g) => g.status !== GAME_DAY_STATUS.ARCHIVED);
}

/**
 * Os dias de jogo de UM CLUBE nos próximos dias — para quem é membro dele
 * (o "Jogar" do início e o Procura-se jogo).
 *
 * O dia de jogo de clube é PRIVADO (o dia é do clube), então ele não vem na
 * consulta dos públicos. ⚠️ A forma desta consulta também é contrato:
 *  - `club_id == X` é o que a regra de `game_days` consegue provar para uma
 *    consulta — ela confere `isClubMember(resource.data.club_id)`, e com o
 *    `club_id` fixo pelo filtro a conta é uma só. Só o membro recebe; para
 *    quem não é do clube a consulta é recusada (provado no emulador);
 *  - `date IN [os próximos dias]`, igualdades — sem índice composto, como a
 *    dos públicos.
 *
 * @param {{ clubId: string, dias: string[] }} p os dias ('YYYY-MM-DD'), no máximo 30
 */
export async function listUpcomingClubGameDays({ clubId, dias = [] } = {}) {
  const janela = [...new Set(dias)].filter(Boolean).slice(0, 30);
  if (!db || !clubId || janela.length === 0) return [];
  const snap = await getDocs(query(
    collection(db, COL),
    where('club_id', '==', clubId),
    where('date', 'in', janela),
  ));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((g) => g.status !== GAME_DAY_STATUS.ARCHIVED);
}

/**
 * Os dias de jogo do ATLETA vinculados a um clube ou a uma arena (`link_*`,
 * ver `domain/gameDayLink.js`). O dia vinculado é sempre público, e é esse
 * filtro, junto da igualdade do vínculo, que deixa a regra de `game_days`
 * provar a consulta (senão ela é recusada para quem não é o criador). Duas
 * igualdades: sem índice composto; ordem por data em memória.
 *
 * @param {'club'|'arena'} lado
 * @param {string} id
 */
async function listLinkedGameDays(lado, id) {
  if (!db || !id) return [];
  const snap = await getDocs(query(
    collection(db, COL),
    where(lado === 'club' ? 'link_club_id' : 'link_arena_id', '==', id),
    where('visibility', '==', LINKED_VISIBILITY),
  ));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((g) => g.status !== GAME_DAY_STATUS.ARCHIVED)
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
}

/** Os dias de jogo vinculados a um CLUBE (página do clube, ranking interno). */
export const listClubLinkedGameDays = (clubId) => listLinkedGameDays('club', clubId);

/** Os dias de jogo vinculados a uma ARENA (página da arena, ranking da casa). */
export const listArenaLinkedGameDays = (arenaId) => listLinkedGameDays('arena', arenaId);

/** Atualiza campos do dia de jogo (somente o criador — reforçado nas rules). */
export async function updateGameDay(id, patch, actor) {
  if (!id) return;
  const current = await getGameDay(id);
  if (!current) throw new Error(t('Dia de jogo não encontrado.'));

  // Normaliza sobre os valores atuais + patch, mantendo só os campos presentes.
  // A data apagada volta ao dia em que o dia de jogo foi criado; o horário de
  // início não pode ficar em branco. Só o que a edição TOCA é conferido: um dia
  // antigo sem horário continua aceitando mudar o formato ou as quadras.
  const { errors, value } = normalizeGameDayInput({ ...current, ...patch }, { defaultDate: gameDayCreationDate(current) });
  const erro = ['title', 'date', 'time'].find((k) => k in patch && errors[k]);
  if (erro) throw new Error(errors[erro]);
  const editable = {};
  ['title', 'visibility', 'date', 'time', 'location', 'city', 'state', 'notes', 'format', 'play_courts', 'court_numbers', 'manage_mode']
    .forEach((k) => { if (k in patch) editable[k] = value[k]; });
  // Quadras do local (docs/25 §17): com os números, a contagem é a da lista.
  // Mudar só a CONTAGEM para outra que não a da lista solta os números (eles
  // não correspondem mais) — nunca deixa os dois divergindo.
  if ('court_numbers' in patch) editable.play_courts = value.play_courts;
  else if ('play_courts' in patch && Array.isArray(current.court_numbers)
    && normalizePlayCourts(patch.play_courts) !== current.court_numbers.length) {
    editable.play_courts = normalizePlayCourts(patch.play_courts);
    editable.court_numbers = null;
  }
  // Escolha de quem cria: enviar (ou não) os resultados ao DUPR. `null` = vale o padrão.
  if ('dupr_submit' in patch) editable.dupr_submit = typeof patch.dupr_submit === 'boolean' ? patch.dupr_submit : null;
  // ESPORTE do dia (docs/62, etapa 4): voltar ao pickleball apaga a marca.
  if ('sport' in patch) {
    editable.sport = sportPatch(patch.sport).sport;
    // Publicado, o dia já alimenta o ranking de pickleball: o esporte fica.
    if (current.publish_to_ranking && sportOf(editable) !== sportOf(current)) {
      throw new Error(t('Este dia já está no ranking da plataforma: o esporte não muda mais.'));
    }
    // O nível de um esporte não vale no outro: as faixas e a diferença máxima
    // dos grupos do Play saem junto com o esporte (docs/62 §5D).
    if (sportOf(editable) !== sportOf(current) && Array.isArray(current.play_groups) && current.play_groups.length) {
      editable.play_groups = current.play_groups.map((g) => ({
        ...g, level_min: null, level_max: null, max_level_gap: null,
      }));
    }
  }
  // FORMATO DO PLACAR do esporte (docs/62 §5F): só ids do esporte do dia; o
  // formato de um esporte não vale no outro, então sai junto com ele.
  if ('sport' in editable && sportOf(editable) !== sportOf(current) && current.scoring) editable.scoring = null;
  if ('scoring' in patch) editable.scoring = scoringPatch(sportOf({ ...current, ...editable }), patch.scoring);
  // O controle de linhas NÃO passa por aqui: é quadra por quadra, em
  // `game_days/{id}/line_courts` (docs/53 §1). `line_control` no dia é legado.

  // VÍNCULO a clube/arena (ver `domain/gameDayLink.js`): só o dia do atleta, os
  // dois lados juntos, e o dia vinculado nunca é "só para membros".
  const linkChanged = GAME_DAY_LINK_FIELDS.some((k) => k in patch);
  if (linkChanged) {
    if (!canLinkGameDay(current)) throw new Error(t('Este dia de jogo já pertence a um clube ou arena e não aceita vínculo.'));
    GAME_DAY_LINK_FIELDS.forEach((k) => { editable[k] = patch[k] || null; });
    const next = gameDayLinks(editable);
    if (next.club || next.arena) editable.visibility = LINKED_VISIBILITY;
  } else if (isLinkedGameDay(current)) {
    // Enquanto durar o vínculo a visibilidade fica travada em pública.
    delete editable.visibility;
  }
  await updateDoc(doc(db, COL, id), { ...editable, updated_at: serverTimestamp() });
  // …e o nível guardado em cada participante (o código do cadastro ou o que
  // foi escolhido para o convidado) também era do esporte anterior.
  if ('sport' in editable && sportOf(editable) !== sportOf(current)) await clearDeclaredLevels(id);

  // Sincroniza o convite público (open_games) conforme a visibilidade resultante.
  const merged = { ...current, ...editable, id };
  const creatorName = current.creator_name || displayName(actor);
  const creatorPhoto = current.creator_photo || (actor?.uid === current.created_by ? actor?.photoURL : null) || null;
  // Dia de jogo de ARENA é público para o atleta ENXERGAR na página da arena,
  // não para virar anúncio em "Procura-se jogo" — o canal dele é o calendário
  // da arena. Sem esta guarda, qualquer edição criaria um convite que a arena
  // nunca pediu. (Ele tem serviço próprio: `arenaGameDayService`.)
  if (current.arena_id) {
    // O jogo aberto mostra o formato na vitrine (Onda CA): troca aqui, troca lá.
    // …e o esporte: trocou no dia, troca na vitrine — e a faixa de nível dela
    // (do esporte anterior) deixa de valer (docs/62 §5E).
    const trocouEsporte = 'sport' in editable && sportOf(editable) !== sportOf(current);
    if (current.open_slot_id && ('format' in editable || trocouEsporte)) {
      await updateDoc(doc(db, COL_OPEN_SLOTS, current.open_slot_id), {
        ...('format' in editable ? { game_format: editable.format } : {}),
        ...(trocouEsporte ? { sport: editable.sport, min_level: null, max_level: null } : {}),
        updated_at: serverTimestamp(),
      }).catch(() => {});
    }
    await createAuditLog({ action: 'game_day_updated', actor, details: { game_day_id: id } });
    return;
  }
  if (linkChanged) await afterLinkChange(current, merged, actor);
  if (isPublicGameDay(merged)) {
    if (current.open_game_id) {
      // Atualiza o convite existente (data/descrição/local).
      await updateDoc(doc(db, COL_OPEN, current.open_game_id), {
        date: merged.date || null,
        when_text: [merged.title, merged.date, merged.time].filter(Boolean).join(' · ') || merged.title || 'Dia de jogo',
        city: merged.city || '',
        state: merged.state || '',
        notes: merged.notes || '',
        ...('sport' in editable ? { sport: editable.sport } : {}),
        updated_at: serverTimestamp(),
      }).catch(() => {});
    } else {
      // Passou a público: cria o convite.
      const openGameId = await publishGameDayInvite(merged, actor, creatorName, creatorPhoto);
      await updateDoc(doc(db, COL, id), { open_game_id: openGameId, updated_at: serverTimestamp() });
    }
  } else if (current.open_game_id) {
    // Passou a privado: remove o convite público.
    await deleteDoc(doc(db, COL_OPEN, current.open_game_id)).catch(() => {});
    await updateDoc(doc(db, COL, id), { open_game_id: null, updated_at: serverTimestamp() });
  }

  await createAuditLog({ action: 'game_day_updated', actor, details: { game_day_id: id } });
}

/**
 * Depois de gravar o vínculo: auditoria e, se o dia já está no ranking, o espelho
 * é regravado para o clube novo (o `club_id` do espelho é a atribuição). Falha
 * na sincronização não desfaz o vínculo — o próximo lançamento de placar a refaz.
 */
async function afterLinkChange(before, after, actor) {
  const a = gameDayLinks(before);
  const b = gameDayLinks(after);
  if (a.club?.id === b.club?.id && a.arena?.id === b.arena?.id) return;
  await createAuditLog({
    action: (b.club || b.arena) ? 'game_day_linked' : 'game_day_unlinked',
    actor,
    details: {
      game_day_id: after.id,
      club_id: b.club?.id || null, arena_id: b.arena?.id || null,
      previous_club_id: a.club?.id || null, previous_arena_id: a.arena?.id || null,
    },
  });
  if (before.publish_to_ranking) {
    await syncGameDayRankingIfPublished(after.id, actor).catch((err) => logger.error('Vínculo do dia: sincronização do ranking falhou:', err));
  }
}

/** Arquiva um dia de jogo: remove convite público e resultados espelhados. */
export async function deleteGameDay(id, actor) {
  if (!id) return;
  const gd = await getGameDay(id);
  if (gd?.open_game_id) {
    await deleteDoc(doc(db, COL_OPEN, gd.open_game_id)).catch(() => {});
  }
  await clearGameDayRanking(id);
  await updateDoc(doc(db, COL, id), { status: GAME_DAY_STATUS.ARCHIVED, updated_at: serverTimestamp() });
  await createAuditLog({ action: 'game_day_archived', actor, details: { game_day_id: id } });
}

/* ---------------------- Convite público (open_games) --------------------- */

/** Cria o convite público em `open_games` vinculado ao dia de jogo. */
async function publishGameDayInvite(gameDay, actor, creatorName, creatorPhoto) {
  const id = doc(collection(db, COL_OPEN)).id;
  const whenText = [gameDay.title, gameDay.date, gameDay.time].filter(Boolean).join(' · ');
  await setDoc(doc(db, COL_OPEN, id), {
    id,
    kind: 'game_day',
    game_day_id: gameDay.id,
    date: gameDay.date || null,
    when_text: whenText || gameDay.title || 'Dia de jogo',
    city: gameDay.city || '',
    state: gameDay.state || '',
    level: null,
    format: 'doubles',
    notes: gameDay.notes || '',
    ...sportField(gameDay.sport),
    // O convite é de quem CRIOU o dia, mesmo quando o administrador da
    // plataforma o torna público (a regra de `open_games` deixa o admin).
    created_by: gameDay.created_by || actor.uid,
    creator_name: creatorName,
    creator_photo: creatorPhoto,
    status: 'open',
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  return id;
}

/**
 * ENTRAR SOZINHO num dia de jogo — o "Participar" do Procura-se jogo, do
 * "Jogar" do início e da página do dia.
 *
 * Vale para o dia PÚBLICO (do atleta; o da arena delega ao caminho dela, com
 * teto e quadra) e para o dia do CLUBE, para quem é do clube — a regra do
 * Firestore confere a associação (`isClubGameDayMemberOf` + `user_id == uid`).
 * Adiciona o atleta como participante e como membro (passa a ver o dia de jogo).
 * Idempotente: se já participa, apenas retorna.
 */
export async function joinPublicGameDay(gameDay, user, profile) {
  if (!user?.uid) throw new Error(t('Entre na plataforma para participar.'));
  if (!gameDay?.id) throw new Error(t('Dia de jogo inválido.'));
  // O dono já está no dia — exceto no de CLUBE, em que quem agendou a data
  // organiza sem ser jogador e pode querer jogar.
  if (gameDay.created_by === user.uid && !isClubGameDay(gameDay)) return;

  // 🐞 Dia de jogo de ARENA tem TETO de vagas, inscrição por quadra e, quando
  // nasceu de um jogo aberto, DUAS listas gravadas juntas. Entrar por aqui
  // (o "Iniciar minha participação" do Play, por exemplo) pulava tudo isso.
  // O documento é conferido no banco — quem chama pode ter só o id — e o dia
  // de arena entra pelo caminho dele. Importação dinâmica: os dois serviços
  // se conhecem, e um import estático faria um ciclo.
  // Leitura que falha não vira "entra sem conferir": a exceção sobe e a tela
  // diz que não deu.
  const atual = await getGameDay(gameDay.id);
  if (!atual) throw new Error(t('Dia de jogo não encontrado.'));
  if (atual.arena_id) {
    const { signUpToArenaGameDay } = await import('./arenaGameDayService.js');
    await signUpToArenaGameDay(atual, user, profile);
    return;
  }
  // Quem pode entrar sozinho: o dia PÚBLICO e o do CLUBE (para quem é do
  // clube — a regra confere). No privado, só por convite: dizer isso é melhor
  // que deixar a regra recusar com um "permissão negada" genérico.
  const doClube = isClubGameDay(atual);
  if (atual.created_by === user.uid && !doClube) return;
  if (!isPublicGameDay(atual) && !doClube) {
    throw new Error(t('Este dia de jogo é privado — só entra quem foi convidado.'));
  }

  const existing = await getDocs(query(
    collection(db, COL, gameDay.id, SUB_PARTICIPANTS), where('user_id', '==', user.uid),
  ));
  if (!existing.empty) {
    // Garante a associação mesmo se o participante já existia.
    await updateDoc(doc(db, COL, gameDay.id), { member_uids: arrayUnion(user.uid), updated_at: serverTimestamp() });
    return;
  }

  const name = displayName(user, profile);
  await addGameDayParticipant(gameDay.id, {
    user_id: user.uid, name, photo_url: profile?.photo_url || user?.photoURL || null,
    source: GD_PARTICIPANT_SOURCE.JOINED,
    play_level: profile?.level || profile?.leveling_level || null,
    play_gender: playGenderOf(profile),
  }, user, { gameDay: atual });

  // No dia do clube, a presença de cada membro não vira aviso: quem agendou
  // uma data semanal receberia um por pessoa, toda semana (a lista está no dia).
  if (!doClube && atual.created_by && atual.created_by !== user.uid) {
    notifyUsers([atual.created_by], {
      title: tx('Novo participante no seu dia de jogo'),
      message: tx('{nome} entrou no dia de jogo "{dia}".', { nome: name, dia: atual.title || gameDay.title }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: `/dia-de-jogo/${gameDay.id}`,
      actor: { uid: user.uid, displayName: name },
    });
  }
  await createAuditLog({
    action: 'game_day_joined',
    actor: user,
    details: { game_day_id: gameDay.id, ...(doClube ? { club_id: atual.club_id } : {}) },
  });
}

/* ------------------------------ Participantes ---------------------------- */

/** Apaga o `play_level` de quem tem um (o dia mudou de esporte). Best-effort. */
async function clearDeclaredLevels(gdId) {
  try {
    const snap = await getDocs(collection(db, COL, gdId, SUB_PARTICIPANTS));
    const comNivel = snap.docs.filter((d) => d.data().play_level != null);
    if (comNivel.length === 0) return;
    const batch = writeBatch(db);
    comNivel.forEach((d) => batch.update(d.ref, { play_level: null }));
    await batch.commit();
  } catch (err) {
    logger.warn('clearDeclaredLevels falhou — os níveis antigos ficaram:', err);
  }
}

export async function listGameDayParticipants(gdId) {
  if (!db || !gdId) return [];
  const snap = await getDocs(collection(db, COL, gdId, SUB_PARTICIPANTS));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

/**
 * Insere um participante. Se tiver `user_id` (atleta da plataforma), passa a
 * ser membro do dia de jogo (vê o dia de jogo). Convidados avulsos (só nome)
 * não afetam a associação.
 */
/**
 * O documento de um participante — a MESMA forma para quem é inserido pela
 * organização e para quem entra sozinho pelo jogo aberto (Onda CA). Forma que
 * diverge não dá erro: dá o Play sem `available_since` ordenando a fila errado.
 */
/**
 * O nível que o participante guarda (`play_level`), no ESPORTE do dia. O código
 * de nível do cadastro (texto) é do pickleball: num dia de outro esporte ele
 * não é gravado — o nível de quem tem conta sai do perfil na hora do sorteio
 * (`fetchUnifiedLevelsByParticipant`). O NÚMERO fica: é o que quem organiza
 * escolheu para o convidado avulso, já na escala do esporte do dia (docs/62 §5D).
 */
export function declaredLevelFor(gameDay, level) {
  if (level == null || level === '') return null;
  return isDefaultSport(gameDay) || typeof level === 'number' ? level : null;
}

/**
 * @param {string} pid
 * @param {object} entry
 * @param {object|null} [gameDay] o dia: diz o ESPORTE de que é o nível gravado.
 */
export function buildGameDayParticipant(pid, entry = {}, gameDay = null) {
  const source = entry.source || (entry.user_id ? GD_PARTICIPANT_SOURCE.INVITED : GD_PARTICIPANT_SOURCE.GUEST);
  const now = Date.now();
  return {
    id: pid,
    user_id: entry.user_id || null,
    name: entry.name || 'Atleta',
    photo_url: entry.photo_url || null,
    source,
    created_at: serverTimestamp(),
    created_at_ms: now,
    // Campos do formato Play (aditivos; inertes nos demais formatos).
    play_level: declaredLevelFor(gameDay, entry.play_level),
    play_gender: entry.play_gender ?? null,
    available_since: now,
    available_tie: Math.random(),
    skip_remaining: 0,
    partner_id: null,
    // Quadra escolhida no dia de jogo de ARENA com inscrição por quadra.
    // Aditivo e inerte em todos os outros casos: `null` quando não se aplica.
    arena_court_id: entry.arena_court_id ?? null,
    // GRUPO do Play (flag `play_groups`). Só entra no documento quando alguém o
    // informou: num dia sem grupos o participante é gravado exatamente como
    // sempre foi, sem um campo a mais.
    ...(entry.play_group_id !== undefined ? { play_group_id: entry.play_group_id ?? null } : {}),
  };
}

/**
 * As flags da plataforma, lidas do servidor. Best-effort por princípio: uma
 * falha devolve tudo desligado, e a operação segue como seguia antes das flags.
 */
async function lerFlags() {
  return getPlatformSettings().then((cfg) => cfg?.feature_flags || {}).catch(() => ({}));
}

/**
 * O GRUPO de quem está chegando ao dia de jogo: o grupo ABERTO que combina com o
 * nível e o sexo dele. `null` quando o dia não tem grupos, a flag está
 * desligada, o formato não é Play ou nada combina — nunca inventa um grupo.
 *
 * Usa o nível unificado de quem tem conta (DUPR → rating → ELO → declarado) e
 * o nível informado para o convidado avulso. Best-effort: qualquer falha vira
 * `null`, e quem chega entra como sempre entrou.
 *
 * @param {object} gameDay o dia (já lido por quem chama)
 * @param {object} entry `{ id, user_id?, play_level?, play_gender? }`
 * @returns {Promise<string|null>}
 */
export async function resolveEntryGroup(gameDay, entry) {
  try {
    // Primeiro a pergunta PURA (o dia é Play e tem grupos?) — só então a flag,
    // que custa uma leitura. Dia sem grupos nunca paga essa leitura.
    if (!isPlayGroupsActive(gameDay, true)) return null;
    const flags = await lerFlags();
    if (flags[PERMANENT_FEATURE.PLAY_GROUPS] !== true) return null;
    const niveis = await fetchUnifiedLevelsByParticipant([entry], gameDay).catch(() => ({}));
    // O código de nível do cadastro só vale no pickleball (`declaredLevelFor`).
    const noEsporte = { ...entry, play_level: declaredLevelFor(gameDay, entry.play_level) };
    return groupForEntry(normalizePlayGroupsConfig(gameDay), withLevels([noEsporte], niveis)[0]);
  } catch (err) {
    logger.warn('resolveEntryGroup falhou — entra sem grupo:', err);
    return null;
  }
}

/**
 * @param {string} gdId
 * @param {object} entry
 * @param {object} actor
 * @param {{ gameDay?: object|null }} [opts] o dia, quando quem chama já o tem em
 *   mãos. É o que liga o GRUPO AUTOMÁTICO (flag `play_groups`): quem chega cai
 *   no grupo do seu nível. Sem o dia, ou com um dia sem grupos, não se lê nada
 *   a mais — inserir 20 atletas não pode custar 40 leituras só porque a
 *   funcionalidade existe.
 */
export async function addGameDayParticipant(gdId, entry, actor, { gameDay = null } = {}) {
  if (!gdId) throw new Error(t('Dia de jogo inválido.'));
  const pid = doc(collection(db, COL, gdId, SUB_PARTICIPANTS)).id;
  // Quem chega cai no grupo do seu nível — a menos que quem inseriu já tenha
  // dito (inclusive "sem grupo", que é `null`). A pergunta "o dia tem grupos?"
  // é pura e sai do dia em mãos; só então a flag é consultada.
  let entrada = entry;
  if (entry.play_group_id === undefined && gameDay) {
    const grupoAuto = await resolveEntryGroup(gameDay, { ...entry, id: pid });
    if (grupoAuto) entrada = { ...entry, play_group_id: grupoAuto };
  }
  // Sem o dia em mãos, um nível em TEXTO pede a leitura dele: é o esporte do
  // dia que diz se aquele código (de pickleball) pode ser gravado.
  const dia = gameDay || (typeof entry.play_level === 'string' ? await getGameDay(gdId).catch(() => null) : null);
  const participante = buildGameDayParticipant(pid, entrada, dia);
  const { source } = participante;
  await setDoc(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), participante);
  if (entry.user_id) {
    const patch = { member_uids: arrayUnion(entry.user_id), updated_at: serverTimestamp() };
    if (source === GD_PARTICIPANT_SOURCE.INVITED) patch.invited_uids = arrayUnion(entry.user_id);
    await updateDoc(doc(db, COL, gdId), patch);
    // Notifica atletas inseridos pelo criador.
    if (source === GD_PARTICIPANT_SOURCE.INVITED && actor?.uid && entry.user_id !== actor.uid) {
      notifyUsers([entry.user_id], {
        title: tx('Você foi convidado para um dia de jogo'),
        message: tx('Um atleta te inseriu em um dia de jogo. Abra "Dia de jogo" para ver.'),
        type: NOTIFICATION_TYPE.GENERIC,
        link: '/dia-de-jogo',
        actor: { uid: actor.uid },
      });
    }
  }
  // Dia de jogo que nasceu de um JOGO ABERTO: a vaga espelha a lista (Onda CA).
  await espelharJogoAberto(gdId);
  return pid;
}

/** Remove um participante e recalcula os membros do dia de jogo. */
/**
 * Sela o `user_id` do participante (se for atleta da plataforma) nos jogos
 * dele ANTES de apagá-lo, para que suas partidas decididas sigam contando
 * mesmo depois de ele sair do dia — o jogo passa a se basear na uid, não na
 * relação atual de participantes. Convidados avulsos (sem uid) são ignorados.
 * Um dia de jogo de atleta é sempre de data única (GAME_DAY_DATE_ID) e os
 * nomes são únicos no dia, então selar por todos os jogos do dia é seguro.
 *
 * Nunca derruba a saída: falha vira log.
 */
export async function sealParticipantBeforeRemoval(gdId, participant) {
  try {
    if (!participant?.user_id) return;
    const games = await listGameDayGames(gdId);
    const patches = sealParticipantUidIntoGames(games, participant);
    if (patches.length) {
      const batch = writeBatch(db);
      patches.forEach((p) => batch.update(doc(db, COL, gdId, SUB_GAMES, p.id), {
        side_a: p.side_a,
        side_b: p.side_b,
        updated_at: serverTimestamp(),
      }));
      await batch.commit();
    }
  } catch (err) {
    logger.error('removeGameDayParticipant: selagem de uid nas partidas falhou:', err);
  }
}

export async function removeGameDayParticipant(gdId, pid, actor) {
  if (!gdId || !pid) return;
  try {
    const pSnap = await getDoc(doc(db, COL, gdId, SUB_PARTICIPANTS, pid));
    const participant = pSnap.exists() ? { id: pSnap.id, ...pSnap.data() } : null;
    await sealParticipantBeforeRemoval(gdId, participant);
  } catch (err) {
    logger.error('removeGameDayParticipant: selagem de uid nas partidas falhou:', err);
  }
  await deleteDoc(doc(db, COL, gdId, SUB_PARTICIPANTS, pid));
  await recomputeGameDayMembers(gdId);
  await createAuditLog({ action: 'game_day_participant_removed', actor, details: { game_day_id: gdId, participant_id: pid } });
}

/**
 * VINCULA um convidado (inserido só pelo nome) à conta do atleta na
 * plataforma.
 *
 * É o conserto de "lancei os jogos e o atleta não aparece no ranking": a
 * partida com alguém sem conta não entra no ranking — e não entra para
 * NINGUÉM da partida. Quase sempre o "convidado" tem conta: foi digitado em
 * vez de escolhido na lista. Vinculando, todas as partidas dele no dia passam
 * a resolver para a conta (o slot aponta para o participante, e o participante
 * agora tem `user_id`) e, se o dia já está publicado, o espelho é atualizado
 * na hora — o servidor recalcula os rankings pelo gatilho de sempre.
 *
 * Travas: só convidado SEM conta (nunca troca a conta de quem já tem uma) e a
 * conta não pode já estar no dia (seriam duas pessoas iguais no ranking do
 * dia). O nome digitado fica como está — é o que aparece nos jogos já
 * lançados. O atleta é avisado: os resultados passam a ser dele.
 *
 * @param {string} gdId
 * @param {string} pid participante convidado
 * @param {{ user_id: string, name?: string, photo_url?: string }} athlete
 * @param {object} actor
 */
export async function linkGuestParticipantToAccount(gdId, pid, athlete, actor) {
  const uid = athlete?.user_id;
  if (!gdId || !pid || !uid) throw new Error(t('Escolha o atleta da plataforma.'));
  const participants = await listGameDayParticipants(gdId);
  const alvo = participants.find((p) => p.id === pid);
  if (!alvo) throw new Error(t('Participante não encontrado — ele pode ter saído do dia.'));
  if (alvo.user_id) throw new Error(t('{nome} já está ligado a uma conta.', { nome: alvo.name || t('Este participante') }));
  const jaNoDia = participants.find((p) => p.user_id === uid);
  if (jaNoDia) {
    throw new Error(t('{nome} já está neste dia de jogo. Remova um dos dois antes de vincular.', { nome: jaNoDia.name || t('Este atleta') }));
  }

  await updateDoc(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), {
    user_id: uid,
    photo_url: alvo.photo_url || athlete.photo_url || null,
    source: GD_PARTICIPANT_SOURCE.INVITED,
    linked_from_guest_at: serverTimestamp(),
    linked_by: actor?.uid || null,
    updated_at: serverTimestamp(),
  });
  // Membro do dia: passa a ver o dia de jogo (e os próprios jogos nele).
  await updateDoc(doc(db, COL, gdId), {
    member_uids: arrayUnion(uid),
    invited_uids: arrayUnion(uid),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'game_day_guest_linked',
    actor,
    details: { game_day_id: gdId, participant_id: pid, user_id: uid },
  });
  if (actor?.uid && uid !== actor.uid) {
    notifyUsers([uid], {
      title: tx('Seus jogos foram ligados à sua conta'),
      message: tx('Você jogou num dia de jogo como "{nome}". Os resultados agora são seus e entram no seu histórico.', { nome: alvo.name || 'convidado' }),
      type: NOTIFICATION_TYPE.GENERIC,
      link: `/dia-de-jogo/${gdId}`,
      actor: { uid: actor.uid },
    }).catch((err) => logger.warn('Aviso do vínculo de convidado falhou:', err));
  }
  // Dia de um JOGO ABERTO: a vitrine espelha a lista (Onda CA).
  await espelharJogoAberto(gdId);
  // Dia já publicado: os jogos que agora resolvem entram no espelho na hora.
  const sync = await syncGameDayRankingIfPublished(gdId, actor).catch((err) => {
    logger.error('Sincronização do ranking após vincular convidado falhou:', err);
    return { synced: false, reason: 'sync-failed' };
  });
  return { linked: true, ...sync };
}

/**
 * SAIR SOZINHO de um dia de jogo — o "Sair" do Procura-se jogo, do "Jogar" do
 * início e da página do dia, em qualquer origem (atleta, arena, clube).
 *
 * 🐞 Antes, sair passava por `removeGameDayParticipant`, que RECALCULA a lista
 * de membros inteira (criador + convidados + inscritos). Só que a regra só
 * deixa quem sai gravar a lista antiga MENOS ele mesmo — e a recontagem tira
 * também quem é membro sem estar inscrito (um administrador nomeado): a regra
 * recusava, com a inscrição já apagada e um erro na tela. Aqui a lista perde
 * exatamente quem saiu (`arrayRemove`), que é o que a regra confere.
 *
 * Continua membro (vê o dia) quem é mais que jogador: quem criou, quem
 * administra e quem foi convidado — como na recontagem de sempre.
 *
 * Dia de um JOGO ABERTO: sair é sair do jogo aberto (libera a vaga e chama a
 * fila) — Onda CA.
 */
export async function leaveGameDay(gameDayId, uid, actor) {
  if (!gameDayId || !uid) return;
  const gd = await getGameDay(gameDayId);
  if (!gd) return;
  if (gd.open_slot_id) {
    const { leaveOpenSlot } = await import('@/modules/arenas/services/openMatchService.js');
    await leaveOpenSlot(gd.open_slot_id, uid);
    return;
  }
  const participants = await listGameDayParticipants(gameDayId);
  const meus = participants.filter((p) => p.user_id === uid);
  for (const p of meus) {
    // Os jogos já decididos seguem contando depois da saída (selagem da uid).
    await sealParticipantBeforeRemoval(gameDayId, p);
    await deleteDoc(doc(db, COL, gameDayId, SUB_PARTICIPANTS, p.id));
  }
  const continuaMembro = gd.created_by === uid
    || (gd.admin_uids || []).includes(uid)
    || (gd.invited_uids || []).includes(uid);
  if (!continuaMembro && (gd.member_uids || []).includes(uid)) {
    await updateDoc(doc(db, COL, gameDayId), { member_uids: arrayRemove(uid), updated_at: serverTimestamp() });
  }
  await createAuditLog({
    action: gd.arena_id ? 'arena_game_day_left' : 'game_day_left',
    actor: actor || { uid },
    details: { game_day_id: gameDayId, ...(gd.club_id ? { club_id: gd.club_id } : {}) },
  });
}

/** Recalcula `member_uids` a partir do criador + convidados + participantes. */
async function recomputeGameDayMembers(gdId) {
  const [gd, participants] = await Promise.all([getGameDay(gdId), listGameDayParticipants(gdId)]);
  if (!gd) return;
  const member_uids = computeMemberUids({
    createdBy: gd.created_by,
    invitedUids: gd.invited_uids || [],
    participants,
  });
  await updateDoc(doc(db, COL, gdId), { member_uids, updated_at: serverTimestamp() });
  await espelharJogoAberto(gdId, { gameDay: gd, participants });
}

/**
 * O JOGO ABERTO que é este dia de jogo (Onda CA) passa a espelhar a lista.
 *
 * Quem entra pelo botão "Quero jogar" já grava os dois juntos, num lote. Este
 * espelho cobre o outro caminho: a ARENA inserindo ou tirando alguém pela tela
 * do dia de jogo. Sem ele, a vitrine diria "2 vagas" com a quadra cheia.
 *
 * Só quem gerencia a arena escreve a vaga — quando outra pessoa mexe na lista
 * (um inscrito, num dia aberto aos inscritos), a regra recusa e o espelho fica
 * para a próxima escrita da arena. Nunca derruba a operação principal.
 */
async function espelharJogoAberto(gdId, { gameDay = null, participants = null } = {}) {
  try {
    const gd = gameDay || await getGameDay(gdId);
    if (!gd?.open_slot_id) return;
    const lista = participants || await listGameDayParticipants(gdId);
    const slotSnap = await getDoc(doc(db, COL_OPEN_SLOTS, gd.open_slot_id));
    if (!slotSnap.exists()) return;
    const slot = slotSnap.data();
    if (!['open', 'full'].includes(slot.status || 'open')) return;
    await updateDoc(doc(db, COL_OPEN_SLOTS, gd.open_slot_id), {
      ...slotMirrorFromGameDay(slot, lista),
      updated_at: serverTimestamp(),
    });
  } catch (err) {
    logger.info('Espelho do jogo aberto não gravado (não crítico)', { gdId, err: err?.code || err?.message });
  }
}

/* ---------------------------- Administradores ---------------------------- */

/**
 * Nomeia um administrador do dia de jogo.
 *
 * Só o CRIADOR faz isso — as regras do Firestore reforçam, porque a escrita
 * mexe em `admin_uids`, campo que só o dono pode tocar.
 *
 * O administrador também vira MEMBRO do dia de jogo: sem isso ele não teria
 * nem acesso de leitura ao que passou a poder gerenciar.
 */
export async function addGameDayAdmin(gdId, uid, actor) {
  if (!gdId || !uid) throw new Error(t('Dados inválidos.'));
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  if (gd.created_by === uid) return; // o criador já é administrador
  await updateDoc(doc(db, COL, gdId), {
    admin_uids: arrayUnion(uid),
    member_uids: arrayUnion(uid),
    updated_at: serverTimestamp(),
  });
  notifyUsers([uid], {
    title: tx('Você virou organizador de um dia de jogo'),
    message: tx('Agora você pode conduzir as partidas de "{dia}".', { dia: gd.title }),
    type: NOTIFICATION_TYPE.GENERIC,
    link: `/dia-de-jogo/${gdId}`,
    actor: actor?.uid ? { uid: actor.uid } : undefined,
  });
  await createAuditLog({
    action: 'game_day_admin_added', actor, details: { game_day_id: gdId, uid },
  });
}

/**
 * Remove um administrador nomeado.
 *
 * `member_uids` NÃO é mexido: quem deixa de administrar continua participando
 * do dia de jogo — tirar o acesso junto seria uma surpresa desagradável.
 */
export async function removeGameDayAdmin(gdId, uid, actor) {
  if (!gdId || !uid) throw new Error(t('Dados inválidos.'));
  await updateDoc(doc(db, COL, gdId), {
    admin_uids: arrayRemove(uid),
    updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'game_day_admin_removed', actor, details: { game_day_id: gdId, uid },
  });
}

/** Troca o modo de gestão do dia de jogo (só o criador). */
export async function setGameDayManageMode(gdId, mode, actor) {
  if (!gdId) throw new Error(t('Dia de jogo inválido.'));
  const valor = mode === GAME_DAY_MANAGE_MODE.PARTICIPANTS
    ? GAME_DAY_MANAGE_MODE.PARTICIPANTS
    : GAME_DAY_MANAGE_MODE.OWNER_ONLY;
  await updateDoc(doc(db, COL, gdId), { manage_mode: valor, updated_at: serverTimestamp() });
  await createAuditLog({
    action: 'game_day_manage_mode_changed', actor, details: { game_day_id: gdId, manage_mode: valor },
  });
}

/* --------------------------------- Jogos --------------------------------- */

export async function listGameDayGames(gdId) {
  if (!db || !gdId) return [];
  const snap = await getDocs(collection(db, COL, gdId, SUB_GAMES));
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
}

export async function addGameDayGame(gdId, game, actor) {
  if (!gdId) throw new Error(t('Dia de jogo inválido.'));
  const gid = doc(collection(db, COL, gdId, SUB_GAMES)).id;
  await setDoc(doc(db, COL, gdId, SUB_GAMES, gid), {
    id: gid,
    round: game.round ?? null,
    court: game.court ?? null,
    kind: game.kind || 'doubles',
    side_a: game.side_a || [],
    side_b: game.side_b || [],
    score_a: game.score_a ?? null,
    score_b: game.score_b ?? null,
    order: game.order ?? Date.now(),
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  autoSyncGameDayRanking(gdId, actor);
  return gid;
}

export async function updateGameDayGame(gdId, gid, updates, actor) {
  if (!gdId || !gid) return;
  await updateDoc(doc(db, COL, gdId, SUB_GAMES, gid), { ...updates, updated_at: serverTimestamp() });
  autoSyncGameDayRanking(gdId, actor);
}

export async function deleteGameDayGame(gdId, gid, actor) {
  if (!gdId || !gid) return;
  await deleteDoc(doc(db, COL, gdId, SUB_GAMES, gid));
  autoSyncGameDayRanking(gdId, actor);
}

/** Substitui todos os jogos do dia (usado no sorteio). */
export async function replaceGameDayGames(gdId, games, actor) {
  if (!gdId) throw new Error(t('Dia de jogo inválido.'));
  const current = await getDocs(collection(db, COL, gdId, SUB_GAMES));
  const batch = writeBatch(db);
  current.docs.forEach((d) => batch.delete(d.ref));
  games.forEach((g, i) => {
    const gid = doc(collection(db, COL, gdId, SUB_GAMES)).id;
    batch.set(doc(db, COL, gdId, SUB_GAMES, gid), {
      id: gid,
      round: g.round ?? null,
      court: g.court ?? null,
      kind: g.kind || 'doubles',
      side_a: g.side_a || [],
      side_b: g.side_b || [],
      score_a: g.score_a ?? null,
      score_b: g.score_b ?? null,
      order: g.order ?? i,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  });
  await batch.commit();
  await createAuditLog({ action: 'game_day_games_drawn', actor, details: { game_day_id: gdId, count: games.length } });
  autoSyncGameDayRanking(gdId, actor);
}

/**
 * Sorteio ADITIVO: adiciona novos jogos SEM apagar os já lançados. Remove
 * apenas os jogos indicados em `removeIds` (jogos sem resultado que o usuário
 * optou por substituir). Os jogos com resultado nunca são tocados aqui.
 *
 * @param {string} gdId
 * @param {{ removeIds?: string[], games?: Array, orderBase?: number }} plan
 * @param {object} actor
 */
export async function appendGameDayGames(gdId, { removeIds = [], games = [], orderBase = 0 } = {}, actor) {
  if (!gdId) throw new Error(t('Dia de jogo inválido.'));
  const batch = writeBatch(db);
  removeIds.forEach((id) => {
    if (id) batch.delete(doc(db, COL, gdId, SUB_GAMES, id));
  });
  const base = Number.isFinite(orderBase) ? orderBase : 0;
  games.forEach((g, i) => {
    const gid = doc(collection(db, COL, gdId, SUB_GAMES)).id;
    batch.set(doc(db, COL, gdId, SUB_GAMES, gid), {
      id: gid,
      round: g.round ?? null,
      court: g.court ?? null,
      kind: g.kind || 'doubles',
      side_a: g.side_a || [],
      side_b: g.side_b || [],
      score_a: g.score_a ?? null,
      score_b: g.score_b ?? null,
      order: g.order ?? base + i,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });
  });
  await batch.commit();
  await createAuditLog({
    action: 'game_day_games_drawn',
    actor,
    details: { game_day_id: gdId, added: games.length, removed: removeIds.length, mode: 'append' },
  });
  autoSyncGameDayRanking(gdId, actor);
}

export async function clearGameDayGames(gdId, actor) {
  if (!gdId) return;
  const current = await getDocs(collection(db, COL, gdId, SUB_GAMES));
  const batch = writeBatch(db);
  current.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  await createAuditLog({ action: 'game_day_games_cleared', actor, details: { game_day_id: gdId } });
  autoSyncGameDayRanking(gdId, actor);
}

/* ---------------------------- Play (open play) --------------------------- */

/** Monta os lados (2 jogadores) com nome/foto a partir dos ids. */
function playSideEntries(ids, byId) {
  return (ids || []).map((id) => {
    const p = byId.get(id);
    return {
      id,
      name: p?.name || 'Jogador',
      user_id: p?.user_id || null,
      photo_url: p?.photo_url || null,
    };
  });
}

/** Grava (no batch) um jogo aberto do Play numa quadra e devolve o id. */
function writePlayGame(batch, gdId, {
  court, side_a, side_b, order, format = 'play', kind = GAME_KIND.DOUBLES, group = null,
}) {
  const gid = doc(collection(db, COL, gdId, SUB_GAMES)).id;
  batch.set(doc(db, COL, gdId, SUB_GAMES, gid), {
    id: gid,
    round: null,
    court: court ?? null,
    // Simples ou duplas (Onda CF). É o mesmo campo de sempre — só passou a
    // aceitar `singles`, que o organizador legado do clube já gravava.
    kind: normalizeGameKind(kind),
    format,
    status: PLAY_GAME_STATUS.OPEN,
    side_a: side_a || [],
    side_b: side_b || [],
    score_a: null,
    score_b: null,
    order: order ?? Date.now(),
    created_at: serverTimestamp(),
    created_at_ms: Date.now(),
    updated_at: serverTimestamp(),
    // O grupo da partida (flag `play_groups`): uma cópia de id, nome e cor, para
    // o telão e as listas lerem sem depender da configuração do dia — que pode
    // mudar. Sem grupos o documento é o de sempre, sem estes campos.
    ...(group ? groupSnapshot(group) : {}),
  });
  return gid;
}

/**
 * Após criar uma partida, quem estava pulando desconta 1 (e volta à fila ao
 * zerar). Quem está "até voltar" não desconta: só sai da pausa pelo "Voltar a
 * jogar" (`skipAfterNewGame`).
 */
function applySkipDecrement(batch, gdId, participants) {
  const now = Date.now();
  (participants || []).forEach((p) => {
    const next = skipAfterNewGame(p);
    if (!next) return;
    const patch = { skip_remaining: next.skip_remaining, updated_at: serverTimestamp() };
    if (next.voltou) { patch.available_since = now; patch.available_tie = Math.random(); }
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, p.id), patch);
  });
}

/**
 * O TIPO da partida que vai nascer numa quadra (Onda CF): o que quem organiza
 * escolheu agora ou, sem escolha, o tipo do último jogo daquela quadra — a
 * quadra "lembra". Quadra que nunca teve jogo começa no padrão do esporte do
 * dia (`defaultKindOf`) — a mesma conta da tela.
 */
function kindForCourt(kind, games, court, gd) {
  if (kind) return normalizeGameKind(kind);
  const quadras = Math.max(Number(gd.play_courts) || 1, Number(court) || 1);
  return kindOfCourt(courtKindsFromGames(games, quadras, gd), court);
}

/**
 * O tipo que pede MENOS gente entre as quadras livres — é o que a mensagem de
 * "falta gente" da rodada tem de citar: num dia só de duplas, 4; com uma
 * quadra de simples livre, 2.
 */
function tipoMaisBarato(livres, tipos) {
  return (livres || []).some((c) => kindOfCourt(tipos, c) === GAME_KIND.SINGLES)
    ? GAME_KIND.SINGLES
    : GAME_KIND.DOUBLES;
}

/** A mensagem de "falta gente" certa para o tipo da partida. */
const FALTA_GENTE = {
  'o próximo jogo': tk('Não há jogadores disponíveis suficientes (mínimo {n}) para criar o próximo jogo.'),
  'uma partida': tk('Não há jogadores disponíveis suficientes (mínimo {n}) para criar uma partida.'),
  'a próxima partida': tk('Não há jogadores disponíveis suficientes (mínimo {n}) para criar a próxima partida.'),
};
function faltaGente(kind, partida = 'o próximo jogo') {
  return t(FALTA_GENTE[partida], { n: slotsForKind(kind) });
}

/**
 * Cria o PRÓXIMO jogo do Play por ordem de participação (sorteando entre
 * empatados via `available_tie`), formando duplas equilibradas por nível/sexo.
 * @param {string} gdId
 * @param {object} actor
 * @param {{ court?: number|null, kind?: string|null, groupId?: string|null }} [opts]
 *   quadra alvo (padrão: menor livre); tipo (duplas/simples); e, com a flag
 *   `play_groups`, o grupo escolhido à mão para esta partida (`NO_GROUP` para
 *   quem está sem grupo) — vale por cima da política e das quadras do grupo
 * @returns {{ gameId: string, court: number, kind: string, groupId?: string|null }}
 */
/**
 * A quadra da próxima partida: a pedida ou a menor livre. 🐞 A pedida era
 * aceita sem conferir — duas pessoas tocando "Criar próxima" na mesma quadra
 * ao mesmo tempo punham DUAS partidas nela. A lista de jogos é lida agora.
 */
function quadraParaPartida(court, gd, games) {
  const total = gd.play_courts || 1;
  if (court != null) {
    if (!freePlayCourts({ courts: Math.max(total, Number(court) || 0), games }).includes(Number(court))) {
      throw new Error(t('Esta quadra já está em jogo. Atualize a tela.'));
    }
    return court;
  }
  const livre = nextFreePlayCourt({ courts: total, games });
  if (livre == null) throw new Error(t('Todas as quadras já estão em jogo.'));
  return livre;
}

export async function createNextPlayGame(gdId, actor, { court = null, kind = null, groupId = null } = {}) {
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const [participantsBrutos, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);
  const targetCourt = quadraParaPartida(court, gd, games);
  const tipo = kindForCourt(kind, games, targetCourt, gd);
  const vagas = slotsForKind(tipo);

  // RODÍZIO EQUILIBRADO (flag `play_smart_rotation`, padrão DESLIGADA) e GRUPOS
  // (flag `play_groups`, padrão DESLIGADA). A leitura das flags é best-effort:
  // qualquer falha devolve os padrões (tudo desligado) e a criação segue como
  // sempre seguiu.
  const flags = await lerFlags();
  const rodizioEquilibrado = flags[PERMANENT_FEATURE.PLAY_SMART_ROTATION] === true;
  const historico = rodizioEquilibrado ? buildPlayHistory(games) : null;
  const grupos = isPlayGroupsActive(gd, flags[PERMANENT_FEATURE.PLAY_GROUPS] === true)
    ? normalizePlayGroupsConfig(gd)
    : null;

  // Nível na régua unificada (DUPR informado → rating 2.0–8.0 da plataforma →
  // ELO → nível do formulário). Só em memória: nada é gravado no participante.
  // Best-effort — sem os níveis, o `playLevelValue` volta ao nível do
  // formulário e a formação de duplas acontece do mesmo jeito.
  // Com GRUPOS o nível decide QUEM entra (diferença máxima na partida), não só
  // as duplas, então é buscado ANTES de escolher; sem grupos, só depois — como
  // sempre foi, e sem uma leitura a mais quando a criação nem sai.
  const nivelPorParticipante = grupos
    ? await fetchUnifiedLevelsByParticipant(participantsBrutos, gd).catch(() => ({}))
    : null;
  const participants = grupos ? withLevels(participantsBrutos, nivelPorParticipante) : participantsBrutos;

  const view = computePlayOrder({ participants, games });
  const filaCompleta = view.order;
  // No simples a dupla vinculada não vale: a fila é lida sem os vínculos.
  const order = tipo === GAME_KIND.SINGLES ? withoutPartnerLinks(filaCompleta) : filaCompleta;

  let ids;
  let grupoEscolhido = null;
  let sorteador = null;
  if (grupos) {
    // O MESMO sorteador da previsão: o que a tela anuncia é o que se cria.
    sorteador = makeGroupsDrawer(grupos, {
      games, participants, courtGroups: groupId ? { [targetCourt]: groupId } : {},
    });
    const r = sorteador.pick({
      pool: order, court: targetCourt, slots: vagas, history: historico,
      lastGroupId: sorteador.lastGroupId,
    });
    if (!r) throw new Error(mensagemSemPartida({ view, grupos, vagas, court: targetCourt, groupId, historico }));
    ids = r.ids;
    grupoEscolhido = r.groupId;
  } else {
    ids = rodizioEquilibrado
      ? buildPlayNextMatchBalanced(order, { slots: vagas, history: historico })
      : buildPlayNextMatch(order, { slots: vagas });
    if (!ids) throw new Error(faltaGente(tipo));
  }

  const byId = new Map(participants.map((p) => [p.id, p]));
  const nivelDepois = grupos
    ? nivelPorParticipante
    : await fetchUnifiedLevelsByParticipant(participants, gd).catch(() => ({}));
  const escolhidos = ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .map((p) => (Number.isFinite(nivelDepois[p.id])
      ? { ...p, level_value: nivelDepois[p.id] }
      : p));
  const { side_a, side_b } = assignPlaySides(escolhidos, {
    kind: tipo,
    partnerRepeatCount: makePartnerRepeatCounter(historico),
    ...(sorteador ? { pairing: sorteador.pairingOf(grupoEscolhido) } : {}),
  });
  const grupoDaPartida = grupos ? groupById(grupos, grupoEscolhido) : null;

  const batch = writeBatch(db);
  const gid = writePlayGame(batch, gdId, {
    court: targetCourt,
    side_a: playSideEntries(side_a, byId),
    side_b: playSideEntries(side_b, byId),
    order: Date.now(),
    kind: tipo,
    group: grupoDaPartida,
  });
  const chosen = new Set(ids);
  applySkipDecrement(batch, gdId, participants.filter((p) => !chosen.has(p.id)));
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_game_created', actor,
    details: {
      game_day_id: gdId, court: targetCourt, game_id: gid, kind: tipo,
      ...(grupos ? { group_id: grupoEscolhido } : {}),
    },
  });
  return {
    gameId: gid, court: targetCourt, kind: tipo,
    ...(grupos ? { groupId: grupoEscolhido } : {}),
  };
}

/**
 * Por que NENHUMA partida saiu, em linguagem de quadra. O genérico "não há
 * jogadores suficientes" esconde o que importa com grupos: o grupo B tem gente,
 * mas falta uma mulher para a dupla mista que ele exige.
 */
function mensagemSemPartida({ view, grupos, vagas, court, groupId, historico }) {
  const explicacoes = explainGroups({
    view, config: grupos, slots: vagas, freeCourts: court != null ? [court] : null, history: historico,
  });
  if (groupId) {
    const alvo = groupId === NO_GROUP ? null : groupId;
    const e = explicacoes.find((x) => x.id === alvo);
    if (e) return `${e.name}: ${e.reason}`;
  }
  return describeNoMatch(explicacoes);
}

/**
 * Cria as próximas partidas de TODAS as quadras livres, DE UMA VEZ.
 *
 * ## Por que existe
 *
 * Com o número exato de jogadores para encher as quadras — 8 em 2, 12 em 3 —,
 * sortear quadra a quadra congela os grupos: quando a quadra 1 termina, os
 * únicos 4 na fila são os 4 que acabaram de sair dela, e voltam para a mesma
 * quadra contra os mesmos. Os grupos jogam a noite inteira sem se cruzar.
 *
 * Aqui a fila está inteira na mesa, e o mesmo motor de sempre distribui e
 * mistura. Quem organiza escolhe: sortear só a quadra que vagou (mantendo o
 * grupo) ou sortear a rodada toda.
 *
 * ## Tudo ou nada
 *
 * Um lote só. Meia rodada — uma quadra criada e a outra não — deixaria a
 * pessoa sem saber o que aconteceu e com a fila já consumida pela metade.
 *
 * @returns {{ created: Array<{gameId:string, court:number}>, courts:number[] }}
 */
export async function createPlayRoundForFreeCourts(gdId, actor, { courtKinds = null, courtGroups = null } = {}) {
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const [participantsBrutos, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);

  const totalCourts = Math.max(1, Number(gd.play_courts) || 1);
  const livres = freePlayCourts({ courts: totalCourts, games });
  if (livres.length === 0) throw new Error(t('Todas as quadras já estão em jogo.'));

  // Mesma leitura de flags de `createNextPlayGame`: ligadas, o rodízio
  // equilibrado varia grupos e duplas sem furar a ordem, e os GRUPOS sorteiam
  // dentro de cada grupo; desligadas, a escolha é a de sempre. Best-effort.
  const flags = await lerFlags();
  const rodizioEquilibrado = flags[PERMANENT_FEATURE.PLAY_SMART_ROTATION] === true;
  const historico = rodizioEquilibrado ? buildPlayHistory(games) : null;
  const grupos = isPlayGroupsActive(gd, flags[PERMANENT_FEATURE.PLAY_GROUPS] === true)
    ? normalizePlayGroupsConfig(gd)
    : null;

  // Com grupos o nível decide quem entra, então é buscado ANTES de escolher;
  // sem grupos, só depois — como sempre foi, e sem uma leitura a mais quando a
  // rodada nem sai.
  const nivelAntes = grupos
    ? await fetchUnifiedLevelsByParticipant(participantsBrutos, gd).catch(() => ({}))
    : null;
  const participants = grupos ? withLevels(participantsBrutos, nivelAntes) : participantsBrutos;
  const view = computePlayOrder({ participants, games });
  const { order } = view;

  // O tipo de cada quadra: o que a tela escolheu agora por cima do que cada
  // quadra já era (o último jogo dela). É a MESMA conta da previsão da tela.
  const tipos = mergeCourtKinds(courtKindsFromGames(games, totalCourts, gd), courtKinds);
  const sorteador = grupos
    ? makeGroupsDrawer(grupos, { games, participants, courtGroups: courtGroups || {} })
    : null;
  const rodada = drawPlayRoundForFreeCourts(order, {
    courts: totalCourts, games, slots: PLAY_SLOTS, history: historico, courtKinds: tipos,
    ...(sorteador ? { groups: sorteador } : {}),
  });
  if (rodada.length === 0) {
    throw new Error(grupos
      ? mensagemSemPartida({
        view, grupos, vagas: slotsForKind(tipoMaisBarato(livres, tipos)), court: null, groupId: null, historico,
      })
      : faltaGente(tipoMaisBarato(livres, tipos), 'uma partida'));
  }

  const byId = new Map(participants.map((p) => [p.id, p]));
  const nivelPorParticipante = nivelAntes
    ?? await fetchUnifiedLevelsByParticipant(participants, gd).catch(() => ({}));
  const contarParceria = makePartnerRepeatCounter(historico);

  const batch = writeBatch(db);
  const agora = Date.now();
  const created = [];
  const escolhidos = new Set();

  rodada.forEach(({ court, ids, kind, groupId }, i) => {
    const escolhidos4 = ids
      .map((id) => byId.get(id))
      .filter(Boolean)
      .map((p) => (Number.isFinite(nivelPorParticipante[p.id])
        ? { ...p, level_value: nivelPorParticipante[p.id] }
        : p));
    const { side_a, side_b } = assignPlaySides(escolhidos4, {
      kind, partnerRepeatCount: contarParceria,
      ...(sorteador ? { pairing: sorteador.pairingOf(groupId) } : {}),
    });
    const gid = writePlayGame(batch, gdId, {
      court,
      side_a: playSideEntries(side_a, byId),
      side_b: playSideEntries(side_b, byId),
      // `order` distinto por quadra mantém a sequência legível na lista.
      order: agora + i,
      kind,
      group: grupos ? groupById(grupos, groupId) : null,
    });
    created.push({ gameId: gid, court, ...(grupos ? { groupId } : {}) });
    ids.forEach((id) => escolhidos.add(id));
  });

  applySkipDecrement(batch, gdId, participants.filter((p) => !escolhidos.has(p.id)));
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_round_created', actor,
    details: {
      game_day_id: gdId, courts: created.map((c) => c.court), games: created.length,
      ...(grupos ? { groups: created.map((c) => c.groupId ?? null) } : {}),
    },
  });
  return { created, courts: created.map((c) => c.court) };
}

/**
 * O tipo de uma partida MONTADA À MÃO, conferido no serviço (a tela é
 * conveniência): 1 × 1 é simples, 2 × 2 é duplas, e nada além disso. Ninguém
 * repetido.
 */
function manualGameKind(sideAIds = [], sideBIds = []) {
  const a = (sideAIds || []).filter(Boolean);
  const b = (sideBIds || []).filter(Boolean);
  const todos = [...a, ...b];
  if (new Set(todos).size !== todos.length) throw new Error(t('Há jogadores repetidos.'));
  if (a.length === 1 && b.length === 1) return GAME_KIND.SINGLES;
  if (a.length === 2 && b.length === 2) return GAME_KIND.DOUBLES;
  throw new Error(t('Escolha 1 jogador de cada lado (simples) ou 2 de cada lado (duplas).'));
}

/**
 * O grupo de uma partida montada à mão: o grupo EM COMUM dos jogadores, quando
 * os quatro (ou os dois) são do mesmo — e nenhum quando se misturam. É o que
 * mantém o revezamento sabendo de quem foi a última partida. Só olha o dia
 * quando alguém tem grupo (a maioria dos dias nem lê), e respeita a flag:
 * desligada, a partida é gravada como sempre foi.
 */
async function grupoComumDosJogadores(gdId, ids, byId) {
  const doGrupo = ids.map((id) => byId.get(id)?.play_group_id).filter(Boolean);
  if (doGrupo.length === 0 || new Set(doGrupo).size !== 1 || doGrupo.length !== ids.length) return null;
  const flags = await lerFlags();
  if (flags[PERMANENT_FEATURE.PLAY_GROUPS] !== true) return null;
  const gd = await getGameDay(gdId).catch(() => null);
  if (!isPlayGroupsActive(gd, true)) return null;
  return groupById(normalizePlayGroupsConfig(gd), doGrupo[0]);
}

/** Criação MANUAL de um jogo do Play (jogadores escolhidos à mão). */
export async function createManualPlayGame(gdId, { court = null, sideAIds = [], sideBIds = [] }, actor) {
  const tipo = manualGameKind(sideAIds, sideBIds);
  const participants = await listGameDayParticipants(gdId);
  const byId = new Map(participants.map((p) => [p.id, p]));
  const batch = writeBatch(db);
  const gid = writePlayGame(batch, gdId, {
    court,
    side_a: playSideEntries(sideAIds, byId),
    side_b: playSideEntries(sideBIds, byId),
    order: Date.now(),
    kind: tipo,
    group: await grupoComumDosJogadores(gdId, [...sideAIds, ...sideBIds], byId),
  });
  await batch.commit();
  await createAuditLog({ action: 'game_day_play_game_manual', actor, details: { game_day_id: gdId, game_id: gid, court } });
  return { gameId: gid };
}

/**
 * Conclui um jogo do Play: marca finalizado e devolve os jogadores à fila.
 *
 * @param {{ createNext?: boolean }} [opts] `createNext` (padrão TRUE, que é o
 *   comportamento de sempre) cria já o próximo jogo NESTA quadra. Passe
 *   `false` para apenas liberar a quadra — é o que permite esperar as outras
 *   terminarem e então sortear todas juntas, misturando os grupos. Sem essa
 *   saída, com 8 jogadores em 2 quadras os mesmos 4 voltavam para a mesma
 *   quadra a noite inteira, porque eram os únicos na fila no momento do
 *   sorteio.
 */
export async function finishPlayGame(gdId, gid, actor, { createNext = true, kind = null } = {}) {
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const [participants, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);
  const game = games.find((g) => g.id === gid);
  if (!game) throw new Error(t('Jogo não encontrado.'));
  if (game.status === PLAY_GAME_STATUS.FINISHED) return { finished: gid, next: null };

  const now = Date.now();
  const playerIds = [...(game.side_a || []), ...(game.side_b || [])].map((p) => p.id).filter(Boolean);
  const partById = new Map(participants.map((p) => [p.id, p]));

  const batch = writeBatch(db);
  batch.update(doc(db, COL, gdId, SUB_GAMES, gid), {
    status: PLAY_GAME_STATUS.FINISHED, finished_at: serverTimestamp(), updated_at: serverTimestamp(),
  });
  playerIds.forEach((pid) => {
    if (!partById.has(pid)) return;
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), {
      available_since: now, available_tie: Math.random(), updated_at: serverTimestamp(),
    });
  });
  await batch.commit();
  await createAuditLog({ action: 'game_day_play_game_finished', actor, details: { game_day_id: gdId, game_id: gid } });

  // Cria o próximo jogo para a quadra liberada (se houver 4 disponíveis).
  if (!createNext) return { finished: gid, next: null };
  try {
    // A próxima partida da quadra mantém o tipo da que acabou, a não ser que
    // quem organiza tenha trocado o tipo daquela quadra na tela.
    const next = await createNextPlayGame(gdId, actor, {
      court: game.court, kind: kind || gameKindOf(game),
    });
    return { finished: gid, next };
  } catch (err) {
    return { finished: gid, next: null, reason: err.message };
  }
}

/**
 * Cancela (remove) um jogo ABERTO e devolve os jogadores à fila. Vale para o
 * Play e para o Americano aprimorado: o que se desfaz é o SORTEIO, não um
 * resultado.
 *
 * Partida com placar NÃO é cancelada por aqui — apagar um resultado é outra
 * ação, feita na lista de partidas concluídas, e que mexe no ranking do dia.
 * A guarda existe pela corrida real: entre abrir a confirmação e confirmar,
 * outra pessoa pode ter lançado o resultado na mesma quadra, e aí "cancelar a
 * partida" apagaria em silêncio um placar já publicado.
 */
export async function cancelPlayGame(gdId, gid, actor) {
  const [games, participants] = await Promise.all([
    listGameDayGames(gdId), listGameDayParticipants(gdId),
  ]);
  const game = games.find((g) => g.id === gid);
  if (!game) return;
  const temPlacar = game.score_a != null && game.score_b != null;
  if (game.status === PLAY_GAME_STATUS.FINISHED || temPlacar) {
    throw new Error(t('Esta partida já tem resultado lançado. Para desfazê-la, exclua-a na lista de partidas concluídas.'));
  }
  const now = Date.now();
  // Só quem ainda está no dia: atualizar a inscrição de quem saiu falharia o
  // lote inteiro, e a partida nunca seria cancelada.
  const noDia = new Set(participants.map((p) => p.id));
  const playerIds = [...(game.side_a || []), ...(game.side_b || [])]
    .map((p) => p.id).filter((pid) => pid && noDia.has(pid));
  const batch = writeBatch(db);
  batch.delete(doc(db, COL, gdId, SUB_GAMES, gid));
  playerIds.forEach((pid) => {
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), {
      available_since: now, available_tie: Math.random(), updated_at: serverTimestamp(),
    });
  });
  await batch.commit();
  await createAuditLog({ action: 'game_day_play_game_cancelled', actor, details: { game_day_id: gdId, game_id: gid } });
}

/**
 * Tira um jogador de um jogo aberto e coloca outro no lugar. Os dois TROCAM de
 * posição: quem sai assume o lugar do substituto na ordem de participação.
 *
 * Duas formas de uso, decididas por quem organiza na tela:
 *  - SEM `replacementId` → indisponível para esta partida: entra automaticamente
 *    o próximo elegível da ordem (comportamento histórico, inalterado);
 *  - COM `replacementId` → substituição escolhida: entra exatamente quem foi
 *    indicado, desde que esteja disponível e elegível.
 *
 * A elegibilidade é reconferida AQUI mesmo quando a tela já filtrou: a tela é
 * conveniência, o serviço é que decide.
 *
 * @param {string} gdId
 * @param {string} gid
 * @param {string} absentId          quem sai da partida
 * @param {object} actor
 * @param {{ replacementId?: string|null }} [opts]
 */
export async function noShowSwapPlayGame(gdId, gid, absentId, actor, opts = {}) {
  const [participants, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);
  const game = games.find((g) => g.id === gid);
  if (!game || game.status === PLAY_GAME_STATUS.FINISHED) throw new Error(t('Jogo não disponível.'));
  const inGameIds = [...(game.side_a || []), ...(game.side_b || [])].map((p) => p.id);
  if (!inGameIds.includes(absentId)) throw new Error(t('Jogador não está neste jogo.'));

  // Quem já foi substituído para FORA deste mesmo jogo não pode voltar a ele
  // (mesmo em uma segunda substituição na mesma partida).
  const swappedOutIds = Array.isArray(game.swapped_out_ids) ? game.swapped_out_ids.filter(Boolean) : [];

  const { order } = computePlayOrder({ participants, games });
  const escolhido = opts?.replacementId || null;
  // Partida de um GRUPO: quem entra no lugar, preferencialmente, é do mesmo
  // grupo (a partida carrega o `group_id`; sem ele, nada muda). Só preferência:
  // sem ninguém do grupo esperando, entra o próximo da ordem.
  const preferGroupId = game.group_id || null;
  let repl;
  if (escolhido) {
    if (escolhido === absentId) throw new Error(t('Escolha outro jogador para entrar.'));
    if (!isEligibleSwapReplacement(order, escolhido, { inGameIds, swappedOutIds })) {
      throw new Error(t('Esse jogador não está disponível para entrar nesta partida.'));
    }
    repl = order.find((p) => p.id === escolhido);
  } else {
    repl = pickSwapReplacement(order, { inGameIds, swappedOutIds, preferGroupId });
  }
  if (!repl) throw new Error(t('Não há substituto disponível na ordem de participação.'));

  const swapSide = (side) => (side || []).map((p) => (p.id === absentId
    ? { id: repl.id, name: repl.name || 'Jogador', user_id: repl.user_id || null, photo_url: repl.photo_url || null }
    : p));

  const nextSwappedOut = swappedOutIds.includes(absentId) ? swappedOutIds : [...swappedOutIds, absentId];
  const batch = writeBatch(db);
  batch.update(doc(db, COL, gdId, SUB_GAMES, gid), {
    side_a: swapSide(game.side_a),
    side_b: swapSide(game.side_b),
    // Registra o ausente como "substituído para fora" deste jogo (aditivo).
    swapped_out_ids: nextSwappedOut,
    updated_at: serverTimestamp(),
  });
  // O ausente assume a posição do substituto na fila (trocam de lugar) — se
  // ainda estiver no dia: quem já saiu não tem inscrição para atualizar, e o
  // lote falharia inteiro, sem a troca.
  if (participants.some((p) => p.id === absentId)) {
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, absentId), {
      available_since: Number(repl.available_since) || Date.now(),
      available_tie: Number.isFinite(Number(repl.available_tie)) ? Number(repl.available_tie) : Math.random(),
      updated_at: serverTimestamp(),
    });
  }
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_no_show', actor,
    details: {
      game_day_id: gdId, game_id: gid, absent_id: absentId, replaced_by: repl.id,
      // 'auto' = entrou o próximo da ordem; 'manual' = quem organiza escolheu.
      mode: escolhido ? 'manual' : 'auto',
    },
  });
  return { replacedBy: repl.id };
}

/**
 * Define/ajusta a indisponibilidade de um participante: "pular X partidas"
 * (`count` numérico; 0 = voltar à fila) ou "até voltar" (`PAUSE_UNTIL_BACK`).
 */
export async function setPlayParticipantSkip(gdId, pid, count, actor) {
  const fields = playSkipFields(count);
  const patch = { ...fields, updated_at: serverTimestamp() };
  if (fields.skip_remaining === 0) { patch.available_since = Date.now(); patch.available_tie = Math.random(); }
  await updateDoc(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), patch);
  await createAuditLog({
    action: 'game_day_play_skip_set',
    actor,
    details: {
      game_day_id: gdId, participant_id: pid,
      count: fields.skip_until_back ? null : fields.skip_remaining,
      until_back: fields.skip_until_back,
    },
  });
}

/** Define/limpa a DUPLA FIXA (mútua) de um participante. */
export async function setPlayParticipantPartner(gdId, pid, partnerId, actor) {
  const participants = await listGameDayParticipants(gdId);
  const byId = new Map(participants.map((p) => [p.id, p]));
  const me = byId.get(pid);
  if (!me) throw new Error(t('Participante não encontrado.'));
  if (partnerId && partnerId === pid) throw new Error(t('Escolha outro participante.'));

  const batch = writeBatch(db);
  const clearOldPartner = (p) => {
    if (p?.partner_id && p.partner_id !== pid && p.partner_id !== partnerId && byId.has(p.partner_id)) {
      batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, p.partner_id), { partner_id: null, updated_at: serverTimestamp() });
    }
  };

  if (!partnerId) {
    clearOldPartner(me);
    if (me.partner_id && byId.has(me.partner_id)) {
      batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, me.partner_id), { partner_id: null, updated_at: serverTimestamp() });
    }
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), { partner_id: null, updated_at: serverTimestamp() });
  } else {
    const partner = byId.get(partnerId);
    if (!partner) throw new Error(t('Parceiro não encontrado.'));
    clearOldPartner(me);
    clearOldPartner(partner);
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), { partner_id: partnerId, updated_at: serverTimestamp() });
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, partnerId), { partner_id: pid, updated_at: serverTimestamp() });
  }
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_partner_set', actor,
    details: { game_day_id: gdId, participant_id: pid, partner_id: partnerId || null },
  });
}

/**
 * Vincula VÁRIAS duplas de uma vez (Sugerir duplas, docs/61 §13): o mesmo
 * `partner_id` mútuo de `setPlayParticipantPartner`, num lote só. Quem perde o
 * parceiro porque ele entrou noutra dupla fica sem vínculo; o resto do dia não
 * é tocado. Só grava o que muda.
 *
 * @param {string} gdId
 * @param {Array<[string, string]>} pairs ids de participante
 */
export async function setPlayParticipantPartners(gdId, pairs, actor) {
  const participants = await listGameDayParticipants(gdId);
  const byId = new Map(participants.map((p) => [p.id, p]));
  const novo = new Map();
  for (const [x, y] of pairs || []) {
    if (!x || !y || x === y) throw new Error(t('Escolha outro participante.'));
    if (!byId.has(x) || !byId.has(y)) throw new Error(t('Participante não encontrado.'));
    if (novo.has(x) || novo.has(y)) throw new Error(t('A mesma pessoa está em duas duplas.'));
    novo.set(x, y);
    novo.set(y, x);
  }
  const batch = writeBatch(db);
  let mudou = 0;
  for (const p of participants) {
    const atual = p.partner_id || null;
    // Perde o vínculo quem tinha parceiro que agora está em outra dupla.
    const quero = novo.has(p.id) ? novo.get(p.id) : (atual && novo.has(atual) ? null : atual);
    if (quero !== atual) {
      batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, p.id), { partner_id: quero, updated_at: serverTimestamp() });
      mudou += 1;
    }
  }
  if (mudou === 0) return { changed: 0 };
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_partners_set', actor,
    details: { game_day_id: gdId, pairs: (pairs || []).length, changed: mudou },
  });
  return { changed: mudou };
}

/* --------------------------- Grupos do Play ------------------------------ */

/**
 * CONFIGURA os grupos do dia (flag `play_groups`): a lista e a política.
 *
 * É configuração, então a regra do Firestore só deixa quem configura o dia —
 * criador, gestor da arena ou administrador do clube. O administrador NOMEADO
 * opera o dia (move gente entre grupos), mas não redefine os grupos.
 *
 * Lista vazia desliga os grupos do dia. Quem estava num grupo removido tem o
 * campo limpo — higiene: a leitura já trata grupo que não existe como "sem
 * grupo", então um dia nunca fica errado por causa de uma limpeza que falhou.
 *
 * @param {string} gdId
 * @param {{ groups: object[], policy?: string }} config
 * @param {object} actor
 * @returns {Promise<{ play_groups: object[], play_groups_policy: string }>}
 */
export async function setPlayGroups(gdId, { groups = [], policy } = {}, actor) {
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const { valid, errors, value } = validatePlayGroups({ groups, policy });
  if (!valid) throw new Error(errors[0]);

  const antes = normalizePlayGroupsConfig(gd).groups;
  await updateDoc(doc(db, COL, gdId), { ...value, updated_at: serverTimestamp() });

  const ficam = new Set(value.play_groups.map((g) => g.id));
  const removidos = new Set(antes.filter((g) => !ficam.has(g.id)).map((g) => g.id));
  if (removidos.size > 0) {
    try {
      const participants = await listGameDayParticipants(gdId);
      const afetados = participants.filter((p) => removidos.has(p.play_group_id));
      if (afetados.length > 0) {
        const batch = writeBatch(db);
        afetados.forEach((p) => batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, p.id), {
          play_group_id: null, updated_at: serverTimestamp(),
        }));
        await batch.commit();
      }
    } catch (err) {
      logger.warn('setPlayGroups: limpeza de grupos removidos falhou (não crítico):', err);
    }
  }
  await createAuditLog({
    action: 'game_day_play_groups_set', actor,
    details: {
      game_day_id: gdId, groups: value.play_groups.length, policy: value.play_groups_policy,
      removed: removidos.size,
    },
  });
  return value;
}

/**
 * Muda o grupo de UM participante — e leva junto a dupla vinculada. O vínculo
 * só vale dentro do grupo: mover um sem o outro desfaria, em silêncio, o que
 * alguém pediu. Devolve quem mudou, para a tela poder dizer.
 *
 * `groupId: null` tira do grupo. `self: true` é a própria pessoa mudando de
 * grupo: aí só vale grupo ABERTO — o fechado é a organização que preenche.
 *
 * @returns {Promise<{ moved: string[] }>}
 */
export async function setPlayParticipantGroup(gdId, pid, groupId, actor, { self = false } = {}) {
  const [gd, participants] = await Promise.all([getGameDay(gdId), listGameDayParticipants(gdId)]);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const p = participants.find((x) => x.id === pid);
  if (!p) throw new Error(t('Participante não encontrado — ele pode ter saído do dia.'));

  const alvo = groupId || null;
  if (alvo) {
    const g = groupById(normalizePlayGroupsConfig(gd), alvo);
    if (!g) throw new Error(t('Esse grupo não existe mais.'));
    if (self && g.join !== 'open') {
      throw new Error(t('Este grupo é só a organização que preenche — peça a quem organiza o dia.'));
    }
  }

  const par = p.partner_id
    ? participants.find((x) => x.id === p.partner_id && x.partner_id === p.id)
    : null;
  const batch = writeBatch(db);
  const moved = [p.id, ...(par ? [par.id] : [])];
  moved.forEach((id) => batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, id), {
    play_group_id: alvo, updated_at: serverTimestamp(),
  }));
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_group_set', actor,
    details: { game_day_id: gdId, participant_ids: moved, group_id: alvo, self },
  });
  return { moved };
}

/**
 * Aplica de uma vez uma DISTRIBUIÇÃO (a prévia de "Distribuir por nível"):
 * `[{ pid, groupId }]`. Tudo ou nada — um grupo que não existe derruba a
 * operação inteira antes de escrever. Num lote só (o dia tem no máximo
 * `MAX_PARTICIPANTS`, bem abaixo do limite do lote).
 *
 * @returns {Promise<{ updated: number }>}
 */
export async function assignPlayGroups(gdId, assignments = [], actor) {
  const lista = (assignments || []).filter((a) => a?.pid);
  if (lista.length === 0) return { updated: 0 };
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const config = normalizePlayGroupsConfig(gd);
  if (lista.some((a) => a.groupId && !groupById(config, a.groupId))) {
    throw new Error(t('Um dos grupos não existe mais — confira a distribuição e tente de novo.'));
  }
  const batch = writeBatch(db);
  lista.forEach((a) => batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, a.pid), {
    play_group_id: a.groupId || null, updated_at: serverTimestamp(),
  }));
  await batch.commit();
  await createAuditLog({
    action: 'game_day_play_groups_assigned', actor,
    details: { game_day_id: gdId, participants: lista.length },
  });
  return { updated: lista.length };
}

/* ------------------------------- Ranking -------------------------------- */

/** Ids já espelhados em `club_event_games` para este dia de jogo. */
async function listRankingIds(gdId) {
  try {
    const snap = await getDocs(query(collection(db, COL_RANKING), where('event_id', '==', gdId)));
    return snap.docs.map((d) => d.id);
  } catch (err) {
    logger.error('listRankingIds (game day) falhou:', err);
    return [];
  }
}

/**
 * Lê os documentos já espelhados do dia (id → dados). Serve para propagar
 * edições de placar de jogos JÁ publicados (o domínio compara o resultado
 * gravado com o recém-calculado e só regrava o que mudou).
 */
async function listRankingDocs(gdId) {
  try {
    const snap = await getDocs(query(collection(db, COL_RANKING), where('event_id', '==', gdId)));
    return snap.docs.map((d) => ({ id: d.id, data: d.data() }));
  } catch (err) {
    logger.error('listRankingDocs (game day) falhou:', err);
    return [];
  }
}

/** Carrega uid → club_ids[] a partir dos perfis (para o clube por partida). */
async function loadClubIdsByUid(uids) {
  const map = new Map();
  const unique = Array.from(new Set((uids || []).filter(Boolean)));
  const CHUNK = 30;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    // eslint-disable-next-line no-await-in-loop
    const snap = await getDocs(query(collection(db, 'athlete_profiles'), where('__name__', 'in', slice)));
    snap.docs.forEach((d) => map.set(d.id, Array.isArray(d.data().club_ids) ? d.data().club_ids : []));
  }
  return map;
}

/**
 * Núcleo compartilhado do espelhamento de um dia de jogo do atleta em
 * `club_event_games`. Lê ids publicados/jogos/participantes, calcula o diff
 * idempotente via `buildGameDayRankingMatches` (domínio puro) e aplica o
 * batch. NÃO mexe no estado de publicação nem dispara recálculo.
 *
 * @returns {Promise<{ result: object, changed: boolean }>}
 */
async function applyGameDayMirror(gameDay, actor) {
  const [publishedDocs, games, participants] = await Promise.all([
    listRankingDocs(gameDay.id),
    listGameDayGames(gameDay.id),
    listGameDayParticipants(gameDay.id),
  ]);
  const clubIdsByUid = await loadClubIdsByUid(participants.map((p) => p.user_id));

  const publishedIds = publishedDocs.map((d) => d.id);
  const publishedById = new Map(publishedDocs.map((d) => [d.id, d.data]));

  const result = buildGameDayRankingMatches({
    gameDay, participants, games, clubIdsByUid, publishedIds, publishedById, publishedBy: actor?.uid || null,
  });

  const changed = result.toWrite.length > 0 || result.toRemove.length > 0;
  if (changed) {
    // `club_id` do espelho é imutável na regra (um `set` por cima de um
    // documento com outro clube é recusado): quem mudou de clube — vínculo novo,
    // trocado ou desfeito — é apagado num lote e recriado no seguinte.
    const clubChanged = result.toWrite.filter((w) => publishedById.has(w.id) && (publishedById.get(w.id)?.club_id ?? null) !== (w.payload.club_id ?? null));
    if (clubChanged.length) {
      const del = writeBatch(db);
      clubChanged.forEach((w) => del.delete(doc(db, COL_RANKING, w.id)));
      await del.commit();
    }
    const batch = writeBatch(db);
    result.toWrite.forEach((w) => batch.set(doc(db, COL_RANKING, w.id), w.payload));
    result.toRemove.forEach((id) => batch.delete(doc(db, COL_RANKING, id)));
    await batch.commit();
  }
  return { result, changed };
}

/**
 * O recálculo dos rankings NÃO acontece mais aqui.
 *
 * Quem recalcula é o SERVIDOR, no gatilho de `club_event_games`
 * (`functions/index.js` → `recomputeRankingOnClubEventGame`), disparado pela
 * própria escrita do espelho que acabou de ser feita — publicação, edição,
 * sincronização e despublicação, todas passam por ali.
 *
 * Por que a tentativa do cliente saiu: materializar ranking é escrita em
 * coleção que só o admin da plataforma pode gravar. Para todo mundo mais, a
 * chamada era recusada pela regra e morria num `catch` — custando, de graça,
 * a leitura da coleção INTEIRA de torneios a cada publicação. E para o admin
 * ela ainda concorria com o gatilho, recalculando duas vezes a mesma coisa.
 */

/**
 * Publica os resultados decididos do dia de jogo no ranking geral (e no ranking
 * de um clube quando todos os atletas de uma partida são do mesmo clube).
 * Idempotente.
 */
export async function publishGameDayToRanking(gameDay, actor) {
  if (!gameDay?.id) throw new Error(t('Dia de jogo inválido.'));
  // O ranking e o rating da plataforma são de pickleball: os esportes nunca
  // se misturam (docs/62 §1). O ranking do DIA segue valendo em todo esporte.
  if (!isDefaultSport(gameDay)) throw new Error(t('Por enquanto, só os dias de jogo de pickleball vão para o ranking da plataforma.'));
  const { result } = await applyGameDayMirror(gameDay, actor);

  await updateDoc(doc(db, COL, gameDay.id), {
    publish_to_ranking: true,
    published_at: serverTimestamp(),
    published_by: actor?.uid || null,
    published_count: result.toWrite.length,
    updated_at: serverTimestamp(),
  });


  await createAuditLog({
    action: 'game_day_published_to_ranking',
    actor,
    details: { game_day_id: gameDay.id, ...result.summary },
  });
  return result.summary;
}

/**
 * Sincroniza (best-effort) o espelhamento do dia de jogo QUANDO ele já foi
 * publicado no ranking. Chamada após alterações de jogos (inclusão/edição/
 * exclusão — inclusive AVULSAS lançadas depois da publicação inicial), para
 * que essas partidas entrem no ranking/rating/DUPR sem exigir republicação
 * manual.
 *
 * Guardas:
 *  - Só age se o dia estiver com `publish_to_ranking: true`.
 *  - Não altera o interruptor de publicação; apenas atualiza o espelho.
 *  - No-op silencioso se o dia não foi publicado ou se nada mudou.
 *
 * @param {string} gameDayId
 * @param {object} actor
 * @returns {Promise<{ synced: boolean, reason?: string }>}
 */
export async function syncGameDayRankingIfPublished(gameDayId, actor) {
  if (!db || !gameDayId) return { synced: false, reason: 'invalid' };

  let gameDay = null;
  try {
    const snap = await getDoc(doc(db, COL, gameDayId));
    gameDay = snap?.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    logger.error('syncGameDayRankingIfPublished: leitura do dia falhou:', err);
    return { synced: false, reason: 'read-failed' };
  }
  if (!gameDay) return { synced: false, reason: 'no-game-day' };
  if (!gameDay.publish_to_ranking) return { synced: false, reason: 'not-published' };

  const { result, changed } = await applyGameDayMirror(gameDay, actor);
  if (!changed) return { synced: false, reason: 'up-to-date' };

  await updateDoc(doc(db, COL, gameDayId), {
    ranking_synced_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });


  await createAuditLog({
    action: 'game_day_ranking_synced',
    actor,
    details: { game_day_id: gameDayId, ...result.summary },
  });
  return { synced: true, ...result.summary };
}

/**
 * Dispara (best-effort, SEM bloquear a mutação) a sincronização do espelho de
 * ranking após uma alteração de jogos, caso o dia já esteja publicado. Erros
 * apenas são logados — nunca interrompem a operação principal do organizador.
 * As partidas de origem (que o organizador vê) já foram gravadas de forma
 * síncrona; o espelho alimenta ranking/rating/DUPR e pode ser atualizado em
 * segundo plano.
 *
 * @param {string} gameDayId
 * @param {object} actor
 */
function autoSyncGameDayRanking(gameDayId, actor) {
  syncGameDayRankingIfPublished(gameDayId, actor).catch((err) =>
    logger.error('Auto-sincronização do ranking (game day) falhou:', err),
  );
}

/** Remove os resultados espelhados deste dia de jogo do ranking. */
export async function unpublishGameDayFromRanking(gameDay, actor) {
  if (!gameDay?.id) throw new Error(t('Dia de jogo inválido.'));
  const removed = await clearGameDayRanking(gameDay.id);
  await updateDoc(doc(db, COL, gameDay.id), {
    publish_to_ranking: false,
    unpublished_at: serverTimestamp(),
    published_count: 0,
    updated_at: serverTimestamp(),
  });
  await createAuditLog({ action: 'game_day_unpublished_from_ranking', actor, details: { game_day_id: gameDay.id, removed } });
  return { removed };
}

/** Apaga todos os espelhamentos deste dia de jogo (uso interno). */
async function clearGameDayRanking(gdId) {
  const ids = await listRankingIds(gdId);
  if (ids.length === 0) return 0;
  const batch = writeBatch(db);
  ids.forEach((id) => batch.delete(doc(db, COL_RANKING, id)));
  await batch.commit();
  return ids.length;
}

/** Metadados de publicação (contagem espelhada + estado). */
export async function getGameDayRankingMeta(gdId) {
  if (!db || !gdId) return { publishedIds: [] };
  const publishedIds = await listRankingIds(gdId);
  return { publishedIds };
}

/* --------------------- Meus jogos (desempenho pessoal) ------------------- */

async function loadNamesByUid(uids) {
  const map = new Map();
  const unique = Array.from(new Set((uids || []).filter(Boolean)));
  const CHUNK = 30;
  for (let i = 0; i < unique.length; i += CHUNK) {
    const slice = unique.slice(i, i + CHUNK);
    // eslint-disable-next-line no-await-in-loop
    const snap = await getDocs(query(collection(db, 'athlete_profiles'), where('__name__', 'in', slice)));
    snap.docs.forEach((d) => map.set(d.id, d.data().platform_name || d.data().full_name || 'Atleta'));
  }
  return map;
}

/**
 * Os jogos PUBLICADOS no ranking em que o atleta jogou (`club_event_games`),
 * já normalizados — os mesmos que alimentam o ranking, o rating 2.0–8.0 e o de
 * duplas. É leitura pública (a regra de `club_event_games` é `read: if true`),
 * então serve tanto para "Meu desempenho" quanto para o perfil de OUTRO
 * atleta, que não enxerga os dias de jogo privados de ninguém.
 *
 * 🐞 O perfil público contava só torneios: quem jogava em dia de jogo aparecia
 * no ranking com dezenas de jogos e, no próprio perfil, com "0 jogos".
 *
 * Uma consulta que FALHA lança (docs/27-FALHA-NAO-E-VAZIO.md).
 *
 * @param {string} uid
 * @returns {Promise<Array>} jogos normalizados (ver domain/myGames), do mais novo ao mais antigo
 */
export async function listPublishedGameDayGamesFor(uid) {
  if (!db || !uid) return [];
  // Duas consultas array-contains (o Firestore não junta as duas numa só).
  const [aSnap, bSnap] = await Promise.all([
    getDocs(query(collection(db, COL_RANKING), where('side_a_ids', 'array-contains', uid))),
    getDocs(query(collection(db, COL_RANKING), where('side_b_ids', 'array-contains', uid))),
  ]);
  const mirrorDocs = new Map();
  [...aSnap.docs, ...bSnap.docs].forEach((d) => mirrorDocs.set(d.id, { id: d.id, ...d.data() }));

  // Nomes dos parceiros e adversários (uids do espelho).
  const uidSet = new Set();
  mirrorDocs.forEach((m) => {
    (m.side_a_ids || []).forEach((x) => uidSet.add(x));
    (m.side_b_ids || []).forEach((x) => uidSet.add(x));
  });
  uidSet.delete(uid);
  const nameByUid = await loadNamesByUid(Array.from(uidSet)).catch(() => new Map());

  const out = [];
  mirrorDocs.forEach((m) => {
    const g = mirrorGameToMyGame(uid, m, nameByUid);
    if (g) out.push(g);
  });
  return out.sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
}

/**
 * Todos os jogos de DIA DE JOGO em que o atleta participou (decididos), para o
 * "Meu desempenho". Inclui:
 *  - o espelho publicado (`club_event_games`) — dias de jogo de clube e de atleta
 *    já publicados no ranking; e
 *  - a fonte dos dias de jogo do atleta (`game_days`) — SEMPRE, mesmo sem
 *    publicação no ranking, deduplicando contra o espelho.
 *
 * @param {string} uid
 * @returns {Promise<Array>} jogos normalizados (ver domain/myGames)
 */
export async function getMyGameDayGames(uid) {
  if (!db || !uid) return [];

  // 1) Espelho publicado onde o atleta aparece.
  const out = await listPublishedGameDayGamesFor(uid);
  const seen = new Set(out.map((g) => g.id));

  // 2) Fonte dos dias de jogo do atleta (inclui não publicados).
  const gdSnap = await getDocs(query(collection(db, COL), where('member_uids', 'array-contains', uid)));
  for (const gd of gdSnap.docs) {
    const gdData = gd.data();
    // "Meu desempenho" é de pickleball; os outros esportes não se misturam (docs/62 §1).
    if (!isDefaultSport(gdData)) continue;
    // eslint-disable-next-line no-await-in-loop
    const [gamesSnap, partsSnap] = await Promise.all([
      getDocs(collection(db, COL, gd.id, SUB_GAMES)),
      getDocs(collection(db, COL, gd.id, SUB_PARTICIPANTS)),
    ]);
    const partById = new Map(partsSnap.docs.map((p) => [p.id, p.data()]));
    gamesSnap.docs.forEach((gDoc) => {
      const game = { id: gDoc.id, ...gDoc.data() };
      if (seen.has(gameDayMirrorId(gd.id, game.id))) return; // já veio do espelho
      const g = sourceGameToMyGame(uid, gd.id, gdData.title, game, partById, {
        published: Boolean(gdData.publish_to_ranking),
      });
      if (g) { out.push(g); seen.add(g.id); }
    });
  }

  return out.sort((a, b) => Number(b.at || 0) - Number(a.at || 0));
}

export { gameDayRankingId, GAME_DAY_DATE_ID };


/* ===================== AMERICANO APRIMORADO (americano_live) ================
 *
 * Mesmo modelo de participante e de quadra do Play — por isso reaproveita
 * `computePlayOrder`, `writePlayGame`, `applySkipDecrement`,
 * `setPlayParticipantSkip`, `setPlayParticipantPartner`, `cancelPlayGame` e
 * `noShowSwapPlayGame` sem nenhuma duplicação.
 *
 * O que muda: QUEM joga com quem é decidido pelo motor do Americano
 * (`americanoLive.drawNextAmericanoLiveMatch`), e a partida termina com
 * PLACAR — o que a faz entrar no ranking do dia e, se o dia estiver publicado,
 * no ranking/rating da plataforma e no DUPR.
 * ========================================================================= */

/** Cria a PRÓXIMA partida do Americano aprimorado numa quadra. */
export async function createNextAmericanoLiveGame(gdId, actor, { court = null, kind = null } = {}) {
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const [participants, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);
  const targetCourt = quadraParaPartida(court, gd, games);

  const { order } = computePlayOrder({ participants, games });

  // Nível na régua unificada, só em memória (nada é gravado no participante).
  // Best-effort: sem ele o sorteio acontece igual, apenas sem o critério
  // terciário de equilíbrio de força.
  const niveis = await fetchUnifiedLevelsByParticipant(participants, gd).catch(() => ({}));

  const tipo = kindForCourt(kind, games, targetCourt, gd);
  const escolha = drawNextAmericanoLiveMatch(order, { games, levels: niveis, kind: tipo });
  if (!escolha) throw new Error(faltaGente(tipo, 'a próxima partida'));

  const byId = new Map(participants.map((p) => [p.id, p]));
  const batch = writeBatch(db);
  const gid = writePlayGame(batch, gdId, {
    court: targetCourt,
    side_a: playSideEntries(escolha.side_a, byId),
    side_b: playSideEntries(escolha.side_b, byId),
    order: Date.now(),
    format: GAME_DAY_FORMAT.AMERICANO_LIVE,
    kind: tipo,
  });
  const escolhidos = new Set(escolha.ids);
  applySkipDecrement(batch, gdId, participants.filter((p) => !escolhidos.has(p.id)));
  await batch.commit();
  await createAuditLog({
    action: 'game_day_americano_live_created', actor,
    details: { game_day_id: gdId, court: targetCourt, game_id: gid, kind: tipo },
  });
  return { gameId: gid, court: targetCourt, kind: tipo };
}

/**
 * Cria as próximas partidas de TODAS as quadras livres do Americano
 * aprimorado, DE UMA VEZ — mesma razão de `createPlayRoundForFreeCourts`.
 *
 * Aqui a espera já é natural: lançar o resultado LIBERA a quadra e não sorteia
 * nada (o fluxo de dois passos). Então basta lançar os resultados das quadras
 * e, com todas livres, sortear a rodada inteira.
 *
 * @returns {{ created: Array<{gameId:string, court:number}>, courts:number[] }}
 */
export async function createAmericanoLiveRoundForFreeCourts(gdId, actor, { courtKinds = null } = {}) {
  const gd = await getGameDay(gdId);
  if (!gd) throw new Error(t('Dia de jogo não encontrado.'));
  const [participants, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);

  const totalCourts = Math.max(1, Number(gd.play_courts) || 1);
  const livres = freePlayCourts({ courts: totalCourts, games });
  if (livres.length === 0) throw new Error(t('Todas as quadras já estão em jogo.'));

  const { order } = computePlayOrder({ participants, games });
  const niveis = await fetchUnifiedLevelsByParticipant(participants, gd).catch(() => ({}));

  // Mesma conta de tipo por quadra da previsão da tela (ver Play acima).
  const tipos = mergeCourtKinds(courtKindsFromGames(games, totalCourts, gd), courtKinds);
  const rodada = drawAmericanoLiveRoundForFreeCourts(order, {
    courts: totalCourts, games, levels: niveis, slots: PLAY_SLOTS, courtKinds: tipos,
  });
  if (rodada.length === 0) {
    throw new Error(faltaGente(tipoMaisBarato(livres, tipos), 'uma partida'));
  }

  const byId = new Map(participants.map((p) => [p.id, p]));
  const batch = writeBatch(db);
  const agora = Date.now();
  const created = [];
  const escolhidos = new Set();

  rodada.forEach(({ court, ids, side_a, side_b, kind }, i) => {
    const gid = writePlayGame(batch, gdId, {
      court,
      side_a: playSideEntries(side_a, byId),
      side_b: playSideEntries(side_b, byId),
      order: agora + i,
      format: GAME_DAY_FORMAT.AMERICANO_LIVE,
      kind,
    });
    created.push({ gameId: gid, court });
    ids.forEach((id) => escolhidos.add(id));
  });

  applySkipDecrement(batch, gdId, participants.filter((p) => !escolhidos.has(p.id)));
  await batch.commit();
  await createAuditLog({
    action: 'game_day_americano_live_round_created', actor,
    details: { game_day_id: gdId, courts: created.map((c) => c.court), games: created.length },
  });
  return { created, courts: created.map((c) => c.court) };
}

/**
 * O placar lançado → os campos do jogo. Aceita `sets` (um ou mais, como a tela
 * manda) ou o par `scoreA`/`scoreB` de sempre, que vale como um set. A tela
 * confere antes; aqui é refeito, porque o serviço é quem decide.
 */
function placarDoLancamento({ scoreA, scoreB, sets } = {}) {
  const lista = Array.isArray(sets) && sets.length > 0 ? sets : [{ a: scoreA, b: scoreB }];
  const r = resultFromSets(lista);
  if (!r.ok) throw new Error(r.error);
  return r.fields;
}

/**
 * LANÇA O RESULTADO de uma partida do Americano aprimorado.
 *
 * Diferente do Play (`finishPlayGame`, que já cria o próximo jogo sozinho),
 * aqui a partida apenas é CONCLUÍDA com placar e os quatro voltam ao fim da
 * fila. Criar a próxima é um segundo clique, deliberado — é o fluxo que o
 * organizador pediu: lançar o resultado, ver que foi salvo, e só então decidir
 * gerar a próxima.
 *
 * Se o dia já foi publicado no ranking, o espelho é sincronizado na hora, para
 * a partida entrar no rating e no DUPR sem exigir republicação manual.
 */
export async function submitAmericanoLiveResult(gdId, gid, placar = {}, actor) {
  const resultado = placarDoLancamento(placar);
  const [participants, games] = await Promise.all([
    listGameDayParticipants(gdId), listGameDayGames(gdId),
  ]);
  const game = games.find((g) => g.id === gid);
  if (!game) throw new Error(t('Partida não encontrada.'));
  // Lançada de outro aparelho enquanto esta tela estava aberta: lançar de novo
  // mandaria os quatro outra vez para o fim da fila — quem já está em outra
  // partida inclusive. Corrigir o placar é na lista de concluídas.
  if (game.status === PLAY_GAME_STATUS.FINISHED) {
    throw new Error(t('O resultado desta partida já foi lançado. Para corrigir, edite na lista de partidas concluídas.'));
  }

  const now = Date.now();
  const playerIds = [...(game.side_a || []), ...(game.side_b || [])]
    .map((p) => (typeof p === 'string' ? p : p?.id)).filter(Boolean);
  const partById = new Map(participants.map((p) => [p.id, p]));

  const batch = writeBatch(db);
  batch.update(doc(db, COL, gdId, SUB_GAMES, gid), {
    ...resultado,
    status: PLAY_GAME_STATUS.FINISHED,
    finished_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });
  // Os quatro voltam ao FIM da fila — é o que mantém a rotação girando.
  playerIds.forEach((pid) => {
    if (!partById.has(pid)) return;
    batch.update(doc(db, COL, gdId, SUB_PARTICIPANTS, pid), {
      available_since: now, available_tie: Math.random(), updated_at: serverTimestamp(),
    });
  });
  await batch.commit();

  await createAuditLog({
    action: 'game_day_americano_live_result', actor,
    details: { game_day_id: gdId, game_id: gid, ...resultado },
  });
  // Best-effort: o resultado já está gravado; uma falha aqui só adia o espelho.
  await syncGameDayRankingIfPublished(gdId, actor).catch(() => null);
  return { gameId: gid, court: game.court ?? null };
}

/** Criação MANUAL de uma partida do Americano aprimorado (com placar opcional). */
export async function createManualAmericanoLiveGame(
  gdId, { court = null, sideAIds = [], sideBIds = [], scoreA = null, scoreB = null, sets = null }, actor,
) {
  // 1 × 1 (simples) ou 2 × 2 (duplas), conferido aqui — Onda CF.
  const tipo = manualGameKind(sideAIds, sideBIds);
  const participants = await listGameDayParticipants(gdId);
  const byId = new Map(participants.map((p) => [p.id, p]));
  const ids = [...sideAIds, ...sideBIds].filter(Boolean);

  // Placar opcional: em branco, a partida vai para a quadra; preenchido (um
  // ou mais sets), registra um jogo que já aconteceu.
  const semPlacar = Array.isArray(sets)
    ? sets.every((x) => (x?.a ?? '') === '' && (x?.b ?? '') === '')
    : (scoreA == null || scoreB == null);
  const temPlacar = !semPlacar;
  const resultado = temPlacar ? placarDoLancamento({ scoreA, scoreB, sets }) : null;

  // REGRA DO FORMATO: ninguém em duas quadras ao mesmo tempo.
  //
  // Vale para a partida que VAI PARA A QUADRA (a que nasce sem placar). Uma
  // partida lançada JÁ COM resultado registra algo que aconteceu antes e não
  // ocupa quadra nenhuma — bloqueá-la impediria o organizador de recuperar um
  // jogo que esqueceu de lançar.
  //
  // A conferência é feita AQUI, e não só na tela: a tela é conveniência, o
  // serviço é que decide.
  if (!temPlacar) {
    const games = await listGameDayGames(gdId);
    const emQuadra = americanoLiveInCourtIds(games);
    const conflito = ids.filter((id) => emQuadra.has(id));
    if (conflito.length > 0) {
      const nomes = conflito.map((id) => byId.get(id)?.name || id).join(', ');
      throw new Error(t('Já está em quadra: {nomes}. Encerre a partida antes.', { nomes }));
    }
    if (court != null) {
      const ocupada = games.some((g) => g?.status !== PLAY_GAME_STATUS.FINISHED
        && g?.court != null && Number(g.court) === Number(court));
      if (ocupada) throw new Error(t('A quadra {court} já tem uma partida em andamento.', { court }));
    }
  }

  const batch = writeBatch(db);
  const gid = writePlayGame(batch, gdId, {
    court,
    side_a: playSideEntries(sideAIds, byId),
    side_b: playSideEntries(sideBIds, byId),
    order: Date.now(),
    format: GAME_DAY_FORMAT.AMERICANO_LIVE,
    kind: tipo,
  });
  if (temPlacar) {
    batch.update(doc(db, COL, gdId, SUB_GAMES, gid), {
      ...resultado,
      status: PLAY_GAME_STATUS.FINISHED, finished_at: serverTimestamp(),
    });
  }
  await batch.commit();
  await createAuditLog({
    action: 'game_day_americano_live_manual', actor,
    details: { game_day_id: gdId, game_id: gid, court, with_score: temPlacar },
  });
  if (temPlacar) await syncGameDayRankingIfPublished(gdId, actor).catch(() => null);
  return { gameId: gid };
}

/** Corrige o PLACAR de uma partida já concluída (e re-sincroniza o espelho). */
export async function updateAmericanoLiveResult(gdId, gid, placar = {}, actor) {
  const resultado = placarDoLancamento(placar);
  await updateDoc(doc(db, COL, gdId, SUB_GAMES, gid), {
    ...resultado, updated_at: serverTimestamp(),
  });
  await createAuditLog({
    action: 'game_day_americano_live_result_edited', actor,
    details: { game_day_id: gdId, game_id: gid, ...resultado },
  });
  await syncGameDayRankingIfPublished(gdId, actor).catch(() => null);
}
