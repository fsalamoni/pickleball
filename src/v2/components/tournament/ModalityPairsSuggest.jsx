/**
 * "Sugerir duplas" numa modalidade de DUPLAS do torneio (docs/61 §13, flag
 * `format_planner`). As pessoas vêm de onde a organização já escolhe quem
 * inscrever: os participantes do evento (torneio de evento de clube) ou, para
 * o admin da plataforma, a lista de atletas — as mesmas fontes de
 * `ModalityRegistrationDialog`. Quem já está inscrito na modalidade não entra:
 * inscrição existente nunca é mexida.
 *
 * Implementar cria as inscrições em dupla pelo serviço de sempre
 * (`createRegistration`), uma a uma; se uma falhar (modalidade lotada, por
 * exemplo) as anteriores ficam e a tela diz quantas foram.
 */
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Users } from 'lucide-react';

import { V2Button } from '@/v2/ui/primitives';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useRegistrationPeople } from '@/modules/tournament/components/registrationPeople';
import { useAllPlatformUsers } from '@/modules/admin/hooks/usePlatformUsers';
import { useCreateRegistration } from '@/modules/tournament/hooks/useTournament';
import { useUnifiedLevels } from '@/modules/rating/hooks/useMyUnifiedLevel';
import { platformUserToPlayerFields } from '@/modules/tournament/domain/adminAthleteRegistration';
import { playerLevelValue } from '@/modules/tournament/domain/modalityLevel';
import { isDefaultSport } from '@/core/domain/sports';
import { MODALITY_FORMAT, REGISTRATION_STATUS } from '@/modules/tournament/domain/constants';
import { registrationIncludesUid } from '@/modules/tournament/domain/teamFormat';
import { playGenderOf } from '@/modules/athletes/domain/profileMeta';
import { t } from '@/core/i18n';

const FORA = new Set([REGISTRATION_STATUS.CANCELLED, REGISTRATION_STATUS.WITHDRAWN]);
const PairsSuggestDialog = lazy(() => import('@/v2/components/planner/PairsSuggestDialog'));

export default function ModalityPairsSuggest({ tournament, modality, registrations, isAdmin }) {
  const ligada = useFeatureFlag(FEATURE_FLAG.FORMAT_PLANNER);
  const { isPlatformAdmin } = useAuth();
  const doEvento = useRegistrationPeople();
  if (!ligada || !isAdmin || modality?.format !== MODALITY_FORMAT.DOUBLES || !(doEvento || isPlatformAdmin)) return null;
  return <Suggest tournament={tournament} modality={modality} registrations={registrations} doEvento={doEvento} />;
}

function Suggest({ tournament, modality, registrations, doEvento }) {
  const [aberto, setAberto] = useState(false);
  const plataforma = useAllPlatformUsers({ enabled: aberto && !doEvento });
  const fonte = useMemo(() => (doEvento ? doEvento.people : plataforma.data) || [], [doEvento, plataforma.data]);
  const criar = useCreateRegistration();

  // Quem já está numa inscrição ativa desta modalidade fica de fora.
  const livres = useMemo(() => fonte.filter((u) => u?.uid && !registrations.some(
    (r) => !FORA.has(r.status) && registrationIncludesUid(r, u.uid),
  )), [fonte, registrations]);
  // Noutro esporte o nível é o declarado NAQUELE esporte, nunca o do pickleball
  // (docs/62 §5I): a régua da plataforma nem é consultada.
  const outroEsporte = !isDefaultSport(modality);
  const { levels, isLoading: carregandoNiveis } = useUnifiedLevels(livres.map((u) => u.uid), { enabled: aberto && !outroEsporte });
  const porUid = useMemo(() => new Map(livres.map((u) => [u.uid, u])), [livres]);
  const people = useMemo(() => livres.map((u) => {
    const f = platformUserToPlayerFields(u, modality);
    return {
      id: u.uid,
      name: f.name,
      photo_url: f.photo_url || null,
      city: u.city || '',
      state: u.state || '',
      gender: playGenderOf(u),
      level: outroEsporte ? playerLevelValue(modality, f.level) : (Number.isFinite(levels[u.uid]) ? levels[u.uid] : null),
    };
  }), [livres, levels, modality, outroEsporte]);

  const carregando = doEvento ? Boolean(doEvento.isLoading) : plataforma.isLoading;
  const falhou = doEvento ? Boolean(doEvento.isError) : plataforma.isError;

  const jogador = (uid) => {
    const f = platformUserToPlayerFields(porUid.get(uid) || { uid }, modality);
    return { user_id: f.user_id, name: f.name, email: f.email, level: f.level || null, competition_gender: f.gender || null, photo_url: f.photo_url || null };
  };

  const gravar = async (pairs) => {
    let feitas = 0;
    try {
      for (const [a, b] of pairs) {
        // Uma de cada vez: o serviço confere vaga e janela a cada inscrição.
        await criar.mutateAsync({ tournament_id: tournament.id, modality_id: modality.id, player_a: jogador(a), player_b: jogador(b) });
        feitas += 1;
      }
    } catch (e) {
      const motivo = e?.message || t('erro desconhecido');
      throw new Error(feitas
        ? t('{feitas} de {total} dupla(s) inscritas. Parou em: {motivo}', { feitas, total: pairs.length, motivo })
        : motivo);
    }
    toast.success(t('{n} dupla(s) inscritas.', { n: feitas }));
  };

  return (
    <>
      <V2Button type="button" size="sm" variant="secondary" onClick={() => setAberto(true)} data-dica="torneio-sugerir-duplas">
        <Users className="mr-1 h-4 w-4" aria-hidden="true" /> {t('Sugerir duplas')}
      </V2Button>
      {aberto && (
        <Suspense fallback={null}>
          <PairsSuggestDialog
            open={aberto}
            onOpenChange={setAberto}
            description={doEvento
              ? t('Entre os participantes do evento que ainda não estão inscritos em {modalidade}.', { modalidade: modality.name })
              : t('Escolha os atletas que vão entrar em {modalidade}. Quem já está inscrito não aparece.', { modalidade: modality.name })}
            people={people}
            carregando={carregando || carregandoNiveis}
            falhou={falhou}
            onRetry={doEvento ? undefined : () => plataforma.refetch()}
            initialSelected={doEvento ? people.map((p) => p.id) : []}
            initialKind={modality.gender_category}
            implementLabel={t('Inscrever estas duplas')}
            confirmText={(n) => t('Inscrever {n} dupla(s) em {modalidade}? As inscrições já existentes não mudam.', { n, modalidade: modality.name })}
            onImplement={gravar}
          />
        </Suspense>
      )}
    </>
  );
}
