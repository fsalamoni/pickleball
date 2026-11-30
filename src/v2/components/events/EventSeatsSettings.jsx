/**
 * EventSeatsSettings — VAGAS, ACOMPANHANTES E PRAZO do evento de clube (flag
 * `event_invite_links`, docs/59 §5), para quem organiza. Mostra quantas vagas
 * estão ocupadas e quantos esperam; gravar faz a fila andar na hora (servidor).
 */
import React, { useEffect, useId, useState } from 'react';
import { toast } from 'sonner';
import { useEventSeats, useSaveEventSeats } from '@/modules/events/hooks/useEventInvite';
import { COMPANIONS_MAX, CAPACITY_MAX, localInputToMs, msToLocalInput } from '@/modules/events/domain/seats';
import { V2Badge, V2Button, V2ErrorState, V2Field, V2Input, V2Skeleton } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { t } from '@/core/i18n';

const formDe = (s = {}) => ({
  capacity: s.capacity ? String(s.capacity) : '',
  companions_max: Number(s.companions_max) || 0,
  respond_by: msToLocalInput(s.respond_by_ms),
});

export default function EventSeatsSettings({ eventId }) {
  const id = useId();
  const consulta = useEventSeats(eventId);
  const salvar = useSaveEventSeats(eventId);
  const [form, setForm] = useState(formDe());

  useEffect(() => {
    if (consulta.data?.settings) setForm(formDe(consulta.data.settings));
  }, [consulta.data?.settings]);

  if (consulta.isLoading) return <V2Skeleton className="h-24 rounded-3xl" />;
  if (consulta.isError) {
    return <V2ErrorState inline title={t('Não foi possível abrir as vagas do evento')} description={t(consulta.error?.message || '')} onRetry={() => consulta.refetch()} />;
  }
  const resumo = consulta.data?.summary || {};

  async function gravar(e) {
    e.preventDefault();
    try {
      await salvar.mutateAsync({
        capacity: form.capacity === '' ? null : Number(form.capacity),
        companions_max: form.companions_max,
        respond_by_ms: localInputToMs(form.respond_by),
      });
      toast.success(t('Vagas do evento salvas.'));
    } catch (err) {
      toast.error(t(err?.message || 'Não foi possível concluir. Tente de novo.'));
    }
  }

  return (
    <form onSubmit={gravar} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {resumo.capacity
          ? <V2Badge tone={resumo.left ? 'green' : 'amber'}>{t('{ocupadas} de {total} vagas ocupadas', { ocupadas: resumo.taken, total: resumo.capacity })}</V2Badge>
          : <V2Badge tone="neutral">{t('{n} pessoas confirmadas', { n: resumo.taken || 0 })}</V2Badge>}
        {resumo.waiting > 0 && <V2Badge tone="amber">{t('{n} na lista de espera', { n: resumo.waiting })}</V2Badge>}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <V2Field label={t('Vagas')} htmlFor={`${id}-vagas`} hint={t('Contam a pessoa e quem vai com ela. Em branco: sem limite.')}>
          <V2Input id={`${id}-vagas`} type="number" min={1} max={CAPACITY_MAX} inputMode="numeric" value={form.capacity}
            onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
        </V2Field>
        <V2Field label={t('Acompanhantes por pessoa')} hint={t('0: só a própria pessoa.')}>
          <V2NumberInput value={form.companions_max} min={0} max={COMPANIONS_MAX} rotulo={t('Acompanhantes por pessoa')}
            onChange={(e) => setForm({ ...form, companions_max: Math.max(0, Math.floor(Number(e.target.value)) || 0) })} />
        </V2Field>
        <V2Field label={t('Responder até')} htmlFor={`${id}-prazo`} hint={t('Depois disso só dá para dizer "Não vou". Em branco: sem prazo.')}>
          <V2Input id={`${id}-prazo`} type="datetime-local" value={form.respond_by}
            onChange={(e) => setForm({ ...form, respond_by: e.target.value })} />
        </V2Field>
      </div>
      <p className="text-xs text-gray-500">
        {t('Quando lota, quem responde "Vou" entra na lista de espera. Se alguém sair, o primeiro da fila que couber entra e é avisado. Diminuir as vagas manda os últimos confirmados para a fila.')}
      </p>
      <V2Button type="submit" size="sm" disabled={salvar.isPending}>{salvar.isPending ? t('Salvando…') : t('Salvar vagas')}</V2Button>
    </form>
  );
}
