/**
 * Cadastro e edição de um PARCEIRO do evento (docs/65 §5): quem é, a conversa,
 * o dinheiro (parcelas), as contrapartidas e o responsável. A régua é a mesma
 * do servidor (`normalizePartner`); parcela já paga não muda nem sai daqui.
 */
import React, { useId, useState } from 'react';
import { toast } from 'sonner';
import { Plus, Trash2, X } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  PARTNER_EXPENSE_CATEGORIES, PARTNER_INCOME_CATEGORIES, PARTNER_LIMITS, PARTNER_MONEY, PARTNER_MONEY_LABELS,
  PARTNER_STATUS, PARTNER_STATUS_LABELS, PARTNER_TIER_SUGGESTIONS, PARTNER_TYPES, PARTNER_TYPE_HINTS, PARTNER_TYPE_LABELS,
  PARTNER_DEFAULT_MONEY, normalizePartner, partnerCategory, partnerHasCash, splitPartnerInstallments,
} from '@/modules/events/domain/partners';
import { categoryLabel } from '@/modules/federations/domain/accounts';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { V2Button, V2Field, V2Input, V2Select, V2Textarea } from '@/v2/ui/primitives';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const reais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
let seq = 0;
const novoId = (p) => `${p}n${Date.now().toString(36)}${(seq += 1)}`;

export default function PartnerDialog({ parceiro, responsaveis, acao, fechadas, onClose }) {
  const id = useId();
  const [f, setF] = useState(() => ({
    name: parceiro?.name || '',
    type: parceiro?.type || 'sponsor',
    status: parceiro?.status || 'talking',
    money: parceiro?.money || PARTNER_DEFAULT_MONEY.sponsor,
    category: parceiro?.category || '',
    tier: parceiro?.tier || '',
    in_kind: reais(parceiro?.in_kind_cents),
    person: parceiro?.contact?.person || '',
    phone: parceiro?.contact?.phone || '',
    email: parceiro?.contact?.email || '',
    site: parceiro?.contact?.site || '',
    responsible_uid: parceiro?.responsible_uid || '',
    notes: parceiro?.notes || '',
    installments: (parceiro?.installments || []).map((x) => ({ ...x, valor: reais(x.amount_cents) })),
    counterparts: parceiro?.counterparts || [],
  }));
  const [divisao, setDivisao] = useState({ total: '', n: '1', first: '' });
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const trocaTipo = (e) => {
    const type = e.target.value;
    // Sem parcelas digitadas, o sentido do dinheiro acompanha o tipo.
    setF((x) => ({ ...x, type, money: x.installments.length ? x.money : PARTNER_DEFAULT_MONEY[type], category: '' }));
  };
  const caixa = partnerHasCash(f.money);
  const categorias = f.money === 'pay' ? PARTNER_EXPENSE_CATEGORIES : PARTNER_INCOME_CATEGORIES;
  const kindConta = f.money === 'pay' ? 'expense' : 'income';
  const cota = f.type === 'sponsor' || f.type === 'supporter';
  const travaDinheiro = fechadas && Boolean(parceiro);

  const parcela = (i, k, v) => setF((x) => ({ ...x, installments: x.installments.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));
  const contra = (i, k, v) => setF((x) => ({ ...x, counterparts: x.counterparts.map((p, j) => (j === i ? { ...p, [k]: v } : p)) }));
  const dividir = () => {
    const novas = splitPartnerInstallments(parseBrlCents(divisao.total), divisao.n, divisao.first);
    if (!novas.length) { toast.error(t('Diga o valor total e a data da primeira parcela.')); return; }
    const pagas = f.installments.filter((x) => x.paid_at);
    setF((x) => ({ ...x, installments: [...pagas, ...novas.map((p) => ({ ...p, id: novoId('p'), valor: reais(p.amount_cents) }))] }));
  };

  const montar = () => ({
    name: f.name, type: f.type, status: f.status, money: f.money,
    category: partnerCategory(f.money, f.type, f.category), tier: f.tier,
    in_kind_cents: f.money === 'in_kind' ? parseBrlCents(f.in_kind) : 0,
    contact: { person: f.person, phone: f.phone, email: f.email, site: f.site },
    responsible_uid: f.responsible_uid,
    installments: caixa ? f.installments.map((x) => ({ id: x.id, due: x.due, amount_cents: parseBrlCents(x.valor) })) : [],
    counterparts: f.counterparts.map((x) => ({ id: x.id, text: x.text, due: x.due || '' })),
    notes: f.notes,
  });
  const salvar = (e) => {
    e.preventDefault();
    const partner = montar();
    const n = normalizePartner(partner, { responsaveis: responsaveis.map((r) => r.uid) });
    if (n.error) { toast.error(n.error); return; }
    acao.mutate({ action: 'partner_save', partner, ...(parceiro ? { partner_id: parceiro.id } : {}) }, {
      onSuccess: () => { toast.success(parceiro ? t('Parceiro salvo.') : t('Parceiro cadastrado.')); onClose(); },
      onError: erro,
    });
  };
  const apagar = () => acao.mutate({ action: 'partner_delete', partner_id: parceiro.id }, {
    onSuccess: () => { toast.success(t('Parceiro apagado.')); onClose(); },
    onError: erro,
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{parceiro ? t('Editar parceiro') : t('Novo parceiro')}</DialogTitle>
        <DialogDescription>{t('Só quem organiza o evento vê os parceiros, os contatos e os valores.')}</DialogDescription>
        <form className="space-y-5" onSubmit={salvar}>
          <div className="grid gap-3 sm:grid-cols-2">
            <V2Field label={t('Nome')} htmlFor={`${id}-n`}>
              <V2Input id={`${id}-n`} value={f.name} maxLength={PARTNER_LIMITS.name} onChange={muda('name')} required />
            </V2Field>
            <V2Field label={t('Tipo')} htmlFor={`${id}-t`} hint={t(PARTNER_TYPE_HINTS[f.type])}>
              <V2Select id={`${id}-t`} value={f.type} onChange={trocaTipo}>
                {PARTNER_TYPES.map((x) => <option key={x} value={x}>{t(PARTNER_TYPE_LABELS[x])}</option>)}
              </V2Select>
            </V2Field>
            <V2Field label={t('Situação')} htmlFor={`${id}-s`}>
              <V2Select id={`${id}-s`} value={f.status} onChange={muda('status')} disabled={travaDinheiro}>
                {PARTNER_STATUS.map((x) => <option key={x} value={x}>{t(PARTNER_STATUS_LABELS[x])}</option>)}
              </V2Select>
            </V2Field>
            {cota && (
              <V2Field label={t('Cota (opcional)')} htmlFor={`${id}-c`}>
                <V2Input id={`${id}-c`} list={`${id}-cl`} value={f.tier} maxLength={PARTNER_LIMITS.tier} onChange={muda('tier')} placeholder={t('Ex.: Ouro')} />
                <datalist id={`${id}-cl`}>{PARTNER_TIER_SUGGESTIONS.map((c) => <option key={c} value={t(c)} />)}</datalist>
              </V2Field>
            )}
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-ink">{t('Dinheiro')}</legend>
            {travaDinheiro && <p className="text-sm text-amber-800">{t('As contas do evento estão fechadas: valores, parcelas e a situação não mudam até reabrir.')}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              <V2Field label={t('Sentido')} htmlFor={`${id}-m`}>
                <V2Select id={`${id}-m`} value={f.money} onChange={(e) => setF((x) => ({ ...x, money: e.target.value, category: '' }))} disabled={travaDinheiro}>
                  {PARTNER_MONEY.map((x) => <option key={x} value={x}>{t(PARTNER_MONEY_LABELS[x])}</option>)}
                </V2Select>
              </V2Field>
              {caixa && (
                <V2Field label={t('Categoria nas contas')} htmlFor={`${id}-k`}>
                  <V2Select id={`${id}-k`} value={partnerCategory(f.money, f.type, f.category)} onChange={muda('category')} disabled={travaDinheiro}>
                    {categorias.map((c) => <option key={c} value={c}>{categoryLabel(kindConta, c)}</option>)}
                  </V2Select>
                </V2Field>
              )}
              {f.money === 'in_kind' && (
                <V2Field label={t('Valor estimado da permuta (R$, opcional)')} htmlFor={`${id}-v`}>
                  <V2Input id={`${id}-v`} inputMode="decimal" value={f.in_kind} onChange={muda('in_kind')} placeholder="0,00" />
                </V2Field>
              )}
            </div>
            {caixa && (
              <div className="space-y-2">
                <p className="text-sm text-gray-600">{t('Cada parcela paga entra sozinha nas contas do evento; a que falta aparece como prevista.')}</p>
                <ul className="space-y-2">
                  {f.installments.map((x, i) => (
                    <li key={x.id || i} className="flex flex-wrap items-end gap-2">
                      <V2Field label={t('Vencimento')} htmlFor={`${id}-pd${i}`} className="flex-1">
                        <V2Input id={`${id}-pd${i}`} type="date" value={x.due || ''} disabled={Boolean(x.paid_at) || travaDinheiro} onChange={(e) => parcela(i, 'due', e.target.value)} />
                      </V2Field>
                      <V2Field label={t('Valor (R$)')} htmlFor={`${id}-pv${i}`} className="flex-1">
                        <V2Input id={`${id}-pv${i}`} inputMode="decimal" value={x.valor} disabled={Boolean(x.paid_at) || travaDinheiro} onChange={(e) => parcela(i, 'valor', e.target.value)} placeholder="0,00" />
                      </V2Field>
                      {x.paid_at ? (
                        <span className="min-h-11 py-3 text-xs font-semibold text-green-700">{t('Paga em {data}', { data: fmtData(`${x.paid_at}T12:00:00`) })}</span>
                      ) : !travaDinheiro && (
                        <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar a parcela {n}', { n: i + 1 })} onClick={() => setF((y) => ({ ...y, installments: y.installments.filter((_, j) => j !== i) }))}>
                          <X className="h-4 w-4" aria-hidden="true" />
                        </V2Button>
                      )}
                    </li>
                  ))}
                </ul>
                {!travaDinheiro && f.installments.length < PARTNER_LIMITS.installments && (
                  <V2Button type="button" variant="secondary" size="sm" onClick={() => setF((x) => ({ ...x, installments: [...x.installments, { id: novoId('p'), due: '', valor: '' }] }))}>
                    <Plus className="h-4 w-4" aria-hidden="true" /> {t('Parcela')}
                  </V2Button>
                )}
                {!travaDinheiro && (
                  <details className="rounded-2xl border border-gray-100 p-3">
                    <summary className="cursor-pointer text-sm font-semibold text-ink">{t('Dividir um total em parcelas mensais')}</summary>
                    <div className="mt-3 grid gap-2 sm:grid-cols-4 sm:items-end">
                      <V2Field label={t('Total (R$)')} htmlFor={`${id}-dt`}><V2Input id={`${id}-dt`} inputMode="decimal" value={divisao.total} onChange={(e) => setDivisao((d) => ({ ...d, total: e.target.value }))} /></V2Field>
                      <V2Field label={t('Parcelas')} htmlFor={`${id}-dn`}><V2Input id={`${id}-dn`} type="number" min={1} max={PARTNER_LIMITS.installments} value={divisao.n} onChange={(e) => setDivisao((d) => ({ ...d, n: e.target.value }))} /></V2Field>
                      <V2Field label={t('Primeira em')} htmlFor={`${id}-df`}><V2Input id={`${id}-df`} type="date" value={divisao.first} onChange={(e) => setDivisao((d) => ({ ...d, first: e.target.value }))} /></V2Field>
                      <V2Button type="button" variant="secondary" onClick={dividir}>{t('Dividir')}</V2Button>
                    </div>
                    <p className="mt-2 text-xs text-gray-500">{t('Troca as parcelas que ainda não foram pagas.')}</p>
                  </details>
                )}
              </div>
            )}
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="text-sm font-bold text-ink">{t('Contrapartidas')}</legend>
            <p className="text-sm text-gray-600">{t('O que o evento entrega em troca: logo na camiseta, faixa na quadra, post, estande…')}</p>
            <ul className="space-y-2">
              {f.counterparts.map((x, i) => (
                <li key={x.id || i} className="flex flex-wrap items-end gap-2">
                  <V2Field label={t('O quê')} htmlFor={`${id}-ct${i}`} className="min-w-[12rem] flex-[2]">
                    <V2Input id={`${id}-ct${i}`} value={x.text} maxLength={PARTNER_LIMITS.text} onChange={(e) => contra(i, 'text', e.target.value)} />
                  </V2Field>
                  <V2Field label={t('Até (opcional)')} htmlFor={`${id}-cd${i}`} className="flex-1">
                    <V2Input id={`${id}-cd${i}`} type="date" value={x.due || ''} onChange={(e) => contra(i, 'due', e.target.value)} />
                  </V2Field>
                  <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar a contrapartida {n}', { n: i + 1 })} onClick={() => setF((y) => ({ ...y, counterparts: y.counterparts.filter((_, j) => j !== i) }))}>
                    <X className="h-4 w-4" aria-hidden="true" />
                  </V2Button>
                </li>
              ))}
            </ul>
            {f.counterparts.length < PARTNER_LIMITS.counterparts && (
              <V2Button type="button" variant="secondary" size="sm" onClick={() => setF((x) => ({ ...x, counterparts: [...x.counterparts, { id: novoId('c'), text: '', due: '' }] }))}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t('Contrapartida')}
              </V2Button>
            )}
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-bold text-ink">{t('Contato e responsável')}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <V2Field label={t('Pessoa de contato')} htmlFor={`${id}-cp`}><V2Input id={`${id}-cp`} value={f.person} maxLength={PARTNER_LIMITS.contact} onChange={muda('person')} /></V2Field>
              <V2Field label={t('Telefone')} htmlFor={`${id}-ct`}><V2Input id={`${id}-ct`} type="tel" value={f.phone} maxLength={30} onChange={muda('phone')} /></V2Field>
              <V2Field label={t('E-mail')} htmlFor={`${id}-ce`}><V2Input id={`${id}-ce`} type="email" value={f.email} maxLength={PARTNER_LIMITS.contact} onChange={muda('email')} /></V2Field>
              <V2Field label={t('Site')} htmlFor={`${id}-cs`}><V2Input id={`${id}-cs`} type="url" value={f.site} maxLength={200} onChange={muda('site')} placeholder="https://" /></V2Field>
              <V2Field label={t('Responsável na organização')} htmlFor={`${id}-r`}>
                <V2Select id={`${id}-r`} value={f.responsible_uid} onChange={muda('responsible_uid')}>
                  <option value="">{t('Sem responsável')}</option>
                  {responsaveis.map((r) => <option key={r.uid} value={r.uid}>{r.name}</option>)}
                </V2Select>
              </V2Field>
            </div>
            <V2Field label={t('Anotações (só a organização vê)')} htmlFor={`${id}-o`}>
              <V2Textarea id={`${id}-o`} rows={3} value={f.notes} maxLength={PARTNER_LIMITS.notes} onChange={muda('notes')} />
            </V2Field>
          </fieldset>

          <div className="flex flex-wrap justify-between gap-2">
            {parceiro ? <V2Button type="button" variant="ghost" disabled={acao.isPending} onClick={apagar}><Trash2 className="h-4 w-4" aria-hidden="true" /> {t('Apagar')}</V2Button> : <span />}
            <div className="flex gap-2">
              <V2Button type="button" variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
              <V2Button type="submit" disabled={acao.isPending || f.name.trim().length < 2}>{parceiro ? t('Salvar') : t('Cadastrar')}</V2Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
