/**
 * DUPLICAR o evento de pessoa para a próxima edição (docs/65 §4.3): o evento
 * novo nasce pelo `pe_create` de sempre (rascunho, com a data que a pessoa
 * escolher aqui) e o servidor copia os ajustes (`copy_from`): mural,
 * financeiro, administradores e lembretes; e, se a pessoa escolher
 * (`DuplicateChoices`, docs/65 §7.1), a equipe, o quadro, os parceiros e o
 * local. Lista de convidados, respostas e pagamentos ficam neste.
 */
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { manageAction } from '@/modules/events/services/eventManageService';
import { usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';
import PersonEventForm from '@/v2/components/events/person/PersonEventForm';
import { t } from '@/core/i18n';
import { useDuplicateChoices } from '@/v2/components/events/ops/DuplicateChoices';

export default function PersonEventDuplicateDialog({ ev, open, onClose }) {
  const navigate = useNavigate();
  const acao = usePersonEventAction();
  const escolhas = useDuplicateChoices();

  const duplicar = async (dados) => {
    let novo = null;
    try {
      novo = (await acao.mutateAsync({ action: 'pe_create', ...dados, event: { ...dados.event, page: ev.page } })).id;
      await manageAction('copy_from', { kind: 'person_event', id: novo, from: ev.id, include: escolhas.include });
      toast.success(t('Evento duplicado em rascunho.'));
    } catch (err) {
      // O evento novo pode ter nascido sem os ajustes: leva até ele e diz.
      if (!novo) { toast.error(err.message || t('Não foi possível concluir. Tente de novo.')); return; }
      toast.error(t('O evento foi criado, mas os ajustes não foram copiados. Configure-os no evento novo.'));
    }
    onClose();
    navigate(`/eventos/${novo}/gerir`);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v && !acao.isPending) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{t('Duplicar evento')}</DialogTitle>
        <DialogDescription>
          {t('O evento novo nasce em rascunho e leva os dados, o mural, o financeiro, os administradores e os lembretes. Escolha a nova data e o que mais levar; a lista de convidados, as respostas e os pagamentos ficam neste.')}
        </DialogDescription>
        <div className="mt-4 space-y-4">
          {escolhas.campos}
          {open && <PersonEventForm inicial={ev} enviando={acao.isPending} rotulo={t('Duplicar')} onSubmit={duplicar} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}
