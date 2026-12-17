/**
 * "Gerar modalidades" (docs/26 §22.6, flag `tournament_lists`): a organização
 * marca formatos, gêneros, faixas etárias e níveis das listas do torneio, vê a
 * prévia de cada combinação com o nome editável, desmarca o que não quer e
 * cria pelo MESMO `createModality` de "Nova modalidade". Uma por vez, com
 * progresso; se uma falhar, para e diz quantas já foram criadas.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { V2Button, V2Field, V2Input } from '@/v2/ui/primitives';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { useCreateModality } from '@/modules/tournament/hooks/useTournament';
import { useSports } from '@/core/lib/useSports';
import { DEFAULT_SPORT } from '@/core/domain/sports';
import { GENDER_CATEGORY_LABELS, MODALITY_FORMAT_LABELS } from '@/modules/tournament/domain/constants';
import { defaultPhase } from '@/modules/tournament/domain/phases';
import { modalityLevelChoices } from '@/modules/tournament/domain/modalityLevel';
import { ageCategoryChoices, FORMAT_TEAM } from '@/modules/tournament/domain/tournamentLists';
import { GENERATOR_MAX, generateModalities, generatedName } from '@/modules/tournament/domain/modalityGenerator';
import { parseBrlCents } from '@/modules/federations/domain/charges';
import { t } from '@/core/i18n';

function Eixo({ legend, options, value, onChange }) {
  const alternar = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${value.includes(o.value) ? 'border-ink bg-paper font-semibold text-ink' : 'border-gray-200 text-gray-600'}`}>
            <input type="checkbox" className="h-4 w-4 accent-ink" checked={value.includes(o.value)} onChange={() => alternar(o.value)} />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default function GenerateModalitiesDialog({ tournament, lists, modalities, open, onOpenChange }) {
  const create = useCreateModality(tournament.id);
  const { choicesFor } = useSports();
  const esportes = choicesFor([DEFAULT_SPORT]);
  const [esporte, setEsporte] = useState(DEFAULT_SPORT);

  const eixos = useMemo(() => ({
    formats: lists.format.filter((f) => f !== FORMAT_TEAM).map((f) => ({ value: f, label: MODALITY_FORMAT_LABELS[f] })),
    genders: lists.gender.map((g) => ({ value: g, label: GENDER_CATEGORY_LABELS[g] })),
    ages: ageCategoryChoices({ list: lists.age }).map(({ value, label }) => ({ value, label })),
    levels: modalityLevelChoices({ sport: esporte }, { list: lists.level[esporte] }).map(({ value, label }) => ({ value, label })),
  }), [lists, esporte]);
  const primeiro = (xs) => (xs[0] ? [xs[0].value] : []);
  const [sel, setSel] = useState(() => ({
    formats: primeiro(eixos.formats), genders: primeiro(eixos.genders), ages: primeiro(eixos.ages), levels: primeiro(eixos.levels),
  }));
  const [nomes, setNomes] = useState({});
  const [fora, setFora] = useState({});
  const [vagas, setVagas] = useState('');
  const [valor, setValor] = useState('');
  const [progresso, setProgresso] = useState(null);

  const escolhidos = (k) => eixos[k].filter((o) => sel[k].includes(o.value));
  const { rows, skipped, tooMany } = generateModalities(
    { formats: escolhidos('formats'), genders: escolhidos('genders'), ages: escolhidos('ages'), levels: escolhidos('levels') },
    { ageList: lists.age, levelList: lists.level[esporte], existingNames: (modalities || []).map((m) => m.name) },
  );
  const marcada = (r) => (fora[r.key] === undefined ? !r.duplicate : !fora[r.key]);
  const aCriar = rows.filter(marcada);
  const centavos = String(valor).trim() ? parseBrlCents(valor) : 0;
  const valorRuim = !Number.isFinite(centavos) || centavos < 0;

  const trocarEsporte = (s) => {
    setEsporte(s);
    const niveis = modalityLevelChoices({ sport: s }, { list: lists.level[s] });
    setSel((x) => ({ ...x, levels: niveis[0] ? [niveis[0].value] : [] }));
  };

  async function criar() {
    if (valorRuim) { toast.error(t('Confira o valor da inscrição.')); return; }
    let feitas = 0;
    setProgresso({ feitas, total: aCriar.length });
    try {
      for (const r of aCriar) {
        await create.mutateAsync({
          ...r.fields,
          name: generatedName(r, nomes[r.key]),
          sport: esporte,
          stages: [defaultPhase(r.fields.format, true)],
          ...(String(vagas).trim() ? { max_entries: Number(vagas) } : {}),
          entry_fee_cents: centavos,
        });
        feitas += 1;
        setProgresso({ feitas, total: aCriar.length });
      }
      toast.success(t('{n} modalidades criadas.', { n: feitas }));
      setProgresso(null);
      onOpenChange(false);
    } catch (err) {
      setProgresso(null);
      toast.error(t('Parou na modalidade {n}: {erro}. As {feitas} anteriores foram criadas.', { n: feitas + 1, erro: err?.message || t('erro desconhecido'), feitas }));
    }
  }

  const ocupado = Boolean(progresso);
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!ocupado) onOpenChange(v); }}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('Gerar modalidades a partir das listas')}</DialogTitle>
          <DialogDescription>
            {t('Marque o que combinar. Cada combinação vira uma modalidade com fase de pontos corridos; depois dá para editar cada uma em Modalidades.')}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          {esportes.length > 1 && <SportPicker multiple={false} options={esportes} value={esporte} onChange={trocarEsporte} label={t('Esporte')} />}
          <Eixo legend={t('Formato')} options={eixos.formats} value={sel.formats} onChange={(v) => setSel((x) => ({ ...x, formats: v }))} />
          <Eixo legend={t('Gênero')} options={eixos.genders} value={sel.genders} onChange={(v) => setSel((x) => ({ ...x, genders: v }))} />
          <Eixo legend={t('Faixa etária')} options={eixos.ages} value={sel.ages} onChange={(v) => setSel((x) => ({ ...x, ages: v }))} />
          <Eixo legend={t('Nível')} options={eixos.levels} value={sel.levels} onChange={(v) => setSel((x) => ({ ...x, levels: v }))} />
          {lists.format.includes(FORMAT_TEAM) && <p className="text-xs text-gray-500">{t('Modalidades por equipes se criam uma a uma, em "Nova modalidade".')}</p>}

          <div className="grid gap-3 sm:grid-cols-2">
            <V2Field label={t('Vagas em cada uma (opcional)')} htmlFor="gerar-vagas">
              <V2Input id="gerar-vagas" type="number" min={1} value={vagas} onChange={(e) => setVagas(e.target.value)} />
            </V2Field>
            <V2Field label={t('Valor da inscrição em cada uma, R$ (opcional)')} htmlFor="gerar-valor" error={valorRuim ? t('Valor inválido') : undefined}>
              <V2Input id="gerar-valor" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
            </V2Field>
          </div>

          <section aria-live="polite">
            <h4 className="mb-2 text-sm font-semibold text-ink">{t('Prévia: {n} de {total} marcadas', { n: aCriar.length, total: rows.length })}</h4>
            {skipped > 0 && <p className="mb-2 text-xs text-gray-500">{t('{n} combinações de simples misto ficaram de fora (simples misto não existe).', { n: skipped })}</p>}
            {tooMany && <p className="mb-2 text-xs font-medium text-amber-800">{t('Mostrando as primeiras {n} combinações. Gere em partes para criar mais.', { n: GENERATOR_MAX })}</p>}
            {rows.length === 0 && <p className="text-sm text-gray-500">{t('Marque ao menos um item em cada lista.')}</p>}
            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-100">
              {rows.map((r) => (
                <li key={r.key} className="flex items-center gap-3 px-3 py-2">
                  <input type="checkbox" className="h-4 w-4 accent-ink" aria-label={t('Criar {nome}', { nome: generatedName(r, nomes[r.key]) })}
                    checked={marcada(r)} onChange={(e) => setFora((x) => ({ ...x, [r.key]: !e.target.checked }))} />
                  <V2Input className="h-10 flex-1" aria-label={t('Nome da modalidade')} value={nomes[r.key] ?? r.name} maxLength={80}
                    onChange={(e) => setNomes((x) => ({ ...x, [r.key]: e.target.value }))} />
                  {r.duplicate && <span className="shrink-0 text-xs font-medium text-amber-800">{t('já existe')}</span>}
                </li>
              ))}
            </ul>
          </section>
        </div>
        <DialogFooter>
          <V2Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={ocupado}>{t('Cancelar')}</V2Button>
          <V2Button type="button" onClick={criar} disabled={ocupado || aCriar.length === 0 || valorRuim}>
            {ocupado
              ? t('Criando {feitas} de {total}…', progresso)
              : t('Criar {n} modalidades', { n: aCriar.length })}
          </V2Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
