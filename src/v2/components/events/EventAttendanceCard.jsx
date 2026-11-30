/**
 * EventAttendanceCard — a RESPOSTA da pessoa ao evento de clube com vagas,
 * acompanhantes e prazo (flag `event_invite_links`, docs/59 §5): Vou / Talvez
 * / Não vou, quem vai junto (adulto ou criança, só o primeiro nome), as vagas
 * que sobram e o lugar na lista de espera. Usado na aba Participantes do
 * evento e na página do convite por link — quem grava é o servidor.
 */
import React, { useEffect, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  COMPANION_KINDS, COMPANION_KIND_LABELS, answerState, normalizeSettings,
} from '@/modules/events/domain/seats';
import { INVITE_ANSWER_LABELS } from '@/modules/events/domain/invite';
import { V2Badge, V2Button, V2Input, V2Select } from '@/v2/ui/primitives';
import { fmtData, t } from '@/core/i18n';

const RESPOSTAS = ['going', 'maybe', 'not_going'];

/**
 * @param {{ seats?: object, myStatus?: string|null, myParty?: object[],
 *   pending?: boolean, onAnswer: (answer: string, party: object[]) => void }} props
 */
export default function EventAttendanceCard({ seats, myStatus, myParty, pending, onAnswer }) {
  const settings = normalizeSettings(seats?.settings || {});
  const resumo = seats?.summary || {};
  const estado = answerState(settings, myStatus);
  const [party, setParty] = useState(myParty || []);
  useEffect(() => { setParty(myParty || []); }, [myParty]);
  const mudouGrupo = JSON.stringify(party) !== JSON.stringify(myParty || []);
  const naFila = myStatus === 'waitlist';
  const vai = myStatus === 'going';

  const habilitada = (r) => (r === 'going' ? estado.canGo : r === 'maybe' ? estado.canMaybe : true);
  const ativa = (r) => (r === 'going' ? vai || naFila : myStatus === r);
  const podeAcrescentar = settings.companions_max > party.length && (estado.canGrowParty || !vai);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {settings.capacity && (
          <V2Badge tone={resumo.left ? 'green' : 'amber'}>
            {resumo.left ? t('{n} vagas livres', { n: resumo.left }) : t('Lotado')}
          </V2Badge>
        )}
        {resumo.waiting > 0 && <V2Badge tone="amber">{t('{n} na lista de espera', { n: resumo.waiting })}</V2Badge>}
        {settings.respond_by_ms && (
          <V2Badge tone={estado.closed ? 'red' : 'neutral'}>
            {estado.closed
              ? t('Prazo para responder encerrado')
              : t('Responda até {data}', { data: fmtData(new Date(settings.respond_by_ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
          </V2Badge>
        )}
      </div>

      {naFila && (
        <p className="rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {seats?.position
            ? t('Você está na lista de espera ({n}º). Avisamos quando abrir um lugar.', { n: seats.position })
            : t('Você está na lista de espera. Avisamos quando abrir um lugar.')}
        </p>
      )}
      {vai && <p className="text-sm font-semibold text-green-700">{t('Presença confirmada.')}</p>}

      {settings.companions_max > 0 && (
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold text-gray-600">
            {t('Quem vai com você (até {n})', { n: settings.companions_max })}
          </legend>
          {party.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <V2Select aria-label={t('Adulto ou criança')} value={p.kind} className="w-32"
                onChange={(e) => setParty(party.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}>
                {COMPANION_KINDS.map((k) => <option key={k} value={k}>{t(COMPANION_KIND_LABELS[k])}</option>)}
              </V2Select>
              <V2Input aria-label={t('Primeiro nome (opcional)')} placeholder={t('Primeiro nome (opcional)')} maxLength={40} value={p.name}
                onChange={(e) => setParty(party.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <V2Button type="button" size="sm" variant="ghost" aria-label={t('Tirar acompanhante')}
                onClick={() => setParty(party.filter((_, j) => j !== i))}>
                <X className="h-4 w-4" />
              </V2Button>
            </div>
          ))}
          {podeAcrescentar && (
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setParty([...party, { kind: 'adult', name: '' }])}>
              <Plus className="h-4 w-4" /> {t('Acompanhante')}
            </V2Button>
          )}
          <p className="text-xs text-gray-500">{t('Só o primeiro nome, para a organização saber quem é. Criança não precisa de conta.')}</p>
        </fieldset>
      )}

      <div className="flex flex-wrap gap-2">
        {RESPOSTAS.map((r) => (
          <V2Button key={r} type="button" size="sm" variant={ativa(r) && !(r === 'going' && mudouGrupo) ? 'primary' : 'ghost'}
            disabled={pending || !habilitada(r)} onClick={() => onAnswer(r, r === 'not_going' ? [] : party)}>
            {r === 'going' && (vai || naFila) && mudouGrupo ? t('Salvar quem vai') : t(INVITE_ANSWER_LABELS[r])}
          </V2Button>
        ))}
      </div>
      {settings.capacity && !vai && !naFila && resumo.left === 0 && estado.canGo && (
        <p className="text-xs text-gray-500">{t('Está lotado: quem responde "Vou" entra na lista de espera.')}</p>
      )}
    </div>
  );
}
