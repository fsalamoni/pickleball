import React, { useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { levelBracketOptions } from '@/core/domain/levelBrackets';
import { OPEN_GAME_FORMAT_LABELS, normalizeOpenGameInput } from '../domain/openGames.js';
import { useCreateOpenGame } from '../hooks/useOpenGames.js';
import { t } from '@/core/i18n';
import { DEFAULT_SPORT } from '@/core/domain/sports';
import { useNewSportChoice } from '@/core/lib/useActiveSport';
import { SportPicker } from '@/v2/components/sports/SportChips';

export default function CreateOpenGameDialog({ open, onOpenChange }) {
  const { user, userProfile } = useAuth();
  const create = useCreateOpenGame();
  const [date, setDate] = useState('');
  const [whenText, setWhenText] = useState('');
  const [city, setCity] = useState(userProfile?.city || '');
  const [stateUf, setStateUf] = useState(userProfile?.state || '');
  const [level, setLevel] = useState(userProfile?.leveling_level || '');
  const [format, setFormat] = useState('any');
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState({});
  // ESPORTE do convite: começa no esporte ativo da pessoa. Com um esporte só
  // liberado na plataforma não há pergunta, e o convite é o de sempre.
  const { sport, setSport, options: enabled } = useNewSportChoice();
  const dePickleball = sport === DEFAULT_SPORT;

  async function handleSubmit(e) {
    e.preventDefault();
    const input = { date, when_text: whenText, city, state: stateUf, level, format, notes, sport };
    const check = normalizeOpenGameInput(input);
    if (!check.valid) {
      setErrors(check.errors);
      return;
    }
    try {
      await create.mutateAsync({
        ...input,
        creator_name: userProfile?.platform_name || user?.displayName || null,
        creator_photo: userProfile?.photo_url || user?.photoURL || null,
      });
      toast.success(t('Convite publicado no mural.'));
      setDate('');
      setWhenText('');
      setNotes('');
      setErrors({});
      onOpenChange(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível publicar o convite.'));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('Procuro jogo')}</DialogTitle>
          <DialogDescription>{t('Publique um convite e encontre parceiros para jogar.')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="date">{t('Data')}</Label>
            <Input
              id="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="when_text">{t('Horário / descrição (opcional)')}</Label>
            <Input
              id="when_text"
              value={whenText}
              onChange={(e) => setWhenText(e.target.value)}
              placeholder={t('Ex.: 19h, manhã, tenho quadra reservada')}
              maxLength={100}
            />
            {errors.when_text && <p className="text-xs text-red-600">{errors.when_text}</p>}
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div className="space-y-2">
              <Label htmlFor="city">{t('Cidade')}</Label>
              <Input id="city" value={city} onChange={(e) => setCity(e.target.value)} maxLength={60} placeholder={t('Sua cidade')} />
              {errors.city && <p className="text-xs text-red-600">{errors.city}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="state">{t('UF')}</Label>
              <Input id="state" value={stateUf} onChange={(e) => setStateUf(e.target.value)} maxLength={2} placeholder="SP" className="w-16" />
            </div>
          </div>

          {enabled.length > 1 && (
            <div className="space-y-2">
              <Label>{t('Esporte')}</Label>
              <SportPicker multiple={false} options={enabled} value={sport} onChange={setSport} label={t('Esporte do convite')} />
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            {dePickleball && (
            <div className="space-y-2">
              <Label htmlFor="level">{t('Nível')}</Label>
              <select
                id="level"
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                <option value="">{t('Qualquer nível')}</option>
                {levelBracketOptions(level, { withOther: false }).map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="format">{t('Formato')}</Label>
              <select
                id="format"
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                {Object.entries(OPEN_GAME_FORMAT_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{t(label)}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">{t('Observações (opcional)')}</Label>
            <textarea
              id="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={400}
              rows={3}
              placeholder={t('Ex.: Tenho quadra reservada, procuro mais 2 pessoas nível intermediário.')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            />
          </div>

          <Button type="submit" disabled={create.isPending} className="w-full">
            {create.isPending ? t('Publicando…') : t('Publicar convite')}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
