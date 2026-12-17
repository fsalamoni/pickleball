/**
 * O aviso de uma modalidade cancelada, juntada com outra ou que RECEBEU
 * inscrições de outra (docs/26 §21, Parte 4). Juntar categorias é exceção à
 * regra, e a tela diz qual. Não depende do V2: a página pública V1 usa igual.
 */
import React from 'react';
import { activeMerges } from '../domain/modalityMinimum.js';
import { t } from '@/core/i18n';

export default function ModalityClosedNote({ modality, className = '' }) {
  const c = modality && modality.closed;
  if (c && c.kind === 'cancelled') {
    return (
      <p className={`rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800 ${className}`}>
        <strong>{t('Modalidade cancelada.')}</strong>{' '}
        {c.reason ? t('Motivo: {motivo}', { motivo: c.reason }) : t('Não atingiu o mínimo de inscrições. Quem pagou recebe a devolução.')}
      </p>
    );
  }
  if (c && c.kind === 'merged') {
    return (
      <p className={`rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800 ${className}`}>
        <strong>{t('Juntada com “{nome}”.', { nome: c.into_name || t('outra modalidade') })}</strong>{' '}
        {t('Não atingiu o mínimo de inscrições e as inscrições seguiram para lá.')}
      </p>
    );
  }
  const recebidas = activeMerges(modality);
  if (recebidas.length === 0) return null;
  return (
    <p className={`rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 ${className}`}>
      <strong>{t('Exceção à regra · categorias juntadas.')}</strong>{' '}
      {t('Recebeu as inscrições de {nomes}, que não atingiram o mínimo.', { nomes: recebidas.map((e) => `“${e.from_name || '—'}”`).join(', ') })}
    </p>
  );
}
