/**
 * Contas → Lançamentos: as receitas e despesas do ano. As cobranças pagas
 * entram SOZINHAS (marcadas "Cobrança paga", "Diária de arbitragem", "Parcela de patrocínio"…); o resto o financeiro lança,
 * com a nota ou o recibo anexado. Lançamento não se apaga: ESTORNA, com
 * motivo — e o período com prestação enviada fica fechado.
 *
 * No EVENTO (docs/59 §7) a mesma aba muda quatro coisas: as categorias são as
 * do evento, a despesa ou receita PREVISTA pode ter data futura (e vira
 * realizada com "Aconteceu"), não há ano nem extrato (as participações pagas já
 * entram sozinhas, e o extrato as contaria de novo) e, com as contas fechadas,
 * nada se lança nem se estorna. Só no evento o lançamento se CORRIGE (lápis,
 * `entry_edit`, com motivo e a versão de antes no histórico — docs/59 §7.1).
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Ban, CheckCircle2, Download, FileUp, Paperclip, Pencil, Plus } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { accountsFolder, callAccounts, isEventScope, useAccountsMutation } from './accountsScope';
import {
  ACCOUNT_REASON_MIN, AUTO_LABELS, ENTRY_KIND, ENTRY_STATUS, canPrepareAccounts, categoriesOf, categoryLabel, closedPeriodFor, ledgerCsv, validateEntryInput,
} from '@/modules/federations/domain/accounts';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { V2Badge, V2Button, V2Field, V2Input, V2Select, V2Surface } from '@/v2/ui/primitives';
import { t, tk } from '@/core/i18n';
import { quando } from '../../federationUi';
import { BuscaLista, MostrarMais, useBuscaLista } from '../listTools';
import { baixarCsv, haAlteracaoNaoSalva, useAvisoNaoSalvo } from '../naoSalvo';
import { reais } from '../../accounts/accountsUi';
import FedBankImport from './FedBankImport';
import { AccountFileInput, ReasonField, YearSelect, accountYears, baixarArquivoDoServidor, motivoOk } from './accountsForms';

const VAZIO = { kind: ENTRY_KIND.EXPENSE, category: '', date: '', amount: '', description: '', counterparty: '', modality_id: '', document: null };

/** As contas do TORNEIO separam por modalidade (docs/65 §5.4): o nome dela, quando o lançamento leva uma. */
const modalidadeDe = (entity, id) => (id ? ((entity?.modalities || []).find((m) => m.id === id)?.name || t('Modalidade removida')) : '');

const emReais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');

/**
 * Lançar (novo) ou CORRIGIR (`entry`, só no evento — docs/59 §7.1). Na
 * correção o tipo de previsto/realizado não muda (isso é o "Aconteceu"), o
 * anexo atual fica até a pessoa tirar ou trocar, e o motivo é obrigatório.
 * `preset` preenche um lançamento NOVO (a tarefa com valor, docs/65 §8.7).
 */
export function EntryForm({ federation, hoje, onFechar, entry, preset }) {
  const evento = isEventScope(federation);
  const scope = evento ? 'event' : undefined;
  const editando = Boolean(entry);
  const [f, setF] = useState(() => (editando
    ? { kind: entry.kind, category: entry.category, date: entry.date, amount: emReais(entry.amount_cents), description: entry.description, counterparty: entry.counterparty || '', modality_id: entry.modality_id || '', document: null, planned: entry.planned === true }
    : { ...VAZIO, date: hoje, planned: false, ...preset }));
  const [manterAnexo, setManterAnexo] = useState(Boolean(entry?.document));
  const [motivo, setMotivo] = useState('');
  const [erros, setErros] = useState({});
  const alterado = editando
    ? Boolean(motivo || f.document || !manterAnexo !== !entry.document || f.kind !== entry.kind || f.category !== entry.category || f.date !== entry.date
      || parseBrlCents(f.amount) !== entry.amount_cents || f.description !== entry.description || f.counterparty !== (entry.counterparty || '') || f.modality_id !== (entry.modality_id || ''))
    : Boolean(f.amount || f.description || f.counterparty || f.document || f.category);
  useAvisoNaoSalvo(alterado);
  const set = (patch) => { setF((x) => ({ ...x, ...patch })); setErros({}); };
  const m = useAccountsMutation(federation, (valor) => callAccounts(federation, editando
    ? { action: 'entry_edit', entryId: entry.id, entry: valor, keep_document: manterAnexo && !f.document, reason: motivo }
    : { action: 'entry_add', entry: valor }));
  const lancar = (e) => {
    e.preventDefault();
    const dados = { kind: f.kind, category: f.category, date: f.date, amount_cents: parseBrlCents(f.amount), description: f.description, counterparty: f.counterparty, document: f.document };
    const r = validateEntryInput(dados, { hoje: f.planned ? null : hoje, scope });
    if (!r.ok) { setErros(r.errors); return; }
    if (editando && !motivoOk(motivo)) { setErros({ reason: t('Diga o motivo da correção (mínimo {n} caracteres).', { n: ACCOUNT_REASON_MIN }) }); return; }
    const comModalidade = federation.modalities ? { ...r.value, modality_id: f.modality_id } : r.value;
    const valor = evento && !editando ? { ...comModalidade, planned: f.planned } : comModalidade;
    const sucesso = editando ? t('Lançamento corrigido.') : f.planned ? t('Previsão registrada.') : t('Lançamento registrado.');
    m.mutate(valor, { onSuccess: () => { toast.success(sucesso); onFechar(true); }, onError: (er) => toast.error(er.message) });
  };
  return (
    <form onSubmit={lancar} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <V2Field label={t('Tipo')} htmlFor="lc-tipo" error={erros.kind}>
          <V2Select id="lc-tipo" value={f.kind} onChange={(e) => set({ kind: e.target.value, category: '' })}>
            <option value={ENTRY_KIND.EXPENSE}>{t('Despesa')}</option>
            <option value={ENTRY_KIND.INCOME}>{t('Receita')}</option>
          </V2Select>
        </V2Field>
        <V2Field label={t('Categoria')} htmlFor="lc-cat" error={erros.category} required>
          <V2Select id="lc-cat" value={f.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="">{t('Escolha')}</option>
            {categoriesOf(f.kind, scope).map((c) => <option key={c.id} value={c.id}>{t(c.label)}</option>)}
          </V2Select>
        </V2Field>
        {editando && f.planned && <p className="text-xs text-gray-500 sm:col-span-2">{t('É uma previsão: a data pode ser futura. Quando acontecer, use "Aconteceu".')}</p>}
        {evento && !editando && (
          <label className="flex items-start gap-2 text-sm text-gray-700 sm:col-span-2">
            <input type="checkbox" className="mt-1" checked={f.planned} onChange={(e) => set({ planned: e.target.checked })} />
            <span>{t('Ainda vai acontecer (previsão)')}<span className="block text-xs text-gray-500">{t('Entra no saldo previsto e no rateio, se você quiser. Quando acontecer, toque em "Aconteceu" e confirme o valor.')}</span></span>
          </label>
        )}
        <V2Field label={t('Data')} htmlFor="lc-data" error={erros.date} required><V2Input id="lc-data" type="date" max={f.planned ? undefined : hoje} value={f.date} onChange={(e) => set({ date: e.target.value })} /></V2Field>
        <V2Field label={t('Valor (R$)')} htmlFor="lc-valor" error={erros.amount_cents} required><V2Input id="lc-valor" inputMode="decimal" placeholder="0,00" value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></V2Field>
        <V2Field label={t('Descrição')} htmlFor="lc-desc" error={erros.description} required className="sm:col-span-2"><V2Input id="lc-desc" maxLength={300} value={f.description} onChange={(e) => set({ description: e.target.value })} /></V2Field>
        <V2Field label={t('Quem pagou ou recebeu (opcional)')} htmlFor="lc-contra" className="sm:col-span-2"><V2Input id="lc-contra" maxLength={120} value={f.counterparty} onChange={(e) => set({ counterparty: e.target.value })} /></V2Field>
        {federation.modalities?.length > 0 && (
          <V2Field label={t('Modalidade (opcional)')} htmlFor="lc-mod" hint={t('Para ver o resultado de cada modalidade no Painel: inscrições menos o que ela custou.')} className="sm:col-span-2">
            <V2Select id="lc-mod" value={f.modality_id} onChange={(e) => set({ modality_id: e.target.value })}>
              <option value="">{t('O torneio todo')}</option>
              {federation.modalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </V2Select>
          </V2Field>
        )}
      </div>
      {editando && manterAnexo && !f.document && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-gray-700">
          <Paperclip className="h-4 w-4" />{t('Anexo atual: {nome}', { nome: entry.document.name })}
          <button type="button" className="min-h-11 font-semibold text-red-600 underline" onClick={() => setManterAnexo(false)}>{t('Tirar o anexo')}</button>
        </p>
      )}
      <AccountFileInput id="lc-anexo" folder={accountsFolder(federation)} value={f.document} onChange={(d) => set({ document: d })} label={editando && manterAnexo ? t('Trocar o anexo (opcional)') : undefined} />
      {erros.document && <p className="text-sm text-red-600">{erros.document}</p>}
      {editando && <ReasonField id="lc-corrigir-motivo" value={motivo} onChange={(v) => { setMotivo(v); setErros({}); }} hint={t('Por que corrigir? A versão de antes fica no histórico do lançamento. Mínimo 10 caracteres.')} />}
      {erros.reason && <p className="text-sm text-red-600">{erros.reason}</p>}
      {!editando && <p className="text-xs text-gray-500">{evento ? t('Os pagamentos das participações entram sozinhos: não lance de novo.') : t('As cobranças pagas de filiação, renovação, curso e multa entram sozinhas: não lance de novo.')}</p>}
      <div className="flex justify-end gap-2">
        <V2Button type="button" variant="ghost" onClick={() => onFechar(false)}>{t('Cancelar')}</V2Button>
        {editando
          ? <V2Button type="submit" disabled={m.isPending || !alterado}><Pencil className="h-4 w-4" />{t('Salvar correção')}</V2Button>
          : <V2Button type="submit" disabled={m.isPending}><Plus className="h-4 w-4" />{t('Lançar')}</V2Button>}
      </div>
    </form>
  );
}

const ORIGENS = [{ id: 'todas', label: tk('Todas as origens') }, { id: 'manual', label: tk('Lançados à mão') }, { id: 'bank', label: tk('Do extrato bancário') }, { id: 'auto', label: tk('Automáticos') }];

function OrigemBadge({ x }) {
  if (x.auto) return <V2Badge tone="blue">{t(AUTO_LABELS[x.auto] || AUTO_LABELS.derived)}</V2Badge>;
  if (x.status === ENTRY_STATUS.VOID) return <V2Badge tone="red" title={x.void_reason}>{t('Estornado')}</V2Badge>;
  if (x.planned) return <V2Badge tone="amber">{t('Previsto')}</V2Badge>;
  return x.source === 'bank' ? <V2Badge tone="neutral">{t('Extrato')}</V2Badge> : <V2Badge tone="neutral">{t('Manual')}</V2Badge>;
}

function Valor({ x }) {
  const cor = x.status === ENTRY_STATUS.VOID ? 'text-gray-500 line-through' : x.planned ? 'text-gray-500' : x.kind === ENTRY_KIND.EXPENSE ? 'text-red-600' : 'text-green-700';
  return <span className={`font-semibold tabular-nums ${cor}`}>{x.kind === ENTRY_KIND.EXPENSE ? '−' : '+'} {reais(x.amount_cents)}</span>;
}

const CAMPO_LABEL = { kind: tk('tipo'), category: tk('categoria'), date: tk('data'), amount_cents: tk('valor'), description: tk('descrição'), counterparty: tk('quem pagou ou recebeu'), modality_id: tk('modalidade'), document: tk('anexo') };

/** O que era antes em cada campo que a correção mudou ("valor: R$ 300,00"). */
function antesDe(c) {
  const b = c.before || {};
  return (c.changed || []).map((k) => {
    const v = k === 'amount_cents' ? reais(b.amount_cents) : k === 'date' ? quando(b.date) : k === 'category' ? categoryLabel(b.kind, b.category)
      : k === 'kind' ? (b.kind === ENTRY_KIND.EXPENSE ? t('despesa') : t('receita')) : k === 'document' ? (b.document_name || t('sem anexo')) : (b[k] || '—');
    return `${t(CAMPO_LABEL[k] || k)}: ${v}`;
  }).join(' · ');
}

/** As correções do lançamento (docs/59 §7.1): quem, quando, por quê e o que era antes. */
function Correcoes({ x }) {
  if (!x.edits?.length) return null;
  return (
    <details className="mt-1 text-xs text-gray-500">
      <summary className="cursor-pointer">{t('Corrigido {n}×', { n: x.edits.length })}</summary>
      <ul className="mt-1 space-y-1">
        {[...x.edits].reverse().map((c) => (
          <li key={c.at_ms}>{`${quando(c.at_ms)} ·${c.by_name} · ${c.reason}`}<span className="block">{t('Antes — {o_que}', { o_que: antesDe(c) })}</span></li>
        ))}
      </ul>
    </details>
  );
}

/** "Aconteceu": a previsão vira lançamento, com a data e o valor de verdade. */
function SettleForm({ federation, entry, hoje, onFechar }) {
  const [data, setData] = useState(entry.date > hoje ? hoje : entry.date);
  const [valor, setValor] = useState((entry.amount_cents / 100).toFixed(2).replace('.', ','));
  const m = useAccountsMutation(federation, () => callAccounts(federation, { action: 'entry_settle', entryId: entry.id, date: data, amount_cents: parseBrlCents(valor) }));
  const ok = data && data <= hoje && parseBrlCents(valor) > 0;
  return (
    <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (ok) m.mutate(undefined, { onSuccess: () => { toast.success(t('Lançamento confirmado.')); onFechar(); }, onError: (er) => toast.error(er.message) }); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <V2Field label={t('Quando aconteceu')} htmlFor="lc-settle-data" required><V2Input id="lc-settle-data" type="date" max={hoje} value={data} onChange={(e) => setData(e.target.value)} /></V2Field>
        <V2Field label={t('Valor de verdade (R$)')} htmlFor="lc-settle-valor" required hint={t('Previsto: {v}', { v: reais(entry.amount_cents) })}><V2Input id="lc-settle-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} /></V2Field>
      </div>
      <div className="flex justify-end gap-2">
        <V2Button type="button" variant="ghost" onClick={onFechar}>{t('Cancelar')}</V2Button>
        <V2Button type="submit" disabled={!ok || m.isPending}><CheckCircle2 className="h-4 w-4" />{t('Confirmar')}</V2Button>
      </div>
    </form>
  );
}

export default function FedLedgerTab({ federation, perms, items, ledger, budgets, reports, hoje }) {
  const evento = isEventScope(federation);
  const prep = canPrepareAccounts(perms) && !federation.closed;
  const anoAtual = Number(hoje.slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const anos = useMemo(() => accountYears(items, budgets, anoAtual), [items, budgets, anoAtual]);
  const [tipo, setTipo] = useState('todos');
  const [origem, setOrigem] = useState('todas');
  const [confirmar, setConfirmar] = useState(null);
  // Manuais (com os estornados, marcados) + TODOS os automáticos da conta (cobranças pagas, diárias da
  // arbitragem, custos da seleção e dos editais, parcelas de patrocínio): a mesma lista que soma os totais.
  const linhas = useMemo(() => [...ledger.map((x) => ({ ...x, id: x.id })), ...(items || []).filter((x) => x.auto)]
    .filter((x) => evento || String(x.date || '').startsWith(String(ano)))
    .filter((x) => tipo === 'todos' || x.kind === tipo)
    .filter((x) => origem === 'todas' || (origem === 'auto' ? Boolean(x.auto) : origem === 'bank' ? x.source === 'bank' : !x.auto))
    .sort((a, b) => String(b.date).localeCompare(String(a.date))), [ledger, items, ano, tipo, origem, evento]);
  const busca = useBuscaLista(linhas, (x) => `${x.description} ${x.counterparty || ''} ${categoryLabel(x.kind, x.category)}`);
  const [novo, setNovo] = useState(false);
  const [corrigir, setCorrigir] = useState(null);
  const [extrato, setExtrato] = useState(false);
  const [estornar, setEstornar] = useState(null);
  const [motivo, setMotivo] = useState('');
  const mVoid = useAccountsMutation(federation, () => callAccounts(federation, { action: 'entry_void', entryId: estornar.id, reason: motivo }));
  const [baixando, setBaixando] = useState('');
  const baixar = async (x) => {
    setBaixando(x.id);
    try { baixarArquivoDoServidor(await callAccounts(federation, { action: 'file', entryId: x.id })); } catch (e) { toast.error(e.message); } finally { setBaixando(''); }
  };

  const acoes = (x) => (
    <div className="flex flex-wrap justify-end gap-1">
      {prep && x.planned && !x.auto && x.status !== ENTRY_STATUS.VOID && <V2Button type="button" size="sm" variant="secondary" onClick={() => setConfirmar(x)}><CheckCircle2 className="h-4 w-4" />{t('Aconteceu')}</V2Button>}
      {prep && evento && !x.auto && x.status !== ENTRY_STATUS.VOID && <V2Button type="button" size="sm" variant="ghost" onClick={() => setCorrigir(x)} aria-label={t('Corrigir {d}', { d: x.description })}><Pencil className="h-4 w-4" /></V2Button>}
      {x.document && <V2Button type="button" size="sm" variant="ghost" disabled={baixando === x.id} onClick={() => baixar(x)} aria-label={t('Baixar o anexo de {d}', { d: x.description })}><Paperclip className="h-4 w-4" /></V2Button>}
      {prep && !x.auto && x.status !== ENTRY_STATUS.VOID && !closedPeriodFor(x.date, reports) && <V2Button type="button" size="sm" variant="ghost" onClick={() => { setMotivo(''); setEstornar(x); }} aria-label={t('Estornar {d}', { d: x.description })}><Ban className="h-4 w-4" /></V2Button>}
    </div>
  );

  return (
    <div className="space-y-4" data-dica="federacao-contas-lancamentos">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          {!evento && <YearSelect id="lc-ano" value={ano} onChange={setAno} years={anos} />}
          <V2Field label={t('Tipo')} htmlFor="lc-filtro-tipo" className="w-40">
            <V2Select id="lc-filtro-tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="todos">{t('Receitas e despesas')}</option>
              <option value={ENTRY_KIND.INCOME}>{t('Receitas')}</option>
              <option value={ENTRY_KIND.EXPENSE}>{t('Despesas')}</option>
            </V2Select>
          </V2Field>
          <V2Field label={t('Origem')} htmlFor="lc-filtro-origem" className="w-44">
            <V2Select id="lc-filtro-origem" value={origem} onChange={(e) => setOrigem(e.target.value)}>
              {ORIGENS.filter((o) => !evento || o.id !== 'bank').map((o) => <option key={o.id} value={o.id}>{t(o.label)}</option>)}
            </V2Select>
          </V2Field>
        </div>
        <div className="flex flex-wrap gap-2">
          <V2Button type="button" variant="secondary" disabled={!linhas.length} onClick={() => baixarCsv(ledgerCsv(busca.filtrados), `lancamentos-${federation.acronym || federation.id}${evento ? '' : `-${ano}`}.csv`)}><Download className="h-4 w-4" />{t('Planilha')}</V2Button>
          {prep && !evento && <V2Button type="button" variant="secondary" onClick={() => setExtrato(true)} data-dica="federacao-contas-extrato"><FileUp className="h-4 w-4" />{t('Importar extrato')}</V2Button>}
          {prep && <V2Button type="button" onClick={() => setNovo(true)} data-dica="federacao-contas-lancar"><Plus className="h-4 w-4" />{t('Novo lançamento')}</V2Button>}
        </div>
      </div>
      <BuscaLista id="lc-busca" value={busca.termo} onChange={busca.setTermo} placeholder={t('Buscar por descrição, contraparte ou categoria')} total={linhas.length} achados={busca.filtrados.length} />
      {busca.filtrados.length === 0 ? (
        <V2Surface><p className="text-sm text-gray-500">{linhas.length ? t('Nada com essa busca.') : evento ? t('Nada lançado com esses filtros.') : t('Nada lançado em {ano} com esses filtros.', { ano })}</p></V2Surface>
      ) : (
        <>
          <ul className="space-y-2 md:hidden">
            {busca.visiveis.map((x) => (
              <li key={x.id} className="space-y-1 rounded-2xl border border-gray-100 bg-paper-pure p-3">
                <div className="flex items-start justify-between gap-2"><p className="font-semibold text-ink">{x.description}</p><Valor x={x} /></div>
                <p className="text-xs text-gray-500">{quando(x.date)} · {categoryLabel(x.kind, x.category)}{x.modality_id ? ` · ${modalidadeDe(federation, x.modality_id)}` : ''}{x.counterparty ? ` · ${x.counterparty}` : ''}</p>
                <Correcoes x={x} />
                <div className="flex items-center justify-between gap-2"><OrigemBadge x={x} />{acoes(x)}</div>
              </li>
            ))}
          </ul>
          <V2Surface className="hidden overflow-x-auto p-0 md:block">
            <table className="w-full text-sm">
              <caption className="sr-only">{t('Lançamentos de {ano}', { ano })}</caption>
              <thead><tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wider text-gray-500">
                <th scope="col" className="px-4 py-3 font-bold">{t('Data')}</th>
                <th scope="col" className="px-4 py-3 font-bold">{t('Descrição')}</th>
                <th scope="col" className="px-4 py-3 font-bold">{t('Categoria')}</th>
                <th scope="col" className="px-4 py-3 text-right font-bold">{t('Valor')}</th>
                <th scope="col" className="px-4 py-3 font-bold">{t('Origem')}</th>
                <th scope="col" className="px-4 py-3"><span className="sr-only">{t('Ações')}</span></th>
              </tr></thead>
              <tbody>
                {busca.visiveis.map((x) => (
                  <tr key={x.id} className="border-b border-gray-50">
                    <td className="whitespace-nowrap px-4 py-2 text-gray-700">{quando(x.date)}</td>
                    <td className="px-4 py-2"><span className="font-semibold text-ink">{x.description}</span>{x.counterparty && <span className="block text-xs text-gray-500">{x.counterparty}</span>}<Correcoes x={x} /></td>
                    <td className="px-4 py-2 text-gray-700">{categoryLabel(x.kind, x.category)}{x.modality_id && <span className="block text-xs text-gray-500">{modalidadeDe(federation, x.modality_id)}</span>}</td>
                    <td className="whitespace-nowrap px-4 py-2 text-right"><Valor x={x} /></td>
                    <td className="px-4 py-2"><OrigemBadge x={x} /></td>
                    <td className="px-4 py-2">{acoes(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </V2Surface>
          <MostrarMais restam={busca.restam} onClick={busca.mostrarMais} />
        </>
      )}

      <Dialog open={novo} onOpenChange={(o) => { if (!o) setNovo(false); }}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto" onInteractOutside={(e) => { if (haAlteracaoNaoSalva()) e.preventDefault(); }}>
          <DialogTitle>{t('Novo lançamento')}</DialogTitle>
          <DialogDescription>{evento ? t('Receita ou despesa do evento, com o comprovante. A que ainda vai acontecer entra como previsão.') : t('Receita ou despesa que já aconteceu, com o comprovante.')}</DialogDescription>
          {novo && <EntryForm federation={federation} hoje={hoje} onFechar={() => setNovo(false)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(corrigir)} onOpenChange={(o) => { if (!o) setCorrigir(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto" onInteractOutside={(e) => { if (haAlteracaoNaoSalva()) e.preventDefault(); }}>
          <DialogTitle>{t('Corrigir o lançamento')}</DialogTitle>
          <DialogDescription>{t('Mude o que estiver errado e diga por quê. A versão de antes fica no histórico; para tirar o lançamento da conta, use o estorno.')}</DialogDescription>
          {corrigir && <EntryForm key={corrigir.id} federation={federation} hoje={hoje} entry={corrigir} onFechar={() => setCorrigir(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(confirmar)} onOpenChange={(o) => { if (!o) setConfirmar(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
          <DialogTitle>{t('A previsão aconteceu')}</DialogTitle>
          <DialogDescription>{confirmar?.description}</DialogDescription>
          {confirmar && <SettleForm federation={federation} entry={confirmar} hoje={hoje} onFechar={() => setConfirmar(null)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={extrato} onOpenChange={(o) => { if (!o) setExtrato(false); }}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto" onInteractOutside={(e) => { if (haAlteracaoNaoSalva()) e.preventDefault(); }}>
          <DialogTitle>{t('Importar o extrato bancário')}</DialogTitle>
          <DialogDescription>{t('Os movimentos da conta viram lançamentos: confira a categoria de cada um antes de importar. Importar o mesmo extrato de novo não duplica.')}</DialogDescription>
          {extrato && <FedBankImport federation={federation} ledger={ledger} reports={reports} hoje={hoje} onFechar={() => setExtrato(false)} />}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={Boolean(estornar)} onOpenChange={(o) => { if (!o) setEstornar(null); }} destructive title={t('Estornar o lançamento?')} description={estornar ? `${estornar.description} · ${reais(estornar.amount_cents)}` : ''} confirmLabel={t('Estornar')} loading={mVoid.isPending} confirmDisabled={!motivoOk(motivo)}
        onConfirm={() => mVoid.mutate(undefined, { onSuccess: () => { toast.success(t('Lançamento estornado.')); setEstornar(null); }, onError: (e) => toast.error(e.message) })}>
        <ReasonField id="lc-motivo" value={motivo} onChange={setMotivo} hint={t('O lançamento continua na lista, riscado, com o motivo. Mínimo 10 caracteres.')} />
      </ConfirmDialog>
    </div>
  );
}
