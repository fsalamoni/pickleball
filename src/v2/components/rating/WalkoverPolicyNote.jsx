import React from 'react';
import { t, tk } from '@/core/i18n';
import { WO_REASONS, WO_ELO, WO_DOUBLES, matchingWoPreset } from '@/modules/rating/domain/walkoverPolicy';
import { useWalkoverPolicy } from '@/modules/rating/hooks/useWalkoverPolicy';
import { WO_REASON_LABEL } from './WoReasonSelect';

export const WO_ELO_LABEL = Object.freeze({
  [WO_ELO.FULL]: tk('conta inteiro no ranking nacional'),
  [WO_ELO.HALF]: tk('conta pela metade no ranking nacional'),
  [WO_ELO.NONE]: tk('não conta no ranking nacional'),
});
export const WO_DOUBLES_LABEL = Object.freeze({
  [WO_DOUBLES.COUNT]: tk('conta no de duplas'),
  [WO_DOUBLES.NONE]: tk('não conta no de duplas'),
});

/** As frases de como o W.O. conta hoje, uma por motivo (ou uma só, quando é igual para todos). */
export function walkoverPolicyLines(policy) {
  const iguais = WO_REASONS.every((r) => policy[r].elo === policy[WO_REASONS[0]].elo && policy[r].doubles === policy[WO_REASONS[0]].doubles);
  if (iguais) {
    const p = policy[WO_REASONS[0]];
    return [t('Todo W.O. {elo} e {duplas}.', { elo: t(WO_ELO_LABEL[p.elo]), duplas: t(WO_DOUBLES_LABEL[p.doubles]) })];
  }
  return WO_REASONS.map((r) => t('{motivo}: {elo} e {duplas}.', {
    motivo: t(WO_REASON_LABEL[r]), elo: t(WO_ELO_LABEL[policy[r].elo]), duplas: t(WO_DOUBLES_LABEL[policy[r].doubles]),
  }));
}

/**
 * Como o W.O. conta no ranking HOJE, pela regra do admin (docs/18 §11). Para o
 * atleta não achar que é defeito quando um W.O. mexe menos (ou nada) no rating.
 * Sem a regra carregada, não afirma nada.
 */
export default function WalkoverPolicyNote({ as: Tag = 'li' }) {
  const { data } = useWalkoverPolicy();
  if (!data) return null;
  const linhas = walkoverPolicyLines(data);
  return (
    <Tag data-wo-preset={matchingWoPreset(data) || 'custom'}>
      {t('W.O. (vitória sem jogo): nunca entra no 2.0–8.0 nem vai ao DUPR, porque não tem placar.')}{' '}
      {linhas.join(' ')}{' '}
      {t('Quem organiza registra o motivo do W.O.; quanto ele vale é a regra da plataforma.')}
    </Tag>
  );
}
