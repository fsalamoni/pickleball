/**
 * Os DIAS DE JOGO do evento de pessoa (docs/65 §3.5), na aba Competições de
 * "Gerir evento". São dias de jogo comuns, geridos onde sempre foram
 * (`/dia-de-jogo/:id`); o evento só os aponta (`person_events.game_day_ids`,
 * gravado pelo servidor). Pôr no evento só o que a pessoa CRIOU; tirar não
 * apaga nada. "Criar dia de jogo" abre o mesmo diálogo de sempre e já põe o
 * novo no evento.
 */
import React, { Suspense, lazy, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { CalendarPlus, ExternalLink, Link2, Swords, Undo2 } from 'lucide-react';
import { t } from '@/core/i18n';
import { V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Field, V2Select, V2Skeleton, V2Surface } from '@/v2/ui/primitives';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { usePersonEventAction } from '@/modules/events/hooks/usePersonEvents';
import { useMyGameDays } from '@/modules/games/hooks/useGameDays';
import { gameDayWhenText } from '@/modules/games/domain/gameDay';

const CreateGameDayDialog = lazy(() => import('@/v2/components/games/CreateGameDayDialog'));
const MAX_DIAS = 10;

export default function PersonEventGameDays({ ev, dias = [] }) {
  const { user } = useAuth();
  const acao = usePersonEventAction();
  const meus = useMyGameDays();
  const [escolhido, setEscolhido] = useState('');
  const [criando, setCriando] = useState(false);
  const ligados = useMemo(() => new Set(dias.map((d) => d.id)), [dias]);
  // Só os que a pessoa criou, fora de clube e ainda não no evento.
  const opcoes = useMemo(
    () => (meus.data || []).filter((g) => g.created_by === user?.uid && !g.club_id && !ligados.has(g.id)),
    [meus.data, user?.uid, ligados],
  );
  const cheio = dias.length >= MAX_DIAS;

  const ligar = (gid, ok = t('Dia de jogo incluído no evento.')) => acao.mutate({ action: 'pe_game_day_link', id: ev.id, game_day_id: gid }, {
    onSuccess: () => { toast.success(ok); setEscolhido(''); },
    onError: (e) => toast.error(e?.message || t('Não foi possível incluir o dia de jogo.')),
  });
  const tirar = (gid) => acao.mutate({ action: 'pe_game_day_unlink', id: ev.id, game_day_id: gid }, {
    onSuccess: () => toast.success(t('Dia de jogo tirado do evento. Ele continua existindo.')),
    onError: (e) => toast.error(e?.message || t('Não foi possível tirar o dia de jogo.')),
  });

  return (
    <V2Surface className="space-y-4" data-dica="evento-dias-de-jogo">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-ink">{t('Dias de jogo do evento')}</h2>
          <p className="text-sm text-gray-600">{t('Play, Americano e os outros formatos do dia de jogo, com quadras, sorteio e placar. Cada um é gerido na página dele; aqui ele aparece como parte do evento.')}</p>
        </div>
        <V2Button type="button" variant="secondary" onClick={() => setCriando(true)} disabled={cheio || acao.isPending || ev.status === 'cancelled'}>
          <CalendarPlus className="h-4 w-4" aria-hidden="true" /> {t('Criar dia de jogo')}
        </V2Button>
      </div>

      {dias.length === 0 ? (
        <V2EmptyState icon={Swords} title={t('Nenhum dia de jogo no evento')} description={t('Crie um aqui ou ponha no evento um dia de jogo que você já criou.')} />
      ) : (
        <ul className="divide-y divide-gray-100">
          {dias.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                {d.missing ? (
                  <p className="font-bold text-gray-500">{t('Dia de jogo que não existe mais')}</p>
                ) : (
                  <>
                    <p className="font-bold text-ink">{d.title || t('Dia de jogo')}</p>
                    <p className="text-xs text-gray-500">{gameDayWhenText(d)}</p>
                    <div className="mt-1 flex flex-wrap gap-2">
                      {d.visibility !== 'public' && <V2Badge tone="neutral">{t('Só convidados')}</V2Badge>}
                      {d.archived && <V2Badge tone="amber">{t('Arquivado')}</V2Badge>}
                    </div>
                  </>
                )}
              </div>
              <div className="flex gap-2">
                {!d.missing && (
                  <V2Button asChild variant="ghost" size="sm">
                    <Link to={`/dia-de-jogo/${d.id}`}><ExternalLink className="h-4 w-4" aria-hidden="true" /> {t('Abrir')}</Link>
                  </V2Button>
                )}
                <V2Button type="button" variant="ghost" size="sm" onClick={() => tirar(d.id)} disabled={acao.isPending}>
                  <Undo2 className="h-4 w-4" aria-hidden="true" /> {t('Tirar do evento')}
                </V2Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {!cheio && (
        meus.isLoading ? <V2Skeleton className="h-12 rounded-2xl" />
          : meus.isError ? <V2ErrorState inline title={t('Não foi possível carregar os seus dias de jogo')} onRetry={() => meus.refetch()} />
            : opcoes.length > 0 && (
              <div className="flex flex-wrap items-end gap-2">
                <V2Field label={t('Pôr no evento um dia de jogo seu')} htmlFor="pe-dia-ligar" className="min-w-[16rem] flex-1">
                  <V2Select id="pe-dia-ligar" value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
                    <option value="">{t('Escolha…')}</option>
                    {opcoes.map((g) => <option key={g.id} value={g.id}>{[g.title || t('Dia de jogo'), gameDayWhenText(g)].filter(Boolean).join(' · ')}</option>)}
                  </V2Select>
                </V2Field>
                <V2Button type="button" onClick={() => ligar(escolhido)} disabled={!escolhido || acao.isPending}>
                  <Link2 className="h-4 w-4" aria-hidden="true" /> {t('Pôr no evento')}
                </V2Button>
              </div>
            )
      )}
      {cheio && <p className="text-xs text-gray-500">{t('O evento chegou ao limite de {n} dias de jogo.', { n: MAX_DIAS })}</p>}

      {criando && (
        <Suspense fallback={null}>
          <CreateGameDayDialog
            open={criando}
            onOpenChange={setCriando}
            onCreated={(gid) => { setCriando(false); ligar(gid, t('Dia de jogo criado e incluído no evento.')); }}
          />
        </Suspense>
      )}
    </V2Surface>
  );
}
