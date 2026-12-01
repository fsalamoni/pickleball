/**
 * "Ocorrências" — Painel admin → Sistema (docs/60 §4 e §7.1).
 *
 * O servidor agrupa as falhas por assinatura e classifica em P1–P4
 * (`functions/ops.js`); aqui só se decide a ORDEM e o rótulo. Os ids dos
 * interruptores são os de `functions/ops.js` (`INTERRUPTORES`) — o teste
 * confere a paridade.
 */
import { tk } from '@/core/i18n';

export const GRAVIDADE_META = Object.freeze({
  P1: { rotulo: tk('P1 · imediata'), tom: 'red' },
  P2: { rotulo: tk('P2 · repetida'), tom: 'amber' },
  P3: { rotulo: tk('P3 · acumulando'), tom: 'neutral' },
  P4: { rotulo: tk('P4 · só registro'), tom: 'neutral' },
});

export const INTERRUPTOR_META = Object.freeze({
  avatar_ai: { rotulo: tk('Avatar por IA'), efeito: tk('Ninguém cria avatar novo; os salvos continuam.') },
  external_messaging: { rotulo: tk('E-mail, WhatsApp e SMS'), efeito: tk('Os avisos ficam só no sino; o aviso essencial (segurança da conta) segue saindo.') },
  dupr_submit: { rotulo: tk('Envio de partidas ao DUPR'), efeito: tk('As partidas esperam; ao retomar, a varredura envia o que ficou.') },
});

const PESO = { P1: 0, P2: 1, P3: 2, P4: 3 };

/** Mais grave primeiro; na mesma gravidade, a mais recente. */
export function ordenarOcorrencias(lista = []) {
  return [...lista].sort((a, b) => (PESO[a.gravidade] ?? 9) - (PESO[b.gravidade] ?? 9) || (b.last_ms || 0) - (a.last_ms || 0));
}

/** Quantas abertas pedem atenção (P1 ou P2) — o número do topo da aba. */
export function contarUrgentes(lista = []) {
  return lista.filter((o) => o.gravidade === 'P1' || o.gravidade === 'P2').length;
}
