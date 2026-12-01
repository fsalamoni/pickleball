/**
 * Lista LONGA sem corte: todo item fica disponível, mas a tela desenha aos
 * poucos — o primeiro lote na hora e o resto conforme a pessoa rola (ou toca
 * em "Mostrar mais"). Foi assim que os seletores de pessoas deixaram de cortar
 * em 50/8/6 nomes (pedido do dono, 2026-12-01): o corte escondia quem estava
 * no fim da ordem alfabética e a tela não dava jeito de chegar nele.
 *
 * Uso:
 *   const prog = useListaProgressiva(lista.length, termoDeBusca);
 *   lista.slice(0, prog.visiveis).map(...)
 *   <MostrarMais {...prog} />   // no fim da lista
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { V2Button } from '@/v2/ui/primitives';
import { tn } from '@/core/i18n';

/** Quantos itens a tela desenha por vez. */
export const PASSO_DA_LISTA = 100;

/**
 * @param {number} total quantos itens a lista tem
 * @param {unknown} [reinicio] quando muda (ex.: o termo da busca), volta ao primeiro lote
 * @param {number} [passo]
 */
export function useListaProgressiva(total, reinicio, passo = PASSO_DA_LISTA) {
  const [n, setN] = useState(passo);
  useEffect(() => { setN(passo); }, [reinicio, passo]);
  const mais = useCallback(() => setN((x) => x + passo), [passo]);
  return { visiveis: Math.min(n, total), restantes: Math.max(0, total - n), mais };
}

/**
 * O fim da lista: some quando tudo está na tela; ao ficar visível (rolando),
 * desenha o próximo lote sozinho. O botão fica para teclado e para navegador
 * sem IntersectionObserver.
 */
export function MostrarMais({ restantes, mais, as: Tag = 'div' }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || restantes <= 0 || typeof IntersectionObserver === 'undefined') return undefined;
    // Reobservar a cada lote: se o fim continua à vista, o próximo vem em seguida.
    const io = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting)) mais();
    }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [restantes, mais]);
  if (restantes <= 0) return null;
  return (
    <Tag ref={ref} className="flex justify-center p-2">
      <V2Button type="button" size="sm" variant="ghost" onClick={mais}>
        {tn(restantes, 'Mostrar mais ({n} restante)', 'Mostrar mais ({n} restantes)')}
      </V2Button>
    </Tag>
  );
}
