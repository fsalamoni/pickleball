/**
 * V2MarketListing — a página do produto (`/mercado/anuncio/:listingId`).
 *
 * O desenho é o de marketplace: galeria à esquerda, caixa de compra à direita
 * (fica presa ao rolar no computador), e embaixo descrição, características,
 * perguntas, o vendedor, mais do mesmo vendedor e parecidos.
 *
 * Quem vende vê a mesma página sem a compra (e responde às perguntas). Quando
 * não dá para comprar, a caixa diz POR QUÊ (`buyability`), nunca um botão mudo.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  CalendarDays, ChevronRight, Clock, HandCoins, MapPin, PackageCheck, RotateCcw, Share2, ShieldCheck, ShoppingCart, Truck, Users,
  Store as StoreIcon,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { readViewPreference, writeViewPreference } from '@/core/lib/viewPreference';
import { instanteEmMs } from '@/core/domain/instant';
import { RECENT_PREF, parseRecent, pushRecent, recentListings } from '@/modules/marketplace/domain/discovery';
import ShareImageDialog, { MarketShareCard } from '@/v2/components/marketplace/promo/ShareImageDialog';
import { StoreCoupons } from '@/v2/components/marketplace/promo/GiftCards';
import { useHashScroll } from '@/v2/ui/useHashScroll';
import { availableQuantity, buyability, coverOf, variantQuantity, variantsOf } from '@/modules/marketplace/domain/listing';
import { lineKey } from '@/modules/marketplace/domain/cart';
import { bumpListingViews } from '@/modules/marketplace/services/marketService';
import { attributesFor, categoryBreadcrumb, formatAttribute } from '@/modules/marketplace/domain/taxonomy';
import { CONDITION_LABELS, LISTING_TYPE } from '@/modules/marketplace/domain/constants';
import { formatBRL } from '@/modules/marketplace/domain/money';
import { sellerBadges } from '@/modules/marketplace/domain/reputation';
import {
  useIsMarketOperator, useListing, useMarketCart, useMarketSettings, usePublicListings, useSeller, useSellerListings,
} from '@/modules/marketplace/hooks/useMarket';
import { V2Avatar, V2Badge, V2Button, V2ErrorState, V2Select, V2Skeleton, V2Surface, V2Page, PAGE_TITLE } from '@/v2/ui/primitives';
import MarketHeader from '@/v2/components/marketplace/MarketHeader';
import ListingGallery from '@/v2/components/marketplace/ListingGallery';
import ListingQuestions from '@/v2/components/marketplace/ListingQuestions';
import OfferDialog from '@/v2/components/marketplace/OfferDialog';
import { AdminModerationBox, ReportListingButton } from '@/v2/components/marketplace/ListingModeration';
import {
  FavoriteButton, FollowButton, ListingCard, ListingGrid, MarketGate, Price, SellerTypeTag, Stars, StockUrgency, VerifiedMark, LOW_STOCK_MAX,
} from '@/v2/components/marketplace/marketUi';
import { t, tn, fmtData } from '@/core/i18n';
import { sportsOf } from '@/core/domain/sports';
import { SportBadges } from '@/v2/components/sports/SportChips';

function Breadcrumb({ slug }) {
  const trilha = categoryBreadcrumb(slug);
  return (
    <nav aria-label={t('Categoria')} className="flex flex-wrap items-center gap-1 text-sm text-gray-500">
      <Link to="/mercado" className="hover:text-ink hover:underline">{t('Mercado')}</Link>
      {trilha.map((c) => (
        <React.Fragment key={c.slug}>
          <ChevronRight className="h-3.5 w-3.5" />
          <Link to={`/mercado?cat=${c.slug}`} className="hover:text-ink hover:underline">{c.label}</Link>
        </React.Fragment>
      ))}
    </nav>
  );
}

function deliveryLines(l) {
  return (l.fulfillment || []).map((f) => {
    if (f === 'shipping') {
      const valor = l.shipping_to_agree ? t('frete a combinar') : l.shipping_cents ? t('frete {valor}', { valor: formatBRL(l.shipping_cents) }) : t('frete grátis');
      return { f, Icon: Truck, text: t('Envio pelo correio ou transportadora · {frete}', { frete: valor }) };
    }
    if (f === 'pickup') return { f, Icon: StoreIcon, text: `${t('Retirar no local')}${l.pickup_note ? ` · ${l.pickup_note}` : ''}${l.city ? ` · ${l.city}` : ''}` };
    return { f, Icon: Users, text: l.city ? t('Entrega combinada com o vendedor em {cidade}', { cidade: l.city }) : t('Entrega combinada com o vendedor') };
  });
}

/** Entrega e garantias num bloco só: frete, formas de receber, prazos do vendedor e a proteção do comprador. */
function DeliveryAndGuarantees({ listing, seller, settings }) {
  const dias = settings?.dispute_window_days;
  const envia = seller?.policies?.ship_within_hours > 0 && (listing.fulfillment || []).includes('shipping');
  const devolve = seller?.policies?.return_days > 0;
  return (
    <section aria-label={t('Entrega e garantias')} className="space-y-2 rounded-2xl bg-paper p-4">
      <h2 className="text-xs font-bold uppercase tracking-wide text-gray-500">{t('Entrega e garantias')}</h2>
      <ul className="space-y-2">
        {deliveryLines(listing).map(({ f, Icon, text }) => (
          <li key={f} className="flex items-start gap-2 text-sm text-ink">
            <Icon className="mt-0.5 h-4 w-4 shrink-0 text-green-700" /> <span>{text}</span>
          </li>
        ))}
        {envia && (
          <li className="flex items-start gap-2 text-sm text-ink">
            <Clock className="mt-0.5 h-4 w-4 shrink-0 text-green-700" /> <span>{t('Envia em até {n} h', { n: seller.policies.ship_within_hours })}</span>
          </li>
        )}
        {devolve && (
          <li className="flex items-start gap-2 text-sm text-ink">
            <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-green-700" /> <span>{t('Devolução em até {n} dias', { n: seller.policies.return_days })}</span>
          </li>
        )}
        <li className="flex items-start gap-2 text-xs text-gray-600">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-ink" />
          <span>
            {dias
              ? t('Pix direto ao vendedor · comprador protegido por disputa em até {n} dias', { n: dias })
              : t('Pix direto ao vendedor · comprador protegido por disputa')}
            {' '}{t('A chave só aparece depois que o vendedor aceita o pedido; se o produto não chegar ou vier diferente, relate pelo pedido.')}
          </span>
        </li>
      </ul>
    </section>
  );
}

function BuyBox({ listing, isOperator, settings }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const cart = useMarketCart(user?.uid);
  const seller = useSeller(listing.seller_key);
  const [qtd, setQtd] = useState(1);
  const [oferta, setOferta] = useState(false);
  const [busy, setBusy] = useState(false);
  const variantes = variantsOf(listing);
  // Variação com estoque vem pré-escolhida quando é a única; senão a pessoa escolhe.
  const comEstoque = variantes.filter((v) => Number(v.quantity) > 0);
  const [variante, setVariante] = useState(comEstoque.length === 1 ? comEstoque[0].id : '');
  const pode = buyability(listing, { viewerUid: user?.uid });
  const own = isOperator || pode.own;
  const disp = variantes.length ? (variante ? variantQuantity(listing, variante) : 0) : availableQuantity(listing);
  const chave = lineKey({ listing_id: listing.id, variant_id: variante || null });
  const noCarrinho = cart.cart.items.find((i) => lineKey(i) === chave);
  const comprasAbertas = settings?.orders_enabled !== false;
  const promoAte = Number(listing.sale_until_ms) || 0;

  const colocar = async (depois) => {
    if (!user) { navigate('/login'); return; }
    if (variantes.length && !variante) { toast.error(t('Escolha a variação.')); return; }
    setBusy(true);
    try {
      const r = noCarrinho ? (await cart.setQuantity(chave, qtd), { error: null }) : await cart.add(listing, qtd, variante || null);
      if (r.error) { toast.error(r.error); return; }
      // Já estava no carrinho com outra quantidade: a mudança é dita, nunca calada.
      if (noCarrinho && noCarrinho.quantity !== qtd) toast.info(t('Quantidade atualizada para {n}', { n: qtd }));
      if (depois === 'fechar') navigate(`/mercado/carrinho?fechar=1&so=${encodeURIComponent(chave)}`);
      else toast.success(t('No carrinho.'), { action: { label: t('Ver carrinho'), onClick: () => navigate('/mercado/carrinho') } });
    } catch {
      toast.error(t('Não foi possível guardar no carrinho. Tente de novo.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <V2Surface variant="compacto" className="space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
        <span>{listing.type === LISTING_TYPE.USED ? t(CONDITION_LABELS[listing.condition] || 'Usado') : t('Novo')}</span>
        {listing.quantity_sold > 0 && <span>· {tn(listing.quantity_sold, '{n} vendido', '{n} vendidos')}</span>}
        <SellerTypeTag type={listing.seller_type} />
        <SportBadges sports={sportsOf(listing)} />
      </div>
      <h1 className={PAGE_TITLE}>{listing.title}</h1>
      <Price cents={listing.price_cents} compareAt={listing.compare_at_cents} size="lg" />
      {promoAte > 0 && listing.compare_at_cents > listing.price_cents && (
        <p className="text-xs font-semibold text-red-600">{t('Oferta até {data}', { data: fmtData(promoAte, { day: '2-digit', month: '2-digit' }) })}</p>
      )}

      {own ? (
        <p className="rounded-2xl bg-paper p-4 text-sm text-gray-600">{t('Este anúncio é seu. Responda às perguntas logo abaixo.')}</p>
      ) : !pode.ok ? (
        <p className="rounded-2xl bg-paper p-4 text-sm font-bold text-ink">{pode.reason}</p>
      ) : !comprasAbertas ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">{t('As compras no Mercado estão pausadas no momento. Salve nos favoritos e volte depois.')}</p>
      ) : (
        <>
          {variantes.length > 0 && (
            <div className="flex items-center gap-3">
              <label htmlFor="variacao" className="text-sm font-semibold text-ink">{t('Variação')}</label>
              <V2Select id="variacao" value={variante} onChange={(e) => { setVariante(e.target.value); setQtd(1); }} className="h-11 flex-1 py-0">
                <option value="">{t('Escolha…')}</option>
                {variantes.map((v) => (
                  <option key={v.id} value={v.id} disabled={!(Number(v.quantity) > 0)}>
                    {v.label}{Number(v.quantity) > 0 ? '' : ` · ${t('esgotado')}`}
                  </option>
                ))}
              </V2Select>
            </div>
          )}
          {(!variantes.length || variante) && (
            <div className="flex items-center gap-3">
              <label htmlFor="quantidade" className="text-sm font-semibold text-ink">{t('Quantidade')}</label>
              <V2Select id="quantidade" value={qtd} onChange={(e) => setQtd(Number(e.target.value))} className="h-11 w-24 py-0">
                {Array.from({ length: Math.max(1, Math.min(10, disp)) }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
              </V2Select>
              {disp <= LOW_STOCK_MAX ? <StockUrgency quantity={disp} /> : <span className="text-xs text-gray-500">{t('{n} disponíveis', { n: disp })}</span>}
            </div>
          )}
          <div className="grid gap-2">
            <V2Button type="button" size="lg" disabled={busy} onClick={() => colocar('fechar')}>{t('Comprar agora')}</V2Button>
            <V2Button type="button" variant="secondary" disabled={busy} onClick={() => colocar('carrinho')}>
              <ShoppingCart className="h-4 w-4" /> {noCarrinho ? t('Atualizar no carrinho') : t('Adicionar ao carrinho')}
            </V2Button>
            {listing.accepts_offers && settings?.offers_enabled !== false && (
              user ? (
                <V2Button type="button" variant="ghost" onClick={() => setOferta(true)}><HandCoins className="h-4 w-4" /> {t('Fazer oferta')}</V2Button>
              ) : (
                <V2Button asChild variant="ghost"><Link to="/login"><HandCoins className="h-4 w-4" /> {t('Entre para fazer oferta')}</Link></V2Button>
              )
            )}
          </div>
          {noCarrinho && <p className="text-xs text-gray-500">{t('Já está no seu carrinho ({n}).', { n: noCarrinho.quantity })}</p>}
        </>
      )}

      <DeliveryAndGuarantees listing={listing} seller={seller.data} settings={settings} />
      {oferta && <OfferDialog listing={listing} variantId={variante || null} open={oferta} onOpenChange={setOferta} />}
    </V2Surface>
  );
}

function SellerCard({ listing, isOperator }) {
  const s = useSeller(listing.seller_key);
  const seller = s.data;
  const nome = seller?.display_name || listing.seller_name;
  const badges = seller ? sellerBadges(seller) : [];
  const desdeMs = instanteEmMs(seller?.created_at);
  const desde = Number.isFinite(desdeMs) ? fmtData(desdeMs, { month: 'short', year: 'numeric' }) : '';
  return (
    <V2Surface variant="compacto" className="space-y-3 p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-gray-500">{t('Vendido por')}</p>
      <Link to={`/mercado/vendedor/${listing.seller_key}`} aria-label={t('Ver a vitrine de {nome}', { nome })} className="flex items-center gap-3 hover:underline">
        <V2Avatar name={nome} photoUrl={seller?.logo_url} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1 font-bold text-ink"><span className="truncate">{nome}</span>{seller?.verified && <VerifiedMark />}</span>
          <Stars avg={seller?.rating_avg ?? listing.seller_rating_avg} count={seller?.rating_count ?? listing.seller_rating_count} sales={seller?.sales_count} />
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-gray-500" />
      </Link>
      {s.isError && <V2ErrorState inline onRetry={() => s.refetch()} />}
      {!isOperator && <FollowButton sellerKey={listing.seller_key} size="sm" className="w-full" />}
      {badges.length > 0 && (
        <div className="flex flex-wrap gap-1.5">{badges.map((b) => <V2Badge key={b.id} tone={b.id === 'top' ? 'acid' : 'neutral'}>{b.label}</V2Badge>)}</div>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
        {(seller?.city || listing.city) && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{[seller?.city || listing.city, seller?.state || listing.state].filter(Boolean).join(' · ')}</span>}
        {seller?.sales_count > 0 && <span className="inline-flex items-center gap-1"><PackageCheck className="h-3 w-3" />{tn(seller.sales_count, '{n} venda concluída', '{n} vendas concluídas')}</span>}
        {desde && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{t('No PickleRush desde {data}', { data: desde })}</span>}
      </div>
    </V2Surface>
  );
}

function Characteristics({ listing }) {
  const attrs = attributesFor(listing.category_slug)
    .map((a) => ({ a, v: listing.attributes?.[a.key] }))
    .filter(({ v }) => v !== undefined && v !== null && v !== '');
  const linhas = [
    ...(listing.brand && !attrs.some(({ a }) => a.key === 'marca') ? [[t('Marca'), listing.brand]] : []),
    [t('Condição'), listing.type === LISTING_TYPE.USED ? t(CONDITION_LABELS[listing.condition] || 'Usado') : t('Novo')],
    ...attrs.map(({ a, v }) => [t(a.label), formatAttribute(a, v)]),
  ];
  return (
    <section aria-labelledby="carac-titulo" className="space-y-3">
      <h2 id="carac-titulo" className="font-display text-xl font-bold text-ink">{t('Características')}</h2>
      <dl className="grid grid-cols-1 overflow-hidden rounded-2xl border border-gray-100 sm:grid-cols-2">
        {linhas.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 border-b border-gray-100 px-4 py-3 text-sm odd:bg-paper sm:odd:bg-transparent">
            <dt className="text-gray-500">{k}</dt>
            <dd className="text-right font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function MoreFrom({ listing }) {
  const q = useSellerListings(listing.seller_key, { publicOnly: true });
  const itens = (q.data || []).filter((l) => l.id !== listing.id && l.status === 'active').slice(0, 4);
  if (!itens.length) return null;
  return (
    <section aria-label={t('Mais deste vendedor')} className="space-y-3">
      <div className="flex items-end justify-between">
        <h2 className="font-display text-xl font-bold text-ink">{t('Mais de {nome}', { nome: listing.seller_name })}</h2>
        <Link to={`/mercado/vendedor/${listing.seller_key}`} className="text-sm font-bold text-ink hover:underline">{t('Ver tudo')}</Link>
      </div>
      <ListingGrid>{itens.map((l) => <ListingCard key={l.id} listing={l} />)}</ListingGrid>
    </section>
  );
}

function Similar({ listing }) {
  const feed = usePublicListings();
  const itens = useMemo(() => (feed.data || [])
    .filter((l) => l.id !== listing.id && l.status === 'active' && l.seller_key !== listing.seller_key
      && (l.category_slug === listing.category_slug || (l.category_path || [])[0] === (listing.category_path || [])[0]))
    .sort((a, b) => (b.category_slug === listing.category_slug) - (a.category_slug === listing.category_slug))
    .slice(0, 8), [feed.data, listing]);
  if (!itens.length) return null;
  return (
    <section aria-label={t('Parecidos')} className="space-y-3">
      <h2 className="font-display text-xl font-bold text-ink">{t('Quem viu este também viu')}</h2>
      <ListingGrid>{itens.map((l) => <ListingCard key={l.id} listing={l} />)}</ListingGrid>
    </section>
  );
}

/** "Vistos recentemente": a mesma lista do aparelho que a vitrine usa, sem o anúncio aberto. */
function RecentlyViewed({ listing, uid }) {
  const feed = usePublicListings();
  const [ids] = useState(() => parseRecent(readViewPreference(uid, RECENT_PREF)));
  const itens = recentListings(ids, feed.data || [], { except: listing.id }).slice(0, 4);
  if (!itens.length) return null;
  return (
    <section aria-label={t('Vistos recentemente')} className="space-y-3">
      <h2 className="font-display text-xl font-bold text-ink">{t('Vistos recentemente')}</h2>
      <ListingGrid>{itens.map((l) => <ListingCard key={l.id} listing={l} />)}</ListingGrid>
    </section>
  );
}

function ShareButton({ listing }) {
  const [open, setOpen] = useState(false);
  const url = typeof window !== 'undefined' ? `${window.location.origin}/mercado/anuncio/${listing.id}` : '';
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={t('Compartilhar o anúncio')} className="flex h-11 w-11 items-center justify-center rounded-full border border-gray-100 bg-paper-pure text-ink shadow-sm hover:border-ink">
        <Share2 className="h-5 w-5" />
      </button>
      <ShareImageDialog
        open={open}
        onOpenChange={setOpen}
        title={t('Compartilhar o anúncio')}
        url={url}
        fileName={`mercado-${listing.id}.png`}
        shareText={t('{titulo} por {valor} no Mercado PickleRush', { titulo: listing.title, valor: formatBRL(listing.price_cents) })}
        renderCard={({ ref, qr, showImage }) => (
          <MarketShareCard ref={ref} image={coverOf(listing)?.url} showImage={showImage} qr={qr} title={listing.title}
            subtitle={listing.seller_name} priceCents={listing.price_cents} compareAtCents={listing.compare_at_cents} />
        )}
      />
    </>
  );
}

function ListingPage() {
  const { listingId } = useParams();
  const q = useListing(listingId);
  const settings = useMarketSettings();
  const listing = q.data;
  const isOperator = useIsMarketOperator(listing?.seller_key);
  const { isPlatformAdmin, user } = useAuth();
  const podeVerOculto = isOperator || isPlatformAdmin;
  useHashScroll();
  // "Vistos recentemente" na vitrine: só no aparelho, por conta (zero banco).
  const visivel = listing && ['active', 'sold_out'].includes(listing.status);
  useEffect(() => {
    if (!visivel || !user?.uid) return;
    const ids = parseRecent(readViewPreference(user.uid, RECENT_PREF));
    writeViewPreference(user.uid, RECENT_PREF, JSON.stringify(pushRecent(ids, listing.id)));
  }, [visivel, listing?.id, user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps
  // Contagem de visualizações: uma por aba por anúncio, nunca de quem opera a loja.
  useEffect(() => {
    if (!visivel || !user?.uid || isOperator) return;
    const k = `mercado_visto_${listing.id}`;
    try {
      if (sessionStorage.getItem(k)) return;
      sessionStorage.setItem(k, '1');
    } catch { return; }
    bumpListingViews(listing);
  }, [visivel, listing?.id, user?.uid, isOperator]); // eslint-disable-line react-hooks/exhaustive-deps

  let corpo;
  if (q.isError) corpo = <V2ErrorState onRetry={() => q.refetch()} />;
  else if (q.isLoading) {
    corpo = (
      <div className="grid gap-6 lg:grid-cols-12">
        <V2Skeleton className="aspect-square lg:col-span-7" />
        <div className="space-y-3 lg:col-span-5"><V2Skeleton className="h-10" /><V2Skeleton className="h-64" /></div>
      </div>
    );
  } else if (!listing || (['removed', 'draft', 'pending_review'].includes(listing.status) && !podeVerOculto)) {
    corpo = (
      <V2Surface className="text-center">
        <h1 className={PAGE_TITLE}>{t('Este anúncio não está mais no ar')}</h1>
        <p className="mt-2 text-gray-500">{t('O vendedor pausou ou encerrou, ou a moderação retirou. Veja outros parecidos na vitrine.')}</p>
        <V2Button asChild className="mt-6"><Link to="/mercado">{t('Ir para o Mercado')}</Link></V2Button>
      </V2Surface>
    );
  } else {
    corpo = (
      <div className="space-y-10">
        {/* Favoritar e compartilhar ficam FORA da foto: por cima dela disputavam lugar com o carimbo "Gerado por IA". */}
        <div className="flex items-center justify-between gap-3">
          <Breadcrumb slug={listing.category_slug} />
          <div className="flex shrink-0 gap-2">
            <FavoriteButton listingId={listing.id} className="border border-gray-100" />
            <ShareButton listing={listing} />
          </div>
        </div>
        <div className="grid gap-6 lg:grid-cols-12 lg:gap-8">
          <div className="lg:col-span-7">
            <ListingGallery listing={listing} />
          </div>
          <div className="space-y-4 lg:col-span-5">
            <div className="space-y-4 lg:sticky lg:top-4">
              <BuyBox listing={listing} isOperator={isOperator} settings={settings.data} />
              {!isOperator && <StoreCoupons sellerKey={listing.seller_key} title={t('Cupons da loja')} compact />}
              <SellerCard listing={listing} isOperator={isOperator} />
              {isPlatformAdmin && <AdminModerationBox listing={listing} />}
              {!isOperator && <ReportListingButton listing={listing} />}
            </div>
          </div>
        </div>
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="space-y-10 lg:col-span-7">
            {listing.description && (
              <section aria-labelledby="desc-titulo" className="space-y-3">
                <h2 id="desc-titulo" className="font-display text-xl font-bold text-ink">{t('Descrição')}</h2>
                <p className="whitespace-pre-line text-base leading-7 text-gray-700">{listing.description}</p>
              </section>
            )}
            <Characteristics listing={listing} />
            <div id="perguntas" className="scroll-mt-4"><ListingQuestions listing={listing} isOperator={isOperator} /></div>
          </div>
        </div>
        <MoreFrom listing={listing} />
        <Similar listing={listing} />
        <RecentlyViewed listing={listing} uid={user?.uid} />
      </div>
    );
  }

  return (
    <V2Page className="space-y-6">
      <MarketHeader />
      {corpo}
    </V2Page>
  );
}

export default function V2MarketListing() {
  return <MarketGate><ListingPage /></MarketGate>;
}

