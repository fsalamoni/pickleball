/**
 * V2CoachAgenda — Painel do professor. Abre em "Hoje" (o que depende dele
 * agora); Agenda, Alunos, Treinos e Negócio na barra; Configurar no cabeçalho.
 *
 * Rota: /aulas (`?aba=` ou `?secao=`, inclusive os ids antigos).
 */

import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { MyTaughtArenaClasses } from '@/v2/components/arenas/classes/MyArenaClasses';
import { sportOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';
import { toast } from 'sonner';
import {
  GraduationCap, Plus, Trash2, Clock, CalendarDays, CalendarOff, Check, X,
  UserCircle, Image as ImageIcon, Users, Wallet, Package, Store, BookOpen, Handshake,
  Sparkles, Megaphone, Tag, Trophy, Sun, Settings, ChevronDown,
} from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';

import { useCoach } from '@/modules/coaches/hooks/useCoaches';
import {
  useCoachAvailability, useSaveAvailability, useCoachLessons, useRespondLesson, useReturnPendingCouponUses,
} from '@/modules/coaches/hooks/useLessons';
import { SLOT_MINUTES_DEFAULT } from '@/modules/coaches/domain/availability';
import { lessonCouponLine } from '@/modules/promo/domain/lessonCoupon';
import {
  partitionLessons, lessonsAwaitingReply, upcomingRepliesFirst, availableActions, lessonStatusLabel, lessonStatusTone,
  lessonFormatLabel, lessonSlots, LESSON_STATUS,
} from '@/modules/coaches/domain/lesson';
import CoachStudentsSection from '@/modules/coaches/components/CoachStudentsSection';
import CoachClinicsSection from '@/modules/coaches/components/CoachClinicsSection';
import CoachPackagesSection from '@/modules/coaches/components/CoachPackagesSection';
import CoachContentSection from '@/modules/coaches/components/CoachContentSection';
import CoachStoreSection from '@/modules/coaches/components/CoachStoreSection';
import CoachPartnersSection from '@/modules/coaches/components/CoachPartnersSection';
import CoachCourtBookingsSection from '@/modules/coaches/components/CoachCourtBookingsSection';
import LinkedClubsSection from '@/modules/clubs/components/LinkedClubsSection';
import { CoachInfoSection, CoachPhotosSection } from '@/modules/coaches/components/CoachProfileSections';
import CoachTodaySection from '@/modules/coaches/components/CoachTodaySection';
import CoachWaitlistSection from '@/modules/coaches/components/CoachWaitlistSection';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import ConfirmDialog from '@/components/ConfirmDialog';
import { V2SectionNav, V2SubTabs } from '@/v2/ui/V2SectionNav';
import {
  V2Badge, V2Button, V2EmptyState, V2Field, V2Input, V2Skeleton, V2Surface,
  V2ErrorState, V2Page,
  PAGE_TITLE,
} from '@/v2/ui/primitives';
import { t, tk, tn } from '@/core/i18n';

// Navegação em dois níveis do painel do professor (Fase 3.2 do plano de UX):
// cinco grupos pelo que o professor FAZ — Hoje · Agenda · Alunos · Treinos ·
// Negócio — e, fora da barra, "Configurar" (perfil, fotos, parceiros), que
// muda pouco e abre pelo menu do cabeçalho.
const COACH_SECTIONS = [
  { id: 'hoje', label: tk('Hoje'), icon: Sun, tabs: [{ value: 'hoje', label: tk('Hoje'), icon: Sun }] },
  { id: 'agenda', label: tk('Agenda'), icon: CalendarDays, tabs: [{ value: 'agenda', label: tk('Calendário'), icon: CalendarDays }] },
  { id: 'alunos', label: tk('Alunos'), icon: Users, tabs: [{ value: 'alunos', label: tk('Alunos'), icon: Users }] },
  {
    id: 'treinos',
    label: tk('Treinos'),
    icon: BookOpen,
    tabs: [
      { value: 'conteudo', label: tk('Conteúdo'), icon: BookOpen },
      { value: 'clinicas', label: tk('Clínicas'), icon: Sparkles },
    ],
  },
  {
    id: 'negocio',
    label: tk('Negócio'),
    icon: Wallet,
    tabs: [
      { value: 'pacotes', label: tk('Pacotes'), icon: Package },
      { value: 'loja', label: tk('Loja'), icon: Store },
      { value: 'divulgacao', label: tk('Divulgação'), icon: Megaphone },
      { value: 'engajamento', label: tk('Engajamento'), icon: Trophy, dica: 'professor-aba-engajamento' },
    ],
  },
];
const SECAO_CONFIGURAR = {
  id: 'configurar',
  label: tk('Configurar'),
  icon: Settings,
  tabs: [
    { value: 'info', label: tk('Informações'), icon: UserCircle },
    { value: 'fotos', label: tk('Fotos'), icon: ImageIcon },
    { value: 'parceiros', label: tk('Parceiros'), icon: Handshake },
  ],
};
const TODAS_SECOES = [...COACH_SECTIONS, SECAO_CONFIGURAR];
const traduzirAbas = (abas) => abas.map((aba) => ({ ...aba, label: t(aba.label) }));
const traduzirSecoes = (secoes) => secoes.map((s) => ({ ...s, label: t(s.label), tabs: traduzirAbas(s.tabs) }));
// Os `?secao=` antigos (avisos, guias e atalhos já gravados) seguem abrindo
// o lugar certo.
const SECAO_ANTIGA = {
  perfil: 'info', comercial: 'pacotes', conteudo: 'conteudo', parceiros: 'parceiros',
  clinicas: 'clinicas', divulgacao: 'divulgacao', engajamento: 'engajamento',
};

// Cupons e campanhas DO PROFESSOR (Onda CG). Sob demanda: o console de
// divulgação só baixa quando a aba abre.
const CoachPromoConsole = lazy(() => import('@/v2/components/promo/CoachPromoConsole'));
// Engajamento (gamificação V2): saúde do trabalho, metas, desafios e
// recompensas do professor — também sob demanda.
const CoachEngagementPanel = lazy(() => import('@/v2/components/gamification/issuer/CoachEngagementPanel'));

/**
 * A aba que abre, pela URL: `?aba=<valor>` (uma aba) ou `?secao=<id>` (a
 * primeira aba da seção, inclusive os ids antigos) — é assim que a tela
 * inicial leva direto à divulgação. Valor desconhecido cai em Hoje, nunca
 * em branco.
 */
export function coachTabFromUrl(params, sections = TODAS_SECOES) {
  const aba = params.get('aba');
  if (aba && sections.some((s) => s.tabs.some((x) => x.value === aba))) return aba;
  const secaoId = params.get('secao');
  const secao = sections.find((s) => s.id === secaoId);
  if (secao) return secao.tabs[0].value;
  const antiga = SECAO_ANTIGA[secaoId];
  if (antiga && sections.some((s) => s.tabs.some((x) => x.value === antiga))) return antiga;
  return 'hoje';
}

const WEEKDAY_SHORT = [tk('Dom'), tk('Seg'), tk('Ter'), tk('Qua'), tk('Qui'), tk('Sex'), tk('Sáb')];

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${t(WEEKDAY_SHORT[date.getDay()])} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

function emptyWindow() {
  return { id: `w_${Math.random().toString(36).slice(2, 9)}`, weekdays: [], start: '08:00', end: '12:00', location: '' };
}

/* ----------------------- Editor de disponibilidade ----------------------- */

export function AvailabilityEditor({ coachId }) {
  const { data: availability, isLoading, isError, refetch } = useCoachAvailability(coachId);
  const save = useSaveAvailability();
  const [windows, setWindows] = useState(null);
  const [slotMinutes, setSlotMinutes] = useState(SLOT_MINUTES_DEFAULT);

  // Inicializa a partir do doc salvo (uma vez).
  // 🐞 Com a leitura FALHANDO, `availability` vinha vazio e o editor abria em
  // branco — "Salvar" gravava a agenda vazia por cima da verdadeira. Só se
  // começa do zero quando a leitura CONFIRMOU que não há disponibilidade.
  React.useEffect(() => {
    if (availability && windows === null) {
      setWindows((availability.windows || []).map((w) => ({ ...w, location: w.location || '' })));
      setSlotMinutes(availability.slot_minutes || SLOT_MINUTES_DEFAULT);
    } else if (!isLoading && !isError && !availability && windows === null) {
      setWindows([]);
    }
  }, [availability, isLoading, isError, windows]);

  if (isError && windows === null) {
    return (
      <V2ErrorState
        title={t('Não foi possível carregar a sua disponibilidade')}
        description={t('Tente de novo antes de editar — salvar agora gravaria a agenda em branco.')}
        onRetry={() => refetch()}
      />
    );
  }
  if (isLoading || windows === null) return <V2Skeleton lines={4} />;

  const toggleWeekday = (idx, wd) => {
    setWindows((prev) => prev.map((w, i) => {
      if (i !== idx) return w;
      const has = w.weekdays.includes(wd);
      return { ...w, weekdays: has ? w.weekdays.filter((d) => d !== wd) : [...w.weekdays, wd].sort((a, b) => a - b) };
    }));
  };
  const setField = (idx, key, val) => setWindows((prev) => prev.map((w, i) => (i === idx ? { ...w, [key]: val } : w)));
  const removeWindow = (idx) => setWindows((prev) => prev.filter((_, i) => i !== idx));

  const handleSave = async () => {
    try {
      await save.mutateAsync({
        coachId,
        input: { windows, slot_minutes: Number(slotMinutes), exceptions: availability?.exceptions || [] },
      });
      toast.success(t('Disponibilidade salva!'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar.'));
    }
  };

  return (
    <V2Surface data-dica="professor-disponibilidade">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-ink" />
          <h2 className="font-display text-lg font-bold text-ink">{t('Disponibilidade semanal')}</h2>
        </div>
        <V2Button size="sm" variant="ghost" onClick={() => setWindows((p) => [...p, emptyWindow()])} data-dica="professor-janela">
          <Plus className="mr-1 h-4 w-4" /> {t('Janela')}
        </V2Button>
      </div>

      {windows.length === 0 ? (
        <V2EmptyState
          icon={CalendarOff}
          title={t('Sem janelas de horário')}
          description={t('Adicione as janelas em que você dá aula. Os alunos verão os horários livres para solicitar.')}
        />
      ) : (
        <div className="space-y-3">
          {windows.map((w, idx) => (
            <div key={w.id} className="rounded-2xl border border-gray-100 bg-paper p-3">
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_SHORT.map((label, wd) => (
                  <button
                    key={wd}
                    type="button"
                    onClick={() => toggleWeekday(idx, wd)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      w.weekdays.includes(wd) ? 'border-ink bg-ink text-white' : 'border-gray-200 text-gray-500 hover:bg-white'
                    }`}
                  >
                    {t(label)}
                  </button>
                ))}
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-4">
                <V2Field label={t('Início')}>
                  <V2Input type="time" value={w.start} onChange={(e) => setField(idx, 'start', e.target.value)} />
                </V2Field>
                <V2Field label={t('Fim')}>
                  <V2Input type="time" value={w.end} onChange={(e) => setField(idx, 'end', e.target.value)} />
                </V2Field>
                <V2Field label={t('Local (opcional)')} className="sm:col-span-2">
                  <V2Input value={w.location} onChange={(e) => setField(idx, 'location', e.target.value)} maxLength={120} placeholder={t('Ex.: Arena X, quadra 2')} />
                </V2Field>
              </div>
              <div className="mt-2 flex justify-end">
                <button type="button" onClick={() => removeWindow(idx)} className="text-xs font-bold text-red-500 hover:text-red-700">
                  <Trash2 className="mr-1 inline h-3 w-3" /> {t('Remover janela')}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-gray-100 pt-4">
        <V2Field label={t('Duração de cada aula (min)')} className="w-40">
          <V2Input type="number" min="15" max="240" step="15" value={slotMinutes} onChange={(e) => setSlotMinutes(e.target.value)} />
        </V2Field>
        <V2Button onClick={handleSave} disabled={save.isPending} data-dica="professor-salvar-disponibilidade">
          {save.isPending ? t('Salvando…') : t('Salvar disponibilidade')}
        </V2Button>
      </div>
    </V2Surface>
  );
}

/* ----------------------------- Card de aula ----------------------------- */

function LessonCard({ lesson, onAction, isPending }) {
  const slots = lessonSlots(lesson);
  const first = slots[0];
  const actions = availableActions(lesson, 'coach');
  return (
    <div className="rounded-2xl border border-gray-100 bg-paper p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-bold text-ink">{lesson.student_name || t('Aluno')}</p>
            <V2Badge tone={lessonStatusTone(lesson.status)}>{lessonStatusLabel(lesson.status)}</V2Badge>
            <V2Badge tone="neutral">{t(lessonFormatLabel(lesson.format))}</V2Badge>
            <SportBadges sports={[sportOf(lesson)]} />
          </div>
          <div className="mt-1 flex items-center gap-1 text-xs text-gray-500">
            <CalendarDays className="h-3.5 w-3.5" />
            {first ? `${fmtDate(first.date)} · ${first.start}–${first.end}` : t('Horário a combinar')}
            {slots.length > 1 && <span className="ml-1">{tn(slots.length - 1, '+{n} data', '+{n} datas')}</span>}
          </div>
          {lesson.notes && <p className="mt-1.5 text-xs text-gray-500">{lesson.notes}</p>}
          {lesson.coupon?.code && (
            <p className={`mt-1.5 inline-flex items-start gap-1 rounded-xl px-2 py-0.5 text-2xs font-bold leading-4 ${lesson.coupon.status === 'rejected' ? 'bg-amber-50 text-amber-800' : 'bg-acid/20 text-ink'}`}>
              <Tag className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> <span>{lessonCouponLine(lesson.coupon, { lessonStatus: lesson.status, traduzir: true })}</span>
            </p>
          )}
        </div>
      </div>
      {actions.length > 0 && (
        <div className="mt-3 flex flex-wrap justify-end gap-2">
          {actions.map((a) => {
            const destructive = a.to === LESSON_STATUS.DECLINED || a.to === LESSON_STATUS.CANCELLED;
            const Icon = a.to === LESSON_STATUS.CONFIRMED || a.to === LESSON_STATUS.COMPLETED ? Check : X;
            if (destructive) {
              return (
                <ConfirmDialog
                  key={a.to}
                  title={t('{acao} aula?', { acao: t(a.label) })}
                  description={a.to === LESSON_STATUS.DECLINED
                    ? t('A aula de {aluno} será recusada.', { aluno: lesson.student_name || t('aluno') })
                    : t('A aula de {aluno} será cancelada.', { aluno: lesson.student_name || t('aluno') })}
                  confirmLabel={t(a.label)}
                  onConfirm={() => onAction(lesson, a.to)}
                  trigger={(
                    <button type="button" disabled={isPending} className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-600 hover:bg-red-100 disabled:opacity-50">
                      <Icon className="mr-1 inline h-3 w-3" /> {t(a.label)}
                    </button>
                  )}
                />
              );
            }
            return (
              <button
                key={a.to}
                type="button"
                disabled={isPending}
                onClick={() => onAction(lesson, a.to)}
                className="rounded-full border border-ink bg-ink px-3 py-1 text-xs font-bold text-white hover:bg-ink/90 disabled:opacity-50"
              >
                <Icon className="mr-1 inline h-3 w-3" /> {t(a.label)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Página -------------------------------- */

function V2CoachAgendaContent() {
  const { user, isAuthenticated } = useAuth();
  const { data: coach, isLoading: coachLoading, isError: perfilFalhou, refetch: recarregarPerfil } = useCoach(user?.uid);
  const {
    data: lessons = [], isLoading: lessonsLoading, isError: aulasFalharam, refetch: recarregarAulas,
  } = useCoachLessons(user?.uid);
  const respond = useRespondLesson();
  // Aula que o aluno cancelou com o cupom já contado: o uso volta para ele.
  useReturnPendingCouponUses(lessons, user?.uid);
  const sections = TODAS_SECOES;

  const [params, setParams] = useSearchParams();
  const [tabEscolhida, setTabEscolhida] = useState(null);
  // A URL manda quando diz a aba: um link com `?aba=` (um aviso, um guia das
  // dicas) tem de trocar a aba mesmo com o painel já aberto noutra.
  const urlDizAba = Boolean(params.get('aba') || params.get('secao'));
  const tab = urlDizAba ? coachTabFromUrl(params, sections) : (tabEscolhida || coachTabFromUrl(params, sections));
  const setTab = (valor) => {
    setTabEscolhida(valor);
    // A aba vai para a URL: recarregar ou voltar não perde o lugar.
    const next = new URLSearchParams(params);
    next.set('aba', valor);
    next.delete('secao');
    setParams(next, { replace: true });
  };

  const { upcoming, history } = useMemo(() => partitionLessons(lessons), [lessons]);
  // Os pedidos que esperam resposta vêm primeiro: só eles dependem do professor.
  const proximas = useMemo(() => upcomingRepliesFirst(upcoming), [upcoming]);
  const aResponder = useMemo(() => lessonsAwaitingReply(upcoming).length, [upcoming]);

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (coachLoading) return <V2Page><V2Skeleton lines={6} /></V2Page>;

  // Falha não é "você não é professor": o convite a criar o perfil mandaria o
  // professor recadastrar o que já tem.
  if (!coach && perfilFalhou) {
    return (
      <V2Page className="space-y-6">
        <V2ErrorState
          title={t('Não foi possível abrir o seu painel de professor')}
          description={t('O seu perfil continua lá — a conexão falhou no meio do caminho.')}
          onRetry={() => recarregarPerfil()}
        />
      </V2Page>
    );
  }

  if (!coach) {
    // Professor da ARENA sem perfil de professor da plataforma: a agenda dele
    // nas arenas vem primeiro — sem isto, ele abria "Minha agenda" e lia que
    // não é professor, com aulas marcadas.
    return (
      <V2Page className="space-y-6">
        <MyTaughtArenaClasses />
        <V2Surface>
          <V2EmptyState
            icon={GraduationCap}
            title={t('Você ainda não tem perfil de professor')}
            description={t('Crie seu perfil de professor para publicar horários e receber solicitações de aula.')}
            action={<Link to="/coaches" className="text-sm font-bold text-ink underline">{t('Criar perfil de professor →')}</Link>}
          />
        </V2Surface>
      </V2Page>
    );
  }

  const activeSection = sections.find((s) => s.tabs.some((x) => x.value === tab)) || sections[0];

  const handleAction = async (lesson, nextStatus) => {
    try {
      await respond.mutateAsync({ lesson, nextStatus });
      toast.success(t('Aula atualizada.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível atualizar a aula.'));
    }
  };

  const coachId = user.uid;

  return (
    <V2Page>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h1 className={PAGE_TITLE}>{t('Painel do professor')}</h1>
        <div className="flex items-center gap-2">
          <Link to={`/coaches/${coachId}`} className="text-xs font-bold text-ink hover:underline">{t('Ver perfil público →')}</Link>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <V2Button size="sm" variant={activeSection.id === 'configurar' ? 'primary' : 'secondary'} aria-label={t('Configurar o perfil de professor')}>
                <Settings className="h-4 w-4" aria-hidden /> {t('Configurar')} <ChevronDown className="h-3.5 w-3.5" aria-hidden />
              </V2Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {SECAO_CONFIGURAR.tabs.map((aba) => (
                <DropdownMenuItem key={aba.value} onSelect={() => setTab(aba.value)}>
                  <aba.icon className="mr-2 h-4 w-4" aria-hidden /> {t(aba.label)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <p className="mb-5 font-medium text-gray-500">{t('O que depende de você hoje, a agenda, os alunos, os treinos e o seu negócio.')}</p>

      {/* Navegação em dois níveis — quebra em linhas, nunca rola para o lado */}
      <div className="space-y-3">
        <V2SectionNav
          ariaLabel={t('Seções do painel do professor')}
          dica="professor-secoes"
          sections={traduzirSecoes(COACH_SECTIONS)}
          activeId={activeSection.id}
          onSelect={(section) => setTab(section.tabs[0].value)}
        />
        {activeSection.tabs.length > 1 && (
          <V2SubTabs
            ariaLabel={t('Abas de {secao}', { secao: t(activeSection.label) })}
            tabs={traduzirAbas(activeSection.tabs)}
            activeValue={tab}
            onSelect={(aba) => setTab(aba.value)}
          />
        )}
      </div>

      <div className="mt-6 space-y-6">
        {tab === 'hoje' && (
          <CoachTodaySection
            coachId={coachId}
            coach={coach}
            lessons={lessons}
            lessonsLoading={lessonsLoading}
            lessonsFailed={aulasFalharam}
            onRetryLessons={() => recarregarAulas()}
            renderLesson={(l) => <LessonCard key={l.id} lesson={l} onAction={handleAction} isPending={respond.isPending} />}
            onAbrir={setTab}
          />
        )}
        {tab === 'info' && <CoachInfoSection coach={coach} />}
        {tab === 'fotos' && <CoachPhotosSection coach={coach} />}
        {tab === 'agenda' && (
          <>
            {/* As próximas aulas vêm PRIMEIRO, com os pedidos que esperam
                resposta no topo: é o que tem prazo (o aluno está esperando para
                marcar). Antes elas ficavam no fim da aba, abaixo do editor de
                disponibilidade — configuração que muda pouco. */}
            <V2Surface>
              <div className="mb-4 flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg font-bold text-ink">{t('Próximas aulas')}</h2>
                {!lessonsLoading && !aulasFalharam && aResponder > 0 && (
                  <V2Badge tone="amber">
                    {tn(aResponder, '{n} pedido esperando a sua resposta', '{n} pedidos esperando a sua resposta')}
                  </V2Badge>
                )}
              </div>
              {lessonsLoading ? (
                <V2Skeleton lines={3} />
              ) : aulasFalharam ? (
                <V2ErrorState
                  inline
                  title={t('Não foi possível carregar as suas aulas')}
                  description={t('Pode haver pedido de aula esperando resposta.')}
                  onRetry={() => recarregarAulas()}
                />
              ) : upcoming.length === 0 ? (
                <V2EmptyState icon={CalendarDays} title={t('Nenhuma aula agendada')} description={t('Solicitações de aula dos alunos aparecem aqui para você confirmar.')} />
              ) : (
                <div className="space-y-2">
                  {proximas.map((l) => <LessonCard key={l.id} lesson={l} onAction={handleAction} isPending={respond.isPending} />)}
                </div>
              )}
            </V2Surface>
            {/* As aulas que ele dá na agenda das ARENAS (módulo de aulas). */}
            <MyTaughtArenaClasses />
            <CoachWaitlistSection coachId={coachId} />
            <AvailabilityEditor coachId={coachId} />
            <CoachCourtBookingsSection coach={coach} />
            {history.length > 0 && (
              <V2Surface>
                <h2 className="mb-4 font-display text-lg font-bold text-ink">{t('Histórico')}</h2>
                <div className="space-y-2">
                  {history.map((l) => <LessonCard key={l.id} lesson={l} onAction={handleAction} isPending={respond.isPending} />)}
                </div>
              </V2Surface>
            )}
          </>
        )}
        {tab === 'alunos' && <CoachStudentsSection coachId={coachId} lessons={lessons} />}
        {tab === 'clinicas' && <CoachClinicsSection coachId={coachId} coachName={coach.display_name || user?.displayName || ''} />}
        {tab === 'pacotes' && <CoachPackagesSection coachId={coachId} />}
        {tab === 'loja' && <CoachStoreSection coachId={coachId} />}
        {tab === 'conteudo' && <CoachContentSection coachId={coachId} />}
        {tab === 'divulgacao' && (
          <Suspense fallback={<V2Skeleton lines={4} />}>
            <CoachPromoConsole coachId={coachId} coach={coach} />
          </Suspense>
        )}
        {tab === 'engajamento' && (
          <Suspense fallback={<V2Skeleton lines={4} />}>
            <CoachEngagementPanel coach={{ id: coachId, name: coach.display_name || user?.displayName || '' }} />
          </Suspense>
        )}
        {tab === 'parceiros' && (
          <>
            <CoachPartnersSection coachId={coachId} />
            <LinkedClubsSection ownerType="coach" ownerId={coachId} canManage title={t('Meus clubes')} />
          </>
        )}
      </div>
    </V2Page>
  );
}

export default function V2CoachAgenda() {
  return <V2CoachAgendaContent />;
}
