/**
 * Modalidades e níveis dentro de um torneio.
 * Cada modalidade representa uma "categoria" jogável: ex. Duplas Masculinas Avançado.
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import {
  MODALITY_FORMAT,
  SKILL_LEVEL,
  GENDER_CATEGORY,
  AGE_CATEGORY,
} from '../domain/constants.js';
import { DEFAULT_MAX_ENTRIES, normalizeMaxEntries } from '../domain/capacity.js';
import { normalizeScoringConfig } from '../domain/scoring.js';
import { normalizeSchedulingConfig } from '../domain/scheduling.js';
import { normalizePhases } from '../domain/phases.js';
import { normalizeTeamConfig } from '../domain/teamFormat.js';

/** Campos de agendamento mantidos na modalidade. */
const SCHEDULING_FIELDS = [
  'court_count',
  'court_numbers',
  'match_duration_minutes',
  'play_date',
  'play_start_time',
  'play_end_time',
];

const COL = 'tournament_modalities';

export async function createModality(tournamentId, data, actor) {
  const id = doc(collection(db, COL)).id;
  const payload = {
    id,
    tournament_id: tournamentId,
    name: data.name?.trim() || 'Modalidade',
    format: data.format || MODALITY_FORMAT.DOUBLES,
    skill_level: data.skill_level || SKILL_LEVEL.INTERMEDIATE,
    gender_category: data.gender_category || GENDER_CATEGORY.OPEN,
    age_category: data.age_category || AGE_CATEGORY.OPEN,
    max_entries: normalizeMaxEntries(data.max_entries, { defaultValue: DEFAULT_MAX_ENTRIES, allowUnlimited: true }),
    entry_fee_cents: Math.max(0, Number(data.entry_fee_cents) || 0),
    /** Override de regras de pontuação (opcional, herda do torneio se vazio). */
    scoring_override: data.scoring_override ? normalizeScoringConfig(data.scoring_override) : null,
    /**
     * Estrutura de fases. Array em ordem de execução. Normalizado para garantir
     * compatibilidade com fases simples (legado) e com fases multi-fase novas.
     */
    stages: normalizePhases(data.stages),
    /**
     * Formato de EQUIPES (flag team_tournaments): quando presente, a modalidade
     * é disputada por equipes e cada "jogo" da fase é um confronto de equipes.
     * `null` = modalidade comum (comportamento atual, inalterado).
     */
    team_config: data.team_config ? normalizeTeamConfig(data.team_config).value : null,
    /**
     * Configuração de agendamento: quadras disponíveis, janela de horários e
     * duração média dos jogos. Usada pelo sorteio para marcar cada jogo em uma
     * quadra e horário, sem conflito de jogadores.
     */
    ...normalizeSchedulingConfig(data),
    notes: data.notes || '',
    /** Pickleball adaptado (`docs/50` §41): a categoria da federação; ausente = não é adaptada. */
    adapted_class: data.adapted_class || null,
    adapted_class_label: data.adapted_class ? data.adapted_class_label || null : null,
    /** Enviar os resultados ao DUPR (escolha de quem cria; null = padrão da plataforma). `docs/51` §8. */
    dupr_submit: typeof data.dupr_submit === 'boolean' ? data.dupr_submit : null,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  };
  await setDoc(doc(db, COL, id), payload);
  await createAuditLog({
    action: 'modality_created',
    actor,
    details: { tournament_id: tournamentId, modality_id: id, name: payload.name },
  });
  return id;
}

export async function updateModality(id, updates, actor) {
  const normalizedUpdates = { ...updates };
  if (Object.hasOwn(normalizedUpdates, 'max_entries')) {
    normalizedUpdates.max_entries = normalizeMaxEntries(normalizedUpdates.max_entries, {
      defaultValue: DEFAULT_MAX_ENTRIES,
      allowUnlimited: true,
    });
  }
  // Normaliza os campos de agendamento que estiverem sendo atualizados.
  if (SCHEDULING_FIELDS.some((f) => Object.hasOwn(normalizedUpdates, f))) {
    Object.assign(normalizedUpdates, normalizeSchedulingConfig(normalizedUpdates));
  }
  // Normaliza as fases quando estiverem sendo atualizadas.
  if (Object.hasOwn(normalizedUpdates, 'stages')) {
    normalizedUpdates.stages = normalizePhases(normalizedUpdates.stages);
  }
  // Normaliza a config de equipes quando estiver sendo atualizada.
  if (Object.hasOwn(normalizedUpdates, 'team_config')) {
    normalizedUpdates.team_config = normalizedUpdates.team_config
      ? normalizeTeamConfig(normalizedUpdates.team_config).value
      : null;
  }
  await updateDoc(doc(db, COL, id), { ...normalizedUpdates, updated_at: serverTimestamp() });
  await createAuditLog({
    action: 'modality_updated',
    actor,
    details: { modality_id: id, fields: Object.keys(normalizedUpdates) },
  });
}

export async function deleteModality(id, actor) {
  await deleteDoc(doc(db, COL, id));
  await createAuditLog({ action: 'modality_deleted', actor, details: { modality_id: id } });
}

export async function getModality(id) {
  const snap = await getDoc(doc(db, COL, id));
  return snap.exists() ? snap.data() : null;
}

export async function listModalities(tournamentId) {
  const q = query(
    collection(db, COL),
    where('tournament_id', '==', tournamentId),
    orderBy('created_at', 'asc'),
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => d.data());
}
