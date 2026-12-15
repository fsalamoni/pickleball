/**
 * Perfil → "Esportes que você joga" (docs/62 §5B): a pessoa marca os esportes
 * dela e declara o nível em cada um que não é pickleball.
 *
 * O cartão só existe quando há o que escolher: mais de um esporte liberado na
 * plataforma, ou a pessoa já tem outro esporte gravado (a flag tira a opção de
 * escolher, nunca esconde o que está gravado). Com as flags de esporte
 * desligadas e a pessoa só no pickleball, o perfil é o de sempre.
 *
 * Grava `users.sports` e `users.sport_levels` (opcionais; o espelho público
 * sai de `buildAthletePublicProfile`). Quem nunca salvou aqui não tem campo
 * nenhum: sem esporte gravado = pickleball.
 */
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useSports } from '@/core/lib/useSports';
import { normalizeSports, sportsOf, sportLevelsOf } from '@/core/domain/sports';
import { sportsFormErrors } from '@/core/lib/profileValidation';
import SportsFields from '@/v2/components/sports/SportsFields';
import { V2Button, V2Surface } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

export default function ProfileSportsCard() {
  const { userProfile, updateUserProfile } = useAuth();
  const { choicesFor } = useSports();
  const [form, setForm] = useState({ sports: [], levels: {} });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm({ sports: sportsOf(userProfile), levels: sportLevelsOf(userProfile) });
    setErrors({});
  }, [userProfile]);

  if (choicesFor(sportsOf(userProfile)).length < 2) return null;

  async function save() {
    const sports = normalizeSports(form.sports);
    const next = sportsFormErrors(sports, form.levels);
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setBusy(true);
    try {
      await updateUserProfile({ sports, sport_levels: sportLevelsOf({ sport_levels: form.levels }, sports) });
      toast.success(t('Esportes salvos.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar. Tente novamente.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <V2Surface
      collapsible
      collapseId="perfil-esportes"
      id="esportes"
      eyebrow={t('Esportes')}
      title={t('Esportes que você joga')}
      description={t('Marque todos os esportes que você joga. Eles aparecem no seu perfil e ajudam a mostrar o que é do seu esporte.')}
    >
      <div className="mt-5">
        <SportsFields
          sports={form.sports}
          levels={form.levels}
          gender={userProfile?.competition_gender}
          errors={errors}
          idPrefix="perfil-esporte"
          onChange={(v) => { setForm(v); setErrors({}); }}
        />
      </div>
      <div className="mt-5 flex justify-end">
        <V2Button onClick={save} disabled={busy}>{busy ? t('Salvando…') : t('Salvar esportes')}</V2Button>
      </div>
    </V2Surface>
  );
}
