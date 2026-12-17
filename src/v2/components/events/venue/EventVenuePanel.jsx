/**
 * LOCAL E RESERVAS do evento (docs/65 §6), em "Gerir evento" → Local:
 * onde vai ser (arena da plataforma ou outro lugar), como chegar, as áreas
 * do local e os materiais; e o pedido de quadras à arena, que confirma ou
 * recusa na Central dela. Confirmado, os horários ficam bloqueados no
 * calendário da arena e, com valor e os parceiros ligados, a reserva vira
 * uma locação em Parceiros. Só quem organiza vê.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { MapPin, Plus, Send, Trash2 } from 'lucide-react';
import { fmtData, t } from '@/core/i18n';
import { useEventVenue, useEventVenueAction } from '@/modules/events/hooks/useEventVenue';
import { useArenaCourts, useArenas } from '@/modules/arenas/hooks/useArenas';
import { MATERIAL_STATUS, MATERIAL_STATUS_LABELS, REQUEST_STATUS_LABELS, normalizeCourtRequest, normalizeVenue } from '@/modules/events/domain/venue';
import { formatBrlCents } from '@/modules/tournament/domain/payment.js';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import {
  V2Badge, V2Button, V2ErrorState, V2Field, V2Input, V2Select, V2Skeleton, V2Surface, V2Textarea, V2Toggle,
} from '@/v2/ui/primitives';
import { useToolText } from '@/v2/components/events/toolKind';
import PlaceMap from '@/v2/components/maps/PlaceMap';
import { placeQuery } from '@/core/domain/maps';

const erro = (e) => toast.error(e?.message || t('Não foi possível concluir. Tente de novo.'));
const dia = (iso) => fmtData(`${iso}T12:00:00`, { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' });
const TOM = { pending: 'amber', confirmed: 'green', declined: 'red', cancelled: 'neutral' };
const VAZIO = { kind: '', arena_id: '', name: '', address: '', city: '', instructions: '', show_public: false, areas: [], materials: [] };
const reais = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');

export default function EventVenuePanel({ alvo, partnersOn = false, onGo }) {
  const tt = useToolText();
  const q = useEventVenue(alvo);
  const acao = useEventVenueAction(alvo);
  const [form, setForm] = useState(null);

  useEffect(() => {
    if (q.data && form === null) {
      const v = q.data.venue || VAZIO;
      setForm({ ...VAZIO, ...v, materials: (v.materials || []).map((m) => ({ ...m, custo: reais(m.cost_cents) })) });
    }
  }, [q.data, form]);

  if (q.isLoading || (q.isSuccess && form === null)) return <V2Skeleton className="h-48 rounded-4xl" />;
  if (q.isError) {
    return <V2Surface><V2ErrorState title={t('Não foi possível abrir o local')} description={t('A conexão falhou. Nada foi perdido.')} onRetry={() => q.refetch()} /></V2Surface>;
  }
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const linha = (lista, i, patch) => set({ [lista]: form[lista].map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  const tirar = (lista, i) => set({ [lista]: form[lista].filter((_, j) => j !== i) });

  const salvar = () => {
    const materials = form.materials.map(({ custo, ...m }) => ({ ...m, cost_cents: custo ? parseBrlCents(custo) : 0 }));
    if (materials.some((m) => Number.isNaN(m.cost_cents))) { toast.error(t('Confira os custos dos materiais (ex.: 150,00).')); return; }
    const r = normalizeVenue({ ...form, materials });
    if (r.error) { toast.error(t(r.error)); return; }
    acao.mutate({ action: 'venue_save', venue: r.value }, { onSuccess: () => { toast.success(t('Local salvo.')); }, onError: erro });
  };

  const custoTotal = form.materials.reduce((s, m) => s + (parseBrlCents(m.custo) || 0), 0);
  const faltam = form.materials.filter((m) => m.status === 'needed').length;
  const emprestados = form.materials.filter((m) => m.loan && m.status !== 'returned').length;

  return (
    <div className="space-y-4" data-dica="evento-local">
      <V2Surface className="space-y-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink"><MapPin className="h-5 w-5 text-gray-500" aria-hidden="true" /> {t('Onde vai ser')}</h2>
          <p className="text-sm text-gray-500">{t('O local, como chegar e as áreas. Só quem organiza vê; a página mostra só se você marcar "Mostrar na página".')}</p>
        </div>
        <V2Field label={t('O local')} htmlFor="venue-kind">
          <V2Select id="venue-kind" value={form.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">{t('Ainda não definido')}</option>
            <option value="arena">{t('Uma arena da plataforma')}</option>
            <option value="outside">{t('Outro lugar')}</option>
          </V2Select>
        </V2Field>
        {form.kind === 'arena' && <ArenaPicker value={form.arena_id} onChange={(id, nome) => set({ arena_id: id, arena_name: nome })} />}
        {form.kind === 'outside' && (
          <>
            <V2Field label={t('Nome do local')} htmlFor="venue-name" required>
              <V2Input id="venue-name" value={form.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} />
            </V2Field>
            <p className="rounded-2xl bg-gray-50 p-3 text-sm text-gray-600">
              {tt('O aluguel de um local de fora é uma locação: cadastre em Parceiros, com as parcelas, para entrar nas contas do evento.')}
              {partnersOn && onGo && <> {' '}<button type="button" className="font-semibold text-ink underline" onClick={() => onGo('parceiros')}>{t('Abrir Parceiros')}</button></>}
            </p>
          </>
        )}
        {form.kind && (
          <div className="grid gap-3 sm:grid-cols-2">
            <V2Field label={t('Endereço')} htmlFor="venue-address" hint={form.kind === 'arena' ? t('Em branco, vale o da arena.') : undefined}>
              <V2Input id="venue-address" value={form.address} maxLength={200} onChange={(e) => set({ address: e.target.value })} />
            </V2Field>
            <V2Field label={t('Cidade')} htmlFor="venue-city">
              <V2Input id="venue-city" value={form.city} maxLength={80} onChange={(e) => set({ city: e.target.value })} />
            </V2Field>
          </div>
        )}
        {/* Prévia do mapa que vai à página (docs/66): quem organiza confere o ponto. */}
        {form.kind && (form.kind === 'outside' || form.address) && (
          <PlaceMap preview title={form.name} query={placeQuery({ name: form.name, address: form.address, city: form.city })} />
        )}
        <V2Field label={t('Como chegar e instruções')} htmlFor="venue-instr" hint={t('Estacionamento, entrada, o que levar. Vai à página se você mostrar.')}>
          <V2Textarea id="venue-instr" rows={3} value={form.instructions} maxLength={1000} onChange={(e) => set({ instructions: e.target.value })} />
        </V2Field>

        <div className="space-y-2">
          <h3 className="text-sm font-bold text-ink">{t('Áreas do local')}</h3>
          <p className="text-xs text-gray-500">{t('Credenciamento, atendimento médico, área de descanso, imprensa… Vão à página com o local.')}</p>
          {form.areas.map((a, i) => (
            <div key={a.id || i} className="flex flex-wrap items-center gap-2">
              <V2Input aria-label={t('Nome da área')} className="h-10 min-w-[10rem] flex-1" value={a.name} maxLength={60} placeholder={t('Nome da área')} onChange={(e) => linha('areas', i, { name: e.target.value })} />
              <V2Input aria-label={t('Onde fica')} className="h-10 min-w-[10rem] flex-[2]" value={a.note} maxLength={200} placeholder={t('Onde fica')} onChange={(e) => linha('areas', i, { note: e.target.value })} />
              <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar a área')} onClick={() => tirar('areas', i)}><Trash2 className="h-4 w-4" aria-hidden="true" /></V2Button>
            </div>
          ))}
          {form.areas.length < 20 && (
            <V2Button type="button" variant="secondary" size="sm" onClick={() => set({ areas: [...form.areas, { name: '', note: '' }] })}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Área')}</V2Button>
          )}
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-bold text-ink">{t('Materiais')}</h3>
            {form.materials.length > 0 && (
              <p className="text-xs text-gray-500">
                {[faltam ? t('{n} a providenciar', { n: faltam }) : t('Tudo garantido'), emprestados ? t('{n} emprestado(s) a devolver', { n: emprestados }) : '', custoTotal ? t('custo {v}', { v: formatBrlCents(custoTotal) }) : ''].filter(Boolean).join(' · ')}
              </p>
            )}
          </div>
          <p className="text-xs text-gray-500">{tt('O que o evento precisa: quantidade, quem fornece, custo e o que foi emprestado. Nunca vai à página.')}</p>
          {form.materials.map((m, i) => (
            <div key={m.id || i} className="grid gap-2 rounded-2xl border border-gray-100 p-3 sm:grid-cols-[2fr_5rem_2fr_7rem_9rem_auto]">
              <V2Input aria-label={t('Material')} className="h-10" value={m.name} maxLength={80} placeholder={t('Material')} onChange={(e) => linha('materials', i, { name: e.target.value })} />
              <V2Input aria-label={t('Quantidade')} className="h-10" type="number" min={1} value={m.qty ?? 1} onChange={(e) => linha('materials', i, { qty: e.target.value })} />
              <V2Input aria-label={t('Quem fornece')} className="h-10" value={m.provider || ''} maxLength={80} placeholder={t('Quem fornece')} onChange={(e) => linha('materials', i, { provider: e.target.value })} />
              <V2Input aria-label={t('Custo (R$)')} className="h-10" inputMode="decimal" value={m.custo || ''} placeholder={t('Custo')} onChange={(e) => linha('materials', i, { custo: e.target.value })} />
              <V2Select aria-label={t('Situação')} className="h-10" value={m.status || 'needed'} onChange={(e) => linha('materials', i, { status: e.target.value })}>
                {MATERIAL_STATUS.filter((s) => s !== 'returned' || m.loan).map((s) => <option key={s} value={s}>{tt(MATERIAL_STATUS_LABELS[s])}</option>)}
              </V2Select>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1 text-xs text-gray-600">
                  <input type="checkbox" checked={m.loan === true} onChange={(e) => linha('materials', i, { loan: e.target.checked, ...(e.target.checked || m.status !== 'returned' ? {} : { status: 'ok' }) })} />
                  {t('Emprestado')}
                </label>
                <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar o material')} onClick={() => tirar('materials', i)}><Trash2 className="h-4 w-4" aria-hidden="true" /></V2Button>
              </div>
            </div>
          ))}
          {form.materials.length < 60 && (
            <V2Button type="button" variant="secondary" size="sm" onClick={() => set({ materials: [...form.materials, { name: '', qty: 1, provider: '', custo: '', status: 'needed', loan: false }] })}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Material')}</V2Button>
          )}
          {custoTotal > 0 && <p className="text-xs text-gray-500">{t('O custo aqui é para planejar: o que for pago entra nas contas pelo Financeiro ou por um fornecedor em Parceiros.')}</p>}
        </div>

        <V2Toggle id="venue-public" checked={form.show_public} onChange={(v) => set({ show_public: v })} label={t('Mostrar na página')} hint={tt('O local, as instruções e as áreas aparecem na página do evento. Materiais e custos nunca.')} />
        <div className="flex justify-end">
          <V2Button type="button" onClick={salvar} disabled={acao.isPending}>{t('Salvar o local')}</V2Button>
        </div>
      </V2Surface>

      <CourtRequests alvo={alvo} acao={acao} requests={q.data.requests || []} arenaId={form.kind === 'arena' ? form.arena_id : ''} partnersOn={partnersOn} />
    </div>
  );
}

function ArenaPicker({ value, onChange }) {
  const arenas = useArenas();
  if (arenas.isLoading) return <V2Skeleton className="h-12" />;
  if (arenas.isError) return <V2ErrorState inline title={t('Não foi possível carregar as arenas')} onRetry={() => arenas.refetch()} />;
  const lista = [...(arenas.data || [])].sort((a, b) => String(a.name).localeCompare(String(b.name), 'pt-BR'));
  return (
    <V2Field label={t('Arena')} htmlFor="venue-arena" required>
      <V2Select id="venue-arena" value={value} onChange={(e) => onChange(e.target.value, lista.find((a) => a.id === e.target.value)?.name || '')}>
        <option value="">{t('Escolha a arena')}</option>
        {lista.map((a) => <option key={a.id} value={a.id}>{[a.name, a.city].filter(Boolean).join(' · ')}</option>)}
      </V2Select>
    </V2Field>
  );
}

const SLOT_VAZIO = { date: '', start_time: '08:00', end_time: '18:00', court_ids: [] };

/** Os pedidos de quadras e o formulário de um novo (só com a arena escolhida e salva). */
function CourtRequests({ acao, requests, arenaId, partnersOn }) {
  const tt = useToolText();
  const courts = useArenaCourts(arenaId || null);
  const [slots, setSlots] = useState([SLOT_VAZIO]);
  const [valor, setValor] = useState('');
  const [nota, setNota] = useState('');
  const [cancelando, setCancelando] = useState(null);
  const [motivo, setMotivo] = useState('');
  const quadras = useMemo(() => (courts.data || []).filter((c) => c.is_active !== false), [courts.data]);
  const nomeQuadra = (id) => (courts.data || []).find((c) => c.id === id)?.name || t('Quadra');

  const pedir = () => {
    const price = valor.trim() ? parseBrlCents(valor) : 0;
    if (Number.isNaN(price)) { toast.error(t('Confira o valor (ex.: 800,00).')); return; }
    const r = normalizeCourtRequest({ slots, price_cents: price, note: nota });
    if (r.error) { toast.error(t(r.error)); return; }
    acao.mutate({ action: 'court_request', arena_id: arenaId, request: r.value }, {
      onSuccess: () => { toast.success(t('Pedido enviado à arena.')); setSlots([SLOT_VAZIO]); setValor(''); setNota(''); },
      onError: erro,
    });
  };
  const cancelar = (r) => acao.mutate({ action: 'court_request_cancel', request_id: r.id, reason: motivo }, {
    onSuccess: () => { toast.success(t('Pedido cancelado.')); setCancelando(null); setMotivo(''); },
    onError: erro,
  });

  return (
    <V2Surface className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-ink">{t('Quadras na arena')}</h2>
        <p className="text-sm text-gray-500">{t('Peça as quadras à arena: ela confirma ou recusa na Central dela. Confirmado, os horários ficam bloqueados no calendário da arena.')}</p>
      </div>

      {requests.length > 0 && (
        <ul className="space-y-2">
          {requests.map((r) => (
            <li key={r.id} className="space-y-2 rounded-2xl border border-gray-100 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-ink">{r.arena_name}</p>
                <V2Badge tone={TOM[r.status] || 'neutral'}>{tt(REQUEST_STATUS_LABELS[r.status] || r.status)}</V2Badge>
              </div>
              <ul className="text-sm text-gray-600">
                {r.slots.map((s, i) => (
                  <li key={i}>{dia(s.date)} · {s.start_time}–{s.end_time} · {t('{n} quadra(s)', { n: s.court_ids.length })}</li>
                ))}
              </ul>
              {r.price_cents > 0 && <p className="text-sm text-gray-600">{t('Valor combinado: {v}', { v: formatBrlCents(r.price_cents) })}{r.status === 'confirmed' && partnersOn && r.partner_id ? ` · ${t('está em Parceiros, como locação')}` : ''}</p>}
              {r.decline_reason && <p className="text-sm text-red-600">{t('Motivo da arena: {m}', { m: r.decline_reason })}</p>}
              {['pending', 'confirmed'].includes(r.status) && (cancelando === r.id ? (
                <div className="space-y-2">
                  <V2Field label={r.status === 'confirmed' ? t('Motivo (a arena recebe)') : t('Motivo (opcional)')} htmlFor={`cancel-${r.id}`}>
                    <V2Input id={`cancel-${r.id}`} value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} />
                  </V2Field>
                  <div className="flex gap-2">
                    <V2Button type="button" variant="danger" size="sm" disabled={acao.isPending} onClick={() => cancelar(r)}>{t('Cancelar o pedido')}</V2Button>
                    <V2Button type="button" variant="ghost" size="sm" onClick={() => setCancelando(null)}>{t('Voltar')}</V2Button>
                  </div>
                </div>
              ) : (
                <V2Button type="button" variant="ghost" size="sm" onClick={() => { setCancelando(r.id); setMotivo(''); }}>{t('Cancelar o pedido')}</V2Button>
              ))}
            </li>
          ))}
        </ul>
      )}

      {!arenaId ? (
        <p className="text-sm text-gray-500">{t('Escolha uma arena da plataforma acima e salve o local para pedir quadras.')}</p>
      ) : courts.isLoading ? <V2Skeleton className="h-24" /> : courts.isError ? (
        <V2ErrorState inline title={t('Não foi possível carregar as quadras da arena')} onRetry={() => courts.refetch()} />
      ) : quadras.length === 0 ? (
        <p className="text-sm text-gray-500">{t('Esta arena ainda não cadastrou quadras. Fale com ela.')}</p>
      ) : (
        <div className="space-y-3">
          <h3 className="text-sm font-bold text-ink">{t('Novo pedido')}</h3>
          {slots.map((s, i) => (
            <div key={i} className="space-y-2 rounded-2xl bg-gray-50 p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_7rem_7rem_auto]">
                <V2Input aria-label={t('Data')} type="date" className="h-10" value={s.date} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} />
                <V2Input aria-label={t('Começo')} type="time" className="h-10" value={s.start_time} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, start_time: e.target.value } : x)))} />
                <V2Input aria-label={t('Fim')} type="time" className="h-10" value={s.end_time} onChange={(e) => setSlots(slots.map((x, j) => (j === i ? { ...x, end_time: e.target.value } : x)))} />
                {slots.length > 1 && <V2Button type="button" variant="ghost" size="sm" aria-label={t('Tirar a faixa')} onClick={() => setSlots(slots.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" aria-hidden="true" /></V2Button>}
              </div>
              <fieldset className="flex flex-wrap gap-2">
                <legend className="sr-only">{t('Quadras')}</legend>
                {quadras.map((c) => {
                  const marcada = s.court_ids.includes(c.id);
                  return (
                    <label key={c.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${marcada ? 'border-ink bg-white font-semibold text-ink' : 'border-gray-200 text-gray-600'}`}>
                      <input type="checkbox" checked={marcada} onChange={() => setSlots(slots.map((x, j) => (j === i ? { ...x, court_ids: marcada ? x.court_ids.filter((y) => y !== c.id) : [...x.court_ids, c.id] } : x)))} />
                      {c.name || nomeQuadra(c.id)}
                    </label>
                  );
                })}
              </fieldset>
            </div>
          ))}
          {slots.length < 20 && <V2Button type="button" variant="secondary" size="sm" onClick={() => setSlots([...slots, { ...SLOT_VAZIO, date: slots[slots.length - 1].date }])}><Plus className="h-4 w-4" aria-hidden="true" /> {t('Outro dia ou horário')}</V2Button>}
          <div className="grid gap-3 sm:grid-cols-2">
            <V2Field label={t('Valor combinado (R$)')} htmlFor="req-valor" hint={partnersOn ? t('Opcional. Confirmado, vira uma locação em Parceiros.') : t('Opcional.')}>
              <V2Input id="req-valor" inputMode="decimal" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="0,00" />
            </V2Field>
            <V2Field label={t('Recado para a arena')} htmlFor="req-nota">
              <V2Input id="req-nota" value={nota} maxLength={500} onChange={(e) => setNota(e.target.value)} />
            </V2Field>
          </div>
          <div className="flex justify-end">
            <V2Button type="button" onClick={pedir} disabled={acao.isPending}><Send className="h-4 w-4" aria-hidden="true" /> {t('Enviar o pedido à arena')}</V2Button>
          </div>
        </div>
      )}
    </V2Surface>
  );
}
