/**
 * QUAIS QUADRAS do local cada modalidade usa (docs/26 §17).
 *
 * - `ModalityCourtsField`: o campo do formulário da modalidade ("3" ou
 *   "1, 2"), com o que não foi entendido dito em voz alta e o conflito com
 *   outra modalidade no mesmo horário avisado ANTES de salvar.
 * - `ModalityCourtConflicts`: na lista de modalidades, quem joga na mesma
 *   quadra ao mesmo tempo — o caso relatado: três modalidades simultâneas,
 *   todas na "Quadra 1".
 *
 * Avisar, não travar: quem organiza pode querer dividir uma quadra de
 * propósito (horários que se revezam); a tela diz e a pessoa decide.
 */
import React, { useMemo } from 'react';
import { AlertTriangle, MapPin } from 'lucide-react';
import { findCourtConflicts, parseCourtNumbers } from '@/core/domain/courtNumbers';
import { modalityCourtWindow } from '@/modules/tournament/domain/scheduling';
import { t, tn, fmtLista } from '@/core/i18n';

const quadrasTexto = (lista) => tn(lista.length, 'quadra {lista}', 'quadras {lista}', { lista: fmtLista(lista.map(String)) });

/** Os conflitos de uma lista de modalidades (a do formulário entra como `form`). */
export function modalityConflicts(modalities = [], tournament = null) {
  const janelas = (modalities || []).map((m) => modalityCourtWindow(m, tournament?.starts_at || null));
  return findCourtConflicts(janelas);
}

function conflitoTexto(c) {
  return c.explicit
    ? t('"{a}" e "{b}" estão marcadas na {quadras} no mesmo horário.', { a: c.a.label, b: c.b.label, quadras: quadrasTexto(c.courts) })
    : t('"{a}" e "{b}" jogam no mesmo horário e as duas aparecem na {quadras}. Diga quais quadras do local cada uma usa.', { a: c.a.label, b: c.b.label, quadras: quadrasTexto(c.courts) });
}

/**
 * @param {{ value: string, onChange: (v: string) => void, form: object, others: object[], tournament: object, id?: string }} props
 *   `form`: a modalidade como está no formulário (para medir o conflito)
 */
export function ModalityCourtsField({ value, onChange, form, others = [], tournament, id = 'modalidade-quadras' }) {
  const { numbers, invalid } = parseCourtNumbers(value);
  const conflitos = useMemo(() => {
    const atual = { ...form, id: form?.id || '__form', name: form?.name || t('Esta modalidade'), court_numbers: numbers.length ? numbers : null };
    return modalityConflicts([atual, ...(others || [])], tournament).filter((c) => c.a.key === atual.id || c.b.key === atual.id);
  }, [form, numbers, others, tournament]);

  return (
    <div className="space-y-2" data-dica="torneio-modalidade-quadras">
      <label htmlFor={id} className="text-2xs font-bold uppercase tracking-widest text-gray-500">
        {t('Quais quadras do local (opcional)')}
      </label>
      <input
        id={id}
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('Ex.: 3 · ou 1, 2 · ou 4-6')}
        aria-describedby={`${id}-ajuda`}
        className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm text-ink outline-none focus-visible:ring-4 focus-visible:ring-acid/30"
      />
      <p id={`${id}-ajuda`} className="text-xs text-gray-500">
        {numbers.length
          ? t('Os jogos desta modalidade vão para a {quadras} — é o que aparece nos jogos, no telão e para os atletas.', { quadras: quadrasTexto(numbers) })
          : t('Em branco, as quadras se chamam Quadra 1, 2… Com outras modalidades no mesmo horário, diga os números das quadras de cada uma.')}
      </p>
      {invalid.length > 0 && (
        <p role="alert" className="text-xs font-semibold text-amber-700">
          {t('Não entendi: {itens}. Use números de 1 a 50, separados por vírgula.', { itens: fmtLista(invalid) })}
        </p>
      )}
      {conflitos.map((c) => (
        <p key={`${c.a.key}-${c.b.key}`} className="flex items-start gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <AlertTriangle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {conflitoTexto(c)}
        </p>
      ))}
    </div>
  );
}

/** O aviso da lista de modalidades. Sem conflito, nada. */
export function ModalityCourtConflicts({ modalities = [], tournament }) {
  const conflitos = useMemo(() => modalityConflicts(modalities, tournament), [modalities, tournament]);
  if (!conflitos.length) return null;
  return (
    <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-dica="torneio-quadras-conflito">
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle aria-hidden="true" className="h-4 w-4 shrink-0" /> {t('Quadra repetida no mesmo horário')}
      </p>
      <ul className="mt-2 space-y-1">
        {conflitos.map((c) => <li key={`${c.a.key}-${c.b.key}`}>{conflitoTexto(c)}</li>)}
      </ul>
      <p className="mt-2 text-xs text-amber-800">{t('Edite a modalidade e preencha "Quais quadras do local". Os jogos já sorteados passam para as quadras novas.')}</p>
    </div>
  );
}

/** "Quadras 3, 4" no cartão da modalidade (só quando quem organiza disse quais). */
export function ModalityCourtsBadge({ modality }) {
  const lista = Array.isArray(modality?.court_numbers) ? modality.court_numbers : null;
  if (!lista?.length) return null;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink">
      <MapPin aria-hidden="true" className="h-3.5 w-3.5" />
      {tn(lista.length, 'Quadra {lista}', 'Quadras {lista}', { lista: fmtLista(lista.map(String)) })}
    </span>
  );
}
