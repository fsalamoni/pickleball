/**
 * GameDaySettingsCard — TUDO o que dá para configurar num dia de jogo, num
 * cartão só, igual em toda origem.
 *
 * ## Os dois defeitos que isto corrige
 *
 * **(1) A configuração estava espalhada por três telas diferentes.** O dia de
 * jogo nasce em três lugares (atleta, arena, clube) e, depois de criado, era
 * configurado em três lugares distintos — diálogo do atleta, diálogo da arena,
 * cartão à mão do clube. Nos formatos de GRADE (o padrão de uma data de clube)
 * o número de quadras não aparecia em configuração nenhuma: existia só como um
 * campo transitório dentro do diálogo de sorteio, redigitado a cada sorteio.
 *
 * **(2) E ela estava espalhada DENTRO da própria tela.** "Quem organiza as
 * partidas" vivia no cartão *Organização*; formato e quadras, noutro cartão;
 * nome, data e local, atrás de um botão que abria um modal. Três lugares para
 * responder uma pergunta só — *como este dia funciona?* — e, pior, o modo de
 * gestão chegou a existir em DOIS deles ao mesmo tempo.
 *
 * Agora é um cartão, com três seções, montado **dentro do `GameDayModule`** —
 * então chega ao atleta, à arena e ao clube **por construção**, não por alguém
 * lembrar. E é um cartão que ABRE, não um modal: configurar é parte de
 * organizar o dia, não um desvio para outra tela.
 *
 * ## O que cada origem manda
 *
 * As duas primeiras seções são iguais em toda origem. A terceira —
 * identificação — pertence a quem é dono dela, e por isso muda:
 *
 * | | atleta | arena | clube |
 * |---|---|---|---|
 * | formato, quadras, quem organiza | aqui | aqui | aqui |
 * | nome, data, local, visibilidade | **aqui** | no diálogo da arena (com as quadras reservadas) | na DATA do evento |
 *
 * ⚠️ As **quadras** na arena são de LEITURA: lá elas não são um número solto —
 * são as quadras e horários efetivamente reservados no calendário, que fecham
 * a grade para reserva. Campo livre aqui desencontraria a contagem do dia das
 * quadras realmente bloqueadas.
 */

import React, { useEffect, useMemo, useState } from 'react';
import PersonPicker from '@/v2/components/people/PersonPicker';
import { toast } from 'sonner';
import {
  Settings2, Building2, UserPlus, X, Crown, ShieldCheck, Users, Check,
} from 'lucide-react';
import { Link } from 'react-router-dom';

import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { UserAvatar } from '@/components/ui/user-avatar';
import { V2Button, V2Badge, V2Input, V2Select, V2Textarea } from '@/v2/ui/primitives';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { cn } from '@/core/lib/utils';
import { GAME_DAY_SECTION } from '@/v2/components/games/gameDaySections';
import {
  GAME_DAY_FORMAT, GAME_DAY_FORMAT_LABELS, isCourtByCourtFormat,
  formatHasScores,
} from '@/modules/clubs/domain/gameDayFormats';
import {
  GAME_DAY_MANAGE_MODE, GAME_DAY_MANAGE_MODE_LABELS, GAME_DAY_MANAGE_MODE_HINTS,
  gameDayManageMode, gameDayAdminList,
} from '@/modules/games/domain/gameDayRoles';
import {
  normalizePlayCourts, GAME_DAY_VISIBILITY, GAME_DAY_VISIBILITY_LABELS, gameDayCreationDate,
} from '@/modules/games/domain/gameDay';
import { parseCourtNumbers, courtNumbersText } from '@/core/domain/courtNumbers';
import { formatDateShortBR } from '@/modules/arenas/domain/calendar';
import { isArenaGameDay } from '@/modules/games/domain/arenaGameDay';
import { arenaGameDayEditLink, isOpenMatchGameDay } from '@/modules/arenas/domain/openMatchGameDay';
import { isClubGameDay } from '@/modules/games/domain/clubGameDay';
import { isLinkedGameDay, linkLabel } from '@/modules/games/domain/gameDayLink';
import GameDayLinkSection from '@/v2/components/games/GameDayLinkSection';
import {
  useGameDayGames, useGameDayParticipants, useUpdateGameDay,
  useAddGameDayAdmin, useRemoveGameDayAdmin, useSetGameDayManageMode,
} from '@/modules/games/hooks/useGameDays';
import { useGameDayRoles } from '@/modules/games/hooks/useGameDayRoles';
import { useAthletes } from '@/modules/athletes/hooks/useAthletes';
import { useGameDayFormatChoices } from '@/modules/games/hooks/useGameDayFormatChoices';
import { duprBucket } from '@/modules/rating/domain/duprPolicy';
import DuprSubmitChoice from '@/v2/components/rating/DuprSubmitChoice';
import { isDefaultSport, sportLabel, sportOf } from '@/core/domain/sports';
import { deuceChoices, scoringFormats, scoringOf } from '@/core/domain/sportScoring';
import { useSports } from '@/core/lib/useSports';
import { useArenaCourts } from '@/modules/arenas/hooks/useArenas';
import { arenaGameDaySports } from '@/modules/games/domain/arenaGameDay';
import { t, tn } from '@/core/i18n';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeOf, placeQuery } from '@/core/domain/maps';

const CAMPOS_DE_IDENTIDADE = [
  'title', 'visibility', 'date', 'time', 'location', 'city', 'state', 'notes',
];

function identidadeDe(gameDay) {
  return {
    title: gameDay?.title || '',
    visibility: gameDay?.visibility || GAME_DAY_VISIBILITY.PRIVATE,
    date: gameDay?.date || '',
    time: gameDay?.time || '',
    location: gameDay?.location || '',
    city: gameDay?.city || '',
    state: gameDay?.state || '',
    notes: gameDay?.notes || '',
  };
}

/**
 * @param {{ gameDay: object }} props
 */
export default function GameDaySettingsCard({ gameDay }) {
  const gdId = gameDay?.id || null;
  // Mesma chave de React Query que o organizador logo abaixo já usa: volta do
  // cache, sem consulta nova.
  const { data: participants = [] } = useGameDayParticipants(gdId);
  const { podeConfigurar, ehCriador, ehAdminDaPlataforma } = useGameDayRoles(gameDay, participants);
  // ⚠️ FALHA não é "nenhum jogo": com a consulta caída a tela liberaria a troca
  // de formato num dia que JÁ TEM partidas — o que apaga rodada disputada.
  // Estado desconhecido não habilita comando.
  const { data: games = [], isError: falhouJogos } = useGameDayGames(gdId);
  const { data: athletes = [], isError: falhouAtletas } = useAthletes();

  const update = useUpdateGameDay();
  const setMode = useSetGameDayManageMode(gdId);
  const addAdmin = useAddGameDayAdmin(gdId);
  const removeAdmin = useRemoveGameDayAdmin(gdId);
  // Formatos que se pode escolher — fonte ÚNICA (`gameDayFormatChoices`):
  // cada formato opcional com a sua flag, e o formato que o dia JÁ TEM sempre
  // presente (flag desligada tira a opção de ESCOLHER, nunca a de manter o
  // que está gravado). Chamado antes do retorno antecipado: regra dos hooks.
  const opcoesDeFormato = useGameDayFormatChoices({
    current: gameDay?.format || GAME_DAY_FORMAT.AMERICANO,
  });

  // ESPORTE do dia (docs/62, etapa 4). No dia da ARENA a escolha é entre os
  // esportes que as quadras do dia recebem; nos outros, entre os liberados. O
  // esporte que o dia já tem entra sempre (a flag não esconde o que está gravado).
  const { choicesFor } = useSports();
  const { data: quadrasDaArena } = useArenaCourts(gameDay?.arena_id || null);
  const esporteAtual = sportOf(gameDay);
  const opcoesDeEsporte = gameDay?.arena_id
    ? [...new Set([...arenaGameDaySports(gameDay.arena_slots, quadrasDaArena || []), esporteAtual])]
    : choicesFor([esporteAtual]);

  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(null);
  const [identidade, setIdentidade] = useState(() => identidadeDe(gameDay));
  const [editandoIdentidade, setEditandoIdentidade] = useState(false);

  // Re-sincroniza quando o documento muda por fora (outra aba, outro
  // organizador) — mas NUNCA no meio de uma edição, que apagaria o que a
  // pessoa está digitando.
  useEffect(() => {
    if (!editandoIdentidade) setIdentidade(identidadeDe(gameDay));
  }, [gameDay, editandoIdentidade]);

  const perfilPorUid = useMemo(() => {
    const mapa = new Map();
    (athletes || []).forEach((a) => { if (a?.uid) mapa.set(a.uid, a); });
    (participants || []).forEach((p) => {
      if (p?.user_id && !mapa.has(p.user_id)) {
        mapa.set(p.user_id, { platform_name: p.name, photo_url: p.photo_url });
      }
    });
    if (gameDay?.created_by && !mapa.has(gameDay.created_by)) {
      mapa.set(gameDay.created_by, {
        platform_name: gameDay.creator_name, photo_url: gameDay.creator_photo,
      });
    }
    return mapa;
  }, [athletes, participants, gameDay?.created_by, gameDay?.creator_name, gameDay?.creator_photo]);

  const organizadores = useMemo(
    () => gameDayAdminList(gameDay, perfilPorUid),
    [gameDay, perfilPorUid],
  );
  const jaOrganizam = useMemo(() => new Set(organizadores.map((o) => o.uid)), [organizadores]);
  const candidatos = useMemo(
    () => (athletes || [])
      .filter((a) => a?.uid && !jaOrganizam.has(a.uid))
      .map((a) => ({ uid: a.uid, name: a.platform_name || 'Atleta', photo_url: a.photo_url || null })),
    [athletes, jaOrganizam],
  );

  if (!gdId || !podeConfigurar) return null;

  const daArena = isArenaGameDay(gameDay);
  const doClube = isClubGameDay(gameDay);
  // A identidade é editada aqui só quando ESTA origem manda nela. Na arena são
  // as quadras e horários reservados que definem o dia; no clube, a DATA do
  // evento. Dois lugares editando o mesmo campo divergem.
  const identidadeAqui = !daArena && !doClube;

  const format = gameDay.format || GAME_DAY_FORMAT.AMERICANO;
  const quadras = normalizePlayCourts(gameDay.play_courts);
  const modo = gameDayManageMode(gameDay);
  const temPartidas = games.length > 0;
  const formatoTravado = temPartidas || falhouJogos || update.isPending;
  const nomeados = organizadores.filter((o) => !o.criador).length;
  // Dia vinculado a clube/arena: sempre público (nunca exclusivo de membros).
  const vinculado = isLinkedGameDay(gameDay);


  // O PLACAR do esporte (docs/62 §5F): só nos outros esportes, e só em formato
  // que guarda resultado. No pickleball o placar é o de sempre, sem escolha.
  const placar = scoringOf(gameDay);
  const formatosDePlacar = formatHasScores(format) ? scoringFormats(esporteAtual) : [];
  const regrasDoEmpate = deuceChoices(esporteAtual, placar.format);

  const gravar = async (patch, sucesso) => {
    try {
      await update.mutateAsync({ id: gdId, patch });
      if (sucesso) toast.success(sucesso);
      return true;
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar.'));
      return false;
    }
  };

  const trocarFormato = (novo) => {
    if (!novo || novo === format) return;
    // `play_courts` vai junto para o dia nunca ficar sem contagem de quadras ao
    // virar um formato que precisa dela.
    gravar({ format: novo, play_courts: quadras }, t('Formato alterado.'));
  };

  const trocarQuadras = (valor) => {
    const n = normalizePlayCourts(valor);
    if (n === quadras) return;
    gravar({ play_courts: n }, tn(n, '{n} quadra neste dia.', '{n} quadras neste dia.'));
  };

  // Quais quadras do LOCAL o dia usa (docs/25 §17): a 1ª quadra do dia é a
  // primeira da lista. Vazio volta ao "Quadra 1…N" de sempre.
  const numerosQuadras = Array.isArray(gameDay.court_numbers) ? gameDay.court_numbers : null;
  const trocarNumeros = (texto) => {
    const { numbers, invalid } = parseCourtNumbers(texto);
    if (invalid.length) {
      toast.error(t('Não entendi: {itens}. Use os números das quadras, de 1 a 50.', { itens: invalid.join(', ') }));
      return;
    }
    const novo = numbers.length ? numbers.slice(0, 12) : null;
    if (courtNumbersText(novo) === courtNumbersText(numerosQuadras)) return;
    gravar(
      { court_numbers: novo },
      novo
        ? tn(novo.length, 'Quadra {lista} neste dia.', 'Quadras {lista} neste dia.', { lista: courtNumbersText(novo) })
        : t('Quadras numeradas de 1 em diante.'),
    );
  };

  const trocarModo = async (novo) => {
    if (novo === modo) return;
    try {
      await setMode.mutateAsync(novo);
      toast.success(novo === GAME_DAY_MANAGE_MODE.PARTICIPANTS
        ? t('Agora qualquer participante pode organizar as partidas.')
        : (ehCriador
          ? t('Só você e os organizadores que nomear podem conduzir as partidas.')
          : t('Só quem organiza e os organizadores nomeados podem conduzir as partidas.')));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível mudar o modo.'));
    }
  };

  const nomear = async (pessoa) => {
    try {
      await addAdmin.mutateAsync(pessoa.uid);
      toast.success(t('{nome} agora organiza este dia de jogo.', { nome: pessoa.name }));
      setPickerOpen(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível nomear.'));
    }
  };

  const remover = async (uid) => {
    try {
      await removeAdmin.mutateAsync(uid);
      toast.success(t('Organizador removido. Ele continua participando do dia de jogo.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível remover.'));
    }
  };

  const salvarIdentidade = async () => {
    if (!identidade.title.trim()) { toast.error(t('Dê um nome ao dia de jogo.')); return; }
    if (!identidade.time) { toast.error(t('Informe o horário de início.')); return; }
    const patch = {};
    CAMPOS_DE_IDENTIDADE.forEach((k) => { patch[k] = identidade[k]; });
    const ok = await gravar(patch, t('Dia de jogo atualizado.'));
    if (ok) setEditandoIdentidade(false);
  };

  const setCampo = (k, v) => {
    setEditandoIdentidade(true);
    setIdentidade((s) => ({ ...s, [k]: v }));
  };

  const resumo = [
    t(GAME_DAY_FORMAT_LABELS[format]) || format,
    numerosQuadras
      ? tn(numerosQuadras.length, 'Quadra {lista}', 'Quadras {lista}', { lista: courtNumbersText(numerosQuadras) })
      : tn(quadras, '{n} quadra', '{n} quadras'),
    modo === GAME_DAY_MANAGE_MODE.PARTICIPANTS
      ? t('Aberto a todos')
      : ehCriador
        ? (nomeados > 0 ? t('Só você e mais {n}', { n: nomeados }) : t('Só você'))
        : (nomeados > 0 ? t('Quem organiza e mais {n}', { n: nomeados }) : t('Só quem organiza')),
    ...(vinculado ? [t('Vinculado a {destino}', { destino: linkLabel(gameDay) })] : []),
  ].join(' · ');

  return (
    <V2CollapsibleCard
      icon={Settings2}
      title={t('Configurações do dia de jogo')}
      summary={resumo}
      dica="dia-de-jogo-config"
      sectionId={GAME_DAY_SECTION.SETTINGS}
      defaultCollapsed
    >
      <div className="space-y-6">
        {ehAdminDaPlataforma && (
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {t('Você está ajustando o dia de jogo de {nome} como administrador da plataforma. Cada mudança fica registrada na auditoria com o seu nome.', { nome: gameDay.creator_name || t('outra pessoa') })}
          </p>
        )}
        {/* ------------------------------------------------- 1. como se joga */}
        <section className="space-y-3">
          <h3 className="text-sm font-semibold text-ink">{t('Como se joga')}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`gds-fmt-${gdId}`}>{t('Formato')}</Label>
              <V2Select
                id={`gds-fmt-${gdId}`}
                className="disabled:bg-paper disabled:text-gray-500"
                value={format}
                disabled={formatoTravado}
                onChange={(e) => trocarFormato(e.target.value)}
              >
                {opcoesDeFormato.map((v) => (
                  <option key={v} value={v}>{t(GAME_DAY_FORMAT_LABELS[v]) || v}</option>
                ))}
              </V2Select>
              {falhouJogos ? (
                <p className="text-xs text-amber-700">
                  {t('A lista de partidas não carregou, então não dá para saber se este dia já tem jogos. Trocar o formato agora poderia apagar rodada disputada.')}
                </p>
              ) : temPartidas ? (
                <p className="text-xs text-gray-500">
                  {t('Este dia já tem partidas. Para trocar de formato, apague as partidas primeiro — cada formato deriva as rodadas de um jeito, e a troca perderia o que já aconteceu.')}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor={`gds-qd-${gdId}`}>{t('Quadras disponíveis')}</Label>
              {daArena ? (
                <>
                  <div className="flex h-12 w-full items-center rounded-2xl border border-dashed border-gray-200 bg-paper px-4 text-sm text-gray-600">
                    {tn(quadras, '{n} quadra', '{n} quadras')}
                  </div>
                  <p className="flex items-start gap-1.5 text-xs text-gray-500">
                    <Building2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {t('Vem das quadras reservadas no calendário da arena. Para mudar, edite o dia de jogo na gestão da arena.')}
                  </p>
                </>
              ) : (
                <>
                  <V2Input
                    key={`qd-${quadras}`}
                    id={`gds-qd-${gdId}`}
                    type="number"
                    min={1}
                    max={12}
                    defaultValue={quadras}
                    disabled={update.isPending || !!numerosQuadras}
                    onBlur={(e) => trocarQuadras(e.target.value)}
                  />
                  <p className="text-xs text-gray-500">
                    {numerosQuadras
                      ? t('A contagem vem da lista de quadras do local, logo abaixo.')
                      : isCourtByCourtFormat(format)
                        ? t('Quantas quadras rodam ao mesmo tempo. Com mais de uma, dá para sortear a rodada inteira de uma vez.')
                        : t('Quantas quadras rodam ao mesmo tempo no sorteio. Deixe em 1 para automático — aí o sorteio usa todas as quadras que o número de atletas permitir.')}
                  </p>
                </>
              )}
            </div>
          </div>
          {!daArena ? (
            <div className="space-y-2" data-dica="dia-de-jogo-quadras-do-local">
              <Label htmlFor={`gds-qn-${gdId}`}>{t('Quais quadras do local (opcional)')}</Label>
              <V2Input
                key={`qn-${courtNumbersText(numerosQuadras)}`}
                id={`gds-qn-${gdId}`}
                inputMode="numeric"
                placeholder={t('Ex.: 3 · ou 1, 2 · ou 4-6')}
                defaultValue={courtNumbersText(numerosQuadras)}
                disabled={update.isPending}
                onBlur={(e) => trocarNumeros(e.target.value)}
              />
              <p className="text-xs text-gray-500">
                {t('Use quando o local tem mais quadras que este dia, ou quando outra coisa acontece ao mesmo tempo nas outras. Os jogos, a chamada e o telão mostram estes números. Em branco, as quadras se chamam 1, 2, 3…')}
              </p>
            </div>
          ) : null}
          {opcoesDeEsporte.length > 1 && (
            <div className="space-y-2">
              <Label htmlFor={`gds-esp-${gdId}`}>{t('Esporte')}</Label>
              <V2Select
                id={`gds-esp-${gdId}`}
                value={esporteAtual}
                disabled={formatoTravado}
                onChange={(e) => gravar({ sport: e.target.value }, t('Esporte atualizado.'))}
              >
                {opcoesDeEsporte.map((id) => <option key={id} value={id}>{sportLabel(id)}</option>)}
              </V2Select>
              <p className="text-xs text-gray-500">
                {temPartidas
                  ? t('Este dia já tem partidas: o esporte não muda mais.')
                  : t('Por enquanto, só os dias de pickleball vão para o ranking da plataforma, o DUPR e o controle de linhas. O ranking do dia vale em todo esporte.')}
              </p>
              {!temPartidas && (
                <p className="text-xs text-gray-500">
                  {t('O sorteio equilibra pelo nível de cada pessoa NESTE esporte. Trocar o esporte limpa as faixas de nível dos grupos e o nível escolhido para os convidados: o nível de um esporte não vale no outro.')}
                </p>
              )}
            </div>
          )}
          {formatosDePlacar.length > 0 && (
            <div className="space-y-2">
              <Label htmlFor={`gds-plc-${gdId}`}>{t('Como se conta o placar')}</Label>
              <V2Select
                id={`gds-plc-${gdId}`}
                value={placar.format}
                disabled={update.isPending}
                onChange={(e) => gravar({ scoring: { format: e.target.value, deuce: placar.deuce } }, t('Placar atualizado.'))}
              >
                {formatosDePlacar.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </V2Select>
              {regrasDoEmpate.length > 1 && (
                <V2Select
                  aria-label={t('No 40 a 40')}
                  value={placar.deuce}
                  disabled={update.isPending}
                  onChange={(e) => gravar({ scoring: { format: placar.format, deuce: e.target.value } }, t('Placar atualizado.'))}
                >
                  {regrasDoEmpate.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
                </V2Select>
              )}
              <p className="text-xs text-gray-500">
                {t('É o que a tela de lançar o resultado espera e o que todos veem nas regras do dia. Placar diferente do combinado é avisado, nunca barrado, e os resultados já lançados não mudam.')}
              </p>
            </div>
          )}
          {isDefaultSport(gameDay) && (
          <DuprSubmitChoice
            id={`gds-dupr-${gdId}`}
            bucket={duprBucket({ origin: 'game_day', gameDayFormat: format })}
            value={gameDay.dupr_submit}
            disabled={update.isPending}
            onChange={(v) => gravar({ dupr_submit: v }, v ? t('Os resultados vão ao DUPR.') : t('Os resultados não vão ao DUPR.'))}
          />
          )}
        </section>

        {/* --------------------------------------------- 2. quem organiza */}
        <section className="space-y-3 border-t border-gray-100 pt-5">
          <h3 className="text-sm font-semibold text-ink">{t('Quem organiza as partidas')}</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {Object.values(GAME_DAY_MANAGE_MODE).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={modo === m}
                disabled={setMode.isPending}
                onClick={() => trocarModo(m)}
                className={cn(
                  'rounded-xl border px-3 py-2 text-left transition-colors disabled:opacity-60',
                  modo === m ? 'border-ink bg-ink text-white' : 'border-gray-200 hover:bg-paper',
                )}
              >
                <span className="block text-sm font-semibold">{t(GAME_DAY_MANAGE_MODE_LABELS[m])}</span>
                <span className={cn('mt-0.5 block text-2xs leading-4', modo === m ? 'text-white/70' : 'text-gray-500')}>
                  {t(GAME_DAY_MANAGE_MODE_HINTS[m])}
                </span>
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <p className="text-sm font-semibold text-ink">{t('Organizadores')}</p>
            <V2Button size="sm" variant="ghost" className="whitespace-nowrap" onClick={() => setPickerOpen(true)}>
              <UserPlus className="mr-1.5 h-4 w-4" /> {t('Nomear organizador')}
            </V2Button>
          </div>
          <div className="space-y-1.5">
            {organizadores.map((o) => (
              <div key={o.uid} className="flex items-center gap-2 rounded-lg border border-gray-100 bg-white p-2">
                <UserAvatar name={o.nome || t('Atleta')} photoUrl={o.foto} size="sm" />
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink">
                  {o.nome || t('Atleta da plataforma')}
                </span>
                {o.criador ? (
                  <V2Badge tone="neutral"><Crown className="mr-1 h-3 w-3" /> {t('Criador')}</V2Badge>
                ) : (
                  <V2Button
                    variant="ghost"
                    className="text-gray-500 hover:text-red-600"
                    title={t('Remover organizador')}
                    aria-label={`Remover ${o.nome || 'organizador'}`}
                    onClick={() => setConfirmRemove(o)}
                  >
                    <X className="h-4 w-4" />
                  </V2Button>
                )}
              </div>
            ))}
          </div>
          <p className="text-2xs text-gray-500">
            {t('O organizador conduz as partidas e a lista de participantes. Remover não tira ninguém do dia de jogo. Editar, arquivar e publicar no ranking continuam com quem configura o dia.')}
          </p>
        </section>

        {/* ------------------------------------------- 3. identificação */}
        <section className="space-y-3 border-t border-gray-100 pt-5">
          <h3 className="text-sm font-semibold text-ink">{t('Nome, data e local')}</h3>
          {identidadeAqui ? (
            <>
              <div className="space-y-2">
                <Label htmlFor={`gds-nome-${gdId}`}>{t('Nome*')}</Label>
                <V2Input
                  id={`gds-nome-${gdId}`}
                  value={identidade.title}
                  maxLength={80}
                  onChange={(e) => setCampo('title', e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label>{t('Visibilidade')}</Label>
                <div className="grid gap-2 sm:grid-cols-2">
                  {Object.values(GAME_DAY_VISIBILITY).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={identidade.visibility === v}
                      disabled={vinculado && v !== GAME_DAY_VISIBILITY.PUBLIC}
                      onClick={() => setCampo('visibility', v)}
                      className={cn(
                        'rounded-xl border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50',
                        identidade.visibility === v
                          ? 'border-ink bg-ink text-white'
                          : 'border-gray-200 text-gray-600 hover:bg-paper',
                      )}
                    >
                      {t(GAME_DAY_VISIBILITY_LABELS[v])}
                    </button>
                  ))}
                </div>
                <p className="text-2xs text-gray-500">
                  {vinculado
                    ? t('Este dia está vinculado a um clube ou arena, então fica sempre público — nunca exclusivo de membros. Desvincule para poder deixá-lo privado.')
                    : t('Público publica um convite em "Procura-se jogo"; privado remove esse convite.')}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor={`gds-data-${gdId}`}>{t('Data*')}</Label>
                  <V2Input
                    id={`gds-data-${gdId}`}
                    type="date"
                    required
                    value={identidade.date}
                    onChange={(e) => setCampo('date', e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`gds-hora-${gdId}`}>{t('Horário de início*')}</Label>
                  <V2Input
                    id={`gds-hora-${gdId}`}
                    type="time"
                    required
                    value={identidade.time}
                    onChange={(e) => setCampo('time', e.target.value)}
                  />
                </div>
              </div>
              {!identidade.date && (
                <p className="text-2xs text-gray-500">
                  {t('Sem data, vale o dia em que o dia de jogo foi criado ({data}).', { data: formatDateShortBR(gameDayCreationDate(gameDay)) })}
                </p>
              )}

              <div className="space-y-2">
                <Label htmlFor={`gds-local-${gdId}`}>{t('Local')}</Label>
                <V2Input
                  id={`gds-local-${gdId}`}
                  value={identidade.location}
                  maxLength={160}
                  placeholder={t('Arena, quadra, endereço…')}
                  onChange={(e) => setCampo('location', e.target.value)}
                />
              </div>

              <div className="grid grid-cols-[1fr_auto] gap-3">
                <div className="space-y-2">
                  <Label htmlFor={`gds-cidade-${gdId}`}>{t('Cidade')}</Label>
                  <V2Input
                    id={`gds-cidade-${gdId}`}
                    value={identidade.city}
                    maxLength={80}
                    onChange={(e) => setCampo('city', e.target.value)}
                  />
                </div>
                <div className="w-24 space-y-2">
                  <Label htmlFor={`gds-uf-${gdId}`}>{t('UF')}</Label>
                  <V2Input
                    id={`gds-uf-${gdId}`}
                    value={identidade.state}
                    maxLength={2}
                    placeholder="SP"
                    onChange={(e) => setCampo('state', e.target.value)}
                  />
                </div>
              </div>

              {/* Prévia do "Como chegar" do cabeçalho do dia (docs/66). */}
              {String(identidade.location || '').trim() && (
                <PlaceMap preview title={identidade.location} query={placeQuery(placeOf(identidade.location, identidade.city, identidade.state))} />
              )}

              <div className="space-y-2">
                <Label htmlFor={`gds-obs-${gdId}`}>{t('Observações (opcional)')}</Label>
                <V2Textarea
                  id={`gds-obs-${gdId}`}
                  rows={3}
                  maxLength={1000}
                  value={identidade.notes}
                  placeholder={t('Nível, valor da quadra, o que levar…')}
                  onChange={(e) => setCampo('notes', e.target.value)}
                />
              </div>

              {/* O botão só aparece quando há algo para salvar — botão parado
                  na tela faz a pessoa clicar sem ter mudado nada e duvidar se
                  salvou. */}
              {editandoIdentidade && (
                <div className="flex flex-wrap justify-end gap-2">
                  <V2Button
                    variant="ghost"
                    size="sm"
                    disabled={update.isPending}
                    onClick={() => { setEditandoIdentidade(false); setIdentidade(identidadeDe(gameDay)); }}
                  >
                    {t('Descartar')}
                  </V2Button>
                  <V2Button size="sm" disabled={update.isPending} onClick={salvarIdentidade}>
                    <Check className="mr-1.5 h-4 w-4" />
                    {update.isPending ? t('Salvando…') : t('Salvar alterações')}
                  </V2Button>
                </div>
              )}
            </>
          ) : (
            <p className="flex items-start gap-1.5 text-xs text-gray-500">
              {daArena ? (
                <>
                  <Building2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isOpenMatchGameDay(gameDay)
                      ? t('Nome, data, horário, quadras e vagas são do jogo aberto — mudam junto com a vitrine.')
                      : t('Nome, data, local e as quadras reservadas são da arena.')}{' '}
                    <Link
                      to={arenaGameDayEditLink({ ...gameDay, id: gdId })}
                      className="font-semibold text-ink underline"
                    >
                      {isOpenMatchGameDay(gameDay) ? t('Editar o jogo aberto') : t('Editar na gestão da arena')}
                    </Link>.
                  </span>
                </>
              ) : (
                <>
                  <Users aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {t('Nome, data, horário e local vêm da DATA do evento do clube — é ela que manda neles.')}
                    {gameDay.club_event_id && (
                      <>
                        {' '}
                        <Link
                          to={`/clubes/${gameDay.club_id}/eventos/${gameDay.club_event_id}`}
                          className="font-semibold text-ink underline"
                        >
                          {t('Editar no clube')}
                        </Link>.
                      </>
                    )}
                  </span>
                </>
              )}
            </p>
          )}
        </section>

        {/* ----------------------------------------------- 4. clube ou arena */}
        <GameDayLinkSection gameDay={gameDay} gravar={gravar} pending={update.isPending} />
      </div>

      <NomearDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        candidatos={candidatos}
        falhou={falhouAtletas}
        onEscolher={nomear}
      />
      <ConfirmDialog
        open={!!confirmRemove}
        onOpenChange={(v) => !v && setConfirmRemove(null)}
        title={t('Remover organizador?')}
        description={confirmRemove
          ? t('{nome} deixa de conduzir as partidas. Ele continua participando do dia de jogo.', { nome: confirmRemove.nome || t('O atleta') })
          : ''}
        confirmLabel={t('Remover')}
        onConfirm={() => { const o = confirmRemove; setConfirmRemove(null); if (o) remover(o.uid); }}
      />
    </V2CollapsibleCard>
  );
}

function NomearDialog({ open, onClose, candidatos, onEscolher, falhou = false }) {

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Nomear organizador')}</DialogTitle>
          <DialogDescription>
            {t('Quem você escolher passa a conduzir as partidas e a lista de participantes deste dia de jogo — e entra nele como membro, para poder acompanhar.')}
          </DialogDescription>
        </DialogHeader>
        <PersonPicker pessoas={candidatos} falhou={falhou} onEscolher={onEscolher} rotuloAcao={t('Nomear')} vazio={t('Nenhum atleta encontrado.')} />
        <DialogFooter>
          <V2Button variant="ghost" onClick={onClose}>{t('Fechar')}</V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
