/**
 * V2CoachProfile — Perfil público de um professor + lista de arenas
 * onde ele é residente (Sprint 4 PRO-15).
 *
 * Rota: /coaches/:coachId
 */

import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useParams, Navigate, useSearchParams } from 'react-router-dom';
import { GraduationCap, MapPin, Award, MessageCircle, Video, Phone, Mail, Store, Image as ImageIcon } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { useCoach, useCoachResidencies } from '@/modules/coaches/hooks/useCoaches';
import { useArena } from '@/modules/arenas/hooks/useArenas';
import { canAcceptStudents } from '@/modules/coaches/domain/coach';
import { STUDENT_STATUS } from '@/modules/coaches/domain/student';
import { visibleContent, sortContent, contentCategoryLabel, sanitizeVideoUrl, CONTENT_VISIBILITY } from '@/modules/coaches/domain/content';
import { coachProductCategoryLabel, formatCoachProductPrice } from '@/modules/coaches/domain/coachProduct';
import { useStudentCoaches } from '@/modules/coaches/hooks/useStudents';
import { useCoachContent } from '@/modules/coaches/hooks/useContent';
import { useCoachProducts } from '@/modules/coaches/hooks/useCoachProducts';
import CoachClinicsPublic from '@/modules/coaches/components/CoachClinicsPublic';
import { PhotoLightbox } from '@/components/ui/photo-lightbox';
import LinkedClubsSection from '@/modules/clubs/components/LinkedClubsSection';
import RequestLessonDialog from '@/modules/coaches/components/RequestLessonDialog';
import { V2FavoriteCoachButton, V2CoachShareButton } from '@/v2/components/coach/V2CoachActions';
import V2CoachAvailabilityCalendar from '@/v2/components/coach/V2CoachAvailabilityCalendar';
import { CoachFederationBadges } from '@/v2/components/federations/coaching/CoachBadges';
import { useHashScroll } from '@/v2/ui/useHashScroll';
import {
  V2Badge, V2Button, V2EmptyState, V2Surface, V2Skeleton,
  V2ErrorState, V2BackLink, V2Page,
  PAGE_TITLE,
} from '@/v2/ui/primitives';
import { sportsOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';
import { t } from '@/core/i18n';

// Promoções do professor (Onda CG, flag `coach_marketing`) — sob demanda: com
// a flag desligada, o perfil não baixa nada do marketing.
const SellerMarketTeaser = lazy(() => import('@/v2/components/marketplace/SellerMarketTeaser'));
const CoachPromosSection = lazy(() => import('@/v2/components/promo/CoachPromosSection'));

function ResidencyCard({ residency }) {
  const { data: arena } = useArena(residency.arena_id);
  if (!arena) return null;
  return (
    <div className="rounded-2xl border border-gray-100 bg-paper p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1">
          <Link to={`/arenas/${arena.id}`} className="text-sm font-bold text-ink hover:underline">
            {arena.name}
          </Link>
          {arena.city && (
            <div className="mt-0.5 flex items-center gap-1 text-xs text-gray-500">
              <MapPin className="h-3 w-3" /> {arena.city}{arena.state && `, ${arena.state}`}
            </div>
          )}
          {residency.notes && <p className="mt-1 text-xs text-gray-500">{residency.notes}</p>}
        </div>
        <div className="flex flex-col items-end gap-1">
          {residency.status === 'paused' ? <V2Badge tone="amber">{t('Pausado')}</V2Badge> : <V2Badge tone="green">{t('Ativo')}</V2Badge>}
        </div>
      </div>
    </div>
  );
}

export default function V2CoachProfile() {
  const { coachId } = useParams();
  const mercadoOn = useFeatureFlag(FEATURE_FLAG.MARKETPLACE);
  const { user, isAuthenticated } = useAuth();
  const { data: coach, isLoading, isError: perfilFalhou, refetch: recarregarPerfil } = useCoach(coachId);
  const { data: residencies = [], isError: arenasFalharam, refetch: recarregarArenas } = useCoachResidencies(coachId);
  const [requesting, setRequesting] = useState(false);
  // O código de um cupom do professor ("Usar ao pedir a aula"), para o pedido.
  const [cupomDoPedido, setCupomDoPedido] = useState('');
  const [params, setParams] = useSearchParams();
  useHashScroll();
  const lessonsOn = true;
  const linkedClubsOn = true;
  const clinicsOn = true;

  const isOwn = user?.uid === coachId;
  const canRequestLesson = lessonsOn && !isOwn && coach && canAcceptStudents(coach);

  // Relação do visitante com o professor (para conteúdo só-alunos).
  const { data: myLinks = [] } = useStudentCoaches(lessonsOn && !isOwn ? user?.uid : null);
  const isStudent = myLinks.some((l) => l.coach_id === coachId && l.status === STUDENT_STATUS.ACTIVE);
  const { data: contentRaw = [] } = useCoachContent(lessonsOn ? coachId : null, { full: isOwn || isStudent });
  const libraryItems = sortContent(visibleContent(contentRaw, { isOwner: isOwn, isStudent }));
  // Loja pública: sempre só os produtos marcados como públicos (preview fiel).
  const { data: storeProducts = [] } = useCoachProducts(lessonsOn ? coachId : null, { full: false });

  // `?marcar=1` (o banner "Marcar aula") abre o pedido — uma vez, e sai da URL
  // para voltar/recarregar não reabrir. `?cupom=` chega junto, se houver.
  // 🐞 Com o professor sem aceitar alunos, o link não fazia NADA: a pessoa
  // tocava no banner e caía no perfil sem saber por que o pedido não abriu.
  // Agora a tela diz — e guarda o código, que segue valendo.
  const [semVagas, setSemVagas] = useState(null);
  useEffect(() => {
    if (params.get('marcar') !== '1' || !coach) return;
    const codigo = params.get('cupom') || '';
    if (canRequestLesson) {
      setCupomDoPedido(codigo);
      setRequesting(true);
    } else if (!isOwn) {
      setSemVagas({ cupom: codigo });
    }
    const next = new URLSearchParams(params);
    next.delete('marcar');
    next.delete('cupom');
    setParams(next, { replace: true });
  }, [params, setParams, canRequestLesson, coach, isOwn]);

  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (isLoading) return <V2Page><V2Skeleton lines={6} /></V2Page>;
  // Falha não é "professor não encontrado": quem recebeu o link do professor
  // concluiria que ele saiu da plataforma.
  if (!coach && perfilFalhou) return (
    <V2Page>
      <V2ErrorState
        title={t('Não foi possível abrir o perfil deste professor')}
        description={t('A conexão falhou no meio do caminho. Tente de novo.')}
        onRetry={() => recarregarPerfil()}
      />
    </V2Page>
  );
  if (!coach) return (
    <V2Page>
      <V2EmptyState icon={GraduationCap} title={t('Professor não encontrado')} />
      <Link to="/coaches" className="mt-3 inline-block text-sm font-bold text-ink">{t('← Voltar ao diretório')}</Link>
    </V2Page>
  );

  return (
    <V2Page className="space-y-4">
      <V2BackLink to="/coaches">{t('Professores')}</V2BackLink>

      {semVagas && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <p>
            <strong>{t('{nome} não está aceitando alunos novos agora', { nome: coach.display_name || t('Este professor') })}</strong>{t(', então o pedido de aula não abre.')}
            {semVagas.cupom && <> {t('Guarde o código')} <strong>{semVagas.cupom}</strong>{t(': ele segue valendo enquanto a promoção estiver no ar.')}</>}
            {coach.contact_whatsapp && ` ${t('Se quiser, fale com ele pelo WhatsApp logo abaixo.')}`}
          </p>
          <button type="button" onClick={() => setSemVagas(null)}
            className="shrink-0 text-xs font-bold text-amber-900 underline">
            {t('Entendi')}
          </button>
        </div>
      )}

      {/* Header */}
      <V2Surface>
        <div className="flex items-start gap-3">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-ink text-2xl font-bold text-acid">
            {coach.display_name?.[0] || '?'}
          </div>
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <h1 className={PAGE_TITLE}>{coach.display_name}</h1>
              {coach.accepting_students && <V2Badge tone="green">{t('Aceitando alunos')}</V2Badge>}
              {!coach.active && <V2Badge tone="red">{t('Inativo')}</V2Badge>}
            </div>
            {coach.bio && <p className="mt-2 whitespace-pre-line text-sm text-gray-600">{coach.bio}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {/* Os esportes que ensina (docs/62 §5N): somem com as flags desligadas. */}
              <SportBadges sports={sportsOf(coach)} tone="acid" />
              {(coach.modalities || []).map((m) => (
                <V2Badge key={m} tone="blue">{m}</V2Badge>
              ))}
            </div>
            <CoachFederationBadges uid={coachId} />
            {coach.regions?.length > 0 && (
              <div className="mt-2 flex items-center gap-1 text-sm text-gray-500">
                <MapPin className="h-4 w-4" /> {coach.regions.join(' · ')}
              </div>
            )}
            {coach.hourly_rate != null && (
              <div className="mt-2 inline-flex items-center gap-1 rounded-2xl bg-green-50 px-3 py-1.5 text-sm font-bold text-green-700">
                <Award className="h-4 w-4" /> R$ {Number(coach.hourly_rate).toFixed(2)}/h
              </div>
            )}
            {coach.certifications?.length > 0 && (
              <div className="mt-3">
                <p className="text-xs font-bold uppercase tracking-widest text-gray-500">{t('Certificações')}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {coach.certifications.map((c) => <V2Badge key={c} tone="neutral">{c}</V2Badge>)}
                </div>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {canRequestLesson && (
                <V2Button size="sm" onClick={() => setRequesting(true)}>
                  <MessageCircle className="h-4 w-4" /> {t('Solicitar aula')}
                </V2Button>
              )}
              {coach.contact_whatsapp && (
                <a
                  href={`https://wa.me/${String(coach.contact_whatsapp).replace(/\D/g, '')}`}
                  target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-green-200 bg-green-50 px-3 py-1.5 text-xs font-bold text-green-700 hover:bg-green-100"
                >
                  <Phone className="h-3.5 w-3.5" /> {t('WhatsApp')}
                </a>
              )}
              {coach.contact_email && (
                <a
                  href={`mailto:${coach.contact_email}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-bold text-ink hover:bg-paper"
                >
                  <Mail className="h-3.5 w-3.5" /> {t('E-mail')}
                </a>
              )}
              {/*
                Página pública: NÃO mostrar botões de gestão (item 3.2).
                Gestão vai pro Painel do Professor (/aulas). Mantemos só
                'Ver perfil de atleta' (navegação, não gestão) + Like + Share.
              */}
              <Link to={`/atleta/${coachId}`} className="text-xs font-bold text-ink hover:underline">
                {t('Ver perfil de atleta →')}
              </Link>
              <V2FavoriteCoachButton coach={coach} />
              <V2CoachShareButton coach={coach} />
            </div>
          </div>
        </div>
      </V2Surface>

      {/* Promoções do professor — logo depois do cabeçalho: têm prazo. */}
      <Suspense fallback={null}>
        <CoachPromosSection
          coachId={coachId}
          onUseInLesson={canRequestLesson ? (code) => { setCupomDoPedido(code); setRequesting(true); } : undefined}
        />
      </Suspense>

      {/* Fotos */}
      {coach.photos?.length > 0 && (
        <V2Surface>
          <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
            <ImageIcon className="h-4 w-4" /> {t('Fotos')}
          </h3>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {coach.photos.map((url, i) => (
              <PhotoLightbox
                key={url || i}
                src={url}
                alt={t('Foto {n} de {nome}', { n: i + 1, nome: coach.display_name })}
                trigger={<img src={url} alt="" loading="lazy" decoding="async" className="h-28 w-full cursor-zoom-in rounded-2xl object-cover" />}
              />
            ))}
          </div>
        </V2Surface>
      )}

      {/* Loja pública */}
      {lessonsOn && storeProducts.length > 0 && (
        <V2Surface id="professor-loja" className="scroll-mt-4">
          <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
            <Store className="h-4 w-4" /> {t('Loja')}
          </h3>
          <p className="mt-1 text-sm text-gray-500">{t('Produtos à venda com este professor. Combine o pagamento diretamente.')}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {storeProducts.map((p) => (
              <div key={p.id} className="rounded-2xl border border-gray-100 bg-paper p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-bold text-ink line-clamp-1">{p.name}</p>
                    {p.description && <p className="mt-0.5 text-xs text-gray-500 line-clamp-2">{p.description}</p>}
                  </div>
                  <V2Badge tone="neutral">{coachProductCategoryLabel(p.category)}</V2Badge>
                </div>
                <p className="mt-2 font-display text-lg font-bold text-ink">{formatCoachProductPrice(p.price)}</p>
              </div>
            ))}
          </div>
        </V2Surface>
      )}

      {/* Também no Mercado (flag `marketplace`) — some sem anúncio no ar. */}
      {mercadoOn && (
        <div id="professor-mercado" className="scroll-mt-4">
          <Suspense fallback={null}><SellerMarketTeaser sellerKey={`coach_${coachId}`} quem={coach?.name || coach?.display_name} /></Suspense>
        </div>
      )}

      {/* Calendário público de disponibilidade (item 3.1) */}
      <div id="professor-agenda" className="scroll-mt-4">
        <V2CoachAvailabilityCalendar
          coach={coach}
          onRequestLesson={() => setRequesting(true)}
        />
      </div>

      {/* Residências — apenas visualização pública (item 3.2) */}
      <V2Surface>
        <h3 className="font-display text-base font-bold text-ink">{t('Arenas parceiras')}</h3>
        <div className="mt-3 space-y-2">
          {arenasFalharam ? (
            <V2ErrorState inline title={t('Não foi possível carregar as arenas parceiras')} onRetry={() => recarregarArenas()} />
          ) : residencies.length === 0 ? (
            <p className="text-sm text-gray-500">{t('Nenhuma arena vinculada ainda.')}</p>
          ) : (
            residencies.map((r) => (
              <ResidencyCard key={r.id} residency={r} />
            ))
          )}
        </div>
      </V2Surface>

      {/* Clínicas e workshops abertos (flag coach_clinics) */}
      {clinicsOn && <div id="professor-clinicas" className="scroll-mt-4"><CoachClinicsPublic coachId={coachId} /></div>}

      {/* Biblioteca de conteúdo (PRO-18) — só visualização pública (item 3.2) */}
      {lessonsOn && libraryItems.length > 0 && (
        <V2Surface id="professor-conteudo" className="scroll-mt-4">
          <h3 className="font-display text-base font-bold text-ink">{t('Biblioteca de conteúdo')}</h3>
          {libraryItems.length === 0 ? (
            <p className="mt-3 text-sm text-gray-500">{t('Nenhum conteúdo publicado ainda.')}</p>
          ) : (
            <div className="mt-3 space-y-2">
              {libraryItems.map((item) => (
                <div key={item.id} className="rounded-2xl border border-gray-100 bg-paper p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-ink">{item.title}</p>
                    <V2Badge tone="blue">{contentCategoryLabel(item.category)}</V2Badge>
                    {item.visibility === CONTENT_VISIBILITY.STUDENTS && <V2Badge tone="amber">{t('Só alunos')}</V2Badge>}
                  </div>
                  {item.body && <p className="mt-1 whitespace-pre-line text-sm text-gray-600">{item.body}</p>}
                  <CoachContentVideoLink item={item} />
                </div>
              ))}
            </div>
          )}
        </V2Surface>
      )}

      {/* Clubes vinculados (só aparece se houver) */}
      {linkedClubsOn && <LinkedClubsSection ownerType="coach" ownerId={coachId} title={t('Clubes')} />}

      {canRequestLesson && (
        <RequestLessonDialog
          coach={coach}
          open={requesting}
          onOpenChange={(aberto) => { setRequesting(aberto); if (!aberto) setCupomDoPedido(''); }}
          initialCouponCode={cupomDoPedido}
        />
      )}
    </V2Page>
  );
}

function CoachContentVideoLink({ item }) {
  const videoUrl = sanitizeVideoUrl(item.video_url);
  if (!videoUrl) return null;
  return (
    <a href={videoUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-ink hover:underline">
      <Video className="h-3 w-3" /> {t('Ver vídeo')}
    </a>
  );
}
