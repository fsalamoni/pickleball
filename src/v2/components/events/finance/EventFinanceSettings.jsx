/**
 * CONFIGURAR o financeiro do evento (docs/59 §6), só para quem organiza:
 * liga/desliga, Pix, categorias com preço (adulto que joga, que não joga,
 * criança), itens extras com opções (tamanho), prazo, tesoureiros e quem vê o
 * resumo. Mudar o preço depois não muda o que cada pessoa já escolheu.
 */
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { useEventSuppliers } from '@/modules/events/hooks/useEventPartners';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { CATEGORIES_MAX, CATEGORY_KINDS, CATEGORY_KIND_LABELS, EXTRAS_MAX, PROOF_MODES, PROOF_MODE_LABELS, TRANSPARENCY, TRANSPARENCY_LABELS, TREASURERS_MAX, newFinanceId } from '@/modules/events/domain/finance';
import { localInputToMs, msToLocalInput } from '@/modules/events/domain/seats';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { V2Button, V2Field, V2Input, V2Select, V2Textarea, V2Toggle } from '@/v2/ui/primitives';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { ImageUpload } from '@/components/ui/image-upload';
import { t } from '@/core/i18n';
import TournamentBagPricing, { pricingForm, pricingPayload } from '@/v2/components/tournament/bag/TournamentBagPricing';

const reais = (cents) => (Number.isFinite(cents) ? (cents / 100).toFixed(2).replace('.', ',') : '');

const PADRAO = () => [
  { id: newFinanceId('c'), name: t('Adulto que joga'), price: '', kind: 'adult', plays: true },
  { id: newFinanceId('c'), name: t('Adulto que não joga'), price: '', kind: 'adult', plays: false },
  { id: newFinanceId('c'), name: t('Criança'), price: '0,00', kind: 'child', plays: false },
];

function formDe(s = {}, treasurers = []) {
  return {
    enabled: s.enabled === true,
    pix_key: s.pix_key || '',
    receiver_name: s.receiver_name || '',
    city: s.city || '',
    instructions: s.instructions || '',
    pay_link_url: s.pay_link_url || '',
    pay_link_label: s.pay_link_label || '',
    pix_qr_url: s.pix_qr_url || '',
    pricing: pricingForm(s.pricing || {}),
    categories: (s.categories || []).length ? s.categories.map((c) => ({ ...c, price: reais(c.price_cents) })) : PADRAO(),
    extras: (s.extras || []).map((x) => ({ ...x, price: reais(x.price_cents), options: (x.options || []).join(', ') })),
    pay_by: msToLocalInput(s.pay_by_ms),
    treasurers: treasurers.map((p) => ({ uid: p.uid, name: p.name })),
    transparency: s.transparency || 'staff',
    proof_mode: s.proof_mode || 'optional',
  };
}

export default function EventFinanceSettings({ alvo, settings, treasurers }) {
  const acao = useEventFinanceAction(alvo);
  // O torneio não tem categorias: o valor sai das inscrições (docs/64).
  const torneio = alvo.kind === 'tournament';
  const [form, setForm] = useState(() => formDe(settings, treasurers));
  // Quem fornece cada item extra (docs/65 §8.7): os parceiros do evento.
  const fornecedores = useEventSuppliers(alvo, useFeatureFlag(FEATURE_FLAG.EVENT_PARTNERS)).lista;
  useEffect(() => { setForm(formDe(settings, treasurers)); }, [settings, treasurers]);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e?.target ? e.target.value : e }));
  const setItem = (lista, i, patch) => setForm((f) => ({ ...f, [lista]: f[lista].map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  const tirar = (lista, i) => setForm((f) => ({ ...f, [lista]: f[lista].filter((_, j) => j !== i) }));

  async function gravar(e) {
    e.preventDefault();
    const precos = [...(torneio ? [] : form.categories), ...form.extras].map((x) => parseBrlCents(x.price));
    if (precos.some((p) => !Number.isFinite(p))) { toast.error(t('Preencha o valor de cada categoria e item (0,00 para gratuito).')); return; }
    const pr = torneio ? pricingPayload(form.pricing) : {};
    if (pr.error) { toast.error(pr.error); return; }
    try {
      await acao.mutateAsync({
        action: 'save',
        settings: {
          enabled: form.enabled,
          pix_key: form.pix_key,
          receiver_name: form.receiver_name,
          city: form.city,
          instructions: form.instructions,
          pay_link_url: form.pay_link_url.trim(),
          pay_link_label: form.pay_link_label,
          pix_qr_url: form.pix_qr_url,
          ...(torneio ? { pricing: pr.pricing } : {}),
          categories: torneio ? [] : form.categories.map((c) => ({ id: c.id, name: c.name, price_cents: parseBrlCents(c.price), kind: c.kind, plays: c.plays })),
          extras: form.extras.map((x) => ({ id: x.id, name: x.name, price_cents: parseBrlCents(x.price), options: String(x.options || '').split(',').map((o) => o.trim()).filter(Boolean), partner_id: x.partner_id || '' })),
          pay_by_ms: localInputToMs(form.pay_by),
          treasurers: form.treasurers.map((p) => p.user_id || p.uid || p.id).filter(Boolean),
          transparency: form.transparency,
          proof_mode: form.proof_mode,
        },
      });
      toast.success(t('Financeiro salvo.'));
    } catch (er) { toast.error(er.message); }
  }

  return (
    <form className="space-y-6" onSubmit={gravar} data-dica="evento-financeiro-configurar">
      <V2Toggle
        id={`fin-on-${alvo.id}`}
        checked={form.enabled}
        onChange={(v) => setForm((f) => ({ ...f, enabled: v }))}
        label={torneio ? t('Usar a sacola neste torneio') : t('Usar o financeiro neste evento')}
        hint={torneio
          ? t('Ligada, cada atleta vê a sacola com as inscrições e o total e paga pelo Pix ou pelo link; o pagamento confirma as inscrições. Desligada, vale o pagamento por inscrição de sempre; nada é apagado.')
          : t('Ligado, quem participa escolhe a categoria, vê o valor e paga pelo Pix. Desligado, a aba some para quem participa; nada é apagado.')}
      />

      {torneio && <TournamentBagPricing tournamentId={alvo.id} value={form.pricing} onChange={(v) => setForm((f) => ({ ...f, pricing: v }))} />}

      {!torneio && (
      <section className="space-y-3">
        <h3 className="text-sm font-bold text-ink">{t('Categorias de participação')}</h3>
        {form.categories.map((c, i) => (
          <div key={c.id} className="grid gap-2 rounded-2xl bg-paper p-3 sm:grid-cols-[1fr_8rem_8rem_auto_auto] sm:items-end">
            <V2Field label={t('Nome')} htmlFor={`cat-n-${c.id}`}><V2Input id={`cat-n-${c.id}`} maxLength={40} value={c.name} onChange={(e) => setItem('categories', i, { name: e.target.value })} /></V2Field>
            <V2Field label={t('Valor (R$)')} htmlFor={`cat-p-${c.id}`}><V2Input id={`cat-p-${c.id}`} inputMode="decimal" placeholder="0,00" value={c.price} onChange={(e) => setItem('categories', i, { price: e.target.value })} /></V2Field>
            <V2Field label={t('Quem é')} htmlFor={`cat-k-${c.id}`}>
              <V2Select id={`cat-k-${c.id}`} value={c.kind} onChange={(e) => setItem('categories', i, { kind: e.target.value })} options={CATEGORY_KINDS.map((k) => ({ value: k, label: t(CATEGORY_KIND_LABELS[k]) }))} />
            </V2Field>
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-ink">
              <input type="checkbox" checked={c.plays} onChange={(e) => setItem('categories', i, { plays: e.target.checked })} className="h-4 w-4" />
              {t('Joga')}
            </label>
            <V2Button type="button" size="sm" variant="ghost" onClick={() => tirar('categories', i)} aria-label={t('Tirar a categoria {nome}', { nome: c.name })}><Trash2 className="h-4 w-4" /></V2Button>
          </div>
        ))}
        {form.categories.length < CATEGORIES_MAX && (
          <V2Button type="button" size="sm" variant="secondary" onClick={() => setForm((f) => ({ ...f, categories: [...f.categories, { id: newFinanceId('c'), name: '', price: '', kind: 'adult', plays: true }] }))}>
            <Plus className="h-4 w-4" />{t('Categoria')}
          </V2Button>
        )}
      </section>
      )}

      <section className="space-y-3">
        <h3 className="text-sm font-bold text-ink">{t('Itens extras')}</h3>
        <p className="text-xs text-gray-500">{torneio
          ? t('Camiseta, almoço, estacionamento… O atleta escolhe na própria sacola e soma ao valor dele. O pagamento cobre primeiro as inscrições. Opções separadas por vírgula (ex.: P, M, G).')
          : t('Camiseta, kit, almoço… Somam ao valor de quem escolhe. Opções separadas por vírgula (ex.: P, M, G).')}</p>
        {form.extras.map((x, i) => (
          <div key={x.id} className="grid gap-2 rounded-2xl bg-paper p-3 sm:grid-cols-[1fr_8rem_1fr_auto] sm:items-end">
            <V2Field label={t('Nome')} htmlFor={`ext-n-${x.id}`}><V2Input id={`ext-n-${x.id}`} maxLength={40} value={x.name} onChange={(e) => setItem('extras', i, { name: e.target.value })} /></V2Field>
            <V2Field label={t('Valor (R$)')} htmlFor={`ext-p-${x.id}`}><V2Input id={`ext-p-${x.id}`} inputMode="decimal" placeholder="0,00" value={x.price} onChange={(e) => setItem('extras', i, { price: e.target.value })} /></V2Field>
            <V2Field label={t('Opções')} htmlFor={`ext-o-${x.id}`}><V2Input id={`ext-o-${x.id}`} placeholder="P, M, G" value={x.options} onChange={(e) => setItem('extras', i, { options: e.target.value })} /></V2Field>
            <V2Button type="button" size="sm" variant="ghost" onClick={() => tirar('extras', i)} aria-label={t('Tirar o item {nome}', { nome: x.name })}><Trash2 className="h-4 w-4" /></V2Button>
            {(fornecedores.length > 0 || x.partner_id) && (
              <V2Field label={t('Quem fornece (opcional)')} htmlFor={`ext-f-${x.id}`} className="sm:col-span-4">
                <V2Select id={`ext-f-${x.id}`} value={x.partner_id || ''} onChange={(e) => setItem('extras', i, { partner_id: e.target.value })}>
                  <option value="">{t('Ninguém marcado')}</option>
                  {x.partner_id && !fornecedores.some((p) => p.id === x.partner_id) && <option value={x.partner_id}>{t('Parceiro que não está na lista')}</option>}
                  {fornecedores.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </V2Select>
              </V2Field>
            )}
          </div>
        ))}
        {form.extras.length < EXTRAS_MAX && (
          <V2Button type="button" size="sm" variant="secondary" onClick={() => setForm((f) => ({ ...f, extras: [...f.extras, { id: newFinanceId('x'), name: '', price: '', options: '' }] }))}>
            <Plus className="h-4 w-4" />{t('Item extra')}
          </V2Button>
        )}
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-bold text-ink">{t('Pix e prazo')}</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <V2Field label={t('Chave Pix')} htmlFor={`fin-pix-${alvo.id}`}><V2Input id={`fin-pix-${alvo.id}`} maxLength={77} value={form.pix_key} onChange={set('pix_key')} /></V2Field>
          <V2Field label={t('Nome de quem recebe')} htmlFor={`fin-rec-${alvo.id}`} hint={t('Como aparece no banco (até 25 letras).')}><V2Input id={`fin-rec-${alvo.id}`} maxLength={25} value={form.receiver_name} onChange={set('receiver_name')} /></V2Field>
          <V2Field label={t('Cidade de quem recebe')} htmlFor={`fin-cid-${alvo.id}`}><V2Input id={`fin-cid-${alvo.id}`} maxLength={15} value={form.city} onChange={set('city')} /></V2Field>
        </div>
        <ImageUpload
          value={form.pix_qr_url}
          onChange={(url) => setForm((f) => ({ ...f, pix_qr_url: url || '' }))}
          folder="pix-qr"
          label={t('Enviar imagem do QR Pix (opcional)')}
          hint={t('Sem imagem, a plataforma gera o QR de cada pessoa com o valor certo — é o recomendado. Com imagem, ela aparece no lugar e o "Pix copia e cola" segue com o valor.')}
        />
        <V2Field label={t('Pagar até')} htmlFor={`fin-prazo-${alvo.id}`} hint={t('Em branco, sem prazo. Depois dele, quem não pagou aparece como atrasado.')}>
          <V2Input id={`fin-prazo-${alvo.id}`} type="datetime-local" value={form.pay_by} onChange={set('pay_by')} />
        </V2Field>
        <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
          <V2Field label={t('Link de pagamento (opcional)')} htmlFor={`fin-link-${alvo.id}`} hint={t('Cartão ou outra forma, de um serviço da organização. Comece com https://.')}>
            <V2Input id={`fin-link-${alvo.id}`} type="url" inputMode="url" maxLength={500} placeholder="https://" value={form.pay_link_url} onChange={set('pay_link_url')} />
          </V2Field>
          <V2Field label={t('Texto do botão')} htmlFor={`fin-link-l-${alvo.id}`}>
            <V2Input id={`fin-link-l-${alvo.id}`} maxLength={40} placeholder={t('Pagar pelo link')} value={form.pay_link_label} onChange={set('pay_link_label')} />
          </V2Field>
        </div>
        <V2Field label={t('Instruções de pagamento')} htmlFor={`fin-ins-${alvo.id}`}>
          <V2Textarea id={`fin-ins-${alvo.id}`} rows={3} maxLength={500} value={form.instructions} onChange={set('instructions')} placeholder={t('Ex.: em dinheiro, com a Ana na entrada.')} />
        </V2Field>
        <V2Field label={t('Comprovante do pagamento')} htmlFor={`fin-prova-${alvo.id}`} hint={form.proof_mode === 'required'
          ? t('Quem paga precisa anexar o comprovante ao tocar em "Já paguei".')
          : t('Quem paga pode anexar o comprovante. Sem ele, a organização confere pelo extrato.')}>
          <V2Select id={`fin-prova-${alvo.id}`} value={form.proof_mode} onChange={set('proof_mode')} options={PROOF_MODES.map((m) => ({ value: m, label: t(PROOF_MODE_LABELS[m]) }))} />
        </V2Field>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-bold text-ink">{t('Tesoureiros')}</h3>
        <p className="text-xs text-gray-500">{torneio ? t('Confirmam os pagamentos das sacolas, sem mexer no resto do torneio.') : t('Confirmam pagamentos e montam participações, sem mexer no resto do evento.')}</p>
        <PersonPicker id={`fin-tes-${alvo.id}`} multiple max={TREASURERS_MAX} rotulo={t('Tesoureiros')} selecionados={form.treasurers} onChange={(l) => setForm((f) => ({ ...f, treasurers: l }))} diretorio="todos" />
      </section>

      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-ink">{t('Quem vê o resumo')}</legend>
        {TRANSPARENCY.map((v) => (
          <label key={v} className="flex items-center gap-2 text-sm text-ink">
            <input type="radio" name={`fin-transp-${alvo.id}`} value={v} checked={form.transparency === v} onChange={() => setForm((f) => ({ ...f, transparency: v }))} className="h-4 w-4" />
            {torneio && v === 'participants' ? t('Os inscritos também veem o resumo (nunca quem pagou o quê)') : t(TRANSPARENCY_LABELS[v])}
          </label>
        ))}
      </fieldset>

      <V2Button type="submit" disabled={acao.isPending}>{acao.isPending ? t('Salvando…') : t('Salvar financeiro')}</V2Button>
    </form>
  );
}
