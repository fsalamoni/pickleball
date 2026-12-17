/**
 * PREMIAÇÃO E BRINDES do torneio (docs/65 §11), na gestão do torneio →
 * "Premiação e brindes": troféus e medalhas por modalidade e colocação,
 * prêmio em dinheiro, kits e brindes — quem paga (a organização, um parceiro,
 * já temos), quanto custa e se está pronto e entregue. Só quem organiza vê.
 * O que falta comprar aparece previsto nas contas; o marcado "Mostrar na
 * página" vai à página do torneio, sem valor de custo.
 */
import React, { useId, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Pencil, Plus, Sparkles, Trophy } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import {
  AWARD_KINDS, AWARD_KIND_LABELS, AWARD_LIMITS, AWARD_PLACES, AWARD_PLACE_LABELS, AWARD_SOURCES, AWARD_SOURCE_LABELS,
  AWARD_STATUS, AWARD_STATUS_LABELS, awardCost, awardsSummary, normalizeAward, suggestAwards,
} from '@/modules/tournament/domain/awards';
import { useTournamentAwards, useTournamentAwardsAction } from '@/modules/tournament/hooks/useTournamentAwards';
import { useEventSuppliers } from '@/modules/events/hooks/useEventPartners';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import {
  V2Badge, V2Button, V2EmptyState, V2ErrorState, V2Field, V2Input, V2Select, V2Skeleton, V2Surface, V2Textarea, V2Toggle,
} from '@/v2/ui/primitives';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const reais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
const dia = (iso) => fmtData(`${iso}T12:00:00`, { day: '2-digit', month: '2-digit', year: 'numeric' });
const VAZIO = { kind: 'medal', name: '', modality_id: '', place: '1', qty: '1', valor: '', source: 'buy', partner_id: '', status: 'todo', due: '', show_public: true, notes: '' };

export default function TournamentAwardsPanel({ tournament, modalities = [], onGo }) {
  const q = useTournamentAwards(tournament.id);
  const acao = useTournamentAwardsAction(tournament.id);
  const alvo = useMemo(() => ({ kind: 'tournament', id: tournament.id }), [tournament.id]);
  const parceiros = useEventSuppliers(alvo, true);
  const [aberto, setAberto] = useState(null); // null | 'novo' | item
  const [sugerir, setSugerir] = useState(false);
  const nomeMod = Object.fromEntries(modalities.map((m) => [m.id, m.name]));

  if (q.isLoading) return <V2Skeleton className="h-48 w-full rounded-3xl" />;
  if (q.isError) return <V2ErrorState onRetry={q.refetch} />;
  const itens = q.data?.awards || [];
  const s = awardsSummary(itens);
  const grupos = [...modalities.map((m) => m.id), ''].map((mid) => ({ mid, lista: itens.filter((a) => (a.modality_id || '') === mid) }))
    .filter((g) => g.lista.length);
  const situacao = (a, status) => acao.mutate({ action: 'award_save', award_id: a.id, award: { ...a, status } }, { onError: erro });

  return (
    <div className="space-y-4">
      <V2Surface className="space-y-3 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-black text-ink">{t('Premiação e brindes')}</h2>
            <p className="text-sm text-gray-500">
              {t('Troféus, medalhas, prêmio em dinheiro, kits e brindes: de cada modalidade e colocação, quem paga e se já está pronto.')}
            </p>
          </div>
          <div className="flex flex-wrap gap-2" data-dica="premiacao-acoes">
            {modalities.length > 0 && (
              <V2Button type="button" variant="secondary" size="sm" onClick={() => setSugerir(true)}>
                <Sparkles className="h-4 w-4" aria-hidden="true" /> {t('Montar sugestão')}
              </V2Button>
            )}
            <V2Button type="button" size="sm" onClick={() => setAberto('novo')} disabled={itens.length >= AWARD_LIMITS.items}>
              <Plus className="h-4 w-4" aria-hidden="true" /> {t('Novo item')}
            </V2Button>
          </div>
        </div>
        {itens.length > 0 && (
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Numero rotulo={t('Custo a comprar')} valor={formatBrlCents(s.cost_cents)} />
            <Numero rotulo={t('Em dinheiro (prêmios)')} valor={formatBrlCents(s.money_cents)} />
            <Numero rotulo={t('A providenciar')} valor={s.todo} />
            <Numero rotulo={t('Prontos · entregues')} valor={`${s.ready} · ${s.delivered}`} />
          </dl>
        )}
        <p className="text-xs text-gray-500">
          {t('O que a organização paga e ainda falta comprar aparece previsto nas contas do torneio. Ao comprar, lance a despesa no Financeiro e marque o item como Pronto: a previsão sai sozinha.')}
          {onGo && <> <button type="button" className="font-semibold underline" onClick={() => onGo('financeiro')}>{t('Abrir o Financeiro')}</button></>}
        </p>
      </V2Surface>

      {itens.length === 0 ? (
        <V2EmptyState
          icon={Trophy}
          title={t('Nada na premiação ainda')}
          description={modalities.length ? t('Comece pela sugestão: 1º, 2º e 3º de cada modalidade, já com a quantidade contada.') : t('Crie as modalidades primeiro: a sugestão conta a premiação de cada uma.')}
        />
      ) : grupos.map((g) => (
        <V2Surface key={g.mid || 'geral'} className="p-5">
          <h3 className="mb-3 text-base font-black text-ink">{g.mid ? (nomeMod[g.mid] || t('Modalidade')) : t('Torneio todo')}</h3>
          <ul className="divide-y divide-gray-100">
            {g.lista.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{a.name}</p>
                  <p className="text-xs text-gray-500">
                    {[t(AWARD_PLACE_LABELS[a.place]), t('{n} un.', { n: a.qty }),
                      a.source === 'partner' ? t('Vem de {nome}', { nome: parceiros.nomes[a.partner_id] || t('um parceiro') }) : t(AWARD_SOURCE_LABELS[a.source]),
                      awardCost(a) ? formatBrlCents(awardCost(a)) : '',
                      a.kind === 'money' ? t('Prêmio de {valor}', { valor: formatBrlCents(a.unit_cents) }) : '',
                      a.due ? t('Prazo {data}', { data: dia(a.due) }) : ''].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {a.show_public && <V2Badge tone="neutral">{t('Na página')}</V2Badge>}
                <V2Select aria-label={t('Situação de {nome}', { nome: a.name })} value={a.status} onChange={(e) => situacao(a, e.target.value)} disabled={acao.isPending} className="w-36">
                  {AWARD_STATUS.map((x) => <option key={x} value={x}>{t(AWARD_STATUS_LABELS[x])}</option>)}
                </V2Select>
                <V2Button type="button" variant="ghost" size="sm" aria-label={t('Editar {nome}', { nome: a.name })} onClick={() => setAberto(a)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </V2Button>
              </li>
            ))}
          </ul>
        </V2Surface>
      ))}

      {aberto && (
        <AwardDialog item={aberto === 'novo' ? null : aberto} modalities={modalities} parceiros={parceiros.lista} acao={acao} onClose={() => setAberto(null)} />
      )}
      {sugerir && <SuggestDialog modalities={modalities} acao={acao} onClose={() => setSugerir(false)} />}
    </div>
  );
}

function Numero({ rotulo, valor }) {
  return (
    <div className="rounded-2xl bg-gray-50 p-3">
      <dt className="text-xs font-semibold text-gray-500">{rotulo}</dt>
      <dd className="text-lg font-black text-ink">{valor}</dd>
    </div>
  );
}

function AwardDialog({ item, modalities, parceiros, acao, onClose }) {
  const id = useId();
  const [f, setF] = useState(() => (item ? { ...item, qty: String(item.qty), valor: reais(item.unit_cents) } : VAZIO));
  const [apagar, setApagar] = useState(false);
  const muda = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enviando = useRef(false); // dois toques seguidos no celular não criam o item duas vezes

  const salvar = (e) => {
    e.preventDefault();
    if (enviando.current) return;
    const award = { ...f, qty: Number(f.qty), unit_cents: parseBrlCents(f.valor) };
    const n = normalizeAward(award);
    if (n.error) { toast.error(t(n.error)); return; }
    enviando.current = true;
    acao.mutate({ action: 'award_save', award_id: item?.id, award }, {
      onSuccess: () => { toast.success(t('Premiação salva.')); onClose(); },
      onError: erro,
      onSettled: () => { enviando.current = false; },
    });
  };
  const excluir = () => acao.mutate({ action: 'award_delete', award_id: item.id }, {
    onSuccess: () => { toast.success(t('Item excluído.')); onClose(); },
    onError: erro,
  });

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogTitle>{item ? t('Editar item da premiação') : t('Novo item da premiação')}</DialogTitle>
        <DialogDescription>{t('O valor é por unidade. Só o que a organização paga entra no custo.')}</DialogDescription>
        <form onSubmit={salvar} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <V2Field label={t('Tipo')} htmlFor={`${id}-k`}>
              <V2Select id={`${id}-k`} value={f.kind} onChange={muda('kind')}>
                {AWARD_KINDS.map((x) => <option key={x} value={x}>{t(AWARD_KIND_LABELS[x])}</option>)}
              </V2Select>
            </V2Field>
            <V2Field label={t('Nome (opcional)')} htmlFor={`${id}-n`}>
              <V2Input id={`${id}-n`} value={f.name} maxLength={AWARD_LIMITS.name} onChange={muda('name')} placeholder={t('Ex.: Troféu do campeão')} />
            </V2Field>
            <V2Field label={t('Modalidade')} htmlFor={`${id}-m`}>
              <V2Select id={`${id}-m`} value={f.modality_id} onChange={muda('modality_id')}>
                <option value="">{t('Torneio todo')}</option>
                {modalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </V2Select>
            </V2Field>
            <V2Field label={t('Colocação')} htmlFor={`${id}-p`}>
              <V2Select id={`${id}-p`} value={f.place} onChange={muda('place')}>
                {AWARD_PLACES.map((x) => <option key={x || 'nenhuma'} value={x}>{t(AWARD_PLACE_LABELS[x])}</option>)}
              </V2Select>
            </V2Field>
            <V2Field label={t('Quantidade')} htmlFor={`${id}-q`}>
              <V2Input id={`${id}-q`} type="number" min={1} max={AWARD_LIMITS.qty} value={f.qty} onChange={muda('qty')} required />
            </V2Field>
            <V2Field label={f.kind === 'money' ? t('Valor do prêmio (R$)') : t('Valor por unidade (R$, opcional)')} htmlFor={`${id}-v`}>
              <V2Input id={`${id}-v`} inputMode="decimal" value={f.valor} onChange={muda('valor')} placeholder="0,00" required={f.kind === 'money'} />
            </V2Field>
            <V2Field label={t('Quem paga')} htmlFor={`${id}-o`}>
              <V2Select id={`${id}-o`} value={f.source} onChange={muda('source')}>
                {AWARD_SOURCES.map((x) => <option key={x} value={x}>{t(AWARD_SOURCE_LABELS[x])}</option>)}
              </V2Select>
            </V2Field>
            {f.source === 'partner' && (
              <V2Field label={t('Parceiro')} htmlFor={`${id}-pa`}>
                {parceiros.length ? (
                  <V2Select id={`${id}-pa`} value={f.partner_id} onChange={muda('partner_id')} required>
                    <option value="">{t('Escolha')}</option>
                    {parceiros.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </V2Select>
                ) : <p className="text-sm text-gray-500">{t('Cadastre o parceiro em Patrocínio e fornecedores primeiro.')}</p>}
              </V2Field>
            )}
            <V2Field label={t('Situação')} htmlFor={`${id}-s`}>
              <V2Select id={`${id}-s`} value={f.status} onChange={muda('status')}>
                {AWARD_STATUS.map((x) => <option key={x} value={x}>{t(AWARD_STATUS_LABELS[x])}</option>)}
              </V2Select>
            </V2Field>
            <V2Field label={t('Prazo para ter em mãos (opcional)')} htmlFor={`${id}-d`}>
              <V2Input id={`${id}-d`} type="date" value={f.due} onChange={muda('due')} />
            </V2Field>
          </div>
          <V2Toggle
            id={`${id}-pub`} checked={f.show_public} onChange={(v) => setF((x) => ({ ...x, show_public: v }))}
            label={t('Mostrar na página do torneio')}
            hint={t('Os atletas veem o que cada colocação ganha. O custo, quem paga e as anotações nunca aparecem; no prêmio em dinheiro, aparece o valor.')}
          />
          <V2Field label={t('Anotações (só a organização vê)')} htmlFor={`${id}-a`}>
            <V2Textarea id={`${id}-a`} rows={2} maxLength={AWARD_LIMITS.notes} value={f.notes} onChange={muda('notes')} />
          </V2Field>
          <div className="flex flex-wrap justify-between gap-2">
            {item ? (
              apagar
                ? <V2Button type="button" variant="danger" onClick={excluir} disabled={acao.isPending}>{t('Confirmar exclusão')}</V2Button>
                : <V2Button type="button" variant="ghost" onClick={() => setApagar(true)}>{t('Excluir')}</V2Button>
            ) : <span />}
            <div className="flex gap-2">
              <V2Button type="button" variant="secondary" onClick={onClose}>{t('Cancelar')}</V2Button>
              <V2Button type="submit" disabled={acao.isPending}>{t('Salvar')}</V2Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SuggestDialog({ modalities, acao, onClose }) {
  const id = useId();
  const [kind, setKind] = useState('medal');
  const lista = suggestAwards(modalities, { kind });
  const total = lista.reduce((n, a) => n + a.qty, 0);
  // 🐞 No celular o toque chegava duas vezes antes do botão desabilitar e a sugestão entrava em dobro.
  const enviando = useRef(false);
  const criar = () => {
    if (enviando.current) return;
    enviando.current = true;
    acao.mutate({ action: 'awards_add', awards: lista }, {
      onSuccess: () => { toast.success(t('Sugestão acrescentada. Ajuste valores e quem paga em cada item.')); onClose(); },
      onError: erro,
      onSettled: () => { enviando.current = false; },
    });
  };
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogTitle>{t('Montar sugestão')}</DialogTitle>
        <DialogDescription>
          {t('Um item para o 1º, o 2º e o 3º de cada modalidade, com a quantidade contada pelos atletas de cada inscrição (dois 3º lugares na chave sem disputa de 3º). Nada é apagado: os itens entram junto com os que já existem.')}
        </DialogDescription>
        <V2Field label={t('O que entregar')} htmlFor={`${id}-k`}>
          <V2Select id={`${id}-k`} value={kind} onChange={(e) => setKind(e.target.value)}>
            <option value="medal">{t('Medalhas')}</option>
            <option value="trophy">{t('Troféus')}</option>
          </V2Select>
        </V2Field>
        <p className="text-sm text-ink">{t('{n} itens, {total} unidades ao todo.', { n: lista.length, total })}</p>
        <div className="flex justify-end gap-2">
          <V2Button type="button" variant="secondary" onClick={onClose}>{t('Cancelar')}</V2Button>
          <V2Button type="button" onClick={criar} disabled={acao.isPending || !lista.length}>{t('Acrescentar')}</V2Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
