import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, ExternalLink, FileText, Printer } from 'lucide-react';
import { fmtData, t, tk } from '@/core/i18n';
import { useTournamentRegulationPublic } from '@/modules/tournament/hooks/useTournamentRegulation';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { V2Badge, V2Button, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import RegulationDocument from './RegulationDocument';

const MUDANCA = { changed: tk('mudou'), added: tk('entrou'), removed: tk('saiu') };
const quando = (ms) => fmtData(ms, { dateStyle: 'short', timeStyle: 'short' });

/**
 * O regulamento PUBLICADO, para quem joga e para quem só acompanha (docs/26
 * §28.2): a versão em vigor, as erratas, o código de integridade, a cópia
 * oficial, o histórico e as versões anteriores. O mesmo no app (aba
 * Regulamento) e na página pública `/p/:id`, sem conta. Nada aqui grava.
 */
export default function TournamentRegulationPublic({ tournamentId }) {
  const [versao, setVersao] = useState(null);
  const q = useTournamentRegulationPublic(tournamentId, versao);
  const r = q.data;

  if (q.isLoading) return <V2Skeleton className="h-64 w-full" />;
  if (q.isError) return <V2ErrorState onRetry={q.refetch} title={t('Não foi possível carregar o regulamento.')} />;
  if (!r || !r.found) {
    return (
      <V2Surface className="p-5 text-sm text-gray-600">
        {t('O regulamento deste torneio não está disponível agora.')}
      </V2Surface>
    );
  }

  const emVigor = r.version === r.current_version;
  const secoes = r.content?.sections || [];
  const imprimivel = r.origin === 'generated' ? secoes.length > 0 : r.origin === 'external_text';

  function imprimir() {
    document.body.classList.add('imprimindo-cartao');
    const fim = () => { document.body.classList.remove('imprimindo-cartao'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    requestAnimationFrame(() => { window.print(); setTimeout(fim, 2000); });
  }

  const corpo = r.origin === 'generated'
    ? <RegulationDocument title={r.content.title} subtitle={r.content.subtitle} sections={secoes} idPrefix="reg-pub" />
    : r.origin === 'external_text'
      ? <MarkdownContent>{r.content.text}</MarkdownContent>
      : (
        <p className="text-sm text-gray-600">
          {t('O regulamento deste torneio é um arquivo PDF.')}
        </p>
      );

  return (
    <div className="space-y-4">
      <V2Surface className="space-y-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-sm font-bold text-ink">{t('Versão {n}', { n: r.version })}</h2>
          {emVigor ? <V2Badge tone="green">{t('Em vigor')}</V2Badge> : <V2Badge tone="amber">{t('Versão anterior')}</V2Badge>}
          <span className="text-xs text-gray-500">{t('Publicada em {data}', { data: quando(r.published_ms) })}</span>
        </div>
        {!emVigor && (
          <p className="flex flex-wrap items-center gap-2 text-sm text-amber-900">
            {t('Esta não é a versão que vale hoje.')}
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setVersao(null)}>{t('Ver a versão em vigor')}</V2Button>
          </p>
        )}
        {r.reason && <p className="text-sm text-ink">{t('O que mudou: {motivo}', { motivo: r.reason })}</p>}
        <div className="space-y-1">
          <p className="text-xs text-gray-500">{t('Código de integridade (SHA-256): confere que este é o texto aprovado.')}</p>
          <p className="break-all font-mono text-xs text-ink">{r.sha256}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {r.file?.url && (
            <a href={r.file.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-xl bg-ink px-3 py-2 text-sm font-semibold text-white">
              <FileText className="h-4 w-4" aria-hidden="true" /> {t('Abrir o PDF')}
            </a>
          )}
          {imprimivel && (
            <V2Button type="button" variant="ghost" size="sm" onClick={imprimir}>
              <Printer className="h-4 w-4" aria-hidden="true" /> {t('Imprimir ou salvar em PDF')}
            </V2Button>
          )}
          {r.url && (
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 self-center text-xs font-semibold text-ink underline">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> {t('Cópia oficial (JSON)')}
            </a>
          )}
        </div>
        {r.file?.sha256 && <p className="break-all font-mono text-xs text-gray-500">{t('SHA-256 do PDF: {codigo}', { codigo: r.file.sha256 })}</p>}
      </V2Surface>

      {r.errata.length > 0 && (
        <V2Surface className="space-y-2 border-amber-200 bg-amber-50 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" /> {t('Erratas desta versão')}
          </h3>
          <ul className="space-y-2">
            {r.errata.map((e) => (
              <li key={`${e.at_ms}-${e.text}`} className="text-sm text-amber-900">
                <p className="font-semibold">{e.text}</p>
                <p className="text-xs">{quando(e.at_ms)} · {t('Motivo: {motivo}', { motivo: e.reason })}</p>
              </li>
            ))}
          </ul>
        </V2Surface>
      )}

      <V2Surface className="p-4 sm:p-6">{corpo}</V2Surface>

      {r.history.length > 1 && (
        <V2Surface className="space-y-3 p-4 sm:p-5">
          <h3 className="text-sm font-bold text-ink">{t('Histórico de versões')}</h3>
          <ol className="space-y-3">
            {r.history.map((h) => (
              <li key={h.version} className="space-y-1 rounded-2xl border border-gray-200 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-ink">{t('Versão {n}', { n: h.version })}</span>
                  {h.version === r.current_version && <V2Badge tone="green">{t('Em vigor')}</V2Badge>}
                  <span className="text-xs text-gray-500">{quando(h.published_ms)}</span>
                  {h.version !== r.version && (
                    <V2Button type="button" size="sm" variant="ghost" onClick={() => setVersao(h.version === r.current_version ? null : h.version)}>
                      {t('Ver esta versão')}
                    </V2Button>
                  )}
                </div>
                {h.reason && <p className="text-xs text-ink">{t('Motivo: {motivo}', { motivo: h.reason })}</p>}
                {h.changes.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-gray-600">
                    {h.changes.map((c) => <li key={c.id}>{c.title} — {t(MUDANCA[c.kind] || MUDANCA.changed)}</li>)}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </V2Surface>
      )}

      {/* A folha impressa: fora da tela, visível SÓ no `@media print`, sempre no claro. */}
      {imprimivel && typeof document !== 'undefined' && createPortal(
        <div className="cartao-folha-raiz recibo-folha tema-claro hidden" aria-hidden="true">
          {r.origin === 'generated'
            ? <RegulationDocument title={r.content.title} subtitle={r.content.subtitle} sections={secoes} idPrefix="reg-pub-folha" semIndice />
            : <MarkdownContent>{r.content.text}</MarkdownContent>}
          <p className="mt-6 break-all font-mono text-xs">{t('Versão {n}', { n: r.version })} · SHA-256 {r.sha256}</p>
        </div>,
        document.body,
      )}
    </div>
  );
}
