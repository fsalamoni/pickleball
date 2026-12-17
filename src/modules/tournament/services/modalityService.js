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
  limit,
  deleteField,
} from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { createAuditLog } from '@/core/services/auditService';
import {
  MODALITY_FORMAT,
  SKILL_LEVEL,
  GENDER_CATEGORY,
  REGISTRATION_STATUS,
} from '../domain/constants.js';
import { DEFAULT_MAX_ENTRIES, normalizeMaxEntries } from '../domain/capacity.js';
import { normalizeScoringConfig } from '../domain/scoring.js';
import { normalizeSchedulingConfig } from '../domain/scheduling.js';
import { normalizePhases } from '../domain/phases.js';
import { normalizeTeamConfig } from '../domain/teamFormat.js';
import { sportField, sportOf, sportPatch } from '@/core/domain/sports';
import { t } from '@/core/i18n';
import { ageCategoryFields, CUSTOM_AGE } from '../domain/tournamentLists.js';
import { levelCategoryFields } from '../domain/modalityLevel.js';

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

/**
 * O que só existe no pickleball e sai da modalidade de outro esporte
 * (docs/62 §5H): equipes (o formato é o da MLP), envio ao DUPR e a categoria
 * de pickleball adaptado da federação.
 */
const SO_DO_PICKLEBALL = Object.freeze({
  team_config: null, dupr_submit: null, adapted_class: null, adapted_class_label: null,
});
const soDoPickleball = (sport) => (sportField(sport).sport ? SO_DO_PICKLEBALL : {});

/** A modalidade já tem inscrição ativa ou jogo? (é o que trava a troca de esporte) */
async function modalityInUse(id) {
  const [jogos, inscricoes] = await Promise.all([
    getDocs(query(collection(db, 'tournament_matches'), where('modality_id', '==', id), limit(1))),
    getDocs(query(collection(db, 'tournament_registrations'), where('modality_id', '==', id))),
  ]);
  return !jogos.empty || inscricoes.docs.some((d) => d.data().status !== REGISTRATION_STATUS.CANCELLED);
}

export async function createModality(tournamentId, data, actor) {
  const id = doc(collection(db, COL)).id;
  const payload = {
    id,
    tournament_id: tournamentId,
    name: data.name?.trim() || 'Modalidade',
    format: data.format || MODALITY_FORMAT.DOUBLES,
    // Outro esporte nasce OPEN: os níveis dele não são os do pickleball (§5I).
    skill_level: data.skill_level || (sportField(data.sport).sport ? SKILL_LEVEL.OPEN : SKILL_LEVEL.INTERMEDIATE),
    // Categoria PRÓPRIA do torneio (`other`): grava o nome (docs/26 §22.4).
    ...(data.skill_level === 'other' ? levelCategoryFields(data) : {}),
    gender_category: data.gender_category || GENDER_CATEGORY.OPEN,
    // A faixa etária (docs/26 §22): do catálogo grava só o id; a linha própria
    // do torneio grava a fotografia (nome + idade mínima/máxima).
    ...ageCategoryFields(data),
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
    /** O padrão de formato que a modalidade segue (docs/26 §21): ausente = formato configurado à mão. */
    ...(data.format_rule ? { format_rule: data.format_rule } : {}),
    /** O esporte (docs/62 §5H): pickleball não grava nada; outro esporte tira o que é só do pickleball. */
    ...sportField(data.sport),
    ...soDoPickleball(data.sport),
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
  // A faixa etária (docs/26 §22): normalizada como na criação; voltar ao
  // catálogo apaga a fotografia da linha própria.
  if (Object.hasOwn(normalizedUpdates, 'age_category')) {
    const faixa = ageCategoryFields(normalizedUpdates);
    delete normalizedUpdates.age_label;
    delete normalizedUpdates.age_min;
    delete normalizedUpdates.age_max;
    Object.assign(normalizedUpdates, faixa);
    if (faixa.age_category !== CUSTOM_AGE) {
      Object.assign(normalizedUpdates, { age_label: deleteField(), age_min: deleteField(), age_max: deleteField() });
    }
  }
  // A categoria própria (`other`) guarda o nome; sair dela apaga o nome.
  if (Object.hasOwn(normalizedUpdates, 'skill_level')) {
    const { level_label: nome } = levelCategoryFields(normalizedUpdates);
    normalizedUpdates.level_label = nome ?? deleteField();
  }
  // O esporte (docs/62 §5H): sem mudança, nada é gravado (pickleball segue sem
  // o campo); com inscritos ou jogos ele não muda mais — nível, placar e
  // ranking daquela gente são do esporte em que se inscreveram.
  if (Object.hasOwn(normalizedUpdates, 'sport')) {
    const novo = sportPatch(normalizedUpdates.sport);
    delete normalizedUpdates.sport;
    const atual = await getModality(id);
    if (sportOf(atual) !== sportOf(novo)) {
      if (await modalityInUse(id)) {
        throw new Error(t('Esta modalidade já tem inscritos ou jogos: o esporte não muda mais. Crie outra modalidade para o outro esporte.'));
      }
      Object.assign(normalizedUpdates, novo, soDoPickleball(novo.sport));
    }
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
