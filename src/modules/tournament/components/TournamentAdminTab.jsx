import React, { useEffect, useMemo, useState } from 'react';
import TiebreakOrderEditor from '@/v2/components/competition/TiebreakOrderEditor';
import { describeTiebreakOrder, normalizeTiebreakOrder } from '@/core/domain/tiebreak';
import { hasTournamentTiebreak, tournamentTiebreakSummary } from '@/modules/tournament/domain/tournamentTiebreak';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  PlatformFormSection,
  PlatformSurfaceCard,
} from '@/components/ui/platform-page';
import TournamentSanctionCard from '@/v2/components/federations/TournamentSanctionCard';
import {
  PublishTournamentBanner, RegistrationScheduleFields, registrationWindowText, scheduleFromInputs, scheduleInputProblems, scheduleInputsFrom, withPaymentDefault,
} from '@/v2/components/tournament/RegistrationSchedule';
import { instante, msToLocalDate, statusFromSchedule, effectiveTournamentStatus } from '@/modules/tournament/domain/registrationWindow';
import { toast } from 'sonner';
import { AthletePicker } from '@/v2/components/arenas/marketing/coupons/VoucherReception';
import {
  CalendarDays,
  CheckCircle2,
  Copy,
  FileStack,
  Lock,
  LockOpen,
  Play,
  Save,
  Settings2,
  Trash2,
  UserPlus,
  Users,
  Archive,
  ArchiveRestore,
  Ban,
  Wallet,
  EyeOff,
  ListOrdered,
  Cake,
} from 'lucide-react';
import {
  useTournamentAdmins,
  useAddTournamentAdmin,
  useRemoveTournamentAdmin,
  useSetTournamentStatus,
  useUpdateTournament,
  useSetResultsLocked,
  useArchiveTournament,
  useUnarchiveTournament,
  usePublishTournament,
  useModalities,
} from '@/modules/tournament/hooks/useTournament';
import ConfirmDialog from '@/components/ConfirmDialog';
import {
  TOURNAMENT_STATUS,
  TOURNAMENT_ADMIN_ROLE,
  RULESET,
  RULESET_LABELS,
  TOURNAMENT_VISIBILITY_LABELS,
} from '@/modules/tournament/domain/constants';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/core/config/firebase';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import DuplicateTournamentDialog from '@/modules/tournament/components/DuplicateTournamentDialog';
import TournamentAnnouncementsCard from '@/modules/tournament/components/TournamentAnnouncementsCard';
import { t, tk } from '@/core/i18n';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { AGE_REF, AGE_REF_HINTS, AGE_REF_LABELS, ageRefOf, isOpenAge, normalizeAgeRef } from '@/modules/tournament/domain/tournamentLists';
import { CompetitionTextField } from '@/v2/components/competition/CompetitionText';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeOf, placeQuery } from '@/core/domain/maps';
import { placeLine, resolvedPlace } from '@/core/domain/venuePlace';
import {
  REGISTRANTS_VISIBILITY, REGISTRANTS_VISIBILITY_HINTS, REGISTRANTS_VISIBILITY_LABELS, registrantsVisibilityOf,
} from '@/modules/tournament/domain/registrantsView';

const TournamentOrgToolsCard = React.lazy(() => import('@/v2/components/tournament/TournamentOrgToolsCard'));
const TournamentPageImagesCard = React.lazy(() => import('@/v2/components/tournament/TournamentPageImagesCard'));

function buildFormState(tournament) {
  return {
    name: tournament?.name || '',
    description: tournament?.description || '',
    city: tournament?.city || '',
    state: tournament?.state || '',
    venue: tournament?.venue || '',
    visibility: tournament?.visibility || 'private',
    ruleset: tournament?.scoring?.ruleset || tournament?.ruleset || RULESET.CBP,
    starts_at: tournament?.starts_at || '',
    ends_at: tournament?.ends_at || '',
    // Abertura, encerramento e prazo de pagamento (data e hora). O torneio
    // antigo só tinha o DIA do encerramento: ele vira o fim daquele dia.
    schedule: {
      ...scheduleInputsFrom(tournament),
      ...(instante(tournament?.registration_closes_ms) == null && tournament?.registration_deadline
        ? { closes: `${String(tournament.registration_deadline).slice(0, 10)}T23:59` } : {}),
    },
    payment_pix_key: tournament?.payment_pix_key || '',
    payment_pix_name: tournament?.payment_pix_name || '',
    payment_pix_city: tournament?.payment_pix_city || '',
    payment_instructions: tournament?.payment_instructions || '',
    // A ordem de desempate do torneio inteiro. `null` = ainda não definida
    // aqui (torneio antigo): nada é gravado até o organizador mexer, para que
    // salvar o nome não troque, de tabela, a ordem que as fases já usavam.
    tiebreak_order: hasTournamentTiebreak(tournament) ? tournament.tiebreak_order : null,
    // Como a idade é contada nas faixas etárias (docs/26 §22). Ausente = na inscrição.
    age_ref: ageRefOf(tournament),
    registrants_visibility: registrantsVisibilityOf(tournament),
  };
}

const STATUS_ACTIONS = [
  {
    value: TOURNAMENT_STATUS.REGISTRATIONS_OPEN,
    label: tk('Abrir inscrições agora'),
    description: tk('Permite novas entradas nas modalidades a partir de agora (a abertura marcada passa a ser agora).'),
    icon: Play,
  },
  {
    value: TOURNAMENT_STATUS.REGISTRATIONS_CLOSED,
    label: tk('Encerrar inscrições agora'),
    description: tk('Fecha novas entradas e estabiliza a lista (o encerramento marcado passa a ser agora).'),
    icon: Lock,
  },
  {
    value: TOURNAMENT_STATUS.IN_PROGRESS,
    label: tk('Iniciar torneio'),
    description: tk('Marca o torneio como em andamento.'),
    icon: Settings2,
  },
  {
    value: TOURNAMENT_STATUS.FINISHED,
    label: tk('Encerrar torneio'),
    description: tk('Fecha a operação e mantém o histórico publicado.'),
    icon: CheckCircle2,
  },
];

/**
 * `fullAdmin`: quem ADMINISTRA o torneio. A equipe com a atribuição "Geral"
 * (docs/65 §10.2) edita os dados e o status, mas não mexe nos admins, na
 * chancela, nas ferramentas de organização, no arquivo nem duplica.
 */
export default function TournamentAdminTab({ tournament, fullAdmin = true, onGo, onGoParceiros }) {
  const { user, isPlatformAdmin } = useAuth();
  const { data: admins = [] } = useTournamentAdmins(tournament.id);
  const addMutation = useAddTournamentAdmin(tournament.id);
  const removeMutation = useRemoveTournamentAdmin(tournament.id);
  const statusMutation = useSetTournamentStatus(tournament.id);
  const updateMutation = useUpdateTournament(tournament.id);
  const archiveMutation = useArchiveTournament(tournament.id);
  const unarchiveMutation = useUnarchiveTournament(tournament.id);
  const publishMutation = usePublishTournament(tournament.id);
  const isDraft = tournament.status === TOURNAMENT_STATUS.DRAFT;
  const statusAgora = effectiveTournamentStatus(tournament);
  const fechaMs = instante(tournament.registration_closes_ms);
  const encerramentoPassou = fechaMs != null && fechaMs <= Date.now();
  const [email, setEmail] = useState('');
  const [form, setForm] = useState(() => buildFormState(tournament));
  const { data: modalities = [], isError: modalitiesError } = useModalities(tournament.id);
  const desempate = useMemo(() => tournamentTiebreakSummary(tournament, modalities), [tournament, modalities]);
  const duplicationOn = fullAdmin;
  const templatesOn = fullAdmin;
  const [duplicateOpen, setDuplicateOpen] = useState(false);
  const lifecycleOn = true;
  const cancelActionOn = true;
  const paymentOn = true;
  const announcementsOn = true;
  // Ferramentas de organização (docs/65 §10): o torneio é o evento; fora o do
  // evento de clube, que se organiza no próprio evento.
  const lugarDaPagina = resolvedPlace(tournament);
  const orgToolsOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_ORG_TOOLS) && tournament.origin !== 'club_event';
  const listsOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_LISTS);
  const registrantsOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_REGISTRANTS_VIEW);
  const modalidadesComIdade = modalities.filter((m) => !isOpenAge(m)).length;
  const lockMutation = useSetResultsLocked(tournament.id);
  const isFinished = tournament.status === TOURNAMENT_STATUS.FINISHED;
  const isLocked = Boolean(tournament.results_locked);
  const isCreator = user?.uid && tournament.creator_uid === user.uid;
  const canArchive = isCreator || isPlatformAdmin;
  const isCancelled = tournament.status === TOURNAMENT_STATUS.CANCELLED;
  const isArchived = Boolean(tournament.archived);

  async function handleArchiveToggle() {
    try {
      if (isArchived) {
        await unarchiveMutation.mutateAsync();
        toast.success(t('Torneio desarquivado. Ele voltou a aparecer publicamente.'));
      } else {
        await archiveMutation.mutateAsync();
        toast.success(t('Torneio arquivado. Saiu das listas públicas e do /p/:id.'));
      }
    } catch (err) {
      toast.error(err?.message || t('Falha ao atualizar o arquivo.'));
    }
  }

  async function handleSetLocked(locked) {
    try {
      await lockMutation.mutateAsync(locked);
      toast.success(locked ? t('Alterações bloqueadas.') : t('Alterações desbloqueadas.'));
    } catch (err) {
      toast.error(err?.message || t('Falha ao atualizar o bloqueio.'));
    }
  }

  useEffect(() => {
    setForm(buildFormState(tournament));
  }, [tournament]);

  function set(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function handleAddAdmin() {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;
    try {
      const q = query(collection(db, 'users'), where('email', '==', trimmed));
      const snap = await getDocs(q);
      if (snap.empty) {
        toast.error(t('Usuário não encontrado. Peça para a pessoa fazer login uma vez na plataforma.'));
        return;
      }
      const data = snap.docs[0].data();
      await addMutation.mutateAsync({ uid: data.uid, email: data.email, displayName: data.platform_name || data.full_name });
      toast.success(t('Admin adicionado.'));
      setEmail('');
    } catch (err) {
      toast.error(err.message || t('Falha ao adicionar.'));
    }
  }

  async function handlePickAdmin(a) {
    if (!a?.id) return;
    if (admins.some((x) => x.user_id === a.id)) {
      toast.info(t('Essa pessoa já administra o torneio.'));
      return;
    }
    try {
      await addMutation.mutateAsync({ uid: a.id, displayName: a.platform_name || a.full_name });
      toast.success(t('Admin adicionado.'));
    } catch (err) {
      toast.error(err.message || t('Falha ao adicionar.'));
    }
  }

  async function handleSave() {
    if (!form.name.trim()) return toast.error(t('Informe o nome do torneio.'));
    const problemas = scheduleInputProblems(form.schedule);
    if (problemas.length) return toast.error(problemas[0]);
    // As datas mandam antes do jogo: mudar a abertura ou o encerramento acerta
    // o status junto (`statusFromSchedule`), e a tarefa do servidor não briga.
    const prazos = withPaymentDefault(scheduleFromInputs(form.schedule));
    const statusPelasDatas = statusFromSchedule({ ...tournament, ...prazos }, Date.now());
    try {
      await updateMutation.mutateAsync({
        name: form.name.trim(),
        description: form.description.trim(),
        city: form.city.trim(),
        state: form.state.trim().toUpperCase(),
        venue: form.venue.trim(),
        visibility: form.visibility,
        ruleset: form.ruleset,
        starts_at: form.starts_at || null,
        ends_at: form.ends_at || null,
        ...prazos,
        registration_deadline: msToLocalDate(prazos.registration_closes_ms),
        ...(statusPelasDatas !== tournament.status ? { status: statusPelasDatas } : {}),
        ...(paymentOn ? {
          payment_pix_key: form.payment_pix_key.trim(),
          payment_pix_name: form.payment_pix_name.trim(),
          payment_pix_city: form.payment_pix_city.trim(),
          payment_instructions: form.payment_instructions.trim(),
        } : {}),
        scoring: {
          ...(tournament?.scoring || {}),
          ruleset: form.ruleset,
          win_by_two: tournament?.scoring?.win_by_two ?? true,
        },
        // Gravada sempre explícita (nunca vazia): com ela, as ordens antigas
        // das fases deixam de valer (`tournamentTiebreak.js`).
        ...(form.tiebreak_order !== null ? { tiebreak_order: normalizeTiebreakOrder(form.tiebreak_order) } : {}),
        // Só grava quando muda: salvar o nome não escreve a regra da idade.
        ...(listsOn && normalizeAgeRef(form.age_ref) !== ageRefOf(tournament) ? { age_ref: normalizeAgeRef(form.age_ref) } : {}),
        // Idem: o torneio que nunca escolheu segue sem o campo (vale o de sempre).
        ...(registrantsOn && form.registrants_visibility !== registrantsVisibilityOf(tournament)
          ? { registrants_visibility: registrantsVisibilityOf({ registrants_visibility: form.registrants_visibility }) } : {}),
      });
      toast.success(t('Parâmetros do torneio atualizados.'));
    } catch (err) {
      toast.error(err.message || t('Falha ao salvar.'));
    }
  }

  async function setStatus(s) {
    try {
      await statusMutation.mutateAsync(s);
      toast.success(t('Status atualizado.'));
    } catch (err) {
      toast.error(err.message);
    }
  }

  return (
    <div className="space-y-5">
      <PlatformSurfaceCard>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <h3 className="text-2xl font-semibold text-ink">{t('Dados do torneio')}</h3>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-gray-500">
                {t('Nome, descrição, cidade, datas, regras e acesso. O que você salvar aqui vale na página do torneio.')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {duplicationOn && (
                <Button variant="outline" onClick={() => setDuplicateOpen(true)}>
                  <Copy className="w-4 h-4 mr-1" />
                  {t('Duplicar torneio')}
                </Button>
              )}
              {templatesOn && (
                <Button
                  variant={tournament.is_template ? 'default' : 'outline'}
                  onClick={() => updateMutation.mutate(
                    { is_template: !tournament.is_template },
                    {
                      onSuccess: () => toast.success(tournament.is_template ? t('Não é mais um modelo.') : t('Torneio marcado como modelo.')),
                      onError: (err) => toast.error(err?.message || t('Não foi possível atualizar.')),
                    },
                  )}
                  disabled={updateMutation.isPending}
                >
                  <FileStack className="w-4 h-4 mr-1" />
                  {tournament.is_template ? t('É um modelo') : t('Marcar como modelo')}
                </Button>
              )}
              {lifecycleOn && isFinished && (
                isLocked ? (
                  <ConfirmDialog
                    title={t('Desbloquear alterações?')}
                    description={t('O torneio voltará a permitir sorteios e ajustes. Os dados seguem valendo para o ranking enquanto o torneio estiver encerrado.')}
                    confirmLabel={t('Desbloquear')}
                    destructive={false}
                    onConfirm={() => handleSetLocked(false)}
                    trigger={(
                      <Button variant="outline" disabled={lockMutation.isPending}>
                        <LockOpen className="w-4 h-4 mr-1" /> {t('Desbloquear alterações')}
                      </Button>
                    )}
                  />
                ) : (
                  <ConfirmDialog
                    title={t('Bloquear alterações?')}
                    description={t('Congela o resultado oficial do torneio: sorteios e ajustes ficam bloqueados até você desbloquear. Você pode reverter a qualquer momento.')}
                    confirmLabel={t('Bloquear')}
                    destructive={false}
                    onConfirm={() => handleSetLocked(true)}
                    trigger={(
                      <Button variant="outline" disabled={lockMutation.isPending}>
                        <Lock className="w-4 h-4 mr-1" /> {t('Bloquear alterações')}
                      </Button>
                    )}
                  />
                )
              )}
              <Button onClick={handleSave} disabled={updateMutation.isPending || (lifecycleOn && isLocked)} data-dica="torneio-salvar">
                <Save className="w-4 h-4 mr-1" />
                {updateMutation.isPending ? t('Salvando…') : t('Salvar alterações')}
              </Button>
            </div>
          </div>

          {lifecycleOn && isFinished && (
            <div className={`mt-4 rounded-[1.25rem] border p-4 text-sm ${isLocked ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-green-200 bg-green-50 text-green-900'}`}>
              {isLocked
                ? t('Torneio encerrado e bloqueado: os resultados estão congelados e valendo para o ranking da plataforma. Desbloqueie para permitir ajustes.')
                : t('Torneio encerrado: os resultados já valem para o ranking da plataforma. Você pode bloquear as alterações para congelar o resultado oficial.')}
            </div>
          )}

      </PlatformSurfaceCard>

      <div className="grid gap-5 xl:grid-cols-[1.15fr,0.85fr]">
        <PlatformSurfaceCard contentClassName="space-y-6 p-6 sm:p-7">
            <section className="space-y-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.16em] text-gray-400">{t('Identidade e contexto')}</div>
                <h4 className="mt-2 text-xl font-semibold text-ink">{t('Como o torneio aparece para o público')}</h4>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <Label>{t('Nome do torneio')}</Label>
                  <Input value={form.name} onChange={(e) => set('name', e.target.value)} className="mt-2" />
                </div>
                <div className="md:col-span-2">
                  <Label htmlFor="torneio-descricao">{t('Descrição')}</Label>
                  <p className="mt-1 text-xs text-gray-500">{t('Use a barra para títulos, negrito, listas e tabelas. Enter quebra a linha; uma linha em branco começa outro parágrafo.')}</p>
                  <CompetitionTextField id="torneio-descricao" className="mt-2" value={form.description} onChange={(v) => set('description', v)} />
                </div>
                <div>
                  <Label>{t('Cidade')}</Label>
                  <Input value={form.city} onChange={(e) => set('city', e.target.value)} className="mt-2" />
                </div>
                <div>
                  <Label>{t('UF')}</Label>
                  <Input value={form.state} onChange={(e) => set('state', e.target.value)} maxLength={2} className="mt-2" />
                </div>
                {/* Um local só (docs/66 §5): publicado na aba Local, é ele que a
                    página mostra — aqui fica só o aviso, para não haver dois. */}
                {lugarDaPagina.source === 'local' ? (
                  <div className="md:col-span-2 rounded-2xl border border-gray-100 bg-gray-50 p-4 text-sm">
                    <p className="font-semibold text-ink">{t('Local na página: {local}', { local: placeLine(lugarDaPagina) })}</p>
                    <p className="mt-1 text-gray-500">{t('É o da aba Local, e é ele que aparece na capa, no mapa, na página pública e na impressão. A cidade e a UF daqui servem para a busca por região.')}</p>
                    {onGo && (
                      <button type="button" onClick={() => onGo('local')} className="mt-2 font-semibold text-ink underline underline-offset-4 coarse:min-h-11">
                        {t('Editar na aba Local')}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="md:col-span-2">
                    <Label>{t('Local (quadra/clube)')}</Label>
                    <Input value={form.venue} onChange={(e) => set('venue', e.target.value)} className="mt-2" />
                    <p className="mt-1 text-xs text-gray-500">
                      {t('O nome do lugar e, se puder, o endereço: vira o mapa com "Como chegar" na página do torneio.')}
                      {onGo && <> {t('Com a aba Local publicada (endereço, instruções e áreas), ela passa a valer no lugar deste campo.')}</>}
                    </p>
                    {form.venue.trim() && <PlaceMap preview className="mt-3" title={form.venue} query={placeQuery(placeOf(form.venue, form.city, form.state))} />}
                  </div>
                )}
              </div>
            </section>

            <PlatformFormSection
              icon={Settings2}
              title={t('Acesso e regras-base')}
              description={t('Defina quem encontra o torneio e qual conjunto de regras-base será herdado pelas modalidades.')}
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label>{t('Tipo de acesso')}</Label>
                  <select
                    className="mt-2 h-11 w-full rounded-[1rem] border border-input bg-background px-3 text-sm"
                    value={form.visibility}
                    onChange={(e) => set('visibility', e.target.value)}
                  >
                    {Object.entries(TOURNAMENT_VISIBILITY_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-1">
                  <Label>{t('Conjunto de regras')}</Label>
                  <select
                    className="mt-2 h-11 w-full rounded-[1rem] border border-input bg-background px-3 text-sm"
                    value={form.ruleset}
                    onChange={(e) => set('ruleset', e.target.value)}
                  >
                    {Object.values(RULESET).map((ruleset) => (
                      <option key={ruleset} value={ruleset}>{RULESET_LABELS[ruleset]}</option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2 rounded-[1.25rem] border border-gray-200 bg-acid/10 p-4 text-sm leading-6 text-green-800">
                  {t('Pontos por game e sets por partida agora são definidos dentro de cada modalidade, fase por fase. Aqui ficam apenas as regras-base do torneio.')}
                </div>
              </div>
            </PlatformFormSection>

            <PlatformFormSection
              icon={ListOrdered}
              title={t('Classificação e desempate')}
              description={t('Uma ordem só, para todas as modalidades e fases do torneio: grupos, pontos corridos, americano e o pódio saem dela. Salve para valer.')}
            >
              <div data-dica="torneio-desempate" className="space-y-4">
                {modalitiesError && (
                  <p className="rounded-[1rem] border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" role="status">
                    {t('Não deu para conferir as modalidades agora, então não sabemos se alguma fase ainda usa uma ordem antiga. A ordem salva aqui vale para todas do mesmo jeito.')}
                  </p>
                )}
                {form.tiebreak_order === null && !desempate.uniform && (
                  <div className="rounded-[1rem] border border-amber-200 bg-amber-50 p-3 text-sm leading-6 text-amber-900" role="status">
                    <p className="font-semibold">{t('Hoje as modalidades usam ordens diferentes, escolhidas fase a fase antes de a regra passar a ser única:')}</p>
                    <ul className="mt-2 space-y-1">
                      {desempate.variants.map((v) => (
                        <li key={v.order.join('|')}>
                          <strong>{v.where.map((w) => t('{nome} (fase {n})', { nome: w.modalityName || t('Modalidade'), n: w.stageIndex + 1 })).join(', ')}</strong>
                          {': '}{describeTiebreakOrder(v.order).map((c) => c.label).join(' → ')}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2">{t('Enquanto você não salvar uma ordem aqui, cada uma segue com a sua. Ao salvar, a ordem abaixo passa a valer para todas, e a classificação de quem já jogou pode mudar.')}</p>
                  </div>
                )}
                <TiebreakOrderEditor
                  label={t('Ordem dos critérios de desempate')}
                  value={form.tiebreak_order ?? desempate.order}
                  onChange={(v) => set('tiebreak_order', v)}
                />
                <p className="text-xs leading-5 text-gray-500">
                  {t('Mudar a ordem com jogos já lançados muda a classificação na hora, em todas as modalidades. A comparação entre grupos de tamanhos diferentes continua nas regras avançadas de cada fase.')}
                </p>
                {desempate.hasTeamModality && (
                  <p className="text-xs leading-5 text-gray-500">
                    {t('Modalidades de equipes seguem os critérios do formato de equipes: vitórias de confronto → saldo de etapas → saldo de pontos → confronto direto.')}
                  </p>
                )}
              </div>
            </PlatformFormSection>

            {registrantsOn && (
              <PlatformFormSection
                icon={Users}
                title={t('Inscritos visíveis ao público')}
                description={t('O que quem olha o torneio de fora vê dos inscritos de cada modalidade. As vagas ocupadas e livres aparecem sempre, e a organização vê todas as inscrições. Salve para valer.')}
              >
                <fieldset data-dica="torneio-inscritos-publicos" className="space-y-3">
                  <legend className="sr-only">{t('Quem se inscreveu, para o público')}</legend>
                  {Object.values(REGISTRANTS_VISIBILITY).map((v) => (
                    <label key={v} className="flex cursor-pointer items-start gap-3 rounded-[1rem] border border-gray-200 p-3 has-[:checked]:border-ink">
                      <input
                        type="radio"
                        name="torneio-inscritos-publicos"
                        value={v}
                        checked={form.registrants_visibility === v}
                        onChange={() => set('registrants_visibility', v)}
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-ink">{t(REGISTRANTS_VISIBILITY_LABELS[v])}</span>
                        <span className="block text-xs leading-5 text-gray-500">{t(REGISTRANTS_VISIBILITY_HINTS[v])}</span>
                      </span>
                    </label>
                  ))}
                  <p className="text-xs leading-5 text-gray-500">
                    {t('Contato, e-mail, telefone e data de nascimento nunca aparecem. Depois do sorteio, os nomes aparecem na chave e nos jogos de qualquer jeito.')}
                  </p>
                </fieldset>
              </PlatformFormSection>
            )}

            {listsOn && (
              <PlatformFormSection
                icon={Cake}
                title={t('Idade nas faixas etárias')}
                description={t('Como a idade é contada em todas as modalidades que têm faixa etária (Sub-19, 50+…). Salve para valer.')}
              >
                <fieldset data-dica="torneio-idade" className="space-y-3">
                  <legend className="sr-only">{t('Como a idade é contada')}</legend>
                  {Object.values(AGE_REF).map((ref) => (
                    <label key={ref} className="flex cursor-pointer items-start gap-3 rounded-[1rem] border border-gray-200 p-3 has-[:checked]:border-ink">
                      <input
                        type="radio"
                        name="torneio-idade"
                        value={ref}
                        checked={form.age_ref === ref}
                        onChange={() => set('age_ref', ref)}
                        className="mt-1"
                      />
                      <span>
                        <span className="block text-sm font-semibold text-ink">{t(AGE_REF_LABELS[ref])}</span>
                        <span className="block text-xs leading-5 text-gray-500">{t(AGE_REF_HINTS[ref])}</span>
                      </span>
                    </label>
                  ))}
                  <p className="text-xs leading-5 text-gray-500">
                    {modalitiesError
                      ? t('Não deu para conferir as modalidades agora; a escolha vale para todas as que têm faixa etária.')
                      : modalidadesComIdade
                        ? t('Vale para {n} modalidade(s) com faixa etária neste torneio. Inscrições já feitas não são refeitas.', { n: modalidadesComIdade })
                        : t('Nenhuma modalidade deste torneio tem faixa etária ainda; a escolha vale para as que você criar.')}
                  </p>
                </fieldset>
              </PlatformFormSection>
            )}

            <PlatformFormSection
              icon={CalendarDays}
              title={t('Datas operacionais')}
              description={t('O período do evento e quando as inscrições abrem, encerram e até quando se paga. Salve para valer.')}
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label>{t('Início')}</Label>
                  <Input type="date" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)} className="mt-2" />
                </div>
                <div>
                  <Label>{t('Fim')}</Label>
                  <Input type="date" value={form.ends_at} onChange={(e) => set('ends_at', e.target.value)} className="mt-2" />
                </div>
              </div>
              <RegistrationScheduleFields value={form.schedule} onChange={(v) => set('schedule', v)} />
            </PlatformFormSection>

            {paymentOn && (
              <PlatformFormSection
                icon={Wallet}
                title={t('Pagamento das inscrições (PIX)')}
                description={t('Com a chave configurada, o atleta vê o QR Code e o código copia e cola ao se inscrever em modalidades pagas, e pode avisar quando pagar. A confirmação continua manual, feita por você.')}
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <Label>{t('Chave PIX (CPF/CNPJ, e-mail, telefone ou chave aleatória)')}</Label>
                    <Input
                      value={form.payment_pix_key}
                      onChange={(e) => set('payment_pix_key', e.target.value)}
                      placeholder={t('ex.: organizador@email.com')}
                      className="mt-2"
                    />
                  </div>
                  <div>
                    <Label>{t('Nome do recebedor')}</Label>
                    <Input
                      value={form.payment_pix_name}
                      onChange={(e) => set('payment_pix_name', e.target.value)}
                      maxLength={25}
                      placeholder={t('como aparece no banco')}
                      className="mt-2"
                    />
                  </div>
                  <div>
                    <Label>{t('Cidade do recebedor')}</Label>
                    <Input
                      value={form.payment_pix_city}
                      onChange={(e) => set('payment_pix_city', e.target.value)}
                      maxLength={15}
                      placeholder={t('ex.: Sao Paulo')}
                      className="mt-2"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label>{t('Instruções adicionais (opcional)')}</Label>
                    <textarea
                      className="mt-2 flex min-h-20 w-full rounded-[1rem] border border-input bg-background px-3 py-3 text-sm"
                      value={form.payment_instructions}
                      onChange={(e) => set('payment_instructions', e.target.value)}
                      placeholder={t('ex.: envie o comprovante no WhatsApp (11) 99999-9999')}
                    />
                  </div>
                  <div className="md:col-span-2 rounded-[1.25rem] border border-gray-200 bg-acid/10 p-4 text-sm leading-6 text-green-800">
                    {t('Deixe a chave em branco para não exibir instruções de pagamento. O valor cobrado é a taxa definida em cada modalidade.')}
                  </div>
                </div>
              </PlatformFormSection>
            )}
          {fullAdmin && <TournamentSanctionCard tournament={tournament} />}
        </PlatformSurfaceCard>

        <div className="space-y-5">
          <PlatformSurfaceCard data-dica="torneio-status">
            <h4 className="text-xl font-semibold text-ink">{t('Situação do torneio')}</h4>
            <p className="mt-2 text-sm leading-6 text-gray-500">
              {t('Mude a situação quando o torneio mudar de momento: ela aparece na página, nas listas e nos avisos.')}
            </p>

            {isDraft ? (
              <div className="mt-5"><PublishTournamentBanner tournament={tournament} compact /></div>
            ) : (
              <p className="mt-4 rounded-[1.25rem] border border-gray-100 bg-white/75 p-4 text-sm leading-6 text-ink">{registrationWindowText(tournament)}</p>
            )}

            <div className="mt-5 space-y-3">
              {!isDraft && (<>
              {STATUS_ACTIONS.filter(({ value }) => value !== statusAgora).map(({ value, label, description, icon: Icon }) => {
                const travado = value === TOURNAMENT_STATUS.REGISTRATIONS_OPEN && encerramentoPassou;
                return (
                <button
                  key={value}
                  type="button"
                  onClick={() => setStatus(value)}
                  disabled={travado || statusMutation.isPending}
                  className="flex w-full items-start gap-3 rounded-[1.35rem] border border-gray-100 bg-white/75 p-4 text-left transition-transform duration-200 hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-acid/15 text-ink">
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                  <div>
                    <div className="font-semibold text-ink">{t(label)}</div>
                    <p className="mt-1 text-sm leading-6 text-gray-500">
                      {travado ? t('O encerramento marcado já passou. Para reabrir, mude o encerramento em "Datas operacionais" e salve.') : t(description)}
                    </p>
                  </div>
                </button>
                );
              })}

              <ConfirmDialog
                title={t('Voltar para rascunho?')}
                description={t('O torneio some para quem é de fora até você publicar de novo. Só dá para fazer sem nenhuma inscrição ativa.')}
                confirmLabel={t('Voltar para rascunho')}
                destructive={false}
                onConfirm={async () => {
                  try {
                    await publishMutation.mutateAsync({ tournament, publish: false });
                    toast.success(t('O torneio voltou a ser rascunho.'));
                  } catch (err) {
                    toast.error(err?.message || t('Não foi possível voltar para rascunho.'));
                  }
                }}
                trigger={(
                  <button
                    type="button"
                    disabled={publishMutation.isPending}
                    className="flex w-full items-start gap-3 rounded-[1.35rem] border border-gray-100 bg-white/75 p-4 text-left transition-transform duration-200 hover:-translate-y-0.5"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-gray-100 text-ink">
                      <EyeOff className="h-4.5 w-4.5" />
                    </div>
                    <div>
                      <div className="font-semibold text-ink">{t('Voltar para rascunho')}</div>
                      <p className="mt-1 text-sm leading-6 text-gray-500">{t('Esconde o torneio de quem é de fora. Só sem inscrições ativas.')}</p>
                    </div>
                  </button>
                )}
              />
              </>)}

              {cancelActionOn && !isCancelled && (
                <ConfirmDialog
                  title={t('Cancelar o torneio?')}
                  description={t('O torneio passa ao status "Cancelado": sai das listas ativas e fica liberado para arquivamento. Os dados (modalidades, inscrições e jogos) são preservados e você pode reverter escolhendo outro status depois.')}
                  confirmLabel={t('Cancelar torneio')}
                  onConfirm={() => setStatus(TOURNAMENT_STATUS.CANCELLED)}
                  trigger={(
                    <button
                      type="button"
                      className="flex w-full items-start gap-3 rounded-[1.35rem] border border-red-100 bg-red-50/60 p-4 text-left transition-transform duration-200 hover:-translate-y-0.5"
                    >
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-100 text-red-600">
                        <Ban className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <div className="font-semibold text-red-700">{t('Cancelar torneio')}</div>
                        <p className="mt-1 text-sm leading-6 text-red-600/80">
                          {t('Marca o torneio como cancelado e libera o arquivamento. Reversível.')}
                        </p>
                      </div>
                    </button>
                  )}
                />
              )}
            </div>
          </PlatformSurfaceCard>

          {fullAdmin && (
          <PlatformSurfaceCard>
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-acid/15 text-ink">
                <Users className="h-4.5 w-4.5" />
              </div>
              <div>
                <div className="text-base font-semibold text-ink">{t('Admins do torneio')}</div>
                <p className="mt-1 text-sm leading-6 text-gray-500">
                  {t('O owner permanece fixo. Os demais admins compartilham gestão deste torneio sem impactar o admin geral da plataforma.')}
                </p>
              </div>
            </div>

            <ul className="mt-5 space-y-3">
              {admins.map((a) => (
                <li key={a.user_id} className="flex items-center justify-between gap-3 rounded-[1.25rem] border border-gray-100 bg-white/75 px-4 py-3">
                  <div className="min-w-0">
                    {/* P1-01: `tournament_admins` é lido por qualquer conta
                        logada; o e-mail do organizador saiu do documento e da
                        tela. O nome identifica quem administra. */}
                    <div className="truncate font-medium text-ink">{a.user_name || t('Organizador')}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="secondary" className="shadow-none">
                      {a.role === TOURNAMENT_ADMIN_ROLE.OWNER ? t('Owner') : t('Admin')}
                    </Badge>
                    {a.role !== TOURNAMENT_ADMIN_ROLE.OWNER && (
                      <Button size="icon" variant="ghost" onClick={() => removeMutation.mutate(a.user_id)}>
                        <Trash2 className="w-4 h-4 text-red-600" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>

            <div className="mt-5 rounded-[1.5rem] border border-gray-100 bg-paper p-4">
              <Label>{t('Adicionar admin pela lista de usuários')}</Label>
              <div className="mt-3">
                <AthletePicker value={null} onChange={handlePickAdmin} inputId="torneio-admin-pessoa" placeholder={t('Buscar pelo nome…')} />
              </div>
              <Label className="mt-4 block">{t('Ou pelo e-mail do usuário já cadastrado')}</Label>
              <div className="mt-3 flex gap-2">
                <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email@dominio.com" type="email" />
                <Button onClick={handleAddAdmin} disabled={addMutation.isPending}>
                  <UserPlus className="w-4 h-4" />
                </Button>
              </div>
            </div>
          </PlatformSurfaceCard>
          )}

          {fullAdmin && canArchive && (
            <PlatformSurfaceCard>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-100 text-amber-700">
                  {isArchived ? <ArchiveRestore className="h-4.5 w-4.5" /> : <Archive className="h-4.5 w-4.5" />}
                </div>
                <div>
                  <div className="text-base font-semibold text-ink">
                    {isArchived ? t('Torneio arquivado') : t('Arquivamento')}
                  </div>
                  <p className="mt-1 text-sm leading-6 text-gray-500">
                    {isArchived
                      ? t('O torneio está fora das listas públicas e da visão de espectador. Você ainda consegue consultá-lo por aqui para reabri-lo quando quiser.')
                      : t('Arquivar esconde o torneio da UI pública, do /p/:id e da Dashboard dos atletas. O histórico (modalidades, jogos, classificação) fica preservado para você e para o admin da plataforma.')}
                  </p>
                </div>
              </div>

              {!isArchived && !isCancelled && (
                <div className="mt-4 rounded-[1.25rem] border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-900">
                  {t('Para arquivar, o torneio precisa estar com o status')}
                  <strong> {t('"Cancelado"')}</strong>. {t('Cancele o torneio primeiro (no quadro "Situação do torneio") e só depois arquive — assim a galera é avisada do cancelamento antes do torneio sumir.')}
                </div>
              )}

              {isArchived && (
                <div className="mt-4 rounded-[1.25rem] border border-blue-200 bg-blue-50 p-4 text-sm leading-6 text-blue-900">
                  {t('Desarquivar faz o torneio voltar a aparecer nas listas (respeitando a visibilidade configurada) e na Dashboard.')}
                </div>
              )}

              <div className="mt-5 flex flex-wrap gap-2">
                {isArchived ? (
                  <Button
                    variant="outline"
                    onClick={handleArchiveToggle}
                    disabled={unarchiveMutation.isPending}
                  >
                    <ArchiveRestore className="w-4 h-4 mr-1" />
                    {unarchiveMutation.isPending ? t('Desarquivando…') : t('Desarquivar torneio')}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    onClick={handleArchiveToggle}
                    disabled={!isCancelled || archiveMutation.isPending}
                    title={!isCancelled ? t('Cancele o torneio antes de arquivar') : undefined}
                  >
                    <Archive className="w-4 h-4 mr-1" />
                    {archiveMutation.isPending ? t('Arquivando…') : t('Arquivar torneio')}
                  </Button>
                )}
              </div>
            </PlatformSurfaceCard>
          )}
        </div>
      </div>

      {announcementsOn && <TournamentAnnouncementsCard tournament={tournament} />}

      {fullAdmin && (
        <React.Suspense fallback={null}><TournamentPageImagesCard tournament={tournament} onGo={onGoParceiros || onGo} /></React.Suspense>
      )}

      {fullAdmin && orgToolsOn && (
        <React.Suspense fallback={null}><TournamentOrgToolsCard tournament={tournament} /></React.Suspense>
      )}

      {duplicationOn && duplicateOpen && (
        <DuplicateTournamentDialog
          tournament={tournament}
          open={duplicateOpen}
          onClose={() => setDuplicateOpen(false)}
        />
      )}
    </div>
  );
}
