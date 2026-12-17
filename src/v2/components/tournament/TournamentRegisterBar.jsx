/**
 * O caminho da INSCRIÇÃO na página do torneio (docs/26 §25).
 *
 * - `entryPriceText`: o valor de entrada numa frase ("a partir de R$ 60,00").
 * - `TournamentRegisterBar`: no celular, a barra presa acima da navegação com
 *   "Inscrever-se", enquanto as modalidades não estão na tela. Quem rola até
 *   elas não precisa mais da barra, e ela sai do caminho.
 */
import React, { useEffect, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { t, fmtMoeda } from '@/core/i18n';

/** `range` vem de `entryPriceRange` (centavos). */
export function entryPriceText(range) {
  if (!range) return '';
  const r = (c) => fmtMoeda(c / 100);
  if (range.max <= 0) return t('Inscrição gratuita');
  if (range.min === range.max) return t('Inscrição: {valor}', { valor: r(range.min) });
  if (range.min <= 0) return t('Gratuita ou até {valor}', { valor: r(range.max) });
  return t('A partir de {valor}', { valor: r(range.min) });
}

/**
 * Verdadeiro enquanto o elemento de `id` ainda está ABAIXO da tela — a pessoa
 * não chegou nele. Na tela ou já para trás (rolou além), falso. O elemento
 * pode nascer depois (a lista carrega): procura de novo por alguns segundos.
 */
function useAindaAbaixo(id) {
  const [abaixo, setAbaixo] = useState(false);
  useEffect(() => {
    if (typeof document === 'undefined' || typeof IntersectionObserver === 'undefined') return undefined;
    let obs = null;
    let tentativas = 0;
    const ligar = () => {
      const el = document.getElementById(id);
      if (!el) return false;
      obs = new IntersectionObserver(([e]) => {
        setAbaixo(!e.isIntersecting && e.boundingClientRect.top > 0);
      }, { threshold: 0 });
      obs.observe(el);
      return true;
    };
    if (ligar()) return () => obs.disconnect();
    const timer = setInterval(() => {
      tentativas += 1;
      if (ligar() || tentativas > 20) clearInterval(timer);
    }, 300);
    return () => { clearInterval(timer); if (obs) obs.disconnect(); };
  }, [id]);
  return abaixo;
}

export function TournamentRegisterBar({ targetId, priceText, deadline, onGo }) {
  const abaixo = useAindaAbaixo(targetId);
  if (!abaixo) return null;
  return (
    <>
      {/* Espaço para a barra não cobrir o fim da página. */}
      <div className="h-20 lg:hidden" aria-hidden="true" />
      <div
        className="fixed inset-x-3 z-30 lg:hidden"
        style={{ bottom: 'calc(4.75rem + env(safe-area-inset-bottom))' }}
      >
        <button type="button"
          onClick={onGo}
          className="btn-press flex w-full items-center justify-between gap-3 rounded-full bg-ink py-2 pl-5 pr-2 text-left shadow-organic"
        >
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold text-white">{t('Inscrever-se')}</span>
            {(priceText || deadline) && (
              <span className="block truncate text-xs text-white/70">{[priceText, deadline].filter(Boolean).join(' · ')}</span>
            )}
          </span>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-acid px-4 py-2.5 text-sm font-bold text-ink">
            {t('Ver modalidades')} <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </span>
        </button>
      </div>
    </>
  );
}
