/**
 * DUPLICAR o evento para a próxima edição (flag `event_operations`, docs/59
 * §9). O evento novo nasce como qualquer evento (`createClubEvent`: quem
 * duplica é quem cria e já entra confirmado); o servidor copia os ajustes —
 * vagas, financeiro (categorias, extras, Pix, tesoureiros), administradores,
 * lembretes e tarefas desmarcadas; e, se a pessoa escolher (`DuplicateChoices`,
 * docs/65 §7.1), a equipe, o quadro, os parceiros e o local. Datas, respostas,
 * pagamentos e lançamentos não vão: a tela leva direto às Datas do evento novo.
 */
import React, { useEffect, useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Copy } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { useCreateClubEvent } from '@/modules/clubs/hooks/useClubs';
import { manageAction } from '@/modules/events/services/eventManageService';
import { V2Button, V2Field, V2Input } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';
import { useDuplicateChoices } from './DuplicateChoices';

export default function EventDuplicateDialog({ event, clubId, open, onClose }) {
  const id = useId();
  const navigate = useNavigate();
  const criar = useCreateClubEvent(clubId);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  // O evento novo nasce sem datas: os prazos das tarefas ficam em branco.
  const escolhas = useDuplicateChoices({ semData: true });

  useEffect(() => { if (open) setTitle(event.title || ''); }, [open, event.title]);

  const duplicar = async (e) => {
    e.preventDefault();
    setBusy(true);
    let novo = null;
    try {
      novo = await criar.mutateAsync({
        title, description: event.description || '', type: event.type, location: event.location || '', visibility: event.visibility,
      });
      await manageAction('copy_from', { id: novo, from: event.id, include: escolhas.include });
      toast.success(t('Evento duplicado. Agora escolha as datas.'));
      onClose();
      navigate(`/clubes/${clubId}/eventos/${novo}/gerir?aba=datas`);
    } catch (err) {
      // O evento novo pode ter nascido sem os ajustes: leva até ele e diz.
      if (novo) {
        toast.error(t('O evento foi criado, mas os ajustes não foram copiados. Configure-os no evento novo.'));
        onClose();
        navigate(`/clubes/${clubId}/eventos/${novo}/gerir`);
      } else {
        toast.error(err.message || t('Não foi possível concluir. Tente de novo.'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !busy) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>{t('Duplicar evento')}</DialogTitle>
        <DialogDescription>
          {t('O evento novo leva a descrição, o local, as vagas, o financeiro (categorias, extras e Pix), os administradores, os lembretes e o que você marcar abaixo. Datas, respostas e pagamentos ficam neste.')}
        </DialogDescription>
        <form className="mt-4 space-y-4" onSubmit={duplicar}>
          <V2Field label={t('Nome do evento novo')} htmlFor={`${id}-t`} required>
            <V2Input id={`${id}-t`} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required />
          </V2Field>
          {escolhas.campos}
          <div className="flex flex-wrap justify-end gap-2">
            <V2Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{t('Cancelar')}</V2Button>
            <V2Button type="submit" disabled={busy || !title.trim()}>
              <Copy className="h-4 w-4" aria-hidden="true" /> {busy ? t('Duplicando…') : t('Duplicar')}
            </V2Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
