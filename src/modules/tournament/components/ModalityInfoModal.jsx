import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Info } from 'lucide-react';
import ModalityInfoContent from './ModalityInfoContent';
import { t } from '@/core/i18n';

export default function ModalityInfoModal({ modality, tournament, registrationsCount, sacola = null, open, onClose }) {
  if (!modality) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Info className="w-5 h-5 text-ink" /> {modality.name}
          </DialogTitle>
        </DialogHeader>
        <div className="max-h-[70vh] overflow-y-auto">
          <ModalityInfoContent
            modality={modality}
            tournament={tournament}
            registrationsCount={registrationsCount}
            sacola={sacola}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t('Fechar')}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
