/**
 * QUEM É uma pessoa que alguém leva ou por quem alguém paga (docs/59 §5.1 e
 * §6.1): uma conta da plataforma (escolhida na lista, com as sugestões do
 * evento primeiro) ou um nome, com e-mail se tiver. O mesmo campo no
 * acompanhante da resposta e na pessoa da participação do financeiro.
 */
import React, { Suspense, lazy, useState } from 'react';
import { UserRound } from 'lucide-react';
import { V2Button, V2Input } from '@/v2/ui/primitives';
import { t } from '@/core/i18n';

// O seletor só baixa quando alguém vai escolher da lista.
const Seletor = lazy(() => import('@/v2/components/people/PersonPicker'));

const nomeDe = (pessoa) => pessoa.platform_name || pessoa.full_name || pessoa.display_name || pessoa.user_name || pessoa.name || '';

/**
 * @param {{ p: { uid?: string, name?: string, email?: string, has_email?: boolean },
 *   onChange: (patch: object) => void, sugestoes?: object[], ocultar?: string[], nomeMax?: number }} props
 */
export default function WhoIsField({ p, onChange, sugestoes = [], ocultar = [], nomeMax = 40 }) {
  const [escolhendo, setEscolhendo] = useState(false);
  if (p.uid) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <UserRound className="h-4 w-4 text-gray-500" aria-hidden="true" />
        <span className="font-semibold text-gray-800">{p.name}</span>
        <span className="text-xs text-gray-500">{t('conta na plataforma')}</span>
        <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange({ uid: undefined, name: '' })}>{t('Trocar')}</V2Button>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <V2Input aria-label={t('Nome')} placeholder={t('Nome')} maxLength={nomeMax} value={p.name || ''} className="min-w-[8rem] flex-1"
          onChange={(e) => onChange({ name: e.target.value })} />
        {p.has_email && p.email === undefined ? (
          <span className="flex items-center gap-1 text-xs text-gray-600">
            {t('E-mail guardado')}
            <V2Button type="button" size="sm" variant="ghost" onClick={() => onChange({ has_email: false })}>{t('Tirar')}</V2Button>
          </span>
        ) : (
          <V2Input type="email" aria-label={t('E-mail (opcional)')} placeholder={t('E-mail (opcional)')} maxLength={200}
            value={p.email || ''} className="min-w-[10rem] flex-1" onChange={(e) => onChange({ email: e.target.value })} />
        )}
        <V2Button type="button" size="sm" variant="ghost" aria-expanded={escolhendo} onClick={() => setEscolhendo(!escolhendo)}>
          {t('Escolher da plataforma')}
        </V2Button>
      </div>
      {escolhendo && (
        <Suspense fallback={<p className="text-xs text-gray-500">{t('Carregando…')}</p>}>
          <Seletor rotuloAcao={t('É esta pessoa')} buscaInicial={p.name || ''} ocultar={ocultar}
            sugestoes={sugestoes.filter((c) => !ocultar.includes(c.user_id || c.uid || c.id))}
            tituloSugestoes={t('Convidados do evento')}
            onEscolher={(pessoa) => {
              onChange({ uid: pessoa.user_id || pessoa.uid || pessoa.id, name: nomeDe(pessoa).slice(0, nomeMax), email: undefined, has_email: undefined });
              setEscolhendo(false);
            }} />
        </Suspense>
      )}
    </div>
  );
}
