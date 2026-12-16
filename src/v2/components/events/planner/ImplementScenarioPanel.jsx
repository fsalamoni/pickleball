/**
 * "Implementar este cenário" (docs/61 §12.4): mostra o que vai ser criado no
 * evento, pede a data e cria passo a passo — com "Continuar" se a rede cair
 * no meio e "Desfazer" para apagar o que esta aplicação criou (menos o que
 * já tem jogo).
 *
 * No torneio avulso (`tournament`, sem `event`; docs/61 §12.6) cria só as
 * modalidades, vazias: as pessoas eram contagens.
 */
import React, { useMemo, useRef, useState } from 'react';
import { CheckCircle2, Undo2, Wand2 } from 'lucide-react';
import { V2Badge, V2Button, V2Field, V2Input, V2Surface } from '@/v2/ui/primitives';
import { PLAN_ACTION, actionsSummary, scenarioActions } from '@/modules/planner/domain/implement';
import { createdOf, stepsOf } from '@/modules/planner/services/plannerApplyService';
import { usePlannerApply } from '@/modules/planner/hooks/usePlannerApply';
import { useClub } from '@/modules/clubs/hooks/useClubs';
import { splitEventDateTime } from '@/modules/games/domain/clubGameDay';
import { todayISO } from '@/modules/arenas/domain/calendar';
import { t } from '@/core/i18n';

export default function ImplementScenarioPanel({ event = null, tournament = null, scenario, turns, matchMinutes, people, onBack, sport, pace }) {
  const avulso = !event && Boolean(tournament);
  const { data: club = null } = useClub(event?.club_id);
  const { apply, undo } = usePlannerApply(event, event ? (club || { id: event.club_id }) : null, avulso ? tournament.id : null);
  const [date, setDate] = useState(() => splitEventDateTime((event || tournament)?.starts_at).date || todayISO());
  const [fase, setFase] = useState('review'); // review | running | done | error | undoing | undone
  const [feitos, setFeitos] = useState(0);
  const [erro, setErro] = useState('');
  const [criados, setCriados] = useState([]);
  const [desfeito, setDesfeito] = useState(null);
  const progress = useRef({});

  const actions = useMemo(
    () => scenarioActions(scenario, { turns, date, matchMinutes, people, register: !avulso, sport, pace }),
    [scenario, turns, date, matchMinutes, people, avulso, sport, pace],
  );
  const resumo = actionsSummary(actions);
  const total = stepsOf(actions);
  const nomesDoTurno = (id) => turns.find((x) => x.id === id)?.label;

  const criar = async () => {
    setFase('running');
    setErro('');
    try {
      setCriados(await apply({ actions, progress: progress.current, onStep: setFeitos }));
      setFase('done');
    } catch (err) {
      setErro(err?.message || t('A conexão falhou.'));
      setFase('error');
    }
  };
  const desfazer = async () => {
    const lista = fase === 'done' ? criados : createdOf(actions, progress.current);
    setFase('undoing');
    try {
      setDesfeito(await undo(lista));
      progress.current = {};
      setFase('undone');
    } catch (err) {
      setErro(err?.message || t('A conexão falhou.'));
      setFase('error');
    }
  };

  return (
    <V2Surface className="space-y-4" aria-live="polite">
      <h3 className="flex items-center gap-2 font-display text-lg font-bold text-ink">
        <Wand2 className="h-5 w-5" aria-hidden="true" /> {t('Implementar este cenário')}
      </h3>

      {fase === 'review' && (
        <>
          <p className="text-sm text-gray-500">
            {avulso
              ? t('A plataforma cria no torneio as modalidades abaixo, como em "Nova modalidade", vazias: as inscrições abrem como sempre. Você pode mudar tudo depois, ou desfazer logo ao terminar.')
              : t('A plataforma cria no evento o que está abaixo, pelos mesmos caminhos de "Novo jogo". Você pode mudar tudo depois, ou desfazer logo ao terminar.')}
          </p>
          <V2Field label={t('Data dos jogos')} htmlFor="planner-data" hint={t('Os turnos começam nesta data, nos horários escolhidos.')} className="max-w-xs">
            <V2Input id="planner-data" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </V2Field>
          <ul className="space-y-2">
            {actions.map((a) => (
              <li key={a.key} className="rounded-2xl border border-gray-100 p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{a.name}</span>
                  <span className="flex flex-wrap gap-1">
                    <V2Badge tone="neutral">{a.kind === PLAN_ACTION.GAME_DAY ? t('Dia de jogo') : t('Modalidade de torneio')}</V2Badge>
                    {a.exception && <V2Badge tone="amber">{t('Exceção à regra')}</V2Badge>}
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  {nomesDoTurno(a.turnId) ? `${nomesDoTurno(a.turnId)} · ` : ''}
                  {a.kind === PLAN_ACTION.GAME_DAY
                    ? t('{n} pessoas entram no dia de jogo', { n: a.people.length })
                    : avulso
                      ? t('Nasce vazia: as inscrições abrem como sempre')
                      : a.pairsLater
                      ? t('Nasce sem duplas: as duplas se inscrevem como sempre')
                      : t('{n} pessoas inscritas', { n: a.people.length })}
                </p>
              </li>
            ))}
          </ul>
          {resumo.skipped.length > 0 && (
            <p className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-800">
              {t('Ficam de fora por não terem conta na plataforma (só estavam na simulação): {nomes}', { nomes: resumo.skipped.join(', ') })}
            </p>
          )}
          {resumo.gameDays > 0 && (
            <p className="text-xs text-gray-500">{t('Quem entra num dia de jogo recebe um aviso.')}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={onBack}>{t('Voltar às sugestões')}</V2Button>
            <V2Button type="button" onClick={criar} disabled={!date || !actions.length}>
              <Wand2 className="h-4 w-4" aria-hidden="true" /> {avulso ? t('Criar no torneio') : t('Criar no evento')}
            </V2Button>
          </div>
        </>
      )}

      {(fase === 'running' || fase === 'undoing') && (
        <div className="space-y-2">
          <p className="text-sm text-ink">
            {fase === 'running' ? t('Criando… {feitos} de {total}', { feitos, total }) : t('Desfazendo…')}
          </p>
          {fase === 'running' && (
            <div className="h-2 overflow-hidden rounded-full bg-gray-100" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitos}>
              <div className="h-full bg-ink transition-all" style={{ width: `${total ? (100 * feitos) / total : 0}%` }} />
            </div>
          )}
        </div>
      )}

      {fase === 'error' && (
        <div className="space-y-3">
          <p className="rounded-2xl bg-red-50 p-3 text-sm text-red-700" role="alert">
            {t('Parou no meio: {erro}', { erro })} {avulso ? t('O que já foi criado continua no torneio.') : t('O que já foi criado continua no evento.')}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={desfazer}><Undo2 className="h-4 w-4" aria-hidden="true" /> {t('Desfazer o que foi criado')}</V2Button>
            <V2Button type="button" onClick={criar}>{t('Continuar de onde parou')}</V2Button>
          </div>
        </div>
      )}

      {fase === 'done' && (
        <div className="space-y-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink">
            <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
            {t('Pronto: {modalidades} modalidades e {dias} dias de jogo criados.', { modalidades: resumo.modalities, dias: resumo.gameDays })}
          </p>
          {resumo.pairsLater > 0 && !avulso && (
            <p className="text-xs text-gray-500">{t('Nas modalidades de duplas, inscreva as duplas na aba de inscrições do torneio.')}</p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <V2Button type="button" variant="ghost" onClick={desfazer}><Undo2 className="h-4 w-4" aria-hidden="true" /> {t('Desfazer')}</V2Button>
            <V2Button type="button" onClick={onBack}>{t('Voltar às sugestões')}</V2Button>
          </div>
        </div>
      )}

      {fase === 'undone' && desfeito && (
        <div className="space-y-3">
          <p className="text-sm text-ink">{t('Desfeito: {n} itens apagados.', { n: desfeito.removed.length })}</p>
          {desfeito.kept.length > 0 && (
            <p className="rounded-2xl bg-amber-50 p-3 text-xs text-amber-800">
              {t('Ficaram porque já têm jogos: {nomes}', { nomes: desfeito.kept.map((c) => c.name).join(', ') })}
            </p>
          )}
          <div className="flex justify-end">
            <V2Button type="button" onClick={onBack}>{t('Voltar às sugestões')}</V2Button>
          </div>
        </div>
      )}
    </V2Surface>
  );
}
