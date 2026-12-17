/**
 * Quem se inscreveu na modalidade (docs/26 §23): as vagas, sempre, e a lista
 * de inscritos conforme quem olha — quem organiza vê todas, com a situação;
 * a pessoa vê a própria; o público vê o que o torneio escolheu
 * (`registrants_visibility`, flag `tournament_registrants_view`).
 *
 * A conta é UMA, `tournament/domain/registrantsView.js`; esta peça só desenha.
 */
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Users } from 'lucide-react';
import { AvatarGroup } from '@/components/ui/user-avatar';
import { V2Badge, V2ErrorState, V2Input, V2Skeleton } from '@/v2/ui/primitives';
import { MODALITY_FORMAT } from '@/modules/tournament/domain/constants';
import { modalitySeats, registrantsFor, REGISTRANTS_VISIBILITY } from '@/modules/tournament/domain/registrantsView';
import { t, tk, tn } from '@/core/i18n';

const SITUACAO = {
  confirmed: { tone: 'green', label: tk('Confirmada') },
  checked_in: { tone: 'green', label: tk('Check-in feito') },
  pending: { tone: 'amber', label: tk('Aguardando pagamento') },
  declared: { tone: 'blue', label: tk('Pagamento informado') },
  waitlist: { tone: 'neutral', label: tk('Lista de espera') },
  other: { tone: 'neutral', label: tk('Inscrição') },
};

/** "duplas", "atletas" ou "equipes", pela modalidade. */
function unidade(modality, n) {
  if (modality?.team_config) return n === 1 ? t('equipe') : t('equipes');
  if (modality?.format === MODALITY_FORMAT.SINGLES) return n === 1 ? t('atleta') : t('atletas');
  return n === 1 ? t('dupla') : t('duplas');
}

/**
 * A linha das vagas: "12 de 16 vagas ocupadas · 4 livres" + o detalhe.
 * Vale para qualquer pessoa, em qualquer escolha do torneio.
 */
export function ModalitySeatsSummary({ seats, modality, className }) {
  // Tudo confirmado: o detalhe só repetiria o número de cima.
  const detalhe = seats.pending === 0 && seats.waitlist === 0 ? '' : [
    tn(seats.confirmed, '{n} confirmada', '{n} confirmadas'),
    seats.pending > 0 && t('{n} aguardando pagamento ou confirmação', { n: seats.pending }),
    seats.waitlist > 0 && t('{n} na lista de espera', { n: seats.waitlist }),
  ].filter(Boolean).join(' · ');
  return (
    <div className={className} data-dica="modalidade-vagas">
      <p className="text-sm font-semibold text-ink">
        {seats.unlimited
          ? t('{n} {unidade} · sem limite de vagas', { n: seats.occupied, unidade: unidade(modality, seats.occupied) })
          : tn(seats.free, '{ocupadas} de {max} vagas ocupadas · {n} livre', '{ocupadas} de {max} vagas ocupadas · {n} livres', { ocupadas: seats.occupied, max: seats.max })}
      </p>
      {detalhe && <p className="mt-0.5 text-xs text-gray-500">{detalhe}</p>}
    </div>
  );
}

/**
 * @param {{
 *   tournament: object, modality: object,
 *   query: { data?: object[], isLoading?: boolean, isError?: boolean, refetch?: Function },
 *   visibility: string, organizer: boolean, uid?: string|null,
 * }} props
 */
export default function ModalityRegistrants({ tournament, modality, query, visibility, organizer, uid }) {
  const [busca, setBusca] = useState('');
  if (query.isLoading) return <V2Skeleton className="h-24 rounded-3xl" />;
  if (query.isError) {
    return (
      <V2ErrorState
        inline
        title={t('Não foi possível carregar os inscritos')}
        description={t('A conexão falhou. As inscrições continuam lá — tente de novo.')}
        onRetry={() => query.refetch?.()}
      />
    );
  }
  const registrations = query.data || [];
  const seats = modalitySeats(registrations, modality.max_entries);
  const { items, hidden, showsNames } = registrantsFor(registrations, { visibility, organizer, uid });
  const termo = busca.trim().toLowerCase();
  const nomeDe = (r) => r.label || [r.player_a_name, r.player_b_name].filter(Boolean).join(' / ') || t('Inscrição');
  const visiveis = termo ? items.filter((i) => nomeDe(i.registration).toLowerCase().includes(termo)) : items;

  const aviso = organizer
    ? t('Você organiza: vê todas as inscrições, com a situação. O público vê {oque}.', {
      oque: visibility === REGISTRANTS_VISIBILITY.ALL
        ? t('os nomes de todos')
        : visibility === REGISTRANTS_VISIBILITY.COUNT ? t('só os números') : t('os nomes dos confirmados'),
    })
    : hidden > 0
      ? (showsNames
        ? tn(hidden, 'Mais {n} inscrição aguardando pagamento ou na lista de espera.', 'Mais {n} inscrições aguardando pagamento ou na lista de espera.')
        // Sem nenhum nome à mostra, a frase de baixo da lista já diz isso.
        : items.length ? tn(hidden, 'A organização mostra só os números: {n} inscrição sem os nomes.', 'A organização mostra só os números: {n} inscrições sem os nomes.') : null)
      : null;

  return (
    <div className="space-y-4" data-dica="modalidade-inscritos">
      <ModalitySeatsSummary seats={seats} modality={modality} className="rounded-2xl border border-gray-100 bg-paper p-3" />
      {organizer && (
        <Link
          to={`/torneios/${tournament.id}/gerenciar?secao=inscricoes`}
          className="inline-block text-xs font-bold text-ink underline"
        >
          {t('Gerir inscrições')}
        </Link>
      )}
      {items.length > 8 && (
        <label className="relative block">
          <span className="sr-only">{t('Buscar inscrito')}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <V2Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={t('Buscar pelo nome')} className="pl-9" />
        </label>
      )}
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-gray-500">
          <Users className="h-4 w-4" />
          {seats.occupied + seats.waitlist === 0
            ? t('Ainda não há inscritos nesta modalidade.')
            : showsNames
              ? t('Os nomes aparecem aqui quando as inscrições forem confirmadas.')
              : t('A organização mostra só os números das inscrições, sem os nomes.')}
        </p>
      ) : (
        <ul className="space-y-2">
          {visiveis.map(({ registration: r, situation, mine, waitPosition }) => {
            const s = SITUACAO[situation] || SITUACAO.other;
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-paper p-3">
                <AvatarGroup size="sm" people={[{ name: r.player_a_name, photoUrl: r.player_a_photo }, ...(r.player_b_name ? [{ name: r.player_b_name, photoUrl: r.player_b_photo }] : [])]} />
                <span className="min-w-0 flex-1 text-sm text-ink">{nomeDe(r)}</span>
                {mine && <V2Badge tone="acid">{t('Você')}</V2Badge>}
                <V2Badge tone={s.tone}>
                  {situation === 'waitlist' && waitPosition ? t('{n}º da lista de espera', { n: waitPosition }) : t(s.label)}
                </V2Badge>
              </li>
            );
          })}
          {termo && visiveis.length === 0 && <li className="text-sm text-gray-500">{t('Ninguém com esse nome.')}</li>}
        </ul>
      )}
      {aviso && <p className="text-xs text-gray-500">{aviso}</p>}
    </div>
  );
}
