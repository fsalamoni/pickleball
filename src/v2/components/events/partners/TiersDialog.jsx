/**
 * As COTAS de patrocínio do evento (docs/65 §8.5): nome, valor de referência
 * e as contrapartidas de cada uma (ex.: Master, Ouro, Prata, Apoio). O
 * parceiro guarda só o nome da cota; no cadastro dele, "Usar a cota" copia o
 * valor e as contrapartidas como ponto de partida. A régua é a do servidor
 * (`normalizeTiers`).
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PARTNER_LIMITS, normalizeTiers, tierUsage } from '@/modules/events/domain/partners';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Button, V2Field, V2Input, V2Textarea } from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';

const reais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');

export default function TiersDialog({ tiers = [], partners = [], acao, onClose }) {
  const tt = useToolText();
  const id = useId();
  const [linhas, setLinhas] = useState(() => tiers.map((x) => ({ id: x.id, name: x.name, valor: reais(x.amount_cents), contras: x.counterparts.join('\n') })));
  const uso = Object.fromEntries(tierUsage(tiers, partners).map((x) => [x.id, x]));
  const muda = (i, k, v) => setLinhas((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));

  const salvar = (e) => {
    e.preventDefault();
    const lista = linhas.map((x) => ({
      id: x.id, name: x.name, amount_cents: parseBrlCents(x.valor),
      counterparts: x.contras.split('\n').map((s) => s.trim()).filter(Boolean),
    }));
    const n = normalizeTiers(lista);
    if (n.error) { toast.error(t(n.error)); return; }
    acao.mutate({ action: 'partner_tiers_save', tiers: lista }, {
      onSuccess: () => { toast.success(t('Cotas salvas.')); onClose(); },
      onError: (err) => toast.error(err?.message || t('Não foi possível concluir. Tente de novo.')),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{t('Cotas de patrocínio')}</DialogTitle>
        <DialogDescription>
          {tt('Dê nome às cotas deste evento, o valor de referência e o que cada uma entrega. No cadastro do patrocinador, a cota preenche o valor e as contrapartidas, que você ainda pode mudar.')}
        </DialogDescription>
        <form onSubmit={salvar} className="space-y-4">
          {linhas.length === 0 && <p className="text-sm text-gray-500">{t('Nenhuma cota ainda. Exemplo: Master, Ouro, Prata e Apoio.')}</p>}
          <ul className="space-y-3">
            {linhas.map((x, i) => {
              const u = x.id ? uso[x.id] : null;
              return (
                <li key={x.id || `n${i}`} className="space-y-2 rounded-2xl border border-gray-100 p-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
                    <V2Field label={t('Nome da cota')} htmlFor={`${id}-n${i}`}>
                      <V2Input id={`${id}-n${i}`} value={x.name} maxLength={PARTNER_LIMITS.tier} onChange={(e) => muda(i, 'name', e.target.value)} required />
                    </V2Field>
                    <V2Field label={t('Valor (R$, opcional)')} htmlFor={`${id}-v${i}`}>
                      <V2Input id={`${id}-v${i}`} inputMode="decimal" value={x.valor} onChange={(e) => muda(i, 'valor', e.target.value)} placeholder="0,00" />
                    </V2Field>
                    <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar a cota {nome}', { nome: x.name || i + 1 })} onClick={() => setLinhas((l) => l.filter((_, j) => j !== i))}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </V2Button>
                  </div>
                  <V2Field label={t('Contrapartidas (uma por linha, opcional)')} htmlFor={`${id}-c${i}`}>
                    <V2Textarea id={`${id}-c${i}`} rows={3} value={x.contras} onChange={(e) => muda(i, 'contras', e.target.value)} placeholder={t('Logo na camiseta\nFaixa na quadra central')} />
                  </V2Field>
                  {u && u.count > 0 && (
                    <p className="text-xs text-gray-500">{t('{n} patrocinador(es) nesta cota · {valor} combinados', { n: u.count, valor: formatBrlCents(u.total_cents) })}</p>
                  )}
                </li>
              );
            })}
          </ul>
          {linhas.length < PARTNER_LIMITS.tiers && (
            <V2Button type="button" variant="secondary" size="sm" onClick={() => setLinhas((l) => [...l, { id: '', name: '', valor: '', contras: '' }])}>
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('Cota')}
            </V2Button>
          )}
          <p className="text-xs text-gray-500">{t('Mudar uma cota não muda os patrocinadores já cadastrados.')}</p>
          <div className="flex justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={onClose}>{t('Cancelar')}</V2Button>
            <V2Button type="submit" disabled={acao.isPending}>{t('Salvar cotas')}</V2Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
