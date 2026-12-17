/**
 * "Gerir como evento" (docs/65 §3) — na aba Geral do torneio BÁSICO, para quem
 * o criou: o servidor cria um evento de pessoa em rascunho com os dados do
 * torneio e liga os dois (`pe_attach_tournament`). Nada do torneio muda; dá
 * para voltar a básico pela aba Competições do evento.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarHeart } from 'lucide-react';
import { t } from '@/core/i18n';
import { V2Button, V2Surface } from '@/v2/ui/primitives';
import { usePersonEventTournamentAction } from '@/modules/events/hooks/usePersonEvents';

export default function TournamentAsEventCard({ tournament }) {
  const acao = usePersonEventTournamentAction();
  const navigate = useNavigate();
  const ligar = () => acao.mutate({ action: 'pe_attach_tournament', tournament_id: tournament.id }, {
    onSuccess: (res) => {
      toast.success(t('Evento criado em rascunho com os dados do torneio.'));
      navigate(`/eventos/${res.event_id}/gerir?aba=competicoes`);
    },
    onError: (e) => toast.error(e?.message || t('Não foi possível criar o evento.')),
  });
  return (
    <V2Surface data-dica="torneio-gerir-como-evento">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-2xl">
          <h4 className="flex items-center gap-2 text-xl font-semibold text-ink"><CalendarHeart className="h-5 w-5" aria-hidden="true" /> {t('Gerir como evento')}</h4>
          <p className="mt-2 text-sm leading-6 text-gray-500">
            {t('Coloque este torneio dentro de um evento seu: página do evento, convites, mural e financeiro, cada um ligado só se você quiser. Modalidades, inscrições e jogos continuam iguais, e dá para voltar a torneio básico depois.')}
          </p>
        </div>
        <V2Button type="button" onClick={ligar} disabled={acao.isPending}>{t('Gerir como evento')}</V2Button>
      </div>
    </V2Surface>
  );
}
