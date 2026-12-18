import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { FileText } from 'lucide-react';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { t, tn, fmtData } from '@/core/i18n';
import {
  openPendingRegulationPdf, useFederationRegulationAction, useFederationRegulations,
} from '@/modules/tournament/hooks/useTournamentRegulation';
import { V2Badge, V2Button, V2ErrorState, V2Field, V2Skeleton, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import RegulationDocument from '../../tournament/regulation/RegulationDocument';

/**
 * REGULAMENTOS PARA APROVAR (docs/26 §28.3): no torneio chancelado, a equipe
 * de competições da federação aprova cada versão do regulamento, além da
 * organização. Mora na aba Chancelas; tudo pela `eventManage` (`reg_fed_*`).
 * Some quando não há nada esperando — a lista vazia não ocupa a aba.
 */
export default function FedRegulationApprovals({ federation }) {
  const q = useFederationRegulations(federation?.id);
  if (q.isError) return <V2ErrorState inline title={t('Não carregaram os regulamentos para aprovar')} onRetry={() => q.refetch()} />;
  if (!q.isSuccess) return <V2Skeleton lines={2} />;
  const itens = q.data.items || [];
  if (!itens.length) return null;
  return (
    <section className="space-y-3" aria-label={t('Regulamentos para aprovar')} data-dica="federacao-regulamentos">
      <h3 className="font-display text-lg font-bold text-ink">{tn(itens.length, '{n} regulamento para aprovar', '{n} regulamentos para aprovar')}</h3>
      <p className="text-sm text-gray-600">{t('Cada nova versão do regulamento de um torneio chancelado passa pela federação antes de ser publicada. Leia, aprove ou devolva com o que precisa mudar.')}</p>
      <ul className="space-y-3">{itens.map((it) => <Item key={it.id} item={it} federation={federation} />)}</ul>
    </section>
  );
}

function Item({ item, federation }) {
  const action = useFederationRegulationAction(federation.id);
  const [aberto, setAberto] = useState(false);
  const [devolvendo, setDevolvendo] = useState(false);
  const [nota, setNota] = useState('');
  const [abrindo, setAbrindo] = useState(false);
  const c = item.pending?.content || {};
  const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
  const aprovar = () => action.mutateAsync({ action: 'reg_fed_approve', id: item.id, sha256: item.pending.sha256 })
    .then((r) => toast.success(r?.published ? t('Regulamento publicado (versão {n}).', { n: r.published }) : t('Aprovação registrada. Falta a aprovação da organização do torneio.')))
    .catch(erro);
  const devolver = () => action.mutateAsync({ action: 'reg_fed_return', id: item.id, note: nota })
    .then(() => { toast.success(t('Regulamento devolvido com o seu pedido.')); setDevolvendo(false); setNota(''); })
    .catch(erro);
  const abrirPdf = () => { setAbrindo(true); openPendingRegulationPdf(federation.id, item.id).catch(erro).finally(() => setAbrindo(false)); };
  return (
    <li>
      <V2Surface className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <Link to={`/torneios/${item.id}`} className="font-bold text-ink underline-offset-2 hover:underline">{item.name}</Link>
            <p className="text-xs text-gray-500">
              {item.current_version ? t('Nova versão (em vigor: {n}).', { n: item.current_version }) : t('Primeira versão.')}
              {' '}{t('Enviado em {data}.', { data: fmtData(item.pending.at_ms, { dateStyle: 'short', timeStyle: 'short' }) })}
            </p>
            {item.pending.reason && <p className="text-sm text-ink">{t('Motivo: {motivo}', { motivo: item.pending.reason })}</p>}
          </div>
          <V2Badge tone={item.organizer_done ? 'green' : 'amber'}>{item.organizer_done ? t('A organização já aprovou') : t('Falta a organização')}</V2Badge>
        </div>
        <p className="break-all font-mono text-xs text-gray-500">SHA-256 {item.pending.sha256}</p>
        <div className="flex flex-wrap gap-2">
          {c.text || c.sections
            ? <V2Button type="button" size="sm" variant="secondary" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>{aberto ? t('Fechar o texto') : t('Ler o regulamento')}</V2Button>
            : <V2Button type="button" size="sm" variant="secondary" disabled={abrindo} onClick={abrirPdf}><FileText className="h-4 w-4" />{t('Abrir o PDF')}</V2Button>}
          {!item.federation_done && <V2Button type="button" size="sm" disabled={action.isPending} onClick={aprovar}>{t('Aprovar pela federação')}</V2Button>}
          {!item.federation_done && <V2Button type="button" size="sm" variant="ghost" onClick={() => setDevolvendo((v) => !v)}>{t('Devolver')}</V2Button>}
          {item.federation_done && <V2Badge tone="green">{t('A federação já aprovou')}</V2Badge>}
        </div>
        {devolvendo && (
          <div className="space-y-2">
            <V2Field label={t('O que precisa mudar')} htmlFor={`fed-reg-nota-${item.id}`}>
              <V2Textarea id={`fed-reg-nota-${item.id}`} rows={3} maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} />
            </V2Field>
            <V2Button type="button" size="sm" disabled={action.isPending || nota.trim().length < 3} onClick={devolver}>{t('Devolver à organização')}</V2Button>
          </div>
        )}
        {aberto && (
          <div className="max-h-[70vh] overflow-y-auto rounded-2xl border border-gray-100 p-4">
            {c.sections
              ? <RegulationDocument title={c.title} subtitle={c.subtitle} sections={c.sections} idPrefix={`fed-reg-${item.id}`} />
              : <MarkdownContent>{c.text}</MarkdownContent>}
          </div>
        )}
      </V2Surface>
    </li>
  );
}
