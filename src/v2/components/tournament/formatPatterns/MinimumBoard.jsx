/**
 * Os quadros do mínimo de inscritos no Painel do torneio (docs/26 §21, Parte
 * 4): as modalidades abaixo do mínimo, com o que o plano manda (juntar com
 * qual, cancelar, perguntar) e o botão que faz; e o que já foi feito, com
 * "Desfazer" e "Reabrir". Tudo pelo servidor (`tournamentFormats`); a conta
 * do plano é a mesma dele (`planMinimum`). Só lê o que o Painel já leu.
 */
import React, { useState } from 'react';
import { AlertTriangle, GitMerge, RotateCcw, Undo2, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import {
  activeMerges, canUndoMerge, countByModality, isModalityClosed, mergeSuggestions, planMinimum,
} from '@/modules/tournament/domain/modalityMinimum';
import { REG_WINDOW, registrationWindow } from '@/modules/tournament/domain/registrationWindow';
import { useModalityMinimumAction } from '@/modules/tournament/hooks/useModalityMinimum';
import { V2Button, V2Select, V2Surface, V2Textarea } from '@/v2/ui/primitives';
import { t, tn, fmtData } from '@/core/i18n';

const COMECOU = ['in_progress', 'finished', 'cancelled'];
const quando = (ms) => fmtData(new Date(ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

function erroDe(e) {
  return e?.message || t('Não deu certo agora. Tente de novo.');
}

/** Uma modalidade abaixo do mínimo: o que o plano manda e os botões. */
function BelowItem({ item, modality, modalities, counts, played, acao }) {
  const destinos = mergeSuggestions(modality, modalities.filter((m) => !isModalityClosed(m) && m.id !== modality.id), counts, { played });
  const [destino, setDestino] = useState(item.target || destinos[0]?.id || '');
  const [confirmar, setConfirmar] = useState(null);
  const [motivo, setMotivo] = useState('');
  const pago = Number(modality.entry_fee_cents) > 0;
  const nomeDestino = destinos.find((m) => m.id === destino)?.name || '';
  const fazer = async (payload, ok) => {
    try {
      await acao.mutateAsync(payload);
      toast.success(ok);
      setConfirmar(null);
    } catch (e) {
      toast.error(erroDe(e));
    }
  };

  let plano;
  if (item.action === 'merge') {
    plano = item.reason === 'suggested'
      ? t('Sugestão da plataforma: juntar com “{nome}” (fica com {total}).', { nome: item.target_name, total: item.total })
      : t('O plano manda juntar com “{nome}” (fica com {total}).', { nome: item.target_name, total: item.total });
  } else if (item.action === 'cancel') {
    plano = item.reason === 'no_target'
      ? t('Não há modalidade que sirva para juntar; o plano manda cancelar.')
      : t('O plano manda cancelar.');
  } else {
    plano = item.reason === 'no_target'
      ? t('As modalidades marcadas não servem para juntar agora. Decida abaixo.')
      : t('Você decide: juntar, cancelar ou manter.');
  }

  return (
    <li className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-semibold text-ink">{item.name}</span>
        <span className="text-xs font-semibold">{t('{n} de {min} inscrições no mínimo', { n: item.count, min: item.min })}</span>
      </div>
      <p className="mt-1">{plano}{item.auto ? ` ${t('Marcado para fazer sozinho no encerramento.')}` : ''}</p>

      {confirmar === 'merge' ? (
        <div className="mt-3 space-y-2 rounded-xl bg-white p-3">
          <p>{tn(item.count, 'A inscrição vai para “{nome}” e a pessoa é avisada.', 'As {n} inscrições vão para “{nome}” e as pessoas são avisadas.', { n: item.count, nome: nomeDestino })}</p>
          {pago && <p className="text-xs text-gray-600">{t('Quem já pagou fica com o valor pago; se o destino custa mais, a diferença não é cobrada.')}</p>}
          <div className="flex flex-wrap gap-2">
            <V2Button size="sm" disabled={acao.isPending} onClick={() => fazer({ action: 'merge', from: item.id, to: destino }, t('Modalidades juntadas.'))}>{t('Confirmar a junção')}</V2Button>
            <V2Button size="sm" variant="ghost" onClick={() => setConfirmar(null)}>{t('Voltar')}</V2Button>
          </div>
        </div>
      ) : confirmar === 'cancel' ? (
        <div className="mt-3 space-y-2 rounded-xl bg-white p-3">
          <label htmlFor={`motivo-${item.id}`} className="block text-xs font-semibold text-ink">{t('Motivo (vai no aviso a quem se inscreveu)')}</label>
          <V2Textarea id={`motivo-${item.id}`} rows={2} maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder={t('Não atingiu o mínimo de inscrições.')} />
          <p className="text-xs text-gray-600">{t('As inscrições são canceladas e quem pagou recebe a devolução. Dá para reabrir enquanto o torneio não começa.')}</p>
          <div className="flex flex-wrap gap-2">
            <V2Button size="sm" variant="danger" disabled={acao.isPending} onClick={() => fazer({ action: 'cancel', modalityId: item.id, reason: motivo }, t('Modalidade cancelada.'))}>{t('Confirmar o cancelamento')}</V2Button>
            <V2Button size="sm" variant="ghost" onClick={() => setConfirmar(null)}>{t('Voltar')}</V2Button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          {destinos.length > 0 ? (
            <>
              <div className="min-w-[12rem] flex-1">
                <label htmlFor={`juntar-${item.id}`} className="mb-1 block text-xs font-semibold text-ink">{t('Juntar com')}</label>
                <V2Select id={`juntar-${item.id}`} value={destino} onChange={(e) => setDestino(e.target.value)} options={destinos.map((m) => ({ value: m.id, label: t('{nome} ({n} inscrições)', { nome: m.name, n: counts[m.id] || 0 }) }))} />
              </div>
              <V2Button size="sm" disabled={!destino} onClick={() => setConfirmar('merge')}><GitMerge className="h-4 w-4" /> {t('Juntar agora')}</V2Button>
            </>
          ) : <p className="text-xs">{t('Este torneio não tem outra modalidade que receba estas inscrições.')}</p>}
          <V2Button size="sm" variant="ghost" onClick={() => setConfirmar('cancel')}><XCircle className="h-4 w-4" /> {t('Cancelar a modalidade')}</V2Button>
          <V2Button size="sm" variant="ghost" disabled={acao.isPending} onClick={() => fazer({ action: 'keep', modalityId: item.id }, t('A modalidade segue assim.'))}>{t('Manter assim')}</V2Button>
        </div>
      )}
    </li>
  );
}

export default function MinimumBoard({ tournament, modalities, registrations, matches }) {
  const acao = useModalityMinimumAction(tournament.id);
  const played = [...new Set(matches.map((m) => m.modality_id).filter(Boolean))];
  const counts = countByModality(registrations);
  const itens = planMinimum({ modalities, registrations, played });
  const aberta = registrationWindow(tournament) === REG_WINDOW.OPEN;
  const comecou = COMECOU.includes(tournament.status);
  const fechadas = modalities.filter(isModalityClosed);
  const juncoes = modalities.flatMap((m) => activeMerges(m).map((e) => ({ ...e, to: m.id, to_name: m.name })));
  const mantidas = modalities.filter((m) => !isModalityClosed(m) && m.minimum_ack?.at_ms);
  const automaticas = itens.filter((i) => (i.action === 'merge' || i.action === 'cancel'));
  if (itens.length === 0 && fechadas.length === 0 && mantidas.length === 0) return null;

  const fazer = async (payload, ok) => {
    try {
      await acao.mutateAsync(payload);
      toast.success(ok);
    } catch (e) {
      toast.error(erroDe(e));
    }
  };

  return (
    <div className="space-y-5">
      {itens.length > 0 && (
        <V2Surface className="p-5 sm:p-6" data-dica="painel-minimo">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="flex items-center gap-2 font-display text-lg font-bold text-ink"><AlertTriangle className="h-5 w-5 text-amber-600" /> {t('Modalidades abaixo do mínimo')}</h4>
            {automaticas.length > 1 && (
              <V2Button size="sm" disabled={acao.isPending} onClick={() => fazer({ action: 'apply_all', ids: automaticas.map((i) => i.id) }, t('Plano aplicado.'))}>
                {tn(automaticas.length, 'Aplicar a sugestão', 'Aplicar as {n} sugestões', { n: automaticas.length })}
              </V2Button>
            )}
          </div>
          {aberta && <p className="mt-2 text-sm text-gray-600">{t('As inscrições ainda estão abertas: os números podem mudar. O que estiver marcado para fazer sozinho acontece no encerramento.')}</p>}
          <ul className="mt-3 space-y-3">
            {itens.map((item) => (
              <BelowItem
                key={item.id}
                item={item}
                modality={modalities.find((m) => m.id === item.id)}
                modalities={modalities}
                counts={counts}
                played={played}
                acao={acao}
              />
            ))}
          </ul>
        </V2Surface>
      )}

      {(fechadas.length > 0 || mantidas.length > 0) && (
        <V2Surface className="p-5 sm:p-6">
          <h4 className="font-display text-lg font-bold text-ink">{t('Junções e cancelamentos feitos')}</h4>
          <ul className="mt-3 space-y-2 text-sm">
            {juncoes.map((j) => {
              const pode = canUndoMerge(j, { played, destinationId: j.to });
              return (
                <li key={j.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-paper p-3">
                  <GitMerge className="h-4 w-4 shrink-0 text-gray-500" />
                  <span className="min-w-0 flex-1">
                    {tn(j.count, '“{de}” juntada com “{para}” · {n} inscrição · {quando}', '“{de}” juntada com “{para}” · {n} inscrições · {quando}', { de: j.from_name, para: j.to_name, n: j.count, quando: quando(j.at_ms) })}
                  </span>
                  {pode ? (
                    <V2Button size="sm" variant="ghost" disabled={acao.isPending} onClick={() => fazer({ action: 'unmerge', to: j.to, logId: j.id }, t('Junção desfeita.'))}>
                      <Undo2 className="h-4 w-4" /> {t('Desfazer')}
                    </V2Button>
                  ) : <span className="text-xs text-gray-500">{t('O destino já tem jogos: não dá para desfazer.')}</span>}
                </li>
              );
            })}
            {fechadas.filter((m) => m.closed.kind === 'cancelled').map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-paper p-3">
                <XCircle className="h-4 w-4 shrink-0 text-gray-500" />
                <span className="min-w-0 flex-1">
                  {t('“{nome}” cancelada · {quando}', { nome: m.name, quando: quando(m.closed.at_ms) })}
                  {m.closed.reason ? ` · ${m.closed.reason}` : ''}
                </span>
                {comecou
                  ? <span className="text-xs text-gray-500">{t('O torneio já começou: não dá para reabrir.')}</span>
                  : (
                    <V2Button size="sm" variant="ghost" disabled={acao.isPending} onClick={() => fazer({ action: 'reopen', modalityId: m.id }, t('Modalidade reaberta.'))}>
                      <RotateCcw className="h-4 w-4" /> {t('Reabrir')}
                    </V2Button>
                  )}
              </li>
            ))}
            {mantidas.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-paper p-3">
                <span className="min-w-0 flex-1">{t('“{nome}” segue assim mesmo, abaixo do mínimo.', { nome: m.name })}</span>
                <V2Button size="sm" variant="ghost" disabled={acao.isPending} onClick={() => fazer({ action: 'keep', modalityId: m.id, keep: false }, t('A modalidade volta ao quadro.'))}>
                  {t('Voltar a perguntar')}
                </V2Button>
              </li>
            ))}
          </ul>
        </V2Surface>
      )}
    </div>
  );
}
