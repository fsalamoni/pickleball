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
