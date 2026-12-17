/**
 * V2StudentLessons — "Minhas aulas" do aluno: aulas solicitadas/agendadas
 * com professores, e as matrículas nas aulas das ARENAS (todas as arenas).
 * Gated pela flag coach_lessons.
 *
 * Rota: /minhas-aulas
 * Aditivo.
 */

import React, { useMemo } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { sportOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';
import { toast } from 'sonner';
import { CalendarDays, GraduationCap, Tag } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useStudentLessons, useRespondLesson } from '@/modules/coaches/hooks/useLessons';
import { useStudentSales } from '@/modules/coaches/hooks/usePackages';
import {
  partitionLessons, availableActions, lessonStatusLabel, lessonStatusTone,
  lessonFormatLabel, lessonSlots, LESSON_STATUS,
} from '@/modules/coaches/domain/lesson';
import { creditsRemaining, isSaleActive } from '@/modules/coaches/domain/package';
import { formatPrice } from '@/modules/arenas/domain/pricing';
import { lessonCouponLine } from '@/modules/promo/domain/lessonCoupon';
import ConfirmDialog from '@/components/ConfirmDialog';
import { MyArenaEnrollments } from '@/v2/components/arenas/classes/MyArenaClasses';
import MyCoachLinks from '@/v2/components/coach/MyCoachLinks';
import MyCoachWaitlists from '@/modules/coaches/components/MyCoachWaitlists';

import {
  V2Badge, V2EmptyState, V2ErrorState, V2Skeleton, V2Surface, V2Page,
  PAGE_TITLE,
} from '@/v2/ui/primitives';
import { t, tk } from '@/core/i18n';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeOf, placeQuery } from '@/core/domain/maps';

const WEEKDAY_SHORT = [tk('Dom'), tk('Seg'), tk('Ter'), tk('Qua'), tk('Qui'), tk('Sex'), tk('Sáb')];

function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${t(WEEKDAY_SHORT[date.getDay()])} ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`;
}

function StudentLessonCard({ lesson, onCancel, isPending }) {
  const slots = lessonSlots(lesson);
  const first = slots[0];
  const canCancel = availableActions(lesson, 'student').some((a) => a.to === LESSON_STATUS.CANCELLED);
  return (
    <div className="rounded-2xl border border-gray-100 bg-paper p-3">
      <div className="flex flex-wrap items-center gap-2">
        <V2Badge tone={lessonStatusTone(lesson.status)}>{lessonStatusLabel(lesson.status)}</V2Badge>
        <V2Badge tone="neutral">{lessonFormatLabel(lesson.format)}</V2Badge>
        <SportBadges sports={[sportOf(lesson)]} />
      </div>
      <div className="mt-1.5 flex items-center gap-1 text-xs text-gray-500">
        <CalendarDays className="h-3.5 w-3.5" />
        {first ? `${fmtDate(first.date)} · ${first.start}–${first.end}` : t('Horário a combinar')}
        {slots.length > 1 && <span className="ml-1">+{slots.length - 1} data(s)</span>}
      </div>
      {lesson.location && <p className="mt-1 text-xs text-gray-500">📍 {lesson.location}</p>}
      {/* "Como chegar" à aula (docs/66). */}
      {lesson.location && <PlaceMap compact className="mt-1 text-xs" query={placeQuery(placeOf(lesson.location))} />}
      {lesson.coupon?.code && (
        <p className={`mt-1.5 inline-flex items-start gap-1 rounded-xl px-2 py-0.5 text-2xs font-bold leading-4 ${lesson.coupon.status === 'rejected' ? 'bg-amber-50 text-amber-800' : 'bg-acid/20 text-ink'}`}>
          <Tag className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> <span>{lessonCouponLine(lesson.coupon, { lessonStatus: lesson.status, traduzir: true })}</span>
        </p>
      )}
      {canCancel && (
        <div className="mt-3 flex justify-end">
          <ConfirmDialog
            title={t('Cancelar aula?')}
            description={t('A aula será cancelada e o professor avisado.')}
            confirmLabel={t('Cancelar aula')}
            onConfirm={() => onCancel(lesson)}
            trigger={(
              <button type="button" disabled={isPending} className="rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-bold text-red-600 hover:bg-red-100 disabled:opacity-50">
                {t('Cancelar')}
              </button>
            )}
          />
        </div>
      )}
    </div>
  );
}

function PackageBalance({ sales }) {
  const active = sales.filter((s) => isSaleActive(s));
  if (active.length === 0) return null;
  return (
    <V2Surface>
      <h2 className="mb-4 font-display text-lg font-bold text-ink">{t('Meus créditos')}</h2>
      <div className="space-y-2">
        {active.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-gray-100 bg-paper p-3">
            <div>
              <p className="font-bold text-ink">{s.package_name}</p>
              <p className="text-xs text-gray-500">
                {formatPrice(s.price)}{s.expires_at && ` · ${t('válido até {data}', { data: s.expires_at })}`}
              </p>
            </div>
            <V2Badge tone="green">{creditsRemaining(s)} aula(s) restante(s)</V2Badge>
          </div>
        ))}
      </div>
    </V2Surface>
  );
}

function V2StudentLessonsContent() {
  const { user, isAuthenticated } = useAuth();
  const { data: lessons = [], isLoading, isError, refetch } = useStudentLessons(user?.uid);
  const { data: sales = [] } = useStudentSales(user?.uid);
  const respond = useRespondLesson();
  // Aceitar, recusar e deixar de ser aluno chegam com o Centro de Treino ou a Minha área.
  const trainingOn = true;
  const userHubOn = true;

  const { upcoming, history } = useMemo(() => partitionLessons(lessons), [lessons]);

  if (!isAuthenticated) return <Navigate to="/login" replace />;

  const handleCancel = async (lesson) => {
    try {
      await respond.mutateAsync({ lesson, nextStatus: LESSON_STATUS.CANCELLED });
      toast.success(t('Aula cancelada.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível cancelar.'));
    }
  };

  return (
    <V2Page className="space-y-6">
      <div>
        <h1 className={PAGE_TITLE}>{t('Minhas aulas')}</h1>
        <p className="mt-2 font-medium text-gray-500">{t('Acompanhe suas aulas com professores.')}</p>
      </div>

      <PackageBalance sales={sales} />

      {(trainingOn || userHubOn) && <MyCoachLinks />}

      {/* As aulas da agenda das ARENAS (módulo de aulas). Antes só apareciam
          dentro da página de cada arena. Some sozinho sem matrícula. */}
      <MyArenaEnrollments />

      <V2Surface>
        <h2 className="mb-4 font-display text-lg font-bold text-ink">{t('Próximas com professores')}</h2>
        {isLoading ? (
          <V2Skeleton lines={3} />
        ) : isError ? (
          // Falhar não é "nenhuma aula": afirmar isso faria a pessoa não ir à
          // aula que tem marcada (docs/27-FALHA-NAO-E-VAZIO.md).
          <V2ErrorState
            title={t('Não foi possível carregar suas aulas')}
            description={t('Suas aulas continuam marcadas — só não conseguimos buscá-las agora.')}
            onRetry={() => refetch()}
          />
        ) : upcoming.length === 0 ? (
          <V2EmptyState
            icon={GraduationCap}
            title={t('Nenhuma aula agendada')}
            description={t('Encontre um professor no diretório e solicite sua primeira aula.')}
            action={<Link to="/coaches" className="text-sm font-bold text-ink underline">{t('Ver professores →')}</Link>}
          />
        ) : (
          <div className="space-y-2">
            {upcoming.map((l) => <StudentLessonCard key={l.id} lesson={l} onCancel={handleCancel} isPending={respond.isPending} />)}
          </div>
        )}
      </V2Surface>

      <MyCoachWaitlists />

      {history.length > 0 && (
        <V2Surface>
          <h2 className="mb-4 font-display text-lg font-bold text-ink">{t('Histórico')}</h2>
          <div className="space-y-2">
            {history.map((l) => <StudentLessonCard key={l.id} lesson={l} onCancel={handleCancel} isPending={respond.isPending} />)}
          </div>
        </V2Surface>
      )}
    </V2Page>
  );
}

export default function V2StudentLessons() {
  return <V2StudentLessonsContent />;
}
