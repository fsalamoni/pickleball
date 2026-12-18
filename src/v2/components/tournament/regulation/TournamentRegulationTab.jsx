import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { toast } from 'sonner';
import { Copy, Check, Printer, FileText } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useClipboard } from '@/core/lib/useClipboard';
import { useModalities } from '@/modules/tournament/hooks/useTournament';
import { buildRegulation, dayRulesOf, regulationText } from '@/modules/tournament/domain/regulation';
import { applyDraft, draftContent, draftPayload, DRAFT_LIMITS, REGULATION_STATUS as S } from '@/modules/tournament/domain/regulationDraft';
import { tournamentPeriodLabel } from '@/modules/tournament/domain/tournamentPeriod';
import { uploadRegulationPdf, useRegulationModel, useTournamentRegulation, useTournamentRegulationAction } from '@/modules/tournament/hooks/useTournamentRegulation';
import { draftFromModel } from '@/modules/tournament/domain/regulationModel';
import { MarkdownContent } from '@/components/ui/markdown-content';
import { V2Button, V2ErrorState, V2Field, V2Input, V2Skeleton, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import RegulationDocument from './RegulationDocument';
import RegulationEditor from './RegulationEditor';
import RegulationHistory from './RegulationHistory';

const VAZIO = { origin: 'generated', day_rules: {}, edits: {}, custom: [], external_text: '', external_file: null, require_second: false };
const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));

/**
 * A aba Regulamento da gestão do torneio (flag `tournament_regulation`,
 * docs/26 §28). O modelo sai da configuração pela régua pura
 * `buildRegulation`; quem organiza ajusta o rascunho (ou usa texto/PDF
 * próprio), manda para aprovação e publica. Tudo pelo servidor
 * (`eventManage` `reg_*`): publicado vira versão com SHA-256, e corrige-se
 * com errata ou nova versão, nunca editando o que saiu.
 */
export default function TournamentRegulationTab({ tournament }) {
  const { user } = useAuth();
  const mods = useModalities(tournament.id);
  const reg = useTournamentRegulation(tournament.id);
  const action = useTournamentRegulationAction(tournament.id);
  const { copy, copied } = useClipboard();
  const [draft, setDraft] = useState(null);
  const [sujo, setSujo] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [conferido, setConferido] = useState(false);
  const [devolvendo, setDevolvendo] = useState(false);
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);

  const salvo = reg.data?.draft;
  // Sem rascunho salvo, o ponto de partida é o MODELO da plataforma (docs/26
  // §28.3), copiado no primeiro "Salvar". Se ele não carregar, parte do vazio
  // (o gerado da configuração) — e a aba diz isso.
  const modelo = useRegulationModel({ enabled: reg.isSuccess && !salvo });
  const modeloPronto = Boolean(salvo) || modelo.isSuccess || modelo.isError;
  // O rascunho local acompanha o salvo enquanto ninguém mexeu nele.
  useEffect(() => {
    if (!reg.isSuccess || sujo || !modeloPronto) return;
    setDraft(salvo ? { ...VAZIO, ...salvo } : draftFromModel(VAZIO, modelo.data));
  }, [reg.isSuccess, salvo, sujo, modeloPronto, modelo.data]);

  const gerado = useMemo(
    () => (mods.isSuccess && draft ? buildRegulation({ tournament, modalities: mods.data || [], dayRules: dayRulesOf(draft.day_rules) }) : null),
    [tournament, mods.isSuccess, mods.data, draft],
  );

  // Sem as modalidades ou o rascunho na mão, o regulamento PARECERIA
  // completo sem eles (docs/27): a aba não mostra nada até saber.
  if (mods.isError) return <V2ErrorState onRetry={mods.refetch} />;
  if (reg.isError) return <V2ErrorState onRetry={reg.refetch} />;
  if (!gerado || !draft) return <V2Skeleton className="h-64 w-full rounded-3xl" />;

  const data = reg.data;
  const me = data.me || {};
  const status = salvo?.status || S.DRAFT;
  const atual = data.current;
  const pendente = salvo?.pending;
  const title = tournament.name || t('Torneio');
  const subtitle = tournamentPeriodLabel(tournament);
  const secoes = applyDraft(gerado.sections, draft);
  const conteudo = draftContent({ origin: draft.origin, title, subtitle, sections: secoes, externalText: draft.external_text });
  const nome = (uid) => (data.names || {})[uid] || t('Conta removida');
  const jaAprovei = (salvo?.approvals || []).some((a) => a.uid === user?.uid && !a.federation);
  const fed = data.federation || null;
  // Quem aprovou: a pessoa da federação leva a sigla ao lado (docs/26 §28.3).
  const nomeAprov = (a) => (a.federation ? t('{nome} (federação {sigla})', { nome: nome(a.uid), sigla: fed?.name || '' }) : nome(a.uid));
  const precisaMotivo = Boolean(atual) && status !== S.PENDING;
  const motivoOk = !precisaMotivo || motivo.trim().length >= 3;
  const externo = (status === S.PENDING ? salvo.origin : draft.origin) !== 'generated';
  const ocupado = action.isPending || enviando;

  const mudar = (d) => { setDraft(d); setSujo(true); };
  const rodar = (payload, ok) => action.mutateAsync(payload).then((v) => { if (ok) toast.success(ok); return v; });
  const salvar = () => rodar({ action: 'reg_save', draft: draftPayload(draft) }).then(() => setSujo(false));
  // Enviar ou aprovar em passo único salvam antes: o servidor congela pela origem SALVA.
  const comSalvo = (fn) => (sujo || !salvo ? salvar() : Promise.resolve()).then(fn).catch(erro);
  const enviar = () => comSalvo(() => rodar({ action: 'reg_submit', content: conteudo, reason: motivo }, t('Enviado para aprovação. A organização foi avisada.')).then(() => setMotivo('')));
  const aprovarSozinho = () => comSalvo(() => rodar({ action: 'reg_approve', content: conteudo, reason: motivo, checked: conferido }).then((v) => {
    toast.success(v?.published ? t('Regulamento publicado (versão {n}).', { n: v.published }) : v?.federation?.waiting ? t('Aprovação registrada. Falta a aprovação da federação.') : t('Aprovação registrada.'));
    setMotivo(''); setConferido(false);
  }));
  const aprovar = () => rodar({ action: 'reg_approve', sha256: pendente.sha256, checked: conferido }).then((v) => {
    toast.success(v?.published ? t('Regulamento publicado (versão {n}).', { n: v.published }) : v?.federation?.waiting ? t('Aprovação registrada. Falta a aprovação da federação.') : t('Aprovação registrada. Falta outra pessoa da organização.'));
    setConferido(false);
  }).catch(erro);
  const devolver = () => rodar({ action: 'reg_return', note: nota }, t('Regulamento devolvido com o seu pedido.')).then(() => { setDevolvendo(false); setNota(''); }).catch(erro);
  const enviarPdf = (file) => {
    setEnviando(true);
    uploadRegulationPdf({ uid: user?.uid, file })
      .then((f) => mudar({ ...draft, external_file: f }))
      .catch(erro)
      .finally(() => setEnviando(false));
  };

  // O que a prévia mostra: o que espera aprovação, quando há; senão, o rascunho.
  const previa = status === S.PENDING && pendente?.content ? pendente.content : conteudo;
  const previaSecoes = previa.sections || [];

  function imprimir() {
    document.body.classList.add('imprimindo-cartao');
    const fim = () => { document.body.classList.remove('imprimindo-cartao'); window.removeEventListener('afterprint', fim); };
    window.addEventListener('afterprint', fim);
    requestAnimationFrame(() => { window.print(); setTimeout(fim, 2000); });
  }

  return (
    <div className="space-y-4" data-dica="torneio-regulamento">
      <V2Surface className="space-y-3 p-4 sm:p-5" aria-live="polite">
        <p className="text-sm font-bold text-ink">
          {atual
            ? t('Em vigor: versão {n}, publicada em {data}.', { n: atual.version, data: fmtData(atual.published_ms, { dateStyle: 'short', timeStyle: 'short' }) })
            : t('O regulamento ainda não foi publicado.')}
        </p>
        {status === S.PENDING && pendente && (
          <p className="text-sm text-ink">
            {t('Esperando aprovação, enviado por {nome}.', { nome: nome(pendente.by) })}
            {(salvo.approvals || []).length > 0 && ` ${t('Já aprovou: {nomes}.', { nomes: salvo.approvals.map(nomeAprov).join(', ') })}`}
            {pendente.reason && ` ${t('Motivo: {motivo}', { motivo: pendente.reason })}`}
          </p>
        )}
        {fed && (
          <p className={`rounded-xl p-3 text-sm ${fed.waiting ? 'bg-blue-50 text-blue-900' : 'bg-gray-50 text-gray-600'}`}>
            {fed.waiting
              ? t('A organização já aprovou. Falta a aprovação da federação {sigla}, que foi avisada.', { sigla: fed.name })
              : t('Torneio chancelado pela {sigla}: além da organização, a equipe de competições da federação aprova cada versão antes de publicar.', { sigla: fed.name })}
          </p>
        )}
        {status === S.RETURNED && (
          <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
            {salvo.return_federation
              ? t('Devolvido pela federação ({nome}): {nota}', { nome: nome(salvo.return_by), nota: salvo.return_note })
              : t('Devolvido por {nome}: {nota}', { nome: nome(salvo.return_by), nota: salvo.return_note })}
          </p>
        )}
        {status === S.EDITING && <p className="text-sm text-gray-600">{t('Há mudanças salvas que ainda não foram aprovadas.')}</p>}
        {!salvo && modelo.isError && <p className="text-sm text-amber-700">{t('O modelo de regulamento da plataforma não carregou. O rascunho parte só da configuração do torneio.')}</p>}
        {sujo && <p className="text-sm text-amber-700">{t('Você tem mudanças não salvas.')}{status === S.PENDING ? ` ${t('Salvar desfaz o pedido de aprovação.')}` : ''}</p>}

        {precisaMotivo && (
          <V2Field label={t('O que muda nesta nova versão')} htmlFor="reg-motivo" hint={t('Vai para o histórico e para o aviso aos inscritos.')}>
            <V2Input id="reg-motivo" value={motivo} maxLength={DRAFT_LIMITS.note} onChange={(e) => setMotivo(e.target.value)} />
          </V2Field>
        )}
        {externo && me.approve && (
          <label className="flex items-start gap-2 text-sm text-ink">
            <input type="checkbox" className="mt-1 h-4 w-4" checked={conferido} onChange={(e) => setConferido(e.target.checked)} />
            <span>{t('Conferi que o regulamento próprio bate com a configuração do torneio: modalidades, valores, datas, formatos e desempate (veja o modelo gerado abaixo).')}</span>
          </label>
        )}

        <div className="flex flex-wrap gap-2">
          {sujo && <V2Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={() => salvar().then(() => toast.success(t('Rascunho salvo.'))).catch(erro)}>{t('Salvar rascunho')}</V2Button>}
          {status !== S.PENDING && (
            <V2Button type="button" variant="ghost" size="sm" disabled={ocupado || !motivoOk} onClick={enviar}>{t('Enviar para aprovação')}</V2Button>
          )}
          {status !== S.PENDING && me.approve && !draft.require_second && (
            <V2Button type="button" size="sm" disabled={ocupado || !motivoOk || (externo && !conferido)} onClick={aprovarSozinho}>{fed ? t('Aprovar e enviar à federação') : t('Aprovar e publicar')}</V2Button>
          )}
          {status === S.PENDING && me.approve && !jaAprovei && !sujo && (
            <>
              <V2Button type="button" size="sm" disabled={ocupado || (externo && !conferido)} onClick={aprovar}>{t('Aprovar')}</V2Button>
              <V2Button type="button" variant="ghost" size="sm" disabled={ocupado} onClick={() => setDevolvendo((v) => !v)}>{t('Devolver com um pedido')}</V2Button>
            </>
          )}
        </div>
        {devolvendo && (
          <div className="space-y-2">
            <V2Field label={t('O que precisa mudar')} htmlFor="reg-nota">
              <V2Textarea id="reg-nota" rows={3} maxLength={DRAFT_LIMITS.note} value={nota} onChange={(e) => setNota(e.target.value)} />
            </V2Field>
            <V2Button type="button" size="sm" disabled={ocupado || nota.trim().length < 3} onClick={devolver}>{t('Devolver')}</V2Button>
          </div>
        )}
      </V2Surface>

      <RegulationEditor draft={draft} onChange={mudar} generated={gerado.sections} onUploadPdf={enviarPdf} uploading={enviando} disabled={ocupado} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-ink">{status === S.PENDING ? t('O que está para aprovação') : t('Prévia')}</h3>
        {previa.origin !== 'external_pdf' && draft.origin !== 'external_pdf' && (
          <div className="flex flex-wrap gap-2">
            <V2Button variant="ghost" size="sm" onClick={() => copy(previa.text || regulationText({ title: `${t('Regulamento')} · ${title}`, sections: previaSecoes }), t('Regulamento copiado.'))}>
              {copied ? <Check className="mr-1.5 h-4 w-4" /> : <Copy className="mr-1.5 h-4 w-4" />} {t('Copiar o texto')}
            </V2Button>
            <V2Button variant="ghost" size="sm" onClick={imprimir}>
              <Printer className="mr-1.5 h-4 w-4" /> {t('Imprimir ou salvar em PDF')}
            </V2Button>
          </div>
        )}
      </div>
      <V2Surface className="p-5 sm:p-8">
        {previaSecoes.length > 0 && <RegulationDocument title={title} subtitle={subtitle} sections={previaSecoes} />}
        {typeof previa.text === 'string' && (
          <article className="space-y-3">
            <h2 className="text-xl font-black text-ink">{t('Regulamento')} · {title}</h2>
            <MarkdownContent>{previa.text}</MarkdownContent>
          </article>
        )}
        {!previaSecoes.length && typeof previa.text !== 'string' && (
          <p className="flex items-center gap-2 text-sm text-gray-600">
            <FileText className="h-4 w-4" aria-hidden="true" />
            {draft.external_file ? t('O PDF "{nome}" é o regulamento. Ele aparece para todos depois de publicado.', { nome: draft.external_file.name }) : t('Envie o PDF do regulamento.')}
          </p>
        )}
      </V2Surface>

      {externo && (
        <V2Surface collapsible collapseId="regulamento-modelo-gerado" defaultCollapsed title={t('Modelo gerado da configuração')} description={t('Para conferir o regulamento próprio contra o que o torneio está configurado.')} className="p-4 sm:p-5">
          <RegulationDocument title={title} subtitle={subtitle} sections={gerado.sections} idPrefix="reg-modelo" />
        </V2Surface>
      )}

      <RegulationHistory data={data} action={action} />

      {/* A cópia que vai para a folha: fora da tela (o resto some na
          impressão), visível SÓ no `@media print`, sempre no claro. */}
      {typeof document !== 'undefined' && previaSecoes.length > 0 && createPortal(
        <div className="cartao-folha-raiz recibo-folha tema-claro hidden" aria-hidden="true">
          <RegulationDocument title={title} subtitle={subtitle} sections={previaSecoes} idPrefix="reg-folha" semIndice />
        </div>,
        document.body,
      )}
    </div>
  );
}
