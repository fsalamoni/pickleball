import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { V2Button } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import V2TutorialLauncher from '@/v2/components/tutorial/V2TutorialLauncher';
import { tutorialIdForGameDayFormat } from '@/modules/help/domain/tutorials';
import { cn } from '@/core/lib/utils';
import { GAME_DAY_VISIBILITY, GAME_DAY_VISIBILITY_LABELS, normalizePlayCourts } from '@/modules/games/domain/gameDay';
import { todayISO } from '@/modules/arenas/domain/calendar';
import {
  GAME_DAY_MANAGE_MODE, GAME_DAY_MANAGE_MODE_LABELS, GAME_DAY_MANAGE_MODE_HINTS,
} from '@/modules/games/domain/gameDayRoles';
import {
  GAME_DAY_FORMAT, GAME_DAY_FORMAT_LABELS, isPlayFormat,
  isAmericanoLiveFormat,
} from '@/modules/clubs/domain/gameDayFormats';
import { useCreateGameDay } from '@/modules/games/hooks/useGameDays';
import { useGameDayFormatChoices } from '@/modules/games/hooks/useGameDayFormatChoices';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { t } from '@/core/i18n';
import { useNewSportChoice } from '@/core/lib/useActiveSport';
import { SportPicker } from '@/v2/components/sports/SportChips';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeOf, placeQuery } from '@/core/domain/maps';

const EMPTY_FORM = {
  title: '', visibility: GAME_DAY_VISIBILITY.PRIVATE, date: '', time: '',
  location: '', city: '', state: '', notes: '', format: GAME_DAY_FORMAT.AMERICANO,
  play_courts: 1,
  manage_mode: GAME_DAY_MANAGE_MODE.OWNER_ONLY,
};

/**
 * Diálogo para CRIAR um dia de jogo (público/privado).
 *
 * ⚠️ Ele não edita. Depois de criado, tudo o que se muda num dia de jogo —
 * nome, data, local, visibilidade, formato, quadras e quem organiza — vive no
 * cartão "Configurações do dia de jogo" (`GameDaySettingsCard`), que ABRE na
 * própria tela e é o MESMO no atleta, na arena e no clube. Dois lugares
 * editando o mesmo campo divergem, e um modal transforma "ajustar uma coisa"
 * num desvio para outra tela.
 */
export default function CreateGameDayDialog({ open, onOpenChange, onCreated }) {
  const create = useCreateGameDay();
  const { userProfile } = useAuth();
  const playOn = true;

  // Na CRIAÇÃO, os padrões são: visibilidade pública + cidade/UF do usuário +
  // a data de HOJE (sem outra escolha, o dia de jogo é no dia em que é criado).
  const defaultsForNew = () => ({
    ...EMPTY_FORM,
    date: todayISO(),
    visibility: GAME_DAY_VISIBILITY.PUBLIC,
    city: userProfile?.city || '',
    state: (userProfile?.state || '').toUpperCase().slice(0, 2),
  });
  const [form, setForm] = useState(defaultsForNew);

  // Reabre sempre com os padrões do momento (cidade/UF do perfil).
  useEffect(() => {
    if (open) setForm(defaultsForNew());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, userProfile?.city, userProfile?.state]);

  // Formatos oferecidos na criação: fonte ÚNICA (`gameDayFormatChoices`).
  // Americano aprimorado, Mexicano e Rei da Quadra aparecem cada um com a sua
  // própria flag; o que já está no formulário nunca some da lista.
  const formatOptions = useGameDayFormatChoices({ current: form.format });
  const showFormatSelect = formatOptions.length > 1;
  // Quadras são configuráveis nos formatos organizados quadra a quadra. Depende
  // do FORMATO, não da flag, pela mesma razão acima.
  const mostrarQuadras = isPlayFormat(form.format) || isAmericanoLiveFormat(form.format);

  const set = (k, v) => setForm((s) => ({ ...s, [k]: v }));
  const busy = create.isPending;
  // ESPORTE do dia (docs/62, etapa 4): só pergunta com mais de um liberado.
  const esporte = useNewSportChoice();

  const handleSubmit = async () => {
    if (!form.title.trim()) { toast.error(t('Dê um nome ao seu dia de jogo.')); return; }
    if (!form.time) { toast.error(t('Informe o horário de início.')); return; }
    try {
      const { id } = await create.mutateAsync({ ...form, sport: esporte.sport });
      toast.success(
        form.visibility === GAME_DAY_VISIBILITY.PUBLIC
          ? t('Dia de jogo criado! Um convite foi publicado em "Procura-se jogo".')
          : t('Dia de jogo criado!'),
      );
      onCreated?.(id);
      onOpenChange(false);
      setForm(defaultsForNew());
    } catch (err) {
      toast.error(err?.message || t('Não foi possível criar o dia de jogo.'));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Novo dia de jogo')}</DialogTitle>
          <DialogDescription>
            {t('Organize sua rodada, convide atletas e (se quiser) publique os resultados no ranking.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div data-dica="dia-de-jogo-nome">
            <Label className="text-xs">{t('Nome*')}</Label>
            <Input value={form.title} onChange={(e) => set('title', e.target.value)} maxLength={80} placeholder={t('Ex.: Dia de jogo de sábado')} />
          </div>

          {esporte.options.length > 1 && (
            <div>
              <Label className="text-xs">{t('Esporte')}</Label>
              <SportPicker
                className="mt-1"
                multiple={false}
                options={esporte.options}
                value={esporte.sport}
                onChange={esporte.setSport}
                label={t('Esporte do dia de jogo')}
              />
            </div>
          )}

          <div data-dica="dia-de-jogo-visibilidade">
            <Label className="text-xs">{t('Visibilidade')}</Label>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {Object.values(GAME_DAY_VISIBILITY).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => set('visibility', v)}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left text-sm transition-colors',
                    form.visibility === v ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-600 hover:bg-paper',
                  )}
                >
                  {t(GAME_DAY_VISIBILITY_LABELS[v])}
                </button>
              ))}
            </div>
          </div>

          {/* Quem conduz o dia. Nasce RESTRITO — é o comportamento que a
              plataforma sempre teve, e abrir tem de ser uma escolha.

              ⚠️ Só na CRIAÇÃO. Depois de criado, isto — junto com formato e
              quadras — vive no cartão de configurações do próprio dia de jogo
              (`GameDaySettingsCard`), que é o mesmo no atleta, na arena e no
              clube. Dois lugares editando o mesmo campo divergem, e foi
              exatamente assim que o dia de jogo do clube ficou sem "quem
              organiza". */}
          <div data-dica="dia-de-jogo-quem-organiza">
            <Label className="text-xs">{t('Quem pode organizar as partidas')}</Label>
            <div className="mt-1 grid gap-2">
              {Object.values(GAME_DAY_MANAGE_MODE).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => set('manage_mode', m)}
                  aria-pressed={form.manage_mode === m}
                  className={cn(
                    'rounded-xl border px-3 py-2 text-left transition-colors',
                    form.manage_mode === m ? 'border-ink bg-ink text-white' : 'border-gray-200 hover:bg-paper',
                  )}
                >
                  <span className="block text-sm font-semibold">{t(GAME_DAY_MANAGE_MODE_LABELS[m])}</span>
                  <span className={cn('mt-0.5 block text-2xs', form.manage_mode === m ? 'text-white/70' : 'text-gray-500')}>
                    {t(GAME_DAY_MANAGE_MODE_HINTS[m])}
                  </span>
                </button>
              ))}
            </div>
            <p className="mt-1 text-2xs text-gray-500">
              {t('Editar o dia de jogo, arquivar, publicar no ranking e nomear organizadores continuam só com você.')}
            </p>
          </div>

          <div data-dica="dia-de-jogo-data">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="cgd-data" className="text-xs">{t('Data*')}</Label>
                <Input id="cgd-data" type="date" required value={form.date} onChange={(e) => set('date', e.target.value)} />
              </div>
              <div>
                <Label htmlFor="cgd-hora" className="text-xs">{t('Horário de início*')}</Label>
                <Input id="cgd-hora" type="time" required value={form.time} onChange={(e) => set('time', e.target.value)} />
              </div>
            </div>
            <p className="mt-1 text-2xs text-gray-500">
              {t('Sem outra data, o dia de jogo fica para hoje, o dia em que é criado.')}
            </p>
          </div>

          <div>
            <Label className="text-xs">{t('Local')}</Label>
            <Input value={form.location} onChange={(e) => set('location', e.target.value)} maxLength={160} placeholder={t('Arena, quadra, endereço…')} />
          </div>

          <div className="grid grid-cols-[1fr_auto] gap-3">
            <div>
              <Label className="text-xs">{t('Cidade')}</Label>
              <Input value={form.city} onChange={(e) => set('city', e.target.value)} maxLength={80} />
            </div>
            <div className="w-20">
              <Label className="text-xs">{t('UF')}</Label>
              <Input value={form.state} onChange={(e) => set('state', e.target.value)} maxLength={2} placeholder="SP" />
            </div>
          </div>

          {/* Prévia do "Como chegar" do dia (docs/66). */}
          {String(form.location || '').trim() &&<PlaceMap preview title={form.location} query={placeQuery(placeOf(form.location, form.city, form.state))} />}

          {showFormatSelect && (
            <div data-dica="dia-de-jogo-formato">
              <Label className="text-xs">{t('Formato do dia de jogo')}</Label>
              <select
                value={form.format}
                onChange={(e) => set('format', e.target.value)}
                className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {formatOptions.map((f) => (
                  <option key={f} value={f}>{t(GAME_DAY_FORMAT_LABELS[f])}</option>
                ))}
              </select>
              {playOn && isPlayFormat(form.format) && (
                <p className="mt-1 text-2xs text-gray-500">
                  {t('No Play, os jogos são criados por ordem de chegada, quadra a quadra, sem sorteio de grade e sem')}{' '}
                  {t('resultados. Ao concluir um jogo, o próximo entra automaticamente na quadra liberada.')}
                </p>
              )}
              {isAmericanoLiveFormat(form.format) && (
                <p className="mt-1 text-2xs leading-5 text-gray-500">
                  {t('No')} <strong>{t('Americano aprimorado')}</strong>{t(', as partidas são sorteadas')} <strong>{t('uma a uma')}</strong>{t(', quadra por quadra, sempre com quem está disponível naquele momento — usando as mesmas regras do Americano (duplas inéditas, adversários inéditos, participação e nível equilibrados). Cada partida tem')} <strong>{t('placar')}</strong>{t(', entra no ranking do dia e pode ir para o ranking da plataforma e o DUPR. Quem chega, sai ou pausa no meio do dia não bagunça nada.')}
                </p>
              )}
              {/* Tutorial do formato SELECIONADO, ainda na hora de escolher.
                  Sem ele, os tutoriais só existiriam depois de o dia estar
                  criado — tarde demais para ajudar na decisão.
                  `autoOpen` desligado: aqui é consulta, não boas-vindas. */}
              {tutorialIdForGameDayFormat(form.format) && (
                <div className="mt-2">
                  <V2TutorialLauncher
                    tutorialId={tutorialIdForGameDayFormat(form.format)}
                    label={t('Como funciona este formato')}
                    autoOpen={false}
                    // O dia ainda não existe: aqui é leitura para escolher o formato.
                    explicar
                  />
                </div>
              )}
            </div>
          )}

          {mostrarQuadras && (
            <div className="w-48">
              <Label htmlFor="cgd-quadras" className="text-xs">{t('Quadras disponíveis')}</Label>
              <V2NumberInput
                compacto
                id="cgd-quadras"
                min={1}
                max={12}
                value={form.play_courts}
                onChange={(e) => set('play_courts', normalizePlayCourts(e.target.value))}
                rotulo={t('Quadras disponíveis')}
              />
            </div>
          )}

          <div>
            <Label className="text-xs">{t('Observações (opcional)')}</Label>
            <textarea
              value={form.notes}
              onChange={(e) => set('notes', e.target.value)}
              rows={2}
              maxLength={1000}
              placeholder={t('Nível, valor da quadra, o que levar…')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>
        </div>

        <DialogFooter>
          <V2Button variant="ghost" onClick={() => onOpenChange(false)}>{t('Cancelar')}</V2Button>
          <V2Button onClick={handleSubmit} disabled={busy || !form.title.trim() || !form.time} data-dica="dia-de-jogo-confirmar">
            {busy ? t('Criando…') : t('Criar dia de jogo')}
          </V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
