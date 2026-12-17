/**
 * Painel admin → Torneios → Listas padrão (`platform_settings/tournament_lists`,
 * docs/26 §22.4): a faixa etária e o nível que todo torneio oferece quando o
 * organizador fica com "Usar o padrão". Não depende da flag
 * `tournament_lists`: o admin prepara antes de ligar. Mudar o padrão não muda
 * nenhuma modalidade já criada.
 */
import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Cake, Layers } from 'lucide-react';
import { V2Button, V2ErrorState, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { AgeListEditor, LevelListEditor } from '@/v2/components/tournament/lists/ListEditors';
import { usePlatformTournamentLists, useSavePlatformTournamentLists } from '@/modules/tournament/hooks/useTournamentLists';
import { useSports } from '@/core/lib/useSports';
import { DEFAULT_SPORT } from '@/core/domain/sports';
import { modalityLevelOptions } from '@/modules/tournament/domain/modalityLevel';
import { DEFAULT_AGE_LIST } from '@/modules/tournament/domain/tournamentLists';
import { t } from '@/core/i18n';

export default function AdminTournamentListsTab() {
  const q = usePlatformTournamentLists();
  const salvar = useSavePlatformTournamentLists();
  const { enabled } = useSports();
  const [esporte, setEsporte] = useState(DEFAULT_SPORT);
  const [age, setAge] = useState(null);
  const [level, setLevel] = useState({});

  useEffect(() => {
    if (!q.isSuccess) return;
    setAge(q.data?.age?.items || [...DEFAULT_AGE_LIST]);
    setLevel(Object.fromEntries(Object.entries(q.data?.level || {}).map(([k, v]) => [k, v.items])));
  }, [q.isSuccess, q.data]);

  if (q.isLoading || (q.isSuccess && !age)) return <V2Skeleton className="h-40 rounded-3xl" />;
  if (q.isError) return <V2ErrorState onRetry={q.refetch} />;

  const opcoes = modalityLevelOptions({ sport: esporte });
  const nivel = level[esporte] || opcoes.map((o) => o.value);
  const gravar = async () => {
    try {
      await salvar.mutateAsync({
        age: { items: age },
        level: Object.fromEntries(Object.entries(level).filter(([, v]) => v?.length).map(([k, v]) => [k, { items: v }])),
      });
      toast.success(t('Listas padrão salvas. Valem para os torneios que usam o padrão.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar as listas padrão.'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-ink">{t('Listas padrão do torneio')}</h2>
        <p className="mt-1 max-w-3xl text-sm text-gray-500">
          {t('O que todo torneio oferece ao criar uma modalidade quando o organizador fica com "Usar o padrão" na aba Listas. Cada torneio pode ter a sua lista própria. Mudar o padrão não muda nenhuma modalidade já criada. Só aparece para os organizadores com a funcionalidade "Torneio — listas do torneio" ligada.')}
        </p>
      </div>
      <V2Surface className="p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2 font-bold text-ink"><Cake className="h-4 w-4" /> {t('Faixa etária')}</div>
        <AgeListEditor items={age} onChange={setAge} idPrefix="admin-lista-idade" />
      </V2Surface>
      <V2Surface className="p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2 font-bold text-ink"><Layers className="h-4 w-4" /> {t('Nível')}</div>
        {enabled.length > 1 && (
          <div className="mb-4"><SportPicker multiple={false} options={enabled} value={esporte} onChange={setEsporte} label={t('Esporte')} /></div>
        )}
        <LevelListEditor key={esporte} items={nivel} options={opcoes} idPrefix="admin-lista-nivel" onChange={(items) => setLevel((x) => ({ ...x, [esporte]: items }))} />
        {level[esporte] && (
          <V2Button type="button" size="sm" variant="ghost" className="mt-4" onClick={() => setLevel((x) => ({ ...x, [esporte]: null }))}>
            {t('Voltar às categorias de sempre')}
          </V2Button>
        )}
      </V2Surface>
      <div className="flex justify-end">
        <V2Button type="button" onClick={gravar} disabled={salvar.isPending || !age?.length}>
          {salvar.isPending ? t('Salvando…') : t('Salvar listas padrão')}
        </V2Button>
      </div>
    </div>
  );
}
