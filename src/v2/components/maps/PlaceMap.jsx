/**
 * O MAPA DO LOCAL (docs/66): o mapa do Google Maps a partir do texto do lugar,
 * com "Como chegar" e "Abrir no Google Maps". Zero chave, zero banco — os
 * links saem de `core/domain/maps.js`.
 *
 * - `compact`: só os dois links, numa linha (cabeçalho do dia de jogo, agenda);
 *   `onDark` pinta os links para fundo escuro (o panorama da liga).
 * - `preview`: num formulário — espera a pessoa parar de digitar antes de
 *   recarregar o mapa e diz para conferir o ponto.
 *
 * O mapa só carrega quando chega perto da tela (`loading="lazy"`), não manda
 * de qual página veio (`no-referrer`) e não sai na impressão (o endereço
 * escrito sai). O texto vem de quem organiza: vai ao Google só como busca,
 * escapado, e nunca vira HTML aqui.
 */
import React, { useEffect, useState } from 'react';
import { ExternalLink, Navigation } from 'lucide-react';
import { localeAtivo, t } from '@/core/i18n';
import { mapDirectionsUrl, mapEmbedUrl, mapSearchUrl } from '@/core/domain/maps';
import { V2Button } from '@/v2/ui/primitives';

function useAtrasado(valor, ms) {
  const [v, setV] = useState(valor);
  useEffect(() => {
    if (!ms) { setV(valor); return undefined; }
    const id = setTimeout(() => setV(valor), ms);
    return () => clearTimeout(id);
  }, [valor, ms]);
  return v;
}

const linkExterno = { target: '_blank', rel: 'noopener noreferrer' };

function MapLinks({ query, compact, onDark, className = '' }) {
  if (compact) {
    const link = `inline-flex items-center gap-1 font-semibold underline underline-offset-2 ${onDark ? 'text-acid' : 'text-ink'}`;
    return (
      <span className={`flex flex-wrap items-center gap-x-3 gap-y-1 print:hidden ${className}`}>
        <a href={mapDirectionsUrl(query)} {...linkExterno} className={link}>
          <Navigation className="h-3.5 w-3.5" aria-hidden="true" />{t('Como chegar')}
        </a>
        <a href={mapSearchUrl(query)} {...linkExterno} className={link}>
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />{t('Ver no mapa')}
        </a>
      </span>
    );
  }
  return (
    <div className="flex flex-wrap gap-2">
      <V2Button asChild size="sm">
        <a href={mapDirectionsUrl(query)} {...linkExterno}>
          <Navigation className="mr-1.5 h-4 w-4" aria-hidden="true" />{t('Como chegar')}
        </a>
      </V2Button>
      <V2Button asChild size="sm" variant="secondary">
        <a href={mapSearchUrl(query)} {...linkExterno}>
          <ExternalLink className="mr-1.5 h-4 w-4" aria-hidden="true" />{t('Abrir no Google Maps')}
        </a>
      </V2Button>
    </div>
  );
}

export default function PlaceMap({ query, title = '', compact = false, preview = false, onDark = false, className = '' }) {
  const q = useAtrasado(query || '', preview ? 800 : 0);
  if (!q) {
    return preview
      ? <p className={`text-xs text-gray-500 ${className}`}>{t('Preencha o endereço para ver o local no mapa.')}</p>
      : null;
  }
  if (compact) return <MapLinks query={q} compact onDark={onDark} className={className} />;
  return (
    <div className={`space-y-2 print:hidden ${className}`}>
      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-gray-50">
        <iframe
          key={q}
          src={mapEmbedUrl(q, localeAtivo())}
          title={t('Mapa: {lugar}', { lugar: title || q })}
          className="block h-56 w-full sm:h-72"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
      </div>
      <MapLinks query={q} />
      <p className="text-xs text-gray-500">
        {preview ? t('Confira se o ponto no mapa é o local certo. Se não for, complete o endereço (rua, número, cidade).') : t('Mapa e rota pelo Google Maps.')}
      </p>
    </div>
  );
}
