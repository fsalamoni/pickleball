/** Peças pequenas do evento de pessoa, usadas na lista, na página e na gestão. */
import React from 'react';
import { t } from '@/core/i18n';
import { V2Badge } from '@/v2/ui/primitives';
import { PERSON_EVENT_ORGANIZER_LABELS, isPersonEventOver } from '@/modules/events/domain/personEvent';

/** Situação do evento: rascunho, cancelado, oculto, encerrado ou nada (publicado e por vir). */
export function PersonEventStatusBadge({ ev }) {
  if (!ev) return null;
  if (ev.hidden) return <V2Badge tone="red">{t('Oculto pela moderação')}</V2Badge>;
  if (ev.status === 'draft') return <V2Badge tone="amber">{t('Rascunho')}</V2Badge>;
  if (ev.status === 'cancelled') return <V2Badge tone="red">{t('Cancelado')}</V2Badge>;
  if (isPersonEventOver(ev)) return <V2Badge tone="neutral">{t('Encerrado')}</V2Badge>;
  return <V2Badge tone="green">{t('Publicado')}</V2Badge>;
}

/** "Organizado por: …" — a pessoa, ou o clube/arena/professor/federação em nome de quem marcou. */
export function organizerLine(ev) {
  const o = ev?.organizer;
  if (!o || o.type === 'athlete') return t('Organizado por {nome}', { nome: o?.name || ev?.owner_name || t('Atleta') });
  return t('Organizado por {nome}', { nome: `${o.name || ''} (${t(PERSON_EVENT_ORGANIZER_LABELS[o.type] || '')})` });
}
