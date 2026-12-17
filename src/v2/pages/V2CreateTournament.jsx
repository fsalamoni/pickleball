import React, { Suspense, lazy, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRight, CalendarDays, FileStack, Globe, Lock, ShieldCheck, Trophy } from 'lucide-react';
import { useAuth } from '@/core/lib/FirebaseAuthContext';
import { useCreateTournament, useMyTournaments, useDuplicateTournament } from '@/modules/tournament/hooks/useTournament';
import { listModalities } from '@/modules/tournament/services/modalityService';
import { useMyManagedArenas } from '@/modules/arenas/hooks/useArenas';
import {
  RULESET,
  RULESET_LABELS,
  TOURNAMENT_VISIBILITY,
  TOURNAMENT_VISIBILITY_LABELS,
} from '@/modules/tournament/domain/constants';
import {
  V2Button, V2Field, V2Input, V2SectionHeader, V2Select, V2Surface, V2BackLink, V2Page,
} from '@/v2/ui/primitives';
import { CompetitionCreateHero } from '@/v2/components/competition/CompetitionHero';
import { CompetitionTextField } from '@/v2/components/competition/CompetitionText';
import { CompetitionStepper, CompetitionWizardFooter } from '@/v2/components/competition/CompetitionNav';
import { useRoleConsent } from '@/v2/components/legal/useRoleConsent';
import V2TutorialLauncher from '@/v2/components/tutorial/V2TutorialLauncher';
import { TUTORIAL_ID } from '@/modules/help/domain/tutorials';
import { cn } from '@/core/lib/utils';
import { RegistrationScheduleFields, formatInstant, scheduleFromInputs, scheduleInputProblems, withPaymentDefault } from '@/v2/components/tournament/RegistrationSchedule';
import { localInputToMs } from '@/modules/tournament/domain/registrationWindow';
import { t, tk, fmtData } from '@/core/i18n';
import { useFeatureFlag } from '@/core/lib/FeatureFlagsContext';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { AGE_REF } from '@/modules/tournament/domain/tournamentLists';

// Só baixa o código da federação quando a tela vem da Central (`?federacao=`).
const FedTournamentOrigin = lazy(() => import('@/v2/components/federations/FedTournamentOrigin'));
const ClubTournamentOrigin = lazy(() => import('@/v2/components/clubs/ClubTournamentOrigin'));

const VISIBILITY_OPTIONS = [
  { value: TOURNAMENT_VISIBILITY.PUBLIC, title: tk('Público'), description: tk('Aparece na lista pública e aceita inscrições diretas.'), icon: Globe },
  { value: TOURNAMENT_VISIBILITY.PRIVATE, title: tk('Privado'), description: tk('Exige código de ingresso compartilhado pelo admin.'), icon: Lock },
];

function formatDatePreview(value) {
  if (!value) return t('A definir');
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? t('A definir') : fmtData(date, { day: '2-digit', month: 'short', year: 'numeric' });
}

const WIZARD_STEPS = [
  { id: 'identidade', label: tk('Identidade') },
  { id: 'acesso', label: tk('Acesso e regras') },
  { id: 'calendario', label: tk('Calendário') },
];

const MODOS = [
  { evento: false, title: tk('Torneio básico'), description: tk('Modalidades, inscrições, jogos e resultados. O de sempre.') },
  { evento: true, title: tk('Com ferramentas de evento'), description: tk('O torneio gerido como um evento: painel, equipe e tarefas, financeiro e contas, patrocinadores e fornecedores, local e quadras, programação e convites. Cada ferramenta liga e desliga depois.') },
];

export default function V2CreateTournament() {
  const navigate = useNavigate();
  const { isAuthAvailable, user } = useAuth();
  const createMutation = useCreateTournament();
  const listsOn = useFeatureFlag(FEATURE_FLAG.TOURNAMENT_LISTS);
  const wizardOn = true;
  const isPreview = import.meta.env.DEV && !isAuthAvailable;
  const [step, setStep] = useState(0);
  // `?arena=<id>`: veio da Central da arena ("Criar torneio aqui") — a arena
  // já chega escolhida como sede.
  const [params] = useSearchParams();
  const [form, setForm] = useState(() => ({
    name: '', description: '', city: '', state: '', venue: '',
    visibility: TOURNAMENT_VISIBILITY.PUBLIC, ruleset: RULESET.CBP,
    starts_at: '', ends_at: '',
    schedule: { opens: '', closes: '', payment: '' }, // abertura, encerramento e prazo de pagamento
    arena_id: params.get('arena') || '', // Sprint 4 ARE-14: arena vinculada (opcional)
  }));
  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  // `?federacao=<id>`: veio da Central da federação ("Criar torneio da federação").
  // Pronto (permissão, federação pública, categoria) ⇒ sai já como "Realizado pela".
  const fedId = params.get('federacao') || '';
  const [fedChoice, setFedChoice] = useState(null);
  // `?clube=<id>`: veio da Central do clube ("Criar torneio do clube"). Pronto (associação ligada e
  // permissão da diretoria esportiva) ⇒ o torneio sai marcado com `club_id`; senão, é um torneio comum.
  const clubId = params.get('clube') || '';
  const [clubChoice, setClubChoice] = useState(null);
  const roleConsent = useRoleConsent('termos-organizador');
  // "Torneio básico" (o de sempre) ou "com ferramentas de evento" (docs/65 §3): o
  // segundo nasce dentro de um evento de pessoa, com mural, financeiro, convites…
  // Só com a flag e fora dos caminhos de federação e clube, que têm a própria casa.
  const eventosOn = useFeatureFlag(FEATURE_FLAG.EVENTS_FOR_ALL);
  const podeEvento = eventosOn && !fedId && !clubId;
  const [comEvento, setComEvento] = useState(false);

  const isLastStep = step === WIZARD_STEPS.length - 1;
  const showStep = (idx) => !wizardOn || step === idx;

  function goNext() {
    if (step === 0 && !form.name.trim()) { toast.error(t('Informe o nome do torneio.')); return; }
    setStep((s) => Math.min(s + 1, WIZARD_STEPS.length - 1));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    // No modo assistente, "Enter"/submit em etapas intermediárias apenas avança.
    if (wizardOn && !isLastStep) { goNext(); return; }
    if (!form.name.trim()) { setStep(0); return toast.error(t('Informe o nome do torneio.')); }
    if (!roleConsent.guardBeforeSubmit()) return;
    const problemas = scheduleInputProblems(form.schedule);
    if (problemas.length) { setStep(WIZARD_STEPS.length - 1); return toast.error(problemas[0]); }
    try {
      const payload = {
        name: form.name, description: form.description, city: form.city, state: form.state, venue: form.venue,
        visibility: form.visibility, ruleset: form.ruleset,
        starts_at: form.starts_at || null, ends_at: form.ends_at || null,
        ...withPaymentDefault(scheduleFromInputs(form.schedule)),
        scoring: { ruleset: form.ruleset, win_by_two: true },
        arena_id: form.arena_id || null,
        ...(clubChoice || {}),
        // Torneio novo conta a idade no ano (31/12, USA Pickleball); a aba Geral troca (docs/26 §22).
        ...(listsOn ? { age_ref: AGE_REF.DEC31 } : {}),
      };
      const id = await createMutation.mutateAsync(payload);
      await roleConsent.recordAfterSuccess();
      if (fedChoice) {
        // O torneio já existe: falhando a federação, ele segue comum e o pedido (se gravado) fica em Chancelas.
        try {
          const { startFederationTournament } = await import('@/modules/federations/services/federationService');
          await startFederationTournament({ id, ...payload, creator_uid: user?.uid }, { ...fedChoice, uid: user?.uid });
          toast.success(t('Torneio criado e realizado pela {sigla}.', { sigla: fedChoice.federation.acronym || fedChoice.federation.name }));
        } catch (err) {
          toast.error(t('Torneio criado, mas a federação não foi aplicada: {erro}. Confira em Competições → Chancelas.', { erro: err?.message || t('erro desconhecido') }));
        }
        navigate(`/torneios/${id}`);
        return;
      }
      if (podeEvento && comEvento) {
        // O torneio já existe: falhando o evento, ele segue básico e o
        // "Gerir como evento" da aba Geral faz o mesmo depois.
        try {
          const { manageAction } = await import('@/modules/events/services/eventManageService');
          const res = await manageAction('pe_attach_tournament', { tournament_id: id });
          toast.success(t('Torneio criado dentro de um evento. Publique os dois quando estiverem prontos.'));
          navigate(`/eventos/${res.event_id}/gerir?aba=competicoes`);
          return;
        } catch (err) {
          toast.error(t('Torneio criado, mas o evento não foi criado: {erro}. Use "Gerir como evento" na aba Geral.', { erro: err?.message || t('erro desconhecido') }));
          navigate(`/torneios/${id}`);
          return;
        }
      }
      toast.success(t('Torneio criado como rascunho. Publique quando estiver pronto.'));
      navigate(`/torneios/${id}`);
    } catch (err) {
      toast.error(err.message || t('Falha ao criar torneio.'));
    }
  }

  const locationPreview = form.city
    ? `${form.city}${form.state ? ` / ${form.state.toUpperCase()}` : ''}${form.venue ? ` · ${form.venue}` : ''}`
    : t('Cidade e local ainda não definidos');

  return (
    <V2Page>
      <V2BackLink to="/torneios" className="mb-5">{t('Voltar aos torneios')}</V2BackLink>

      <TemplatePicker />

      <div className="grid gap-6 xl:grid-cols-[1.05fr,0.95fr]">
        {/* Hero + preview */}
        <CompetitionCreateHero
          eyebrow={t('Novo torneio')}
          title={t('Monte um torneio com cara de evento real.')}
          description={t('Configure identidade, acesso, regras e calendário. A prévia abaixo atualiza enquanto você preenche.')}
          preview={{
            name: form.name.trim() || t('Seu torneio ainda sem nome'),
            description: form.description.trim() || t('Adicione uma descrição para dar contexto a atletas e público.'),
            location: locationPreview,
            facts: [
              { icon: form.visibility === TOURNAMENT_VISIBILITY.PUBLIC ? Globe : Lock, label: t('Acesso'), value: TOURNAMENT_VISIBILITY_LABELS[form.visibility] },
              { icon: ShieldCheck, label: t('Regras'), value: RULESET_LABELS[form.ruleset] },
              { icon: Trophy, label: t('Inscrições até'), value: formatInstant(localInputToMs(form.schedule.closes)) || t('A definir') },
              { icon: CalendarDays, label: t('Datas'), value: `${formatDatePreview(form.starts_at)} → ${formatDatePreview(form.ends_at)}` },
            ],
          }}
        >
          {/* O tutorial completo (criação → modalidades → inscrições →
              sorteio → resultados) já aqui, para quem nunca montou um
              torneio. `autoOpen` desligado: quem chegou nesta tela veio
              fazer, não ler — mas a porta fica visível.
              Compartilha a mesma marca de "já vi" com o console de gestão. */}
          <V2TutorialLauncher
            tutorialId={TUTORIAL_ID.TOURNAMENT}
            label={t('Como funciona um torneio')}
            autoOpen={false}
            guia="criar-torneio"
          />
        </CompetitionCreateHero>

        {/* Form */}
        <V2Surface>
          <form onSubmit={handleSubmit} className="space-y-6">
            {isPreview && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-800">
                {t('Prévia local sem Firebase: a criação fica desabilitada neste ambiente.')}
              </div>
            )}

            {wizardOn && <CompetitionStepper steps={WIZARD_STEPS} current={step} onGo={setStep} dica="criar-torneio-etapas" />}

            {showStep(0) && (<>
            {podeEvento && (
              <fieldset data-dica="criar-torneio-modo" className="space-y-3">
                <legend className="mb-3 font-display text-lg font-bold text-ink">{t('Como você quer organizar?')}</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  {MODOS.map(({ evento, title, description }) => {
                    const active = comEvento === evento;
                    return (
                      <button key={title} type="button" aria-pressed={active} onClick={() => setComEvento(evento)}
                        className={cn('rounded-3xl border p-5 text-left transition-all', active ? 'border-acid bg-acid/10' : 'border-gray-200 bg-paper-pure hover:border-ink/30')}>
                        <div className="font-display text-lg font-bold text-ink">{t(title)}</div>
                        <p className="mt-2 text-sm leading-6 text-gray-500">{t(description)}</p>
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )}
            <V2SectionHeader eyebrow={t('Identidade')} title={t('Dados do evento')} titleClassName="text-xl" />
            <div data-dica="criar-torneio-nome">
              <V2Field label={t('Nome do torneio')} htmlFor="torneio-nome" required>
                <V2Input id="torneio-nome" value={form.name} onChange={(e) => set('name', e.target.value)} placeholder={t('Ex.: Open de Pickleball de Floripa')} />
              </V2Field>
            </div>
            <V2Field label={t('Descrição')} htmlFor="torneio-descricao" hint={t('Use a barra para títulos, negrito, listas e tabelas. Enter quebra a linha; uma linha em branco começa outro parágrafo.')}>
              <CompetitionTextField id="torneio-descricao" value={form.description} onChange={(v) => set('description', v)} placeholder={t('Apresentação do torneio e o que o atleta deve esperar.')} />
            </V2Field>
            <div className="grid gap-4 sm:grid-cols-[1fr,120px]">
              <V2Field label={t('Cidade')} htmlFor="torneio-cidade"><V2Input id="torneio-cidade" value={form.city} onChange={(e) => set('city', e.target.value)} /></V2Field>
              <V2Field label={t('UF')} htmlFor="torneio-uf"><V2Input id="torneio-uf" value={form.state} onChange={(e) => set('state', e.target.value)} maxLength={2} /></V2Field>
            </div>
            <V2Field label={t('Local (quadra/clube)')} htmlFor="torneio-local"><V2Input id="torneio-local" value={form.venue} onChange={(e) => set('venue', e.target.value)} /></V2Field>
            <ArenaSelectField value={form.arena_id} onChange={(v) => set('arena_id', v)} />
            {fedId && (
              <Suspense fallback={null}>
                <FedTournamentOrigin federationId={fedId} onChange={setFedChoice} />
              </Suspense>
            )}
            {clubId && (
              <Suspense fallback={null}>
                <ClubTournamentOrigin clubId={clubId} onChange={setClubChoice} />
              </Suspense>
            )}
            </>)}

            {showStep(1) && (<>
            <V2SectionHeader eyebrow={t('Acesso')} title={t('Quem encontra e como entra')} titleClassName="text-xl" />
            <div data-dica="criar-torneio-acesso" className="grid gap-3 sm:grid-cols-2">
              {VISIBILITY_OPTIONS.map(({ value, title, description, icon: Icon }) => {
                const active = form.visibility === value;
                return (
                  <button key={value} type="button" onClick={() => set('visibility', value)}
                    className={cn('rounded-3xl border p-5 text-left transition-all', active ? 'border-acid bg-acid/10' : 'border-gray-200 bg-paper-pure hover:border-ink/30')}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="font-display text-lg font-bold text-ink">{t(title)}</div>
                      <div className={cn('flex h-10 w-10 items-center justify-center rounded-2xl', active ? 'bg-acid text-ink' : 'bg-paper text-ink')}><Icon className="h-5 w-5" /></div>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-gray-500">{t(description)}</p>
                  </button>
                );
              })}
            </div>

            <V2SectionHeader eyebrow={t('Regras-base')} title={t('Base regulamentar')} titleClassName="text-xl" />
            <V2Field label={t('Conjunto de regras')} hint={t('Pontos por game e sets são definidos depois, em cada modalidade/fase.')}>
              <V2Select value={form.ruleset} onChange={(e) => set('ruleset', e.target.value)}>
                {Object.values(RULESET).map((r) => <option key={r} value={r}>{RULESET_LABELS[r]}</option>)}
              </V2Select>
            </V2Field>
            </>)}

            {showStep(2) && (<>
            <V2SectionHeader eyebrow={t('Calendário')} title={t('Janela do evento')} titleClassName="text-xl" />
            <div data-dica="criar-torneio-datas" className="grid gap-4 sm:grid-cols-2">
              <V2Field label={t('Início')} htmlFor="torneio-inicio"><V2Input id="torneio-inicio" type="date" value={form.starts_at} onChange={(e) => set('starts_at', e.target.value)} /></V2Field>
              <V2Field label={t('Fim')} htmlFor="torneio-fim"><V2Input id="torneio-fim" type="date" value={form.ends_at} onChange={(e) => set('ends_at', e.target.value)} /></V2Field>
            </div>
            <V2SectionHeader eyebrow={t('Inscrições')} title={t('Quando abrem e encerram')} titleClassName="text-xl" />
            <RegistrationScheduleFields value={form.schedule} onChange={(v) => set('schedule', v)} />
            <p className="rounded-2xl bg-gray-50 p-4 text-sm leading-6 text-gray-600">
              {t('O torneio nasce como rascunho: só você e os administradores dele o veem. Monte as modalidades e, quando estiver pronto, toque em "Publicar torneio".')}
            </p>
            </>)}

            {(!wizardOn || isLastStep) && roleConsent.field && (
              <div className="pt-2">{roleConsent.field}</div>
            )}

            {wizardOn ? (
              <CompetitionWizardFooter
                step={step}
                last={isLastStep}
                onCancel={() => navigate('/torneios')}
                onBack={() => setStep((s) => s - 1)}
                next={{ onClick: goNext, dica: 'criar-torneio-avancar' }}
                create={{ label: t('Criar torneio'), submit: true, busy: createMutation.isPending, disabled: isPreview, dica: 'criar-torneio-criar' }}
              />
            ) : (
              <div className="flex justify-end gap-2 pt-2">
                <V2Button type="button" variant="ghost" onClick={() => navigate('/torneios')}>{t('Cancelar')}</V2Button>
                <V2Button type="submit" disabled={createMutation.isPending || isPreview} data-dica="criar-torneio-criar">
                  {createMutation.isPending ? t('Criando…') : t('Criar torneio')} <ArrowRight className="h-4 w-4" />
                </V2Button>
              </div>
            )}
          </form>
        </V2Surface>
      </div>
    </V2Page>
  );
}

function TemplatePicker() {
  const navigate = useNavigate();
  const templatesOn = true;
  const { data: myTournaments = [] } = useMyTournaments();
  const duplicate = useDuplicateTournament();
  const [templateId, setTemplateId] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  const templates = (myTournaments || []).filter((tt) => tt.is_template);
  if (!templatesOn || templates.length === 0) return null;

  async function createFromTemplate() {
    const source = templates.find((tt) => tt.id === templateId);
    if (!source) { toast.error(t('Escolha um modelo.')); return; }
    setBusy(true);
    try {
      const modalities = await listModalities(source.id);
      const res = await duplicate.mutateAsync({
        source,
        copyDefinitions: true,
        name: name.trim() || `${source.name} (novo)`,
        modalities: (modalities || []).map((m) => ({ modality: m, copyRegistrations: false })),
      });
      toast.success(t('Torneio criado a partir do modelo.'));
      navigate(`/torneios/${res.tournamentId}`);
    } catch (err) {
      toast.error(err?.message || t('Não foi possível criar a partir do modelo.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <V2Surface className="mb-6 border-2 border-dashed border-acid/40">
      <div className="flex items-center gap-2">
        <FileStack className="h-5 w-5 text-ink" />
        <h2 className="font-display text-lg font-bold text-ink">{t('Criar a partir de um modelo')}</h2>
      </div>
      <p className="mt-1 text-sm text-gray-500">
        {t('Reaproveite a estrutura de um torneio marcado como modelo (definições e modalidades, sem inscritos).')}
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-[1fr,1fr,auto] sm:items-end">
        <V2Field label={t('Modelo')}>
          <V2Select value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
            <option value="">{t('— Escolher modelo —')}</option>
            {templates.map((tt) => <option key={tt.id} value={tt.id}>{tt.name}</option>)}
          </V2Select>
        </V2Field>
        <V2Field label={t('Nome do novo torneio')}>
          <V2Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Deixe em branco para usar o nome do modelo')} />
        </V2Field>
        <V2Button type="button" onClick={createFromTemplate} disabled={busy || !templateId}>
          {busy ? t('Criando…') : t('Criar do modelo')}
        </V2Button>
      </div>
    </V2Surface>
  );
}

function ArenaSelectField({ value, onChange }) {
  const { data: myArenas = [] } = useMyManagedArenas();
  if (myArenas.length === 0) return null;
  return (
    <V2Field label={t('Vincular a uma arena (opcional)')}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-2xl border border-gray-200 bg-paper px-4 py-3 text-sm outline-none focus-visible:ring-4 focus-visible:ring-acid/30"
      >
        <option value="">{t('— Nenhuma —')}</option>
        {myArenas.map((a) => (
          <option key={a.id} value={a.id}>{a.name}{a.city ? ` (${a.city})` : ''}</option>
        ))}
      </select>
    </V2Field>
  );
}
