/**
 * REGULAMENTO do torneio (docs/26 §28): rascunho, aprovação, versões e
 * erratas, tudo pela `eventManage` (ações `reg_*`, `functions/tournamentRegulation.js`).
 * O PDF externo vai para a pasta de quem envia (`torneio-regulamento/{uid}/`)
 * e o servidor o copia para a pasta oficial ao publicar.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ref as storageRef, uploadBytes } from 'firebase/storage';
import { httpsCallable } from 'firebase/functions';
import { functions, storage } from '@/core/config/firebase';
import { t } from '@/core/i18n';
import { manageAction } from '@/modules/events/services/eventManageService';
import { DRAFT_LIMITS } from '@/modules/tournament/domain/regulationDraft';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { getRegulationModel, saveRegulationModel } from '@/modules/tournament/services/regulationModelService';

const chave = (id) => ['tournamentRegulation', id];

export function useTournamentRegulation(tournamentId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chave(tournamentId),
    queryFn: () => manageAction('reg_get', { kind: 'tournament', id: tournamentId }),
    enabled: enabled && Boolean(tournamentId),
    staleTime: 30_000,
  });
}

/** Uma ação; a resposta JÁ é a vista nova (o servidor devolve o `reg_get`). */
export function useTournamentRegulationAction(tournamentId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { kind: 'tournament', id: tournamentId, ...data }),
    onSuccess: (vista) => {
      if (vista && vista.ok) qc.setQueryData(chave(tournamentId), vista);
      else qc.invalidateQueries({ queryKey: chave(tournamentId) });
      // Publicar ou errata mudam a vitrine `tournaments.regulation_public`.
      qc.invalidateQueries({ queryKey: ['tournament', tournamentId] });
    },
  });
}

/** Confere o PDF antes de enviar: só PDF, até 10 MB (a regra do Storage recusa o resto). */
export function regulationFileError(file) {
  if (!file) return t('Escolha o arquivo.');
  if (file.type !== 'application/pdf') return t('Envie um arquivo PDF.');
  if (file.size > DRAFT_LIMITS.pdfBytes) return t('O arquivo passa de 10 MB.');
  return null;
}

/**
 * O regulamento PUBLICADO (docs/26 §28.2), pela função sem conta
 * `tournamentRegulationPublic`: a mesma leitura no app e em `/p/:id`.
 * `version` em branco = a versão em vigor. `{ found: false }` = não há.
 */
export function useTournamentRegulationPublic(tournamentId, version = null, { enabled = true } = {}) {
  return useQuery({
    queryKey: ['tournamentRegulationPublic', tournamentId, version || 0],
    queryFn: async () => {
      if (!functions) throw new Error(t('Firebase não está configurado neste ambiente.'));
      const { data } = await httpsCallable(functions, 'tournamentRegulationPublic', { timeout: 30_000 })({ id: tournamentId, ...(version ? { version } : {}) });
      return data;
    },
    enabled: enabled && Boolean(tournamentId),
    staleTime: 5 * 60_000,
  });
}

export async function uploadRegulationPdf({ uid, file }) {
  const erro = regulationFileError(file);
  if (erro) throw new Error(erro);
  if (!storage || !uid) throw new Error(t('Firebase não está configurado neste ambiente.'));
  const path = `torneio-regulamento/${uid}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.pdf`;
  await uploadBytes(storageRef(storage, path), file, { contentType: 'application/pdf' });
  return { path, name: String(file.name || 'regulamento.pdf').slice(0, 120), size: Number(file.size) || 0 };
}

/**
 * A FEDERAÇÃO que chancelou (docs/26 §28.3): os regulamentos dos torneios
 * dela que esperam aprovação, e as ações `reg_fed_*` da equipe de competições.
 */
const chaveFed = (fedId) => ['federationRegulations', fedId];

export function useFederationRegulations(federationId, { enabled = true } = {}) {
  return useQuery({
    queryKey: chaveFed(federationId),
    queryFn: () => manageAction('reg_fed_list', { federationId }),
    enabled: enabled && Boolean(federationId),
    staleTime: 30_000,
  });
}

export function useFederationRegulationAction(federationId) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ action, ...data }) => manageAction(action, { federationId, ...data }),
    onSuccess: (r) => {
      if (r && r.ok && Array.isArray(r.items)) qc.setQueryData(chaveFed(federationId), r);
      else qc.invalidateQueries({ queryKey: chaveFed(federationId) });
    },
  });
}

/**
 * O MODELO da plataforma (docs/26 §28.3): ponto de partida do torneio que
 * ainda não tem rascunho. Falhando a leitura, `data` fica indefinido.
 */
const chaveModelo = ['tournament', 'regulation-model'];

export function useRegulationModel({ enabled = true } = {}) {
  return useQuery({ queryKey: chaveModelo, queryFn: getRegulationModel, enabled, staleTime: 5 * 60_000 });
}

export function useSaveRegulationModel() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: (model) => saveRegulationModel(model, user),
    onSuccess: (m) => qc.setQueryData(chaveModelo, m),
  });
}

/** O PDF próprio que espera aprovação, aberto numa aba (o Storage não deixa a federação ler). */
export async function openPendingRegulationPdf(federationId, tournamentId) {
  const r = await manageAction('reg_fed_file', { federationId, id: tournamentId });
  const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
