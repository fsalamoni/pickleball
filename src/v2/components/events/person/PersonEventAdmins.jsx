/**
 * ADMINISTRADORES do evento de pessoa (flag `events_for_all`, docs/65 §4.3):
 * quem criou escolhe até 10 contas da plataforma, que organizam o evento
 * como ela — participantes, programação, financeiro, presença, avisos —, mas
 * não trocam a lista nem excluem o evento. A lista vem do `pe_get`
 * (`role.admins`) e é gravada só pelo servidor (`pe_admins_set`).
 */
import React, { useState } from 'react';
import { toast } from 'sonner';
import { t } from '@/core/i18n';
import { V2Avatar, V2Button, V2Surface } from '@/v2/ui/primitives';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';

const MAX = 10;

export default function PersonEventAdmins({ ev, admins = [], owner = false }) {
  const acao = usePersonEventAction();
  const [lista, setLista] = useState(admins);
  const mudou = lista.map((p) => p.uid || p.user_id || p.id).join() !== admins.map((p) => p.uid).join();
  const dono = new Map([[ev.owner_uid, t('Quem criou o evento')]]);

  const salvar = () => acao.mutate({ action: 'pe_admins_set', id: ev.id, uids: lista.map((p) => p.uid || p.user_id || p.id) }, {
    onSuccess: () => toast.success(t('Administradores salvos.')),
    onError: (e) => toast.error(e?.message || t('Não foi possível salvar.')),
  });

  return (
    <V2Surface className="space-y-4" data-dica="evento-administradores">
      <h2 className="text-lg font-black text-ink">{t('Administradores')}</h2>
      <p className="text-sm text-gray-600">
        {t('Quem você escolher organiza o evento com você: participantes, programação, financeiro, presença e avisos. Só você troca esta lista e exclui o evento.')}
      </p>
      {owner ? (
        <>
          <PersonPicker multiple selecionados={lista} onChange={setLista} excluir={dono} max={MAX} diretorio="todos" />
          <div className="flex justify-end">
            <V2Button type="button" disabled={!mudou || acao.isPending} onClick={salvar}>{t('Salvar administradores')}</V2Button>
          </div>
        </>
      ) : admins.length === 0 ? (
        // A lista veio no `pe_get` que abriu a página: aqui não há consulta que falhe.
        <p className="text-sm text-gray-500">{t('Só quem criou o evento escolhe os administradores.')}</p>
      ) : (
        <ul className="divide-y divide-gray-100">
          {admins.map((p) => (
            <li key={p.uid} className="flex items-center gap-3 py-3">
              <V2Avatar name={p.name} photoUrl={p.photo} size="sm" />
              <span className="truncate text-sm font-semibold text-ink">{p.name}</span>
            </li>
          ))}
        </ul>
      )}
    </V2Surface>
  );
}
