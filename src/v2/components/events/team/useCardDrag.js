/**
 * Arrastar UM cartão do quadro de tarefas entre colunas, por ponteiro — mouse,
 * dedo ou caneta (docs/65 §4.2).
 *
 * 🐞 Era o arrastar nativo do navegador (`draggable`): o cartão inteiro é um
 * botão, e o arrasto que começa num botão não pega no Firefox nem no celular —
 * o gesto virava seleção de texto (arrastava "todas as tarefas" marcadas) ou
 * rolava o quadro inteiro para o lado. Agora:
 * - com o mouse, o cartão se move depois de 6 px (um clique continua abrindo);
 * - com o dedo, pela alça (⋮⋮), que não rola a tela (`touch-action: none`);
 * - só o cartão tocado vai junto (uma cópia leve segue o ponteiro);
 * - perto da borda do quadro, ele rola sozinho para mostrar a coluna seguinte.
 * A coluna de destino é a que tem `data-coluna` sob o ponteiro.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

const LIMIAR = 6;
const BORDA = 48;

export function useCardDrag({ onDrop }) {
  const [arrastando, setArrastando] = useState(null);
  const [sobre, setSobre] = useState(null);
  const fantasma = useRef(null);
  const quadro = useRef(null);
  const gesto = useRef(null);
  const soltar = useRef(onDrop);
  soltar.current = onDrop;
  const engoleClique = useRef(false);

  const colunaEm = (x, y) => {
    const el = typeof document.elementFromPoint === 'function' ? document.elementFromPoint(x, y) : null;
    return el?.closest?.('[data-coluna]')?.getAttribute('data-coluna') || null;
  };

  const terminar = useCallback(() => {
    gesto.current = null;
    setArrastando(null);
    setSobre(null);
  }, []);

  useEffect(() => {
    const mover = (e) => {
      const g = gesto.current;
      if (!g || e.pointerId !== g.id) return;
      if (!g.ativo) {
        if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < LIMIAR) return;
        g.ativo = true;
        setArrastando(g.tarefa);
      }
      e.preventDefault();
      if (fantasma.current) fantasma.current.style.transform = `translate(${e.clientX + 8}px, ${e.clientY + 8}px)`;
      const caixa = quadro.current?.getBoundingClientRect?.();
      if (caixa) {
        if (e.clientX < caixa.left + BORDA) quadro.current.scrollLeft -= 16;
        else if (e.clientX > caixa.right - BORDA) quadro.current.scrollLeft += 16;
      }
      setSobre(colunaEm(e.clientX, e.clientY));
    };
    const fim = (e) => {
      const g = gesto.current;
      if (!g || e.pointerId !== g.id) return;
      if (g.ativo) {
        engoleClique.current = true;
        setTimeout(() => { engoleClique.current = false; }, 0);
        const col = e.type === 'pointerup' ? colunaEm(e.clientX, e.clientY) : null;
        if (col) soltar.current(g.tarefa, col);
      }
      terminar();
    };
    window.addEventListener('pointermove', mover, { passive: false });
    window.addEventListener('pointerup', fim);
    window.addEventListener('pointercancel', fim);
    return () => {
      window.removeEventListener('pointermove', mover);
      window.removeEventListener('pointerup', fim);
      window.removeEventListener('pointercancel', fim);
    };
  }, [terminar]);

  /** No cartão (mouse) ou na alça (qualquer ponteiro: `alca`). */
  const iniciar = (tarefa, { alca = false } = {}) => (e) => {
    if (e.button !== 0) return;
    if (!alca && e.pointerType !== 'mouse') return; // no dedo, o cartão rola a tela; arrasta-se pela alça
    gesto.current = { id: e.pointerId, x: e.clientX, y: e.clientY, tarefa, ativo: false };
    if (alca) e.preventDefault();
  };

  /** Depois de arrastar com o mouse, o clique que vem junto não abre o cartão. */
  const cliqueCapturado = (e) => {
    if (engoleClique.current) { e.preventDefault(); e.stopPropagation(); }
  };

  return { arrastando, sobre, fantasma, quadro, iniciar, cliqueCapturado };
}
