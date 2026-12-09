import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { logger } from '@/core/lib/logger';

export const AUDIT_ACTION_LABELS = {
  user_profile_updated: 'Perfil atualizado',
  tournament_created: 'Torneio criado',
  tournament_updated: 'Torneio atualizado',
  tournament_status_changed: 'Status do torneio alterado',
  tournament_admin_added: 'Admin de torneio adicionado',
  tournament_admin_removed: 'Admin de torneio removido',
  modality_created: 'Modalidade criada',
  modality_updated: 'Modalidade atualizada',
  modality_deleted: 'Modalidade excluída',
  planner_applied: 'Cenário sugerido criado no evento',
  planner_undone: 'Cenário sugerido desfeito',
  registration_created: 'Inscrição realizada',
  registration_updated: 'Inscrição atualizada',
  provisional_registrations_claimed: 'Inscrições provisórias vinculadas',
  provisional_registrations_migrated: 'Dados provisórios migrados para conta definitiva',
  registration_deleted: 'Inscrição removida',
  matches_generated: 'Jogos gerados (sorteio)',
  match_result_recorded: 'Resultado lançado',
  match_scheduled: 'Jogo agendado',
  match_deleted: 'Jogo excluído',
  club_created: 'Clube criado',
  club_updated: 'Clube atualizado',
  club_deleted: 'Clube excluído',
  club_invite_regenerated: 'Código de convite do clube renovado',
  club_member_joined: 'Ingressou no clube',
  club_member_left: 'Saiu do clube',
  club_member_removed: 'Membro removido do clube',
  club_admin_added: 'Admin de clube adicionado',
  club_admin_removed: 'Admin de clube removido',
  club_event_created: 'Evento de clube criado',
  club_event_updated: 'Evento de clube atualizado',
  club_event_deleted: 'Evento de clube excluído',
  club_post_deleted: 'Publicação do mural removida',
  platform_archive_tournament: 'Torneio arquivado (admin)',
  platform_unarchive_tournament: 'Torneio desarquivado (admin)',
  tournament_archived: 'Torneio arquivado',
  tournament_unarchived: 'Torneio desarquivado',
  athlete_profile_restored: 'Perfil de atleta restaurado pelo admin',
  athlete_profiles_resynced: 'Diretório de atletas re-sincronizado em lote (admin)',
  registrations_bulk_removed: 'Inscrições provisórias removidas em massa',
  platform_owner_self_restored: 'Owner restaurou o próprio admin via rota de emergência',
  platform_delete_tournament: 'Torneio excluído (admin)',
  platform_feature_flag_changed: 'Feature flag alterada (admin)',
  tournament_groups_set: 'Grupos da fase definidos',
  tournament_group_markers_cleared: 'Marcadores de grupo corrigidos (grupo único)',
  tournament_group_metadata_cleared: 'Metadados de grupo removidos (grupo único)',
  tournament_phase_advanced: 'Fase avançada (classificados)',
  dupr_matches_exported: 'Partidas exportadas para o DUPR (admin)',
  dupr_matches_submitted: 'Partidas marcadas como lançadas no DUPR (admin)',
  dupr_matches_reopened: 'Partidas voltaram para pendente no DUPR (admin)',
  dupr_matches_excluded: 'Partidas marcadas para não lançar no DUPR (admin)',
  dupr_export_queue_removed: 'Partidas retiradas da lista de exportação DUPR (admin)',
  dupr_export_queue_restored: 'Partidas devolvidas à lista de exportação DUPR (admin)',
  club_event_date_published_to_ranking: 'Dia de jogo publicado no ranking',
  club_event_date_unpublished_from_ranking: 'Dia de jogo removido do ranking',
  club_event_date_ranking_synced: 'Dia de jogo sincronizado no ranking (partidas avulsas)',
  game_day_published_to_ranking: 'Dia de jogo (atleta) publicado no ranking',
  game_day_unpublished_from_ranking: 'Dia de jogo (atleta) removido do ranking',
  game_day_ranking_synced: 'Dia de jogo (atleta) sincronizado no ranking (partidas avulsas)',
  // Gamificação V2 — só ações que MEXEM EM OUTRO usuário ou distribuem
  // benefício. Ganho de XP/missão diária é ruído: acontece o tempo todo e não
  // tem valor de auditoria.
  gamification_kudo_given: 'Kudo enviado a outro atleta',
  gamification_referral_registered: 'Indicação registrada (novo atleta via convite)',
  gamification_crew_created: 'Crew criada',
  gamification_mentorship_started: 'Mentoria iniciada',
  // Gravado pelo SERVIDOR (função adminDeleteAccounts), com o mesmo formato.
  admin_account_deleted: 'Cadastro excluído pelo admin',
  // Divulgação da PLATAFORMA (Onda CG). As do professor (`coach_promo_*`)
  // seguem o padrão das da arena: sem rótulo, a ação crua basta.
  platform_promo_coupon_created: 'Cupom da plataforma criado',
  platform_promo_coupon_updated: 'Cupom da plataforma editado',
  platform_promo_coupon_enabled: 'Cupom da plataforma religado',
  platform_promo_coupon_disabled: 'Cupom da plataforma desligado',
  platform_promo_coupon_deleted: 'Cupom da plataforma apagado',
  platform_promo_coupon_redeemed: 'Uso de cupom da plataforma registrado',
  platform_promo_coupon_cost_set: 'Custo de vale da plataforma definido',
  platform_promo_campaign_sent: 'Campanha da plataforma publicada',
  platform_promo_campaign_updated: 'Campanha da plataforma editada',
  platform_promo_campaign_deleted: 'Campanha da plataforma apagada',
  // Gamificação V2 (Onda DA) — só o que muda configuração, distribui benefício
  // ou mexe na conta de outra pessoa.
  platform_gamification_config_changed: 'Configuração da gamificação alterada (admin)',
  gamification_challenge_created: 'Desafio criado',
  gamification_challenge_updated: 'Desafio editado',
  gamification_challenge_cancelled: 'Desafio cancelado',
  gamification_reward_created: 'Recompensa criada',
  gamification_reward_updated: 'Recompensa editada',
  gamification_claim_decided: 'Pedido de recompensa decidido',
  gamification_flag_reviewed: 'Sinal de integridade revisado (admin)',
  gamification_account_moderated: 'Conta moderada no placar da gamificação (admin)',
  gamification_progress_reset: 'Progressão da gamificação recalculada do zero (admin)',
  // Centro de Treino (flag training_center).
  training_item_created: 'Treino/drill criado',
  training_item_updated: 'Treino/drill editado',
  training_item_deleted: 'Treino/drill excluído',
  training_item_shared: 'Treino/drill indicado a outro atleta',
  training_item_sent_students: 'Treino/drill enviado aos alunos',
  training_item_approved: 'Treino/drill aprovado para a biblioteca (admin)',
  training_item_rejected: 'Treino/drill não aprovado (admin)',
  training_item_hidden: 'Treino/drill ocultado (admin)',
  training_item_unhidden: 'Treino/drill voltou a aparecer (admin)',
  training_item_featured: 'Destaque de treino/drill alterado (admin)',
  training_report_created: 'Treino/drill denunciado',
  training_report_resolved: 'Denúncia de treino/drill resolvida (admin)',
  training_report_deleted: 'Denúncia de treino/drill apagada (admin)',
  training_settings_updated: 'Configurações do Centro de Treino alteradas (admin)',
  training_professor_verified: 'Professor verificado no Centro de Treino: publica sem fila (admin)',
  training_professor_unverified: 'Professor deixou de ser verificado no Centro de Treino (admin)',
  training_seed_installed: 'Biblioteca inicial do treino instalada/atualizada (admin)',
  training_items_imported: 'Treinos/drills importados em lote (admin)',
  admin_broadcast_sent: 'Aviso em massa enviado pelo admin',
  admin_profile_reminder_sent: 'Pedido de completar o cadastro enviado pelo admin',
  admin_user_records_exported: 'Planilha de cadastros baixada pelo admin',
};

export async function createAuditLog({
  action,
  actor,
  tournamentId = null,
  userId = null,
  userName = null,
  userEmail = null,
  details = {},
}) {
  if (!actor?.uid || !action) return;

  const actorName = actor.displayName || actor.email || actor.uid;
  const createdAtMs = Date.now();

  try {
    await addDoc(collection(db, 'audit_logs'), {
      log_number: Number(`${createdAtMs}${randomNumericSuffix()}`),
      action,
      action_label: AUDIT_ACTION_LABELS[action] || action,
      actor_id: actor.uid,
      actor_name: actorName,
      actor_email: actor.email || '',
      tournament_id: tournamentId || null,
      user_id: userId || actor.uid,
      user_name: userName || actorName,
      user_email: userEmail || actor.email || '',
      details,
      created_at_ms: createdAtMs,
      created_at: serverTimestamp(),
    });
  } catch (err) {
    logger.error('Audit log failed:', err);
  }
}

/**
 * Adds entropy to the millisecond timestamp so visible log numbers remain
 * unique when several records are created nearly simultaneously.
 */
function randomNumericSuffix() {
  if (globalThis.crypto?.getRandomValues) {
    const values = new Uint16Array(1);
    globalThis.crypto.getRandomValues(values);
    return String(values[0]).padStart(5, '0');
  }
  return String(performance.now()).replace(/\D/g, '').slice(-5).padStart(5, '0');
}

export function formatAuditDate(value, fallbackMs) {
  const date = toDate(value) || (fallbackMs ? new Date(fallbackMs) : null);
  if (!date) return '—';
  return date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value.seconds === 'number') return new Date(value.seconds * 1000);
  if (typeof value.toDate === 'function') return value.toDate();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}
