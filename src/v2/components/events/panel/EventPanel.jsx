/**
 * PAINEL do evento (docs/65 §4.4): a primeira aba de "Gerir evento" para quem
 * organiza. Um cartão por ferramenta ligada, com os números dela e o atalho
 * para a aba; nada aqui é conta nova — cada cartão lê o MESMO que a aba lê.
 *
 * Quem organiza escolhe os cartões e a ordem, para o evento (`panel_set`,
 * gravado no servidor); cada pessoa ainda esconde um cartão só para si, no
 * navegador (zero banco). Cartão escondido não é montado, então não consulta.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowDown, ArrowUp, CalendarDays, CheckCircle2, CircleAlert, ClipboardCheck, EyeOff, Handshake, ListChecks, Settings2, Trophy, UserCheck, Users, UsersRound, Wallet } from 'lucide-react';
import { fmtData, t, tk } from '@/core/i18n';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { readViewPreference, writeViewPreference } from '@/core/lib/viewPreference';
import { useEventInvites } from '@/modules/clubs/hooks/useClubs';
import { usePersonEventPeople } from '@/modules/events/hooks/usePersonEvents';
import { useEventOps, useEventOpsAction } from '@/modules/events/hooks/useEventManage';
import { useEventTeam } from '@/modules/events/hooks/useEventTeam';
import { useEventFinance } from '@/modules/events/hooks/useEventFinance';
import { useEventPartners } from '@/modules/events/hooks/useEventPartners';
import { checkinSummary } from '@/modules/events/domain/ops';
import {
  PANEL_CARD_META, closingReport, eventEnded, nextActivity, panelCards, panelChoices, parseHidden, responseCounts, taskCounts,
} from '@/modules/events/domain/eventPanel';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { V2Button, V2ErrorState, V2Skeleton, V2Surface, V2Toggle } from '@/v2/ui/primitives';

const ICONES = { participantes: Users, presenca: UserCheck, tarefas: ListChecks, equipe: UsersRound, financeiro: Wallet, parceiros: Handshake, programacao: CalendarDays, competicoes: Trophy };

const hojeISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function EventPanel({ alvo, event, abas = [], onGo, financeOn = false }) {
  const { user } = useAuth();
  const ops = useEventOps(alvo.id, { kind: alvo.kind });
  const prefId = `evento:${alvo.kind}_${alvo.id}:painel:ocultos`;
  const [ocultos, setOcultos] = useState(() => parseHidden(readViewPreference(user?.uid, prefId)));
  const [editando, setEditando] = useState(false);
  const financeLigado = financeOn && event.finance_on === true;

  const guardarOcultos = (lista) => {
    setOcultos(lista);
    writeViewPreference(user?.uid, prefId, lista.length ? JSON.stringify(lista) : null);
  };

  if (ops.isLoading) return <V2Skeleton className="h-48 rounded-4xl" />;
  if (ops.isError) {
    return <V2ErrorState inline title={t('Não foi possível abrir o painel')} description={t('A conexão falhou. O evento continua lá.')} onRetry={() => ops.refetch()} />;
  }
  const { shown, hidden } = panelCards(ops.data?.panel, abas, { financeOn: financeLigado, hidden: ocultos });

  return (
    <div className="space-y-4" data-dica="evento-painel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-gray-500">{t('O evento num relance. Toque num cartão para abrir a aba dele.')}</p>
        <V2Button type="button" size="sm" variant="ghost" onClick={() => setEditando((v) => !v)} aria-expanded={editando}>
          <Settings2 className="h-4 w-4" aria-hidden="true" /> {t('Personalizar')}
        </V2Button>
      </div>
      {editando && (
        <Personalizar
          alvo={alvo}
          saved={ops.data?.panel}
          abas={abas}
          financeOn={financeLigado}
          onDone={() => setEditando(false)}
        />
      )}
      {shown.length === 0 && !editando ? (
        <V2Surface><p className="text-sm text-gray-500">{t('O painel está sem cartões. Use "Personalizar" para escolher o que aparece aqui.')}</p></V2Surface>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {shown.map((id) => (
            <li key={id}>
              <Cartao id={id} onGo={onGo} onHide={() => guardarOcultos([...ocultos, id])}>
                <Conteudo id={id} alvo={alvo} event={event} ops={ops.data} />
              </Cartao>
            </li>
          ))}
        </ul>
      )}
      {hidden.length > 0 && (
        <button type="button" className="text-sm font-semibold text-gray-500 underline-offset-2 hover:text-ink hover:underline" onClick={() => guardarOcultos([])}>
          {hidden.length === 1 ? t('Mostrar o cartão que você escondeu') : t('Mostrar os {n} cartões que você escondeu', { n: hidden.length })}
        </button>
      )}
      <Fechamento alvo={alvo} event={event} abas={abas} financeOn={financeLigado} checkins={ops.data?.checkins || {}} onGo={onGo} />
    </div>
  );
}

/**
 * FECHAMENTO do evento (docs/65 §7.2): depois do evento, o que ficou em
 * aberto e o saldo, com o atalho para a aba que resolve. Fechado até a pessoa
 * abrir (o evento de pessoa que já passou abre sozinho); só então consulta.
 */
function Fechamento({ alvo, event, abas, financeOn, checkins, onGo }) {
  const passou = eventEnded(event);
  const [aberto, setAberto] = useState(passou);
  const fontes = [
    abas.includes('tarefas') && 'tarefas',
    financeOn && abas.includes('financeiro') && 'financeiro',
    abas.includes('parceiros') && 'parceiros',
  ].filter(Boolean);
  return (
    <V2Surface className="space-y-3" data-dica="evento-fechamento">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-base font-bold text-ink">
          <ClipboardCheck className="h-4 w-4 text-gray-500" aria-hidden="true" /> {t('Fechamento do evento')}
        </h3>
        <V2Button type="button" size="sm" variant="ghost" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
          {aberto ? t('Esconder') : t('Ver o fechamento')}
        </V2Button>
      </div>
      <p className="text-sm text-gray-500">
        {passou ? t('O evento já passou. Veja o que ainda falta para encerrar.') : t('Depois do evento, confira aqui o que ficou em aberto antes de encerrar.')}
      </p>
      {aberto && <FechamentoCorpo alvo={alvo} abas={abas} fontes={fontes} checkins={checkins} onGo={onGo} />}
    </V2Surface>
  );
}

const ROTULO_FONTE = { tarefas: tk('Tarefas'), financeiro: tk('Financeiro'), parceiros: tk('Parceiros') };

function FechamentoCorpo({ alvo, abas, fontes, checkins, onGo }) {
  const team = useEventTeam(alvo, { enabled: fontes.includes('tarefas') });
  const finance = useEventFinance(alvo, { enabled: fontes.includes('financeiro') });
  const partners = useEventPartners(alvo, { enabled: fontes.includes('parceiros') });
  const qs = [fontes.includes('tarefas') && team, fontes.includes('financeiro') && finance, fontes.includes('parceiros') && partners].filter(Boolean);
  if (qs.some((q) => q.isLoading)) return <V2Skeleton lines={3} />;
  const r = closingReport({ team: team.data, finance: finance.data, partners: partners.data, today: hojeISO() }, fontes);
  return (
    <div className="space-y-3">
      {abas.includes('participantes') && <FechamentoPresenca alvo={alvo} checkins={checkins} presenca={abas.includes('presenca')} />}
      {r.saldo && (
        <div className="grid grid-cols-3 gap-2">
          <Numero valor={formatBrlCents(r.saldo.entrou)} rotulo={t('entrou')} />
          <Numero valor={formatBrlCents(r.saldo.saiu)} rotulo={t('saiu')} />
          <Numero valor={formatBrlCents(r.saldo.saldo)} rotulo={t('saldo')} tom={r.saldo.saldo < 0 ? 'alerta' : undefined} />
        </div>
      )}
      {r.itens.length > 0 && (
        <ul className="divide-y divide-gray-100">
          {r.itens.map((i) => (
            <li key={i.id} className="flex items-center gap-2 py-2 text-sm">
              {i.ok
                ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700" aria-hidden="true" />
                : <CircleAlert className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />}
              <span className="min-w-0 flex-1">{textoDoItem(i)}</span>
              {!i.ok && <V2Button type="button" size="sm" variant="subtle" onClick={() => onGo?.(i.aba)}>{t('Resolver')}</V2Button>}
            </li>
          ))}
        </ul>
      )}
      {r.itens.length > 0 && r.pendentes === 0 && r.faltam.length === 0 && (
        <p className="text-sm font-semibold text-green-700">{t('Tudo certo: nada ficou em aberto.')}</p>
      )}
      {r.faltam.length > 0 && (
        <V2ErrorState
          inline
          title={t('Não deu para conferir: {partes}', { partes: r.faltam.map((f) => t(ROTULO_FONTE[f])).join(', ') })}
          description={t('O que aparece acima está certo; falta só esta parte.')}
          onRetry={() => qs.forEach((q) => q.isError && q.refetch())}
        />
      )}
    </div>
  );
}

function FechamentoPresenca({ alvo, checkins, presenca }) {
  const q = useRespostas(alvo);
  const c = responseCounts(q.data || []);
  const p = checkinSummary(q.data || [], checkins);
  return (
    <Estado q={q}>
      <div className="grid grid-cols-3 gap-2">
        <Numero valor={c.going} rotulo={t('confirmaram')} />
        {presenca && <Numero valor={`${p.arrived}/${p.people}`} rotulo={t('chegaram')} />}
        <Numero valor={c.invited} rotulo={t('sem resposta')} />
      </div>
    </Estado>
  );
}

function textoDoItem(i) {
  switch (i.id) {
    case 'tarefas':
      if (i.ok) return i.total ? t('Todas as tarefas feitas') : t('Nenhuma tarefa no quadro');
      return i.n === 1 ? t('1 tarefa ainda aberta') : t('{n} tarefas ainda abertas', { n: i.n });
    case 'pagamentos':
      if (i.ok) return t('Nenhum pagamento a receber');
      return i.n > 0
        ? t('{valor} a receber das participações ({n} atrasados)', { valor: formatBrlCents(i.cents), n: i.n })
        : t('{valor} a receber das participações', { valor: formatBrlCents(i.cents) });
    case 'devolucoes':
      return t('{valor} a devolver a quem pagou a mais ou cancelou', { valor: formatBrlCents(i.cents) });
    case 'contas':
      return i.ok
        ? t('Contas fechadas em {data}', { data: fmtData(i.ms, { day: '2-digit', month: 'short', year: 'numeric' }) })
        : t('Contas ainda abertas: feche na Prestação de contas');
    case 'contrapartidas':
      if (i.ok) return t('Contrapartidas dos parceiros entregues');
      return i.n === 1 ? t('1 contrapartida a entregar') : t('{n} contrapartidas a entregar', { n: i.n });
    case 'parcelas':
      if (i.ok) return t('Nada a receber nem a pagar de parceiros');
      return t('Parceiros: {receber} a receber e {pagar} a pagar', { receber: formatBrlCents(i.receber), pagar: formatBrlCents(i.pagar) });
    default:
      return '';
  }
}

function Cartao({ id, onGo, onHide, children }) {
  const Icon = ICONES[id];
  const meta = PANEL_CARD_META[id];
  return (
    <V2Surface className="flex h-full flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
          <Icon className="h-4 w-4 text-gray-500" aria-hidden="true" /> {t(meta.label)}
        </h3>
        {onHide && <button type="button" onClick={onHide} className="rounded-full p-2 text-gray-500 hover:bg-gray-100 hover:text-ink" aria-label={t('Esconder "{cartao}" só para mim', { cartao: t(meta.label) })} title={t('Esconder só para mim')}>
          <EyeOff className="h-4 w-4" aria-hidden="true" />
        </button>}
      </div>
      <div className="flex-1">{children}</div>
      <V2Button type="button" size="sm" variant="subtle" onClick={() => onGo?.(meta.aba)}>{t('Abrir')}</V2Button>
    </V2Surface>
  );
}

/**
 * Os cartões das ferramentas no PAINEL DO TORNEIO (docs/65 §10): tarefas,
 * equipe e parceiros, os mesmos do evento, sem personalizar.
 */
export function EventToolSummary({ alvo, ids = ['tarefas', 'equipe', 'parceiros'], onGo }) {
  return (
    <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {ids.map((id) => (
        <li key={id}>
          <Cartao id={id} onGo={onGo}>
            <Conteudo id={id} alvo={alvo} event={{}} ops={null} />
          </Cartao>
        </li>
      ))}
    </ul>
  );
}

function Numero({ valor, rotulo, tom }) {
  return (
    <div>
      <p className={`font-display text-2xl font-black ${tom === 'alerta' ? 'text-red-700' : 'text-ink'}`}>{valor}</p>
      <p className="text-xs text-gray-500">{rotulo}</p>
    </div>
  );
}

function Estado({ q, children }) {
  if (q.isLoading) return <V2Skeleton lines={2} />;
  if (q.isError) return <V2ErrorState inline title={t('Não carregou')} description={t('Tente de novo.')} onRetry={() => q.refetch()} />;
  return children;
}

function Conteudo({ id, alvo, event, ops }) {
  switch (id) {
    case 'participantes':
    case 'presenca':
      return <Respostas alvo={alvo} presenca={id === 'presenca'} checkins={ops?.checkins || {}} />;
    case 'tarefas':
    case 'equipe':
      return <Equipe alvo={alvo} tarefas={id === 'tarefas'} />;
    case 'financeiro':
      return <Financeiro alvo={alvo} />;
    case 'parceiros':
      return <Parceiros alvo={alvo} />;
    case 'programacao':
      return <Programacao event={event} />;
    case 'competicoes':
      return <Competicoes event={event} />;
    default:
      return null;
  }
}

/** As respostas no formato do evento de clube (o de pessoa vem da lista do evento). */
function useRespostas(alvo) {
  const pessoa = alvo.kind === 'person_event';
  const club = useEventInvites(pessoa ? null : alvo.id);
  const pe = usePersonEventPeople(alvo.id, { enabled: pessoa });
  const data = useMemo(
    () => (pessoa ? pe.data?.map((p) => ({ user_id: p.uid, status: p.status })) : club.data),
    [pessoa, pe.data, club.data],
  );
  return { ...(pessoa ? pe : club), data };
}

function Respostas({ alvo, presenca, checkins }) {
  const q = useRespostas(alvo);
  return (
    <Estado q={q}>
      {presenca ? <Presenca lista={q.data || []} checkins={checkins} /> : <Contagem lista={q.data || []} pessoa={alvo.kind === 'person_event'} />}
    </Estado>
  );
}

function Contagem({ lista, pessoa }) {
  const c = responseCounts(lista);
  return (
    <div className="grid grid-cols-3 gap-2">
      <Numero valor={c.going} rotulo={t('vão')} />
      {!pessoa && <Numero valor={c.maybe} rotulo={t('talvez')} />}
      <Numero valor={c.invited} rotulo={t('sem resposta')} />
      {!pessoa && c.waitlist > 0 && <Numero valor={c.waitlist} rotulo={t('na espera')} />}
      {pessoa && <Numero valor={c.not_going} rotulo={t('não vão')} />}
    </div>
  );
}

function Presenca({ lista, checkins }) {
  const r = checkinSummary(lista, checkins);
  return (
    <div className="grid grid-cols-2 gap-2">
      <Numero valor={`${r.arrived}/${r.people}`} rotulo={t('chegaram')} />
      <Numero valor={r.seats} rotulo={t('lugares confirmados')} />
    </div>
  );
}

function Equipe({ alvo, tarefas }) {
  const q = useEventTeam(alvo);
  return (
    <Estado q={q}>
      {tarefas ? <Tarefas d={q.data} /> : <Pessoas d={q.data} />}
    </Estado>
  );
}

function Tarefas({ d }) {
  const c = taskCounts(d?.tasks || [], d?.board?.done_col, hojeISO());
  return (
    <div className="grid grid-cols-2 gap-2">
      <Numero valor={c.open} rotulo={t('abertas')} />
      <Numero valor={c.late} rotulo={t('atrasadas')} tom={c.late ? 'alerta' : undefined} />
      <Numero valor={c.unassigned} rotulo={t('sem responsável')} />
      <Numero valor={c.done} rotulo={t('feitas')} />
    </div>
  );
}

function Pessoas({ d }) {
  const team = d?.team || [];
  const ativos = team.filter((m) => m.status === 'active').length;
  return (
    <div className="grid grid-cols-2 gap-2">
      <Numero valor={ativos} rotulo={t('na equipe')} />
      <Numero valor={team.length - ativos} rotulo={t('convites sem resposta')} />
    </div>
  );
}

function Financeiro({ alvo }) {
  const q = useEventFinance(alvo);
  const s = q.data?.summary || {};
  return (
    <Estado q={q}>
      <div className="grid grid-cols-2 gap-2">
        <Numero valor={formatBrlCents(s.received_cents || 0)} rotulo={t('recebido')} />
        <Numero valor={formatBrlCents(s.to_receive_cents || 0)} rotulo={t('a receber')} />
        {s.overdue > 0 && <Numero valor={s.overdue} rotulo={t('pagamentos atrasados')} tom="alerta" />}
      </div>
    </Estado>
  );
}

function Parceiros({ alvo }) {
  const q = useEventPartners(alvo);
  const s = q.data?.summary || {};
  const fechados = (s.by_status?.closed || 0) + (s.by_status?.delivered || 0) + (s.by_status?.finished || 0);
  return (
    <Estado q={q}>
      <div className="grid grid-cols-2 gap-2">
        <Numero valor={s.count || 0} rotulo={t('parceiros')} />
        <Numero valor={fechados} rotulo={t('com acordo fechado')} />
        {s.to_receive_cents > 0 && <Numero valor={formatBrlCents(s.to_receive_cents)} rotulo={t('a receber de parceiros')} />}
        {s.to_pay_cents > 0 && <Numero valor={formatBrlCents(s.to_pay_cents)} rotulo={t('a pagar a parceiros')} />}
        {s.overdue_installments > 0 && <Numero valor={s.overdue_installments} rotulo={t('parcelas atrasadas')} tom="alerta" />}
        {s.late_counterparts > 0 && <Numero valor={s.late_counterparts} rotulo={t('contrapartidas atrasadas')} tom="alerta" />}
      </div>
    </Estado>
  );
}

function Programacao({ event }) {
  const lista = Array.isArray(event.schedule) ? event.schedule : [];
  const proxima = nextActivity(lista);
  return (
    <div className="space-y-1">
      <Numero valor={lista.length} rotulo={t('atividades na programação')} />
      {proxima && (
        <p className="text-sm text-gray-600">
          {t('Próxima: {atividade}, {quando}', { atividade: proxima.title, quando: fmtData(proxima.starts_ms, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) })}
        </p>
      )}
    </div>
  );
}

function Competicoes({ event }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Numero valor={event.tournament_id ? t('Sim') : t('Não')} rotulo={t('torneio no evento')} />
      <Numero valor={event.game_day_count || 0} rotulo={t('dias de jogo')} />
    </div>
  );
}

/** Quem organiza escolhe os cartões do evento e a ordem (vale para toda a organização). */
function Personalizar({ alvo, saved, abas, financeOn, onDone }) {
  const acao = useEventOpsAction(alvo.id, { kind: alvo.kind });
  const [itens, setItens] = useState(() => panelChoices(saved, abas, { financeOn }));
  const mover = (i, d) => setItens((l) => {
    const n = [...l];
    [n[i], n[i + d]] = [n[i + d], n[i]];
    return n;
  });
  const salvar = (panel) => acao.mutate({ action: 'panel_set', panel }, {
    onSuccess: () => { toast.success(t('Painel salvo para toda a organização.')); onDone(); },
    onError: (e) => toast.error(e?.message || t('Não foi possível salvar.')),
  });
  return (
    <V2Surface className="space-y-3">
      <h3 className="text-base font-bold text-ink">{t('Cartões do painel')}</h3>
      <p className="text-xs text-gray-500">{t('Vale para toda a organização deste evento. Cada pessoa ainda pode esconder um cartão só para si.')}</p>
      <ul className="divide-y divide-gray-100">
        {itens.map((c, i) => (
          <li key={c.id} className="flex items-center gap-2 py-2">
            <div className="min-w-0 flex-1">
              <V2Toggle
                id={`painel-${c.id}`}
                checked={c.on}
                onChange={(on) => setItens((l) => l.map((x) => (x.id === c.id ? { ...x, on } : x)))}
                label={t(PANEL_CARD_META[c.id].label)}
              />
            </div>
            <span className="flex gap-1">
              <V2Button type="button" size="sm" variant="ghost" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={t('Subir {cartao}', { cartao: t(PANEL_CARD_META[c.id].label) })}><ArrowUp className="h-4 w-4" aria-hidden="true" /></V2Button>
              <V2Button type="button" size="sm" variant="ghost" disabled={i === itens.length - 1} onClick={() => mover(i, 1)} aria-label={t('Descer {cartao}', { cartao: t(PANEL_CARD_META[c.id].label) })}><ArrowDown className="h-4 w-4" aria-hidden="true" /></V2Button>
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <V2Button type="button" variant="ghost" disabled={acao.isPending} onClick={() => salvar(null)}>{t('Voltar ao padrão')}</V2Button>
        <V2Button type="button" variant="ghost" onClick={onDone}>{t('Cancelar')}</V2Button>
        <V2Button type="button" disabled={acao.isPending} onClick={() => salvar(itens.filter((x) => x.on).map((x) => x.id))}>{t('Salvar')}</V2Button>
      </div>
    </V2Surface>
  );
}
