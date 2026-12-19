import React, { lazy, Suspense } from 'react';
import {
  AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, Circle, CircleDot, ExternalLink, Hourglass,
  ListChecks, MonitorPlay, Printer, Users, Wallet,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { V2Surface, V2ErrorState, V2Button } from '@/v2/ui/primitives';
import {
  useModalities,
  useRegistrationsByTournament,
  useMatchesByTournament,
} from '@/modules/tournament/hooks/useTournament';
import { useEventFinance } from '@/modules/events/hooks/useEventFinance';
import { computeTournamentOps } from '@/modules/tournament/domain/ops';
import { tournamentTimeline, tournamentDay, tournamentMoney, tournamentNeeds, modalityResults, tournamentAreas } from '@/modules/tournament/domain/painel';
import { buildRegulation, regulationDrift } from '@/modules/tournament/domain/regulation';
import { bagOf } from '@/modules/tournament/domain/bag';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { planMinimum } from '@/modules/tournament/domain/modalityMinimum';
import { registrationsSettled } from '@/modules/tournament/domain/registrationWindow';
import { useRelogio } from '@/core/lib/useRelogio';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { t, tn, fmtData, fmtMoeda } from '@/core/i18n';

const ALERT_TONES = {
  amber: 'border-amber-200 bg-amber-50 text-amber-900',
  red: 'border-red-200 bg-red-50 text-red-800',
  blue: 'border-blue-200 bg-blue-50 text-blue-900',
};

const reais = (cents) => fmtMoeda((cents || 0) / 100);
const quando = (ms, soDia = false) => fmtData(new Date(ms), soDia
  ? { day: '2-digit', month: 'short' }
  : { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Um número do Painel; com `onClick`, leva à aba que o explica. */
// `pronto`: a leitura chegou. Sem ela o número é "—", nunca um zero que parece resposta.
function OpsTile({ icon: Icon, label, value, hint, onClick, pronto = true }) {
  const corpo = (
    <>
      <div className="flex items-center gap-2 text-gray-500">
        <Icon className="h-4 w-4" />
        <span className="text-2xs font-bold uppercase tracking-widest">{label}</span>
      </div>
      <p className="mt-2 font-display text-3xl font-bold text-ink">{pronto ? value : '—'}</p>
      {pronto && hint && <p className="mt-1 text-xs font-medium text-gray-500">{hint}</p>}
    </>
  );
  if (!onClick) return <V2Surface variant="compacto" className="p-5">{corpo}</V2Surface>;
  return (
    <V2Surface variant="compacto" className="p-0">
      <button type="button" onClick={onClick} className="block w-full rounded-2xl p-5 text-left transition hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink">
        {corpo}
      </button>
    </V2Surface>
  );
}

function ProgressBar({ pct }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
      <div className="h-full rounded-full bg-ink transition-all" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </div>
  );
}

function Timeline({ timeline }) {
  if (timeline.cancelled) {
    return <p className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800">{t('Este torneio foi cancelado.')}</p>;
  }
  return (
    <ol className="flex flex-wrap gap-2" aria-label={t('Linha do tempo do torneio')}>
      {timeline.steps.map((s) => {
        const Icone = s.state === 'done' ? CheckCircle2 : s.state === 'current' ? CircleDot : Circle;
        const tom = s.state === 'current'
          ? 'border-ink bg-ink text-white'
          : s.state === 'done' ? 'border-gray-200 bg-paper text-ink' : 'border-dashed border-gray-200 text-gray-500';
        return (
          <li key={s.id} className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${tom}`} aria-current={s.state === 'current' ? 'step' : undefined}>
            <Icone className="h-3.5 w-3.5 shrink-0" />
            {t(s.label)}
            {s.at && <span className="font-medium opacity-75">· {quando(s.at, s.dayOnly)}</span>}
          </li>
        );
      })}
      {timeline.paymentDeadline && (
        <li className="flex items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-500">
          <Wallet className="h-3.5 w-3.5" /> {t('Prazo de pagamento · {data}', { data: quando(timeline.paymentDeadline) })}
        </li>
      )}
    </ol>
  );
}

/**
 * Aba "Painel" da gestão do torneio (docs/65), a primeira, no torneio básico
 * e no com ferramentas de evento: linha do tempo, "Precisa de você" com o
 * botão que leva à aba certa, "No dia", os números (e o dinheiro, com a
 * sacola) e os atalhos. Só lê o que as outras abas já leem.
 *
 * `onNavigate(secao)` troca a aba da gestão; `embedded` = torneio de um
 * evento de clube (o dinheiro e as páginas são as do evento).
 */
/**
 * Resultado por modalidade (docs/65 §5.4): inscrições, o que entrou, despesas
 * lançadas com a modalidade e o resultado previsto. As despesas sem modalidade
 * ficam numa linha à parte (são do torneio todo).
 */
function ModalityResults({ res }) {
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="pb-2 text-left font-semibold text-ink">{t('Por modalidade')}</caption>
        <thead><tr className="border-b border-gray-100 text-left text-xs uppercase tracking-wider text-gray-500">
          <th scope="col" className="py-2 pr-3 font-bold">{t('Modalidade')}</th>
          <th scope="col" className="py-2 pr-3 text-right font-bold">{t('Receita prevista')}</th>
          <th scope="col" className="py-2 pr-3 text-right font-bold">{t('Recebido')}</th>
          <th scope="col" className="py-2 pr-3 text-right font-bold">{t('Despesas pagas')}</th>
          <th scope="col" className="py-2 pr-3 text-right font-bold">{t('Despesas previstas')}</th>
          <th scope="col" className="py-2 pr-3 text-right font-bold">{t('Resultado até agora')}</th>
          <th scope="col" className="py-2 text-right font-bold">{t('Resultado previsto')}</th>
        </tr></thead>
        <tbody>
          {res.rows.map((r) => (
            <tr key={r.id} className="border-b border-gray-50">
              <th scope="row" className="py-2 pr-3 text-left font-medium text-ink">{r.name || t('Modalidade removida')}</th>
              <td className="py-2 pr-3 text-right">{reais(r.expected + r.income + r.planned_income)}</td>
              <td className="py-2 pr-3 text-right">{reais(r.received + r.income)}</td>
              <td className="py-2 pr-3 text-right">{reais(r.expense)}</td>
              <td className="py-2 pr-3 text-right text-gray-500">{reais(r.planned_expense)}</td>
              <td className={`py-2 pr-3 text-right ${r.realized < 0 ? 'text-red-700' : 'text-ink'}`}>{reais(r.realized)}</td>
              <td className={`py-2 text-right font-semibold ${r.result < 0 ? 'text-red-700' : 'text-ink'}`}>{reais(r.result)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-gray-500">
        {res.unassigned > 0
          ? t('Despesas do torneio todo, sem modalidade: {valor}.', { valor: reais(res.unassigned) })
          : t('Para ver o custo de cada modalidade, escolha a modalidade ao lançar a despesa.')}
        {' '}{t('Para o orçamento de cada modalidade, lance a receita ou a despesa como prevista e escolha a modalidade.')}
      </p>
    </div>
  );
}

const MinimumBoard = lazy(() => import('./formatPatterns/MinimumBoard'));
const TournamentOrgToolsCard = lazy(() => import('./TournamentOrgToolsCard'));

/**
 * "Tudo do torneio" (docs/65 §1.1): um atalho para cada aba da gestão, com a
 * situação dela em uma linha (`tournamentAreas`). `areas` são as abas que
 * esta gestão mostra (a flag de cada uma já foi conferida por quem chama).
 */
function TournamentAreas({ areas, status, onNavigate }) {
  return (
    <V2Surface className="p-5 sm:p-6" data-dica="torneio-painel-tudo">
      <h4 className="font-display text-lg font-bold text-ink">{t('Tudo do torneio')}</h4>
      <p className="mt-1 text-sm text-gray-500">{t('Um atalho para cada parte da gestão, com a situação de agora.')}</p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {areas.map(({ value, label, icon: Icone }) => {
          const s = status[value];
          return (
            <li key={value}>
              <button type="button"
                onClick={() => onNavigate(value)}
                className="flex h-full w-full items-start gap-3 rounded-2xl border border-gray-100 bg-paper p-3 text-left transition hover:border-gray-200 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink coarse:min-h-11"
              >
                {Icone && <Icone className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold text-ink">{label}</span>
                  {s && (
                    <span className={`mt-0.5 block text-xs ${s.tone === 'amber' ? 'font-medium text-amber-800' : 'text-gray-500'}`}>
                      {s.vars ? t(s.text, s.vars) : t(s.text)}
                    </span>
                  )}
                </span>
                <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </V2Surface>
  );
}

/**
 * Onde estão o quadro de tarefas e as outras ferramentas de organização
 * (docs/65 §10) quando o torneio ainda não as usa: com a flag ligada, o
 * interruptor do torneio aqui mesmo; com a flag desligada, só o admin da
 * plataforma vê onde ligar.
 */
function OrgToolsHint({ tournament, flagOn, platformAdmin }) {
  if (tournament.org_tools === true || tournament.origin === 'club_event') return null;
  if (flagOn) {
    return <Suspense fallback={null}><TournamentOrgToolsCard tournament={tournament} /></Suspense>;
  }
  if (!platformAdmin) return null;
  return (
    <p className="rounded-2xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">
      {t('Equipe, quadro de tarefas, avisos, patrocínio, local e premiação ficam nas ferramentas de organização, desligadas na plataforma.')}{' '}
      <Link className="font-semibold underline underline-offset-2" to="/admin/painel?tab=flags">{t('Ligar em Funcionalidades')}</Link>
    </p>
  );
}

export default function V2TournamentOpsTab({ tournament, onNavigate, embedded = false, areas = [] }) {
  const agora = useRelogio().ms;
  const { isPlatformAdmin } = useAuth();
  const orgFlag = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_ORG_TOOLS);
  const modQ = useModalities(tournament.id);
  const regQ = useRegistrationsByTournament(tournament.id);
  const jogQ = useMatchesByTournament(tournament.id);
  const bagOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_BAG) && !embedded;
  const padroesOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_FORMAT_PATTERNS);
  const regOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_REGULATION);
  const finQ = useEventFinance({ kind: 'tournament', id: tournament.id }, { enabled: bagOn });

  const modalities = modQ.data || [];
  const registrations = regQ.data || [];
  const matches = jogQ.data || [];
  // `foco` abre a aba já filtrada no que pede ação (ex.: Inscrições → aguardando pagamento).
  const ir = onNavigate ? (secao, foco) => () => onNavigate(secao, foco) : () => undefined;

  // Contas lineares sobre o que já está em memória: sem memo.
  const ops = computeTournamentOps({ tournament, modalities, registrations, matches });
  const timeline = tournamentTimeline(tournament, { matches, now: agora });
  const day = jogQ.isSuccess ? tournamentDay(matches, { now: agora }) : null;
  const money = bagOn && finQ.isSuccess ? tournamentMoney(finQ.data) : null;
  const porModalidade = money?.enabled && modQ.isSuccess ? modalityResults(finQ.data, modalities) : null;
  // Os alertas do resumo só valem com as três leituras em mãos: com uma
  // falhando, "nada pendente" seria um palpite.
  const leituras = [modQ, regQ, jogQ, ...(bagOn ? [finQ] : [])];
  const falhou = leituras.filter((q) => q.isError);
  const tudoCarregado = leituras.every((q) => q.isSuccess);
  const tresLeituras = modQ.isSuccess && regQ.isSuccess && jogQ.isSuccess;
  const played = tresLeituras ? [...new Set(matches.map((m) => m.modality_id).filter(Boolean))] : [];
  const belowMinimum = padroesOn && tresLeituras && registrationsSettled(tournament) ? planMinimum({ modalities, registrations, played }).length : 0;
  // Regulamento publicado × configuração de agora (docs/26 §28.2), com as
  // modalidades em mãos: sem elas, toda seção pareceria mudada.
  const regulamentoMudou = regOn && modQ.isSuccess && tournament.regulation_public?.version
    ? regulationDrift(tournament.regulation_public, buildRegulation({ tournament, modalities, dayRules: tournament.regulation_public.day_rules }).sections).length
    : 0;
  const needs = tournamentNeeds({
    tournament,
    belowMinimum,
    regulationChanged: regulamentoMudou,
    regulationMissing: regOn && !tournament.regulation_public?.version,
    ops: modQ.isSuccess && regQ.isSuccess && jogQ.isSuccess ? ops : null,
    day,
    money,
  });

  return (
    <div className="space-y-5">
      <Timeline timeline={timeline} />

      {/* Mínimo de inscritos: juntar, cancelar e desfazer (frente
          "Formatos padrão", docs/26 §21). Só com as três leituras em mãos. */}
      {padroesOn && tresLeituras && (
        <Suspense fallback={null}>
          <MinimumBoard tournament={tournament} modalities={modalities} registrations={registrations} matches={matches} />
        </Suspense>
      )}

      <V2Surface className="p-5 sm:p-6">
        <h4 className="font-display text-lg font-bold text-ink">{t('Precisa de você')}</h4>
        {falhou.length > 0 && (
          <V2ErrorState
            inline
            className="mt-3"
            title={t('Parte do painel não carregou')}
            description={t('As pendências podem estar incompletas — a conexão é que falhou.')}
            onRetry={() => falhou.forEach((q) => q.refetch())}
          />
        )}
        {needs.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {needs.map((a) => (
              <li key={a.id} className={`flex flex-wrap items-center gap-2 rounded-2xl border p-3 text-sm ${ALERT_TONES[a.severity] || ALERT_TONES.amber}`}>
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">{a.vars ? t(a.one && a.vars.n === 1 ? a.one : a.text, a.vars) : t(a.text)}</span>
                {onNavigate && a.secao && (a.secao !== 'financeiro' || bagOn) && (
                  <V2Button size="sm" variant="ghost" onClick={ir(a.secao, a.foco)}>
                    {t('Resolver')} <ArrowRight className="h-4 w-4" />
                  </V2Button>
                )}
              </li>
            ))}
          </ul>
        ) : tudoCarregado && (
          <p className="mt-3 text-sm text-gray-500">{t('Tudo em dia por aqui.')}</p>
        )}
      </V2Surface>

      {day?.active && (
        <V2Surface className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-lg font-bold text-ink">{t('No dia')}</h4>
            {!embedded && (
              <V2Button asChild size="sm" variant="ghost">
                <a href={`/torneios/${tournament.id}/telao`} target="_blank" rel="noopener noreferrer"><MonitorPlay className="h-4 w-4" /> {t('Abrir o telão')}</a>
              </V2Button>
            )}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <OpsTile icon={CircleDot} label={t('Em quadra')} value={day.inProgress} onClick={onNavigate && ir('resultados')} />
            <OpsTile icon={CalendarClock} label={t('Na próxima hora')} value={day.soon} onClick={onNavigate && ir('resultados')} />
            <OpsTile icon={AlertTriangle} label={t('Atrasados')} value={day.late} onClick={onNavigate && ir('resultados')} />
          </div>
        </V2Surface>
      )}

      {onNavigate && areas.length > 0 && (
        <TournamentAreas
          areas={areas}
          status={tournamentAreas({
            tournament,
            ops,
            bag: bagOn ? bagOf(tournament) : null,
            loaded: { modalities: modQ.isSuccess, registrations: regQ.isSuccess, matches: jogQ.isSuccess },
          })}
          onNavigate={onNavigate}
        />
      )}
      {!embedded && <OrgToolsHint tournament={tournament} flagOn={orgFlag} platformAdmin={isPlatformAdmin} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <OpsTile icon={Users} label={t('Inscrições')} pronto={regQ.isSuccess} value={ops.registrations.total} hint={tn(ops.registrations.cancelled, '{n} cancelada', '{n} canceladas')} onClick={onNavigate && ir('inscricoes')} />
        <OpsTile
          icon={CheckCircle2}
          label={t('Confirmadas')}
          pronto={regQ.isSuccess}
          value={ops.registrations.confirmed}
          hint={ops.registrations.checkedIn > 0 ? t('{checkedIn} com check-in', { checkedIn: ops.registrations.checkedIn }) : null}
          onClick={onNavigate && ir('inscricoes')}
        />
        <OpsTile
          icon={Wallet}
          label={t('Aguardando pgto.')}
          pronto={regQ.isSuccess}
          value={ops.registrations.pendingPayment}
          hint={ops.registrations.paymentDeclared > 0 ? t('{paymentDeclared} declararam ter pago', { paymentDeclared: ops.registrations.paymentDeclared }) : null}
          onClick={onNavigate && (money?.enabled ? ir('financeiro') : ir('inscricoes', 'pagamento'))}
        />
        <OpsTile icon={Hourglass} label={t('Lista de espera')} pronto={regQ.isSuccess} value={ops.registrations.waitlist} onClick={onNavigate && ir('inscricoes', 'espera')} />
        <OpsTile
          icon={ListChecks}
          label={t('Jogos concluídos')}
          pronto={jogQ.isSuccess}
          value={`${ops.matches.done}/${ops.matches.total}`}
          hint={t('{completionPct}% · {inProgress} em andamento', { completionPct: ops.matches.completionPct, inProgress: ops.matches.inProgress })}
          onClick={onNavigate && ir('resultados')}
        />
        <OpsTile icon={CalendarClock} label={t('Sem horário')} pronto={jogQ.isSuccess} value={ops.matches.unscheduled} onClick={onNavigate && ir('sorteio')} />
      </div>

      {money && (
        <V2Surface className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-lg font-bold text-ink">{t('Dinheiro')}</h4>
            {onNavigate && (
              <V2Button size="sm" variant="ghost" onClick={ir('financeiro')}>
                {t('Abrir o financeiro')} <ArrowRight className="h-4 w-4" />
              </V2Button>
            )}
          </div>
          {!money.enabled ? (
            <p className="mt-3 text-sm text-gray-500">{t('A cobrança das inscrições ainda não está ligada.')}</p>
          ) : (
            <>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
                {[
                  [t('Previsto'), money.expected],
                  [t('Recebido'), money.received],
                  [t('A receber'), money.toReceive],
                  [t('Despesas'), money.expense],
                  [t('Saldo previsto'), money.expectedBalance],
                ].map(([rotulo, v]) => (
                  <div key={rotulo} className="rounded-2xl bg-paper p-3">
                    <dt className="text-xs font-semibold text-gray-500">{rotulo}</dt>
                    <dd className={`mt-1 font-display text-lg font-bold ${v < 0 ? 'text-red-700' : 'text-ink'}`}>{reais(v)}</dd>
                  </div>
                ))}
              </dl>
              {money.missingToCover > 0 && (
                <p className="mt-3 text-sm font-medium text-amber-800">
                  {tn(money.missingToCover, 'Falta cerca de {n} inscrição no valor médio para cobrir as despesas.', 'Faltam cerca de {n} inscrições no valor médio para cobrir as despesas.')}
                </p>
              )}
              {porModalidade?.rows.length > 0 && <ModalityResults res={porModalidade} />}
            </>
          )}
        </V2Surface>
      )}

      <V2Surface className="p-5 sm:p-6">
        <h4 className="font-display text-lg font-bold text-ink">{t('Por modalidade')}</h4>
        {ops.perModality.length === 0 ? (
          modQ.isError ? (
            <V2ErrorState
              inline
              className="mt-3"
              title={t('Não foi possível carregar as modalidades')}
              description={t('Elas continuam lá — a conexão é que falhou.')}
              onRetry={modQ.refetch}
            />
          ) : modQ.isSuccess && <p className="mt-3 text-sm text-gray-500">{t('Nenhuma modalidade cadastrada ainda.')}</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {ops.perModality.map((entry) => (
              <li key={entry.id} className="rounded-2xl border border-gray-100 bg-paper p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-ink">{entry.name}</span>
                  <span className="text-xs font-medium text-gray-500">
                    {tn(entry.registrations.confirmed, '{n} confirmada', '{n} confirmadas')}
                    {entry.registrations.pendingPayment > 0 ? t('· {pendingPayment} aguardando pgto.', { pendingPayment: entry.registrations.pendingPayment }) : ''}
                    {entry.registrations.waitlist > 0 ? t('· {waitlist} em espera', { waitlist: entry.registrations.waitlist }) : ''}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-3">
                  <div className="flex-1">
                    <ProgressBar pct={entry.matches.completionPct} />
                  </div>
                  <span className="shrink-0 text-xs font-bold text-gray-500">
                    {entry.matches.total === 0 ? t('sem sorteio') : t('{done}/{total} jogos', { done: entry.matches.done, total: entry.matches.total })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
        {onNavigate && (
          <V2Button size="sm" variant="ghost" className="mt-4" onClick={ir('modalidades')}>
            {t('Abrir as modalidades')} <ArrowRight className="h-4 w-4" />
          </V2Button>
        )}
      </V2Surface>

      {!embedded && (
        <div className="flex flex-wrap gap-2" aria-label={t('Atalhos')}>
          <V2Button asChild size="sm" variant="ghost">
            <Link to={`/torneios/${tournament.id}`}><ExternalLink className="h-4 w-4" /> {t('Página pública')}</Link>
          </V2Button>
          <V2Button asChild size="sm" variant="ghost">
            <a href={`/torneios/${tournament.id}/telao`} target="_blank" rel="noopener noreferrer"><MonitorPlay className="h-4 w-4" /> {t('Telão')}</a>
          </V2Button>
          <V2Button asChild size="sm" variant="ghost">
            <a href={`/torneios/${tournament.id}/imprimir`} target="_blank" rel="noopener noreferrer"><Printer className="h-4 w-4" /> {t('Imprimir')}</a>
          </V2Button>
        </div>
      )}
    </div>
  );
}
