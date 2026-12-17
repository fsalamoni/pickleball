/**
 * A MINHA PARTICIPAÇÃO no financeiro do evento (docs/59 §6): escolho quem vai
 * (categorias) e os extras, vejo o total, pago pelo Pix com o valor certo e
 * informo "Já paguei" com o comprovante. Nunca me marco como pago: quem
 * confirma é a organização.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { CheckCircle2, Clock, ExternalLink, Plus, X } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useEventFinanceAction } from '@/modules/events/hooks/useEventFinance';
import { checkProof, discardProofUpload, uploadProof } from '@/modules/events/services/eventFinanceService';
import { robotSenderIssues } from '@/modules/events/domain/proofRobot';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import {
  DUE_STATUS, DUE_STATUS_TONES, PROOFS_MAX, DUE_STATUS_LABELS, PAY_METHOD_LABELS, duePixPayload, payWindow, dueStatusLabel, newFinanceId, peoplePayload, suggestPeople, suggestSelection,
} from '@/modules/events/domain/finance';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2Field, V2Input, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { ChargeProofField } from '@/v2/components/federations/ChargeProof';
import { t, fmtData } from '@/core/i18n';
import DueSelection, { selectionPayload, selectionState, selectionTotal } from './DueSelection';
import { abrirComprovanteDoEvento } from './dueProof';
import DueProofs from './DueProofs';
import DuePeople, { peopleLine } from './DuePeople';
import BagLines from '@/v2/components/tournament/bag/BagLines';
import { coveredRegs } from '@/modules/tournament/domain/bag';
import PixPayBox from './PixPayBox';
import { ProofRobotNote } from './ProofRobot';
import { safeHttpUrl } from '@/core/domain/externalUrl';

const extrasCents = (xs) => (xs || []).reduce((s, x) => s + (Number(x.qty) || 0) * (Number(x.price_cents) || 0), 0);
const reais = (c) => (c > 0 ? (c / 100).toFixed(2).replace('.', ',') : '');
const novaLinha = (c = 0) => ({ key: newFinanceId('cp'), file: null, valor: reais(c) });
const dataHora =(ms) => (ms ? fmtData(new Date(ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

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
  // Um ou mais comprovantes, cada um com o valor pago (docs/64 §8).
  const [linhas, setLinhas] = useState(() => [novaLinha()]);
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
  // Quais inscrições da sacola já estão pagas — a MESMA régua do servidor (docs/64 §4).
  const cobertas = useMemo(() => (torneio && my ? coveredRegs(my, my.paid_cents) : null), [torneio, my]);
  // No torneio o total é a sacola (as inscrições) + os extras escolhidos agora.
  const total = torneio ? (my?.amount_cents || 0) - extrasCents(my?.extras) + selectionTotal(settings, { lines: {}, extras: escolha.extras }) : selectionTotal(settings, escolha);
  const temEscolha = torneio || selectionPayload(escolha).lines.length > 0;
  const temExtras = (settings.extras || []).length > 0;
  const fechada = my && (my.status === DUE_STATUS.WAIVED || my.status === DUE_STATUS.CANCELLED);
  // O que falta pagar e ainda não tem comprovante a verificar (docs/64 §8).
  const semComprovante = my ? Math.max(0, (my.balance_cents || 0) - (my.proof_pending_cents || 0)) : 0;
  const obrigatorio = settings.proof_mode === 'required';
  // O prazo no torneio (docs/64 §9): no último dia, o aviso; depois dele, só a organização registra.
  const janela = torneio ? (settings.pay_window || payWindow(settings.pay_by_ms, Date.now())) : 'none';
  const podeInformar = my && [DUE_STATUS.OPEN, DUE_STATUS.PARTIAL, DUE_STATUS.DECLARED].includes(my.status) && semComprovante > 0
    && (my.proofs || []).length < PROOFS_MAX && janela !== 'closed';
  const vagas = my ? PROOFS_MAX - (my.proofs || []).length : 0;
  const mudarLinha = (key, patch) => setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const robo = useFeatureFlag(FEATURE_FLAG.PAYMENT_PROOF_CHECK);
  async function conferirArquivo(key, file, valorCents) {
    // Só vale para a linha que ainda tem ESTE arquivo (a pessoa pode ter trocado no meio).
    const naMesma = (patch) => setLinhas((ls) => ls.map((l) => (l.key === key && l.file === file ? { ...l, ...patch } : l)));
    mudarLinha(key, { robo: { checking: true } });
    let up = null;
    try {
      up = await uploadProof(user?.uid, file);
      naMesma({ up });
      const check = await checkProof(alvo, up.path, valorCents);
      naMesma({ robo: { check } });
    } catch {
      // Sem leitura (rede, limite): segue como sempre, a organização confere.
      naMesma({ robo: null });
    }
  }
  function trocarArquivo(key) {
    const l = linhas.find((x) => x.key === key);
    if (l?.up) discardProofUpload(l.up.path);
    mudarLinha(key, { file: null, up: null, robo: null });
  }
  const escolherArquivo = (key, file) => {
    const atual = linhas.find((x) => x.key === key);
    if (atual?.up) discardProofUpload(atual.up.path);
    // O primeiro arquivo já sugere o valor que falta; a pessoa corrige se pagou em partes.
    const resto = semComprovante - linhas.reduce((s2, l) => s2 + (l.key !== key && parseBrlCents(l.valor) > 0 ? parseBrlCents(l.valor) : 0), 0);
    const valor = atual?.valor || (file ? reais(resto) : '');
    setLinhas((ls) => ls.map((l) => (l.key === key ? { ...l, file, valor, up: null, robo: null } : l)));
    if (robo && file) conferirArquivo(key, file, parseBrlCents(valor));
  };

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
    const comArquivo = linhas.filter((l) => l.file);
    if (obrigatorio && !comArquivo.length) { toast.error(t('A organização pede o comprovante do pagamento. Anexe o arquivo.')); return; }
    if (comArquivo.some((l) => !(parseBrlCents(l.valor) > 0))) { toast.error(t('Diga o valor de cada comprovante.')); return; }
    if (comArquivo.some((l) => l.robo?.checking)) { toast.error(t('Espere a conferência do comprovante terminar.')); return; }
    if (comArquivo.some((l) => l.robo?.check && !l.robo.accepted && robotSenderIssues(l.robo.check, parseBrlCents(l.valor)).length)) {
      toast.error(t('Veja o aviso do comprovante: troque o arquivo ou toque em "Enviar assim mesmo".'));
      return;
    }
    setEnviando(true);
    try {
      const proofs = [];
      for (const l of comArquivo) {
        const up = l.up || await uploadProof(user?.uid, l.file);
        proofs.push({ ...up, amount_cents: parseBrlCents(l.valor) });
      }
      await acao.mutateAsync({ action: 'declare', note: nota, proofs });
      setLinhas([novaLinha()]);
      setNota('');
      toast.success(proofs.length
        ? (torneio ? t('Comprovante enviado. Sua inscrição fica confirmada enquanto a organização confere.') : t('Comprovante enviado. A organização confere e confirma.'))
        : t('Pagamento informado. A organização confere e confirma.'));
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
              {torneio
                ? (
                  <>
                    <BagLines lines={my.lines} covered={cobertas} />
                    {my.lines.length > 1 && (
                      <p className="text-xs text-gray-500">
                        {settings.pricing?.mode === 'count' ? `${t('Suas inscrições contam uma a uma, na ordem em que foram feitas (também as de dupla), e a posição dá o valor de cada uma.')} ` : ''}
                        {t('Cada pagamento cobre primeiro as inscrições mais antigas.')}
                      </p>
                    )}
                    {my.extras.length > 0 && <p className="text-sm text-gray-600">{t('Extras: {itens}', { itens: my.extras.map((x) => `${x.qty}× ${x.name}${x.option ? ` (${x.option})` : ''}`).join(' · ') })}</p>}
                  </>
                )
                : <p className="text-sm text-gray-600">{[...my.lines.map((l) => `${l.qty}× ${l.name}`), ...my.extras.map((x) => `${x.qty}× ${x.name}${x.option ? ` (${x.option})` : ''}`)].join(' · ')}</p>}
              {outros.length > 0 && <p className="text-xs text-gray-500">{t('Você paga também por: {nomes}', { nomes: peopleLine(outros) })}</p>}
              {my.adjust_cents !== 0 && <p className="text-xs text-gray-500">{t('Ajuste da organização: {valor} ({motivo})', { valor: formatBrlCents(my.adjust_cents), motivo: my.adjust_reason })}</p>}
              {my.split_cents > 0 && <p className="text-xs text-gray-500">{t('Sua parte nas despesas: {valor}', { valor: formatBrlCents(my.split_cents) })}</p>}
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

      {my && !editando && !fechada && (
        <dl className="grid grid-cols-3 gap-3 rounded-2xl bg-ink p-4 text-white">
          <div className="min-w-0">
            <dt className="text-2xs font-bold uppercase tracking-widest text-white/70">{t('Total')}</dt>
            <dd className="font-display text-base font-bold">{formatBrlCents(my.amount_cents)}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-2xs font-bold uppercase tracking-widest text-white/70">{t('Pago')}</dt>
            <dd className="font-display text-base font-bold">{formatBrlCents(Math.max(0, my.paid_cents || 0))}</dd>
          </div>
          <div className="min-w-0 text-right">
            <dt className="text-2xs font-bold uppercase tracking-widest text-white/70">{t('Falta pagar')}</dt>
            <dd className="font-display text-2xl font-bold text-acid">{formatBrlCents(Math.max(0, my.balance_cents || 0))}</dd>
          </div>
        </dl>
      )}

      {my && !editando && !fechada && semComprovante > 0 && janela === 'last_day' && (
        <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">
          {t('Hoje é o último dia para pagar: o prazo termina às {hora}. Depois, só a organização registra o pagamento.', { hora: fmtData(new Date(settings.pay_by_ms), { hour: '2-digit', minute: '2-digit' }) })}
        </p>
      )}
      {my && !editando && !fechada && semComprovante > 0 && janela === 'closed' && (
        <p role="status" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {t('O prazo para pagar terminou em {data}. Agora só a organização registra o pagamento: fale com ela para combinar.', { data: dataHora(settings.pay_by_ms) })}
        </p>
      )}

      {my && !editando && !fechada && my.balance_cents > 0 && (
        <section className="space-y-3" aria-labelledby={`como-pagar-${alvo.id}`}>
          <h3 id={`como-pagar-${alvo.id}`} className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Como pagar')}</h3>
          <PixPayBox payload={payload} qrImageUrl={settings.pix_qr_url} amountCents={my.balance_cents} receiver={settings.receiver_name || title} idPrefix={`pix-${alvo.id}`} />
          {linkPagamento && (
            <div className="space-y-1">
              <a href={linkPagamento} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ink px-4 text-sm font-semibold text-ink hover:bg-paper">
                <ExternalLink className="h-4 w-4" aria-hidden="true" />{settings.pay_link_label || t('Pagar pelo link')}
              </a>
              <p className="text-xs text-gray-500">{t('Pague {valor} no link da organização e depois toque em "Já paguei".', { valor: formatBrlCents(my.balance_cents) })}</p>
            </div>
          )}
          {!payload && !settings.pix_qr_url && !linkPagamento && (
            <p className="text-sm text-amber-700">{t('A organização ainda não cadastrou a chave Pix. Combine o pagamento com quem organiza.')}</p>
          )}
          {settings.instructions && (
            <div className="rounded-2xl bg-paper px-4 py-3 text-sm text-gray-700">
              <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Instruções da organização')}</p>
              <p className="whitespace-pre-line">{settings.instructions}</p>
            </div>
          )}
          {settings.pay_by_ms && (
            <p className={my.overdue ? 'text-sm font-semibold text-red-600' : 'text-xs text-gray-500'}>{t('Pagar até {data}', { data: dataHora(settings.pay_by_ms) })}{my.overdue ? ` · ${t('prazo vencido')}` : ''}</p>
          )}
        </section>
      )}

      {my?.status === DUE_STATUS.DECLARED && (
        <p className="flex items-center gap-2 text-sm text-blue-700"><Clock className="h-4 w-4" aria-hidden="true" />{t('Você informou o pagamento em {data}. Falta a organização confirmar.', { data: dataHora(my.declared_ms) })}</p>
      )}
      {torneio && my?.proof_pending_cents > 0 && (
        <p className="text-sm text-blue-700">{t('Comprovante a verificar: {valor}. Sua inscrição já vale; a organização confere e registra o pagamento.', { valor: formatBrlCents(my.proof_pending_cents) })}</p>
      )}
      {my?.has_proof && <V2Button type="button" size="sm" variant="ghost" onClick={() => abrirComprovanteDoEvento(alvo, my).catch((e) => toast.error(e.message))}>{t('Ver meu comprovante')}</V2Button>}
      {my && <DueProofs alvo={alvo} due={my} mode="owner" />}

      {podeInformar && !editando && (
        <form className="space-y-3" onSubmit={informar} aria-labelledby={`ja-paguei-${alvo.id}`}>
          <h3 id={`ja-paguei-${alvo.id}`} className="text-2xs font-bold uppercase tracking-widest text-gray-500">{t('Já pagou? Envie o comprovante')}</h3>
          {obrigatorio && <p className="text-xs text-gray-600">{t('A organização pede o comprovante de cada pagamento.')}</p>}
          {linhas.map((l, i) => (
            <div key={l.key} className="grid gap-2 rounded-2xl bg-paper p-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
              <ChargeProofField
                file={l.file}
                onChange={(f) => escolherArquivo(l.key, f)}
                id={`comprovante-${alvo.id}-${l.key}`}
                label={linhas.length > 1 ? t('Comprovante {n}', { n: i + 1 }) : obrigatorio ? t('Comprovante (obrigatório)') : t('Comprovante (opcional)')}
              />
              <V2Field label={t('Valor pago (R$)')} htmlFor={`valor-${alvo.id}-${l.key}`}>
                <V2Input id={`valor-${alvo.id}-${l.key}`} inputMode="decimal" value={l.valor} onChange={(e) => mudarLinha(l.key, { valor: e.target.value })} placeholder={reais(semComprovante)} />
              </V2Field>
              {linhas.length > 1 && (
                <V2Button type="button" size="sm" variant="ghost" aria-label={t('Tirar o comprovante {n}', { n: i + 1 })} onClick={() => { if (l.up) discardProofUpload(l.up.path); setLinhas((ls) => ls.filter((x) => x.key !== l.key)); }}><X className="h-4 w-4" aria-hidden="true" /></V2Button>
              )}
              {robo && l.robo && (
                <div className="sm:col-span-3">
                  <ProofRobotNote
                    state={l.robo}
                    typedCents={parseBrlCents(l.valor)}
                    onReplace={() => trocarArquivo(l.key)}
                    onAccept={() => mudarLinha(l.key, { robo: { ...l.robo, accepted: true } })}
                    onUseAmount={(c) => mudarLinha(l.key, { valor: reais(c) })}
                  />
                </div>
              )}
            </div>
          ))}
          {linhas.length < vagas && (
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setLinhas((ls) => [...ls, novaLinha()])}><Plus className="h-4 w-4" aria-hidden="true" />{t('Adicionar outro comprovante')}</V2Button>
          )}
          <V2Textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} placeholder={t('Opcional: nome de quem pagou, se for diferente do seu, ou o horário.')} aria-label={t('Observação do pagamento')} />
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
