/**
 * PARCEIROS E CONTRATOS do evento (docs/65 §5), em "Gerir evento" → Parceiros:
 * patrocinadores, apoiadores, mídia, fornecedores, prestadores e locações. As
 * parcelas pagas entram sozinhas nas contas do evento (o servidor as junta ao
 * livro); a que falta aparece prevista. Só quem organiza vê.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Award, FileText, Handshake, Pencil, Plus } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useEventPartners, useEventPartnersAction } from '@/modules/events/hooks/useEventPartners';
import { useEventTeam } from '@/modules/events/hooks/useEventTeam';
import {
  PARTNER_MONEY_LABELS, PARTNER_PUBLIC_TYPES, PARTNER_STATUS, PARTNER_STATUS_LABELS, PARTNER_TYPES, PARTNER_TYPE_LABELS, partnerState,
} from '@/modules/events/domain/partners';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Badge, V2Button, V2ErrorState, V2Select, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import PartnerDialog from './PartnerDialog';
import SponsorReportDialog from './SponsorReportDialog';
import TiersDialog from './TiersDialog';
import { useToolText } from '@/v2/components/events/toolKind';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dia = (iso) => fmtData(`${iso}T12:00:00`, { day: '2-digit', month: '2-digit', year: 'numeric' });
const TOM = { talking: 'neutral', proposal: 'blue', closed: 'green', delivered: 'green', finished: 'neutral', declined: 'red' };

export default function EventPartnersPanel({ alvo, title = '', financeOn = false, onGo }) {
  const tt = useToolText();
  const { user } = useAuth();
  const q = useEventPartners(alvo);
  const acao = useEventPartnersAction(alvo);
  // A equipe só serve para escolher o responsável: sem ela, sobra "Você".
  const equipe = useEventTeam(alvo);
  const [filtro, setFiltro] = useState({ type: '', status: '' });
  const [aberto, setAberto] = useState(null); // null | 'novo' | parceiro
  const [relatorio, setRelatorio] = useState(null);
  const [cotas, setCotas] = useState(false);
  const hoje = hojeISO();

  const responsaveis = useMemo(() => {
    const lista = [{ uid: user?.uid, name: t('Você') }];
    (equipe.data?.team || []).forEach((m) => {
      if (m.uid && m.status === 'active' && m.uid !== user?.uid) lista.push({ uid: m.uid, name: m.name });
    });
    return lista.filter((r) => r.uid);
  }, [equipe.data, user?.uid]);

  if (q.isLoading) return <V2Skeleton className="h-48 rounded-4xl" />;
  if (q.isError) {
    return <V2Surface><V2ErrorState title={t('Não foi possível abrir os parceiros')} description={t('A conexão falhou. Nada foi perdido.')} onRetry={() => q.refetch()} /></V2Surface>;
  }
  const { partners = [], summary: s = {}, accounts_closed: fechadas, tiers = [] } = q.data || {};
  const visiveis = partners.filter((p) => (!filtro.type || p.type === filtro.type) && (!filtro.status || p.status === filtro.status));

  const pagar = (p, x) => acao.mutate({ action: 'partner_pay', partner_id: p.id, installment_id: x.id, ...(x.paid_at ? { undo: true } : {}) }, {
    onSuccess: () => toast.success(x.paid_at ? t('Pagamento desfeito.') : t('Parcela marcada como paga hoje.')),
    onError: erro,
  });
  const entregar = (p, c) => acao.mutate({ action: 'partner_counterpart', partner_id: p.id, counterpart_id: c.id, ...(c.done_at ? { undo: true } : {}) }, { onError: erro });

  return (
    <div className="space-y-4" data-dica="evento-parceiros">
      <V2Surface className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><Handshake className="h-5 w-5 text-gray-500" aria-hidden="true" /> {t('Parceiros e contratos')}</h2>
            <p className="text-sm text-gray-500">{tt('Patrocínio, apoio, mídia, fornecedores, serviços e locações do evento. Só quem organiza vê.')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <V2Button type="button" variant="secondary" data-dica="evento-parceiros-cotas" onClick={() => setCotas(true)}>
              <Award className="h-4 w-4" aria-hidden="true" /> {tiers.length ? t('Cotas ({n})', { n: tiers.length }) : t('Cotas')}
            </V2Button>
            <V2Button type="button" onClick={() => setAberto('novo')}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Novo parceiro')}</V2Button>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Numero rotulo={t('recebido de parceiros')} valor={formatBrlCents(s.received_cents || 0)} />
          <Numero rotulo={t('a receber')} valor={formatBrlCents(s.to_receive_cents || 0)} />
          <Numero rotulo={t('pago a parceiros')} valor={formatBrlCents(s.paid_cents || 0)} />
          <Numero rotulo={t('a pagar')} valor={formatBrlCents(s.to_pay_cents || 0)} />
          {s.in_kind_cents > 0 && <Numero rotulo={t('em permutas (estimado)')} valor={formatBrlCents(s.in_kind_cents)} />}
          {s.overdue_installments > 0 && <Numero rotulo={t('parcelas atrasadas')} valor={s.overdue_installments} alerta />}
          {s.late_counterparts > 0 && <Numero rotulo={t('contrapartidas atrasadas')} valor={s.late_counterparts} alerta />}
        </dl>
        {fechadas && <p className="text-sm text-amber-800">{tt('As contas do evento estão fechadas: valores e pagamentos dos parceiros não mudam até reabrir.')}</p>}
        {financeOn ? (
          <button type="button" className="text-sm font-semibold text-ink underline underline-offset-2" onClick={() => onGo?.('financeiro')}>{tt('Ver as parcelas nas contas do evento')}</button>
        ) : (
          <p className="text-xs text-gray-500">{tt('Com o Financeiro do evento ligado, as parcelas aparecem também nas contas e na prestação de contas.')}</p>
        )}
      </V2Surface>

      {partners.length > 0 && (
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-sm text-gray-600">
            {t('Tipo')}
            <V2Select value={filtro.type} onChange={(e) => setFiltro((f) => ({ ...f, type: e.target.value }))}>
              <option value="">{t('Todos')}</option>
              {PARTNER_TYPES.map((x) => <option key={x} value={x}>{tt(PARTNER_TYPE_LABELS[x])}</option>)}
            </V2Select>
          </label>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            {t('Situação')}
            <V2Select value={filtro.status} onChange={(e) => setFiltro((f) => ({ ...f, status: e.target.value }))}>
              <option value="">{t('Todas')}</option>
              {PARTNER_STATUS.map((x) => <option key={x} value={x}>{tt(PARTNER_STATUS_LABELS[x])}</option>)}
            </V2Select>
          </label>
        </div>
      )}

      {partners.length === 0 ? (
        <V2Surface><p className="text-sm text-gray-500">{tt('Nenhum parceiro cadastrado ainda. Comece pelos patrocinadores ou pelo que o evento precisa contratar (quadra, bolas, arbitragem, fotografia).')}</p>
          <p className="mt-1 text-sm text-gray-500">{t('Para mostrar um patrocinador com logo, banner e imagem do telão, toque em Novo parceiro.')}</p></V2Surface>
      ) : visiveis.length === 0 ? (
        <p className="text-sm text-gray-500">{t('Nenhum parceiro com estes filtros.')}</p>
      ) : (
        <ul className="grid gap-4 lg:grid-cols-2">
          {visiveis.map((p) => {
            const st = partnerState(p, hoje);
            return (
              <li key={p.id}>
                <V2Surface className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="truncate font-bold text-ink">{p.name}</h3>
                      <p className="text-xs text-gray-500">
                        {tt(PARTNER_TYPE_LABELS[p.type])}{p.tier ? ` · ${p.tier}` : ''}{p.segment ? ` · ${p.segment}` : ''} · {tt(PARTNER_MONEY_LABELS[p.money])}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {p.show_public && <V2Badge tone="cyan">{t('Na página')}</V2Badge>}
                      <V2Badge tone={TOM[p.status]}>{tt(PARTNER_STATUS_LABELS[p.status])}</V2Badge>
                      <V2Button type="button" variant="ghost" size="sm" aria-label={t('Editar {nome}', { nome: p.name })} onClick={() => setAberto(p)}><Pencil className="h-4 w-4" aria-hidden="true" /></V2Button>
                    </div>
                  </div>
                  {(p.contact?.person || p.contact?.phone || p.contact?.email) && (
                    <p className="text-sm text-gray-600">{[p.contact.person, p.contact.phone, p.contact.email].filter(Boolean).join(' · ')}</p>
                  )}
                  {p.responsible_name && <p className="text-xs text-gray-500">{t('Responsável: {nome}', { nome: p.responsible_name })}</p>}
                  {PARTNER_PUBLIC_TYPES.includes(p.type) && (
                    <button type="button" className="text-sm font-semibold text-ink underline underline-offset-2" onClick={() => setAberto(p)}>
                      {p.logo_url || p.banner_url || p.screen_url ? t('Logo, banner e imagem do telão') : t('Pôr logo, banner e imagem do telão')}
                    </button>
                  )}
                  {p.money === 'in_kind' && p.in_kind_cents > 0 && <p className="text-sm text-gray-600">{t('Permuta estimada em {valor}', { valor: formatBrlCents(p.in_kind_cents) })}</p>}

                  {p.installments?.length > 0 && (
                    <div>
                      <p className="mb-1 text-xs font-semibold text-gray-600">
                        {t('{pago} de {total}', { pago: formatBrlCents(st.paid_cents), total: formatBrlCents(st.total_cents) })}
                        {st.overdue.length > 0 && <span className="ml-2 text-red-700">{t('{n} atrasada(s)', { n: st.overdue.length })}</span>}
                      </p>
                      <ul className="divide-y divide-gray-100">
                        {p.installments.map((x) => (
                          <li key={x.id} className="flex items-center justify-between gap-2 py-1 text-sm">
                            <span className={st.overdue.includes(x.id) ? 'text-red-700' : 'text-gray-700'}>
                              {dia(x.due)} · {formatBrlCents(x.amount_cents)}
                              {x.paid_at && <span className="ml-1 text-green-700">{t('· paga em {data}', { data: dia(x.paid_at) })}</span>}
                            </span>
                            {!fechadas && (
                              <V2Button type="button" size="sm" variant={x.paid_at ? 'ghost' : 'secondary'} disabled={acao.isPending} onClick={() => pagar(p, x)}>
                                {x.paid_at ? t('Desfazer') : p.money === 'pay' ? t('Paguei') : t('Recebi')}
                              </V2Button>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {p.counterparts?.length > 0 && (
                    <fieldset>
                      <legend className="mb-1 text-xs font-semibold text-gray-600">{t('Contrapartidas ({feitas} de {total})', { feitas: st.counterparts_done, total: st.counterparts_total })}</legend>
                      <ul>
                        {p.counterparts.map((c) => (
                          <li key={c.id}>
                            <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                              <input type="checkbox" className="h-4 w-4 accent-ink" checked={Boolean(c.done_at)} disabled={acao.isPending} onChange={() => entregar(p, c)} />
                              <span className={c.done_at ? 'text-gray-500 line-through' : st.counterparts_late.includes(c.id) ? 'text-red-700' : 'text-gray-700'}>
                                {c.text}{c.due ? ` · ${t('até {data}', { data: dia(c.due) })}` : ''}
                              </span>
                            </label>
                          </li>
                        ))}
                      </ul>
                    </fieldset>
                  )}
                  {p.notes && <p className="whitespace-pre-line text-xs text-gray-500">{p.notes}</p>}
                  {PARTNER_PUBLIC_TYPES.includes(p.type) && p.status !== 'declined' && (
                    <V2Button type="button" size="sm" variant="secondary" onClick={() => setRelatorio(p)}>
                      <FileText className="h-4 w-4" aria-hidden="true" /> {t('Relatório ao patrocinador')}
                    </V2Button>
                  )}
                </V2Surface>
              </li>
            );
          })}
        </ul>
      )}

      {aberto && (
        <PartnerDialog
          parceiro={aberto === 'novo' ? null : aberto}
          responsaveis={responsaveis}
          acao={acao}
          fechadas={fechadas}
          tournamentId={q.data?.tournament_id || null}
          tiers={tiers}
          segmentos={[...new Set(partners.map((p) => p.segment).filter(Boolean))]}
          onClose={() => setAberto(null)}
        />
      )}
      {relatorio && <SponsorReportDialog alvo={alvo} partner={relatorio} title={title} hoje={hoje} onClose={() => setRelatorio(null)} />}
      {cotas && <TiersDialog tiers={tiers} partners={partners} acao={acao} onClose={() => setCotas(false)} />}
    </div>
  );
}

function Numero({ rotulo, valor, alerta = false }) {
  return (
    <div>
      <dt className="text-xs text-gray-500">{rotulo}</dt>
      <dd className={`font-display text-xl font-black ${alerta ? 'text-red-700' : 'text-ink'}`}>{valor}</dd>
    </div>
  );
}
