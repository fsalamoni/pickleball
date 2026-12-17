/**
 * O RELATÓRIO AO PATROCINADOR (docs/65 §5.4): o texto que quem organiza
 * copia e manda à marca — o que foi combinado, o que foi entregue e os
 * números do evento. Puro: os números vêm da ação `partner_report` (só
 * contagens) e os formatos chegam por parâmetro.
 */
import { t } from '@/core/i18n';
import { PARTNER_PRESENTS_LABELS, PARTNER_TYPE_LABELS, partnerState } from './partners';

/**
 * → as linhas do relatório. `numbers` pode faltar (a contagem falhou): o
 * relatório sai sem a parte dos números, nunca com zeros inventados.
 */
export function sponsorReportLines({ partner: p, numbers = null, title = '', hoje = '', money = String, date = String }) {
  const st = partnerState(p, hoje);
  const linhas = [
    t('Relatório ao patrocinador — {evento}', { evento: title }),
    t('Parceiro: {nome} ({tipo}{nivel})', { nome: p.name, tipo: t(PARTNER_TYPE_LABELS[p.type]), nivel: p.tier ? ` · ${p.tier}` : '' }),
  ];
  if (p.presents) {
    const onde = p.presents === 'modality' && numbers?.modality?.name ? `: ${numbers.modality.name}`
      : p.presents === 'court' && p.court ? `: ${p.court}` : '';
    linhas.push(`${t(PARTNER_PRESENTS_LABELS[p.presents])}${onde}`);
  }
  if (p.show_public) linhas.push(t('A marca aparece na página do evento, na do torneio e no telão.'));
  if (st.total_cents > 0) linhas.push(t('Investimento: {total} · recebido {pago}', { total: money(st.total_cents), pago: money(st.paid_cents) }));
  if (p.money === 'in_kind' && p.in_kind_cents > 0) linhas.push(t('Permuta estimada em {valor}', { valor: money(p.in_kind_cents) }));
  const contras = Array.isArray(p.counterparts) ? p.counterparts : [];
  if (contras.length) {
    linhas.push('', t('Contrapartidas ({feitas} de {total})', { feitas: st.counterparts_done, total: st.counterparts_total }));
    contras.forEach((c) => linhas.push(`${c.done_at ? '✓' : '○'} ${c.text}${c.done_at ? ` — ${t('entregue em {data}', { data: date(c.done_at) })}` : ''}`));
  }
  if (numbers) {
    linhas.push('', t('Números do evento'));
    linhas.push(t('{n} pessoa(s) confirmaram presença', { n: numbers.going || 0 }));
    if (numbers.registrations != null) {
      linhas.push(t('{n} inscrição(ões) em {m} modalidade(s), {a} atleta(s)', { n: numbers.registrations, m: numbers.modalities || 0, a: numbers.athletes || 0 }));
      linhas.push(t('{n} jogo(s) disputado(s)', { n: numbers.matches_played || 0 }));
    }
    if (numbers.modality) {
      linhas.push(t('Na modalidade {nome}: {n} inscrição(ões), {a} atleta(s), {j} jogo(s)', {
        nome: numbers.modality.name, n: numbers.modality.registrations, a: numbers.modality.athletes, j: numbers.modality.matches_played,
      }));
    }
  }
  return linhas;
}
