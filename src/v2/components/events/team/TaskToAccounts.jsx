/**
 * "Lançar nas contas" a partir de uma tarefa com valor (docs/65 §8.7): o MESMO
 * formulário das contas do evento (`EntryForm`), já preenchido como PREVISÃO
 * (valor, título e prazo da tarefa). Quem pode é quem pode lançar nas contas;
 * o servidor (`eventFinance` `entry_add`) confere de novo. Cada "Lançar" cria
 * uma previsão nova: a tela das contas mostra o que já foi lançado.
 */
import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { EntryForm } from '@/v2/components/federations/manage/accounts/FedLedgerTab';
import { eventAccountsEntity } from '@/v2/components/federations/manage/accounts/accountsScope';
import { dateBR } from '@/modules/federations/domain/accounts';
import { t } from '@/core/i18n';
import { useToolText } from '@/v2/components/events/toolKind';

export default function TaskToAccounts({ alvo, tarefa, onClose }) {
  const tt = useToolText();
  const hoje = dateBR(Date.now());
  const preset = {
    planned: true,
    amount: (tarefa.amount_cents / 100).toFixed(2).replace('.', ','),
    description: tarefa.title,
    date: tarefa.due || hoje,
  };
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogTitle>{t('Lançar nas contas')}</DialogTitle>
        <DialogDescription>{tt('Vira uma previsão nas contas do evento. Quando for pago, toque em "Aconteceu" lá.')}</DialogDescription>
        <EntryForm federation={eventAccountsEntity(alvo, '')} hoje={hoje} preset={preset} onFechar={onClose} />
      </DialogContent>
    </Dialog>
  );
}
