/**
 * O cartão GRUPOS do Play (flag `play_groups`).
 *
 * Fica acima de Participantes no organizador do Play e é montado pelo
 * `GameDayModule` nas três origens (atleta, arena, clube) — por isso a arena e o
 * clube recebem os grupos sem ninguém lembrar de montá-lo lá.
 *
 * Três estados:
 *  1. **Sem grupos** — um convite com três atalhos (por nível, por tipo de dupla,
 *     em branco). Quem só OPERA o dia (administrador nomeado) não vê nada: não há
 *     o que operar até alguém criar os grupos.
 *  2. **Com grupos** — a política entre eles, uma linha por grupo dizendo
 *     QUEM é, COMO joga e POR QUE joga ou não, a fila de quem está sem grupo e os
 *     avisos de configuração.
 *  3. **Editando / distribuindo** — inline, no próprio cartão. Sem modal.
 *
 * Quem pode o quê segue o resto do dia de jogo: configurar os grupos (criar,
 * editar, pausar, ordenar, remover) é de quem CONFIGURA o dia; mover gente entre
 * eles e distribuir por nível é de quem CONDUZ as partidas.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Info, LayoutGrid, Pencil, PauseCircle, PlayCircle,
  Plus, Sparkles, Trash2, UsersRound, Users, Wand2,
} from 'lucide-react';

import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { V2Button } from '@/v2/ui/primitives';
import V2CollapsibleCard from '@/v2/ui/V2CollapsibleCard';
import { cn } from '@/core/lib/utils';
import { GAME_DAY_SECTION } from '@/v2/components/games/gameDaySections';
import {
  GROUP_POLICY, GROUP_POLICY_HINTS, GROUP_POLICY_LABELS, PLAY_GROUP_COLORS, PLAY_GROUP_LIMITS,
  PLAY_GROUP_TEMPLATES, buildTemplateGroups, describeGroupRules, groupsConfigWarnings, newGroupId,
  normalizePlayGroup,
} from '@/modules/games/domain/playGroups';
import { explainGroups } from '@/modules/games/domain/playGroupsDraw';
import { dayLevelScale } from '@/modules/games/domain/dayLevels';
import { useAssignPlayGroups, useSetPlayGroups } from '@/modules/games/hooks/usePlayGroupMutations';
import { PlayGroupBadge, NoGroupBadge } from './PlayGroupBadge';
import GroupEditor from './GroupEditor';
import DistributePanel from './DistributePanel';
import { fmtLista, t, tn } from '@/core/i18n';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { rosterGroupAssignments, suggestRosterGroups } from '@/modules/planner/domain/rosterGroups';

const NOVO = '__novo__';

/** O ícone e a cor da frase de status de cada grupo. */
const STATUS = {
  ready: { Icone: CheckCircle2, classe: 'text-green-700' },
  short: { Icone: Users, classe: 'text-amber-700' },
  blocked: { Icone: AlertTriangle, classe: 'text-amber-700' },
  no_court: { Icone: LayoutGrid, classe: 'text-amber-700' },
  paused: { Icone: PauseCircle, classe: 'text-gray-500' },
  empty: { Icone: Info, classe: 'text-gray-500' },
  idle: { Icone: Info, classe: 'text-gray-500' },
};

function contagem(ex) {
  const partes = [tn(ex.total, '{n} pessoa', '{n} pessoas')];
  if (ex.waiting > 0) partes.push(t('{n} aguardando', { n: ex.waiting }));
  if (ex.inCourt > 0) partes.push(t('{n} em quadra', { n: ex.inCourt }));
  if (ex.pausados > 0) partes.push(tn(ex.pausados, '{n} pausado', '{n} pausados'));
  return partes.join(' · ');
}

function BotaoIcone({ label, onClick, disabled, children, className }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        'inline-flex h-8 w-8 items-center justify-center rounded-full text-gray-500 transition-colors',
        'hover:bg-gray-100 hover:text-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-acid/40 disabled:opacity-40',
        className,
      )}
    >
      {children}
    </button>
  );
}

function StatusLinha({ ex }) {
  const st = STATUS[ex.status] || STATUS.idle;
  return (
    <p className={cn('mt-2 flex items-start gap-1.5 text-xs leading-5', st.classe)}>
      <st.Icone aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{ex.reason}</span>
    </p>
  );
}

function Chips({ group, scale }) {
  const chips = describeGroupRules(group, scale);
  if (chips.length === 0) return null;
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5">
      {chips.map((c) => (
        <li key={c.key} className="rounded-full bg-gray-100 px-2 py-0.5 text-2xs font-medium text-gray-600">
          {c.label}
        </li>
      ))}
    </ul>
  );
}

function LinhaDoGrupo({
  group, ex, indice, total, politica, podeConfigurar, salvando, onEditar, onPausar, onMover, onRemover, scale,
}) {
  return (
    <li className={cn('rounded-lg border border-gray-100 bg-white p-3', group.paused && 'opacity-80')}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {politica !== GROUP_POLICY.QUEUE && (
          <span
            className="w-5 text-xs font-bold tabular-nums text-gray-500"
            title={politica === GROUP_POLICY.PRIORITY ? t('Posição na prioridade') : t('Posição no revezamento')}
          >
            {indice + 1}º
          </span>
        )}
        <PlayGroupBadge name={group.name} color={group.color} />
        <span className="min-w-0 flex-1 text-xs tabular-nums text-gray-500">{ex ? contagem(ex) : ''}</span>
        {podeConfigurar && (
          <div className="flex items-center">
            {total > 1 && (
              <>
                <BotaoIcone label={t('Subir {nome} na lista', { nome: group.name })} onClick={() => onMover(-1)} disabled={salvando || indice === 0}>
                  <ArrowUp aria-hidden="true" className="h-4 w-4" />
                </BotaoIcone>
                <BotaoIcone label={t('Descer {nome} na lista', { nome: group.name })} onClick={() => onMover(1)} disabled={salvando || indice === total - 1}>
                  <ArrowDown aria-hidden="true" className="h-4 w-4" />
                </BotaoIcone>
              </>
            )}
            <BotaoIcone
              label={group.paused ? t('Retomar o grupo {nome}', { nome: group.name }) : t('Pausar o grupo {nome}', { nome: group.name })}
              onClick={onPausar}
              disabled={salvando}
            >
              {group.paused
                ? <PlayCircle aria-hidden="true" className="h-4 w-4" />
                : <PauseCircle aria-hidden="true" className="h-4 w-4" />}
            </BotaoIcone>
            <BotaoIcone label={t('Editar o grupo {nome}', { nome: group.name })} onClick={onEditar} disabled={salvando}>
              <Pencil aria-hidden="true" className="h-4 w-4" />
            </BotaoIcone>
            <BotaoIcone label={t('Remover o grupo {nome}', { nome: group.name })} onClick={onRemover} disabled={salvando} className="hover:text-red-600">
              <Trash2 aria-hidden="true" className="h-4 w-4" />
            </BotaoIcone>
          </div>
        )}
      </div>
      <Chips group={group} scale={scale} />
      {ex && <StatusLinha ex={ex} />}
    </li>
  );
}

/**
 * "Sugestão para a turma de hoje" (docs/61 §14, flag `format_planner`): os
 * grupos por nível de QUEM VEIO, com as quadras já repartidas. Só aparece com
 * gente suficiente para dois grupos (`suggestRosterGroups` devolve `null`).
 */
function SugestaoDaTurma({ sugestao, salvando, onUsar }) {
  return (
    <div className="space-y-3 rounded-lg border border-gray-100 bg-gray-50 p-3" data-dica="dia-sugerir-organizacao">
      <div>
        <p className="flex items-center gap-1.5 text-sm font-bold text-ink">
          <Sparkles className="h-4 w-4" aria-hidden="true" /> {t('Sugestão para a turma de hoje')}
        </p>
        <p className="mt-1 text-xs leading-5 text-gray-500">
          {t('Grupos pelo nível de quem está no dia, com as quadras repartidas pelo tamanho de cada um. Cada pessoa já entra no seu grupo.')}
        </p>
      </div>
      <ul className="space-y-1">
        {sugestao.groups.map((g, i) => (
          <li key={g.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-ink">{g.name}</span>
            <span className="text-gray-500">
              {tn(sugestao.sizes[i], '{n} pessoa', '{n} pessoas')} · {tn(g.courts.length, '{n} quadra', '{n} quadras')} ({fmtLista(g.courts.map(String))})
            </span>
          </li>
        ))}
      </ul>
      {sugestao.unknown > 0 && (
        <p className="text-xs leading-5 text-gray-500">
          {tn(sugestao.unknown, '{n} pessoa sem nível conhecido entra no grupo do meio.', '{n} pessoas sem nível conhecido entram no grupo do meio.')}
        </p>
      )}
      <V2Button type="button" size="sm" onClick={onUsar} disabled={salvando}>
        {t('Usar esta sugestão')}
      </V2Button>
    </div>
  );
}

function Convite({ podeConfigurar, salvando, onModelo, onZero, sugestao = null, onSugestao, scale }) {
  if (!podeConfigurar) return null;
  // O modelo "Por nível" traz as faixas da régua do pickleball: num dia de
  // outro esporte ele não é oferecido (as faixas são escolhidas no grupo).
  const modelos = PLAY_GROUP_TEMPLATES.filter((m) => !(scale?.sport && m.id === 'by_level'));
  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-base font-bold text-ink">{t('Divida o Play em grupos')}</h4>
        <p className="mt-1 text-sm leading-6 text-gray-600">
          {t('Cada grupo tem a sua fila e joga entre si — por nível, por tipo de dupla ou só uma turma. As quadras, a ordem e as regras de cada um você ajusta depois.')}
        </p>
      </div>
      {sugestao && <SugestaoDaTurma sugestao={sugestao} salvando={salvando} onUsar={onSugestao} />}
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100 bg-white">
        {modelos.map((modelo) => (
          <li key={modelo.id} className="flex flex-wrap items-center gap-3 p-3">
            <div className="min-w-[12rem] flex-1">
              <p className="text-sm font-semibold text-ink">{t(modelo.label)}</p>
              <p className="text-xs leading-5 text-gray-500">{t(modelo.description)}</p>
            </div>
            <V2Button size="sm" variant="ghost" onClick={() => onModelo(modelo.id)} disabled={salvando}>
              {t('Usar este')}
            </V2Button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-gray-500">
        {t('Prefere montar do zero?')}{' '}
        <button type="button" onClick={onZero} className="font-semibold text-ink underline underline-offset-2">
          {t('Criar um grupo')}
        </button>
        .
      </p>
    </div>
  );
}

function Politica({ valor, podeConfigurar, salvando, onChange }) {
  if (!podeConfigurar) {
    return (
      <p className="text-xs leading-5 text-gray-500">
        <strong className="font-semibold text-ink">{t(GROUP_POLICY_LABELS[valor])}.</strong> {t(GROUP_POLICY_HINTS[valor])}
      </p>
    );
  }
  return (
    <div role="radiogroup" aria-label={t('Quando mais de um grupo quer a quadra')} className="space-y-2">
      <p className="text-sm font-bold text-ink">{t('Quando mais de um grupo quer a quadra')}</p>
      {Object.values(GROUP_POLICY).map((p) => (
        <label key={p} className="flex cursor-pointer items-start gap-2.5">
          <input
            type="radio"
            name="politica-grupos"
            checked={valor === p}
            disabled={salvando}
            onChange={() => onChange(p)}
            className="mt-1 h-4 w-4 accent-[#0B0F19]"
          />
          <span>
            <span className="text-sm font-semibold text-ink">{t(GROUP_POLICY_LABELS[p])}</span>
            <span className="block text-xs leading-5 text-gray-500">{t(GROUP_POLICY_HINTS[p])}</span>
          </span>
        </label>
      ))}
    </div>
  );
}

/**
 * @param {{
 *   gameDay: object, participants: Array, view: object, grupos: object,
 *   podeConfigurar: boolean, canManage: boolean, courts: number,
 *   slots?: number, freeCourts?: number[],
 * }} props
 *   `grupos` é o que `usePlayGroupsContext` devolve; `participants` já vêm com
 *   o nível resolvido.
 */
export default function PlayGroupsCard({
  gameDay, participants, view, grupos, podeConfigurar, canManage, courts, slots = 4, freeCourts = null,
}) {
  const setGroups = useSetPlayGroups(gameDay.id);
  const assign = useAssignPlayGroups(gameDay.id);
  // A escala de nível é a do ESPORTE do dia (docs/62 §5D).
  const escala = useMemo(() => dayLevelScale(gameDay), [gameDay]);
  const [editando, setEditando] = useState(null); // id do grupo | NOVO
  const [distribuindo, setDistribuindo] = useState(false);
  const [removendo, setRemovendo] = useState(null); // grupo

  const { config } = grupos;
  const temGrupos = config.groups.length > 0;
  const salvando = setGroups.isPending;

  const explicacoes = useMemo(
    () => (temGrupos ? explainGroups({ view, config, slots, freeCourts }) : []),
    [temGrupos, view, config, slots, freeCourts],
  );
  const exDe = (id) => explicacoes.find((e) => e.id === id) || null;
  const avisos = useMemo(
    () => groupsConfigWarnings(config, { courts, participants, scale: escala }),
    [config, courts, participants, escala],
  );
  const sugerirOn = useFeatureFlag(FEATURE_FLAG.FORMAT_PLANNER);
  const sugestao = useMemo(
    // Só no pickleball: a sugestão corta a régua 2.0–8.0 e dá nome aos grupos por ela.
    () => (sugerirOn && podeConfigurar && !temGrupos && !escala.sport ? suggestRosterGroups({ participants, courts }) : null),
    [sugerirOn, podeConfigurar, temGrupos, participants, courts, escala],
  );

  if (!grupos.configuravel) return null;
  if (!podeConfigurar && !temGrupos) return null;

  const salvar = async (groups, politica = config.policy, sucesso = null) => {
    try {
      await setGroups.mutateAsync({ groups, policy: politica });
      if (sucesso) toast.success(sucesso);
      return true;
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar os grupos.'));
      return false;
    }
  };

  const salvarGrupo = async (grupo) => {
    const lista = editando === NOVO
      ? [...config.groups, grupo]
      : config.groups.map((g) => (g.id === grupo.id ? grupo : g));
    const ok = await salvar(lista, config.policy, editando === NOVO ? t('Grupo criado.') : t('Grupo salvo.'));
    if (ok) setEditando(null);
  };

  const mover = (indice, delta) => {
    const lista = config.groups.slice();
    const alvo = indice + delta;
    if (alvo < 0 || alvo >= lista.length) return;
    [lista[indice], lista[alvo]] = [lista[alvo], lista[indice]];
    salvar(lista);
  };

  const novoGrupo = () => normalizePlayGroup({
    id: newGroupId(),
    color: PLAY_GROUP_COLORS[config.groups.length % PLAY_GROUP_COLORS.length],
  }, config.groups.length);

  const aplicarDistribuicao = async (assignments) => {
    try {
      const r = await assign.mutateAsync(assignments);
      toast.success(tn(r.updated, '{n} pessoa colocada nos grupos.', '{n} pessoas colocadas nos grupos.'));
      setDistribuindo(false);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível distribuir.'));
    }
  };

  // Grava os grupos e, para quem conduz, já põe cada pessoa no seu — pelos
  // mesmos dois caminhos de "Usar este" e "Distribuir por nível".
  const usarSugestao = async () => {
    const s = sugestao;
    if (!s) return;
    const ok = await salvar(s.groups, config.policy, canManage ? null : t('Grupos criados — ajuste o que precisar.'));
    if (ok && canManage) await aplicarDistribuicao(rosterGroupAssignments(participants, s.groups));
  };

  const confirmarRemocao = async () => {
    const g = removendo;
    setRemovendo(null);
    if (g) await salvar(config.groups.filter((x) => x.id !== g.id), config.policy, t('Grupo {nome} removido.', { nome: g.name }));
  };

  const semGrupo = exDe(null);
  const prontos = explicacoes.filter((e) => e.id !== null && e.status === 'ready').length;
  const noMaximo = config.groups.length >= PLAY_GROUP_LIMITS.MAX_GROUPS;
  const resumo = temGrupos
    ? [
      tn(config.groups.length, '{n} grupo', '{n} grupos'),
      tn(prontos, '{n} pronto', '{n} prontos'),
      semGrupo ? t('{n} sem grupo', { n: semGrupo.total }) : null,
    ].filter(Boolean).join(' · ')
    : t('Nenhum grupo ainda');

  return (
    <V2CollapsibleCard
      icon={UsersRound}
      title={t('Grupos')}
      count={temGrupos ? config.groups.length : null}
      dica="dia-de-jogo-grupos"
      sectionId={GAME_DAY_SECTION.PLAY_GROUPS}
      summary={resumo}
      actions={temGrupos && !editando && (
        <>
          {canManage && (
            <V2Button size="sm" variant="ghost" onClick={() => setDistribuindo((v) => !v)} data-dica="dia-de-jogo-grupos-distribuir">
              <Wand2 className="mr-1.5 h-4 w-4" aria-hidden="true" /> {t('Distribuir por nível')}
            </V2Button>
          )}
          {podeConfigurar && (
            <V2Button size="sm" variant="ghost" onClick={() => setEditando(NOVO)} disabled={noMaximo} data-dica="dia-de-jogo-grupos-novo">
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" /> {t('Novo grupo')}
            </V2Button>
          )}
        </>
      )}
    >
      <div className="space-y-4">
        {distribuindo && canManage && (
          <DistributePanel
            participants={participants}
            config={config}
            applying={assign.isPending}
            onApply={aplicarDistribuicao}
            onCancel={() => setDistribuindo(false)}
          />
        )}

        {!temGrupos && editando !== NOVO && (
          <Convite
            podeConfigurar={podeConfigurar}
            salvando={salvando}
            onModelo={(id) => salvar(buildTemplateGroups(id), config.policy, t('Grupos criados — ajuste o que precisar.'))}
            onZero={() => setEditando(NOVO)}
            sugestao={sugestao}
            onSugestao={usarSugestao}
            scale={escala}
          />
        )}

        {!temGrupos && editando === NOVO && (
          <GroupEditor
            scale={escala}
            isNew
            group={novoGrupo()}
            courts={courts}
            otherNames={[]}
            saving={salvando}
            onSave={salvarGrupo}
            onCancel={() => setEditando(null)}
          />
        )}

        {temGrupos && (
          <>
            {config.groups.length > 1 && (
              <Politica
                valor={config.policy}
                podeConfigurar={podeConfigurar}
                salvando={salvando}
                onChange={(p) => salvar(config.groups, p, t('Política atualizada.'))}
              />
            )}

            <ul className="space-y-2">
              {config.groups.map((g, i) => (editando === g.id ? (
                <li key={g.id} className="rounded-lg border border-gray-200 bg-paper p-4">
                  <GroupEditor
                    scale={escala}
                    group={g}
                    courts={courts}
                    otherNames={config.groups.filter((x) => x.id !== g.id).map((x) => x.name)}
                    saving={salvando}
                    onSave={salvarGrupo}
                    onCancel={() => setEditando(null)}
                  />
                </li>
              ) : (
                <LinhaDoGrupo
                  key={g.id}
                  scale={escala}
                  group={g}
                  ex={exDe(g.id)}
                  indice={i}
                  total={config.groups.length}
                  politica={config.policy}
                  podeConfigurar={podeConfigurar && !editando}
                  salvando={salvando}
                  onEditar={() => setEditando(g.id)}
                  onPausar={() => salvar(
                    config.groups.map((x) => (x.id === g.id ? { ...x, paused: !x.paused } : x)),
                    config.policy,
                    g.paused ? t('Grupo {nome} de volta ao sorteio.', { nome: g.name }) : t('Grupo {nome} em pausa.', { nome: g.name }),
                  )}
                  onMover={(d) => mover(i, d)}
                  onRemover={() => setRemovendo(g)}
                />
              )))}

              {editando === NOVO && (
                <li className="rounded-lg border border-gray-200 bg-paper p-4">
                  <GroupEditor
                    scale={escala}
                    isNew
                    group={novoGrupo()}
                    courts={courts}
                    otherNames={config.groups.map((x) => x.name)}
                    saving={salvando}
                    onSave={salvarGrupo}
                    onCancel={() => setEditando(null)}
                  />
                </li>
              )}

              {semGrupo && (
                <li className="rounded-lg border border-dashed border-gray-200 bg-white p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <NoGroupBadge />
                    <span className="min-w-0 flex-1 text-xs tabular-nums text-gray-500">{contagem(semGrupo)}</span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-gray-500">
                    {t('Jogam entre si, em qualquer quadra livre — e podem completar um grupo que tenha esse ajuste.')}
                    {canManage && ` ${t('Use “Distribuir por nível” para colocá-los nos grupos.')}`}
                  </p>
                </li>
              )}
            </ul>

            {avisos.length > 0 && (
              <ul className="space-y-1.5" aria-label={t('Avisos sobre os grupos')}>
                {avisos.map((a) => (
                  <li
                    key={a.key}
                    className={cn(
                      'flex items-start gap-1.5 text-xs leading-5',
                      a.tone === 'amber' ? 'text-amber-800' : 'text-gray-500',
                    )}
                  >
                    {a.tone === 'amber'
                      ? <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      : <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
                    <span>{a.text}</span>
                  </li>
                ))}
              </ul>
            )}

            {!podeConfigurar && (
              <p className="text-2xs leading-5 text-gray-500">
                {t('Só quem criou o dia, ou foi nomeado administrador dele, cria, edita e pausa os grupos. Você move as pessoas entre eles.')}
              </p>
            )}
          </>
        )}
      </div>

      <ConfirmDialog
        open={!!removendo}
        onOpenChange={(v) => !v && setRemovendo(null)}
        destructive
        title={`Remover o grupo ${removendo?.name ?? ''}?`}
        description={t('Quem está nele fica sem grupo e passa a jogar na fila de quem está sem grupo. Nenhuma partida é apagada.')}
        confirmLabel={t('Remover grupo')}
        onConfirm={confirmarRemocao}
      />
    </V2CollapsibleCard>
  );
}
