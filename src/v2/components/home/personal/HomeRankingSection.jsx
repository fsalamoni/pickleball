/**
 * "Ranking e duplas" na tela inicial — onde a pessoa está, sem abrir a tabela.
 *
 * Três leituras PEQUENAS, todas da própria pessoa: o documento do rating
 * nacional (já com a posição gravada pelo servidor), o documento do nível
 * 2.0–8.0 e as parcerias dela no ranking de duplas (`array-contains`). A
 * tabela inteira só é lida quando ela abre o ranking.
 */
import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Handshake, Medal, Sparkles } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useMyDoublesRankings, useMyPlayerRating, useSportRankingsOf } from '@/modules/rating/hooks/useRating';
import { DEFAULT_SPORT, sportLabel } from '@/core/domain/sports';
import { useSports } from '@/core/lib/useSports';
import { useActiveSport } from '@/core/lib/useActiveSport';
import { useDuprRatingForUid } from '@/modules/rating/hooks/useDuprRating';
import { useDuprMirror, useDuprMode } from '@/modules/rating/hooks/useDuprMode';
import { V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { HomeSection } from './HomeSection';
import { t, fmtNumero } from '@/core/i18n';

function fmt(n, casas = 0) {
  const v = Number(n);
  return Number.isFinite(v) ? fmtNumero(v, { minimumFractionDigits: casas, maximumFractionDigits: casas }) : '—';
}

function Tile({ to, icon: Icon, label, value, detail, carregando, falhou, onRetry }) {
  if (carregando) return <V2Skeleton className="h-28 rounded-3xl" />;
  if (falhou) return <V2ErrorState inline title={t('Não carregou: {oque}', { oque: label.toLowerCase() })} description="" onRetry={onRetry} />;
  return (
    <Link
      to={to}
      className="group flex min-w-0 flex-col justify-between rounded-3xl border border-gray-100 bg-paper p-4 transition-all hover:border-gray-300 hover:bg-paper-pure focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-acid/30"
    >
      <span className="flex items-center justify-between text-2xs font-bold uppercase tracking-wide text-gray-500">
        {label}
        <Icon className="h-4 w-4 text-ink" aria-hidden="true" />
      </span>
      <span className="mt-2 block font-display text-2xl font-black text-ink">{value}</span>
      <span className="mt-1 flex items-center justify-between gap-2 text-xs text-gray-500">
        <span className="truncate">{detail}</span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-gray-300 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden="true" />
      </span>
    </Link>
  );
}

/**
 * Quem está olhando OUTRO esporte (o esporte ativo, docs/62 §5O) vê o ranking
 * dele: a posição, o rating e os jogos, da linha `sport_rankings` da pessoa.
 * Os esportes nunca se misturam — o pickleball segue no quadro de sempre.
 */
function OutroEsporteRanking({ sport, reason }) {
  const { user } = useAuth();
  const q = useSportRankingsOf(user?.uid);
  const linha = (q.data || []).find((l) => l.sport === sport) || null;
  const nome = sportLabel(sport);
  return (
    <HomeSection id="ranking" icon={Medal} title={t('Ranking de {esporte}', { esporte: nome })} reason={reason} action={{ to: '/ranking', label: t('Ranking') }}>
      {!q.isLoading && !q.isError && !linha ? (
        <p className="text-sm text-gray-500">{t('Você ainda não tem jogos de {esporte} que contam no ranking.', { esporte: nome })}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <Tile to="/ranking" icon={Medal} label={t('Posição')} carregando={q.isLoading} falhou={q.isError} onRetry={q.refetch}
            value={linha ? `${linha.position}º` : '—'} detail={t('No ranking de {esporte}', { esporte: nome })} />
          <Tile to="/ranking" icon={Sparkles} label={t('Rating')} carregando={q.isLoading} falhou={q.isError} onRetry={q.refetch}
            value={linha ? fmt(linha.rating) : '—'} detail={t('Só com os jogos deste esporte')} />
          <Tile to="/meu-desempenho" icon={Handshake} label={t('Jogos')} carregando={q.isLoading} falhou={q.isError} onRetry={q.refetch}
            value={linha ? fmt(linha.games) : '—'} detail={linha ? t('{v}V – {d}D', { v: linha.wins || 0, d: linha.losses || 0 }) : ''} />
        </div>
      )}
    </HomeSection>
  );
}

export default function HomeRankingSection({ reason }) {
  const { active } = useActiveSport();
  const { enabled } = useSports();
  if (active && active !== DEFAULT_SPORT && enabled.includes(active)) return <OutroEsporteRanking sport={active} reason={reason} />;
  return <PickleballRanking reason={reason} />;
}

function PickleballRanking({ reason }) {
  const { user } = useAuth();
  // Com o DUPR oficial valendo, os dois primeiros quadros mostram o rating do
  // DUPR no lugar do rating próprio (que nem é consultado).
  const { ownRatingOff } = useDuprMode();
  const nacional = useMyPlayerRating({ enabled: !ownRatingOff });
  const nivel = useDuprRatingForUid(user?.uid, !ownRatingOff);
  const dupr = useDuprMirror(user?.uid, { enabled: ownRatingOff });
  const duplas = useMyDoublesRankings();

  const r = nacional.data;
  const n = nivel.data;
  const melhorDupla = (duplas.data || [])[0] || null;
  const parceiro = melhorDupla
    ? (melhorDupla.players || []).find((p) => (p.uid || p.id) !== user?.uid)?.name
    : null;
  const nivelDuplas = n && (n.doubles_games || 0) > 0 ? n.doubles_rating : null;
  const nivelSimples = n && (n.singles_games || 0) > 0 ? n.singles_rating : null;

  return (
    <HomeSection id="ranking" icon={Medal} title={t('Ranking e duplas')} reason={reason} action={{ to: '/ranking', label: t('Ranking') }}>
      <div className="grid gap-3 sm:grid-cols-3">
        {ownRatingOff ? (
          <>
            <Tile
              to={dupr.data?.verified ? '/ranking' : '/perfil/editar'}
              icon={BadgeCheck}
              label={t('DUPR duplas')}
              carregando={dupr.isLoading}
              falhou={dupr.isError}
              onRetry={dupr.refetch}
              value={dupr.data?.verified && dupr.data.doubles != null ? fmt(dupr.data.doubles, 3) : '—'}
              detail={dupr.data?.verified ? t('Rating oficial do DUPR') : t('Conecte a sua conta DUPR no perfil')}
            />
            <Tile
              to={dupr.data?.verified ? '/ranking' : '/perfil/editar'}
              icon={BadgeCheck}
              label={t('DUPR simples')}
              carregando={dupr.isLoading}
              falhou={dupr.isError}
              onRetry={dupr.refetch}
              value={dupr.data?.verified && dupr.data.singles != null ? fmt(dupr.data.singles, 3) : '—'}
              detail={dupr.data?.verified ? t('Rating oficial do DUPR') : t('Conecte a sua conta DUPR no perfil')}
            />
          </>
        ) : (
          <>
        <Tile
          to="/ranking"
          icon={Medal}
          label={t('Ranking nacional')}
          carregando={nacional.isLoading}
          falhou={nacional.isError}
          onRetry={nacional.refetch}
          value={r?.position ? `${r.position}º` : '—'}
          detail={r ? t('Rating {rating} · {v}V {d}D', { rating: fmt(r.rating), v: r.wins || 0, d: r.losses || 0 }) : t('Sem jogos publicados no ranking')}
        />
        <Tile
          to="/meu-desempenho"
          icon={Sparkles}
          label={t('Nível 2.0–8.0')}
          carregando={nivel.isLoading}
          falhou={nivel.isError}
          onRetry={nivel.refetch}
          value={nivelDuplas != null ? fmt(nivelDuplas, 2) : (nivelSimples != null ? fmt(nivelSimples, 2) : '—')}
          detail={nivelDuplas != null
            ? nivelSimples != null ? t('Duplas · simples {nivel}', { nivel: fmt(nivelSimples, 2) }) : t('Duplas')
            : (nivelSimples != null ? t('Simples') : t('Calculado com os jogos publicados'))}
        />
          </>
        )}
        <Tile
          to="/ranking/duplas"
          icon={Handshake}
          label={t('Melhor dupla')}
          carregando={duplas.isLoading}
          falhou={duplas.isError}
          onRetry={duplas.refetch}
          value={melhorDupla?.position ? `${melhorDupla.position}º` : '—'}
          detail={melhorDupla
            ? `${parceiro ? `${t('com {nome}', { nome: parceiro })} · ` : ''}${t('{v}V {d}D', { v: melhorDupla.wins || 0, d: melhorDupla.losses || 0 })}`
            : t('Jogue em dupla para entrar no ranking')}
        />
      </div>
    </HomeSection>
  );
}
