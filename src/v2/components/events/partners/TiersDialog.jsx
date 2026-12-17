/**
 * As COTAS de patrocínio do evento (docs/65 §8.5 e §5.5): nome, valor de
 * referência e as contrapartidas de cada uma (ex.: Master, Ouro, Prata,
 * Apoio). A ORDEM das cotas é a ordem na página (a primeira vem primeiro), e
 * cada cota diz o tamanho da marca e se a logo vai aos cartões de campeões.
 * A cota pode ainda ser DIVULGADA ("Seja patrocinador"): descrição, imagem,
 * link, vagas e, se a organização quiser, o valor. O parceiro guarda só o
 * nome da cota. A régua é a do servidor (`normalizeTiers`).
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { PARTNER_LIMITS, PARTNER_TIER_SIZES, PARTNER_TIER_SIZE_LABELS, normalizeTiers, tierUsage } from '@/modules/events/domain/partners';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { ImageUpload } from '@/components/ui/image-upload';
import { V2Button, V2Field, V2Input, V2Select, V2Textarea } from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';

const reais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
const linhaDe = (x) => ({
  id: x.id, name: x.name, valor: reais(x.amount_cents), contras: (x.counterparts || []).join('\n'),
  size: x.size || 'md', card: x.card === true, offer: x.offer === true, description: x.description || '',
  image_url: x.image_url || '', link_url: x.link_url || '', slots: x.slots ? String(x.slots) : '', show_price: x.show_price === true,
});
const VAZIA = linhaDe({ id: '', name: '' });

export default function TiersDialog({ tiers = [], partners = [], acao, onClose }) {
  const tt = useToolText();
  const id = useId();
  const [linhas, setLinhas] = useState(() => tiers.map(linhaDe));
  const uso = Object.fromEntries(tierUsage(tiers, partners).map((x) => [x.id, x]));
  const muda = (i, k, v) => setLinhas((l) => l.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const mover = (i, d) => setLinhas((l) => {
    const j = i + d;
    if (j < 0 || j >= l.length) return l;
    const n = [...l];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });

  const salvar = (e) => {
    e.preventDefault();
    const lista = linhas.map((x) => ({
      id: x.id, name: x.name, amount_cents: parseBrlCents(x.valor),
      counterparts: x.contras.split('\n').map((s) => s.trim()).filter(Boolean),
      size: x.size, card: x.card, offer: x.offer, description: x.description,
      image_url: x.image_url, link_url: x.link_url.trim(), slots: Number(x.slots) || 0, show_price: x.show_price,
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
          {linhas.length > 1 && <p className="text-xs text-gray-500">{t('A ordem aqui é a ordem na página: a primeira cota aparece primeiro.')}</p>}
          <ul className="space-y-3">
            {linhas.map((x, i) => {
              const u = x.id ? uso[x.id] : null;
              const nome = x.name || String(i + 1);
              return (
                <li key={x.id || `n${i}`} className="space-y-2 rounded-2xl border border-gray-100 p-3">
                  <div className="grid gap-2 sm:grid-cols-[1fr_10rem_auto] sm:items-end">
                    <V2Field label={t('Nome da cota')} htmlFor={`${id}-n${i}`}>
                      <V2Input id={`${id}-n${i}`} value={x.name} maxLength={PARTNER_LIMITS.tier} onChange={(e) => muda(i, 'name', e.target.value)} required />
                    </V2Field>
                    <V2Field label={t('Valor (R$, opcional)')} htmlFor={`${id}-v${i}`}>
                      <V2Input id={`${id}-v${i}`} inputMode="decimal" value={x.valor} onChange={(e) => muda(i, 'valor', e.target.value)} placeholder="0,00" />
                    </V2Field>
                    <div className="flex gap-1">
                      <V2Button type="button" variant="ghost" size="sm" disabled={i === 0} aria-label={t('Subir a cota {nome}', { nome })} onClick={() => mover(i, -1)}>
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </V2Button>
                      <V2Button type="button" variant="ghost" size="sm" disabled={i === linhas.length - 1} aria-label={t('Descer a cota {nome}', { nome })} onClick={() => mover(i, 1)}>
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </V2Button>
                      <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar a cota {nome}', { nome })} onClick={() => setLinhas((l) => l.filter((_, j) => j !== i))}>
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </V2Button>
                    </div>
                  </div>
                  <V2Field label={t('Contrapartidas (uma por linha, opcional)')} htmlFor={`${id}-c${i}`}>
                    <V2Textarea id={`${id}-c${i}`} rows={3} value={x.contras} onChange={(e) => muda(i, 'contras', e.target.value)} placeholder={t('Logo na camiseta\nFaixa na quadra central')} />
                  </V2Field>
                  <div className="grid gap-2 sm:grid-cols-2 sm:items-end">
                    <V2Field label={t('Tamanho da marca na página')} htmlFor={`${id}-s${i}`}>
                      <V2Select id={`${id}-s${i}`} value={x.size} onChange={(e) => muda(i, 'size', e.target.value)}>
                        {PARTNER_TIER_SIZES.map((s) => <option key={s} value={s}>{t(PARTNER_TIER_SIZE_LABELS[s])}</option>)}
                      </V2Select>
                    </V2Field>
                    <label className="flex items-start gap-2 pb-2 text-sm text-gray-700">
                      <input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={x.card} onChange={(e) => muda(i, 'card', e.target.checked)} />
                      <span>{t('Logo nos cartões de campeões')}</span>
                    </label>
                  </div>
                  <label className="flex items-start gap-2 text-sm text-gray-700">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={x.offer} onChange={(e) => muda(i, 'offer', e.target.checked)} />
                    <span>{tt('Divulgar esta cota na página ("Seja patrocinador")')}</span>
                  </label>
                  {x.offer && (
                    <div className="space-y-2 rounded-xl bg-paper p-3">
                      <V2Field label={t('O que dizer a quem quer patrocinar')} htmlFor={`${id}-d${i}`}>
                        <V2Textarea id={`${id}-d${i}`} rows={3} value={x.description} maxLength={PARTNER_LIMITS.description} onChange={(e) => muda(i, 'description', e.target.value)}
                          placeholder={t('Ex.: Sua marca na faixa da quadra central e no telão durante os três dias.')} />
                      </V2Field>
                      <ImageUpload value={x.image_url} onChange={(url) => muda(i, 'image_url', url || '')} folder="patrocinio"
                        label={t('Enviar imagem da cota (opcional)')} hint={t('Uma foto da faixa, da camiseta ou do mídia kit.')} />
                      <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                        <V2Field label={t('Link do mídia kit ou contato')} htmlFor={`${id}-l${i}`} hint={tt('Sem link, a pessoa fala com a organização pela página.')}>
                          <V2Input id={`${id}-l${i}`} type="url" value={x.link_url} maxLength={PARTNER_LIMITS.link} onChange={(e) => muda(i, 'link_url', e.target.value)} placeholder="https://" />
                        </V2Field>
                        <V2Field label={t('Vagas (0 = sem limite)')} htmlFor={`${id}-q${i}`}>
                          <V2Input id={`${id}-q${i}`} type="number" min={0} max={PARTNER_LIMITS.tier_slots} value={x.slots} onChange={(e) => muda(i, 'slots', e.target.value)} />
                        </V2Field>
                      </div>
                      <label className="flex items-start gap-2 text-sm text-gray-700">
                        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-ink" checked={x.show_price} onChange={(e) => muda(i, 'show_price', e.target.checked)} />
                        <span>{t('Mostrar o valor da cota')}</span>
                      </label>
                    </div>
                  )}
                  {u && u.count > 0 && (
                    <p className="text-xs text-gray-500">{t('{n} patrocinador(es) nesta cota · {valor} combinados', { n: u.count, valor: formatBrlCents(u.total_cents) })}</p>
                  )}
                </li>
              );
            })}
          </ul>
          {linhas.length < PARTNER_LIMITS.tiers && (
            <V2Button type="button" variant="secondary" size="sm" onClick={() => setLinhas((l) => [...l, { ...VAZIA }])}>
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
