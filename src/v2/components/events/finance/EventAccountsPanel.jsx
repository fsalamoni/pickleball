/**
 * A PRESTAÇÃO DE CONTAS do evento (docs/59 §7), para a organização e os
 * tesoureiros: quanto entrou (participações + outras receitas), quanto saiu, o
 * saldo e o saldo previsto; o RATEIO das despesas entre as participações (com
 * peso por categoria, a criança pagando metade, por exemplo); e o FECHAMENTO,
 * que congela tudo e diz o que acontece com o que sobrou. Quem participa vê o
 * fechamento (`EventClosingSummary`) quando a organização mostra o resumo.
 * As contas são do servidor (`eventFinance`); aqui só se pede.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Divide, Lock, LockOpen, Undo2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { CLOSE_DESTINATIONS, CLOSE_DESTINATION_LABELS, CLOSE_NOTE_MAX, SPLIT_WEIGHT_MAX, normalizeClosing, normalizeWeights, splitBase, splitShares } from '@/modules/events/domain/finance';
import { categoryLabel } from '@/modules/federations/domain/accounts';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2Field, V2Input, V2Select, V2StatCard, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import { ReasonField, motivoOk } from '@/v2/components/federations/manage/accounts/accountsForms';
import { t, fmtData } from '@/core/i18n';

const dataHora = (ms) => (ms ? fmtData(new Date(ms), { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');

function PorCategoria({ titulo, kind, mapa, torneio = false }) {
  const linhas = Object.entries(mapa || {}).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!linhas.length) return null;
  return (
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-gray-500">{titulo}</p>
      <ul className="divide-y divide-gray-50 text-sm">
        {linhas.map(([cat, v]) => (
          <li key={cat} className="flex justify-between gap-2 py-1"><span className="text-gray-700">{torneio && cat === 'participations' ? t('Inscrições') : categoryLabel(kind, cat)}</span><span className="tabular-nums font-semibold text-ink">{formatBrlCents(v)}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** O fechamento como todos o veem: totais, categorias, o saldo e o destino. Nunca quem pagou o quê. */
export function EventClosingSummary({ closing, torneio = false }) {
  if (!closing) return null;
  const c = closing;
  const entrou = (c.participations_cents || 0) + (c.other_income_cents || 0);
  return (
    <V2Surface className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold text-ink">{t('Prestação de contas')}</h3>
        <V2Badge tone="ink"><Lock className="h-3 w-3" />{t('Fechada em {d}', { d: dataHora(c.closed_ms) })}</V2Badge>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <V2StatCard label={t('Entrou')} value={formatBrlCents(entrou)} hint={t(torneio ? '{n} sacolas' : '{n} participações', { n: c.people || 0 })} />
        <V2StatCard label={t('Saiu')} value={formatBrlCents(c.expense_cents || 0)} />
        <V2StatCard label={t('Saldo')} value={formatBrlCents(c.balance_cents || 0)} accent="acid" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <PorCategoria titulo={t('Receitas')} kind="income" torneio={torneio} mapa={{ participations: c.participations_cents || 0, ...(c.income_by_category || {}) }} />
        <PorCategoria titulo={t('Despesas')} kind="expense" mapa={c.expense_by_category} />
      </div>
      {c.destination && c.destination !== 'none' && <p className="text-sm text-gray-700"><span className="font-semibold">{t('O que sobrou')}: </span>{t(CLOSE_DESTINATION_LABELS[c.destination] || '')}</p>}
      {c.note && <p className="whitespace-pre-line text-sm text-gray-600">{c.note}</p>}
    </V2Surface>
  );
}

function Rateio({ alvo, settings, dues, ledger, split, fechado }) {
  const acao = useEventFinanceAction(alvo);
  const cats = settings.categories || [];
  const [aberto, setAberto] = useState(false);
  const [pesos, setPesos] = useState(() => normalizeWeights(cats, split?.weights || {}));
  const [previstas, setPrevistas] = useState(Boolean(split?.include_planned));
  const [desfazer, setDesfazer] = useState(false);
  const base = useMemo(() => splitBase(ledger, previstas), [ledger, previstas]);
  const pesosOk = normalizeWeights(cats, pesos);
  const { units } = useMemo(() => splitShares(dues, base, pesosOk), [dues, base, pesosOk]);
  const desatualizado = split && splitBase(ledger, split.include_planned) !== split.base_cents;
  const aplicar = () => acao.mutate({ action: 'split_apply', weights: pesosOk, include_planned: previstas, expected_base_cents: base }, {
    onSuccess: (r) => { toast.success(t('Rateio aplicado: {n} participações mudaram.', { n: r?.changed || 0 })); setAberto(false); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <V2Surface className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold text-ink">{t('Dividir as despesas')}</h3>
          <p className="text-sm text-gray-600">{t('As despesas (menos as outras receitas) divididas entre as participações, somadas ao preço de cada categoria. Para cobrar só a divisão, deixe as categorias com preço zero.')}</p>
        </div>
        {!fechado && (
          <div className="flex flex-wrap gap-2">
            {split && <V2Button type="button" variant="ghost" onClick={() => setDesfazer(true)}><Undo2 className="h-4 w-4" />{t('Desfazer')}</V2Button>}
            <V2Button type="button" variant={desatualizado ? 'primary' : 'secondary'} onClick={() => { setPesos(normalizeWeights(cats, split?.weights || {})); setAberto(true); }}><Divide className="h-4 w-4" />{split ? t('Refazer o rateio') : t('Dividir')}</V2Button>
          </div>
        )}
      </div>
      {split ? (
        <p className="text-sm text-gray-700">
          {t('Dividido {v} em {d}, por {nome}.', { v: formatBrlCents(split.base_cents), d: dataHora(split.applied_ms), nome: split.by_name || t('organização') })}
          {desatualizado && <V2Badge tone="amber" className="ml-2">{t('As contas mudaram depois: refaça o rateio')}</V2Badge>}
        </p>
      ) : <p className="text-sm text-gray-500">{t('Sem rateio: cada participação paga o preço da categoria.')}</p>}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
          <DialogTitle>{t('Dividir as despesas')}</DialogTitle>
          <DialogDescription>{t('Peso de cada categoria: 100 paga uma parte inteira, 50 paga meia, 0 não paga.')}</DialogDescription>
          <div className="space-y-4">
            <label className="flex items-start gap-2 text-sm text-gray-700">
              <input type="checkbox" className="mt-1" checked={previstas} onChange={(e) => setPrevistas(e.target.checked)} />
              <span>{t('Incluir o que está previsto')}<span className="block text-xs text-gray-500">{t('Divide também as despesas e receitas que ainda vão acontecer.')}</span></span>
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {cats.map((c) => (
                <V2Field key={c.id} label={c.name} htmlFor={`rateio-${c.id}`} hint={units ? t('Cerca de {v} por pessoa', { v: formatBrlCents(Math.round((base * pesosOk[c.id]) / units)) }) : undefined}>
                  <V2Input id={`rateio-${c.id}`} type="number" min={0} max={SPLIT_WEIGHT_MAX} value={pesos[c.id] ?? ''} onChange={(e) => setPesos((p) => ({ ...p, [c.id]: e.target.value }))} />
                </V2Field>
              ))}
            </div>
            <p className="text-sm text-gray-700">{base > 0 ? t('A dividir: {v}', { v: formatBrlCents(base) }) : t('Não há despesa para dividir (as outras receitas já cobrem).')}</p>
            {base > 0 && !units && <p className="text-sm text-red-600">{t('Ninguém para dividir: confira os pesos e as participações.')}</p>}
            <p className="text-xs text-gray-500">{t('Quem tem participação recebe um aviso com o valor novo. Participação dispensada ou cancelada não entra.')}</p>
            <div className="flex justify-end gap-2">
              <V2Button type="button" variant="ghost" onClick={() => setAberto(false)}>{t('Cancelar')}</V2Button>
              <V2Button type="button" disabled={!base || !units || acao.isPending} onClick={aplicar}><Divide className="h-4 w-4" />{t('Aplicar')}</V2Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={desfazer} onOpenChange={setDesfazer} title={t('Desfazer o rateio?')} description={t('Cada participação volta ao preço da categoria. O que já foi pago continua registrado.')} confirmLabel={t('Desfazer')} loading={acao.isPending}
        onConfirm={() => acao.mutate({ action: 'split_clear' }, { onSuccess: () => { toast.success(t('Rateio desfeito.')); setDesfazer(false); }, onError: (e) => toast.error(e.message) })} />
    </V2Surface>
  );
}

function Fechar({ alvo, accounts, ledger, aberto, onFechar }) {
  const acao = useEventFinanceAction(alvo);
  const torneio = alvo.kind === 'tournament';
  const [destino, setDestino] = useState('');
  const [nota, setNota] = useState('');
  const r = normalizeClosing({ destination: destino, note: nota }, accounts);
  const sobra = (accounts.balance_cents || 0) > 0;
  const previstas = ledger.filter((x) => x.planned && x.status !== 'void').length;
  return (
    <Dialog open={aberto} onOpenChange={(o) => { if (!o) onFechar(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>{torneio ? t('Fechar as contas do torneio') : t('Fechar as contas do evento')}</DialogTitle>
        <DialogDescription>{torneio ? t('Fechadas, nada muda: nem pagamento, nem lançamento, nem sacola. Dá para reabrir, com motivo.') : t('Fechadas, nada muda: nem pagamento, nem lançamento, nem participação. Dá para reabrir, com motivo.')}</DialogDescription>
        <div className="space-y-4">
          <p className="text-sm text-gray-700">{t('Saldo: {v}', { v: formatBrlCents(accounts.balance_cents || 0) })}</p>
          {accounts.to_receive_cents > 0 && <p className="text-sm text-amber-700">{t('Ainda falta receber {v}: fica de fora do fechamento.', { v: formatBrlCents(accounts.to_receive_cents) })}</p>}
          {previstas > 0 && <p className="text-sm text-amber-700">{t('{n} previsões não confirmadas ficam de fora.', { n: previstas })}</p>}
          {accounts.balance_cents < 0 && <p className="text-sm text-red-600">{t('As despesas passaram do que entrou em {v}.', { v: formatBrlCents(-accounts.balance_cents) })}</p>}
          {sobra && (
            <V2Field label={t('O que acontece com o que sobrou')} htmlFor="fechar-destino" required>
              <V2Select id="fechar-destino" value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">{t('Escolha')}</option>
                {CLOSE_DESTINATIONS.filter((d) => d !== 'none').map((d) => <option key={d} value={d}>{t(CLOSE_DESTINATION_LABELS[d])}</option>)}
              </V2Select>
            </V2Field>
          )}
          <V2Field label={torneio ? t('Nota para os inscritos (opcional)') : t('Nota para quem participou (opcional)')} htmlFor="fechar-nota" error={r.error && destino ? t(r.error) : undefined}>
            <V2Textarea id="fechar-nota" rows={3} maxLength={CLOSE_NOTE_MAX} value={nota} onChange={(e) => setNota(e.target.value)} />
          </V2Field>
          <div className="flex justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={onFechar}>{t('Cancelar')}</V2Button>
            <V2Button type="button" disabled={Boolean(r.error) || acao.isPending} onClick={() => acao.mutate({ action: 'close', ...r.value }, { onSuccess: () => { toast.success(t('Contas fechadas.')); onFechar(); }, onError: (e) => toast.error(e.message) })}><Lock className="h-4 w-4" />{t('Fechar as contas')}</V2Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function EventAccountsPanel({ alvo, data }) {
  const { role = {}, settings = {}, dues = [], ledger = [], accounts = {}, split, closing, closing_history: hist = [] } = data || {};
  const acao = useEventFinanceAction(alvo);
  const [fechar, setFechar] = useState(false);
  const [reabrir, setReabrir] = useState(false);
  const [motivo, setMotivo] = useState('');
  const a = accounts;
  // No torneio o dinheiro é a sacola de cada atleta (docs/64): fala-se em inscrições e sacolas, não em participações.
  const torneio = alvo.kind === 'tournament';
  return (
    <div className="space-y-4" data-dica="evento-financeiro-contas">
      {closing ? <EventClosingSummary closing={closing} torneio={torneio} /> : (
        <V2Surface className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <V2StatCard label={torneio ? t('Inscrições recebidas') : t('Participações recebidas')} value={formatBrlCents(a.participations_cents || 0)} hint={a.to_receive_cents ? t('falta receber {v}', { v: formatBrlCents(a.to_receive_cents) }) : undefined} />
            <V2StatCard label={t('Outras receitas')} value={formatBrlCents(a.other_income_cents || 0)} />
            <V2StatCard label={t('Despesas')} value={formatBrlCents(a.expense_cents || 0)} />
            <V2StatCard label={t('Saldo')} value={formatBrlCents(a.balance_cents || 0)} accent="acid" hint={t('previsto {v}', { v: formatBrlCents(a.expected_balance_cents || 0) })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <PorCategoria titulo={t('Receitas')} kind="income" torneio={torneio} mapa={{ participations: a.participations_cents || 0, ...(a.income_by_category || {}) }} />
            <PorCategoria titulo={t('Despesas')} kind="expense" mapa={a.expense_by_category} />
          </div>
          {(a.planned_income_cents > 0 || a.planned_expense_cents > 0) && (
            <p className="text-sm text-gray-600">{t('Previsto: {r} a entrar e {d} a sair.', { r: formatBrlCents(a.planned_income_cents || 0), d: formatBrlCents(a.planned_expense_cents || 0) })}</p>
          )}
        </V2Surface>
      )}
      {(settings.categories || []).length > 0 && <Rateio alvo={alvo} settings={settings} dues={dues} ledger={ledger} split={split} fechado={Boolean(closing)} />}
      {role.organizer && (
        <div className="flex flex-wrap justify-end gap-2">
          {closing
            ? <V2Button type="button" variant="secondary" onClick={() => { setMotivo(''); setReabrir(true); }}><LockOpen className="h-4 w-4" />{t('Reabrir as contas')}</V2Button>
            : <V2Button type="button" onClick={() => setFechar(true)} data-dica="evento-financeiro-fechar"><Lock className="h-4 w-4" />{t('Fechar as contas')}</V2Button>}
        </div>
      )}
      {!role.organizer && !closing && <p className="text-xs text-gray-500">{torneio ? t('Quem organiza o torneio fecha as contas.') : t('Quem organiza o evento fecha as contas.')}</p>}
      {hist.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-bold uppercase tracking-wider text-gray-500">{t('Histórico')}</p>
          <ul className="space-y-1 text-sm text-gray-600">
            {[...hist].reverse().map((h, i) => (
              <li key={`${h.at_ms}-${i}`}>{dataHora(h.at_ms)} · {h.kind === 'closed' ? t('Fechadas por {n}', { n: h.by_name }) : t('Reabertas por {n}: {m}', { n: h.by_name, m: h.reason })}</li>
            ))}
          </ul>
        </div>
      )}
      {fechar && <Fechar alvo={alvo} accounts={a} ledger={ledger} aberto={fechar} onFechar={() => setFechar(false)} />}
      <ConfirmDialog open={reabrir} onOpenChange={setReabrir} title={t('Reabrir as contas?')} description={torneio ? t('Pagamentos, lançamentos e sacolas voltam a poder mudar. O fechamento fica no histórico.') : t('Pagamentos, lançamentos e participações voltam a poder mudar. O fechamento fica no histórico.')} confirmLabel={t('Reabrir')} loading={acao.isPending} confirmDisabled={!motivoOk(motivo)}
        onConfirm={() => acao.mutate({ action: 'reopen_accounts', reason: motivo }, { onSuccess: () => { toast.success(t('Contas reabertas.')); setReabrir(false); }, onError: (e) => toast.error(e.message) })}>
        <ReasonField id="reabrir-motivo" value={motivo} onChange={setMotivo} />
      </ConfirmDialog>
    </div>
  );
}
