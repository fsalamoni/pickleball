/**
 * O CAIXA do evento (docs/59 §6), para a organização e os tesoureiros: o
 * resumo (esperado, recebido, a receber, atrasados, quantos por categoria e
 * extras), a lista de participações com o que pede ação primeiro, e em cada
 * uma: registrar pagamento (Pix, dinheiro, cartão, transferência, parcial),
 * estornar com motivo, dispensar, cancelar, reabrir, ver o comprovante e
 * montar ou corrigir a participação (inclusive de quem não tem conta).
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Download, Paperclip, Plus, Search } from 'lucide-react';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { useEventSuppliers } from '@/modules/events/hooks/useEventPartners';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { DUE_STATUS, DUE_STATUS_TONES, PAY_METHODS, PAY_METHOD_LABELS, dueStatusLabel, duesCsv, newFinanceId, peoplePayload } from '@/modules/events/domain/finance';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2Field, V2Input, V2SearchInput, V2Select, V2StatCard, V2Surface } from '@/v2/ui/primitives';
import { baixarBlob } from '@/v2/components/federations/acervo/acervoFiles';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { t, fmtData } from '@/core/i18n';
import DueSelection, { selectionPayload, selectionState, selectionTotal } from './DueSelection';
import { abrirComprovanteDoEvento } from './dueProof';
import DueProofs from './DueProofs';
import DuePeople, { peopleLine } from './DuePeople';
import BagLines from '@/v2/components/tournament/bag/BagLines';

const dataHora = (ms) => (ms ? fmtData(new Date(ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const normaliza = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const FILTROS = ['todos', 'pendentes', 'comprovantes', 'pagos', 'atrasados'];
const FILTRO_LABEL = { todos: 'Todos', pendentes: 'Falta pagar', comprovantes: 'Comprovantes a verificar', pagos: 'Pagos', atrasados: 'Atrasados' };

/** Pede um motivo (estorno, dispensa, cancelamento): o servidor exige. */
function pedirMotivo(pergunta) {
  const m = window.prompt(pergunta);
  return m == null ? null : m.trim();
}

function Resumo({ summary, settings, torneio, fornecedores = {} }) {
  const s = summary || {};
  const cats = (settings.categories || []).filter((c) => s.categories?.[c.id]);
  // A contagem de cada item, com quem fornece (a lista de tamanhos para a gráfica — docs/65 §8.7).
  const exts = (settings.extras || []).flatMap((x) => (x.options.length ? x.options : ['']).map((op) => ({
    k: `${x.id}|${op}`,
    nome: `${op ? `${x.name} ${op}` : x.name}${fornecedores[x.partner_id] ? ` · ${fornecedores[x.partner_id]}` : ''}`,
  }))).filter((x) => s.extras?.[x.k]);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <V2StatCard label={t('Esperado')} value={formatBrlCents(s.expected_cents || 0)} />
        <V2StatCard label={t('Recebido')} value={formatBrlCents(s.received_cents || 0)} accent="acid" />
        <V2StatCard label={t('A receber')} value={formatBrlCents(s.to_receive_cents || 0)} />
        <V2StatCard label={torneio ? t('Atletas') : t('Pessoas')} value={String(s.people || 0)} hint={s.overdue ? t('{n} atrasados', { n: s.overdue }) : undefined} />
      </div>
      {s.proofs_pending > 0 && <p className="text-sm font-semibold text-blue-700">{t('{n} comprovante(s) a verificar. Use o filtro "Comprovantes a verificar".', { n: s.proofs_pending })}</p>}
      {s.to_refund_cents > 0 && <p className="text-sm font-semibold text-amber-700">{t('A devolver ou em crédito: {valor}', { valor: formatBrlCents(s.to_refund_cents) })}</p>}
      {(cats.length > 0 || exts.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => <V2Badge key={c.id}>{`${s.categories[c.id]}× ${c.name}`}</V2Badge>)}
          {exts.map((x) => <V2Badge key={x.k} tone="blue">{`${s.extras[x.k]}× ${x.nome}`}</V2Badge>)}
        </div>
      )}
    </div>
  );
}

/** Registrar um pagamento recebido — ou, com `devolver`, a devolução do que foi pago a mais (docs/64). */
function Pagar({ alvo, due, onFim, devolver = false }) {
  const acao = useEventFinanceAction(alvo);
  const [valor, setValor] = useState((((devolver ? due.credit_cents : due.balance_cents) || 0) / 100).toFixed(2).replace('.', ','));
  const [forma, setForma] = useState('pix');
  const [nota, setNota] = useState('');
  async function ok(e) {
    e.preventDefault();
    const cents = parseBrlCents(valor);
    if (!(cents > 0)) { toast.error(t('Valor inválido.')); return; }
    try {
      await acao.mutateAsync({ action: devolver ? 'refund' : 'pay', dueId: due.id, amount_cents: cents, method: forma, note: nota });
      toast.success(devolver ? t('Devolução registrada.') : t('Pagamento registrado.'));
      onFim();
    } catch (er) { toast.error(er.message); }
  }
  return (
    <form className="grid gap-2 rounded-2xl bg-paper p-3 sm:grid-cols-[8rem_10rem_1fr_auto] sm:items-end" onSubmit={ok}>
      <V2Field label={t('Valor (R$)')} htmlFor={`pg-v-${due.id}`}><V2Input id={`pg-v-${due.id}`} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></V2Field>
      <V2Field label={t('Forma')} htmlFor={`pg-f-${due.id}`}><V2Select id={`pg-f-${due.id}`} value={forma} onChange={(e) => setForma(e.target.value)} options={PAY_METHODS.map((m) => ({ value: m, label: t(PAY_METHOD_LABELS[m]) }))} /></V2Field>
      <V2Field label={t('Observação')} htmlFor={`pg-n-${due.id}`}><V2Input id={`pg-n-${due.id}`} maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} /></V2Field>
      <div className="flex gap-2">
        <V2Button type="button" size="sm" variant="ghost" onClick={onFim}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" size="sm" disabled={acao.isPending}>{acao.isPending ? t('Salvando…') : devolver ? t('Registrar devolução') : t('Registrar')}</V2Button>
      </div>
    </form>
  );
}

/** No torneio a sacola sai das inscrições: a organização só AJUSTA o valor (desconto ou acréscimo), com motivo (docs/64). */
function Ajustar({ alvo, due, onFim }) {
  const acao = useEventFinanceAction(alvo);
  const [ajuste, setAjuste] = useState(due.adjust_cents ? (due.adjust_cents / 100).toFixed(2).replace('.', ',') : '');
  const [motivo, setMotivo] = useState(due.adjust_reason || '');
  const cents = ajuste.trim() ? parseBrlCents(ajuste.replace(/^-/, '')) * (ajuste.trim().startsWith('-') ? -1 : 1) : 0;
  async function ok(e) {
    e.preventDefault();
    if (!Number.isFinite(cents)) { toast.error(t('Ajuste inválido.')); return; }
    try {
      await acao.mutateAsync({ action: 'staff_set', dueId: due.id, adjust_cents: cents, adjust_reason: motivo });
      toast.success(t('Ajuste salvo.'));
      onFim();
    } catch (er) { toast.error(er.message); }
  }
  return (
    <form className="grid gap-2 rounded-2xl bg-paper p-3 sm:grid-cols-[10rem_1fr]" onSubmit={ok}>
      <V2Field label={t('Ajuste (R$)')} htmlFor={`aj-${due.id}`} hint={t('Negativo é desconto (-10,00).')}><V2Input id={`aj-${due.id}`} inputMode="decimal" value={ajuste} onChange={(e) => setAjuste(e.target.value)} /></V2Field>
      <V2Field label={t('Motivo do ajuste')} htmlFor={`aj-m-${due.id}`}><V2Input id={`aj-m-${due.id}`} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('Ex.: patrocinado, cortesia')} /></V2Field>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <V2Button type="button" size="sm" variant="ghost" onClick={onFim}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" size="sm" disabled={acao.isPending}>{acao.isPending ? t('Salvando…') : t('Salvar ajuste')}</V2Button>
      </div>
    </form>
  );
}

/** Corrigir um pagamento já registrado (valor, forma, observação), com motivo — docs/59 §6. */
function CorrigirPagamento({ alvo, due, pagamento, onFim }) {
  const acao = useEventFinanceAction(alvo);
  const [valor, setValor] = useState((pagamento.amount_cents / 100).toFixed(2).replace('.', ','));
  const [forma, setForma] = useState(pagamento.method);
  const [nota, setNota] = useState(pagamento.note || '');
  const [motivo, setMotivo] = useState('');
  const id = `pc-${pagamento.id}`;
  async function ok(e) {
    e.preventDefault();
    const cents = parseBrlCents(valor);
    if (!(cents > 0)) { toast.error(t('Valor inválido.')); return; }
    if (motivo.trim().length < 3) { toast.error(t('Escreva o motivo.')); return; }
    try {
      await acao.mutateAsync({ action: 'pay_edit', dueId: due.id, paymentId: pagamento.id, amount_cents: cents, method: forma, note: nota, reason: motivo });
      toast.success(t('Pagamento corrigido.'));
      onFim();
    } catch (er) { toast.error(er.message); }
  }
  return (
    <form className="grid gap-2 rounded-2xl bg-paper p-3 sm:grid-cols-[8rem_10rem_1fr]" onSubmit={ok}>
      <V2Field label={t('Valor (R$)')} htmlFor={`${id}-v`}><V2Input id={`${id}-v`} inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></V2Field>
      <V2Field label={t('Forma')} htmlFor={`${id}-f`}><V2Select id={`${id}-f`} value={forma} onChange={(e) => setForma(e.target.value)} options={PAY_METHODS.map((m) => ({ value: m, label: t(PAY_METHOD_LABELS[m]) }))} /></V2Field>
      <V2Field label={t('Observação')} htmlFor={`${id}-n`}><V2Input id={`${id}-n`} maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} /></V2Field>
      <V2Field label={t('Motivo da correção')} htmlFor={`${id}-m`} required className="sm:col-span-3"><V2Input id={`${id}-m`} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('Ex.: digitei o valor errado')} /></V2Field>
      <div className="flex justify-end gap-2 sm:col-span-3">
        <V2Button type="button" size="sm" variant="ghost" onClick={onFim}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" size="sm" disabled={acao.isPending}>{acao.isPending ? t('Salvando…') : t('Salvar correção')}</V2Button>
      </div>
    </form>
  );
}

/** Montar (nova) ou corrigir (existente) a participação de alguém. */
function Montar({ alvo, settings, due, onFim }) {
  const acao = useEventFinanceAction(alvo);
  const [escolha, setEscolha] = useState(() => selectionState(due || { lines: [] }));
  const [pessoa, setPessoa] = useState([]);
  const [semConta, setSemConta] = useState('');
  const [pessoas, setPessoas] = useState(() => (due?.people || []).map((x) => ({ ...x, id: x.id || newFinanceId('p') })));
  // Montando a de alguém com conta, essa pessoa pode ser uma das pessoas ("Sou eu" vira o nome dela).
  const pagador = pessoa[0] ? { uid: pessoa[0].user_id || pessoa[0].uid || pessoa[0].id, name: pessoa[0].platform_name || pessoa[0].full_name || pessoa[0].display_name || '' } : null;
  const [ajuste, setAjuste] = useState(due?.adjust_cents ? (due.adjust_cents / 100).toFixed(2).replace('.', ',') : '');
  const [motivo, setMotivo] = useState(due?.adjust_reason || '');
  const ajusteCents = ajuste.trim() ? parseBrlCents(ajuste.replace(/^-/, '')) * (ajuste.trim().startsWith('-') ? -1 : 1) : 0;
  async function ok(e) {
    e.preventDefault();
    if (!Number.isFinite(ajusteCents)) { toast.error(t('Ajuste inválido.')); return; }
    const quem = due ? { dueId: due.id } : (pessoa[0] ? { payer_uid: pessoa[0].user_id || pessoa[0].uid || pessoa[0].id } : { payer_name: semConta });
    try {
      const sel = selectionPayload(escolha);
      await acao.mutateAsync({ action: 'staff_set', ...quem, ...sel, people: peoplePayload(pessoas, sel.lines), adjust_cents: ajusteCents, adjust_reason: motivo });
      toast.success(t('Participação salva.'));
      onFim();
    } catch (er) { toast.error(er.message); }
  }
  return (
    <form className="space-y-3 rounded-2xl border border-gray-100 p-3" onSubmit={ok}>
      {!due && (
        <>
          <PersonPicker id={`fin-quem-${alvo.id}`} max={1} rotulo={t('Pessoa com conta')} selecionados={pessoa} onChange={setPessoa} diretorio="todos" />
          {!pessoa.length && (
            <V2Field label={t('Ou só o nome (sem conta)')} htmlFor={`fin-sem-${alvo.id}`}>
              <V2Input id={`fin-sem-${alvo.id}`} maxLength={80} value={semConta} onChange={(e) => setSemConta(e.target.value)} />
            </V2Field>
          )}
        </>
      )}
      <DueSelection settings={settings} value={escolha} onChange={setEscolha} idPrefix={`m-${due?.id || 'novo'}`} />
      <DuePeople settings={settings} lines={escolha.lines} value={pessoas} onChange={setPessoas} self={pagador} />
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
        <V2Field label={t('Ajuste (R$)')} htmlFor={`fin-aj-${due?.id || 'novo'}`} hint={t('Negativo é desconto (-10,00).')}>
          <V2Input id={`fin-aj-${due?.id || 'novo'}`} inputMode="decimal" value={ajuste} onChange={(e) => setAjuste(e.target.value)} />
        </V2Field>
        {ajusteCents !== 0 && (
          <V2Field label={t('Motivo do ajuste')} htmlFor={`fin-mot-${due?.id || 'novo'}`}>
            <V2Input id={`fin-mot-${due?.id || 'novo'}`} maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('Ex.: sócio, aniversariante')} />
          </V2Field>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-display font-bold text-ink">{t('Total: {valor}', { valor: formatBrlCents(selectionTotal(settings, escolha, Number.isFinite(ajusteCents) ? ajusteCents : 0)) })}</p>
        <div className="flex gap-2">
          <V2Button type="button" size="sm" variant="ghost" onClick={onFim}>{t('Cancelar')}</V2Button>
          <V2Button type="submit" size="sm" disabled={acao.isPending || (!due && !pessoa.length && !semConta.trim())}>{acao.isPending ? t('Salvando…') : t('Salvar participação')}</V2Button>
        </div>
      </div>
    </form>
  );
}

function Linha({ alvo, settings, due, contasFechadas }) {
  const acao = useEventFinanceAction(alvo);
  const torneio = alvo.kind === 'tournament';
  const [modo, setModo] = useState(null);
  const [corrigindo, setCorrigindo] = useState(null);
  const fechada = due.status === DUE_STATUS.WAIVED || due.status === DUE_STATUS.CANCELLED;
  const muda = !contasFechadas;
  const aVerificar = (due.proofs || []).filter((p) => p.status === 'pending').length;
  const marcar = async (action, pergunta) => {
    const reason = pergunta ? pedirMotivo(pergunta) : '';
    if (reason === null) return;
    try { await acao.mutateAsync({ action, dueId: due.id, reason }); } catch (er) { toast.error(er.message); }
  };
  const estornar = async (p) => {
    const reason = pedirMotivo(t('Por que estornar {valor}?', { valor: formatBrlCents(p.amount_cents) }));
    if (reason === null) return;
    try { await acao.mutateAsync({ action: 'revert', dueId: due.id, paymentId: p.id, reason }); toast.success(t('Pagamento estornado.')); } catch (er) { toast.error(er.message); }
  };
  return (
    <li className="space-y-2 py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-ink">{due.payer_name}{!due.has_account && <span className="ml-2 text-xs font-normal text-gray-500">{t('sem conta')}</span>}</p>
          {torneio
            ? <BagLines lines={due.lines} compact />
            : <p className="text-sm text-gray-600">{[...due.lines.map((l) => `${l.qty}× ${l.name}`), ...due.extras.map((x) => `${x.qty}× ${x.name}${x.option ? ` ${x.option}` : ''}`)].join(' · ')}</p>}
          {due.people?.length > 0 && <p className="text-xs text-gray-600">{t('Quem vai: {nomes}', { nomes: peopleLine(due.people) })}</p>}
          <p className="text-sm text-ink">
            {formatBrlCents(due.amount_cents)}
            {due.paid_cents > 0 && due.balance_cents > 0 && <span className="text-amber-700"> · {t('falta {valor}', { valor: formatBrlCents(due.balance_cents) })}</span>}
            {due.credit_cents > 0 && <span className="text-amber-700"> · {t('pago a mais {valor}', { valor: formatBrlCents(due.credit_cents) })}</span>}
            {due.overdue && <span className="font-bold text-red-600"> · {t('atrasado')}</span>}
          </p>
          {due.adjust_cents !== 0 && <p className="text-xs text-gray-500">{t('Ajuste {valor}: {motivo}', { valor: formatBrlCents(due.adjust_cents), motivo: due.adjust_reason })}</p>}
          {due.split_cents > 0 && <p className="text-xs text-gray-500">{t('Rateio das despesas: {valor}', { valor: formatBrlCents(due.split_cents) })}</p>}
          {due.declared_ms && <p className="text-xs text-blue-700">{t('Informou em {data}', { data: dataHora(due.declared_ms) })}{due.declared_note ? ` · ${due.declared_note}` : ''}</p>}
          {(due.waived_reason || due.cancelled_reason) && <p className="text-xs text-gray-500">{due.waived_reason || due.cancelled_reason}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {aVerificar > 0 && <V2Badge tone="blue">{t('Comprovante a verificar')}</V2Badge>}
          <V2Badge tone={DUE_STATUS_TONES[due.status]}>{dueStatusLabel(due)}</V2Badge>
        </div>
      </div>
      {due.payments.length > 0 && (
        <ul className="space-y-1 text-xs text-gray-600">
          {due.payments.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2">
              <span className={p.reverted_ms ? 'line-through' : ''}>{`${p.kind === 'refund' ? `${t('Devolução')} · ` : ''}${formatBrlCents(p.amount_cents)} · ${t(PAY_METHOD_LABELS[p.method] || p.method)} · ${dataHora(p.at_ms)} · ${p.by_name}`}{p.note ? ` · ${p.note}` : ''}</span>
              {p.reverted_ms
                ? <span>{t('estornado: {motivo}', { motivo: p.reverted_reason })}</span>
                : muda && (
                  <>
                    {p.kind !== 'refund' && <button type="button" className="font-semibold text-ink underline" onClick={() => setCorrigindo(p.id)}>{t('Corrigir')}</button>}
                    <button type="button" className="font-semibold text-red-600 underline" onClick={() => estornar(p)}>{t('Estornar')}</button>
                  </>
                )}
              {p.edits?.length > 0 && (
                <span className="basis-full text-gray-500">
                  {p.edits.map((c) => t('corrigido em {data} por {nome}: {motivo} (antes {valor})', { data: dataHora(c.at_ms), nome: c.by_name, motivo: c.reason, valor: formatBrlCents(c.before?.amount_cents || 0) })).join(' · ')}
                </span>
              )}
              {corrigindo === p.id && <div className="basis-full"><CorrigirPagamento alvo={alvo} due={due} pagamento={p} onFim={() => setCorrigindo(null)} /></div>}
            </li>
          ))}
        </ul>
      )}
      <DueProofs alvo={alvo} due={due} mode="staff" podeConferir={muda} />
      <div className="flex flex-wrap gap-2">
        {muda && !fechada && due.balance_cents > 0 && <V2Button type="button" size="sm" onClick={() => setModo('pagar')}>{t('Registrar pagamento')}</V2Button>}
        {due.has_proof && <V2Button type="button" size="sm" variant="ghost" onClick={() => abrirComprovanteDoEvento(alvo, due).catch((e) => toast.error(e.message))}><Paperclip className="h-4 w-4" />{t('Comprovante')}</V2Button>}
        {muda && due.credit_cents > 0 && <V2Button type="button" size="sm" variant="secondary" onClick={() => setModo('devolver')}>{t('Registrar devolução')}</V2Button>}
        {muda && !fechada && <V2Button type="button" size="sm" variant="ghost" onClick={() => setModo('editar')}>{torneio ? t('Ajustar valor') : t('Editar')}</V2Button>}
        {muda && !fechada && due.balance_cents > 0 && <V2Button type="button" size="sm" variant="ghost" onClick={() => marcar('waive', t('Por que dispensar o pagamento de {nome}?', { nome: due.payer_name }))}>{t('Dispensar')}</V2Button>}
        {muda && !fechada && !torneio && <V2Button type="button" size="sm" variant="ghost" onClick={() => marcar('cancel', t('Por que cancelar a participação de {nome}?', { nome: due.payer_name }))}>{t('Cancelar participação')}</V2Button>}
        {muda && fechada && <V2Button type="button" size="sm" variant="ghost" onClick={() => marcar('reopen')}>{t('Reabrir')}</V2Button>}
      </div>
      {modo === 'pagar' && <Pagar alvo={alvo} due={due} onFim={() => setModo(null)} />}
      {modo === 'devolver' && <Pagar alvo={alvo} due={due} devolver onFim={() => setModo(null)} />}
      {modo === 'editar' && (torneio
        ? <Ajustar alvo={alvo} due={due} onFim={() => setModo(null)} />
        : <Montar alvo={alvo} settings={settings} due={due} onFim={() => setModo(null)} />)}
    </li>
  );
}

export default function EventDuesBoard({ alvo, settings, dues = [], summary, title, contasFechadas = false }) {
  const [busca, setBusca] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [novo, setNovo] = useState(false);
  const torneio = alvo.kind === 'tournament';
  const fornecedores = useEventSuppliers(alvo, useFeatureFlag(FEATURE_FLAG.EVENT_PARTNERS)).nomes;
  const lista = useMemo(() => dues.filter((d) => {
    if (busca && ![d.payer_name, ...(d.people || []).map((x) => x.name)].some((n) => normaliza(n).includes(normaliza(busca)))) return false;
    if (filtro === 'pendentes') return d.balance_cents > 0 && ![DUE_STATUS.WAIVED, DUE_STATUS.CANCELLED].includes(d.status);
    if (filtro === 'comprovantes') return (d.proofs || []).some((p) => p.status === 'pending');
    if (filtro === 'pagos') return d.status === DUE_STATUS.PAID;
    if (filtro === 'atrasados') return d.overdue;
    return true;
  }), [dues, busca, filtro]);
  const baixar = () => baixarBlob(new Blob([`\ufeff${duesCsv(dues)}`], { type: 'text/csv;charset=utf-8' }), `${t('financeiro')} - ${title || t('evento')}.csv`);

  return (
    <div className="space-y-5" data-dica="evento-financeiro-caixa">
      <Resumo summary={summary} settings={settings} torneio={torneio} fornecedores={fornecedores} />
      <V2Surface variant="compacto" className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <V2SearchInput icon={Search} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Buscar pelo nome')} aria-label={t('Buscar pelo nome')} wrapperClassName="min-w-[12rem] flex-1" />
          <V2Select value={filtro} onChange={(e) => setFiltro(e.target.value)} aria-label={t('Filtrar')} className="w-auto" options={FILTROS.map((f) => ({ value: f, label: t(FILTRO_LABEL[f]) }))} />
          <V2Button type="button" size="sm" variant="secondary" onClick={baixar} disabled={!dues.length}><Download className="h-4 w-4" />{t('Planilha')}</V2Button>
          {!contasFechadas && !torneio && <V2Button type="button" size="sm" onClick={() => setNovo(true)}><Plus className="h-4 w-4" />{t('Participação')}</V2Button>}
        </div>
        {contasFechadas && <p className="text-sm text-gray-600">{t('As contas estão fechadas: nada muda até alguém da organização reabrir.')}</p>}
        {novo && !contasFechadas && <Montar alvo={alvo} settings={settings} onFim={() => setNovo(false)} />}
        {lista.length
          ? <ul className="divide-y divide-gray-100">{lista.map((d) => <Linha key={d.id} alvo={alvo} settings={settings} due={d} contasFechadas={contasFechadas} />)}</ul>
          : <p className="text-sm text-gray-500">{dues.length ? t('Ninguém neste filtro.') : torneio ? t('Ninguém tem inscrição que cobra ainda. Cada inscrição entra aqui sozinha, na sacola do atleta.') : t('Ninguém escolheu a participação ainda. Quem participa escolhe na aba Financeiro; você também pode montar aqui.')}</p>}
      </V2Surface>
    </div>
  );
}
