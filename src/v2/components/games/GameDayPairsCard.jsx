/**
 * GameDayPairsCard — "Sugerir duplas" no dia de jogo (docs/61 §13, flag
 * `format_planner`). Montado dentro do `GameDayModule`, vale igual no atleta,
 * na arena e no clube.
 *
 * Grava o MESMO vínculo de dupla que já existe (`partner_id` mútuo), num lote
 * (`setPlayParticipantPartners`). Só aparece para quem conduz as partidas e
 * nos formatos em que a dupla vinculada vale (`formatHonorsFixedPairs`):
 * Mexicano e Rei da Quadra montam as duplas pela classificação.
 */
import React, { lazy, Suspense, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Users } from 'lucide-react';

import { V2Button } from '@/v2/ui/primitives';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { GAME_DAY_SECTION } from '@/v2/components/games/gameDaySections';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useGameDayRoles } from '@/modules/games/hooks/useGameDayRoles';
import { useGameDayParticipants, useSetPlayParticipantPartners } from '@/modules/games/hooks/useGameDays';
import { useParticipantLevels } from '@/modules/games/hooks/usePlayGroups';
import { formatHonorsFixedPairs } from '@/modules/games/domain/gameDayRules';
import { genderOfParticipant, withLevels } from '@/modules/games/domain/playGroups';
import { playLevelOrNull } from '@/modules/games/domain/gamePlay';
import { dayLevelScale } from '@/modules/games/domain/dayLevels';
import { t } from '@/core/i18n';

const PairsSuggestDialog = lazy(() => import('@/v2/components/planner/PairsSuggestDialog'));

export default function GameDayPairsCard({ gameDay }) {
  // Flag desligada ou formato que não usa dupla fixa: nem consulta nada.
  const ligada = useFeatureFlag(FEATURE_FLAG.FORMAT_PLANNER);
  if (!ligada || !gameDay?.id || !formatHonorsFixedPairs(gameDay.format)) return null;
  return <PairsCard gameDay={gameDay} />;
}

function PairsCard({ gameDay }) {
  const participantes = useGameDayParticipants(gameDay.id);
  const lista = useMemo(() => participantes.data || [], [participantes.data]);
  const { podeGerenciar } = useGameDayRoles(gameDay, lista);
  const [aberto, setAberto] = useState(false);
  const niveis = useParticipantLevels(lista, { enabled: podeGerenciar && aberto, gameDay });
  const vincular = useSetPlayParticipantPartners(gameDay.id);

  // Num dia de outro esporte o nível aparece com o NOME dele naquele esporte.
  const escala = useMemo(() => dayLevelScale(gameDay), [gameDay]);
  const people = useMemo(() => withLevels(lista, niveis.data).map((p) => {
    const level = playLevelOrNull(p);
    return {
      id: p.id,
      name: p.name || t('Atleta'),
      photo_url: p.photo_url || null,
      gender: genderOfParticipant(p),
      level,
      ...(escala.sport && level != null ? { levelLabel: escala.label(level) } : {}),
    };
  }), [lista, niveis.data, escala]);
  const combinadas = useMemo(() => {
    const ids = new Set(lista.map((p) => p.id));
    return lista
      .filter((p) => p.partner_id && ids.has(p.partner_id) && p.id < p.partner_id)
      .map((p) => [p.id, p.partner_id]);
  }, [lista]);

  if (!podeGerenciar) return null;
  const resumo = participantes.isSuccess
    ? t('{n} dupla(s) vinculada(s) · {p} participante(s)', { n: combinadas.length, p: lista.length })
    : null;

  return (
    <V2CollapsibleCard
      icon={Users}
      title={t('Sugerir duplas')}
      summary={resumo}
      dica="dia-sugerir-duplas"
      sectionId={GAME_DAY_SECTION.PAIRS}
      defaultCollapsed
    >
      <div className="space-y-3">
        <p className="text-xs leading-5 text-gray-500">
          {t('A plataforma sugere as duplas vinculadas do dia pelo nível de cada um (parelhas, nível parecido ou forte com iniciante). Você confere, troca quem quiser e só então grava. Quem estiver numa dupla nova perde o vínculo antigo.')}
        </p>
        <V2Button type="button" size="sm" onClick={() => setAberto(true)} disabled={!participantes.isSuccess || lista.length < 2}>
          <Users className="h-4 w-4" aria-hidden="true" /> {t('Sugerir duplas')}
        </V2Button>
      </div>
      {aberto && (
        <Suspense fallback={null}>
          <PairsSuggestDialog
            open={aberto}
            onOpenChange={setAberto}
            description={t('Entre os participantes deste dia de jogo.')}
            people={people}
            carregando={niveis.isLoading}
            initialSelected={people.map((p) => p.id)}
            initialFixed={combinadas}
            implementLabel={t('Vincular estas duplas')}
            confirmText={(n) => t('Vincular {n} dupla(s) neste dia de jogo? Elas passam a entrar juntas nas partidas.', { n })}
            onImplement={async (pairs) => {
              const r = await vincular.mutateAsync({ pairs });
              toast.success(r.changed ? t('Duplas vinculadas.') : t('As duplas já estavam assim.'));
            }}
          />
        </Suspense>
      )}
    </V2CollapsibleCard>
  );
}
