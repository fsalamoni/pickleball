/**
 * A COR de cada categoria na página do torneio (docs/26 §28; o desenho do
 * Flavio de 2026-12-18): Iniciante verde, Intermediário azul, Avançado laranja,
 * PRO roxo, aberta em tinta. É cor de IDENTIDADE, não de estado — por isso o
 * laranja (isento no guarda `dividaDeDesign.test.js`, como os grupos do Play).
 * Quem decide o tom é `modalityTone` (domínio); aqui só as classes.
 */
import React from 'react';
import { cn } from '@/core/lib/utils';
import { modalityTone } from '@/modules/tournament/domain/pageLook';
import { modalityLevelLabel } from '@/modules/tournament/domain/modalityLevel';

/** `pill`: a etiqueta; `bar`: a barra das vagas; `stripe`: a faixa da borda do cartão. */
export const LEVEL_TONE_STYLE = Object.freeze({
  beginner: { pill: 'bg-green-100 text-green-800', bar: 'bg-green-600', stripe: 'bg-green-500' },
  intermediate: { pill: 'bg-blue-100 text-blue-800', bar: 'bg-blue-600', stripe: 'bg-blue-500' },
  advanced: { pill: 'bg-orange-100 text-orange-800', bar: 'bg-orange-600', stripe: 'bg-orange-500' },
  pro: { pill: 'bg-violet-100 text-violet-800', bar: 'bg-violet-600', stripe: 'bg-violet-500' },
  open: { pill: 'bg-gray-100 text-ink', bar: 'bg-ink', stripe: 'bg-ink' },
});

/** O estilo da modalidade (ou `null`: sem categoria que se entenda). */
export function levelStyleOf(modality) {
  const tom = modalityTone(modality, modalityLevelLabel(modality));
  return tom ? LEVEL_TONE_STYLE[tom] : null;
}

/** A etiqueta colorida da categoria; nada quando a modalidade não tem categoria. */
export function LevelPill({ modality, className }) {
  const nome = modalityLevelLabel(modality);
  if (!nome) return null;
  const estilo = levelStyleOf(modality);
  return (
    <span className={cn('inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold', estilo?.pill || 'bg-gray-100 text-gray-700', className)}>
      {nome}
    </span>
  );
}
