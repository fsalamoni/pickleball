/**
 * O ESPORTE ATIVO da pessoa (docs/62 §5B): o esporte que ela está olhando
 * agora. As listas com filtro de esporte abrem nele.
 *
 *  - Só existe para quem ESCOLHEU os esportes no perfil (`users.sports`).
 *    Quem nunca escolheu não tem esporte ativo (`''`) e toda lista abre como
 *    sempre — com as flags de esporte desligadas, nada muda.
 *  - Quem joga um esporte só tem aquele como ativo e nunca vê seletor.
 *  - Quem joga mais de um escolhe (`ActiveSportSwitcher`); a escolha mora no
 *    navegador, por usuário (`v2:view:<uid>:esporte:ativo`). **Zero banco.**
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { normalizeSports } from '@/core/domain/sports';
import { useSports } from '@/core/lib/useSports';
import { readViewPreference, writeViewPreference } from './viewPreference';

/** Id da preferência. ⚠️ Contrato: mudar apaga a escolha de todo mundo. */
export const ACTIVE_SPORT_PREF_ID = 'esporte:ativo';

const ouvintes = new Set();
const assinar = (fn) => { ouvintes.add(fn); return () => ouvintes.delete(fn); };

/**
 * @returns {{ options: string[], active: string, setActive: (id: string) => void }}
 *   `options`: os esportes que a pessoa escolheu; `active`: `''` quando ela
 *   nunca escolheu.
 */
export function useActiveSport() {
  const { user, userProfile } = useAuth();
  const uid = user?.uid || null;
  const lista = userProfile?.sports;
  const options = useMemo(() => normalizeSports(lista), [lista]);
  const salvo = useSyncExternalStore(assinar, () => readViewPreference(uid, ACTIVE_SPORT_PREF_ID), () => null);
  const active = options.includes(salvo) ? salvo : (options[0] || '');
  const setActive = useCallback((id) => {
    writeViewPreference(uid, ACTIVE_SPORT_PREF_ID, id);
    ouvintes.forEach((fn) => fn());
  }, [uid]);
  return { options, active, setActive };
}

/**
 * O filtro de esporte de uma LISTA (arenas, atletas…): abre no esporte ativo
 * e acompanha a troca dele; `''` = todos. Escolher na lista um esporte que a
 * pessoa joga também troca o esporte ativo — é o mesmo gesto. Com um esporte
 * só liberado na plataforma o seletor da lista não existe, e o filtro fica
 * `''` (um filtro invisível esconderia itens sem dizer por quê).
 *
 * @returns {[string, (id: string) => void]}
 */
export function useSportFilter() {
  const { options, active, setActive } = useActiveSport();
  const { enabled } = useSports();
  const [proprio, setProprio] = useState(null); // null = segue o esporte ativo
  useEffect(() => { setProprio(null); }, [active]);
  const base = enabled.length > 1 && enabled.includes(active) ? active : '';
  const setSport = useCallback((id) => {
    setProprio(id);
    if (options.includes(id)) setActive(id);
  }, [options, setActive]);
  return [proprio ?? base, setSport];
}
