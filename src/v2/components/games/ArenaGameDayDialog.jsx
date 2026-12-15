/**
 * ArenaGameDayDialog — a arena marca (ou corrige) um dia de jogo no calendário.
 *
 * ## O que esta tela tem de diferente da do atleta
 *
 * O atleta marca um rachão: nome, data, hora. A arena está RESERVANDO A SI
 * MESMA — escolhe quadras, fecha horários para reserva de terceiros e define
 * quantas pessoas cabem. São decisões com consequência no calendário, e por
 * isso o formulário mostra o efeito enquanto se preenche, em vez de só avisar
 * depois que deu errado.
 *
 * ## As três decisões, nesta ordem
 *
 *  1. **quando e onde** — data, quadras e horário. O horário pode ser um só
 *     para o dia todo (o caso comum, um clique) ou um por quadra (o caso do
 *     "quadra 1 das 18h, quadra 2 das 20h"). O padrão é o comum;
 *  2. **quantas pessoas** — inscrição no dia (uma lista só) ou por quadra (uma
 *     lista por quadra), com limite ou sem limite nenhum;
 *  3. **quem conduz** — só a equipe da arena, ou também os inscritos.
 *
 * A conferência de choque de horário (contra reservas e contra outros dias de
 * jogo) mora no serviço: é ele que tem a lista real na mão no instante de
 * gravar. Aqui se mostra o erro que ele devolve.
 */

import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { LayoutGrid, Clock, Users, ShieldCheck, Info } from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { V2Button, V2Surface } from '@/v2/ui/primitives';
import { cn } from '@/core/lib/utils';
import { useGameDayFormatChoices } from '@/modules/games/hooks/useGameDayFormatChoices';
import {
  GAME_DAY_FORMAT, GAME_DAY_FORMAT_LABELS,
} from '@/modules/clubs/domain/gameDayFormats';
import {
  GAME_DAY_MANAGE_MODE, gameDayManageMode,
} from '@/modules/games/domain/gameDayRoles';
import {
  ARENA_SIGNUP_MODE, ARENA_SIGNUP_MODE_LABELS, ARENA_SIGNUP_MODE_HINTS,
  normalizeArenaGameDayInput, arenaGameDaySlots, arenaGameDaySingleWindow, arenaGameDaySports,
} from '@/modules/games/domain/arenaGameDay';
import { useArenaCourts } from '@/modules/arenas/hooks/useArenas';
import { sportOf } from '@/core/domain/sports';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { useArenaBookings } from '@/modules/arenas/hooks/useBookings';
import {
  useCreateArenaGameDay, useUpdateArenaGameDay,
} from '@/modules/games/hooks/useArenaGameDays';
import { t, tn } from '@/core/i18n';

const HORA_PADRAO = { start: '18:00', end: '22:00' };

/** Escolha em forma de cartão — some do caminho quando só há uma opção. */
function Escolha({ ativo, onClick, titulo, descricao, icone: Icone }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={ativo}
      className={cn(
        'flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors',
        ativo ? 'border-ink bg-ink/5' : 'border-gray-200 hover:border-ink/40',
      )}
    >
      {Icone && <Icone className={cn('mt-0.5 h-4 w-4 shrink-0', ativo ? 'text-ink' : 'text-gray-400')} />}
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">{titulo}</span>
        {descricao && <span className="mt-0.5 block text-xs leading-5 text-gray-500">{descricao}</span>}
      </span>
    </button>
  );
}

function estadoInicial(gameDay, courts) {
  if (gameDay) {
    const slots = arenaGameDaySlots(gameDay);
    const mesmo = arenaGameDaySingleWindow(gameDay);
    return {
      title: gameDay.title || '',
      date: gameDay.date || '',
      notes: gameDay.notes || '',
      format: gameDay.format || GAME_DAY_FORMAT.AMERICANO,
      signup_mode: gameDay.signup_mode === ARENA_SIGNUP_MODE.COURT
        ? ARENA_SIGNUP_MODE.COURT : ARENA_SIGNUP_MODE.DAY,
      capacity: gameDay.capacity ?? '',
      manage_mode: gameDayManageMode(gameDay),
      horarioUnico: mesmo,
      janela: mesmo && slots[0]
        ? { start: slots[0].start_time, end: slots[0].end_time }
        : { ...HORA_PADRAO },
      selecionadas: slots.map((s) => ({
        court_id: s.court_id,
        start_time: s.start_time,
        end_time: s.end_time,
        capacity: s.capacity ?? '',
      })),
    };
  }
  return {
    title: '',
    date: '',
    notes: '',
    format: GAME_DAY_FORMAT.AMERICANO,
    signup_mode: ARENA_SIGNUP_MODE.DAY,
    capacity: '',
    manage_mode: GAME_DAY_MANAGE_MODE.OWNER_ONLY,
    horarioUnico: true,
    janela: { ...HORA_PADRAO },
    // A arena quase sempre quer todas as quadras: já vêm marcadas.
    selecionadas: (courts || []).map((c) => ({
      court_id: c.id, start_time: HORA_PADRAO.start, end_time: HORA_PADRAO.end, capacity: '',
    })),
  };
}

export default function ArenaGameDayDialog({
  open, onOpenChange, arena, gameDay = null, onSaved,
}) {
  const arenaId = arena?.id;
  const editando = !!gameDay;
  const { data: courts = [], isError: falhouQuadras } = useArenaCourts(arenaId);
  const { data: bookings = [] } = useArenaBookings(arenaId);
  const criar = useCreateArenaGameDay(arenaId);
  const atualizar = useUpdateArenaGameDay(arenaId);
  // Formatos que se pode escolher — fonte ÚNICA (`gameDayFormatChoices`). O
  // formato que o dia JÁ tem entra sempre: desligar uma flag tira a opção de
  // CRIAR, nunca pode travar uma edição.
  const formatos = useGameDayFormatChoices({ current: editando ? gameDay?.format : null });

  const [form, setForm] = useState(() => estadoInicial(gameDay, courts));
  const [erros, setErros] = useState({});

  useEffect(() => {
    if (open) { setForm(estadoInicial(gameDay, courts)); setErros({}); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, gameDay, courts.length]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const marcada = (courtId) => form.selecionadas.some((s) => s.court_id === courtId);
  const alternarQuadra = (courtId) => {
    setForm((f) => (f.selecionadas.some((s) => s.court_id === courtId)
      ? { ...f, selecionadas: f.selecionadas.filter((s) => s.court_id !== courtId) }
      : {
        ...f,
        selecionadas: [...f.selecionadas, {
          court_id: courtId,
          start_time: f.janela.start,
          end_time: f.janela.end,
          capacity: '',
        }],
      }));
  };
  const mudarQuadra = (courtId, patch) => setForm((f) => ({
    ...f,
    selecionadas: f.selecionadas.map((s) => (s.court_id === courtId ? { ...s, ...patch } : s)),
  }));

  // Horário único: mexer na janela mexe em todas as quadras marcadas de uma vez.
  const mudarJanela = (patch) => setForm((f) => {
    const janela = { ...f.janela, ...patch };
    return {
      ...f,
      janela,
      selecionadas: f.horarioUnico
        ? f.selecionadas.map((s) => ({ ...s, start_time: janela.start, end_time: janela.end }))
        : f.selecionadas,
    };
  });

  const usarHorarioUnico = (unico) => setForm((f) => ({
    ...f,
    horarioUnico: unico,
    selecionadas: unico
      ? f.selecionadas.map((s) => ({ ...s, start_time: f.janela.start, end_time: f.janela.end }))
      : f.selecionadas,
  }));

  // Os esportes que TODAS as quadras marcadas recebem (docs/62, etapa 4).
  const esportes = useMemo(
    () => arenaGameDaySports(form.selecionadas, courts),
    [form.selecionadas, courts],
  );

  /** O que vai para o domínio — a tela guarda estado de tela, não de banco. */
  const paraEntrada = () => ({
    title: form.title,
    date: form.date,
    notes: form.notes,
    format: form.format,
    // Só na criação se escolhe: depois o esporte mora nas configurações do
    // dia, e editar aqui o mantém (a mesma conta do serviço).
    ...(editando
      ? { sport: sportOf(gameDay) }
      : (esportes.includes(form.sport) ? { sport: form.sport } : {})),
    signup_mode: form.signup_mode,
    capacity: form.capacity,
    manage_mode: form.manage_mode,
    arena_slots: form.selecionadas.map((s) => ({
      court_id: s.court_id,
      court_name: courts.find((c) => c.id === s.court_id)?.name || null,
      start_time: form.horarioUnico ? form.janela.start : s.start_time,
      end_time: form.horarioUnico ? form.janela.end : s.end_time,
      capacity: s.capacity,
    })),
  });

  const previa = useMemo(
    () => normalizeArenaGameDayInput(paraEntrada(), { courts }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [form, courts],
  );

  const salvar = async () => {
    const entrada = paraEntrada();
    const { valid, errors } = normalizeArenaGameDayInput(entrada, { courts });
    setErros(errors);
    if (!valid) { toast.error(Object.values(errors)[0]); return; }
    try {
      if (editando) {
        await atualizar.mutateAsync({ gameDayId: gameDay.id, input: entrada, courts, bookings });
        toast.success(t('Dia de jogo atualizado.'));
        onSaved?.(gameDay.id);
      } else {
        const { id } = await criar.mutateAsync({ input: entrada, arena, courts, bookings });
        toast.success(t('Dia de jogo criado. As quadras estão fechadas no calendário.'));
        onSaved?.(id);
      }
      onOpenChange(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar.'));
    }
  };

  const salvando = criar.isPending || atualizar.isPending;
  const porQuadra = form.signup_mode === ARENA_SIGNUP_MODE.COURT;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent sheet className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editando ? t('Editar dia de jogo') : t('Novo dia de jogo da arena')}</DialogTitle>
          <DialogDescription>
            {t('As quadras e os horários escolhidos ficam')} <strong>{t('fechados para reserva')}</strong> {t('no calendário da arena enquanto o dia de jogo existir.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-1">
          {/* 1 — identidade -------------------------------------------------- */}
          <div className="grid gap-3 sm:grid-cols-[1fr,170px]">
            <div>
              <Label htmlFor="agd-titulo">{t('Nome do dia de jogo')}</Label>
              <Input
                id="agd-titulo"
                value={form.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder={t('Sexta de Americano')}
                className={cn('mt-1', erros.title && 'border-red-400')}
              />
            </div>
            <div>
              <Label htmlFor="agd-data">{t('Data')}</Label>
              <Input
                id="agd-data"
                type="date"
                value={form.date}
                onChange={(e) => set({ date: e.target.value })}
                className={cn('mt-1', erros.date && 'border-red-400')}
              />
            </div>
          </div>

          {/* ⚠️ Formato e "quem conduz" aparecem só na CRIAÇÃO. Depois de
              criado, eles — junto com as quadras — vivem no cartão de
              configurações do próprio dia de jogo (`GameDaySettingsCard`), que
              é o mesmo no atleta, na arena e no clube. Dois lugares editando o
              mesmo campo divergem. As quadras e os horários RESERVADOS seguem
              aqui, na edição: são deste diálogo e de mais ninguém, porque é o
              que fecha a grade do calendário. */}
          {!editando && (
            <div>
              <Label htmlFor="agd-formato">{t('Formato')}</Label>
              <select
                id="agd-formato"
                value={form.format}
                onChange={(e) => set({ format: e.target.value })}
                className="mt-1 w-full rounded-2xl border border-gray-200 bg-paper-pure px-4 py-2.5 text-sm text-ink"
              >
                {formatos.map((f) => (
                  <option key={f} value={f}>{t(GAME_DAY_FORMAT_LABELS[f]) || f}</option>
                ))}
              </select>
            </div>
          )}

          {/* ESPORTE do dia: entre os que TODAS as quadras marcadas recebem. Com
              um só (a arena só de pickleball), nada aparece. */}
          {!editando && esportes.length > 1 && (
            <div>
              <Label>{t('Esporte')}</Label>
              <SportPicker
                className="mt-1"
                multiple={false}
                options={esportes}
                value={sportOf(previa.value)}
                onChange={(id) => set({ sport: id })}
                label={t('Esporte do dia de jogo')}
              />
            </div>
          )}

          {/* 2 — quadras e horários ------------------------------------------ */}
          <V2Surface as="section" variant="plano">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <LayoutGrid className="h-4 w-4 text-gray-400" /> {t('Quadras e horários')}
            </h3>

            {falhouQuadras ? (
              /* ⚠️ Mandar a arena "cadastrar as quadras" numa falha de rede é
                 mandá-la cadastrar de novo quadras que já existem. */
              <p className="mt-2 text-sm text-amber-700">
                {t('A lista de quadras não carregou. Tente de novo — suas quadras continuam lá.')}
              </p>
            ) : courts.length === 0 ? (
              <p className="mt-2 text-sm text-gray-500">
                {t('Esta arena ainda não tem quadras cadastradas. Cadastre as quadras em')}
                {' '}<strong>{t('Estrutura e preços → Quadras')}</strong> {t('antes de marcar um dia de jogo.')}
              </p>
            ) : (
              <>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <Escolha
                    ativo={form.horarioUnico}
                    onClick={() => usarHorarioUnico(true)}
                    icone={Clock}
                    titulo={t('Um horário para o dia todo')}
                    descricao={t('Todas as quadras começam e terminam juntas.')}
                  />
                  <Escolha
                    ativo={!form.horarioUnico}
                    onClick={() => usarHorarioUnico(false)}
                    icone={Clock}
                    titulo={t('Um horário por quadra')}
                    descricao={t('Cada quadra com o seu início e fim.')}
                  />
                </div>

                {form.horarioUnico && (
                  <div className="mt-3 flex flex-wrap items-end gap-3">
                    <div>
                      <Label htmlFor="agd-ini">{t('Início')}</Label>
                      <Input id="agd-ini" type="time" value={form.janela.start}
                        onChange={(e) => mudarJanela({ start: e.target.value })} className="mt-1 w-32" />
                    </div>
                    <div>
                      <Label htmlFor="agd-fim">{t('Fim')}</Label>
                      <Input id="agd-fim" type="time" value={form.janela.end}
                        onChange={(e) => mudarJanela({ end: e.target.value })} className="mt-1 w-32" />
                    </div>
                  </div>
                )}

                <ul className="mt-3 space-y-2">
                  {courts.map((c) => {
                    const escolhida = form.selecionadas.find((s) => s.court_id === c.id);
                    return (
                      <li key={c.id} className={cn(
                        'rounded-2xl border p-3 transition-colors',
                        escolhida ? 'border-ink/20 bg-paper-pure' : 'border-gray-100',
                      )}
                      >
                        <label className="flex cursor-pointer items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={marcada(c.id)}
                            onChange={() => alternarQuadra(c.id)}
                            className="h-4 w-4 rounded border-gray-300"
                          />
                          <span className="text-sm font-semibold text-ink">{c.name || t('Quadra')}</span>
                          {c.surface && <span className="text-xs text-gray-500">{c.surface}</span>}
                        </label>

                        {escolhida && !form.horarioUnico && (
                          <div className="mt-2 flex flex-wrap items-end gap-2 pl-7">
                            <div>
                              <Label htmlFor={`ini-${c.id}`} className="text-xs">{t('Início')}</Label>
                              <Input id={`ini-${c.id}`} type="time" value={escolhida.start_time || ''}
                                onChange={(e) => mudarQuadra(c.id, { start_time: e.target.value })}
                                className="mt-1 w-28" />
                            </div>
                            <div>
                              <Label htmlFor={`fim-${c.id}`} className="text-xs">{t('Fim')}</Label>
                              <Input id={`fim-${c.id}`} type="time" value={escolhida.end_time || ''}
                                onChange={(e) => mudarQuadra(c.id, { end_time: e.target.value })}
                                className="mt-1 w-28" />
                            </div>
                          </div>
                        )}

                        {escolhida && porQuadra && (
                          <div className="mt-2 pl-7">
                            <Label htmlFor={`cap-${c.id}`} className="text-xs">{t('Limite de atletas nesta quadra')}</Label>
                            <Input
                              id={`cap-${c.id}`} type="number" min="1" inputMode="numeric"
                              value={escolhida.capacity ?? ''}
                              onChange={(e) => mudarQuadra(c.id, { capacity: e.target.value })}
                              placeholder={t('sem limite')}
                              className="mt-1 w-36"
                            />
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {erros.arena_slots && <p className="mt-2 text-xs font-semibold text-red-500">{erros.arena_slots}</p>}
              </>
            )}
          </V2Surface>

          {/* 3 — inscrição ---------------------------------------------------- */}
          <V2Surface as="section" variant="plano">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <Users className="h-4 w-4 text-gray-400" /> {t('Como o atleta se inscreve')}
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {Object.values(ARENA_SIGNUP_MODE).map((m) => (
                <Escolha
                  key={m}
                  ativo={form.signup_mode === m}
                  onClick={() => set({ signup_mode: m })}
                  titulo={t(ARENA_SIGNUP_MODE_LABELS[m])}
                  descricao={t(ARENA_SIGNUP_MODE_HINTS[m])}
                />
              ))}
            </div>
            {!porQuadra && (
              <div className="mt-3">
                <Label htmlFor="agd-cap">{t('Limite de atletas no dia')}</Label>
                <Input
                  id="agd-cap" type="number" min="1" inputMode="numeric"
                  value={form.capacity} onChange={(e) => set({ capacity: e.target.value })}
                  placeholder={t('sem limite')} className="mt-1 w-40"
                />
                <p className="mt-1 text-xs text-gray-500">
                  {t('Deixe em branco para não limitar. O limite vale para a lista do dia inteiro.')}
                </p>
              </div>
            )}
          </V2Surface>

          {/* 4 — quem conduz --------------------------------------------------- */}
          {!editando && (
          <V2Surface as="section" variant="plano">
            <h3 className="flex items-center gap-2 font-display text-sm font-bold text-ink">
              <ShieldCheck className="h-4 w-4 text-gray-400" /> {t('Quem conduz o dia de jogo')}
            </h3>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Escolha
                ativo={form.manage_mode === GAME_DAY_MANAGE_MODE.OWNER_ONLY}
                onClick={() => set({ manage_mode: GAME_DAY_MANAGE_MODE.OWNER_ONLY })}
                titulo={t('Só a equipe da arena')}
                descricao={t('Sortear, criar e cancelar partidas, substituir atleta, lançar resultado e mexer na lista ficam com quem gerencia a arena.')}
              />
              <Escolha
                ativo={form.manage_mode === GAME_DAY_MANAGE_MODE.PARTICIPANTS}
                onClick={() => set({ manage_mode: GAME_DAY_MANAGE_MODE.PARTICIPANTS })}
                titulo={t('A equipe e os inscritos')}
                descricao={t('Os atletas inscritos também conduzem as partidas, na conta deles. Bom para um Play em que a turma se organiza sozinha.')}
              />
            </div>
          </V2Surface>
          )}

          <div>
            <Label htmlFor="agd-obs">{t('Observações (opcional)')}</Label>
            <textarea
              id="agd-obs" rows={2} value={form.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder={t('Traga sua raquete. Bolas por conta da arena.')}
              className="mt-1 w-full rounded-2xl border border-gray-200 bg-paper-pure px-4 py-2.5 text-sm text-ink"
            />
          </div>

          {/* O efeito no calendário, dito antes de acontecer. */}
          {previa.valid && (
            <p className="flex items-start gap-2 rounded-2xl bg-amber-50 px-3.5 py-2.5 text-xs leading-5 text-amber-800">
              <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {tn(previa.value.arena_slots.length, 'Uma quadra ficará fechada para reserva em {data}', '{n} quadras ficarão fechadas para reserva em {data}', { data: previa.value.date })}
                {arenaGameDaySingleWindow({ arena_slots: previa.value.arena_slots })
                  ? t(', das {inicio} às {fim}.', { inicio: previa.value.arena_slots[0].start_time, fim: previa.value.arena_slots[0].end_time })
                  : t(', cada uma no seu horário.')}
              </span>
            </p>
          )}
        </div>

        <DialogFooter>
          <V2Button variant="ghost" onClick={() => onOpenChange(false)} disabled={salvando}>{t('Cancelar')}</V2Button>
          <V2Button onClick={salvar} disabled={salvando || courts.length === 0}>
            {salvando ? t('Salvando…') : (editando ? t('Salvar') : t('Criar dia de jogo'))}
          </V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
