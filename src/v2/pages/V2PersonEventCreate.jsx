/**
 * /eventos/criar — o evento de qualquer pessoa nasce RASCUNHO (docs/65 §2).
 * Só com a flag `events_for_all` (ou o admin); o servidor confere de novo.
 */
import React from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { t } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { V2BackLink, V2Page, V2PageIntro, V2Surface } from '@/v2/ui/primitives';
import { usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';
import PersonEventForm from '@/v2/components/events/person/PersonEventForm';

export default function V2PersonEventCreate() {
  const { isPlatformAdmin } = useAuth();
  const ligado = useFeatureFlag(FEATURE_FLAG.EVENTS_FOR_ALL);
  const navigate = useNavigate();
  const acao = usePersonEventAction();
  if (!ligado && !isPlatformAdmin) return <Navigate to="/eventos" replace />;

  const criar = (dados) => acao.mutate({ action: 'pe_create', ...dados }, {
    onSuccess: (r) => {
      toast.success(t('Evento criado em rascunho. Publique quando estiver pronto.'));
      navigate(`/eventos/${r.id}/gerir`);
    },
    onError: (e) => toast.error(e?.message || t('Não foi possível criar o evento.')),
  });

  return (
    <V2Page className="space-y-6">
      <V2BackLink to="/eventos?aba=meus">{t('Eventos')}</V2BackLink>
      <V2PageIntro title={t('Criar evento')} subtitle={t('Começa em rascunho: só você vê até publicar.')} className="mb-0" />
      <V2Surface>
        <PersonEventForm onSubmit={criar} enviando={acao.isPending} rotulo={t('Criar rascunho')} />
      </V2Surface>
    </V2Page>
  );
}
