/**
 * EventAttendanceCard — a RESPOSTA ao evento de clube com vagas,
 * acompanhantes e prazo (flag `event_invite_links`, docs/59 §5): Vou / Talvez
 * / Não vou, quem vai junto, as vagas que sobram e o lugar na lista de
 * espera. Usado na aba Participantes do evento, na página do convite por link
 * e — com `paraOutro` — quando quem organiza responde por um convidado.
 *
 * Cada acompanhante diz se é adulto ou criança, se JOGA (a sugestão de
 * modalidades conta só quem joga) e QUEM É: alguém da plataforma (um dos
 * convidados aparece primeiro) ou um nome, com e-mail se tiver. O e-mail vai
 * ao servidor e não volta: o convite guarda só que há um (`has_email`).
 * Quem grava é o servidor.
 */
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Plus, UserRound, X } from 'lucide-react';
import {
  COMPANION_KINDS, COMPANION_KIND_LABELS, answerState, companionPlays, normalizeSettings,
} from '@/modules/events/domain/seats';
import { INVITE_ANSWER_LABELS } from '@/modules/events/domain/invite';
import { V2Badge, V2Button, V2Input, V2Select } from '@/v2/ui/primitives';
import { fmtData, t } from '@/core/i18n';

// O seletor só baixa quando alguém vai escolher da lista.
const Seletor = lazy(() => import('@/v2/components/people/PersonPicker'));

const RESPOSTAS = ['going', 'maybe', 'not_going'];

/**
 * @param {{ seats?: object, myStatus?: string|null, myParty?: object[],
 *   pending?: boolean, onAnswer: (answer: string, party: object[]) => void,
 *   convidados?: object[], ocultar?: string[], paraOutro?: string }} props
 *   `convidados`: as pessoas do evento (sugestões ao escolher quem é);
 *   `ocultar`: quem não pode ser acompanhante (a própria pessoa);
 *   `paraOutro`: o nome de quem organiza está respondendo (sem prazo).
 */
export default function EventAttendanceCard({
  seats, myStatus, myParty, pending, onAnswer, convidados = [], ocultar = [], paraOutro = '',
}) {
  const settings = normalizeSettings(seats?.settings || {});
  const resumo = seats?.summary || {};
  const estado = answerState(settings, myStatus);
  const [party, setParty] = useState(myParty || []);
  useEffect(() => { setParty(myParty || []); }, [myParty]);
  const mudouGrupo = JSON.stringify(party) !== JSON.stringify(myParty || []);
  const naFila = myStatus === 'waitlist';
  const vai = myStatus === 'going';

  // Quem organiza não depende do prazo (a pessoa avisou por fora); as vagas, o servidor confere.
  const habilitada = (r) => paraOutro || (r === 'going' ? estado.canGo : r === 'maybe' ? estado.canMaybe : true);
  const ativa = (r) => (r === 'going' ? vai || naFila : myStatus === r);
  const podeAcrescentar = settings.companions_max > party.length && (paraOutro || estado.canGrowParty || !vai);
  const muda = (i, patch) => setParty(party.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const jaNoGrupo = party.map((p) => p.uid).filter(Boolean);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {settings.capacity && (
          <V2Badge tone={resumo.left ? 'green' : 'amber'}>
            {resumo.left ? t('{n} vagas livres', { n: resumo.left }) : t('Lotado')}
          </V2Badge>
        )}
        {resumo.waiting > 0 && <V2Badge tone="amber">{t('{n} na lista de espera', { n: resumo.waiting })}</V2Badge>}
        {settings.respond_by_ms && !paraOutro && (
          <V2Badge tone={estado.closed ? 'red' : 'neutral'}>
            {estado.closed
              ? t('Prazo para responder encerrado')
              : t('Responda até {data}', { data: fmtData(new Date(settings.respond_by_ms), { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
          </V2Badge>
        )}
      </div>

      {naFila && !paraOutro && (
        <p className="rounded-2xl bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {seats?.position
            ? t('Você está na lista de espera ({n}º). Avisamos quando abrir um lugar.', { n: seats.position })
            : t('Você está na lista de espera. Avisamos quando abrir um lugar.')}
        </p>
      )}
      {vai && !paraOutro && <p className="text-sm font-semibold text-green-700">{t('Presença confirmada.')}</p>}

      {settings.companions_max > 0 && (
        <fieldset className="space-y-3">
          <legend className="text-xs font-semibold text-gray-600">
            {paraOutro
              ? t('Quem vai com {nome} (até {n})', { nome: paraOutro, n: settings.companions_max })
              : t('Quem vai com você (até {n})', { n: settings.companions_max })}
          </legend>
          {party.map((p, i) => (
            <CompanionRow key={p.id || i} p={p} onChange={(patch) => muda(i, patch)}
              onRemove={() => setParty(party.filter((_, j) => j !== i))}
              convidados={convidados} ocultar={[...ocultar, ...jaNoGrupo.filter((u) => u !== p.uid)]} />
          ))}
          {podeAcrescentar && (
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setParty([...party, { kind: 'adult', name: '' }])}>
              <Plus className="h-4 w-4" /> {t('Acompanhante')}
            </V2Button>
          )}
          <p className="text-xs text-gray-500">
            {t('Diga quem é: alguém da plataforma ou o nome (com o e-mail, se tiver — a pessoa é convidada quando criar a conta). O e-mail não aparece para os outros participantes.')}
          </p>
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
      {settings.capacity && !vai && !naFila && resumo.left === 0 && (paraOutro || estado.canGo) && (
        <p className="text-xs text-gray-500">{t('Está lotado: quem responde "Vou" entra na lista de espera.')}</p>
      )}
    </div>
  );
}

/** Um acompanhante: adulto ou criança, joga ou não, e quem é. */
function CompanionRow({ p, onChange, onRemove, convidados, ocultar }) {
  const [escolhendo, setEscolhendo] = useState(false);
  const joga = companionPlays(p);
  return (
    <div className="space-y-2 rounded-2xl border border-gray-100 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <V2Select aria-label={t('Adulto ou criança')} value={p.kind} className="w-32"
          onChange={(e) => onChange({ kind: e.target.value })}>
          {COMPANION_KINDS.map((k) => <option key={k} value={k}>{t(COMPANION_KIND_LABELS[k])}</option>)}
        </V2Select>
        <V2Select aria-label={t('Joga ou só acompanha')} value={joga ? 'sim' : 'nao'} className="w-40"
          onChange={(e) => onChange({ plays: e.target.value === 'sim' })}>
          <option value="sim">{t('Vai jogar')}</option>
          <option value="nao">{t('Não vai jogar')}</option>
        </V2Select>
        <V2Button type="button" size="sm" variant="ghost" className="ml-auto" aria-label={t('Tirar acompanhante')} onClick={onRemove}>
          <X className="h-4 w-4" />
        </V2Button>
      </div>

      {p.uid ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <UserRound className="h-4 w-4 text-gray-500" aria-hidden="true" />
          <span className="font-semibold text-gray-800">{p.name}</span>
          <span className="text-xs text-gray-500">{t('conta na plataforma')}</span>
          <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange({ uid: undefined, name: '' })}>{t('Trocar')}</V2Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <V2Input aria-label={t('Nome')} placeholder={t('Nome')} maxLength={40} value={p.name || ''} className="min-w-[8rem] flex-1"
            onChange={(e) => onChange({ name: e.target.value })} />
          {p.has_email && p.email === undefined ? (
            <span className="flex items-center gap-1 text-xs text-gray-600">
              {t('E-mail guardado')}
              <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange({ has_email: false })}>{t('Tirar')}</V2Button>
            </span>
          ) : (
            <V2Input type="email" aria-label={t('E-mail (opcional)')} placeholder={t('E-mail (opcional)')} maxLength={200}
              value={p.email || ''} className="min-w-[10rem] flex-1" onChange={(e) => onChange({ email: e.target.value })} />
          )}
          <V2Button type="button" size="sm" variant="ghost" aria-expanded={escolhendo} onClick={() => setEscolhendo(!escolhendo)}>
            {t('Escolher da plataforma')}
          </V2Button>
        </div>
      )}

      {escolhendo && !p.uid && (
        <Suspense fallback={<p className="text-xs text-gray-500">{t('Carregando…')}</p>}>
          <Seletor rotuloAcao={t('É esta pessoa')} buscaInicial={p.name || ''} ocultar={ocultar}
            sugestoes={convidados.filter((c) => !ocultar.includes(c.user_id || c.uid || c.id))}
            tituloSugestoes={t('Convidados do evento')}
            onEscolher={(pessoa) => {
              const uid = pessoa.user_id || pessoa.uid || pessoa.id;
              const nome = pessoa.platform_name || pessoa.full_name || pessoa.display_name || pessoa.user_name || pessoa.name || '';
              onChange({ uid, name: nome.slice(0, 40), email: undefined, has_email: undefined });
              setEscolhendo(false);
            }} />
        </Suspense>
      )}
    </div>
  );
}
