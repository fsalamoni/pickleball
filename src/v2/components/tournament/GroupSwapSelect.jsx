import React, { useState } from 'react';
import { toast } from 'sonner';
import { V2Select } from '@/v2/ui/primitives';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useSwapGroupEntrants } from '@/modules/tournament/hooks/useTournament';
import { groupEntrantsOf, planGroupSwap } from '@/modules/tournament/domain/groupSwap';
import { t } from '@/core/i18n';

/**
 * "Trocar com…" do Editar grupos (docs/26 §18): escolhe alguém de OUTRO grupo
 * e os dois trocam de lugar. Antes de gravar, diz o que acontece com os jogos
 * — quantos são refeitos e quantos placares voltam a zero — pela MESMA conta
 * que o serviço usa para gravar (`planGroupSwap`).
 *
 * É um só componente para os dois ramos da aba de sorteio (fase única e
 * modalidade em várias fases).
 */
export default function GroupSwapSelect({
  tournamentId, modalityId, stageIndex = 0, groups, matches, entrant, groupName, labelOf, disabled = false,
}) {
  const swap = useSwapGroupEntrants();
  const [pendente, setPendente] = useState(null);
  const outros = (groups || []).filter((g) => g.name !== groupName);
  if (outros.length === 0) return null;

  const nome = labelOf(entrant);

  function escolher(ev) {
    const bId = ev.target.value;
    if (!bId) return;
    const plano = planGroupSwap(groups, matches, entrant.id, bId);
    if (!plano.ok) {
      toast.error(plano.error);
      return;
    }
    setPendente(plano);
  }

  async function confirmar() {
    if (!pendente) return;
    try {
      const res = await swap.mutateAsync({ tournamentId, modalityId, stageIndex, aId: pendente.a.id, bId: pendente.b.id });
      toast.success(t('Troca feita: {n} jogo(s) refeito(s) nos dois grupos.', { n: res.rebuilt }));
      setPendente(null);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível trocar de grupo.'));
    }
  }

  const outroNome = pendente ? labelOf(pendente.b) : '';

  return (
    <>
      <V2Select
        className="h-8 shrink-0 px-2 text-xs"
        value=""
        disabled={disabled || swap.isPending}
        onChange={escolher}
        aria-label={t('Trocar {v1} com alguém de outro grupo', { v1: nome })}
        title={t('Trocar com alguém de outro grupo')}
      >
        <option value="">{t('Trocar com…')}</option>
        {outros.map((g) => (
          <optgroup key={g.name} label={g.name}>
            {groupEntrantsOf(g).map((e) => (
              <option key={e.id} value={e.id}>{labelOf(e)}</option>
            ))}
          </optgroup>
        ))}
      </V2Select>

      <ConfirmDialog
        open={Boolean(pendente)}
        onOpenChange={(o) => !o && !swap.isPending && setPendente(null)}
        destructive={Boolean(pendente?.reset)}
        title={t('Trocar {a} e {b} de grupo?', { a: nome, b: outroNome })}
        description={pendente ? [
          t('{a} vai para o {to} e {b} vai para o {from}, cada um no lugar do outro.', {
            a: nome, b: outroNome, to: pendente.to, from: pendente.from,
          }),
          t('Os {n} jogo(s) dos dois nesses grupos são refeitos com a nova composição, nos mesmos horários e quadras. Os outros jogos, os placares deles e os demais grupos não mudam.', { n: pendente.matches.length }),
          pendente.reset > 0
            ? t('Atenção: {n} desses jogos já tinham placar e voltam a zero — o resultado foi com a outra pessoa e não vale para quem entra.', { n: pendente.reset })
            : '',
        ].filter(Boolean).join(' ') : ''}
        confirmLabel={t('Trocar e refazer os jogos')}
        loading={swap.isPending}
        onConfirm={confirmar}
      />
    </>
  );
}
