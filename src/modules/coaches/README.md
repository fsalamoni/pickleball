# `coaches/` — Produto do professor (Sistema A)

> **Sistema A**: professor = usuário real (uid). NÃO conflita com Arena V3
> **Sistema C** (`arena_classes` — aulas operadas por arena).
> Perfil público, diretório, residência em arena, agenda/aulas, roster de
> alunos, pacotes/créditos, biblioteca, loja, clínicas, validação de nível.

## Status

- **Páginas V2**: `V2Coaches` (diretório), `V2CoachProfile` (público),
  `V2CoachAgenda` (painel 2 níveis), `V2StudentLessons` (aulas do aluno)
- **Services**: 10+ — `coachService`, `coachAvailabilityService`,
  `coachLessonService`, `coachStudentService`, `coachPackageService`,
  `coachPackageSaleService`, `coachContentService`, `coachClinicService`,
  `coachClinicSignupService`, `coachLevelValidationService`,
  `coachProductService`, `coachArenaService`
- **Domain**: 9 arquivos puros testados (availability, clinic, coach,
  coachProduct, content, lesson, package, student, validation)
- **Tests**: 100+

## Fases (PR #68)

- **Fase A** (Agenda/aulas): `coach_availability` (janelas),
  `coach_lessons` (aulas marcadas), `coach_products` (loja)
- **Fase B** (Roster): `coach_students` (vínculo professor↔aluno),
  agenda de aulas por aluno
- **Fase C** (Pacotes/financeiro): `coach_packages` (pacotes),
  `coach_package_sales` (vendas com créditos restantes)
- **Fase D** (Biblioteca): `coach_content` (drills, vídeos, planos)

## Ondas adicionais

### Onda BV (2026-09-25) — a Agenda começa pelo que depende do professor

A aba Agenda do painel (`V2CoachAgenda`) abria com o **editor de
disponibilidade semanal** (configuração, muda pouco) e deixava os **pedidos de
aula esperando resposta** no fim, abaixo das aulas nas arenas e das quadras
reservadas. Só os pedidos têm prazo: o aluno está esperando para marcar.

Agora a ordem é **Próximas aulas → Aulas nas arenas → Disponibilidade semanal
→ Quadras reservadas**, e dentro das próximas aulas os pedidos solicitados vêm
primeiro (`upcomingRepliesFirst`, domínio em `domain/lesson.js`), com o selo
"N pedidos esperando a sua resposta" (`lessonsAwaitingReply`). Cada grupo
mantém a ordem por data. Zero banco.

### Wave B (Sprint 14, 2026-07-27) — página pública + painel

- **Curtir + Compartilhar** (`src/v2/components/coach/V2CoachActions.jsx`):
  mesma UI de `V2ArenaActions` (Heart + Share2).
  Coleção `coach_favorites/{uid_coachId}`. Reusa `qrcode` + `html-to-image`
  (lazy) para o card de share.
- **Calendário público** (`V2CoachAvailabilityCalendar.jsx`): 14 dias
  de slots livres via `generateWeekSlots`. Clicar em slot abre
  `RequestLessonDialog` com arena pré-selecionada.
- **`CoachAddArenaForm.jsx`**: professor pode buscar arena e criar
  vínculo `pending`. Arena aceita depois.
- **`CoachShareDialog.jsx`**: card de share com QR Code, WhatsApp,
  copy link, download PNG.
- **`RequestLessonDialog`** (pedido de aula): seletor de arena parceira
  (se o professor tem mais de uma residência ativa) e **só os horários
  livres** dos próximos 14 dias (`generateWeekSlots` sobre a disponibilidade
  menos os ocupados). Não há mais "Propor horário": data e hora digitadas
  deixavam pedir o que o professor não oferece. Sem horário livre, o diálogo
  **diz que não há** e oferece duas saídas: **mandar mensagem** ao professor
  (combinar outro horário) e **entrar na lista de espera**
  (`CoachWaitlistJoin`). Com horários, "Nenhum horário serve?" abre as mesmas
  duas saídas. Leitura que falhou mostra erro com "Tentar de novo", nunca
  "sem horários" (docs/27). Pedir a aula tira a pessoa da lista daquele
  professor. Cupom digitado e não aplicado avisa que não vai no pedido.
  🐞 Antes o professor sem horários publicados deixava o botão "Solicitar
  aula" apagado com tudo preenchido. Teste: `RequestLessonDialog.runtime.test.jsx`
  e e2e em `tests/e2e/logado.spec.js` (com e sem horários).
- **Lista de espera do professor** (`coach_waitlist/{coachId}_{uid}`,
  `domain/waitlist.js`, `services/waitlistService.js`,
  `hooks/useCoachWaitlist.js`): o aluno entra com preferências opcionais
  (manhã/tarde/noite, dias, recado) e o professor é avisado. **Quem avisa o
  aluno é o servidor** (`functions/coachWaitlist.js`): quando o professor
  abre janela nova ou tira uma folga futura (`onCoachAvailabilityWritten`) e
  quando uma aula confirmada futura é desfeita (`onCoachLessonWritten`); no
  máximo um aviso a cada 6 h por pessoa. O professor vê a lista em Agenda
  (`CoachWaitlistSection`) e uma linha em Hoje; o aluno vê "Esperando
  horário" em Minhas aulas (`MyCoachWaitlists`). Regra provada em
  `tests/rules/coachWaitlist.rules.test.js`.
- **Horários ocupados** (`coach_busy_slots/{coachId}`, público, só data e
  hora, sem aluno): mantido pelo servidor a cada escrita em `coach_lessons`
  e quando o professor salva a agenda; `getBusySlots` lê só ele. 🐞 Antes a
  tela consultava `coach_lessons` do professor, a regra recusava para quem
  não era aluno daquelas aulas e o horário já confirmado aparecia livre.

**Página pública sem botões de gestão** (item 3.2): removidos
"Adicionar arena", "Gerenciar biblioteca", "Minha agenda de aulas",
"Editar meu perfil". Mantém: "Ver perfil de atleta" + Like/Share +
"Solicitar aula".



- **Onda 7b**: `coach_leveling` (validação por professor) +
  `coach_clinics` (clínicas/workshops abertos)
- **Onda 7**: `partnership_mutual` (aceite mútuo professor↔arena)

## Schema (Firestore)

### `coaches/{uid}` (perfil público)
- `display_name`, `bio`, `hourly_rate`, `regions[]`, `modalities[]`,
  `certifications[]`, `accepting_students`, `active`
- `leveling_level`, `photos[]`, `cover_url`
- `linked_club_ids[]` (Fase 8a)

### `coach_arenas/{coachId_arenaId}` (id determinista — residência)
- `coach_id`, `arena_id`, `status` ('active'|'paused')
- `partnership_status` (Onda 7): 'invited'|'accepted'|'declined'|'ended'
- `weekly_schedule`, `notes`

### `coach_availability/{coachId}` (Fase A)
- `weekdays[]`, `start_time`, `end_time`, `location`
- `is_recurring`, `is_active`

### `coach_lessons/{lessonId}` (Fase A)
- `coach_id`, `student_ids[]` (vazio = aula aberta)
- `scheduled_at`, `duration_min`, `arena_id` (opcional)
- `booking_id` (FK → arena_bookings quando for aula em arena parceira)
- `status` ('scheduled'|'in_progress'|'completed'|'cancelled'|'no_show')
- `price`, `payment_status`, `notes`

### `coach_students/{coachId_studentId}` (Fase B, id determinista)
- `coach_id`, `student_id`, `student_name` (desnormalizado)
- `leveling_level`, `goals`, `notes`
- `status` ('invited'|'active'|'paused'|'ended') + `ended_at`, `ended_by`,
  `ended_reason`. O vínculo vale enquanto o professor for professor do aluno:
  qualquer um encerra; encerrado, só o aluno reativa (aceitando um novo
  convite) e o professor não apaga. Ver `domain/student.js`
  (`canSetStudentStatus`) e `docs/40-CENTRO-DE-TREINO.md`.

### `coach_packages/{packageId}` (Fase C)
- `coach_id`, `name`, `description`, `lesson_count`, `price`
- `validity_days`, `modality`, `leveling_level`, `active`

### `coach_package_sales/{saleId}` (Fase C)
- `package_id`, `coach_id`, `buyer_id`, `price_paid`, `payment_method`
- `lessons_remaining` (decrementa ao consumir)
- `status` ('active'|'expired'|'cancelled'), `purchased_at`, `expires_at`

### `coach_content/{contentId}` (Fase D)
- `coach_id`, `title`, `description`, `category` ('drill'|'video'|'plan'|'article')
- `content_url`, `thumbnail_url`, `leveling_level`
- `visibility` ('public'|'students_only')

### `coach_clinics/{clinicId}` (Onda 7b)
- `coach_id`, `coach_name`, `title`, `description`, `location`, `level`
- `date` (YYYY-MM-DD), `start`, `end` (HH:MM), `capacity`, `price`
- `status` ('open'|'cancelled'), `signup_count`, `created_at_ms`

### `coach_clinic_signups/{clinicId_athleteId}` (Onda 7b)
- `clinic_id`, `coach_id`, `athlete_id`, `athlete_name`, `created_at_ms`
- id determinístico; leitura pública (contagem de vagas), auto-inscrição do atleta

### `coach_level_validations/{coachId_studentId}` (Onda 7b)
- `coach_id`, `coach_name`, `student_id`, `student_name`
- `level_id`, `level_name`, `level_badge`, `note`, `created_at_ms`

### `coach_products/{productId}` (Fase A — loja)
- `coach_id`, `name`, `price`, `stock`, `image_url`, `category`, `active`

## Fluxos principais

### Aula avulsa em arena parceira
1. Professor agenda aula com `booking_type='coach_lesson'`
2. `coach_lessons/{id}` salva + `arena_bookings/{id}` com mesmo `booking_id`
3. Aluno vê aula no calendar da arena
4. Pode ingressar se aula for aberta (`student_ids` vazio + flag)

### Pacote de aulas
1. Professor cria `coach_packages/{id}` (5 aulas, R$ 250)
2. Aluno compra → `coach_package_sales/{id}` com `lessons_remaining=5`
3. A cada aula: decrementa `lessons_remaining`
4. Vencimento: `expires_at` baseado em `validity_days`

### Clínica
1. Professor cria `coach_clinics/{id}` (workshop aberto)
2. Alunos se inscrevem (`coach_clinic_signups`)
3. Capacidade atingida → status `full`
4. Após data → status `closed`

## Hooks expostos

```js
import { useCoach, useUpsertCoachProfile } from '@/modules/coaches/hooks/useCoaches';
import { useCoachLessons } from '@/modules/coaches/hooks/useLessons';
import { useCoachStudents } from '@/modules/coaches/hooks/useStudents';
import { useCoachPackages } from '@/modules/coaches/hooks/usePackages';
import { useCoachClinics } from '@/modules/coaches/hooks/useClinics';
import { useCoachContent } from '@/modules/coaches/hooks/useContent';
```

## Feature flags

- `COACH_DIRECTORY` — diretório de professores
- `COACH_RESIDENT` — residência em arena (vínculo)
- `COACH_LESSONS` — produto do professor (aulas, alunos, pacotes) — **master**
- `COACH_LEVELING` — validação de nível (Onda 7b)
- `COACH_CLINICS` — clínicas/workshops (Onda 7b)
- `PARTNERSHIP_MUTUAL` — aceite mútuo (Onda 7)

## Onde achar mais

- `docs/06-MODULES.md` § coaches
- `docs/09-UX-ANALYSIS/08-professor.md` — auditoria UX
- `docs/09-UX-ANALYSIS/14-professor-implementacao.md` — plano completo
- `docs/05-DATA-MODEL.md` § Professores

## Esportes (multi esportes, etapa 8)

O professor diz os esportes que ensina (`coaches.sports`, `sportsPatch`);
a lista filtra por esporte (`coachTeaches`); aula, clínica e pacote guardam
o esporte (`sport`, por `sportField`). Sem esporte é pickleball. Ver
`docs/62-MULTI-ESPORTES.md` §5N.
