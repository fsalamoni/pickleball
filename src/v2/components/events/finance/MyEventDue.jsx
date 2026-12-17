/**
 * A MINHA PARTICIPAÇÃO no financeiro do evento (docs/59 §6): escolho quem vai
 * (categorias) e os extras, vejo o total, pago pelo Pix com o valor certo e
 * informo "Já paguei" com o comprovante. Nunca me marco como pago: quem
 * confirma é a organização.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Clock, ExternalLink, QrCode } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { uploadProof } from '@/modules/events/services/eventFinanceService';
import {
  DUE_STATUS, DUE_STATUS_TONES, DUE_STATUS_LABELS, PAY_METHOD_LABELS, duePixPayload, dueStatusLabel, newFinanceId, peoplePayload, suggestPeople, suggestSelection,
} from '@/modules/events/domain/finance';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import CopyCodeButton from '@/v2/ui/CopyCodeButton';
import { ChargeProofField } from '@/v2/components/federations/ChargeProof';
import { useQrDataUrl } from '@/v2/components/federations/federationUi';
import { t, fmtData } from '@/core/i18n';
import DueSelection, { selectionPayload, selectionState, selectionTotal } from './DueSelection';
import { abrirComprovanteDoEvento } from './dueProof';
import DuePeople, { peopleLine } from './DuePeople';
import BagLines from '@/v2/components/tournament/bag/BagLines';
import { safeHttpUrl } from '@/core/domain/externalUrl';

const extrasCents = (xs) => (xs || []).reduce((s, x) => s + (Number(x.qty) || 0) * (Number(x.price_cents) || 0), 0);
const dataHora = (ms) => (ms ? fmtData(new Date(ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

export default function MyEventDue({ alvo, settings, my, party, self = null, title, coveredBy = null, contasFechadas = false }) {
  const { user } = useAuth();
  // No torneio a sacola sai das inscrições (docs/64): nada a escolher aqui.
  const torneio = alvo.kind === 'tournament';
  const acao = useEventFinanceAction(alvo);
  const grupo = JSON.stringify(party || []);
  // A categoria em que a pessoa confirmou presença (docs/59 §5.3) sugere a dela.
  const minha = JSON.stringify(self || {});
  const inicial = useMemo(
    () => selectionState(my || suggestSelection(settings, JSON.parse(grupo), JSON.parse(minha))),
    [my, settings, grupo, minha],
  );
  const [escolha, setEscolha] = useState(inicial);
  const [editando, setEditando] = useState(!my && !torneio);
  const [nota, setNota] = useState('');
  const [arquivo, setArquivo] = useState(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setEscolha(inicial); }, [inicial]);
  const eu = useMemo(() => (user?.uid ? { ...JSON.parse(minha), uid: user.uid, name: t('Você') } : null), [user?.uid, minha]);
  const pessoasIniciais = useMemo(
    () => (my ? my.people || [] : suggestPeople(settings, JSON.parse(grupo), eu)).map((x) => ({ ...x, id: x.id || newFinanceId('p') })),
    [my, settings, grupo, eu],
  );
  const [pessoas, setPessoas] = useState(pessoasIniciais);
  useEffect(() => { setPessoas(pessoasIniciais); }, [pessoasIniciais]);
  // As contas do grupo do convite aparecem primeiro ao escolher quem é.
  const sugestoes = useMemo(() => JSON.parse(grupo).filter((x) => x?.uid).map((x) => ({ uid: x.uid, platform_name: x.name })), [grupo]);
  const outros = (my?.people || []).filter((x) => x.uid !== user?.uid);

  const payload = my ? duePixPayload(my, settings, title) : null;
  // O servidor já recusa o que não é https://; a tela confere de novo antes do href.
  const linkPagamento = safeHttpUrl(settings.pay_link_url);
  const qr = useQrDataUrl(payload, { width: 280 });
  // No torneio o total é a sacola (as inscrições) + os extras escolhidos agora.
  const total = torneio ? (my?.amount_cents || 0) - extrasCents(my?.extras) + selectionTotal(settings, { lines: {}, extras: escolha.extras }) : selectionTotal(settings, escolha);
  const temEscolha = torneio || selectionPayload(escolha).lines.length > 0;
  const temExtras = (settings.extras || []).length > 0;
  const fechada = my && (my.status === DUE_STATUS.WAIVED || my.status === DUE_STATUS.CANCELLED);
  const podeInformar = my && [DUE_STATUS.OPEN, DUE_STATUS.PARTIAL].includes(my.status) && my.balance_cents > 0;

  async function salvarEscolha() {
    try {
      const sel = selectionPayload(escolha);
      await acao.mutateAsync(torneio ? { action: 'choose', extras: sel.extras } : { action: 'choose', ...sel, people: peoplePayload(pessoas, sel.lines) });
      setEditando(false);
      toast.success(torneio ? t('Extras salvos.') : t('Participação salva.'));
    } catch (e) { toast.error(e.message); }
  }

  async function informar(e) {
    e.preventDefault();
    setEnviando(true);
    try {
      const proof = arquivo ? await uploadProof(user?.uid, arquivo) : undefined;
      await acao.mutateAsync({ action: 'declare', note: nota, proof });
      setArquivo(null);
      setNota('');
      toast.success(t('Pagamento informado. A organização confere e confirma.'));
    } catch (er) { toast.error(er.message); } finally { setEnviando(false); }
  }

  if (torneio && !my) {
    return (
      <V2Surface variant="compacto" className="space-y-1 p-4">
        <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Sua sacola')}</p>
        <p className="text-sm text-gray-600">{t('Ao se inscrever nas modalidades que cobram, elas entram aqui com o valor de cada uma.')}</p>
      </V2Surface>
    );
  }

  // A minha parte está paga na participação de outra pessoa (docs/59 §6.1): nada a escolher nem a pagar aqui.
  if (coveredBy && !my) {
    return (
      <V2Surface variant="compacto" className="space-y-1 p-4" data-dica="evento-financeiro-meu">
        <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Sua participação')}</p>
        <p className="text-sm text-gray-800">{t('Sua participação está na de {nome}. Você não precisa pagar de novo.', { nome: coveredBy.payer_name || t('outra pessoa') })}</p>
        <p className="text-xs text-gray-500">{t('Situação: {situacao}', { situacao: t(DUE_STATUS_LABELS[coveredBy.status] || coveredBy.status) })}</p>
      </V2Surface>
    );
  }

  return (
    <V2Surface variant="compacto" className="space-y-4 p-4" data-dica="evento-financeiro-meu">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{torneio ? t('Sua sacola') : t('Sua participação')}</p>
          {my && !editando ? (
            <>
              <p className="font-display text-lg font-bold text-ink">{formatBrlCents(my.amount_cents)}</p>
              {torneio
                ? (
                  <>
                    <BagLines lines={my.lines} />
                    {my.extras.length > 0 && <p className="text-sm text-gray-600">{t('Extras: {itens}', { itens: my.extras.map((x) => `${x.qty}× ${x.name}${x.option ? ` (${x.option})` : ''}`).join(' · ') })}</p>}
                  </>
                )
                : <p className="text-sm text-gray-600">{[...my.lines.map((l) => `${l.qty}× ${l.name}`), ...my.extras.map((x) => `${x.qty}× ${x.name}${x.option ? ` (${x.option})` : ''}`)].join(' · ')}</p>}
              {outros.length > 0 && <p className="text-xs text-gray-500">{t('Você paga também por: {nomes}', { nomes: peopleLine(outros) })}</p>}
              {my.adjust_cents !== 0 && <p className="text-xs text-gray-500">{t('Ajuste da organização: {valor} ({motivo})', { valor: formatBrlCents(my.adjust_cents), motivo: my.adjust_reason })}</p>}
              {my.split_cents > 0 && <p className="text-xs text-gray-500">{t('Sua parte nas despesas: {valor}', { valor: formatBrlCents(my.split_cents) })}</p>}
              {my.paid_cents > 0 && my.balance_cents > 0 && <p className="text-sm font-semibold text-amber-700">{t('Pago {pago} · falta {falta}', { pago: formatBrlCents(my.paid_cents), falta: formatBrlCents(my.balance_cents) })}</p>}
              {my.credit_cents > 0 && (
                <p className="text-sm font-semibold text-amber-700">
                  {t('Você pagou {valor} a mais.', { valor: formatBrlCents(my.credit_cents) })}{' '}
                  {settings.pricing?.refund === 'credit' ? t('A diferença fica como crédito neste torneio.') : t('A organização devolve a diferença.')}
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-gray-600">{torneio ? t('Escolha os extras. Eles somam à sua sacola.') : t('Escolha quem vai com você e os extras. O valor sai na hora.')}</p>
          )}
        </div>
        {my && <V2Badge tone={DUE_STATUS_TONES[my.status]}>{dueStatusLabel(my)}</V2Badge>}
      </div>

      {fechada && <p className="text-sm text-gray-600">{my.status === DUE_STATUS.WAIVED ? t('A organização dispensou o pagamento: {motivo}', { motivo: my.waived_reason }) : t('A organização cancelou esta participação: {motivo}', { motivo: my.cancelled_reason })}</p>}

      {editando && !fechada && (
        <div className="space-y-3">
          <DueSelection settings={settings} value={escolha} onChange={setEscolha} idPrefix="meu" onlyExtras={torneio} />
          {!torneio && <DuePeople settings={settings} lines={escolha.lines} value={pessoas} onChange={setPessoas} self={eu} sugestoes={sugestoes} />}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display text-lg font-bold text-ink">{t('Total: {valor}', { valor: formatBrlCents(total) })}</p>
            <div className="flex gap-2">
              {my && <V2Button type="button" size="sm" variant="ghost" onClick={() => { setEscolha(inicial); setPessoas(pessoasIniciais); setEditando(false); }}>{t('Cancelar')}</V2Button>}
              <V2Button type="button" size="sm" disabled={!temEscolha || acao.isPending} onClick={salvarEscolha}>{acao.isPending ? t('Salvando…') : torneio ? t('Salvar extras') : t('Salvar participação')}</V2Button>
            </div>
          </div>
        </div>
      )}
      {my && !editando && !fechada && !contasFechadas && (!torneio || temExtras) && (
        <V2Button type="button" size="sm" variant="secondary" onClick={() => setEditando(true)}>
          {torneio ? (my.extras.length ? t('Mudar os extras') : t('Escolher extras')) : t('Mudar quem vai')}
        </V2Button>
      )}

      {my && !editando && payload && (
        <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">
          {/* No celular o QR vem depois do copia e cola: ninguém lê o QR com a câmera do próprio aparelho. */}
          {qr
            ? <img src={qr} alt={t('QR Pix do evento')} className="order-2 mx-auto h-44 w-44 rounded-2xl bg-white p-2 shadow-sm sm:order-1" />
            : <span className="order-2 mx-auto flex h-44 w-44 items-center justify-center rounded-2xl bg-paper sm:order-1"><QrCode className="h-8 w-8 text-gray-500" aria-hidden="true" /></span>}
          <div className="order-1 space-y-2 text-sm sm:order-2">
            <p className="text-gray-700">{t('Pague pelo app do seu banco: copie o código "Pix copia e cola" ou leia o QR. O valor já vai preenchido.')}</p>
            <CopyCodeButton code={payload} label={t('Copiar o código Pix copia e cola')} successMessage={t('Código Pix copiado. Cole no app do banco.')} className="max-w-full truncate" />
            <p className="text-xs text-gray-500">{t('Recebedor: {nome}', { nome: settings.receiver_name || title })}</p>
          </div>
        </div>
      )}
      {my && !editando && my.balance_cents > 0 && linkPagamento && !fechada && (
        <div className="space-y-1">
          <a href={linkPagamento} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-white hover:opacity-90">
            <ExternalLink className="h-4 w-4" aria-hidden="true" />{settings.pay_link_label || t('Pagar pelo link')}
          </a>
          <p className="text-xs text-gray-500">{t('Pague {valor} no link da organização e depois toque em "Já paguei".', { valor: formatBrlCents(my.balance_cents) })}</p>
        </div>
      )}
      {my && !editando && my.balance_cents > 0 && !settings.pix_key && !linkPagamento && !fechada && (
        <p className="text-sm text-amber-700">{t('A organização ainda não cadastrou a chave Pix. Combine o pagamento com quem organiza.')}</p>
      )}
      {settings.instructions && my?.balance_cents > 0 && (
        <div className="rounded-2xl bg-paper px-4 py-3 text-sm text-gray-700">
          <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Instruções da organização')}</p>
          <p className="whitespace-pre-line">{settings.instructions}</p>
        </div>
      )}
      {settings.pay_by_ms && my?.balance_cents > 0 && (
        <p className={my.overdue ? 'text-sm font-semibold text-red-600' : 'text-xs text-gray-500'}>{t('Pagar até {data}', { data: dataHora(settings.pay_by_ms) })}{my.overdue ? ` · ${t('prazo vencido')}` : ''}</p>
      )}

      {my?.status === DUE_STATUS.DECLARED && (
        <p className="flex items-center gap-2 text-sm text-blue-700"><Clock className="h-4 w-4" aria-hidden="true" />{t('Você informou o pagamento em {data}. Falta a organização confirmar.', { data: dataHora(my.declared_ms) })}</p>
      )}
      {my?.has_proof && <V2Button type="button" size="sm" variant="ghost" onClick={() => abrirComprovanteDoEvento(alvo, my).catch((e) => toast.error(e.message))}>{t('Ver meu comprovante')}</V2Button>}

      {podeInformar && !editando && (
        <form className="space-y-2" onSubmit={informar}>
          <V2Textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} placeholder={t('Opcional: nome de quem pagou, se for diferente do seu, ou o horário.')} aria-label={t('Observação do pagamento')} />
          <ChargeProofField file={arquivo} onChange={setArquivo} id={`comprovante-evento-${alvo.id}`} />
          <V2Button type="submit" size="sm" disabled={enviando}><CheckCircle2 className="h-4 w-4" />{enviando ? t('Enviando…') : t('Já paguei')}</V2Button>
        </form>
      )}

      {my?.payments?.some((p) => !p.reverted_ms) && (
        <ul className="space-y-1 text-xs text-gray-600">
          {my.payments.filter((p) => !p.reverted_ms).map((p) => (
            <li key={p.id}>{p.kind === 'refund' ? `${t('Devolução')} · ` : ''}{t('{valor} em {data} · {forma}', { valor: formatBrlCents(p.amount_cents), data: dataHora(p.at_ms), forma: t(PAY_METHOD_LABELS[p.method] || p.method) })}</li>
          ))}
        </ul>
      )}
    </V2Surface>
  );
}
