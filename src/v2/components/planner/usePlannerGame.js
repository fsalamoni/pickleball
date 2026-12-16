/**
 * O esporte e o tipo de jogo do planejador (docs/62 §5K), dividido pelos
 * dois diálogos ("Sugerir modalidades" do evento e do torneio avulso).
 */
import { useState } from 'react';
import { isDefaultSport, sportField, startsInSingles } from '@/core/domain/sports';
import { useNewSportChoice } from '@/core/lib/useActiveSport';
import { planFormatChoices } from '@/modules/planner/domain/planner';
import { planBandCount } from '@/modules/planner/domain/sportPlan';

/**
 * O ESPORTE e o TIPO DE JOGO do planejamento (docs/62 §5K). Com um esporte só
 * liberado é o pickleball de sempre, em duplas, e nada aparece. Em outro
 * esporte dá para planejar jogo de simples; tênis de mesa e squash começam nele.
 */
export function usePlannerGame() {
  const novo = useNewSportChoice();
  const [escolha, setEscolha] = useState(null); // null = o tipo de jogo com que o esporte começa
  const { sport } = novo;
  const outroEsporte = !isDefaultSport(sportField(sport));
  const daySingles = startsInSingles(sport);
  const singles = outroEsporte && (escolha ?? daySingles);
  return {
    sport,
    options: novo.options,
    setSport: (id) => { novo.setSport(id); setEscolha(null); },
    singles,
    setSingles: setEscolha,
    outroEsporte,
    bands: planBandCount(sport),
    /** Os formatos que cabem neste esporte e tipo de jogo. */
    formatChoices: planFormatChoices({ singles, daySingles }),
  };
}
