import React from 'react';
import { useSearchParams } from 'react-router-dom';
import { List } from 'lucide-react';
import { V2Button } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';
import ModalityFinder from './ModalityFinder';

/** Parâmetro do endereço com a modalidade escolhida (contrato de link). */
export const PICKED_PARAM = 'modalidade';

/**
 * Abas Jogos e Ranking e página pública com muitas modalidades (flag
 * `tournament_modality_finder`, docs/63 §4): o explorador ESCOLHE uma
 * modalidade e só ela é desenhada — e só ela consulta jogos, ranking e
 * inscritos. A escolha mora no endereço (`?modalidade=`), então passa de
 * Jogos para Ranking, volta com o "voltar" do navegador e pode ser enviada.
 *
 * @param {{ modalities: object[], stats?: object, profile?: object|null, uid?: string|null,
 *   tournament?: object, children: (m: object) => React.ReactNode }} props
 */
export default function ModalityPicker({ modalities, stats, profile, uid, tournament, children }) {
  const [params, setParams] = useSearchParams();
  const escolhida = modalities.find((m) => m.id === params.get(PICKED_PARAM)) || null;

  const escolher = (m) => {
    const next = new URLSearchParams(params);
    if (m) next.set(PICKED_PARAM, m.id);
    else next.delete(PICKED_PARAM);
    setParams(next);
  };

  if (escolhida) {
    return (
      <div className="space-y-3">
        <V2Button type="button" variant="ghost" onClick={() => escolher(null)}>
          <List className="h-4 w-4" aria-hidden="true" />
          {t('Todas as modalidades')}
        </V2Button>
        {children(escolhida)}
      </div>
    );
  }
  return (
    <ModalityFinder
      modalities={modalities}
      stats={stats}
      profile={profile}
      uid={uid}
      tournament={tournament}
      onSelect={escolher}
    />
  );
}
