/**
 * "Encontrar jogadores" num esporte que não é o pickleball (docs/62 §5E).
 *
 * Quem aparece é quem DISSE que joga o esporte; a proximidade é pelo nível
 * declarado nele (`sportPlayers`). Rating e nível de pickleball não entram.
 */
import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Swords } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { sportLabel } from '@/core/domain/sports';
import { sportLevelLabel, sportLevelTerm } from '@/core/domain/sportLevels';
import { distanceLabel } from '@/core/domain/region';
import { useRegionalList } from '@/core/lib/useMyRegion';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { sportPlayers } from '@/modules/athletes/domain/sportPlayers';
import { useMyLevelFor } from '@/modules/rating/hooks/useMyLevelFor';
import { dayLevelScale } from '@/modules/games/domain/dayLevels';
import V2ChatLauncherButton from '@/v2/components/chat/V2ChatLauncherButton';
import RegionBar, { RegionEmptyHint } from '@/v2/components/region/RegionBar';
import {
  V2Avatar, V2Badge, V2EmptyState, V2ErrorState, V2FilterChip, V2Skeleton, V2Surface,
} from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function SportPlayersFinder({ sport }) {
  const { user } = useAuth();
  const { levelFor } = useMyLevelFor();
  const diretorio = useAthletes();
  const [pertoDoNivel, setPertoDoNivel] = useState(true);
  const [soRegiao, setSoRegiao] = useState(true);
  const esporte = sportLabel(sport);
  const meuNivel = levelFor({ sport });
  const temNivel = Number.isFinite(meuNivel);

  const pessoas = useMemo(
    () => sportPlayers(diretorio.data, { sport, uid: user?.uid, myLevel: meuNivel, closeOnly: pertoDoNivel }),
    [diretorio.data, sport, user?.uid, meuNivel, pertoDoNivel],
  );
  const regional = useRegionalList(pessoas, (p) => ({ city: p.city, state: p.state }), { ignorar: !soRegiao });
  const lista = regional.itens;

  if (diretorio.isLoading) return <V2Skeleton className="h-64 rounded-4xl" />;
  // Falha não é vazio: sem o diretório não dá para dizer que ninguém joga.
  if (diretorio.isError) {
    return (
      <V2Surface>
        <V2ErrorState title={t('Não foi possível carregar os jogadores')}
          description={t('Ninguém sumiu — só não conseguimos buscar a lista agora.')} onRetry={() => diretorio.refetch()} />
      </V2Surface>
    );
  }

  return (
    <>
      <V2Surface className="mb-8" data-dica="jogadores-filtros">
        <p className="text-sm text-gray-500">
          {temNivel ? (
            <>{t('Seu nível em {esporte}:', { esporte })} <strong className="text-ink">{dayLevelScale({ sport }).label(meuNivel)}</strong>.</>
          ) : (
            <>
              {t('Você ainda não disse o seu nível em {esporte} — por isso aparece todo mundo que joga.', { esporte })}{' '}
              <Link to="/perfil/editar#esportes" className="font-bold text-ink underline">{t('Dizer o meu nível')}</Link>
            </>
          )}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <V2FilterChip active={pertoDoNivel && temNivel} disabled={!temNivel} onClick={() => setPertoDoNivel((v) => !v)}>
            {t('Nível parecido (até 1 de diferença)')}
          </V2FilterChip>
          <V2FilterChip active={soRegiao} onClick={() => setSoRegiao((v) => !v)}>
            <MapPin className="h-3.5 w-3.5" /> {t('Na minha região')}
          </V2FilterChip>
        </div>
        {soRegiao && <RegionBar regional={regional} className="mt-4" nomeItens={[t('jogador'), t('jogadores')]} />}
      </V2Surface>

      {lista.length === 0 && regional.fora > 0 ? (
        <RegionEmptyHint regional={regional} oque={t('Nenhum jogador para os filtros atuais')} />
      ) : lista.length === 0 ? (
        <V2Surface>
          <V2EmptyState icon={Swords}
            title={pessoas.length === 0 && !(pertoDoNivel && temNivel)
              ? t('Ninguém marcou {esporte} no perfil ainda', { esporte })
              : t('Nenhum jogador para os filtros atuais')}
            description={t('Quem marca o esporte no perfil aparece aqui. Amplie a faixa de nível ou a sua região para ver mais gente.')} />
        </V2Surface>
      ) : (
        <div data-dica="jogadores-lista" className="grid gap-4 sm:grid-cols-2">
          {lista.map((p) => (
            <V2Surface key={p.id} variant="compacto" className="flex items-center gap-3">
              <V2Avatar name={p.platform_name} photoUrl={p.photo_url} size="lg" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold text-ink">{p.platform_name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
                  <V2Badge tone={p.sport_level ? 'acid' : 'neutral'}>
                    {p.sport_level
                      ? `${sportLevelTerm(sport)} · ${sportLevelLabel(sport, p.sport_level)}`
                      : t('Nível não informado')}
                  </V2Badge>
                  {[p.city, p.state].filter(Boolean).length > 0 && (
                    <span>
                      {[p.city, p.state].filter(Boolean).join(' / ')}
                      {distanceLabel(regional.infoDe(p)?.km) ? ` · ${distanceLabel(regional.infoDe(p)?.km)}` : ''}
                    </span>
                  )}
                </div>
              </div>
              <V2ChatLauncherButton athlete={p} size="sm" iconOnly />
            </V2Surface>
          ))}
        </div>
      )}
    </>
  );
}
