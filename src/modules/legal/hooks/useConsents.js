/**
 * Hooks de consentimento aos documentos legais (flag legal_center).
 *
 * 🐞 Duas falhas faziam o aviso de aceite voltar a quem já tinha aceitado e
 * "travar" no botão (relato de 2026-12-13):
 *  1. A leitura dos aceites que FALHAVA (rede fraca, app voltando do segundo
 *     plano, cliente do Firestore sem conexão) virava "nenhum aceite": o aviso
 *     afirmava que faltava aceitar. Agora só se afirma pendência com a leitura
 *     respondida (`consentsKnown`); falha não é vazio (docs/27).
 *  2. Sem conexão, o `commit` do Firestore não termina nem falha — fica na fila
 *     esperando a rede — e o botão ficava em "Registrando…" para sempre. Agora
 *     o aceite vale NESTE aparelho na hora (guardado por usuário, só a versão
 *     de cada documento), o aviso fecha em até `ACEITE_ESPERA_MS`, a escrita
 *     segue na fila do Firestore e, se não chegar (aba fechada antes), é
 *     reenviada quando o servidor responder (`consentsToResend`).
 */

import { useEffect, useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { logger } from '@/core/lib/logger';
import { readViewPreference, writeViewPreference } from '@/core/lib/viewPreference';
import { listMyConsents, recordConsents } from '../services/consentService.js';
import { buildConsentMap, consentDocId, consentsToResend } from '../domain/consent.js';
import { getLegalDocument } from '../domain/legalDocuments.js';

/** Quanto o botão espera a confirmação do servidor antes de seguir. */
export const ACEITE_ESPERA_MS = 6000;

// Chave estável (contrato): mudar apaga os aceites guardados nos aparelhos.
const PREF_ACEITES = 'legal:aceites';

/** Aceites registrados neste aparelho por esta conta: `[{ doc_key, version }]`. */
export function readLocalConsents(uid) {
  if (!uid) return [];
  try {
    const mapa = JSON.parse(readViewPreference(uid, PREF_ACEITES) || '{}');
    return Object.entries(mapa || {})
      .filter(([, v]) => Number(v) > 0)
      .map(([doc_key, v]) => ({ doc_key, version: Number(v) }));
  } catch {
    return [];
  }
}

function saveLocalConsents(uid, docsMeta) {
  if (!uid) return;
  const mapa = {};
  readLocalConsents(uid).forEach((r) => { mapa[r.doc_key] = r.version; });
  docsMeta.forEach((m) => {
    const v = Number(m.version || 1);
    if (!(mapa[m.key] >= v)) mapa[m.key] = v;
  });
  writeViewPreference(uid, PREF_ACEITES, JSON.stringify(mapa));
}

// Reenvio uma vez por sessão por aceite (vários componentes leem o hook).
const reenviados = new Set();

/**
 * Consentimentos do usuário + mapa materializado (key → { version }).
 * `consentsKnown`: o servidor respondeu — só então um aviso pode AFIRMAR que
 * falta aceitar algo.
 */
export function useMyConsents() {
  const { user } = useAuth();
  const uid = user?.uid;
  const q = useQuery({
    queryKey: ['legal-consents', uid],
    queryFn: () => listMyConsents(uid),
    enabled: !!uid,
    staleTime: 60_000,
  });
  // Relido quando o cache muda (o aceite grava o aparelho e o cache juntos).
  const locais = useMemo(() => readLocalConsents(uid), [uid, q.dataUpdatedAt]); // eslint-disable-line react-hooks/exhaustive-deps
  const consentMap = useMemo(() => buildConsentMap([...(q.data || []), ...locais]), [q.data, locais]);

  useEffect(() => {
    if (!uid || !q.isSuccess) return;
    const faltam = consentsToResend(q.data, locais)
      .filter((c) => !reenviados.has(`${uid}:${c.key}:${c.version}`));
    if (faltam.length === 0) return;
    faltam.forEach((c) => reenviados.add(`${uid}:${c.key}:${c.version}`));
    recordConsents(user, faltam.map((c) => ({
      key: c.key, version: c.version, title: getLegalDocument(c.key)?.title || c.key,
    }))).catch((err) => logger.warn('Reenvio do aceite falhou (tenta na próxima abertura):', err));
  }, [uid, q.isSuccess, q.data, locais]); // eslint-disable-line react-hooks/exhaustive-deps

  return { ...q, consentMap, consentsKnown: q.isSuccess };
}

/**
 * Grava os aceites sem prender a tela: espera o servidor até `esperaMs`; se a
 * rede não responder, o aceite já vale neste aparelho e a escrita segue na
 * fila. Recusa de verdade (regra) chega como erro e NÃO vale no aparelho.
 */
export async function acceptConsentsNow(user, docsMeta, esperaMs = ACEITE_ESPERA_MS) {
  const envio = recordConsents(user, docsMeta);
  let timer;
  const esperou = new Promise((resolve) => { timer = setTimeout(() => resolve(null), esperaMs); });
  try {
    const gravados = await Promise.race([envio, esperou]);
    saveLocalConsents(user?.uid, docsMeta);
    if (gravados) return gravados;
    envio.catch((err) => logger.warn('Aceite na fila não foi aceito pelo servidor:', err));
    return docsMeta.map((m) => ({
      id: consentDocId(user.uid, m.key),
      user_id: user.uid,
      doc_key: m.key,
      version: Number(m.version || 1),
      doc_title: m.title || m.key,
      accepted_at_ms: Date.now(),
    }));
  } finally {
    clearTimeout(timer);
  }
}

function useAcceptMutation(toList) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (arg) => acceptConsentsNow(user, toList(arg)),
    // O aceite entra no cache NA HORA: o aviso fecha sem esperar a releitura.
    onSuccess: (records) => {
      qc.setQueryData(['legal-consents', user?.uid], (antes = []) => [
        ...antes.filter((r) => !records.some((n) => n.id === r.id)),
        // `accepted_at` gravado é o marcador do servidor; até a releitura vale o _ms.
        ...records.map((r) => ({ ...r, accepted_at: null })),
      ]);
      qc.invalidateQueries({ queryKey: ['legal-consents'] });
    },
  });
}

/** Aceite de UM documento (página do documento, caixa por papel). */
export function useAcceptConsent() {
  return useAcceptMutation((docMeta) => [docMeta]);
}

/** Aceite de vários documentos (os avisos de aceite), numa escrita só. */
export function useAcceptConsents() {
  return useAcceptMutation((docsMeta) => docsMeta || []);
}
