import React, { useState } from 'react';
import { toast } from 'sonner';
import { ExternalLink, FileText } from 'lucide-react';
import { fmtData, t, tk } from '@/core/i18n';
import { DRAFT_LIMITS } from '@/modules/tournament/domain/regulationDraft';
import { V2Badge, V2Button, V2Field, V2Select, V2Surface, V2Textarea } from '@/v2/ui/primitives';

const ORIGEM = { generated: tk('Gerado pela plataforma'), external_text: tk('Texto próprio'), external_pdf: tk('Arquivo PDF') };
const MUDANCA = { changed: tk('mudou'), added: tk('entrou'), removed: tk('saiu') };
const quando = (ms) => fmtData(ms, { dateStyle: 'short', timeStyle: 'short' });

/**
 * As versões publicadas, com o que mudou, quem aprovou, o código de
 * integridade e as erratas; quem organiza publica errata na versão em vigor
 * (docs/26 §28). Publicado não se edita: corrige-se com errata ou nova versão.
 */
export default function RegulationHistory({ data, action }) {
  const nome = (uid) => (data.names || {})[uid] || t('Conta removida');
  const versoes = data.versions || [];
  if (!versoes.length) return null;
  return (
    <V2Surface className="space-y-4 p-4 sm:p-5">
      <h3 className="text-sm font-bold text-ink">{t('Versões publicadas')}</h3>
      <ol className="space-y-4">
        {versoes.map((v) => (
          <li key={v.version} className="space-y-2 rounded-2xl border border-gray-200 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-ink">{t('Versão {n}', { n: v.version })}</span>
              {v.version === data.current?.version && <V2Badge tone="green">{t('Em vigor')}</V2Badge>}
              <span className="text-xs text-gray-500">{quando(v.published_ms)} · {t(ORIGEM[v.origin] || ORIGEM.generated)}</span>
            </div>
            {v.reason && <p className="text-sm text-ink">{t('Motivo: {motivo}', { motivo: v.reason })}</p>}
            {(v.changes || []).length > 0 && (
              <ul className="list-disc pl-5 text-xs text-gray-600">
                {v.changes.map((c) => <li key={c.id}>{c.title} — {t(MUDANCA[c.kind] || MUDANCA.changed)}</li>)}
              </ul>
            )}
            <p className="text-xs text-gray-500">
              {t('Aprovado por: {nomes}', { nomes: (v.approved_by || []).map((a) => nome(a.uid)).join(', ') || '—' })}
            </p>
            <p className="break-all font-mono text-xs text-gray-500">SHA-256 {v.sha256}</p>
            <div className="flex flex-wrap gap-2">
              {v.url && (
                <a href={v.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-ink underline">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /> {t('Cópia oficial (JSON)')}
                </a>
              )}
              {v.file?.url && (
                <a href={v.file.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-ink underline">
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" /> {v.file.name || t('PDF')}
                </a>
              )}
            </div>
            {(v.errata || []).length > 0 && (
              <div className="space-y-1 border-t border-gray-100 pt-2">
                <p className="text-xs font-bold text-ink">{t('Erratas')}</p>
                {v.errata.map((e) => (
                  <div key={e.id} className="text-xs text-gray-600">
                    <p className="text-ink">{e.text}</p>
                    <p>{quando(e.at_ms)} · {t('Motivo: {motivo}', { motivo: e.reason })} · {nome(e.by)}</p>
                  </div>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {data.me?.approve && data.current && <ErrataForm current={data.current} action={action} />}
    </V2Surface>
  );
}

function ErrataForm({ current, action }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  const [motivo, setMotivo] = useState('');
  const [secao, setSecao] = useState('');
  const secoes = current.content?.sections || [];
  if (!aberto) {
    return <V2Button type="button" variant="ghost" size="sm" onClick={() => setAberto(true)}>{t('Publicar uma errata')}</V2Button>;
  }
  const enviar = () => action.mutate(
    { action: 'reg_errata', errata: { text: texto, reason: motivo, section_id: secao } },
    {
      onSuccess: () => { toast.success(t('Errata publicada. Os inscritos foram avisados.')); setAberto(false); setTexto(''); setMotivo(''); setSecao(''); },
      onError: (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.')),
    },
  );
  return (
    <div className="space-y-3 rounded-2xl border border-gray-200 p-3">
      <p className="text-xs text-gray-500">{t('A errata corrige um ponto da versão em vigor sem trocar o texto publicado. Para mudanças maiores, publique uma nova versão.')}</p>
      {secoes.length > 0 && (
        <V2Field label={t('Seção')} htmlFor="reg-errata-secao">
          <V2Select id="reg-errata-secao" value={secao} onChange={(e) => setSecao(e.target.value)} options={[{ value: '', label: t('O regulamento todo') }, ...secoes.map((s) => ({ value: s.id, label: s.title }))]} />
        </V2Field>
      )}
      <V2Field label={t('Texto da errata')} htmlFor="reg-errata-texto">
        <V2Textarea id="reg-errata-texto" rows={3} maxLength={DRAFT_LIMITS.errataText} value={texto} onChange={(e) => setTexto(e.target.value)} />
      </V2Field>
      <V2Field label={t('Motivo')} htmlFor="reg-errata-motivo">
        <V2Textarea id="reg-errata-motivo" rows={2} maxLength={DRAFT_LIMITS.note} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </V2Field>
      <div className="flex gap-2">
        <V2Button type="button" size="sm" disabled={action.isPending || texto.trim().length < 3 || motivo.trim().length < 3} onClick={enviar}>{t('Publicar a errata')}</V2Button>
        <V2Button type="button" variant="ghost" size="sm" onClick={() => setAberto(false)}>{t('Cancelar')}</V2Button>
      </div>
    </div>
  );
}
