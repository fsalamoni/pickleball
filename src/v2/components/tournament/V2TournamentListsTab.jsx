/**
 * Aba LISTAS da gestão do torneio (`?secao=listas`, flag `tournament_lists`,
 * docs/26 §22.4): o organizador escolhe o que os seletores da modalidade
 * oferecem — faixa etária, nível (por esporte), gênero e formato — e cria
 * faixas e categorias próprias, e as perguntas da inscrição (§22.5). Grava
 * `tournaments.lists` e `tournaments.registration_questions`; nenhuma
 * modalidade muda (cada uma guarda a sua escolha).
 */
import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { Cake, Layers, ListChecks, MessageSquareText, Users2 } from 'lucide-react';
import QuestionsEditor from '@/v2/components/tournament/lists/QuestionsEditor';
import {
  MAX_QUESTIONS, draftToQuestions, questionsError, questionsToDraft,
} from '@/modules/tournament/domain/registrationQuestions';
import { V2Button, V2ErrorState, V2Surface } from '@/v2/ui/primitives';
import { SportPicker } from '@/v2/components/sports/SportChips';
import { AgeListEditor, LevelListEditor, SubsetEditor } from '@/v2/components/tournament/lists/ListEditors';
import { useModalities, useUpdateTournament } from '@/modules/tournament/hooks/useTournament';
import { useTournamentLists } from '@/modules/tournament/hooks/useTournamentLists';
import { useSports } from '@/core/lib/useSports';
import { DEFAULT_SPORT, sportOf } from '@/core/domain/sports';
import { GENDER_CATEGORY_LABELS, MODALITY_FORMAT_LABELS } from '@/modules/tournament/domain/constants';
import { modalityLevelOptions } from '@/modules/tournament/domain/modalityLevel';
import {
  AGE_REF_LABELS, FORMAT_ITEMS, FORMAT_TEAM, GENDER_ITEMS, ageRefOf, isCustomAge, listUsage, normalizeTournamentLists,
} from '@/modules/tournament/domain/tournamentLists';
import { t } from '@/core/i18n';

/** O rascunho da tela a partir do que está gravado: lista própria ou `null` (= padrão). */
function rascunhoDe(tournament) {
  const n = normalizeTournamentLists(tournament?.lists);
  return {
    age: n.age?.items || null,
    level: Object.fromEntries(Object.entries(n.level || {}).map(([k, v]) => [k, v.items])),
    gender: n.gender?.items || null,
    format: n.format?.items || null,
    questions: questionsToDraft(tournament?.registration_questions),
  };
}

function paraGravar(r) {
  return {
    lists: normalizeTournamentLists({
      age: r.age ? { items: r.age } : null,
      level: Object.fromEntries(Object.entries(r.level).filter(([, v]) => v).map(([k, v]) => [k, { items: v }])),
      gender: r.gender ? { items: r.gender } : null,
      format: r.format ? { items: r.format } : null,
    }),
    registration_questions: draftToQuestions(r.questions),
  };
}

/** "Padrão" × "Lista própria", com o editor só na própria. */
function ModeSwitch({ own, onPadrao, onPropria, padraoTexto, name }) {
  return (
    <fieldset className="mb-4 grid gap-2 sm:grid-cols-2">
      <legend className="sr-only">{t('Qual lista vale')}</legend>
      {[
        { v: false, label: t('Usar o padrão'), hint: padraoTexto, on: onPadrao },
        { v: true, label: t('Lista própria do torneio'), hint: t('Escolha, ordene e crie itens só deste torneio.'), on: onPropria },
      ].map((o) => (
        <label key={String(o.v)} className={`flex min-h-11 cursor-pointer gap-3 rounded-2xl border px-4 py-3 ${own === o.v ? 'border-ink bg-paper' : 'border-gray-100'}`}>
          <input type="radio" name={name} checked={own === o.v} onChange={o.on} className="mt-1 h-4 w-4 accent-ink" />
          <span>
            <span className="block text-sm font-bold text-ink">{o.label}</span>
            <span className="block text-xs text-gray-500">{o.hint}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Card({ icon: Icon, title, description, children, dica }) {
  return (
    <V2Surface className="p-5 sm:p-6" data-dica={dica}>
      <div className="mb-1 flex items-center gap-2 font-bold text-ink"><Icon className="h-4 w-4" /> {title}</div>
      <p className="mb-4 text-sm text-gray-500">{description}</p>
      {children}
    </V2Surface>
  );
}

export default function V2TournamentListsTab({ tournament }) {
  const { lists, platform, platformError, retryPlatform } = useTournamentLists(tournament);
  const modQ = useModalities(tournament.id);
  const update = useUpdateTournament(tournament.id);
  const { choicesFor } = useSports();
  const [r, setR] = useState(() => rascunhoDe(tournament));
  const gravado = useMemo(() => JSON.stringify(paraGravar(rascunhoDe(tournament))), [tournament]);
  const mudou = JSON.stringify(paraGravar(r)) !== gravado;
  const usage = modQ.isSuccess ? listUsage(modQ.data) : null;

  const esportesDoTorneio = [...new Set([DEFAULT_SPORT, ...(modQ.data || []).map((m) => sportOf(m))])];
  const esportes = choicesFor(esportesDoTorneio);
  const [esporte, setEsporte] = useState(DEFAULT_SPORT);
  const opcoesNivel = modalityLevelOptions({ sport: esporte });
  const nivelPadrao = platform?.level?.[esporte]?.items || opcoesNivel.map((o) => o.value);

  const temFaixaPropria = (r.age || []).some((x) => typeof x !== 'string') || (modQ.data || []).some(isCustomAge);
  const chancelado = Boolean(tournament.federation_id);

  const erroPerguntas = questionsError(draftToQuestions(r.questions));

  const salvar = async () => {
    if (erroPerguntas) { toast.error(erroPerguntas); return; }
    try {
      await update.mutateAsync(paraGravar(r));
      toast.success(t('Listas salvas. As próximas modalidades já usam estas listas.'));
    } catch (err) {
      toast.error(err?.message || t('Não foi possível salvar as listas.'));
    }
  };

  return (
    <div className="space-y-6">
      <p className="max-w-3xl text-sm text-gray-500">
        {t('Escolha o que aparece ao criar ou editar uma modalidade. Tirar um item da lista não muda as modalidades que já o usam, e cada modalidade guarda a sua escolha.')}
      </p>
      {platformError && (
        <V2ErrorState inline title={t('Não deu para carregar o padrão da plataforma')} description={t('Enquanto isso, "Usar o padrão" mostra a lista de sempre.')} onRetry={retryPlatform} />
      )}
      {modQ.isError && (
        <p className="text-xs text-gray-500">{t('Não deu para conferir quais modalidades usam cada item.')}</p>
      )}

      <Card icon={Cake} title={t('Faixa etária')} dica="torneio-listas-idade"
        description={t('Como a idade é contada: {regra}. Isso se muda na aba Geral.', { regra: t(AGE_REF_LABELS[ageRefOf(tournament)]) })}
      >
        <ModeSwitch
          name="lista-idade"
          own={Boolean(r.age)}
          padraoTexto={platform?.age ? t('O padrão definido pela plataforma.') : t('Open, Sub-19, 35+, 50+, 60+ e 70+.')}
          onPadrao={() => setR((x) => ({ ...x, age: null }))}
          onPropria={() => setR((x) => ({ ...x, age: x.age || [...lists.age] }))}
        />
        {r.age && <AgeListEditor items={r.age} onChange={(age) => setR((x) => ({ ...x, age }))} usage={usage?.age} />}
        {chancelado && temFaixaPropria && (
          <p className="mt-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-medium text-amber-800">
            <strong>{t('Exceção à regra · faixa etária própria.')}</strong>{' '}
            {t('Este torneio tem chancela de federação: as modalidades com faixa própria acontecem normalmente, mas não pontuam no ranking oficial. As do catálogo pontuam como sempre.')}
          </p>
        )}
      </Card>

      <Card icon={Layers} title={t('Nível')} dica="torneio-listas-nivel"
        description={t('As categorias de nível de cada esporte do torneio.')}
      >
        {esportes.length > 1 && (
          <div className="mb-4"><SportPicker multiple={false} options={esportes} value={esporte} onChange={setEsporte} label={t('Esporte')} /></div>
        )}
        <ModeSwitch
          name="lista-nivel"
          own={Boolean(r.level[esporte])}
          padraoTexto={platform?.level?.[esporte] ? t('O padrão definido pela plataforma.') : t('As categorias de sempre do esporte.')}
          onPadrao={() => setR((x) => ({ ...x, level: { ...x.level, [esporte]: null } }))}
          onPropria={() => setR((x) => ({ ...x, level: { ...x.level, [esporte]: x.level[esporte] || [...nivelPadrao] } }))}
        />
        {r.level[esporte] && (
          <LevelListEditor
            key={esporte}
            items={r.level[esporte]}
            options={opcoesNivel}
            usage={usage?.level}
            onChange={(items) => setR((x) => ({ ...x, level: { ...x.level, [esporte]: items } }))}
          />
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card icon={Users2} title={t('Gênero')} dica="torneio-listas-genero" description={t('Quais aparecem no seletor.')}>
          <SubsetEditor
            legend={t('Gênero')}
            items={r.gender || GENDER_ITEMS}
            options={GENDER_ITEMS.map((v) => ({ value: v, label: GENDER_CATEGORY_LABELS[v] }))}
            usage={usage?.gender}
            onChange={(items) => setR((x) => ({ ...x, gender: items.length === GENDER_ITEMS.length ? null : items }))}
          />
        </Card>
        <Card icon={ListChecks} title={t('Formato')} dica="torneio-listas-formato" description={t('Quais aparecem no seletor.')}>
          <SubsetEditor
            legend={t('Formato')}
            items={r.format || FORMAT_ITEMS}
            options={FORMAT_ITEMS.map((v) => ({ value: v, label: v === FORMAT_TEAM ? t('Equipes') : MODALITY_FORMAT_LABELS[v] }))}
            usage={usage?.format}
            onChange={(items) => setR((x) => ({ ...x, format: items.length === FORMAT_ITEMS.length ? null : items }))}
          />
        </Card>
      </div>

      <Card icon={MessageSquareText} title={t('Perguntas da inscrição')} dica="torneio-listas-perguntas"
        description={t('Até {n} perguntas que aparecem no formulário de inscrição. As respostas saem na planilha da aba Inscrições.', { n: MAX_QUESTIONS })}
      >
        <QuestionsEditor draft={r.questions} onChange={(questions) => setR((x) => ({ ...x, questions }))} />
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {mudou && erroPerguntas && <span className="text-xs font-medium text-red-500">{erroPerguntas}</span>}
        {mudou && <span className="text-xs text-gray-500">{t('Há mudanças não salvas.')}</span>}
        {mudou && <V2Button type="button" variant="ghost" onClick={() => setR(rascunhoDe(tournament))}>{t('Desfazer')}</V2Button>}
        <V2Button type="button" onClick={salvar} disabled={!mudou || update.isPending} data-dica="torneio-listas-salvar">
          {update.isPending ? t('Salvando…') : t('Salvar listas')}
        </V2Button>
      </div>
    </div>
  );
}
