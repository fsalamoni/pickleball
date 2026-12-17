import React, { Suspense, lazy, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Building2, Calendar, CalendarPlus, Check, Clock, Copy, Globe, Instagram, Mail, MapPin,
  MessageCircle, Phone, Settings, Star, Trophy, Users,
  GraduationCap, CreditCard, ClipboardList,
} from 'lucide-react';
import { PhotoLightbox } from '@/components/ui/photo-lightbox';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import V2ChatLauncherButton from '@/v2/components/chat/V2ChatLauncherButton';
import { V2FavoriteArenaButton, V2ArenaShareButton } from '@/v2/components/arenas/V2ArenaActions';
import V2ArenaReviews from '@/v2/components/arenas/V2ArenaReviews';
import BookingRequestDialog from '@/modules/arenas/components/BookingRequestDialog';
import SharedBookingDialog from '@/modules/arenas/components/SharedBookingDialog';
import LinkedClubsSection from '@/modules/clubs/components/LinkedClubsSection';
import { formatArenaAddress, arenaContactLinks } from '@/modules/arenas/domain/arena';
import { brandingOf } from '@/modules/arenas/domain/whiteLabel';
import { formatPrice } from '@/modules/arenas/domain/pricing';
import { BOOKING_STATUS, WEEKDAY_SHORT } from '@/modules/arenas/domain/constants';
import { bookingSlots, sortSlots } from '@/modules/arenas/domain/booking';
import { useArena, useMyManagedArenas, useArenaCourts } from '@/modules/arenas/hooks/useArenas';
import { useArenaBookings } from '@/modules/arenas/hooks/useBookings';
import { useArenaCoaches } from '@/modules/coaches/hooks/useCoaches';
import V2BookingCalendar from '@/v2/components/arenas/V2BookingCalendar';
import ArenaGameDaysSection from '@/v2/components/arenas/ArenaGameDaysSection';
import LinkedGameDaysSection from '@/v2/components/games/LinkedGameDaysSection';
import ArenaOpenMatchSection from '@/v2/components/arenas/openMatch/ArenaOpenMatchSection';
import ArenaShopSection from '@/v2/components/arenas/shop/ArenaShopSection';
import ArenaPromosSection from '@/v2/components/arenas/marketing/ArenaPromosSection';
import ArenaReferralCard from '@/v2/components/arenas/marketing/ArenaReferralCard';
import ArenaNetworkSection from '@/v2/components/arenas/ArenaNetworkSection';
import ArenaNpsAsk from '@/v2/components/arenas/ArenaNpsAsk';
import ArenaCheckinAsk from '@/v2/components/arenas/ArenaCheckinAsk';
import ArenaMembershipSection from '@/v2/components/arenas/ArenaMembershipSection';
import ArenaClassesSection from '@/v2/components/arenas/classes/ArenaClassesSection';
import HouseTournamentsSection from '@/v2/components/arenas/tournaments/HouseTournamentsSection';
import HouseRankingTeaser from '@/v2/components/arenas/houseRanking/HouseRankingTeaser';
import { useArenaModules } from '@/modules/arenas/hooks/useArenaModules';
import { ARENA_MODULE_ID } from '@/modules/arenas/domain/modules';
import { formatDateShortBR } from '@/modules/arenas/domain/calendar';
import ArenaModuleShortcuts from '@/v2/components/arenas/ArenaModuleShortcuts';
import ArenaPageIndex from '@/v2/components/arenas/ArenaPageIndex';
import { isPixConfigured, PIX_KEY_TYPE_LABELS } from '@/modules/arenas/domain/pix_payment';
import { groupRulesByCategory } from '@/modules/arenas/domain/arena_rules';
import { V2Badge, V2Button, V2EmptyState, V2Skeleton, V2Surface, V2ErrorState, V2BackLink, V2Page, TITLE_TYPE } from '@/v2/ui/primitives';
import { t, tn } from '@/core/i18n';
import { OrgAffiliationBadges } from '@/v2/components/federations/FedTags';
import { COURT } from '@/modules/arenas/domain/court';
import { sportsOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';
import { placeOf, placeQuery } from '@/core/domain/maps';
import PlaceMap from '@/v2/components/maps/PlaceMap';


// O banner de campanha (desenho, modelos, especificação) pesa ~25 kB: vem sob
// demanda, e só a arena com campanha no ar paga por ele (Onda CC).
// Mercado (flag `marketplace`): só baixa com a flag ligada.
const SellerMarketTeaser = lazy(() => import('@/v2/components/marketplace/SellerMarketTeaser'));
const ArenaCampaignsSection = lazy(() => import('@/v2/components/arenas/marketing/campaigns/ArenaCampaignsSection'));

function arenaPhotoUrl(photo) {
  return typeof photo === 'string' ? photo : photo?.url;
}

/** 'YYYY-MM-DD' → 'dd/mm' (pt-BR); devolve o original se não casar. */
function formatSlotDate(iso) {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? `${m[3]}/${m[2]}` : iso;
}


function ContactRow({ icon: Icon, href, label }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-medium text-ink hover:text-ink-lighter">
      <Icon className="h-4 w-4 text-gray-400" /> {label}
    </a>
  );
}

export default function V2ArenaDetail() {
  const { arenaId } = useParams();
  const { user } = useAuth();
  const { data: arena, isLoading, isError: arenaFalhou, refetch: recarregarArena } = useArena(arenaId);
  const { data: managed = [] } = useMyManagedArenas();
  const { data: bookings = [] } = useArenaBookings(arenaId);
  const [bookingOpen, setBookingOpen] = useState(false);

  return (
    <V2ArenaDetailContent
      arenaId={arenaId}
      user={user}
      arena={arena}
      managed={managed}
      bookings={bookings}
      isLoading={isLoading}
      arenaFalhou={arenaFalhou}
      recarregarArena={recarregarArena}
      bookingOpen={bookingOpen}
      setBookingOpen={setBookingOpen}
    />
  );
}

function V2ArenaDetailContent({ arenaId, user, arena, managed, bookings, isLoading, arenaFalhou, recarregarArena, bookingOpen, setBookingOpen }) {
  const mercadoOn = useFeatureFlag(FEATURE_FLAG.MARKETPLACE);
  const sharedBookingsOn = true;
  const linkedClubsOn = true;
  const [sharedOpen, setSharedOpen] = useState(false);
  // O índice "Nesta página" lê as seções que renderizaram dentro daqui.
  const paginaRef = useRef(null);

  if (isLoading) {
    return (
      <V2Page className="space-y-4">
        <V2Skeleton className="h-56 rounded-4xl" />
        <V2Skeleton className="h-48 rounded-4xl" />
      </V2Page>
    );
  }

  // Falha não é "a arena não existe": quem recebeu o link de uma arena e a vê
  // "removida" por uma queda de rede desiste dela — e não tenta de novo.
  if (!arena && arenaFalhou) {
    return (
      <V2Page>
        <V2ErrorState
          title={t('Não foi possível abrir esta arena')}
          description={t('A conexão falhou no meio do caminho. A arena continua lá — tente de novo.')}
          onRetry={() => recarregarArena?.()}
        />
      </V2Page>
    );
  }

  if (!arena) {
    return (
      <V2Page>
        <V2Surface>
          <V2EmptyState
            icon={Building2}
            title={t('Arena não encontrada')}
            description={t('A arena que você procura não existe ou foi removida.')}
            action={<Link to="/arenas" className="rounded-full bg-ink px-6 py-3 text-sm font-bold text-white">{t('Voltar às arenas')}</Link>}
          />
        </V2Surface>
      </V2Page>
    );
  }

  const cover = arena.cover_url || arenaPhotoUrl((arena.photos || [])[0]);
  const marca = brandingOf(arena);
  const links = arenaContactLinks(arena);
  const canManage = arena.owner_id === user?.uid || managed.some((m) => m.id === arena.id);
  const address = formatArenaAddress(arena);
  const mapaDaArena = placeQuery({ ...placeOf(arena.name, arena.city, arena.state), address: arena.address, extra: [arena.neighborhood] });
  const upcomingSlots = sortSlots(
    bookings.filter((b) => b.status === BOOKING_STATUS.CONFIRMED).flatMap((b) => bookingSlots(b)),
  ).slice(0, 8);
  const hasContacts = links.whatsapp || links.phone || links.email || links.instagram || links.website;

  return (
    <V2Page ref={paginaRef}>
      <V2BackLink to="/arenas" className="mb-5">{t('Voltar às arenas')}</V2BackLink>

      {/* Hero — com a MARCA da arena, quando ela tem uma.
          A cor vem de `arenas.branding` (documento público); antes ela era
          gravada em `arena_settings`, que só o gestor lê — nunca teria como
          chegar aqui. O texto por cima é escolhido por CONTRASTE: sem isso uma
          arena de cor clara ficaria com o próprio nome invisível. */}
      <V2Surface className="overflow-hidden">
        <div className="relative h-52 bg-ink" style={marca.on ? { backgroundColor: marca.color } : undefined}>
          {cover ? (
            <PhotoLightbox src={cover} alt={arena.name} title={arena.name}
              trigger={<img src={cover} alt="" className="h-full w-full cursor-zoom-in object-cover" />} />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              {marca.logo
                ? <img src={marca.logo} alt="" className="max-h-24 max-w-[60%] object-contain" />
                : <Building2 className="h-14 w-14 text-white/25" />}
            </div>
          )}
          {cover && <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />}
          <div
            className="absolute bottom-5 left-6 right-6"
            style={{ color: cover ? '#FFFFFF' : (marca.on ? marca.ink : '#FFFFFF') }}
          >
            <div className="flex items-center gap-3">
              {marca.logo && cover && (
                <img src={marca.logo} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-white/90 object-contain p-1" />
              )}
              <h1 className={TITLE_TYPE}>{arena.name}</h1>
            </div>
            {marca.tagline && <p className="mt-0.5 text-sm opacity-85">{marca.tagline}</p>}
            {address && <p className="mt-1 flex items-center gap-1.5 text-sm opacity-85"><MapPin className="h-4 w-4" /> {address}</p>}
          </div>
        </div>

        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-2">
            {arena.rating_avg != null && (
              <V2Badge tone="amber"><Star className="h-3 w-3 fill-amber-500" /> {arena.rating_avg} ({arena.rating_count})</V2Badge>
            )}
            {arena.court_count > 0 && <V2Badge tone="neutral"><Trophy className="h-3 w-3" /> {t('{n} quadra(s)', { n: arena.court_count })}</V2Badge>}
            {arena.hours && <V2Badge tone="neutral"><Clock className="h-3 w-3" /> {arena.hours}</V2Badge>}
            <SportBadges sports={sportsOf(arena)} tone="acid" />
            <OrgAffiliationBadges kind="arena" orgId={arena.id} />
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <V2Button onClick={() => setBookingOpen(true)} data-dica="arena-solicitar"><CalendarPlus className="h-4 w-4" /> {t('Solicitar reserva')}</V2Button>
            {arena.owner_id && arena.owner_id !== user?.uid && (
              <V2ChatLauncherButton
                athlete={{ id: arena.owner_id, platform_name: arena.name, photo_url: cover }}
                variant="outline"
                label={t('Falar com a arena')}
              />
            )}
            <V2FavoriteArenaButton arena={arena} />
            <V2ArenaShareButton arena={arena} />
            {canManage && (
              <V2Button asChild variant="ghost" size="sm"><Link to={`/arenas/${arena.id}/gerir`} data-dica="arena-gerir"><Settings className="h-4 w-4" /> {t('Gerir')}</Link></V2Button>
            )}
            {/* As telas públicas dos módulos que esta arena ligou (jogos
                abertos, encontrar parceiro, membros…). A lista vem do catálogo. */}
            <ArenaModuleShortcuts arenaId={arena.id} audience="public" />
          </div>

          {arena.description && <p className="mt-6 whitespace-pre-line text-sm leading-7 text-gray-500">{arena.description}</p>}
        </div>
      </V2Surface>

      {/* Índice das seções que esta arena de fato tem (módulo desligado não
          aparece). Logo abaixo do cabeçalho: é daqui que se decide para onde ir. */}
      <ArenaPageIndex containerRef={paginaRef} />

      {/* "Como foi?" vem logo depois do cabeçalho, e só para quem jogou aqui
          nos últimos 30 dias e não respondeu nos últimos 90 — o componente
          decide sozinho e não renderiza nada quando não é a hora. Mais abaixo
          ninguém veria; mais acima competiria com a ação principal da tela. */}
      {/* "Chegou?" vem ANTES do "como foi?": um é sobre o jogo de agora, o
          outro sobre o da semana passada, e quem está na porta da arena com o
          horário marcado não deve ter de passar por uma pesquisa antes. Some
          sozinho fora da janela de chegada. */}
      <div className="mt-6 empty:mt-0">
        <ArenaCheckinAsk arenaId={arenaId} />
      </div>

      <div className="mt-6 empty:mt-0">
        <ArenaNpsAsk arenaId={arenaId} arenaName={arena.name} />
      </div>

      {/* "Em destaque": os banners de campanha que a arena pôs no ar (Onda CC).
          Depois das duas perguntas pessoais (chegada e "como foi?"), que somem
          quase sempre, e antes de tudo o mais — é o espaço da arena falar
          primeiro. Some sem banner no ar. */}
      <div id="arena-campanhas" data-secao-arena={t('Em destaque')} className="scroll-mt-4"><Suspense fallback={null}><ArenaCampaignsSection arena={arena} /></Suspense></div>

      {/* Dia de jogo da arena vem ANTES do calendário de reservas: quem chega
          na página e encontra uma rodada marcada para o dia seguinte tem uma
          decisão mais simples (marcar presença) do que escolher horário e
          pedir uma quadra. Some sozinha quando não há nada marcado. */}
      <div id="arena-dia-de-jogo" data-secao-arena={t('Dia de jogo')} className="scroll-mt-4"><ArenaGameDaysSection arenaId={arenaId} /></div>

      {/* Dias de jogo de atletas vinculados à arena: as estatísticas são daqui. */}
      <div id="arena-dias-vinculados" data-secao-arena={t('Dias vinculados')} className="scroll-mt-4"><LinkedGameDaysSection arenaId={arenaId} /></div>

      {/* Jogos abertos (módulos de matchmaking) — pela mesma razão do dia de
          jogo: entrar num jogo pronto é uma decisão mais simples do que
          escolher horário e pedir uma quadra. Some sozinha com os módulos
          desligados ou sem nada para oferecer. */}
      <div id="arena-jogos-abertos" data-secao-arena={t('Jogos abertos')} className="scroll-mt-4"><ArenaOpenMatchSection arena={arena} /></div>

      {/* Reservar é a ação principal do visitante: o calendário interativo
          vem logo após o hero, antes de regras/contato. */}
      <div id="arena-reservar" data-secao-arena={t('Reservar')} className="scroll-mt-4"><V2BookingCalendarSection arenaId={arenaId} arena={arena} /></div>

      {sharedBookingsOn && user && (
        <div className="mt-3 flex flex-col items-center gap-1">
          <V2Button variant="secondary" onClick={() => setSharedOpen(true)}>
            <Users className="h-4 w-4" /> {t('Reserva compartilhada — dividir a quadra')}
          </V2Button>
          <p className="text-xs text-gray-500">{t('Convide atletas e divida o valor, ou deixe a reserva aberta.')}</p>
        </div>
      )}
      {sharedBookingsOn && <SharedBookingDialog arena={arena} open={sharedOpen} onOpenChange={setSharedOpen} />}

      {/* Sprint 5: Regras estruturadas (público) — preferido sobre house_rules_md */}
      <div id="arena-regras" data-secao-arena={t('Regras')} className="scroll-mt-4"><ArenaRulesSection arena={arena} /></div>

      {/* Como chegar: o mapa do Google a partir do endereço da arena (docs/66).
          Sem endereço (só a cidade), a seção não aparece. */}
      {mapaDaArena && (
        <div id="arena-como-chegar" data-secao-arena={t('Como chegar')} className="mt-6 scroll-mt-4">
          <V2Surface collapsible collapseId="arena-como-chegar" title={t('Como chegar')}>
            {address && <p className="mb-3 text-sm text-gray-500">{address}</p>}
            <PlaceMap title={arena.name} query={mapaDaArena} />
          </V2Surface>
        </div>
      )}

      {/* Contact + hours */}
      <div id="arena-contato" data-secao-arena={t('Contato')} className="mt-6 grid scroll-mt-4 gap-6 sm:grid-cols-2">
        <V2Surface collapsible collapseId="arena-contato" title={t('Contato e redes')}>
          <div className="flex flex-col gap-2">
            <ContactRow icon={MessageCircle} href={links.whatsapp} label={t('WhatsApp')} />
            <ContactRow icon={Phone} href={links.phone} label={arena.contact_phone || t('Telefone')} />
            <ContactRow icon={Mail} href={links.email} label={arena.contact_email || t('E-mail')} />
            <ContactRow icon={Instagram} href={links.instagram} label={arena.instagram ? `@${arena.instagram}` : t('Instagram')} />
            <ContactRow icon={Globe} href={links.website} label={t('Site')} />
            {!hasContacts && <p className="text-sm text-gray-400">{t('Sem contatos informados.')}</p>}
          </div>
        </V2Surface>
        <V2Surface collapsible collapseId="arena-funcionamento" title={t('Funcionamento')}>
          <p className="text-sm text-gray-500">{arena.hours || t('Horário não informado.')}</p>
        </V2Surface>
      </div>

      {/* Pagamento PIX (Sprint 5) */}
      <V2ArenaPaymentSection arena={arena} />

      {/* Torneios + Professores residentes (Sprint 4) */}
      {/* Torneios da casa = torneios da PLATAFORMA sediados aqui (Onda CB). O
          invólucro mantém a âncora antiga `#arena-torneios-da-casa` viva — o id
          é contrato de link. */}
      <div id="arena-torneios-da-casa" className="scroll-mt-4">
        <div id="arena-torneios" data-secao-arena={t('Torneios da casa')} className="scroll-mt-4"><HouseTournamentsSection arenaId={arenaId} /></div>
        <div id="arena-ranking-da-casa" data-secao-arena={t('Ranking da casa')} className="scroll-mt-4"><HouseRankingTeaser arenaId={arenaId} /></div>
      </div>
      <div id="arena-aulas" data-secao-arena={t('Aulas e professores')} className="scroll-mt-4"><ArenaTeachingSection arena={arena} /></div>
      {linkedClubsOn && (
        <div className="mt-6">
          <LinkedClubsSection ownerType="arena" ownerId={arenaId} title={t('Clubes da arena')} />
        </div>
      )}

      {upcomingSlots.length > 0 && (
        <V2Surface collapsible collapseId="arena-agenda" eyebrow={t('Agenda')} title={t('Próximos horários confirmados')} className="mt-6">
          <div className="flex flex-wrap gap-2">
            {upcomingSlots.map((slot) => (
              <span key={`${slot.date}_${slot.start}`} className="rounded-full border border-gray-100 bg-paper px-3 py-1.5 text-xs text-gray-600">
                {formatSlotDate(slot.date)} · {slot.start}–{slot.end}
              </span>
            ))}
          </div>
        </V2Surface>
      )}

      <div id="arena-precos" data-secao-arena={t('Preços')} className="scroll-mt-4">
      {(arena.base_price != null || (arena.price_rules || []).length > 0 || (arena.price_overrides || []).length > 0) && (
        <V2Surface className="mt-6">
          <h3 className="font-display text-base font-bold text-ink">{t('Preços')}</h3>
          {arena.base_price != null && (
            <p className="mt-2 text-sm text-gray-500">{t('Preço base:')} <strong className="text-ink">{formatPrice(arena.base_price)}</strong></p>
          )}
          {(arena.price_rules || []).length > 0 && (
            <div className="mt-3 space-y-2">
              {(arena.price_rules || []).map((r) => (
                <div key={r.id} className="flex items-center justify-between rounded-2xl border border-gray-100 bg-paper px-4 py-2.5 text-sm">
                  <span className="text-gray-500">
                    {(r.weekdays || []).map((d) => t(WEEKDAY_SHORT[d])).join(', ')} · {r.start}–{r.end}{r.label ? ` · ${r.label}` : ''}
                  </span>
                  <strong className="text-ink">{formatPrice(r.price)}</strong>
                </div>
              ))}
            </div>
          )}
          {(arena.price_overrides || []).length > 0 && (
            <div className="mt-3">
              <h4 className="text-xs font-bold uppercase tracking-widest text-gray-500">{t('Datas especiais')}</h4>
              <div className="mt-2 space-y-2">
                {(arena.price_overrides || []).map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded-2xl border border-amber-100 bg-amber-50/40 px-4 py-2.5 text-sm">
                    <span className="text-gray-700">
                      {o.date ? `${formatDateShortBR(o.date)}${o.label ? ` · ${o.label}` : ''}` : o.label || t('Data especial')}
                      {o.note ? <span className="ml-1 text-xs text-gray-500">— {o.note}</span> : null}
                    </span>
                    <strong className="text-ink">{formatPrice(o.price)}</strong>
                  </div>
                ))}
              </div>
            </div>
          )}
          <p className="mt-3 text-xs text-gray-500">{t('Valores de referência; o valor final é confirmado pela arena na reserva.')}</p>
        </V2Surface>
      )}
      </div>

      {/* Promoções (módulo Marketing → cupons divulgados) — logo depois dos
          preços, que é onde se decide. Some sem promoção divulgada valendo. */}
      <div id="arena-promocoes" data-secao-arena={t('Promoções')} className="scroll-mt-4"><ArenaPromosSection arena={arena} /></div>

      {/* Planos e vantagens (módulo Membros) — logo depois dos preços, porque é
          olhando o preço da hora avulsa que se decide comprar pacote. Some
          sozinha com o módulo desligado. */}
      <div id="arena-planos" data-secao-arena={t('Planos')} className="mt-6 scroll-mt-4 empty:mt-0">
        <ArenaMembershipSection arena={arena} />
      </div>

      {/* Indique e ganhe (módulo Marketing → indicação) — o código de quem
          está logado, criado só quando a pessoa pede. */}
      <ArenaReferralCard arena={arena} />

      {/* Loja (módulo PDV) — o que eu pedi para retirar aqui e o que a arena
          vende. Some sozinha com o módulo desligado ou sem nada à venda. */}
      <div id="arena-loja" data-secao-arena={t('Loja')} className="scroll-mt-4"><ArenaShopSection arena={arena} /></div>

      {/* Também no Mercado (flag `marketplace`) — some sem anúncio no ar. */}
      {mercadoOn && (
        <div id="arena-mercado" data-secao-arena={t('No Mercado')} className="scroll-mt-4">
          <Suspense fallback={null}><SellerMarketTeaser sellerKey={`arena_${arenaId}`} quem={arena.name} /></Suspense>
        </div>
      )}

      {/* Outras unidades da rede (módulo Multi-unidade) — para quem joga aqui
          saber que existem irmãs. Some sem rede ou sem outra unidade. */}
      <ArenaNetworkSection arena={arena} />

      <div id="arena-fotos" data-secao-arena={t('Fotos')} className="scroll-mt-4">
      {(arena.photos || []).length > 0 && (
        <V2Surface className="mt-6">
          <h3 className="font-display text-base font-bold text-ink">{t('Fotos')}</h3>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {arena.photos.map((p, i) => {
              const url = arenaPhotoUrl(p);
              return (
                <PhotoLightbox key={p.path || i} src={url} alt={t('Foto {valor} da arena', { valor: i + 1 })}
                  trigger={<img src={url} alt="" loading="lazy" decoding="async" className="h-28 w-full cursor-zoom-in rounded-2xl object-cover" />} />
              );
            })}
          </div>
        </V2Surface>
      )}
      </div>

      <div id="arena-avaliacoes" data-secao-arena={t('Avaliações')} className="mt-6 scroll-mt-4">
        <V2ArenaReviews arena={arena} />
      </div>

      {bookingOpen && <BookingRequestDialog arena={arena} open={bookingOpen} onOpenChange={setBookingOpen} />}

      {/* Quadras (item 2 — preço e regras completos) */}
      <div id="arena-quadras" data-secao-arena={t('Quadras')} className="scroll-mt-4"><ArenaCourtsSection arenaId={arenaId} /></div>
    </V2Page>
  );
}

/**
 * Professores (e, com o módulo de aulas, as AULAS) na página da arena.
 *
 * Com `classes` ligado, a seção "Aulas e professores" substitui a antiga
 * "Professores parceiros" — os parceiros continuam lá, junto de quem dá aula
 * na agenda, e as próximas aulas vêm com a matrícula ali mesmo. Desligado, a
 * página é exatamente a de antes.
 */
function ArenaTeachingSection({ arena }) {
  const { isOn, isLoading } = useArenaModules(arena.id);
  if (isLoading) return null;
  if (isOn(ARENA_MODULE_ID.CLASSES)) {
    return (
      <div className="mt-6 empty:mt-0">
        <ArenaClassesSection arena={arena} />
      </div>
    );
  }
  return <ArenaCoachesSection arenaId={arena.id} />;
}

function ArenaCoachesSection({ arenaId }) {
  const coachResidentOn = true;
  const { data: coaches = [], isLoading } = useArenaCoaches(arenaId);
  if (!coachResidentOn) return null;
  if (isLoading) return null;
  if (coaches.length === 0) return null;
  return (
    <V2Surface className="mt-6">
      <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
        <GraduationCap className="h-4 w-4" /> {t('Professores parceiros')}
      </h3>
      <p className="mt-1 text-sm text-gray-500">{t('Profissionais que dão aula nesta arena. Toque para ver o perfil.')}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {coaches.slice(0, 6).map((c) => (
          <div key={c.id} className="flex flex-col gap-3 rounded-2xl border border-gray-100 bg-paper p-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ink text-sm font-bold text-acid">
                {c.display_name?.[0] || '?'}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-bold text-ink line-clamp-1">{c.display_name}</h4>
                {c.modalities?.length > 0 && (
                  <p className="text-xs text-gray-500 line-clamp-1">{c.modalities.join(' · ')}</p>
                )}
                {c.hourly_rate != null && (
                  <p className="text-xs font-bold text-ink">R$ {Number(c.hourly_rate).toFixed(2)}/h</p>
                )}
              </div>
            </div>
            <Link
              to={`/coaches/${c.id}`}
              className="inline-flex items-center justify-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-acid transition-colors hover:bg-ink/90"
            >
              <MessageCircle className="h-3.5 w-3.5" /> {t('Ver perfil e contato')}
            </Link>
          </div>
        ))}
      </div>
    </V2Surface>
  );
}



function V2BookingCalendarSection({ arenaId, arena }) {
  return (
    <V2Surface className="mt-6">
      <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
        <Calendar className="h-4 w-4" /> {t('Reserve sua quadra')}
      </h3>
      <p className="mt-1 text-sm text-gray-500">
        {t('Clique nos horários disponíveis para selecioná-los. Você pode escolher mais de um.')}
      </p>
      <div className="mt-3">
        <V2BookingCalendar arenaId={arenaId} arena={arena} />
      </div>
    </V2Surface>
  );
}

function V2ArenaPaymentSection({ arena }) {
  const payment = arena?.payment;
  const [copied, setCopied] = useState(false);
  if (!isPixConfigured(payment) || !payment.active) return null;
  async function copyKey() {
    if (!payment.pix_key) return;
    try {
      await navigator.clipboard.writeText(payment.pix_key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) { /* noop */ }
  }
  return (
    <V2Surface className="mt-6">
      <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
        <CreditCard className="h-4 w-4" /> {t('Pagar com PIX')}
      </h3>
      {payment.receiver_name && (
        <p className="mt-1 text-sm text-gray-500">{t('Recebedor:')} <span className="font-bold text-ink">{payment.receiver_name}</span></p>
      )}
      {payment.description && (
        <p className="mt-2 whitespace-pre-line text-sm text-gray-600">{payment.description}</p>
      )}
      {payment.qr_code_url && (
        <div className="mt-3 flex justify-center">
          <img src={payment.qr_code_url} alt={t('QR Code PIX')} className="max-w-[240px] rounded-2xl border border-gray-200 bg-white p-3" />
        </div>
      )}
      {payment.pix_key && (
        <div className="mt-3">
          <p className="text-2xs font-bold uppercase tracking-widest text-gray-500">
            {t('Chave PIX ({tipo})', { tipo: PIX_KEY_TYPE_LABELS[payment.pix_key_type] ? t(PIX_KEY_TYPE_LABELS[payment.pix_key_type]) : payment.pix_key_type })}
          </p>
          <div className="mt-1 flex items-center gap-2">
            <code className="flex-1 break-all rounded-2xl border border-gray-200 bg-paper px-3 py-2 text-sm font-mono">
              {payment.pix_key}
            </code>
            <V2Button size="sm" variant="secondary" onClick={copyKey}>
              {copied ? <><Check className="h-3.5 w-3.5" /> {t('Copiado')}</> : <><Copy className="h-3.5 w-3.5" /> {t('Copiar')}</>}
            </V2Button>
          </div>
        </div>
      )}
      {payment.instructions && (
        <div className="mt-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
          <p className="text-xs font-bold uppercase text-amber-800">{t('Instruções')}</p>
          <p className="mt-1 whitespace-pre-line text-sm text-amber-900">{payment.instructions}</p>
        </div>
      )}
    </V2Surface>
  );
}

function ArenaCourtsSection({ arenaId }) {
  const { data: courts = [], isLoading } = useArenaCourts(arenaId);
  if (isLoading) return null;
  if (courts.length === 0) return null;
  return (
    <V2Surface className="mt-6">
      <h3 className="font-display text-base font-bold text-ink">{t('Quadras')}</h3>
      <p className="mt-1 text-sm text-gray-500">{tn(courts.length, '{n} quadra disponível.', '{n} quadras disponíveis.')}</p>
      <ul className="mt-3 space-y-2">
        {courts.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-2 rounded-2xl border border-gray-100 bg-paper px-4 py-2.5 text-sm">
            <div>
              <p className="font-bold text-ink">{c.name}</p>
              <p className="text-xs text-gray-500">
                {COURT.TYPE_LABELS[c.court_type] ? t(COURT.TYPE_LABELS[c.court_type]) : c.court_type}
                {COURT.SURFACE_LABELS[c.surface_type] ? ` · ${t(COURT.SURFACE_LABELS[c.surface_type])}` : ''}
              </p>
              <SportBadges sports={sportsOf(c)} className="mt-1.5" />
              {c.notes && <p className="mt-1 text-xs text-gray-500">{c.notes}</p>}
            </div>
            {c.is_active === false && <V2Badge tone="neutral">{t('Inativa')}</V2Badge>}
          </li>
        ))}
      </ul>
    </V2Surface>
  );
}

function ArenaRulesSection({ arena }) {
  const rules = Array.isArray(arena?.rules) && arena.rules.length > 0 ? arena.rules : null;
  const hasLegacy = arena?.house_rules_md;
  if (!rules && !hasLegacy) return null;
  const grouped = rules ? groupRulesByCategory(rules) : null;
  return (
    <V2Surface className="mt-6">
      <h3 className="flex items-center gap-1.5 font-display text-base font-bold text-ink">
        <ClipboardList className="h-4 w-4" /> {t('Regras da arena')}
      </h3>
      {grouped ? (
        <div className="mt-3 space-y-4">
          {Object.entries(grouped).map(([cat, items]) => (
            <div key={cat}>
              <h4 className="mb-1.5 text-xs font-bold uppercase tracking-widest text-gray-500">
                {cat}
              </h4>
              <ol className="list-decimal space-y-2 pl-5">
                {items.map((r) => (
                  <li key={r.id} className="text-sm text-gray-700">
                    <span className="font-bold text-ink">{r.title}</span>
                    {r.description && (
                      <span className="ml-1 text-gray-600">— {r.description}</span>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-3 whitespace-pre-line text-sm leading-7 text-gray-600">{hasLegacy}</p>
      )}
    </V2Surface>
  );
}
