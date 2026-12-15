/**
 * "Sugerir duplas" (docs/61 §13, flag `format_planner`) — o MESMO diálogo na
 * modalidade de duplas do torneio e no dia de jogo. Quem chama dá as pessoas
 * (já com sexo de jogo e nível na régua 2.0–8.0) e o que fazer com as duplas;
 * aqui se escolhe quem entra, o tipo e o critério, vê-se a sugestão
 * (`suggestPairs`), troca-se qualquer pessoa à mão e só então implementa.
 *
 * Nada é gravado sem a confirmação final, que mostra a lista que vai valer.
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { ArrowLeftRight, Plus, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { V2Badge, V2Button, V2Field, V2Select, V2Surface } from '@/v2/ui/primitives';
import PersonPicker from '@/v2/components/people/PersonPicker';
import {
  PAIR_CRITERION, PAIR_ISSUE, PAIR_KIND, PAIR_LEFT_REASON, describePairs, sumsSpread, suggestPairs, swapPeople,
} from '@/modules/planner/domain/pairs';
import { formatDuprRating } from '@/core/domain/duprRating';
import { t, tk } from '@/core/i18n';

const KIND_OPTIONS = [
  { value: PAIR_KIND.OPEN, label: tk('Aberta (qualquer sexo)') },
  { value: PAIR_KIND.MIXED, label: tk('Mista (1 homem + 1 mulher)') },
  { value: PAIR_KIND.FEMALE, label: tk('Feminina') },
  { value: PAIR_KIND.MALE, label: tk('Masculina') },
];
const CRITERION_OPTIONS = [
  { value: PAIR_CRITERION.BALANCED, label: tk('Duplas parelhas entre si'), hint: tk('Todas as duplas com soma de nível parecida: o jogo entre elas fica equilibrado.') },
  { value: PAIR_CRITERION.SIMILAR, label: tk('Nível parecido'), hint: tk('Forte com forte: bom para separar categorias por nível.') },
  { value: PAIR_CRITERION.MENTOR, label: tk('Forte com iniciante'), hint: tk('Cada dupla junta alguém mais experiente com alguém começando.') },
];
const LEFT_LABEL = {
  [PAIR_LEFT_REASON.ODD]: tk('número ímpar: sobrou sem dupla'),
  [PAIR_LEFT_REASON.SURPLUS]: tk('sobra de um dos sexos na mista'),
  [PAIR_LEFT_REASON.GENDER]: tk('não cabe no tipo escolhido'),
  [PAIR_LEFT_REASON.GENDER_UNKNOWN]: tk('sexo de jogo não informado'),
};

/**
 * @param {{
 *   open: boolean, onOpenChange: (v: boolean) => void, description?: string,
 *   people: Array<{ id: string, name: string, gender?: string|null, level?: number|null, levelLabel?: string, photo_url?: string, city?: string, state?: string }>,
 *   (`levelLabel`: o nível já escrito, para o dia de outro esporte — sem ele o número aparece como rating)
 *   carregando?: boolean, falhou?: boolean, onRetry?: () => void,
 *   initialSelected?: string[], initialKind?: string, initialFixed?: Array<[string, string]>,
 *   excluir?: Map<string, string>, implementLabel: string, confirmText: (n: number) => string,
 *   onImplement: (pairs: Array<[string, string]>) => Promise<void>,
 * }} props
 */
export default function PairsSuggestDialog({
  open, onOpenChange, description, people, carregando, falhou, onRetry,
  initialSelected, initialKind = PAIR_KIND.OPEN, initialFixed = [], excluir,
  implementLabel, confirmText, onImplement,
}) {
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  // O seletor de pessoas usa `uid` como chave: aqui vale a chave de quem chama.
  const pessoas = useMemo(() => people.map((p) => ({ ...p, uid: p.id, user_id: undefined })), [people]);
  // `null` = ainda a escolha inicial de quem chama (a lista pode chegar depois).
  const [escolha, setSelecionados] = useState(null);
  const selecionados = escolha ?? initialSelected ?? [];
  const [kind, setKind] = useState(KIND_OPTIONS.some((o) => o.value === initialKind) ? initialKind : PAIR_KIND.OPEN);
  const [criterion, setCriterion] = useState(PAIR_CRITERION.BALANCED);
  const [manter, setManter] = useState(initialFixed.length > 0);
  const [evitar, setEvitar] = useState([]);
  const [novoEvitar, setNovoEvitar] = useState(['', '']);
  const [resultado, setResultado] = useState(null);
  const [marcado, setMarcado] = useState(null);
  const [confirmando, setConfirmando] = useState(false);
  const [gravando, setGravando] = useState(false);

  const nome = (id) => byId.get(id)?.name || t('Atleta');
  const nivel = (id) => {
    const p = byId.get(id);
    const v = p?.level;
    if (p?.levelLabel) return p.levelLabel;
    return Number.isFinite(v) ? formatDuprRating(v) : '—';
  };
  const escolhidos = selecionados.map((id) => byId.get(id)).filter(Boolean);
  const fixos = manter ? initialFixed.filter(([x, y]) => selecionados.includes(x) && selecionados.includes(y)) : [];
  const limpar = () => { setResultado(null); setMarcado(null); setConfirmando(false); };

  const sugerir = () => {
    setResultado(suggestPairs(escolhidos, { kind, criterion, fixed: fixos, avoid: evitar }));
    setMarcado(null);
    setConfirmando(false);
  };

  // Trocar: toca numa pessoa, depois noutra — as duas trocam de lugar.
  const tocar = (id) => {
    if (!marcado) { setMarcado(id); return; }
    if (marcado === id) { setMarcado(null); return; }
    const novo = swapPeople(resultado, marcado, id);
    const pairs = describePairs(novo.pairs.map((p) => [p.a, p.b]), byId, { kind, avoid: evitar, fixed: fixos, fill: resultado.fill });
    setResultado({ ...resultado, pairs, left: novo.left, spread: sumsSpread(pairs) });
    setMarcado(null);
    setConfirmando(false);
  };

  const implementar = async () => {
    setGravando(true);
    try {
      await onImplement(resultado.pairs.map((p) => [p.a, p.b]));
      onOpenChange(false);
    } catch (e) {
      toast.error(e?.message || t('Não foi possível gravar as duplas.'));
      // Parte pode ter sido gravada: a sugestão sai e é refeita com a lista nova.
      limpar();
    } finally {
      setGravando(false);
    }
  };

  const pessoa = (id) => (
    <button
      type="button"
      onClick={() => tocar(id)}
      aria-pressed={marcado === id}
      className={`min-h-11 rounded-xl px-2 text-left text-sm transition${marcado === id ? 'bg-ink text-white' : 'hover:bg-paper'}`}
    >
      <span className="font-semibold">{nome(id)}</span> <span className={marcado === id ? 'text-white/80' : 'text-gray-500'}>{nivel(id)}</span>
    </button>
  );

  const problemas = resultado ? resultado.pairs.filter((p) => p.issues.length > 0).length : 0;
  const criterio = CRITERION_OPTIONS.find((o) => o.value === criterion);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto">
        <DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5" aria-hidden="true" /> {t('Sugerir duplas')}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}

        <V2Surface className="space-y-3 p-4">
          <h3 className="font-display text-base font-bold text-ink">{t('Quem entra')} <span className="text-sm font-normal text-gray-500">· {t('{n} pessoa(s)', { n: escolhidos.length })}</span></h3>
          <PersonPicker
            multiple
            pessoas={pessoas}
            carregando={carregando}
            falhou={falhou}
            onRetry={onRetry}
            excluir={excluir}
            selecionados={escolhidos.map((p) => ({ ...p, uid: p.id, user_id: undefined }))}
            onChange={(lista) => { setSelecionados(lista.map((p) => p.uid)); limpar(); }}
            detalhe={(p) => [p.levelLabel || (p.level != null && Number.isFinite(p.level) ? formatDuprRating(p.level) : null), p.city].filter(Boolean).join(' · ')}
            rotulo={t('Quem entra')}
          />
        </V2Surface>

        <V2Surface className="grid gap-3 p-4 sm:grid-cols-2">
          <V2Field label={t('Tipo de dupla')} htmlFor="duplas-tipo">
            <V2Select id="duplas-tipo" value={kind} onChange={(e) => { setKind(e.target.value); limpar(); }} options={KIND_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
          </V2Field>
          <V2Field label={t('Critério')} htmlFor="duplas-criterio" hint={t(criterio.hint)}>
            <V2Select id="duplas-criterio" value={criterion} onChange={(e) => { setCriterion(e.target.value); limpar(); }} options={CRITERION_OPTIONS.map((o) => ({ value: o.value, label: t(o.label) }))} />
          </V2Field>
          {initialFixed.length > 0 && (
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={manter} onChange={(e) => { setManter(e.target.checked); limpar(); }} />
              {t('Manter as {n} dupla(s) já combinadas', { n: initialFixed.length })}
            </label>
          )}
          <div className="space-y-2 sm:col-span-2">
            <p className="text-sm font-semibold text-ink">{t('Não pôr juntos')}</p>
            {evitar.map(([x, y], i) => (
              <div key={`${x}|${y}`} className="flex items-center gap-2 text-sm">
                <span>{nome(x)} × {nome(y)}</span>
                <V2Button type="button" size="sm" variant="ghost" aria-label={t('Tirar {a} × {b}', { a: nome(x), b: nome(y) })} onClick={() => { setEvitar((l) => l.filter((_, j) => j !== i)); limpar(); }}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </V2Button>
              </div>
            ))}
            {escolhidos.length >= 2 && (
              <div className="flex flex-wrap items-end gap-2">
                {[0, 1].map((k) => (
                  <V2Select
                    key={k}
                    aria-label={k === 0 ? t('Primeira pessoa') : t('Segunda pessoa')}
                    value={novoEvitar[k]}
                    onChange={(e) => setNovoEvitar((v) => (k === 0 ? [e.target.value, v[1]] : [v[0], e.target.value]))}
                    options={[{ value: '', label: t('Escolha') }, ...escolhidos.map((p) => ({ value: p.id, label: p.name }))]}
                  />
                ))}
                <V2Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={!novoEvitar[0] || !novoEvitar[1] || novoEvitar[0] === novoEvitar[1]}
                  onClick={() => { setEvitar((l) => [...l, novoEvitar]); setNovoEvitar(['', '']); limpar(); }}
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> {t('Acrescentar')}
                </V2Button>
              </div>
            )}
          </div>
        </V2Surface>

        <div className="flex justify-end">
          <V2Button type="button" onClick={sugerir} disabled={escolhidos.length < 2} data-dica="duplas-sugerir">
            <Wand2 className="h-4 w-4" aria-hidden="true" /> {t('Ver sugestão')}
          </V2Button>
        </div>

        {resultado && (
          <V2Surface className="space-y-3 p-4" aria-live="polite">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-ink">{t('{n} dupla(s)', { n: resultado.pairs.length })}</h3>
              {resultado.pairs.length > 1 && (
                <span className="text-sm text-gray-500">{t('Diferença entre a maior e a menor soma: {v}', { v: formatDuprRating(resultado.spread) })}</span>
              )}
            </div>
            <p className="flex items-center gap-1 text-xs text-gray-500">
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              {marcado ? t('Agora toque em quem vai trocar de lugar com {nome}.', { nome: nome(marcado) }) : t('Para trocar, toque numa pessoa e depois noutra.')}
            </p>
            {resultado.ignoredFixed.length > 0 && (
              <p className="text-sm text-amber-800">{t('{n} dupla(s) combinada(s) não couberam no tipo escolhido ou têm alguém fora da lista e foram ignoradas.', { n: resultado.ignoredFixed.length })}</p>
            )}
            <ol className="space-y-1">
              {resultado.pairs.map((p) => (
                <li key={`${p.a}|${p.b}`} className="flex flex-wrap items-center gap-1 rounded-2xl border border-gray-100 p-2">
                  {pessoa(p.a)}
                  <span className="text-gray-500" aria-hidden="true">+</span>
                  {pessoa(p.b)}
                  <span className="ml-auto flex flex-wrap items-center gap-1 text-xs text-gray-500">
                    {t('soma {v}', { v: formatDuprRating(p.sum) })}
                    {p.fixed && <V2Badge tone="neutral">{t('combinada')}</V2Badge>}
                    {p.unknown && <V2Badge tone="amber">{t('nível desconhecido: entrou no meio')}</V2Badge>}
                    {p.issues.includes(PAIR_ISSUE.GENDER) && <V2Badge tone="red">{t('não cabe no tipo')}</V2Badge>}
                    {p.issues.includes(PAIR_ISSUE.AVOID) && <V2Badge tone="red">{t('marcados para não ficar juntos')}</V2Badge>}
                  </span>
                </li>
              ))}
            </ol>
            {resultado.left.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-ink">{t('Ficaram de fora')}</p>
                <ul className="space-y-1">
                  {resultado.left.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-center gap-1">
                      {pessoa(l.id)}
                      <span className="text-xs text-gray-500">{t(LEFT_LABEL[l.reason])}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-gray-500">{t('Quem ficou de fora pode entrar no lugar de alguém (toque nos dois), formar dupla com um convidado ou ir para outra modalidade.')}</p>
              </div>
            )}
            {resultado.pairs.length > 0 && (
              confirmando ? (
                <div className="space-y-2 rounded-2xl border border-gray-200 bg-paper p-3">
                  <p className="text-sm text-ink">{confirmText(resultado.pairs.length)}</p>
                  {problemas > 0 && <p className="text-sm text-amber-800">{t('{n} dupla(s) com aviso acima. Confira antes de confirmar.', { n: problemas })}</p>}
                  <div className="flex flex-wrap justify-end gap-2">
                    <V2Button type="button" variant="ghost" onClick={() => setConfirmando(false)} disabled={gravando}>{t('Voltar')}</V2Button>
                    <V2Button type="button" onClick={implementar} disabled={gravando}>{gravando ? t('Gravando…') : t('Confirmar')}</V2Button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <V2Button type="button" onClick={() => setConfirmando(true)} data-dica="duplas-implementar">{implementLabel}</V2Button>
                </div>
              )
            )}
          </V2Surface>
        )}
      </DialogContent>
    </Dialog>
  );
}
