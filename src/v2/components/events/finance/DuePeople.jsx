/**
 * QUEM É cada pessoa da participação (docs/59 §6.1): quem paga por outros diz,
 * categoria por categoria, quem são — "Você", uma conta da plataforma ou um
 * nome com e-mail se tiver. Dizer é opcional (a quantidade continua valendo),
 * mas é o que evita cobrar duas vezes a mesma pessoa e o que a sugestão de
 * modalidades conta. Quem confere tudo é o servidor.
 */
import React from 'react';
import { Plus, UserRound, X } from 'lucide-react';
import { V2Button } from '@/v2/ui/primitives';
import { newFinanceId } from '@/modules/events/domain/finance';
import { t } from '@/core/i18n';
import WhoIsField from '../WhoIsField';

/**
 * @param {{ settings: object, lines: Record<string, number>, value: object[],
 *   onChange: (people: object[]) => void, self?: { uid: string, name: string }|null,
 *   sugestoes?: object[] }} props
 *   `lines`: a quantidade escolhida por categoria (o estado da `DueSelection`);
 *   `self`: quem paga, quando ele mesmo pode ser uma das pessoas.
 */
export default function DuePeople({ settings, lines, value = [], onChange, self = null, sugestoes = [] }) {
  const cats = (settings.categories || []).filter((c) => (lines[c.id] || 0) > 0);
  if (!cats.length) return null;
  const contas = value.map((x) => x.uid).filter(Boolean);
  const selfUsado = self && contas.includes(self.uid);
  const muda = (alvo, patch) => onChange(value.map((x) => (x === alvo ? { ...x, ...patch } : x)));
  const tira = (alvo) => onChange(value.filter((x) => x !== alvo));

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-bold text-ink">{t('Quem é cada pessoa')}</legend>
      <p className="text-xs text-gray-500">
        {t('Opcional. Diga por quem você paga: quem tem conta fica sabendo que a parte dela está paga, e ninguém paga duas vezes.')}
      </p>
      {cats.map((c) => {
        const daqui = value.filter((x) => x.cat === c.id);
        const qtd = lines[c.id];
        const cabe = daqui.length < qtd;
        return (
          <div key={c.id} className="space-y-2 rounded-2xl bg-paper px-3 py-2">
            <p className="text-xs font-semibold text-gray-600">{t('{categoria}: {n} de {total} com nome', { categoria: c.name, n: daqui.length, total: qtd })}</p>
            {daqui.map((x, i) => (
              <div key={x.id || `${c.id}-${i}`} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  {self && x.uid === self.uid ? (
                    <p className="flex items-center gap-2 py-1 text-sm font-semibold text-gray-800"><UserRound className="h-4 w-4 text-gray-500" aria-hidden="true" />{t('Você')}</p>
                  ) : (
                    <WhoIsField p={x} nomeMax={80} onChange={(patch) => muda(x, patch)} sugestoes={sugestoes}
                      ocultar={[...(self ? [self.uid] : []), ...contas.filter((u) => u !== x.uid)]} />
                  )}
                </div>
                <V2Button type="button" size="sm" variant="ghost" aria-label={t('Tirar esta pessoa')} onClick={() => tira(x)}><X className="h-4 w-4" /></V2Button>
              </div>
            ))}
            {cabe && (
              <div className="flex flex-wrap gap-2">
                {self && !selfUsado && (
                  <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange([...value, { id: newFinanceId('p'), cat: c.id, uid: self.uid, name: self.name }])}>
                    <UserRound className="h-4 w-4" /> {t('Sou eu')}
                  </V2Button>
                )}
                <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange([...value, { id: newFinanceId('p'), cat: c.id, name: '' }])}>
                  <Plus className="h-4 w-4" /> {t('Dizer quem é')}
                </V2Button>
              </div>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

/** As pessoas da participação numa linha ("Ana, Bia e Leo") — para a lista e o resumo. */
export function peopleLine(people = []) {
  const nomes = (people || []).map((x) => x.name).filter(Boolean);
  return nomes.join(', ');
}
