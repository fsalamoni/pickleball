/**
 * TRANSFERIR A INSCRIÇÃO para outra modalidade do mesmo torneio (docs/26 §23).
 * Aberto pela organização na aba Inscrições (ícone ⇄ na linha). Cada
 * modalidade aparece com o que IMPEDE a troca (e por quê) ou com os avisos —
 * a mesma conta (`checkTransfer`) que o serviço refaz com o banco relido.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { AlertTriangle, ArrowRightLeft, Ban, Info } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from '@/components/ui/dialog';
import { V2Button, V2ErrorState, V2Skeleton } from '@/v2/ui/primitives';
import { useMatchesByTournament, useTransferRegistration } from '@/modules/tournament/hooks/useTournament';
import { checkTransfer } from '@/modules/tournament/domain/registrationTransfer';
import { countOccupiedRegistrations, hasUnlimitedEntries } from '@/modules/tournament/domain/capacity';
import { t } from '@/core/i18n';

export default function TransferRegistrationDialog({ registration, modality, modalities = [], registrations = [], tournament, bagOn = false, onClose }) {
  const jogosQ = useMatchesByTournament(tournament.id);
  const transferir = useTransferRegistration();
  const [destino, setDestino] = useState(null);
  const nome = registration.label || [registration.player_a_name, registration.player_b_name].filter(Boolean).join(' / ');

  const opcoes = useMemo(() => modalities
    .filter((m) => m.id !== modality.id)
    .map((m) => ({
      modality: m,
      ocupadas: countOccupiedRegistrations(registrations.filter((r) => r.modality_id === m.id)),
      ...checkTransfer(registration, modality, m, { registrations, matches: jogosQ.data || [], bagOn }),
    })), [modalities, modality, registration, registrations, jogosQ.data, bagOn]);
  const escolhida = opcoes.find((o) => o.modality.id === destino) || null;

  const confirmar = () => {
    if (!escolhida || escolhida.blocked.length) return;
    transferir.mutate({ id: registration.id, toModalityId: escolhida.modality.id, bagOn }, {
      onSuccess: (r) => {
        toast.success(r?.status === 'waitlist'
          ? t('Inscrição transferida para {nome}, na lista de espera.', { nome: escolhida.modality.name })
          : t('Inscrição transferida para {nome}.', { nome: escolhida.modality.name }));
        onClose();
      },
      onError: (e) => toast.error(e?.message || t('Não foi possível transferir. Tente de novo.')),
    });
  };

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Transferir para outra modalidade')}</DialogTitle>
          <DialogDescription>
            {t('{nome} sai de {de}. Os jogadores, o contato e o pagamento continuam os mesmos.', { nome, de: modality.name })}
          </DialogDescription>
        </DialogHeader>

        {jogosQ.isLoading ? <V2Skeleton className="h-40 rounded-2xl" /> : jogosQ.isError ? (
          <V2ErrorState
            inline
            title={t('Não deu para conferir os jogos do torneio')}
            description={t('Sem eles não dá para saber se a inscrição já está numa chave.')}
            onRetry={jogosQ.refetch}
          />
        ) : opcoes.length === 0 ? (
          <p className="text-sm text-gray-500">{t('O torneio não tem outra modalidade.')}</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">{t('Modalidade de destino')}</legend>
            {opcoes.map((o) => {
              const travada = o.blocked.length > 0;
              const marcada = destino === o.modality.id;
              const vagas = hasUnlimitedEntries(o.modality.max_entries)
                ? t('{n} inscrição(ões) · vagas abertas', { n: o.ocupadas })
                : t('{n}/{max} vagas ocupadas', { n: o.ocupadas, max: o.modality.max_entries });
              return (
                <label
                  key={o.modality.id}
                  className={`block rounded-2xl border p-3 text-sm transition ${travada ? 'cursor-not-allowed border-gray-100 bg-paper text-gray-500'
                    : marcada ? 'cursor-pointer border-ink bg-paper' : 'cursor-pointer border-gray-200 hover:bg-paper'}`}
                >
                  <span className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="destino"
                      className="mt-1"
                      value={o.modality.id}
                      checked={marcada}
                      disabled={travada}
                      onChange={() => setDestino(o.modality.id)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-ink">{o.modality.name}</span>
                      <span className="block text-xs text-gray-500">{vagas}</span>
                      {travada && (
                        <span className="mt-1 flex gap-1.5 text-xs text-gray-600"><Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{o.blocked[0]}</span>
                      )}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
        )}

        {escolhida && escolhida.warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
            <p className="flex items-center gap-2 font-semibold"><Info className="h-4 w-4" aria-hidden="true" /> {t('Antes de transferir')}</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {escolhida.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          </div>
        )}
        {opcoes.length > 0 && opcoes.every((o) => o.blocked.length > 0) && (
          <p className="flex gap-2 text-sm text-gray-600"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />{t('Nenhuma modalidade recebe esta inscrição agora. O motivo aparece em cada uma.')}</p>
        )}

        <DialogFooter>
          <V2Button type="button" variant="ghost" onClick={onClose}>{t('Cancelar')}</V2Button>
          <V2Button type="button" onClick={confirmar} disabled={!escolhida || escolhida.blocked.length > 0 || transferir.isPending}>
            <ArrowRightLeft className="h-4 w-4" /> {transferir.isPending ? t('Transferindo…') : t('Transferir')}
          </V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
