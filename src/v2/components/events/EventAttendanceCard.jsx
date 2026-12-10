/**
 * EventAttendanceCard — a RESPOSTA ao evento de clube com vagas,
 * acompanhantes e prazo (flag `event_invite_links`, docs/59 §5): Vou / Talvez
 * / Não vou, quem vai junto, as vagas que sobram e o lugar na lista de
 * espera. Usado na aba Participantes do evento, na página do convite por link
 * e — com `paraOutro` — quando quem organiza responde por um convidado.
 *
 * Quem confirma escolhe a CATEGORIA, para si e para cada acompanhante, entre
 * as do evento (docs/59 §5.3): as do financeiro (com o valor) ou, sem elas,
 * adulto que joga, adulto que não joga e criança. A categoria diz o tipo e se
 * a pessoa joga — é o que o financeiro sugere cobrar e o que a sugestão de
 * modalidades conta. Cada acompanhante também diz QUEM É: alguém da
 * plataforma (um dos convidados aparece primeiro) ou um nome, com e-mail se
 * tiver. O e-mail vai ao servidor e não volta: o convite guarda só que há um
 * (`has_email`). Quem grava é o servidor.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import {
  answerState, attendCategories, categoryFor, categoryOf, normalizeSettings,
} from '@/modules/events/domain/seats';
import { INVITE_ANSWER_LABELS } from '@/modules/events/domain/invite';
import { V2Badge, V2Button, V2Select } from '@/v2/ui/primitives';
import { fmtData, fmtMoeda, t } from '@/core/i18n';
import WhoIsField from './WhoIsField';

const RESPOSTAS = ['going', 'maybe', 'not_going'];

/** "Adulto que joga · R$ 50,00" — o nome e, se o evento cobra, o valor. */
const rotulo = (c) => (Number.isInteger(c.price_cents)
  ? `${t(c.name)} · ${c.price_cents ? fmtMoeda(c.price_cents / 100) : t('Gratuito')}`
  : t(c.name));

/** Os campos de um acompanhante para a categoria escolhida. */
const daCategoria = (c) => (c ? { cat: c.id, kind: c.kind, plays: c.plays } : {});

/**
 * @param {{ seats?: object, myStatus?: string|null, myParty?: object[], mySelfCat?: string|null,
 *   pending?: boolean, onAnswer: (answer: string, party: object[], selfCat: string|null) => void,
 *   convidados?: object[], ocultar?: string[], paraOutro?: string }} props
 *   `convidados`: as pessoas do evento (sugestões ao escolher quem é);
 *   `ocultar`: quem não pode ser acompanhante (a própria pessoa);
 *   `paraOutro`: o nome de quem organiza está respondendo (sem prazo).
 */
export default function EventAttendanceCard({
  seats, myStatus, myParty, mySelfCat = null, pending, onAnswer, convidados = [], ocultar = [], paraOutro = '',
}) {
  const settings = normalizeSettings(seats?.settings || {});
  const resumo = seats?.summary || {};
  const estado = answerState(settings, myStatus);
  const cats = useMemo(() => attendCategories(seats?.categories), [seats?.categories]);
  const catPadrao = categoryFor(cats, 'adult', true);
  const selfSalva = cats.some((c) => c.id === mySelfCat) ? mySelfCat : null;
  const [selfCat, setSelfCat] = useState(selfSalva || catPadrao?.id || '');
  useEffect(() => { setSelfCat(selfSalva || catPadrao?.id || ''); }, [selfSalva, catPadrao?.id]);
  const [party, setParty] = useState(myParty || []);
  useEffect(() => { setParty(myParty || []); }, [myParty]);
  const mudouGrupo = JSON.stringify(party) !== JSON.stringify(myParty || []) || selfCat !== (selfSalva || catPadrao?.id || '');
  const naFila = myStatus === 'waitlist';
  const vai = myStatus === 'going';
  const categoriaSaiu = Boolean(mySelfCat) && !selfSalva;

  // Quem organiza não depende do prazo (a pessoa avisou por fora); as vagas, o servidor confere.
  const habilitada = (r) => paraOutro || (r === 'going' ? estado.canGo : r === 'maybe' ? estado.canMaybe : true);
  const ativa = (r) => (r === 'going' ? vai || naFila : myStatus === r);
  const podeAcrescentar = settings.companions_max > party.length && (paraOutro || estado.canGrowParty || !vai);
  const muda = (i, patch) => setParty(party.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const jaNoGrupo = party.map((p) => p.uid).filter(Boolean);
  const responder = (r) => onAnswer(r, r === 'not_going' ? [] : party, selfCat || null);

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

      <label className="block space-y-1">
        <span className="text-xs font-semibold text-gray-600">
          {paraOutro ? t('{nome} vai como', { nome: paraOutro }) : t('Você vai como')}
        </span>
        <V2Select value={selfCat} onChange={(e) => setSelfCat(e.target.value)} className="w-full sm:w-80">
          {cats.map((c) => <option key={c.id} value={c.id}>{rotulo(c)}</option>)}
        </V2Select>
        {categoriaSaiu && (
          <span className="block text-xs text-amber-700">
            {t('A categoria escolhida antes saiu do evento. Confira e salve de novo.')}
          </span>
        )}
      </label>

      {settings.companions_max > 0 && (
        <fieldset className="space-y-3">
          <legend className="text-xs font-semibold text-gray-600">
            {paraOutro
              ? t('Quem vai com {nome} (até {n})', { nome: paraOutro, n: settings.companions_max })
              : t('Quem vai com você (até {n})', { n: settings.companions_max })}
          </legend>
          {party.map((p, i) => (
            <CompanionRow key={p.id || i} p={p} cats={cats} onChange={(patch) => muda(i, patch)}
              onRemove={() => setParty(party.filter((_, j) => j !== i))}
              convidados={convidados} ocultar={[...ocultar, ...jaNoGrupo.filter((u) => u !== p.uid)]} />
          ))}
          {podeAcrescentar && (
            <V2Button type="button" size="sm" variant="ghost" onClick={() => setParty([...party, { ...daCategoria(catPadrao), name: '' }])}>
              <Plus className="h-4 w-4" /> {t('Acompanhante')}
            </V2Button>
          )}
          <p className="text-xs text-gray-500">
            {t('Diga quem é: alguém da plataforma ou o nome (com o e-mail, se tiver — a pessoa é convidada quando criar a conta). O e-mail não aparece para os outros participantes.')}
          </p>
        </fieldset>
      )}
      <p className="text-xs text-gray-500">
        {t('As categorias são as do evento: o valor a pagar e a sugestão de modalidades seguem a que for escolhida.')}
      </p>

      <div className="flex flex-wrap gap-2">
        {RESPOSTAS.map((r) => (
          <V2Button key={r} type="button" size="sm" variant={ativa(r) && !(r === 'going' && mudouGrupo) ? 'primary' : 'ghost'}
            disabled={pending || !habilitada(r)} onClick={() => responder(r)}>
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

/** Um acompanhante: a categoria do evento e quem é. */
function CompanionRow({ p, cats, onChange, onRemove, convidados, ocultar }) {
  const atual = categoryOf(p, cats);
  return (
    <div className="space-y-2 rounded-2xl border border-gray-100 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <V2Select aria-label={t('Categoria do acompanhante')} value={atual?.id || ''} className="min-w-0 flex-1 sm:max-w-xs"
          onChange={(e) => onChange(daCategoria(cats.find((c) => c.id === e.target.value)))}>
          {cats.map((c) => <option key={c.id} value={c.id}>{rotulo(c)}</option>)}
        </V2Select>
        <V2Button type="button" size="sm" variant="ghost" aria-label={t('Tirar acompanhante')} onClick={onRemove}>
          <X className="h-4 w-4" />
        </V2Button>
      </div>
      <WhoIsField p={p} onChange={onChange} sugestoes={convidados} ocultar={ocultar} />
    </div>
  );
}
