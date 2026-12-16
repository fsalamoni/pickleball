/**
 * Os campos de UMA divisão da liga: nome, categoria, nível e limite de
 * inscritos. O mesmo no assistente de criação e na gestão. Quem confere de
 * verdade é o servidor.
 *
 * O nível é a lista OFICIAL de faixas da plataforma (`core/domain/levelBrackets`,
 * a mesma da Carreira e do torneio). A faixa numérica confere o DUPR; a
 * descritiva é o nome da divisão e não barra ninguém. A soma do DUPR só
 * aparece em formato de equipe (o modelo da MiLP); a faixa de DUPR digitada da
 * primeira versão continua editável na divisão que já a usa.
 *
 * Na liga de outro esporte (`sport`, docs/62 §5L) não há DUPR: a divisão é
 * aberta ou vai de um nível a outro do esporte (`sport_level`), pelo nível que
 * cada atleta declarou nele.
 */
import React from 'react';
import { t, fmtNumero } from '@/core/i18n';
import { V2Field, V2Input, V2Select, V2Toggle } from '@/v2/ui/primitives';
import { V2NumberInput } from '@/v2/ui/V2NumberInput';
import { bracketRange, levelBracketOptions, levelBracketText } from '@/core/domain/levelBrackets';
import { sportLevelOptions, sportLevelTerm } from '@/core/domain/sportLevels';
import { DIVISION_GENDER_LABELS, DIVISION_RULE, DIVISION_RULE_LABELS, MILP_DIVISIONS, divisionRuleKinds } from '@/modules/leagues/domain/leagueDivisions';

/** As faixas numéricas da lista oficial, uma divisão cada (o organizador ajusta depois). */
const SUGERIDAS = ['2.000-2.999', '3.000-3.499', '3.500-3.999', '4.000-4.499', '4.500+'];

export const suggestedDivisions = () => SUGERIDAS.map((bracket) => ({
  name: levelBracketText(bracket), gender: 'open', rule: { kind: DIVISION_RULE.BRACKET, bracket, allow_unrated: true }, max_entries: 0,
}));

/** As divisões da MiLP (teto da soma do DUPR), para equipes de 4 ou de 3. */
export const milpDivisions = (players = 4) => MILP_DIVISIONS[players === 3 ? 'three' : 'four'].map((d) => ({
  name: d.name, gender: 'open', max_entries: 0,
  rule: { kind: DIVISION_RULE.DUPR_SUM, cap: d.cap, individual_cap: d.individual_cap, unrated_value: d.unrated_value },
}));

/**
 * Liga de outro esporte (docs/62 §5L): uma divisão por nível do esporte, do
 * mais fraco ao mais forte. Esporte com níveis demais para a liga (o rating do
 * tênis de mesa) não tem sugestão: a organização monta as faixas.
 */
export const suggestedSportDivisions = (sport) => {
  const ops = sportLevelOptions(sport);
  if (!ops.length || ops.length > 12) return null;
  return ops.map((o) => ({ name: o.label, gender: 'open', rule: { kind: DIVISION_RULE.SPORT_LEVEL, levels: [o.value], allow_unrated: false }, max_entries: 0 }));
};

export const emptyDivision = (n = 1) => ({ name: t('Divisão {n}', { n }), gender: 'open', rule: { kind: 'open' }, max_entries: 0 });

const media = (teams, pairs) => {
  if (teams) return t('Vale a média do DUPR da equipe.');
  return pairs ? t('Vale a média do DUPR da dupla.') : t('Vale o DUPR do atleta.');
};

const tres = (n) => fmtNumero(n, { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export default function DivisionFields({ value, onChange, idPrefix, pairs = true, teams = false, sport = null }) {
  const d = value || {};
  const rule = d.rule || { kind: 'open' };
  const set = (patch) => onChange({ ...d, ...patch });
  const setRule = (patch) => set({ rule: { ...rule, ...patch } });
  const id = (k) => `${idPrefix}-${k}`;
  const generos = Object.entries(DIVISION_GENDER_LABELS)
    .filter(([k]) => pairs || k !== 'mixed')
    .map(([value, label]) => ({ value, label: t(label) }));
  // Outro esporte (docs/62 §5L): DUPR é do pickleball; vale o nível declarado no esporte.
  const kinds = sport
    ? divisionRuleKinds(true)
    : [DIVISION_RULE.OPEN, DIVISION_RULE.BRACKET]
      .concat(teams || rule.kind === DIVISION_RULE.DUPR_SUM ? [DIVISION_RULE.DUPR_SUM] : [])
      .concat(rule.kind === DIVISION_RULE.DUPR_RANGE ? [DIVISION_RULE.DUPR_RANGE] : []);
  const niveis = sport ? sportLevelOptions(sport, { gender: d.gender }) : [];
  const escolhidos = (rule.levels || []).map((v) => niveis.findIndex((o) => o.value === v)).filter((i) => i >= 0);
  const de = escolhidos.length ? Math.min(...escolhidos) : 0;
  const ate = escolhidos.length ? Math.max(...escolhidos) : niveis.length - 1;
  const faixaDoEsporte = (a, b) => setRule({ levels: niveis.slice(Math.min(a, b), Math.max(a, b) + 1).map((o) => o.value) });
  const novaRegra = (kind) => {
    if (kind === DIVISION_RULE.BRACKET) return { kind, bracket: '3.000-3.499', allow_unrated: true };
    if (kind === DIVISION_RULE.SPORT_LEVEL) return { kind, levels: niveis.map((o) => o.value), allow_unrated: true };
    return { kind };
  };
  const faixa = rule.kind === DIVISION_RULE.BRACKET ? bracketRange(rule.bracket) : null;

  function escolherFaixa(bracket) {
    // O nome acompanha a faixa enquanto a pessoa não escreveu um nome próprio.
    const nomeAutomatico = !d.name?.trim() || d.name === levelBracketText(rule.bracket, rule.label) || /^\D+ \d+$/.test(d.name);
    onChange({ ...d, ...(nomeAutomatico && bracket !== 'other' ? { name: levelBracketText(bracket) } : {}), rule: { ...rule, bracket } });
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <V2Field label={t('Nome da divisão')} htmlFor={id('nome')} required>
          <V2Input id={id('nome')} value={d.name || ''} maxLength={60} onChange={(e) => set({ name: e.target.value })} />
        </V2Field>
        <V2Field label={t('Categoria')} htmlFor={id('genero')}>
          <V2Select id={id('genero')} value={d.gender || 'open'} onChange={(e) => set({ gender: e.target.value })} options={generos} />
        </V2Field>
      </div>

      <V2Field
        label={t('Nível de quem pode entrar')}
        htmlFor={id('regra')}
        hint={sport ? t('Pelo nível que cada atleta declarou no esporte, no perfil.') : t('Pelo DUPR que está no perfil de cada atleta.')}
      >
        <V2Select
          id={id('regra')}
          value={rule.kind || 'open'}
          onChange={(e) => set({ rule: novaRegra(e.target.value) })}
          options={kinds.map((k) => ({ value: k, label: t(DIVISION_RULE_LABELS[k]) }))}
        />
      </V2Field>

      {rule.kind === DIVISION_RULE.SPORT_LEVEL && niveis.length > 0 && (
        <div className="space-y-3 rounded-2xl bg-paper p-4">
          <div className="grid grid-cols-2 gap-3">
            <V2Field label={t('De ({termo})', { termo: sportLevelTerm(sport) })} htmlFor={id('nivel-de')}>
              <V2Select id={id('nivel-de')} value={niveis[de]?.value || ''} onChange={(e) => faixaDoEsporte(niveis.findIndex((o) => o.value === e.target.value), ate)} options={niveis} />
            </V2Field>
            <V2Field label={t('Até ({termo})', { termo: sportLevelTerm(sport) })} htmlFor={id('nivel-ate')}>
              <V2Select id={id('nivel-ate')} value={niveis[ate]?.value || ''} onChange={(e) => faixaDoEsporte(de, niveis.findIndex((o) => o.value === e.target.value))} options={niveis} />
            </V2Field>
          </div>
          <p className="text-xs leading-5 text-gray-500">
            {pairs
              ? t('Cada atleta da inscrição precisa ter declarado um nível dentro da faixa.')
              : t('O atleta precisa ter declarado um nível dentro da faixa.')}
          </p>
          <V2Toggle
            id={id('sem-nivel')}
            checked={rule.allow_unrated !== false}
            onChange={(v) => setRule({ allow_unrated: v })}
            label={t('Aceitar quem ainda não declarou o nível')}
            hint={t('Desligado, todo atleta precisa ter o nível do esporte no perfil.')}
          />
        </div>
      )}

      {rule.kind === DIVISION_RULE.BRACKET && (
        <div className="space-y-3 rounded-2xl bg-paper p-4">
          <V2Field label={t('Faixa de nível')} htmlFor={id('faixa')} hint={t('A lista oficial da plataforma, a mesma da Carreira e dos torneios.')}>
            <V2Select id={id('faixa')} value={rule.bracket || ''} onChange={(e) => escolherFaixa(e.target.value)} options={levelBracketOptions(rule.bracket)} />
          </V2Field>
          {rule.bracket === 'other' && (
            <V2Field label={t('Nome da faixa')} htmlFor={id('faixa-nome')}>
              <V2Input id={id('faixa-nome')} value={rule.label || ''} maxLength={40} onChange={(e) => setRule({ label: e.target.value })} />
            </V2Field>
          )}
          {faixa ? (
            <>
              <p className="text-xs leading-5 text-gray-500">
                {faixa.max != null
                  ? t('Entra quem tem DUPR de {min} a {max}.', { min: tres(faixa.min), max: tres(faixa.max) })
                  : t('Entra quem tem DUPR a partir de {min}.', { min: tres(faixa.min) })}
                {' '}{media(teams, pairs)}
              </p>
              <V2Toggle
                id={id('sem-dupr')}
                checked={rule.allow_unrated !== false}
                onChange={(v) => setRule({ allow_unrated: v })}
                label={t('Aceitar quem ainda não tem DUPR')}
                hint={t('Desligado, todo atleta precisa ter o DUPR no perfil.')}
              />
            </>
          ) : (
            <p className="text-xs leading-5 text-gray-500">{t('É o nome da divisão: ninguém é barrado pelo nível. A organização confere quem entra.')}</p>
          )}
        </div>
      )}

      {rule.kind === DIVISION_RULE.DUPR_RANGE && (
        <div className="space-y-3 rounded-2xl bg-paper p-4">
          <div className="grid grid-cols-2 gap-3">
            <V2Field label={t('DUPR mínimo')} htmlFor={id('min')} hint={t('Em branco: sem piso.')}>
              <V2Input id={id('min')} type="number" inputMode="decimal" step="0.001" min="2" max="8" value={rule.min ?? ''} onChange={(e) => setRule({ min: e.target.value })} />
            </V2Field>
            <V2Field label={t('DUPR máximo')} htmlFor={id('max')} hint={t('Em branco: sem teto.')}>
              <V2Input id={id('max')} type="number" inputMode="decimal" step="0.001" min="2" max="8" value={rule.max ?? ''} onChange={(e) => setRule({ max: e.target.value })} />
            </V2Field>
          </div>
          <p className="text-xs leading-5 text-gray-500">
            {media(teams, pairs)}
          </p>
          <V2Toggle
            id={id('sem-dupr')}
            checked={rule.allow_unrated !== false}
            onChange={(v) => setRule({ allow_unrated: v })}
            label={t('Aceitar quem ainda não tem DUPR')}
            hint={t('Desligado, todo atleta precisa ter o DUPR no perfil.')}
          />
        </div>
      )}

      {rule.kind === DIVISION_RULE.DUPR_SUM && (
        <div className="space-y-3 rounded-2xl bg-paper p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <V2Field label={t('Teto da soma')} htmlFor={id('teto')}>
              <V2Input id={id('teto')} type="number" inputMode="decimal" step="0.001" min="2" max="40" value={rule.cap ?? ''} onChange={(e) => setRule({ cap: e.target.value })} />
            </V2Field>
            <V2Field label={t('Teto individual')} htmlFor={id('teto-ind')} hint={t('Em branco: sem teto.')}>
              <V2Input id={id('teto-ind')} type="number" inputMode="decimal" step="0.001" min="2" max="8" value={rule.individual_cap ?? ''} onChange={(e) => setRule({ individual_cap: e.target.value })} />
            </V2Field>
            <V2Field label={t('Valor de quem não tem DUPR')} htmlFor={id('sem-valor')}>
              <V2Input id={id('sem-valor')} type="number" inputMode="decimal" step="0.001" min="2" max="8" value={rule.unrated_value ?? '3.000'} onChange={(e) => setRule({ unrated_value: e.target.value })} />
            </V2Field>
          </div>
          <p className="text-xs leading-5 text-gray-500">{t('Soma o DUPR de todos os atletas da inscrição. Quem não tem DUPR entra com o valor acima.')}</p>
        </div>
      )}

      <V2Field label={t('Limite de inscrições')} htmlFor={id('limite')} hint={t('0 = sem limite (até 32).')}>
        <V2NumberInput
          id={id('limite')}
          className="max-w-[12rem]"
          min={0}
          max={32}
          value={Number(d.max_entries) || 0}
          onChange={(e) => set({ max_entries: Number(e.target.value) || 0 })}
          rotulo={t('Limite de inscrições')}
        />
      </V2Field>
    </div>
  );
}
