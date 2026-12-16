import React, { Suspense, lazy, useMemo } from 'react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useRegistrationsByTournament } from '@/modules/tournament/hooks/useTournament';
import { FINDER_MIN_MODALITIES, finderStatsFrom } from '@/modules/tournament/domain/modalityFinder';
import { t } from '@/core/i18n';

const ModalityPicker = lazy(() => import('./ModalityPicker'));

/**
 * As modalidades das abas Jogos e Ranking e da página pública.
 * Poucas modalidades (ou a flag desligada): todas empilhadas, como sempre.
 * Muitas: o explorador escolhe UMA, e só ela é desenhada e consulta o banco.
 *
 * @param {{ tournament: object, modalities: object[],
 *   renderModality: (m: object, picked: boolean) => React.ReactNode }} props
 *   `picked` = a modalidade foi escolhida no explorador (abre já aberta).
 */
export default function ModalitiesBrowse({ tournament, modalities, renderModality }) {
  const finderOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_MODALITY_FINDER);
  const pick = finderOn && modalities.length >= FINDER_MIN_MODALITIES;
  const { user, userProfile } = useAuth();
  // Uma consulta só, para "Suas modalidades" e as vagas — e só no explorador.
  const { data: registrations = [], isError } = useRegistrationsByTournament(pick ? tournament.id : null);
  const stats = useMemo(
    () => (pick ? finderStatsFrom(modalities, registrations, user?.uid, isError) : {}),
    [pick, modalities, registrations, user?.uid, isError],
  );

  if (!pick) return <div className="space-y-4">{modalities.map((m) => <React.Fragment key={m.id}>{renderModality(m, false)}</React.Fragment>)}</div>;
  return (
    <Suspense fallback={<p className="text-sm text-gray-500">{t('Carregando…')}</p>}>
      <ModalityPicker
        modalities={modalities}
        stats={stats}
        profile={user ? userProfile : null}
        uid={user?.uid || null}
        tournament={tournament}
      >
        {(m) => renderModality(m, true)}
      </ModalityPicker>
    </Suspense>
  );
}
