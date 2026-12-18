# 48 — Permissões por perfil

> Conferido contra `firestore.rules` (4.396 linhas), `storage.rules`,
> `functions/index.js`, `src/core/lib/FirebaseAuthContext.jsx` e os hooks de
> papéis, em 2026-10-15. **A regra do Firestore é a defesa; a tela é
> conveniência** (princípio 10 do `CLAUDE.md`): esconder um botão não protege
> nada, e o que a regra permite a mais do que a tela oferece é permitido de
> verdade. Este documento diz, para cada perfil, o que o **servidor** garante
> e o que só a **tela** decide.
>
> Complementam este: [`15-DIA-DE-JOGO-PERMISSOES.md`](./15-DIA-DE-JOGO-PERMISSOES.md),
> [`20-SEGURANCA-E-PRIVACIDADE/04-CONTROLE-DE-ACESSO.md`](./20-SEGURANCA-E-PRIVACIDADE/04-CONTROLE-DE-ACESSO.md),
> [`17-ACESSOS-E-PODERES.md`](./20-SEGURANCA-E-PRIVACIDADE/17-ACESSOS-E-PODERES.md),
> [`18-CADASTROS-ADMIN.md`](./20-SEGURANCA-E-PRIVACIDADE/18-CADASTROS-ADMIN.md) e
> [`47-BACKEND-CLOUD-FUNCTIONS.md`](./47-BACKEND-CLOUD-FUNCTIONS.md).

## 1. Onde uma permissão pode ser aplicada

| Camada | Garantia | Exemplo |
|---|---|---|
| **`firestore.rules`** | Servidor. Vale para qualquer cliente, inclusive um que ignore a nossa tela | `allow write: if false` em `player_ratings` |
| **`storage.rules`** | Servidor, para arquivos | `uploads/{uid}/private/**` só do dono |
| **Cloud Function** | Servidor, com o Admin SDK (ignora as regras) — a função **confere o ator sozinha** | `adminDeleteAccounts` exige platform admin e, para executar, o e-mail do dono |
| **Só UI** | Nenhuma. Decide o que aparece | `useGameDayRoles`, `isCoach` no menu, `viewAsUser` |

Regra de leitura rápida: se a coluna "Onde é aplicado" diz **só UI**, o
servidor aceita a escrita de qualquer conta que passe pelas regras mais frouxas
do recurso.

## 2. Os perfis e como cada um é reconhecido

Um mesmo usuário acumula perfis (é atleta, organiza um dia de jogo e administra
um clube). Não há "tipo de conta" único; o papel nasce de **um documento** que
as regras consultam.

| Perfil | O que o define (fonte) | Helper da regra | Helper na tela |
|---|---|---|---|
| **Visitante (sem conta)** | `request.auth == null` | — | rotas públicas em `src/App.jsx` (`/p/:id`, `/torneios/:id/imprimir`, `/torneios/:id/telao`, `/c/:clubId`) |
| **Atleta (conta logada)** | `request.auth != null` | `isAuthed()`, `isOwner(uid)` | `useAuth()` |
| **Organizador de dia de jogo (criador)** | `game_days.created_by == uid` | `isGameDayOwnerOf(gdId)` | `isGameDayCreator` / `useGameDayRoles().ehCriador` |
| **Administrador nomeado do dia** | `uid in game_days.admin_uids` (o criador o nomeia) | `isGameDayAdminOf(gdId)` | `gameDayAdminUids`, `useGameDayRoles().ehAdmin` |
| **Participante de dia aberto** | `uid in member_uids` **e** `manage_mode == 'participants'` | `canManageGameDayOf(gdId)` | `canManageGameDay(..., { participants })` |
| **Admin de torneio** | documento `tournament_admins/{tid}_{uid}` (`role` `owner` ou `admin`); o criador (`tournaments.creator_uid`) ganha o `owner` ao criar | `isTournamentAdmin(tid)`, `isTournamentCreator(tid)` | `useIsTournamentAdmin(tid)` |
| **Membro de clube** | documento `club_members/{clubId}_{uid}` | `isClubMember(clubId)` | `useMyMembership(clubId)` |
| **Equipe de federação** (flag `federations`) | documento `federation_staff/{fedId}_{uid}` com o cargo e a cópia `perms` (cargos da federação em `staff_roles` ou os 8 de modelo; o presidente nasce admin master na aprovação; mandato vencido não dá poder, salvo ao último admin master) | `fedPerms(fedId)`, `fedHas(fedId, perm)`; o admin da plataforma só com `fedPlat(fedId)` | `useMyFederationRole(fedId)` |
| **Filiado de federação** | documento `federation_members/{fedId}_{uid}` (só o servidor cria) | `resource.data.user_id == uid` | `useMyMembership(fedId)` |
| **Admin de clube** | o mesmo documento com `role == 'admin'` (`CLUB_ROLE.ADMIN`); o criador do clube (`clubs.created_by`) é registrado como admin | `isClubAdmin(clubId)`, `isClubCreator(clubId)` | `membership.role === CLUB_ROLE.ADMIN` |
| **Gestor de arena** | documento `arena_managers/{arenaId}_{uid}` (`role` `owner` ou `manager`) | `isArenaManager(arenaId)` | `useMyManagedArenas()` |
| **Dono da arena** | `arenas.owner_id` + `arena_managers.role == 'owner'` | (`allow delete` do `arenas`, trava de `owner_id`) | — |
| **Professor** | existir `coaches/{uid}` (o próprio cria) | `isCoachUser(uid)` | `useCoach(uid)` → `isCoach` (só se a flag de aulas estiver ligada, `V2Layout.jsx`) |
| **Professor da casa (arena)** | `arena_coaches.user_id == uid` (só a arena escreve) | consulta em `arena_class_bookings` | `useMyCoachProfiles()` |
| **Aluno de professor** | `coach_students/{coach}_{aluno}.status == 'active'` | `hasActiveStudent`, `isActiveStudentOf` | — |
| **Equipe da arena (recepção, plantão)** | **não é um perfil de acesso**: `arena_settings.staff` é uma lista de nome/função/turno **sem conta** e sem telefone/e-mail (`staffOnDuty`) | — | `arenas/domain/operations.js` |
| **Vendedor do Mercado** | operar a chave do vendedor: `athlete_{uid}`, `coach_{uid}` (exige `coaches/{uid}`), `store_{uid}` (nasce `pending` até o admin aprovar) ou `arena_{arenaId}` (gestor da arena) | `isMarketOperator(key)` | — |
| **Admin da plataforma** | `users/{uid}.role == 'platform_admin'` (lido pela regra a cada checagem) | `isPlatformAdmin()` | `useAuth().isPlatformAdmin` |
| **Dono da plataforma** | e-mail **verificado** do token = `fsalamoni@gmail.com` | `isPlatformOwnerEmail()` | `isOwnerEmail` (`src/core/config/owners.js`) |

Detalhes que costumam surpreender:

- **`isPlatformAdmin()` custa uma leitura de `users/{uid}`** por checagem. A
  Cloud Function aceita também o custom claim `platform_admin`
  (`isPlatformAdminUser` em `functions/index.js`); as regras, **não** — só o
  documento.
- **Ninguém se promove.** Criar `users/{uid}` só nasce `role: 'user'` (exceto o
  e-mail do dono) e o dono do documento não escreve `role` nem
  `can_create_pools`. A única escrita de `role` pelo cliente é a **revogação**
  pelo dono, e só para `'user'` (assimétrica de propósito).
- **`can_create_pools` é legado**: as regras não o consultam (qualquer conta
  logada cria torneio — ver §4) e nenhuma tela o usa para esconder algo
  (`canCreatePools` só existe no contexto de autenticação e na aba de acessos
  do admin).
- **`viewAsUser` é só tela**: `isPlatformAdmin` do contexto fica `false`
  enquanto o admin "vê como usuário", mas **o servidor continua tratando-o
  como admin** (`isRealPlatformAdmin` não muda).
- **Conta suspensa/bloqueada**: `users.account_status` é escrito **só pelo
  servidor** (`adminSetAccountStatus`); a regra recusa o titular e o admin pelo
  cliente. O login é desligado no Firebase Auth e `FirebaseAuthContext` desloga
  a sessão aberta com o motivo.
- **Equipe da arena** com acesso de verdade é, na prática, **gestor**
  (`arena_managers`): não existe nível intermediário "recepcionista" nas
  regras. O totem e a chegada contornam isso com campos na reserva (§4).

## 3. Legenda da matriz

`✔` pode · `✖` não pode · `◐` parcial (ver nota) · `—` não se aplica.
Colunas: **Vis** visitante · **Atl** atleta logado · **OrgDJ** criador do dia de
jogo · **AdmDJ** administrador nomeado · **AdmT** admin de torneio · **AdmC**
admin de clube · **MemC** membro de clube · **GesA** gestor de arena · **Prof**
professor · **Vend** vendedor do Mercado · **Plat** admin da plataforma.
"Onde" = onde a regra é aplicada.

## 4. Matriz por recurso

### 4.1 Leitura aberta e o que exige login

| Recurso | Vis | Atl | Onde | Observação |
|---|---|---|---|---|
| Flags e configurações (`platform_settings/*`) | ✔ ler | ✔ ler | rules | escrita só `Plat` (`isPlatformAdmin()`) |
| Rankings (`player_ratings`, `player_skill_ratings`, `doubles_rankings`, `rating_history`, `skill_rating_history`, `sport_rankings`, `club_internal_*`) | ✔ ler | ✔ ler | rules | **escrita `✖` para todos, inclusive `Plat`** (as seis primeiras são uma regra só, de leitura; nenhuma escrita é concedida); só a Cloud Function escreve |
| Torneios não arquivados, modalidades, **inscrições**, jogos | ✔ ler | ✔ ler | rules | inscrição pública = nomes; o e-mail mora em `tournament_registrations/{rid}/private`. Torneio em **rascunho** (`status: 'draft'`) só o criador, `tournament_admins` e `Plat` leem; a LISTA precisa do filtro de status (`docs/56` §4) |
| Arenas, gestores, quadras, janelas, módulos ligados, vagas abertas, bloqueios | ✔ ler | ✔ ler | rules | `arena_managers` e `arenas` são públicos para leitura |
| Professores (`coaches`), validações de nível, clínicas, pacotes, disponibilidade | ✔ ler | ✔ ler | rules | — |
| Resultados publicados de dia de jogo (`club_event_games`) | ✔ ler | ✔ ler | rules | faz parte do ranking oficial |
| Clubes | ◐ só `is_public` | ✔ | rules | demais clubes: `isAuthed()` |
| Qualquer **escrita** | ✖ | — | rules | não há `allow write/create/update/delete: if true` |

Tudo o mais exige conta. O visitante só vê o que o `firestore.rules` abre com
`allow read: if true`; as telas públicas V1 (`/p/:id`, impressão, telão do
torneio, `/c/:clubId`) existem para isso.

### 4.2 Conta e dados pessoais

| Ação | Atl (titular) | Plat | Onde |
|---|---|---|---|
| Ler `users/{uid}` | ✔ o próprio | ✔ todos | rules (`isOwner` / `isPlatformAdmin`) |
| Editar o próprio perfil | ✔ exceto `role`, `can_create_pools`, `hidden*`, `account_status*`, `phone_verified_*`; `dupr_rating` só número de 2 a 8 (ou nulo) | — | rules (`duprOk`, também na correção do admin e no espelho) |
| Confirmar o celular (`phone_verified_number`) | ◐ só pelo código de 6 números | ✖ pelo cliente | **Cloud Function** `messagingUser` (+ rules recusam o cliente — senão mandaria mensagem paga para o número de outra pessoa) |
| Escolher canais de aviso (`notification_channels`) | ✔ o próprio | — | rules (campo do dono) |
| Criar o próprio avatar (callable `avatarAi`: `status`, `generate`, `last`) | ✔ conta logada, com a flag `avatar_creator`, o criador ligado e a chave salva; dentro do limite do dia e do mês da pessoa e do teto do mês da plataforma | ✔ (mesmos limites) | **servidor** (`functions/avatarAi.js`: flag, configuração, reserva em transação); `avatar_usage` e `avatar-ia/` sem regra (só o servidor) |
| Salvar, usar como foto e apagar o próprio avatar (`users.avatar`, imagens em `uploads/{uid}/avatar/`) | ✔ o próprio, com a flag `avatar_creator`; **voltar para a própria foto vale mesmo com a flag desligada** | — | rules (campo do dono; Storage: pasta do dono) + **só UI** para a flag — nenhuma regra nova (`docs/58-AVATARES.md`) |
| Ver o avatar de outra pessoa | ✔ conta logada, só quando ele é a foto do perfil (`athlete_profiles.avatar`: receita + imagem, nunca a foto guardada) | ✔ | rules do espelho público + `publicAvatar` na escrita |
| Corrigir cadastro de outro | ✖ | ◐ lista **fechada** de campos (nome, nascimento, telefone, cidade…); **nunca** `role`, privacidade (`*_public`, `directory_listed`) nem `email` | rules (`hasOnly`) + `adminUserEdit.js` na tela |
| Ocultar atleta (moderação) | ✖ | ✔ (`hidden*`) | rules |
| Suspender / bloquear / reativar | ✖ | ✔ via função | **Cloud Function** `adminSetAccountStatus` (+ rules recusam o cliente) |
| Revelar contato mascarado | ✖ | ✔ via função, com motivo; fica em `admin_access_logs` (só `Plat` lê; o titular não é avisado) | **Cloud Function** `adminSupportReveal` |
| Excluir cadastro / unificar histórico | ✖ | ◐ prévia: qualquer `Plat`; **executar: só o dono** (e-mail verificado) | **Cloud Function** `adminDeleteAccounts`, `adminMergeAccountHistory` |
| Ler `audit_logs` | ✖ | ✔ | rules (`create`: qualquer logado, mas `actor_id == uid`; nunca `update/delete`) |
| Promover alguém a admin | ✖ | ✖ | **só no console do Firebase** (nenhum caminho de cliente concede `role`) |
| Revogar o poder de outra conta | ✖ | ◐ **só o dono** (e-mail do token), resultado obrigatoriamente `role: 'user'` | rules |
| Envios ao DUPR (`dupr_submissions`) | ✔ lê os das partidas em que jogou ou que organizou | ✔ lê tudo; aprova, tenta de novo, apaga no DUPR e destrava pelo servidor | **Cloud Function** `duprIntegration` (`submissions_*`, confere `isPlatformAdmin`) + rules (leitura admin / `uids` / `organizer_uid`, escrita `false`) |
| Piloto do DUPR (`dupr_pilot_players`, `dupr_pilot_matches`) | ✘ | ✔ lê; cria jogadores e envia partidas de teste (UAT) pelo servidor | **Cloud Function** `duprIntegration` (`pilot_*`, confere `isPlatformAdmin`) + rules (leitura só admin, escrita `false`) |
| Conta DUPR (flag `dupr_official_sync`; no piloto, `dupr_policy.audience = admins`, só o admin da plataforma) | ✔ conecta/desconecta a própria; lê o próprio `dupr_links`. O selo `dupr_verified` e, com ele, o ID e o rating **só o servidor escreve** | ✔ lê `dupr_links` | **Cloud Function** `duprIntegration` + rules (`duprSeloIntacto`; `dupr_link_tokens` e `dupr_ids` fechados) |
| Diretório público do atleta (`athlete_profiles`) | ✔ o próprio escreve; qualquer logado lê. Telefone, e-mail e endereço só com a marca `*_public` no espelho **e** no `users/{uid}` | ✔ (contato só com a marca no espelho) | rules (`hidden*` só o admin; `contatosDoDonoPermitidos` / `contatosMarcados`) |
| Arquivos em `uploads/{uid}/**` | ✔ só o próprio grava (< 25 MB); `get` por qualquer logado; `list` só o dono | — | storage.rules |
| `uploads/{uid}/private/**` | ✔ só o dono lê/grava | ✖ | storage.rules (nem o admin) |
| `treino/{uid}/*`, `mercado/{uid}/*` | ✔ dono grava (tipo e tamanho conferidos, sem sobrescrever); `get` por logado | ✖ | storage.rules (comprovante `comprovante-*` do Mercado: o dono não apaga) |
| Carreira — `career_events` (flag `athlete_career`) | ✔ só o dono lê, cria, edita e apaga (id começa pelo uid e tem menos de 100 caracteres, também em `career_rank`); criar e editar exigem a flag **na regra** (`careerOn()`), ler e apagar não. PR 4: o **professor** com vínculo ATIVO lê o registro que o aluno lhe MANDOU (`shared_coach_id`, `coachSees`) — o DOCUMENTO inteiro: anotações (`notes`), link, duplas e fotos (`photos[].url` é link de download) inclusive, embora a tela do professor mostre só categorias, meta, foco e balanço (docs/54 §4.12) —, e o aluno só manda a professor ativo (`coachOk`); **deixar de mostrar** (só apagar `shared_coach_id`) vale mesmo com a flag desligada | ✖ pelo cliente (só a exclusão de conta, pelo servidor) | rules (`tests/rules/career.rules.test.js`) |
| Balanço do jogo — `training_debriefs` | ✔ só o dono cria, edita e lê (o admin lê e apaga). PR 4 da carreira: o **professor** com vínculo ATIVO lê o balanço do torneio que o aluno lhe mandou (`shared_coach_id`, `coachSees`); o dono só grava `shared_coach_id` de professor ativo (`coachOk`); a forma é conferida (nota 1–5, até 3 aspectos, `body`/`mind` inteiros, `evolution` da lista, `applied` com até 6 chaves) | ✖ pelo cliente | rules (`tests/rules/career.rules.test.js`, `training.rules.test.js`) |
| Carreira — `career_rank` (posição anotada, PR 4) | ✔ só o dono lê, cria, edita e apaga; criar e editar exigem a flag na regra | ✖ pelo cliente (só a exclusão de conta) | rules (`tests/rules/career.rules.test.js`) |
| Carreira — `career_partner` (a dupla confirma, PR 3) | ✔ o dono e a dupla citada **leem** o próprio lado; **ninguém grava pelo cliente** — pedir, responder, deixar a visão, decidir, retirar e denunciar são ações da função `career`, que confere: só o dono pede, só a dupla citada responde, os dois maiores de 18, a flag ligada; terceiro não lê | ✖ pelo cliente; a fila de denúncias e a moderação (com motivo, auditoria e aviso) pela função `career` (`queue`/`moderate`) | rules + servidor (`tests/rules/career.rules.test.js`, `functions/career.test.js`) |
| Carreira — `career_partner_reports` (a denúncia, fora do pedido) | ✔ quem denunciou **lê** as próprias; o denunciado e terceiros não; ninguém grava pelo cliente | ✖ pelo cliente; a fila (`queue`) e a decisão (`moderate`) pela função `career` | rules + servidor (`tests/rules/career.rules.test.js`, `functions/career.test.js`) |
| Carreira — `career_partner_invites` (convite à dupla sem conta, PR 6) | ✔ quem convidou **lê** os próprios; quem tem o link não lê o documento; **ninguém grava pelo cliente** — gerar, cancelar e aceitar são da função `career` (`invite_link`/`invite_cancel`/`invite_accept`): só o dono gera e cancela (maior de 18); aceita quem abriu o link, maior de 18, nunca o dono, e só se a dupla ainda estiver vazia (nunca troca uma conta) | ✖ pelo cliente | rules + servidor (`tests/rules/career.rules.test.js`, `functions/careerInvite.test.js`) |
| Carreira — `career_public` (a vitrine pública, PR 7) + Storage `carreira-publica/` | ✔ **quem tem conta lê** (o item e a foto; o Storage não lista; sem conta, não — como o perfil `/atleta/:uid`), sempre consultando por `uid ==` (listar a coleção inteira é recusado); com o **perfil oculto pela moderação** (`athlete_profiles.hidden`) só o dono e o admin leem o item; **ninguém grava pelo cliente** — publicar, tirar e o "sim" da dupla são ações da função `career` (`publish`/`unpublish`/`public_consent`): só o dono publica, maior de 18 (menor recebe a mesma resposta sem gravar), foto só da própria pasta, nome da dupla só com o consentimento dela (`public_fp`: vale para o torneio como ela o viu); os gatilhos refazem ou removem | ✔ lê (inclusive de perfil oculto); ✖ grava pelo cliente (só a exclusão de conta, pelo servidor) | rules + servidor (`tests/rules/career.rules.test.js`, `tests/rules/storage.rules.test.js`, `functions/careerPublic.test.js`) |
| Fotos da carreira — `carreira/{uid}/*` | ✔ só o dono lê, lista, apaga e cria (arquivo novo, `image/(webp\|jpeg\|png)` < 3 MB) | ✖ | storage.rules (nem o admin; a exclusão de conta apaga o prefixo) |

### 4.3 Dia de jogo (`game_days`) — detalhe em [`15`](./15-DIA-DE-JOGO-PERMISSOES.md)

| Ação | Atl | OrgDJ | AdmDJ | Participante (dia aberto) | GesA (dia da arena) | AdmC (dia do clube) | Plat | Onde |
|---|---|---|---|---|---|---|---|---|
| Criar dia | ✔ (`created_by == uid`) | — | — | — | ◐ só com `arena_id` de arena que gere | ◐ só com `club_id` de clube de que é **membro** | ✔ | rules |
| Ver dia | ◐ público, ou membro/criador, ou membro do clube dono | ✔ | ✔ | ✔ | ✔* | ✔ (membro) | ✔ | rules |
| Entrar / sair sozinho | ✔ em dia público; membro do clube em dia do clube | — | — | — | — | — | — | rules (a lista nova tem de ser a antiga ±exatamente a própria pessoa) |
| Operar partidas e participantes (sortear, criar jogo, lançar placar, substituir…) | ✖ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | rules (`canManageGameDayOf`) + `canManageGameDay` na tela |
| Configurar (editar, arquivar, modo de gestão, nomear admin) | ✖ | ✔ | ✖ | ✖ | ✔ | ✔ | ✔ | rules + `canConfigureGameDay` |
| Editar **grupos do Play** | ✖ | ✔ | ✔ (só `format == 'play'`, só chaves `play_groups`, `play_groups_policy`, `updated_at`; lista ≤ 10) | ✖ | ✔ | ✔ | ✔ | rules (cláusula estreita) + `canEditPlayGroups` |
| **Publicar no ranking** (`club_event_games`) | ✖ | ✔ | **✖** | ✖ | ✔ (`isArenaGameDayManagerOf`) | ✔ (`isClubAdmin(club_id)`, ou criador do evento do clube) | ✔ | rules (`create/update/delete`); a tela só mostra o card ao `podeConfigurar` |
| Apagar o dia | ✖ | ✔ | ✖ | ✖ | ✔ | ✔ | ✔ | rules |
| **Vincular o dia** a clube/arena (`link_*`) | ✖ | ◐ só quem criou, e só a clube que **administra** / arena que **gere**; desfazer é livre | ✖ | ✖ | ✖ (o vínculo não dá poder à arena sobre o dia) | ✖ (idem) | ✔ | rules (`lkOk`) + `canLinkGameDay`/`linkOptions` na tela |

| Ligar o **controle de linhas** de uma QUADRA / escolher o arranjo dela (`line_courts/court-N`) | ✖ | ✔ | ✔ | ✖ | ✔ | ✔ | ✔ | rules (`lineOrgOf` + `lcCfg`: id `court-N`, só `line_control`, `line_control_layout`, `updated_by` = quem grava, `updated_at`) + `canConfigureLineControl` (`podeConfigurarLinhas`) |
| Ser **câmera** da quadra (`line_cams`, `line_calls` create) | ◐ se está em `member_uids` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | rules (`lcGdCam`: só com `line_control == true` NAQUELA quadra, em nome próprio; formato `lcCam`/`lcCall`) |
| Gerar o **QR de câmera sem conta** (`line_invites` create/read/delete) | ✖ | ✔ | ✔ | ✖ | ✔ | ✔ | ✔ | rules (`lineOrgOf` + `lcInv`: id = hash de 64 hex, só `position`/`exp_ms`/`created_at`, validade ≤ 12 h); quem lê o QR filma SEM conta pela função `lineGuest`, que confere o convite, a quadra ligada e a flag a cada chamada (docs/53 §5c) |
| **Calibrar uma câmera pela central** e começar/pausar a análise dela (`line_calib` update: só `calib`/`calib_ms`/`snap_req_ms`/`run`/`run_ms`/`by`, apagando a foto) | ✖ | ✔ | ✔ | ✖ | ✔ | ✔ | ✔ | rules (`lineOrgOf` + `lcCalOrg`: em nome próprio, toda escrita apaga `snap`); a FOTO da quadra só a própria câmera grava (`lcCal`: com o controle ligado, em nome próprio, JPEG < 900 mil caracteres) e só ela e quem organiza leem (docs/53 §5d). **Ver ao vivo** (docs/53 §5e): quem organiza grava só a oferta `rtc_o` + `by` sem apagar a foto; a resposta `rtc_a`, só a câmera |
| Dar a **palavra final** num lance (`line_calls` update: só `decision`/`decided_by`/`decided_ms`) | ✖ | ✔ | ✔ | ✖ | ✔ | ✔ | ✔ | rules (`lineOrgOf` + `lcDec`: decisão em nome próprio, valor do tipo do lance) |
| Ver a **central** de linhas | ◐ quem vê o dia | ✔ | ✔ | ✔ | ✔* | ✔ | ✔ | rules (`canAccessGameDay`) |
| Limpar marcações | ✖ (só a própria câmera) | ✔ | ✔ | ✖ | ✔ | ✔ | ✔ | rules (`lineOrgOf`) |

**Controle de linhas na quadra de torneio** (`tournament_line_courts`, docs/53 §9): ligar a quadra, escolher o arranjo, ser câmera, dar a palavra final e limpar marcações — só a equipe do torneio (criador, administrador do torneio, gestor da arena sede, admin da plataforma), pela regra `tLineOrg`/`tLineCamOk`; ser câmera exige a quadra ligada e é em nome próprio. Acompanhar a central: qualquer conta logada.

**Admin da plataforma (Plat) no dia de outra pessoa (2026-11-03).** Até essa
data, o admin passava na regra do documento do dia, mas não nos participantes
nem nos jogos (`isGameDayAdminOf` não tinha `adm()`), e a tela não mostrava a
ele as configurações. Hoje ele passa nos três, e a tela mostra as configurações
com a opção `platformAdmin` de `gameDayRoles.js` (via `useGameDayRoles`). O
caminho de entrada é Painel admin → Torneios → Dias de jogo.

\* `canAccessGameDay` para um gestor de arena que não é criador nem membro depende de o dia ser público; todo dia de arena nasce público.

**Onde a regra é mais larga que a tela (Play).** Em `participants` (update) e
`games` (create/update/delete) a regra inclui `isPlayGameDayMember(gdId)`:
**qualquer membro de um dia no formato `play` opera a fila e os jogos, mesmo
com `manage_mode == 'owner_only'`**. A tela (`canManageGameDay`) segue o modo
de gestão e esconde os comandos; o servidor não. É herança do Play
colaborativo, anterior ao modo de gestão. Se quiser um Play realmente
restrito, é preciso mudar a regra — não adianta só esconder o botão.

O que **não** é delegável (e a tela não mostra): `created_by`, `admin_uids`,
`manage_mode`, `arena_id`, `club_id` — o `update` do administrador/participante
é limitado a `member_uids`, `invited_uids`, `updated_at`.

Evento de clube **legado** (`club_events/{id}/participants` e `games`): qualquer
**membro do clube** (`isEventClubMember`) cria/edita/apaga; não há trava de
organizador. Datas novas nascem como `game_days` (doc
[`25`](./25-DIA-DE-JOGO-COMO-MODULO.md)).

### 4.4 Torneio

| Ação | Atl | Criador | AdmT | Plat | Onde |
|---|---|---|---|---|---|
| Criar torneio | ✔ qualquer conta (`creator_uid == uid`); com `arena_id` de arena que **não** gere, nasce `arena_confirmed: false` | — | — | ✔ | rules (`tournamentArenaOk`). Nada exige `can_create_pools` |
| Editar torneio | ✖ | ✔ | ✔ (não troca `creator_uid`) | ✔ (abre a gestão de qualquer torneio: `useIsTournamentAdmin` diz sim) | rules |
| Escolher o que o público vê dos inscritos (`registrants_visibility`, flag `tournament_registrants_view`, docs/26 §23) | ✖ | ✔ | ✔ | ✔ | rules (edição do torneio); é escolha de tela — a inscrição segue com leitura pública |
| Ver na modalidade todas as inscrições (aguardando pagamento, lista de espera) | ◐ só a própria | ✔ | ✔ | ✔ | tela (`registrantsFor`); o banco já é de leitura pública |
| Publicar o rascunho / voltar para rascunho (sem inscrição ativa) | ✖ | ✔ | ✔ | ✔ | rules (edição do torneio); a conferência das inscrições é do serviço (`unpublishTournament`) |
| Inscrever-se (a própria pessoa) | ◐ só dentro da janela: `registrations_open`, ou `published` com a abertura vencida, e antes do encerramento | ✔ inscreve qualquer pessoa, a qualquer hora | ✔ idem | ✔ | rules (`tRegOpen`, relógio do servidor); serviço e tela dizem o motivo (`registrationBlockReason`) |
| Arquivar / desarquivar | ✖ | ✔ (só se `status == 'cancelled'`) | **✖** | ✔ | rules |
| Apagar torneio | ✖ | ✔ | ✖ | ✔ | rules |
| Ver torneio arquivado | ✖ | ✔ | ◐ não (a leitura só libera criador e `Plat`) | ✔ | rules |
| Modalidades, jogos, grupos (criar/editar/apagar) | ✖ | ✔ (é admin) | ✔ | ✔ | rules |
| Inscrever-se | ✔ (`created_by == uid`, nasce na fila/`pending_payment`; `confirmed` só sem taxa; sem `seed`) | — | ✔ inscreve qualquer um | ✔ | rules |
| Confirmar inscrição, cabeça de chave, apagar inscrição | ✖ | ✔ | ✔ | ✔ | rules |
| Check-in / desistir da própria inscrição | ◐ só **quem criou** a inscrição | — | ✔ | ✔ | rules (`created_by`) — o botão só aparece para quem pode (`selfCheckInState`) |
| Ler contato privado da inscrição | ◐ titular, dupla, quem criou | ✔ (organizador) | ✔ | ✔ | rules (`private/`) |
| Modalidade abaixo do mínimo: juntar, cancelar, manter, desfazer, reabrir (flag `tournament_format_patterns`, `docs/26` §21) | ✖ | ✔ | ✔ | ✔ | **Cloud Function** `tournamentFormats` (mexe nas inscrições de outras pessoas; o navegador nunca grava `closed`/`merge_log`); o "fazer sozinho" do encerramento é do servidor |
| Ler/gravar as respostas às perguntas da inscrição (`private/answers`, docs/26 §22.5) | ◐ titular, dupla, quem criou | ✔ (organizador) | ✔ | ✔ | rules (`private/`, a mesma do contato) |
| Ligar jogador provisório a uma conta | ✖ | ✔ | ✔ | ✔ | **Cloud Function** `tournamentLinkRegistrationAccount` (admin do torneio ou `Plat`) |
| Nomear / remover outro admin | ✖ | ✔ | ◐ a regra deixa **qualquer** admin criar, alterar e apagar documentos de `tournament_admins`, sem distinguir `owner` | ✔ | rules (`allow update, delete: isTournamentAdmin`) |
| Espelhar confronto de equipes em `club_event_games` | ✖ | ✔ | ✔ | ✔ | rules (`source == 'team_confrontation'`) |

### 4.4a Liga (flags `leagues_*`) — detalhe em [`57`](./57-LIGAS.md)

A regra só deixa LER (`leagues/**`, conta logada); toda escrita é a callable
`leagues`. "Org" = quem gere a liga: a lista `admins`, `Plat` e, pelo
organizador, `AdmC` do clube, `GesA` da arena ou a equipe `competitions` da federação.

| Ação | Atl | Org | Plat | Onde |
|---|---|---|---|---|
| Ver liga, divisões, inscritos e jogos | ✔ (também o rascunho, pelo link; as listas mostram só aberta/andamento/encerrada) | ✔ | ✔ | rules |
| Criar liga | ◐ só com a flag do grupo ligada e respondendo pelo organizador (si mesmo, clube que administra, arena que gere, perfil de professor, federação com `competitions`) | — | ✔ sem flag | **Cloud Function** `leagues` (`create`) |
| Editar, divisões, status, gerar rodadas, lançar placar, organização | ✖ | ✔ | ✔ | **Cloud Function** (`podeGerir`) |
| Inscrever-se | ◐ liga aberta, autoinscrição ligada, vaga, faixa de DUPR e categoria do perfil | ✔ inscreve qualquer um, também por exceção e sem conta | ✔ | **Cloud Function** (`register` / `entry_add`) |
| Sair da liga | ◐ só a própria inscrição | ✔ | ✔ | **Cloud Function** (`withdraw`) |

### 4.5 Clube

| Ação | Atl | MemC | AdmC | Criador do clube | Plat | Onde |
|---|---|---|---|---|---|---|
| Criar clube | ✔ (`created_by == uid`) | — | — | — | ✔ | rules |
| Ler clube | ◐ `isAuthed()` ou `is_public` | ✔ | ✔ | ✔ | ✔ | rules |
| Entrar como membro | ◐ só com **convite pendente** (`club_member_invites`) ou **código** válido (`club_code_joins`), ou sendo o criador | — | ✔ adiciona qualquer um | ✔ | ✔ | rules (`club_members` create) |
| Pedir ingresso | ✔ (`club_join_requests`, `status == 'pending'`, não-membro) | — | ✔ aprova/recusa | — | ✔ | rules |
| Editar clube, convidar, gerir membros | ✖ | ✖ | ✔ | — | ✔ | rules (`isClubAdmin`) |
| Apagar clube | ✖ | ✖ | ✖ | ✔ | ✔ | rules (`created_by`) |
| Sair do clube | — | ✔ apaga a própria associação | ✔ | — | ✔ | rules |
| Criar evento do clube | — | ✔ (`created_by == uid`) | ✔ | — | — | rules |
| Editar evento | — | ◐ evento **não privado**: qualquer membro edita; privado: criador, admin, convidado | ✔ | — | ✔ | rules (`club_events` update) |
| Dia de jogo do clube (módulo) | — | ✔ lê e entra/sai | ✔ organiza e publica | — | ✔ | rules (`isClubGameDayManagerOf`, `isClubGameDayMemberOf`) |
| Recalcular o ranking interno do clube | ✖ | ✖ | ✔ via função | — | ✔ (todos os clubes) | **Cloud Function** `recomputeOneClubInternalRanking` / `recomputeAllClubInternalRankings` |

### 4.5a Mural do evento e do dia de jogo (flag `event_wall`) — detalhe em [`59`](./59-EVENTOS.md) §3

`wall_posts`, `wall_comments` e `walls` não têm regra: toda leitura e escrita é a
callable `eventWall`, que confere a cada pedido (`functions/eventTargets.js`).
"Vê" = quem lê o evento ou o dia de jogo (as mesmas condições das regras deles);
"Participa" = convidado/membro no evento, inscrito/administrador/membro do clube
no dia; "Org" = criador, admin do clube e administradores do evento (evento,
docs/59 §8, enquanto forem membros do clube) ou criador, administrador
nomeado, gestor da arena e admin do clube (dia de jogo).

| Ação | Vê | Participa | Autor | Org | Plat | Onde |
|---|---|---|---|---|---|---|
| Ler o mural, curtir, denunciar | ✔ | ✔ | ✔ (não denuncia a própria) | ✔ | ✔ | **Cloud Function** |
| Publicar (texto e até 10 fotos da própria pasta) | ✖ | ◐ só com "todos publicam" | — | ✔ | ✔ | **Cloud Function** (`post`) |
| Comentar | ✖ | ◐ com comentários abertos | — | ✔ | ✔ | **Cloud Function** (`comment`) |
| Editar a publicação | — | — | ✔ | ✖ | ✖ | **Cloud Function** (`edit`) |
| Apagar publicação ou comentário | — | — | ✔ o próprio | ✔ qualquer um (avisa o autor, audita) | ✔ | **Cloud Function** |
| Fixar, devolver ao mural, ajustes | ✖ | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`pin`, `restore`, `settings`) |
| Ver publicação oculta por denúncias | ✖ | ✖ | ✔ a própria | ✔ | ✔ | **Cloud Function** (`list`) |

### 4.5b Convite por link do evento (flag `event_invite_links`) — detalhe em [`59`](./59-EVENTOS.md) §4

`event_invite_links` não tem regra: toda leitura e escrita é a callable
`eventInvite`. "Org" tem o sentido da tabela do mural. O que o link concede é
um convite comum (`event_invites`, `source: 'link'`): dali em diante valem as
regras do evento (`isEventInvitee`).

| Ação | Visitante sem conta | Conta com o link | Org | Plat | Onde |
|---|---|---|---|---|---|
| Gerar, trocar, desligar o link | ✖ | ✖ | ✔ (não no dia de arena, do jogo aberto ou arquivado) | ✔ | **Cloud Function** (`link_*`) |
| Ver título, quem convidou, local e próximas datas | ✔ | ✔ | ✔ | ✔ | **Cloud Function** (`peek`) |
| Ver o evento ou o dia de jogo do link, mesmo fora da lista de convidados (abrir o link com a conta já dá a passagem) | ✖ | ✔ | — | — | **Cloud Function** (`peek`, `date_join`) |
| Responder vou / talvez / não vou (vira convidado do evento) | ✖ | ✔ | — | — | **Cloud Function** (`respond`) |
| Entrar no dia de jogo do evento ou do atleta | ✖ | ✔ (só "vou"; sair é o "Sair" de sempre) | — | — | **Cloud Function** (`respond`, `date_join`) |
| Convidado de fora do clube dizer "vou" numa data com dia de jogo | — | ✔ convidado do evento (não na lista de espera; pelo id do evento vale sem a flag) | — | — | **Cloud Function** (`date_join`) |
| Convidado de fora do clube LER os dias de jogo do evento (qualquer convite, sem flag) | ✖ | ✔ convidado do evento | — | — | **Cloud Function** (gatilhos `eventInviteSeats`/`eventAdminsGameDay` e `eventManage` `role` põem em `member_uids` + `invited_uids`, docs/59 §4.2) |
| Mudar vagas, acompanhantes e prazo do evento de clube | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`seats_save`) |
| Ver vagas livres e o tamanho da fila | ✔ (pelo link, sem nomes) | ✔ quem vê o evento | ✔ | ✔ | **Cloud Function** (`peek`, `seats_get`) |
| Responder com acompanhantes, respeitando vagas e prazo | ✖ | ✔ quem vê o evento | — | — | **Cloud Function** (`attend`, `respond`) |
| Responder por um convidado (ele avisou por fora) | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`attend_for`, docs/59 §5.2) |
| Ligar e configurar o financeiro (categorias, extras, Pix, prazo, tesoureiros) | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`eventFinance` `save`) |
| Escolher a própria participação e informar "Já paguei" com comprovante | ✖ | ✔ quem participa (com o financeiro ligado) | ✔ | ✔ | **Cloud Function** (`choose`, `declare`) |
| Registrar, corrigir, estornar, dispensar, cancelar pagamento e montar a participação de alguém | ✖ | ✔ só o tesoureiro nomeado | ✔ | ✔ | **Cloud Function** (`pay`, `pay_edit` com motivo, `revert`, `waive`, `cancel`, `reopen`, `staff_set`) |
| Ver a lista de quem pagou e os comprovantes | ✖ | ✔ só o tesoureiro (e cada um o próprio) | ✔ | ✔ | **Cloud Function** (`get`, `proof`; a organização abrindo um comprovante fica na auditoria) |
| Ver o resumo (totais) do financeiro | ✖ | ✔ quem participa, só se a organização escolheu | ✔ | ✔ | **Cloud Function** (`get`) |
| Lançar, corrigir, estornar e confirmar receitas e despesas do evento (com anexo e previsão) | ✖ | ✔ só o tesoureiro nomeado | ✔ | ✔ | **Cloud Function** (`entry_add`, `entry_edit` com motivo, `entry_void`, `entry_settle`, `file`; anexo só de `evento-contas/{uid}/`) |
| Dividir as despesas entre as participações (rateio) | ✖ | ✔ só o tesoureiro nomeado | ✔ | ✔ | **Cloud Function** (`split_apply`, `split_clear`) |
| Fechar e reabrir as contas do evento | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`close`, `reopen_accounts` com motivo) |
| Ver a prestação de contas fechada (só totais e categorias) | ✖ | ✔ quem participa, só se a organização escolheu | ✔ | ✔ | **Cloud Function** (`get`) |
| TORNEIO (flag `tournament_bag`, docs/64) — ligar a sacola, escolher como cobrar (por modalidade ou pela tabela), Pix, link, tesoureiros | ✖ | ✖ | ✔ criador do torneio, `tournament_admins` | ✔ | **Cloud Function** (`eventFinance` `save`; subir a tabela de quem já pagou é recusado) |
| TORNEIO — ver a própria sacola e informar "Já paguei" | ✖ | ✔ quem tem inscrição que cobra (torneio publicado) | ✔ | ✔ | **Cloud Function** (`get`, `declare`); o preço sai das inscrições pelo servidor (`tournamentBagSync`) |
| TORNEIO — registrar pagamento, devolução, ajuste de valor, dispensar | ✖ | ✔ só o tesoureiro nomeado | ✔ | ✔ | **Cloud Function** (`pay`, `refund`, `staff_set` só ajuste com motivo, `waive`); a situação da inscrição muda pelo servidor |

As regras do `event_invites` ainda deixam o navegador gravar a resposta. Com
limite de vagas, o gatilho `eventInviteSeats` refaz a conta depois de cada
escrita: quem gravou "vou" direto num evento lotado vai para a lista de espera.

### 4.5b2 Evento de pessoa (flag `events_for_all`) — detalhe em [`65`](./65-TORNEIO-PAINEL-E-EVENTO.md) §2

`person_events` e `person_event_people` não têm regra: tudo pela callable
`eventManage` (ações `pe_*`). "Org" = quem criou (o "Organizado por" é só
atribuição e não dá poder). "Convidado" = quem tem ficha no evento.

| Ação | Conta qualquer | Convidado | Org | Plat | Onde |
|---|---|---|---|---|---|
| Criar evento (nasce rascunho) | ✔ com a flag | — | — | ✔ (mesmo sem a flag) | **Cloud Function** (`pe_create`) |
| Marcar "Organizado por" um clube, arena, professor ou federação | ✔ só o que administra / gere / é / tem permissão | — | ✔ | ✔ | **Cloud Function** (`organizadorDe`) |
| Ver o evento publicado e aberto a todos | ✔ | ✔ | ✔ | ✔ | **Cloud Function** (`pe_get`) |
| Ver o rascunho | ✖ | ✖ | ✔ | ✔ | **Cloud Function** |
| Ver o evento só para convidados | ✖ | ✔ | ✔ | ✔ | **Cloud Function** |
| Ver o evento oculto pela moderação | ✖ | ✖ | ✔ (com o motivo) | ✔ | **Cloud Function** |
| "Vou" / "Não vou" | ✔ (aberto e com vaga) | ✔ | ✔ | ✔ | **Cloud Function** (`pe_attend`, transação) |
| Editar, publicar, cancelar, excluir, convidar, tirar da lista | ✖ | ✖ | ✔ | ✔ | **Cloud Function** |
| Denunciar | ✔ (uma vez) | ✔ | — | — | **Cloud Function** (`pe_report`) |
| Ocultar / mostrar de novo (moderação) | ✖ | ✖ | ✖ | ✔ | **Cloud Function** (`pe_admin_hide`) |
| Ligar mural, configurar financeiro, gerar o convite por link (flags próprias) | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`eventWall`/`eventFinance`/`eventInvite`, alvo `person_event`) |
| Ler o mural | ✔ (se vê o evento) | ✔ | ✔ | ✔ | **Cloud Function** (`eventWall`) |
| Publicar no mural, escolher e pagar no financeiro | ✖ | ✔ só quem disse "Vou" | ✔ | ✔ | **Cloud Function** |
| Abrir o convite por link e responder | ✔ (com o evento publicado; o link dá a passagem ao "só para convidados") | ✔ | — | — | **Cloud Function** (`eventInvite` → `pe_attend`) |
| Voltar o torneio a básico (o servidor ainda aceita criar o torneio do evento, sem tela desde docs/65 §10) | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`pe_detach_tournament` / `pe_tournament`; docs/65 §3 e §10) |
| Ligar um torneio que já existe a um evento (sem tela desde docs/65 §10) | só quem criou o torneio, com a flag | — | — | ✔ | **Cloud Function** (`pe_attach_tournament`) |
| Editar a programação do evento; ver as atividades "só da organização" | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`pe_schedule`; `pe_get` filtra; docs/65 §3.4) |
| Pôr/tirar um dia de jogo no evento | ✖ | ✖ | ✔ (só dia que ela criou) | ✔ | **Cloud Function** (`pe_game_day_link`/`pe_game_day_unlink`; docs/65 §3.5) |
| Gerir o torneio do evento (modalidades, inscrições, sorteio) | ✖ | ✖ | ✔ (entra em `tournament_admins` com `source: 'person_event'`) | ✔ | **Regra** de sempre do torneio (`tournament_admins`) |

### 4.5b2 Ferramentas de organização do TORNEIO (flag `tournament_org_tools`) — detalhe em [`65`](./65-TORNEIO-PAINEL-E-EVENTO.md) §10

| Ação | Inscrito | Equipe do torneio (aceitou o convite) | Quem administra o torneio (criador, `tournament_admins`) | Admin da plataforma | Onde é imposta |
|---|---|---|---|---|---|
| Ligar/desligar as ferramentas (`tournaments.org_tools`) | ✖ | ✖ | ✔ | ✔ | **Regra** de sempre de `tournaments` |
| Ver e mover tarefas, ver a equipe | ✖ | ✔ (a tarefa dela; criar/mover todas só com a atribuição "tarefas") | ✔ (aparece na equipe com o selo) | ✔ | **Cloud Function** (`eventManage`, `team_*`/`task_*`, alvo `tournament`) |
| Chamar, editar e tirar gente da equipe | ✖ | só com "Montar a equipe", e só dando as atribuições que tem | ✔ | ✔ | **Cloud Function** (`team_member_*`, `cabeNasMinhas`) |
| Cada aba da gestão (Geral, Listas, Modalidades, Padrões, Inscrições, Sorteio, Resultados, Regulamento, Financeiro, Avisos, Patrocínio, Local, Premiação) | ✖ | ✔ só a aba cuja **atribuição** tem (pela função ou pela pessoa, sem limite) | ✔ | ✔ | **Regra** `tA(torneio, áreas)` sobre `tournament_staff` (só o servidor grava) + **Cloud Function** (`podeArea`/`temArea`) — docs/65 §10.4 |
| Admins do torneio, `org_tools`, chancela, arquivar, controle de linhas | ✖ | ✖ | ✔ | ✔ | **Regra** de sempre (`isTournamentAdmin`) |
| Avisos aos inscritos, lembretes, parceiros e contratos, local e pedido de quadras | ✖ | com a atribuição da aba | ✔ | ✔ | **Cloud Function** (`eventManage`, alvo `tournament`, com a flag) |
| Receber o aviso | ✔ (pelo grupo escolhido: inscritos, lista de espera, quem não pagou, de uma modalidade) | — | — | — | **Cloud Function** (`notice` em `eventOps.js`) |
| Premiação e brindes: ver, criar, editar, excluir (custo, quem paga, anotações) | ✖ | com "Premiação e brindes" | ✔ | ✔ | **Cloud Function** (`eventManage`, `awards_*`/`award_*`, com a flag) |
| Regulamento: editar o rascunho, enviar o PDF, enviar para aprovação | ✖ | com "Regulamento" | ✔ | ✔ | **Cloud Function** (`eventManage`, `reg_save`/`reg_submit`, com a flag) + **Storage** `torneio-regulamento/{uid}/` (só o dono, só PDF, até 10 MB) |
| Regulamento: aprovar, devolver, publicar errata | ✖ | ✖ | ✔ (com "exigir outra aprovação", são duas pessoas diferentes e uma é quem criou) | ✔ | **Cloud Function** (`reg_approve`/`reg_return`/`reg_errata`, `alvo.canModerate`) — docs/26 §28.1 |
| Regulamento de torneio chancelado: a federação aprova ou devolve cada versão | ✖ | ✖ | ✖ (a organização aprova a parte dela; a da federação é outra pessoa) | ✔ só com acesso justificado na federação | **Cloud Function** (`reg_fed_*`, `staffPerms` com `competitions` ou `admin` na federação que chancelou, flags `tournament_regulation` e `federations`) — docs/26 §28.3 |
| Modelo do regulamento (regras do dia e textos de conduta, imagem e casos omissos) | ✖ | ✖ | ✖ | ✔ | **Regra** de `platform_settings` (escreve só o admin) — Painel admin → Torneios → Modelo do regulamento; cada torneio copia ao salvar o primeiro rascunho, docs/26 §28.3 |
| Ler o regulamento publicado | ✔ (quem lê o torneio, até sem conta) | ✔ | ✔ | ✔ | **Cloud Function** sem login `tournamentRegulationPublic` (só torneio publicado e não arquivado, sem uid) + **Regra** de leitura de `tournaments` (`regulation_public`, gravado só pelo servidor) + link com token da cópia oficial — docs/26 §28.2 |
| Aceitar o regulamento na inscrição (`regulation_ack`) | ✔ só a própria inscrição, só a versão em vigor | ✖ (não aceita pelo atleta) | ✖ | ✖ | **Serviço** (`createRegistration` + `regulationAck`); a regra de criação aceita o campo de quem cria — é declaração, não trava |
| Ver a premiação marcada para a página (sem custo) | ✔ (quem lê o torneio) | ✔ | ✔ | ✔ | **Regra** de leitura de sempre de `tournaments` (`awards_public`, gravado pelo servidor e lido só por `awardsOf`, que confere o formato) |

### 4.5c Gerir evento e administradores do evento (flag `event_admins`) — detalhe em [`59`](./59-EVENTOS.md) §8

`event_admins` não tem regra: toda leitura e escrita é a callable `eventManage`.
"Dono" = quem criou o evento, admin do clube e `Plat`; "Adm" = administrador do
evento (qualquer conta nomeada pelo dono, do clube ou não; ou a pessoa de fora
chamada pelo e-mail, quando cria a conta com ele CONFIRMADO). As regras do
`club_events` não mudaram: a área "Gerir evento" é de tela, o papel vem do
servidor, e o administrador de fora do clube lê o evento pelo convite e o dia
de jogo por `member_uids`, os dois gravados pelo servidor.

| Ação | Participante | Tesoureiro | Adm | Dono | Plat | Onde |
|---|---|---|---|---|---|---|
| Abrir "Gerir evento" | ✖ | ✔ só o Financeiro | ✔ | ✔ | ✔ | **Cloud Function** (`eventManage` `role`) + tela |
| Ver a lista de administradores | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`role`) |
| Nomear e tirar administradores (até 10: membro do clube, atleta da plataforma ou pessoa de fora por nome e e-mail) | ✖ | ✖ | ✖ | ✔ | ✔ | **Cloud Function** (`admins_set`, `admin_email_add`/`admin_email_remove`, com a flag) |
| Convidar quem não está na plataforma (nome e e-mail) e ver esses convites | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`guest_email_*`, flag `event_invite_links`) |
| Organizar mural, convite por link, vagas, financeiro e contas | ✖ | financeiro | ✔ | ✔ | ✔ | **Cloud Function** (`resolveTarget`) |
| Configurar os dias de jogo do evento | ✖ | ✖ | ✔ (`game_days.admin_uids`, gravado pelo servidor) | ✔ | ✔ | rules (`isGameDayAdminOf`) |

Operação do dia (flag `event_operations`, docs/59 §9), `event_ops` sem regra:

| Ação | Participante | Tesoureiro | Adm | Dono | Plat | Onde |
|---|---|---|---|---|---|---|
| Marcar chegada, mandar aviso a um grupo, ligar lembretes, tarefas | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`eventManage`: `checkin`, `notify`, `reminders_set`, `task_*`) |
| Duplicar o evento (copiar os ajustes para o evento novo) | ✖ | ✖ | ✔ (de um evento que organiza; vira dono do novo) | ✔ | ✔ | **Cloud Function** (`copy_from`) |

No evento de PESSOA (docs/65 §4.3, flag `events_for_all`) valem a mesma
presença, avisos, lembretes e duplicar, com "Dono" = quem criou e "Adm" = até
10 contas que ele escolhe (`pe_admins_set`, `event_admins/person_event_{id}`).
O Adm organiza tudo (`alvoPessoa` → `canModerate`), mas só o Dono troca os
administradores e exclui o evento (`pe_delete`).

Equipe e tarefas (docs/65 §4; evento de clube com `event_operations`, evento de
pessoa com `events_for_all`), `event_ops.team*` e `event_tasks` sem regra. "Equipe" =
quem foi chamado para a equipe do evento (status `active`); o convidado só vê o convite:

| Ação | Participante | Equipe | Adm/organiza | Dono | Plat | Onde |
|---|---|---|---|---|---|---|
| Entrar em "Gerir evento" (só abas Equipe e Tarefas), mesmo sem ser do clube ou com o evento em rascunho | ✖ | ✔ | ✔ (todas) | ✔ | ✔ | **Cloud Function** (`role`/`pe_get` → `staff`) + tela |
| Chamar, editar e tirar pessoas da equipe; funções próprias; configurar o quadro; criar, editar e apagar tarefas; usar modelos | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`team_member_save`/`_remove`, `team_roles_save`, `team_board_save`, `team_task_save`/`_delete`, `team_template_apply`, `team_template_save`; os modelos guardados são só de quem guardou — `team_templates_mine`/`team_template_delete` leem e apagam pelo uid de quem chama, docs/65 §8.3) |
| Aceitar/recusar o convite; sair da equipe | ✖ | ✔ (só por si) | — | — | — | **Cloud Function** (`team_respond`, `team_member_remove`) |
| Ver as próprias tarefas e convites de todos os eventos (Minha área) | ✖ | ✔ (só os seus) | ✔ (só os seus) | ✔ | ✔ | **Cloud Function** (`team_mine`, pelo uid de quem chama) |
| Escolher os cartões do Painel do evento para toda a organização | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`panel_set`); esconder um cartão só para si é do navegador |
| Ver a equipe (sem o contato) e as tarefas | ✖ | ✔ | ✔ (com o contato) | ✔ | ✔ | **Cloud Function** (`team_get`) |
| Mover a tarefa e marcar os itens | ✖ | ✔ só nas que é responsável | ✔ | ✔ | ✔ | **Cloud Function** (`team_task_move`, `team_task_check`) |
| Criar, editar e apagar tarefas como equipe | ✖ | ✔ todas, se a função libera `tasks`; só as das modalidades que coordena | ✔ | ✔ | ✔ | **Cloud Function** (`team_task_save`/`_delete`, `podeMexerNasTarefas`; docs/65 §8.4) |
| Marcar a presença no dia como equipe | ✖ | ✔ se a função libera `checkin` | ✔ | ✔ | ✔ | **Cloud Function** (`checkin`, `checkin_people`) |
| Registrar pagamentos do evento como equipe | ✖ | ✔ se a função libera `finance` (vale como tesoureiro; não na sacola do torneio) | ✔ | ✔ | ✔ | **Cloud Function** (`eventFinance`, contexto `staff`) |
| Escolher o que cada função libera e quem coordena cada modalidade | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`team_roles_save` com `grants`, `team_member_save` com `modalities`) |

Local e reservas (docs/65 §6; flag `event_venue`), `event_venue` e
`event_court_requests` sem regra: o local e os pedidos só quem organiza
(`venue_*`, `court_request*`); a arena só vê e decide os pedidos que recebeu
quem a GERE (`arena_managers`, ações `arena_court_*`); a página do evento
mostra só `venue_public` (local, instruções e áreas), gravado pelo servidor.

Parceiros e contratos (docs/65 §5; flag `event_partners`), `event_partners` sem
regra. Ninguém de fora da organização lê: nem quem participa, nem a equipe (o
responsável é só avisado):

| Ação | Participante | Equipe | Adm/organiza | Dono | Plat | Onde |
|---|---|---|---|---|---|---|
| Ver os parceiros, valores, parcelas e contrapartidas | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`partners_list`) |
| Cadastrar, editar e apagar parceiro (apagar só sem parcela paga) | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`partner_save`, `partner_delete`) |
| Definir as cotas de patrocínio do evento | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`partner_tiers_save`; docs/65 §8.5) |
| Marcar parcela recebida/paga e contrapartida entregue (contas fechadas recusam o dinheiro) | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`partner_pay`, `partner_counterpart`) |
| Ver a vitrine de patrocínio (nome, cota, logo, site; só acordo fechado e marcado) | ✔ | ✔ | ✔ | ✔ | ✔ | quem lê o evento/torneio (campo `sponsors`, gravado só pelo servidor; docs/65 §5.3) |

Planejamento do evento (flag `format_planner`, docs/61 §12.5), `event_planner` sem regra:

| Ação | Participante | Tesoureiro | Adm | Dono | Plat | Onde |
|---|---|---|---|---|---|---|
| Guardar e ler o planejamento (turnos, quadras, turno de cada pessoa) e ligar a pergunta do turno; ver as respostas | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`planner_get`, `planner_save`) |
| Responder "Em que turno você joga?" e ver a própria resposta | ✔ (só por si, com a pergunta ligada) | ✔ | ✔ | ✔ | ✔ | **Cloud Function** (`planner_turns`, `planner_turn_set`) |

Jogos do evento (flag `event_games`, docs/59 §12). O torneio do evento é um
torneio comum: a escrita passa pelas regras de `tournaments` e filhos, pela
equipe em `tournament_admins` que o servidor mantém igual a quem organiza o
evento. Nenhuma regra nova.

| Ação | Participante | Tesoureiro | Adm | Dono | Plat | Onde |
|---|---|---|---|---|---|---|
| Criar o torneio do evento e entrar na equipe dele | ✖ | ✖ | ✔ | ✔ | ✔ | **Cloud Function** (`eventManage` `games_tournament`) |
| Modalidades, inscrições, sorteio e resultados do torneio do evento | ✖ | ✖ | ✔ (via `tournament_admins`, `source: 'club_event'`) | ✔ | ✔ | rules (`isTournamentAdmin`) |
| Ver as modalidades (classificação e jogos) e o telão do evento | ✔ (quem lê o evento; torneio fora do rascunho é público) | ✔ | ✔ | ✔ | ✔ | rules (leitura de `tournaments`/`club_events`) |
| Lançar placar e chamar jogos num dia de jogo do evento | ✔ (como em todo dia de jogo, conforme o modo de gestão) | — | ✔ | ✔ | ✔ | rules (`game_days`) |

### 4.6 Arena

| Ação | Atl | GesA (`manager`) | Dono (`owner`) | Plat | Onde |
|---|---|---|---|---|---|
| Criar arena | ✔ (`owner_id == uid`) | — | — | ✔ | rules |
| Registrar-se como dono em `arena_managers` | ✔ só o `owner_id` gravado na arena | — | — | ✔ | rules |
| Editar arena | ✖ | ✔ (não troca `owner_id`) | ✔ | ✔ | rules |
| Apagar arena | ✖ | ✖ | ✔ | ✔ | rules |
| Adicionar / remover gestor | ✖ | ✔ (não remove o vínculo do dono) | ✔ | ✔ | rules (`arena_managers`) |
| Quadras, janelas, bloqueios, módulos, vagas abertas, aulas, professores da casa, checklists, manutenção, estoque, cupons, campanhas | ✖ | ✔ | ✔ | ✔ | rules (`isArenaManager(arena_id)`) |
| `arena_settings` (inclui equipe, `coupon_costs`, marca interna) | ✖ nem ler | ✔ | ✔ | ✔ | rules (leitura só gestor/`Plat`) |
| Pedir reserva | ✔ só **pede** (`requested`; `confirmed` só se `allow_instant_booking`), sem preço acordado nem pagamento | ✔ cria reserva manual (`athlete_id` pode ser nulo) | ✔ | ✔ | rules (`bookingClientUpdateOk`) |
| Confirmar, precificar, marcar pagamento, decidir indicação | ✖ | ✔ | ✔ | ✔ | rules |
| Ler reservas | ◐ as próprias, as em que participa, a de que é professor, ou reserva **aberta** (`open_join`); das outras só a OCUPAÇÃO (quadra, horário, situação, sem quem reservou), pelo servidor (`arenaBookedSlots`) | ✔ todas da arena | ✔ | ✔ | rules |
| Chegada (check-in) na reserva | ✔ o titular | ✔ | ✔ | ✔ | rules: o mesmo `update` da reserva (zero regra nova); totem: só gestor escreve `arena_devices` |
| Entrar/sair do jogo aberto | ✔ **só a si mesmo** (`openSlotSelfJoinLeave`: contagem = lista, nunca acima das vagas) | ✔ | ✔ | ✔ | rules |
| Fila de espera | ✔ entrar (em nome próprio, no fim) e responder à própria chamada; ler a fila | ✔ tudo | ✔ | ✔ | rules; **quem chama o próximo é a Cloud Function** (`promoverProximo`) |
| Matricular-se em aula | ✔ (`user_id == uid`, `paid == false`) | ✔ cancela/remarca/marca pago | ✔ | ✔ | rules (`arena_class_bookings`) |
| Ler matrículas da aula | ◐ as próprias | ✔ | ✔ | ✔ | rules — o **professor da casa** (`arena_coaches.user_id`) lê as da aula dele, consultando por `coach_id` |
| Membro/carteira/pacote | ✖ escreve; ◐ lê o próprio | ✔ | ✔ | ✔ | rules (`arena_members`, `arena_wallets`: o atleta **pede**, a arena credita) |
| Vender pelo app (loja da arena) | ◐ compra; cria o próprio pagamento (`payer_id == uid`) | ✔ entrega/baixa estoque | ✔ | ✔ | rules (`arena_sales`, `arena_payments`) |

**Equipe da arena sem conta de gestor**: não há como dar a alguém "só a
recepção". Quem opera o balcão é gestor (acesso a tudo da arena, inclusive
`arena_settings`). A lista de plantão em `arena_settings.staff` é informativa.

**Módulos de arena (três camadas)**: a plataforma libera
(`platform_settings/arena_modules`, só `Plat` escreve), a arena ativa
(`arena_module_states`, gestor ou `Plat`) e a tela esconde o que está desligado
(`useArenaModules`, `ArenaModuleGuard`). A segunda e a terceira camadas **não
bloqueiam escrita** nas coleções do módulo: é conveniência de tela; o bloqueio de
quadra (reserva × bloqueio) não depende de flag.

### 4.7 Professor e aluno

| Ação | Atl | Prof (dono do perfil) | Aluno ativo | Plat | Onde |
|---|---|---|---|---|---|
| Criar/editar o próprio perfil `coaches/{uid}` | ✔ só o próprio uid | ✔ | — | ✔ | rules |
| Apagar perfil de professor | ✖ | ✖ | — | ✔ | rules |
| Pedir aula (`coach_lessons`) | ✔ como aluno (`isLessonStudentRequest`: solicitada, sem preço, cupom pendente) e cancelar a própria | ✔ cria/edita/apaga | ✔ | ✔ | rules |
| Ler aula | ◐ a própria | ✔ | ✔ | ✔ | rules |
| Horários ocupados (`coach_busy_slots`) | ✔ ler (público, sem aluno) | ✔ ler; ✖ escreve (só o servidor) | ✔ ler | ✔ ler | rules + servidor |
| Lista de espera (`coach_waitlist`) | ✔ entra (id `{coach}_{uid}`), edita só as preferências, sai | ✔ lê a própria e remove; ✖ cria | — | ✔ | rules (`isCoachWaitlistPrefs`); aviso só pelo servidor |
| Vínculo (`coach_students`) | ✖ cria | ✔ cria/convida (id `{coach}_{aluno}`), encerra | ✔ só **aceita** o convite (`invited` → `active`) ou encerra | ✔ | rules |
| Notas privadas do aluno (`coach_student_notes`) | ✖ | ✔ | ✖ | ✔ | rules |
| Selo de nível (`coach_level_validations`) | ✔ ler (público) | ✔ grava sobre **outra** pessoa, id `{coach}_{aluno}` | — | ✔ | rules |
| Treino/drill "só para alunos" | ✖ | ✔ autor | ✔ lê | ✔ | rules (`isActiveStudentOf`) |
| Cupons/campanhas de professor | ✖ | ✔ só se `coaches/{uid}` existe; o emissor não muda | — | ✔ | rules (`promo_*`, `isPromoIssuer`) |
| Aparecer como "Ensino" no menu | — | ◐ só **UI**: `isCoach` (flag de aulas + perfil) | — | — | `V2Layout.jsx` |

Centro de Treino (resumo): leitura do item = autor, público **aprovado** e não
oculto, compartilhado com você, "alunos" com vínculo ativo, ou `Plat`; criação
validada por formato/autoria/revisão; só o admin modera. Detalhe em
[`40-CENTRO-DE-TREINO.md`](./40-CENTRO-DE-TREINO.md).

### 4.8 Mercado (flag `marketplace`)

| Ação | Atl (comprador) | Vend (opera a chave) | Plat | Onde |
|---|---|---|---|---|
| Ler anúncio | ✔ `active`/`sold_out` | ✔ todos os seus | ✔ | rules |
| Abrir vendedor | ✔ `athlete_{uid}`; `coach_{uid}` exige `coaches/{uid}`; `arena_*` exige ser gestor; `store_{uid}` nasce **pendente** | ✔ | ✔ aprova | rules (flag ligada) |
| Criar/editar anúncio | ✖ | ✔ (campos de confiança travados: moderação, vendas, reputação, `source`) | ✔ | rules (`marketListingLocked`) |
| Ler/gravar Pix, telefone, CNPJ (`market_sellers/*/private/data`) | ✖ | ✔ | ✔ | rules |
| Pedido, oferta, avaliação, disputa — **escrever** | ✖ | ✖ | ✖ | rules: `allow write: if false`; **só a Cloud Function** (§8 do doc 47) |
| Ler pedido | ✔ o próprio | ✔ da sua chave | ✔ | rules |
| Ler endereço de entrega | ✔ o próprio | ◐ só depois do aceite (`shipping_visible`) | ✔ | rules |
| Aceitar/recusar/enviar/entregar | ✖ | ✔ (servidor confere o papel por ação) | — | **Cloud Function** `marketOrderAction` |
| Confirmar recebimento, abrir disputa | ✔ comprador | ✖ | — | **Cloud Function** |
| Resolver disputa / cancelar por admin | ✖ | ✖ | ✔ | **Cloud Function** (papel `admin`) |
| Comprar de si mesmo | ✖ | ✖ | — | **Cloud Function** `marketPlaceOrders` |
| Responder avaliação revelada | ✖ | ✔ (só `reply`) | — | rules |
| Denunciar anúncio | ✔ (um por pessoa; não de si mesmo) | ✖ | ✔ trata | rules |
| Qualquer escrita com o Mercado desligado | ✖ | ✖ | ◐ | rules (`marketOn()`) e funções (`enabled`) |

### 4.8a Federações (flag `federations`) — detalhe em [`50`](./50-FEDERACAO.md)

| Ação | Visitante | Atl (conta) | Filiado (o próprio) | Equipe | Plat | Onde |
|---|---|---|---|---|---|---|
| Ler federação aprovada **e publicada** e planos | ✔ | ✔ | ✔ | ✔ | ✔ | rules (`fedPublic`) |
| Ler federação aprovada e ainda **oculta** (planos, notícias, atos e eventos públicos, cursos, clubes filiados) | ✖ | ✖ | ✔ filiado ativo | ✔ qualquer permissão | ✔ (o documento; o resto com acesso justificado) | rules (`fedSees`) |
| Publicar / tirar do ar | ✖ | ✖ | ✖ | ✔ `admin`, só aprovada | ✔ com acesso justificado | rules (`published` booleano) |
| Pedidos de fora com a federação oculta (filiação, transferência, clube/arena, chancela, cupom, campanha, loja, agenda assinável) | ✖ | ✖ | ✖ | ✖ (a equipe segue estruturando) | ✖ | rules (`fedPublic`) + **Cloud Functions** (`publicada`) |
| Ler federação pendente/recusada/suspensa | ✖ | ◐ só quem pediu | — | ✔ `admin` | ✔ | rules |
| Pedir a abertura | ✖ | ✔ (`status: 'pending'`, selos falsos, sem campos travados) | — | — | — | rules (flag ligada) |
| Ler/gravar CNPJ, razão social (`private/data`) | ✖ | ◐ quem pediu, enquanto pendente | ✖ | ✔ `admin` | ✔ | rules |
| Aprovar, recusar, suspender, selos "Verificada"/"Oficial" | ✖ | ✖ | ✖ | ✖ | ✔ | **Cloud Function** `federationReview` |
| Editar página, Pix, marca, módulos | ✖ | ✖ | ✖ | ✔ `admin` (nunca `fedLocked()`; nome/sigla/endereço/nível revalidados); o esporte (`sport`) também está em `fedLocked()`; `finance` só o Pix (`payment`) | ✔ | rules |
| Ler a equipe da federação | ✖ | ◐ federação aprovada | ✔ | ✔ | ✔ | rules (a diretoria é pública na página; anônimo não lê) |
| Criar/editar plano | ✖ | ✖ | ✖ | ✔ `admin` ou `finance` (federação aprovada) | ✔ | rules; apagar só Plat |
| Montar cargos, mexer em admin master, passar a administração | ✖ | ✖ | ✖ | ✔ admin master | ✔ com acesso justificado | **Cloud Function** `federationStaff` |
| Nomear, prorrogar mandato, tirar da equipe | ✖ | ✖ | ✖ | ✔ admin master; `staff` só em cargo não master, nunca em si, só com permissões que tem | ✔ com acesso justificado | **Cloud Function** `federationStaff` (nunca fica sem admin master) |
| Sair da equipe | — | — | — | ✔ o próprio (o último admin master não) | — | **Cloud Function** `federationStaff` |
| Entrar na Central de uma federação (escrever, ler CPF/sanções) | ✖ | ✖ | ✖ | — | ◐ com motivo e prazo (1–8 h), registrado em `admin_access_logs` | **Cloud Function** `federationAdminAccess` + rules `fedPlat` |
| Ler documento do acervo publicado e público | ✔ | ✔ | ✔ | ✔ | ✔ | rules |
| Ler documento do acervo "só filiados" | ✖ | ✖ | ◐ filiação `active` | ✔ qualquer cargo | ◐ com acesso justificado | rules + `file` da **Cloud Function** `federationAcervo` (arquivo restrito ≤ 9 MB) |
| Ler documento do acervo "só a equipe" | ✖ | ✖ | ✖ | ✔ qualquer cargo | ◐ com acesso justificado | rules |
| Ler rascunho ou documento retirado do ar | ✖ | ✖ | ✖ | ✔ `docs`/`admin` | ◐ com acesso justificado | rules |
| Criar/editar/apagar rascunho, publicar, retificar, mudar visibilidade | ✖ | ✖ | ✖ | ✔ `docs`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationAcervo` (rules `write: if false`; `doc_numbers` em `fedLocked()`) |
| Retirar documento do ar | ✖ | ✖ | ✖ | ✔ `admin` (motivo ≥ 20 letras) | ◐ com acesso justificado | **Cloud Function** `federationAcervo` |
| Enviar arquivo de rascunho do acervo | ✖ | ✔ só à própria pasta `federacao-acervo/{uid}/` (tipo e teto) | — | — | — | storage.rules (o servidor só aceita do próprio uid) |
| Seguir / deixar de seguir o acervo e o calendário (aviso de ato novo e de evento marcado, remarcado, adiado ou cancelado) | ✖ | ✔ só a si mesmo, com o acervo ou o calendário ligado | ✔ | ✔ | — | rules `federation_followers`; o aviso sai das **Cloud Functions** `federationAcervo` e `federationAgenda` só para quem pode ler o ato ou o evento |
| Ler evento do calendário público (e assinar a agenda .ics) | ✔ | ✔ | ✔ | ✔ | ✔ | rules `federation_events`; o ICS é da função `federationAgendaFeed` (só eventos públicos e torneios chancelados) |
| Ler evento do calendário "só filiados" | ✖ | ✖ | ◐ filiação `active` | ✔ qualquer cargo | ◐ com acesso justificado | rules |
| Ler evento do calendário "só a equipe" | ✖ | ✖ | ✖ | ✔ qualquer cargo | ◐ com acesso justificado | rules |
| Marcar, editar, adiar, cancelar evento; apagar o nunca divulgado | ✖ | ✖ | ✖ | ✔ `docs`/`admin` (todos); `competitions` só a agenda esportiva | ◐ com acesso justificado | **Cloud Function** `federationAgenda` (rules `write: if false`; motivo obrigatório ao mexer no que já foi divulgado) |
| Convocar reunião/assembleia (pauta, edital, quórum) e registrar ou corrigir o resultado | ✖ | ✖ | ✖ | ✔ `docs`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationAgenda` (`convene`/`record`; motivo ao mudar o divulgado; a leitura segue a visibilidade do evento) |
| Ler orçamento e prestação de contas **publicados** (módulo `accounts`) | ✔ | ✔ | ✔ | ✔ | ✔ | rules `federation_budgets`/`federation_account_reports` (`pub == true` + `fedSees` + módulo ligado) |
| Ler orçamento em rascunho, lançamentos e prestação em andamento | ✖ | ✖ | ✖ | ✔ `finance`/`fiscal`/`admin` | ◐ com acesso justificado | rules (`fedAcc`); `federation_ledger` nunca é público |
| Montar o orçamento, lançar/estornar, importar o extrato bancário, preparar, enviar e publicar a prestação de contas | ✖ | ✖ | ✖ | ✔ `finance`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationAccounts` (rules `write: if false`; período com prestação enviada fechado) |
| Dar o parecer do conselho fiscal | ✖ | ✖ | ✖ | ✔ `fiscal` (o `admin` também, registrado como dele) | ◐ com acesso justificado | **Cloud Function** `federationAccounts` (`opinion`) |
| Ler as cobranças da federação para conferir as contas | ✖ | ✖ | ◐ só as próprias | ✔ `finance`/`members`/`admin`/`fiscal`; `competitions` só a taxa de chancela (`origin: 'sanction'`) | ◐ com acesso justificado | rules `federation_charges` (`fedAny`) |
| Enviar anexo de lançamento ou demonstração | ✖ | ✔ só à própria pasta `federacao-contas/{uid}/` (PDF/imagem ≤ 9 MB) | — | — | — | storage.rules (o servidor só aceita do próprio uid) |
| Ler comentários de documento publicado ou evento | ◐ se o alvo é público | ◐ se pode ler o alvo | ◐ se pode ler o alvo | ✔ qualquer cargo (ocultos só `docs`/`admin`) | ◐ com acesso justificado | **Cloud Function** `federationCommentsList` (a mesma régua da leitura do alvo; sem uid); rules `federation_comments`: só o autor lê direto |
| Comentar, denunciar comentário de outra pessoa, apagar o próprio | ✖ | ◐ se pode ler o alvo e os comentários estão abertos | ◐ idem | ◐ idem | — | **Cloud Function** `federationComments` (texto 3–1.000, 30 s entre comentários, 10 por dia; 3 denúncias ocultam); rules `write: if false` |
| Responder oficialmente, ocultar com motivo, reabrir, abrir/fechar/consulta pública, ver a fila | ✖ | ✖ | ✖ | ✔ `docs`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationComments` (auditado); `federation_comment_reports`: ninguém lê nem grava |
| Ver o quadro público de arbitragem e quem apita os eventos públicos (nome, nível, cidade, função — nunca valor, nota ou conflito) | ✔ | ✔ | ✔ | ✔ | ✔ | **Cloud Function** `federationRefereesPublic` (federação oculta: só equipe e filiado ativo) |
| Definir o nível oficial e decidir o pedido de revisão; registrar e acompanhar ocorrência do seguro (`docs/50` §30) | ✖ | ◐ pede revisão do próprio nível, muda as próprias autorizações e registra ocorrência sua (ou do dependente) | ◐ idem | ✔ `members`/`competitions` (apólice: `admin`) | ◐ com acesso justificado | **Cloud Function** `federationRegularity`; `docs_state`/`docs_block`/`official_level`/`consents` só o servidor grava |
| Ler ocorrência do seguro | ✖ | ◐ a própria, a do dependente e a que registrou | ◐ idem | ◐ `members`/`competitions`/`admin` (o financeiro, não) | ◐ com acesso justificado | rules `federation_incidents` (`write: if false`) |
| Ler o próprio cadastro no quadro e as próprias escalas (diária, avaliação, súmula) | ✖ | ◐ o árbitro, só os seus | ◐ idem | ✔ `courses`/`admin`: todos | ◐ com acesso justificado | rules `federation_referees`/`federation_assignments` (`write: if false`); as notas (`private/staff`) só a equipe |
| Responder à convocação (com conflito de interesse), enviar súmula, marcar disponibilidade e aparecer no quadro público | ✖ | ◐ o árbitro, nas próprias escalas | ◐ idem | — | — | **Cloud Function** `federationReferees` (`respond`/`report`/`self`; a equipe do evento só com `crew_visible`) |
| Quadro, escalar, substituir, cancelar, fechar evento, avaliar, pagar diárias, regras e níveis | ✖ | ✖ | ✖ | ✔ `courses`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationReferees` (módulo `referees` ligado) |
| Avaliar a equipe de arbitragem do evento como avaliador escalado; pedir promoção de nível | ✖ | ◐ o avaliador confirmado, só a equipe do próprio evento (nunca a si mesmo nem sobrescrevendo outra pessoa); o árbitro ativo pede a própria promoção com os requisitos cumpridos | ◐ idem | ✔ `courses`/`admin` promovem ou recusam com motivo | ◐ com acesso justificado | **Cloud Function** `federationReferees` (`evaluate`, `evaluator_crew`, `promotion_request`, `promotion_decline`; `docs/50` §40) |
| Ler eleição publicada e as chapas aceitas | ◐ se a federação está publicada e o módulo ligado | ◐ idem | ✔ | ✔ | ◐ com acesso justificado | rules `federation_elections`/`federation_candidacies` (`public == true` + `fedSees`); rascunho só o admin e a comissão |
| Criar, publicar, cancelar eleição; nomear a comissão; levar os eleitos à governança | ✖ | ✖ | ✖ | ✔ `admin` | ◐ com acesso justificado | **Cloud Function** `federationElections` (rules `write: if false`) |
| Conduzir a eleição (aceitar/indeferir chapa, julgar impugnação, abrir/encerrar votação, presencial, apurar, publicar o resultado) | ✖ | ✖ | ◐ se está na comissão eleitoral | ◐ `admin` só sem comissão | ◐ com acesso justificado | **Cloud Function** `federationElections`; leitura do colégio e das chapas em análise pela regra `fedElRun` |
| Registrar/retirar chapa, apoiar, impugnar, defender, votar | ✖ | ✖ | ◐ filiação ativa (votar: estar no colégio congelado) | — | — | **Cloud Function** `federationElections`; o voto é secreto: `federation_ballots` sem uid, `read, write: if false` |
| Pedir filiação, renovar, cancelar | ✖ | ✔ (a própria) | ✔ | — | — | **Cloud Function** `federationMembership` |
| Aprovar/recusar/suspender/reintegrar filiação | ✖ | ✖ | ✖ | ✔ `members` | ✔ | **Cloud Function** `federationMembership` |
| Convidar pessoas da plataforma para filiar / cancelar convite | ✖ | ✖ | ✖ | ✔ `members` (federação publicada) | ✔ | **Cloud Function** `federationMembership` (`invite`, `invite_cancel`); rules `federation_invites` `write: if false` |
| Ver / recusar o próprio convite (aceitar = pedir no plano dele, sem aprovação) | ✖ | ✔ (o próprio) | ✔ | ✔ ver: `members`/`admin` | ✔ | rules `federation_invites` (leitura); **Cloud Function** `federationMembership` (`invite_decline`, `request`) |
| Ler filiação | ✖ | ✖ | ✔ a própria (também o `get` dela ainda inexistente, pelo id `{fed}_{uid}`) | ✔ `admin`/`members`/`finance`/`discipline` | ✔ | rules (**nunca pública**) |
| Mudar preferências da filiação (selo, diretório, foto) | ✖ | ✖ | ✔ só esses campos | ✖ | — | rules |
| Criar cobrança | ✖ | ✖ | ✖ | ✖ | ✖ | rules `if false`; só o servidor |
| Declarar "Já paguei" | ✖ | ✖ | ✔ (`open|declared` → `declared`, nota ≤ 300) | ✖ | — | rules |
| Confirmar/cancelar cobrança | ✖ | ✖ | ✖ | ✔ `finance` | ✔ | **Cloud Function** `federationChargeConfirm` |
| Ler índice de carteirinha | ✖ | ✖ | ✖ | ✖ | ✖ | rules `if false` |
| Verificar carteirinha pelo código | ✔ | ✔ | ✔ | ✔ | ✔ | **Cloud Function** `federationVerify` (sem login; devolve o mínimo) |
| Pedir filiação do clube/arena à federação (módulo `affiliations` ligado) | ✖ | ✔ admin do clube / gestor da arena (`fedOrgManager`), só `pending` | — | — | ✔ | rules (`fedModuleOn`) |
| Aprovar/recusar/suspender filiação de clube/arena | ✖ | ✖ | ✖ | ✔ `members` ou `admin` | ✔ | rules (só `status`/`review`; nunca num convite) |
| Convidar clube/arena a se filiar / cancelar o convite | ✖ | ✖ | ✖ | ✔ `members` ou `admin`, federação pública, só `invited` com `requested_by` nulo | ✔ | rules (`fedModuleOn`, `fedPublic`) |
| Aceitar ou recusar o convite da federação | ✖ | ✔ admin do clube / gestor da arena (`fedOrgManager`); aceitar = `approved` com `requested_by` = si | — | — | ✔ | rules (só `status`/`requested_by`/`accepted_at_ms`) |
| Retirar pedido / desfiliar clube ou arena | ✖ | ✔ quem gere a organização | — | ✔ `admin` | ✔ | rules |
| Ler filiação de clube/arena | ◐ só aprovada | ◐ aprovada; a própria organização | — | ✔ `admin`/`members` | ✔ | rules |
| Pedir a chancela do torneio (módulo `tournaments`) | ✖ | ✔ admin do torneio, só `pending` com `requested_by` = ele e **sem** as chaves que o servidor confere (diretor, prazo, taxa — `docs/50` §31.7) | — | — | ✔ | rules (`tournamentFederationOk`); a conferência é do gatilho `federationSanctionSync` |
| Checklist e relatório do torneio chancelado (`docs/50` §31.3) | ✖ | ◐ o diretor e quem organiza aquele torneio | — | ✔ `competitions`/`admin` (lê e grava; o financeiro não lê) | ◐ com acesso justificado | **Cloud Function** `federationCompetition`; rules `federation_tournament_reports` (`write: if false`) |
| Convidar para a final do circuito e cancelar convite com motivo | ✖ | ✖ | ✖ | ✔ `competitions`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationCompetition` (`final_send`/`final_cancel`) |
| Ver e responder o próprio convite para a final | ✖ | ◐ o atleta convidado, dentro do prazo | ◐ idem | ✔ `competitions`/`admin` leem todos | ◐ com acesso justificado | rules `federation_final_invites` (`write: if false`); `final_answer` |
| Montar, publicar, fechar e cancelar a convocação da seleção; convocar a dedo; conferir documentos de viagem (`docs/50` §32.1) | ✖ | ✖ | ✖ | ✔ `competitions`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationSelection`; rules `federation_callups`/`federation_callup_members` (`write: if false`) |
| Custos da delegação | ✖ | ✖ | ✖ | ✔ `competitions` edita; só `finance`/`admin` marcam o pagamento (que vira despesa) | ◐ com acesso justificado | **Cloud Function** `federationSelection` (`callup_costs`) |
| Ler o convite da convocação (documentos, uniforme, anotação) | ✖ | ◐ o próprio convocado | ◐ idem | ✔ `competitions`/`admin` — o financeiro **não** | ◐ com acesso justificado | rules `federation_callup_members` |
| Ver a convocação publicada e a delegação (só nome e categoria) | ✔ federação pública | ✔ | ✔ | ✔ (o rascunho: `competitions`/`finance`/`admin`) | ✔ | rules `federation_callups` (`fedSees`) |
| Abrir, decidir, publicar o resultado, julgar recurso e encerrar o edital (`docs/50` §32.2) | ✖ | ✖ | ✖ | ✔ `competitions`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationSelection`; rules `federation_grants` (`write: if false`) |
| Inscrever-se, desistir e recorrer no edital | ✖ | ◐ conta logada (só filiado em dia se `members_only`), arquivos só da própria pasta | ✔ | — | — | **Cloud Function** `federationSelection` (`grant_apply`/`grant_withdraw`/`grant_appeal`) |
| Ler a inscrição no edital e abrir os arquivos | ✖ | ◐ a própria | ◐ idem | ✔ `competitions`/`finance`/`admin` leem; arquivos só `competitions`/`admin`, auditado | ◐ com acesso justificado | rules `federation_grant_applications`; arquivos por `federationDocument` (`applicationId`) |
| Registrar o pagamento do edital | ✖ | ✖ | ✖ | ✔ `finance`/`admin` | ◐ com acesso justificado | **Cloud Function** `federationSelection` (`grant_pay`) |
| Pedir a licença de professor e a renovação; esconder o selo (`docs/50` §33.1) | ✖ | ◐ o próprio professor | ✔ | — | — | **Cloud Function** `federationCoaching` (`license_apply`/`license_prefs`) |
| Níveis da licença; conceder, recusar, suspender, reativar e cassar | ✖ | ✖ | ✖ | ✔ `courses`/`admin` (nunca a própria licença; dispensa só de credencial/horas, com motivo) | ◐ com acesso justificado | **Cloud Function** `federationCoaching`; rules `federation_coach_licenses` (`write: if false`) |
| Ver o selo "Professor credenciado" | ✔ | ✔ | ✔ | ✔ | ✔ | rules `federation_coach_badges` (`read: if true`, `write: if false`) |
| Enviar a certidão de antecedentes (`docs/50` §33.2) | ✖ | ◐ a própria pessoa, arquivo da própria pasta | ✔ | — | — | **Cloud Function** `federationCoaching` (`sg_submit`) |
| Regras da proteção, abrir e conferir/revogar a certidão, ver quem trabalha com menores | ✖ | ◐ a pessoa lê o próprio registro | ◐ idem | ✔ só `safeguarding` (presidência, diretoria e admin master têm); arquivo auditado e apagado na decisão | ◐ com acesso justificado | **Cloud Function** `federationCoaching`; rules `federation_safeguarding` |
| Denunciar risco a criança ou adolescente (ouvidoria, `minor_protection`) | ✔ | ✔ (pode ser anônima) | ✔ | — | — | rules `federation_reports` (só com `safeguarding` ligado) |
| Ler e tratar a denúncia de proteção de menor (`docs/50` §33.3) | ✖ | ◐ o autor identificado acompanha | ◐ idem | ✔ só `safeguarding` — a disciplina e o `admin` sem a permissão **não** | ◐ com acesso justificado | rules `federation_reports` (`fedRepStaff`) |
| Cadastrar contrato de patrocínio, marcar parcela recebida/desfazer e contrapartida entregue (`docs/50` §34.4) | ✖ | ✖ | ✖ | ✔ `finance`/`admin` (cancelar e apagar só `admin`); `fiscal` só lê | ◐ com acesso justificado | **Cloud Function** `federationManagement`; rules `federation_sponsor_contracts` (`write: if false`) |
| Cadastrar bem, emprestar, registrar devolução e dar baixa no patrimônio (`docs/50` §34.5) | ✖ | ✖ | ✖ | ✔ `finance`/`competitions`/`admin` (apagar só `admin`); `fiscal` só lê | ◐ com acesso justificado | **Cloud Function** `federationManagement`; rules `federation_assets` (`write: if false`) |
| Ver a lista de equipamentos homologados e a antidopagem da federação (`docs/50` §36) | ✔ (até sem conta, federação pública e módulo ligado) | ✔ | ✔ | ✔ | ✔ | rules `federation_equipment` (`fedSees` + `fedModuleOn`); `federations.antidoping` é campo do documento público |
| Cadastrar equipamento, mudar a situação, apagar (`docs/50` §36.1) | ✖ | ✖ | ✖ | ✔ `competitions`/`admin` (apagar só `admin`) | ◐ com acesso justificado | **Cloud Function** `federationIntegrity`; rules `federation_equipment` (`write: if false`) |
| Anexar, editar e apagar certidões da federação; abrir o arquivo (`docs/50` §37.1) | ✖ | ✖ | ✖ | ✔ `finance`/`admin` (apagar só `admin`); `fiscal` lê e abre o arquivo | ◐ com acesso justificado | **Cloud Function** `federationInstitutional`; rules `federation_certificates` (`write: if false`, leitura `fedAcc`) |
| Projetos da Lei de Incentivo: criar, registrar e estornar aporte, mudar a etapa, apagar (`docs/50` §37.4) | ✖ | ✖ | ✖ | ✔ `finance`/`admin` (apagar só `admin`, sem aporte); `fiscal` lê | ◐ com acesso justificado | **Cloud Function** `federationInstitutional`; rules `federation_incentive_projects` (`write: if false`, leitura `fedAcc`) |
| Embaixador regional: candidatar-se, aceitar o código, mandar relatório, deixar o mandato; nomear, editar, recusar, encerrar (`docs/50` §38.1) | ✖ | ✔ o filiado em dia, para si | ✖ | ✔ `members`/`admin` decidem (ninguém se nomeia; proteção de menores conferida) | ◐ com acesso justificado | **Cloud Function** `federationDevelopment`; rules `federation_ambassadors` (`write: if false`); `federations.ambassadors_public` em `fedLocked()`; `ambassador_rules` o admin grava |
| Selo de clube certificado: pedir, renovar, retirar; conferir, conceder, recusar, cassar; abrir as evidências (`docs/50` §38.2) | ✖ | ✔ quem gere o clube/arena filiado pede e vê | ✖ | ✔ `members`/`admin` decidem (quem gere a organização não decide o próprio) | ◐ com acesso justificado | **Cloud Function** `federationDevelopment`; rules `federation_club_seals` (`write: if false`); `federation_affiliations.seal` só o servidor (o create recusa `seal`); `club_seal` o admin grava |
| Edital de sede: criar, publicar, estender, selecionar, dar nota, publicar o resultado, cancelar; candidatar-se e mandar proposta (`docs/50` §39.1) | ✖ (lê o edital publicado) | ✔ quem gere o clube/arena filiado manda carta e proposta e vê a própria candidatura | ✖ | ✔ `competitions`/`admin` (quem gere a organização não avalia a dela; notas só a equipe lê) | ◐ com acesso justificado | **Cloud Function** `federationHosting`; rules `federation_host_bids`, `federation_host_entries`, `federation_host_scores` (`write: if false`; leitura `fedSees`/`fedOrgManager`/`fedComp`) |
| Copa das Federações: criar, abrir, estender, encerrar, cancelar, aprovar ou devolver elenco (confederação); montar, mandar e retirar o elenco (estadual) (`docs/50` §39.2) | ✖ (lê a Copa e os elencos aprovados) | ✔ o atleta lê o elenco em que está | ✖ | ✔ `competitions`/`admin` da confederação decidem; da estadual montam o elenco com os próprios filiados em dia | ◐ com acesso justificado | **Cloud Function** `federationHosting`; rules `federation_cups`, `federation_cup_teams` (`write: if false`) |
| Pix com baixa automática: ligar/trocar/desligar o provedor (Mercado Pago, Asaas) com a chave da conta da federação; gerar o Pix da cobrança e conferir o pagamento (`docs/50` §43) | ✖ (o provedor avisa pelo webhook com token) | ◐ quem paga gera o Pix da PRÓPRIA cobrança e pede a conferência | ✖ | ✔ `finance`/`admin` configuram e conferem; ninguém lê a chave depois de salva (a tela vê só o fim) | ◐ com acesso justificado | **Cloud Function** `federationPayments` + `federationPixHook`; `federation_secrets` sem regra (nega tudo); `payment_gateway` em `fedLocked()`; `gateway` fora da lista do pagador em `federation_charges` |
| Carteirinha no Apple/Google Wallet: configurar as credenciais da plataforma; pedir os links "Adicionar à carteira" (`docs/50` §44) | ✖ (o iPhone fala com o serviço web pelo token do passe) | ◐ o titular ou o responsável pede os links da PRÓPRIA filiação | ✖ | ✖ | ✔ configura as credenciais; ninguém lê a chave depois de salva | **Cloud Function** `federationWallet` + `federationWalletHook`; `platform_secrets` e `federation_wallet_devices` sem leitura pelo navegador |
| Seguro: aceitar o termo na filiação e na renovação; pedir, retirar, emitir, recusar e cancelar o certificado de seguro para eventos (`docs/50` §42) | ✖ (confere o certificado pelo QR, sem conta) | ◐ o filiado aceita o próprio termo (ou o responsável); quem gere o clube/arena filiado pede e retira o certificado | ✖ | ✔ `members`/`admin` emitem, recusam e cancelam (nunca para a organização que também gerem; o financeiro não lê) | ◐ com acesso justificado | **Cloud Function** `federationInsurance` (+ `federationMembership`); rules `federation_insurance_certificates` (`write: if false`; leitura `fedOrgManager` ou `fedAny(['members','admin'])`); `insurance_term` fora da lista do filiado |
| Pickleball adaptado: categorias, pedido de classificação com laudo, decidir, cancelar, abrir o laudo, conferir os inscritos da modalidade adaptada (`docs/50` §41) | ✖ (vê só as categorias na página pública) | ◐ o filiado em dia pede, desiste e abre o próprio laudo; quem organiza o torneio chancelado confere a situação dos inscritos, sem o laudo | ✖ | ✔ `competitions`/`admin` (quem pediu não decide o próprio pedido; cada abertura de laudo é auditada) | ◐ com acesso justificado | **Cloud Function** `federationAdapted`; rules `federation_adapted_classifications` (`write: if false`; leitura do titular e `fedAny(['competitions','admin'])`), `adapted_classes` em `fedLocked()`; Storage `federacao-laudos/` fechado |
| Dossiê do art. 36 e relatório anual de proteção da infância (`docs/50` §37.2–37.3) | ✖ | ✖ | ✖ | ✔ quem vê a Conformidade / a Proteção de menores | ◐ com acesso justificado | zero banco (usa as leituras que a Central já faz) |
| Editar o texto e os links da antidopagem (`docs/50` §36.2) | ✖ | ✖ | ✖ | ✔ `admin` | ◐ com acesso justificado | rules `federations` (update do admin, campo fora de `fedLocked()`) |
| Relatório anual e planilhas (CSV) da federação (`docs/50` §34.2–34.3) | ✖ | ✖ | ✖ | ✔ relatório: `admin`; planilhas: quem já lê a lista (filiados, resultados, ranking, patrimônio) | ◐ com acesso justificado | zero banco: usa só as leituras da Central |
| Marcar/desmarcar uma federação como confederação (`docs/50` §35) | ✖ | ✖ | ✖ | ✖ | ✔ (não marca filiada a outra; não desmarca quem tem filiadas) | **Cloud Function** `federationReview`; rules: `confederation`/`national_body`/`national_config` em `fedLocked()` |
| Pedir, convidar, aceitar, recusar, sair e desligar o vínculo com a confederação; regras da rede (§35.1, §35.4) | ✖ | ✖ | ✖ | ✔ só `admin` de cada lado; qualquer cargo das duas lê o vínculo | ◐ com acesso justificado | **Cloud Function** `federationNational`; rules `federation_national_links` (`write: if false`) |
| Lançar, declarar, confirmar, reabrir e dispensar a anuidade da rede (§35.4) | ✖ | ✖ | ✖ | ✔ `finance`/`admin` (lançar, confirmar, reabrir e dispensar: a confederação; declarar: a estadual); `fiscal` só lê | ◐ com acesso justificado | **Cloud Function** `federationNational`; rules `federation_dues` (`write: if false`, leitura `fedAcc` dos dois lados) |
| Marcar/desfazer repasse da cobrança dividida ao clube e à confederação (`docs/50` §46) | ✖ | ✖ | ✖ | ✔ `finance`/`admin` da federação que recebeu (desfazer com motivo); `fiscal` e a confederação só leem | ◐ com acesso justificado | **Cloud Function** `federationSplit`; rules `federation_repasses` (`write: if false`, leitura `fedAcc` dos dois lados) |
| Trocar para plano mais caro pagando a diferença (`docs/50` §46) | ✖ | ✖ | ✔ o dono da filiação ativa | ✖ | ✖ | **Cloud Function** `federationMembership` (`upgrade`); a troca vale só na confirmação do pagamento |
| Homologar/negar transferência entre estaduais da mesma confederação (§35.3) | ✖ | ✖ | ◐ o dono lê | ✔ `members`/`admin` da confederação; silêncio no prazo = homologada | ◐ com acesso justificado | **Cloud Function** `federationTransfer` (`homologate`/`deny`); rules `federation_transfers` (`homologation_by`) |
| Aprovar/recusar/revogar chancela (categoria, origem "Realizado pela", só filiados) | ✖ | ✖ | ✖ | ✔ `competitions` (só `federation_sanction`) | ✔ | rules |
| Criar torneio DA federação (`/torneios/criar?federacao=`) | ✖ | ✖ | ✖ | ✔ `competitions`: cria como organizador, pede (`pending`) e aprova com `origin: 'federation'` — os dois caminhos acima, sem regra nova (`tests/rules/federationPr2.rules.test.js`) | ✔ | rules |
| Inscrever-se em torneio "só filiados" | ✖ | ◐ só com filiação `active` em dia — a do parceiro também (`fedMemberOk`) | ✔ | — | — | rules (`tournamentMembershipOk`); o admin do torneio inscreve qualquer pessoa |
| Enviar/reenviar resultado de categoria ao ranking oficial | ✖ | ✔ admin do torneio chancelado por essa federação (`fedSanctionedBy`), só com a temporada aberta e o `tier` IGUAL ao da chancela no envio e no reenvio (o organizador não troca a categoria por conta própria) | — | — | ✔ (temporada aberta) | rules (`fedSeasonOpen`) |
| Recusar/readmitir resultado | ✖ | ✖ | ✖ | ✔ `competitions`, só com a temporada aberta | ✔ (temporada aberta) | rules (`fedSeasonOpen`) |
| Mexer em resultado de temporada FECHADA (depois de 31/01 do ano seguinte) | ✖ | ✖ | ✖ | ✖ | ✖ | rules (`fedSeasonOpen`); servidor e tela também recusam |
| Ler resultados, lançamentos de pontos e ranking oficiais | ✔ | ✔ | ✔ | ✔ | ✔ | rules (públicos) |
| Gravar o ranking oficial e os lançamentos de pontos (`federation_points`) | ✖ | ✖ | ✖ | ✖ | ✖ | rules `if false`; gatilhos `federationRankingRecompute`/`federationRankingConfig` |
| Mudar a tabela de pontos (`ranking_config`) | ✖ | ✖ | ✖ | ✔ `competitions` (só essa chave) | ✔ | rules |
| Regras da federação (`rules`: CPF, prazos de transferência, declaração pelo filiado) — PR 3/6 | ✖ | ✖ | ✖ | ✔ `admin` | ✔ | rules |
| Ver os Indicadores da Central — PR 6 | ✖ | ✖ | ✖ | ✔ `members` (bloco de filiados) e/ou `finance` (bloco do dinheiro) | ✔ | tela (sem leitura nova: as mesmas de Filiados e Financeiro, já presas pela regra) |
| Emitir declaração de vínculo (filiação em dia, sem suspensão) — PR 6 | ✖ | ✖ | ✔ o dono/responsável, se `rules.member_declarations` (padrão sim) | ✔ `members` (sempre) | ✔ | tela (nada é gravado; a autenticidade é a verificação pública) |
| Ler CPF, nascimento e responsável (`federation_members/…/private/data`) | ✖ | ✖ | ✔ o dono (`fedMemberOwner`: o próprio ou o responsável do dependente) | ✔ `members`/`admin` (revelar o CPF: motivo + `audit_logs`) | ✔ | rules; **gravar só o servidor** (`write: if false`) |
| Filiar um dependente (menor de 12), pagar e mudar as preferências dele | ✖ | ✔ o responsável (`guardian_uid`) | — | — | — | **Cloud Function** `federationMembership`; rules (`fedMemberOwner`) |
| Enviar documento exigido pelo plano | ✖ | ✖ | ✔ o dono, só `pending`, caminho `federacao/{uid}/…` | ✖ | — | rules + `storage.rules` (só o dono lê a pasta) |
| Filiar o CLUBE ou a ARENA por plano, pagar, renovar, cancelar e enviar os documentos da entidade (Etapa 2) | ✖ | ◐ só quem gere a entidade (admin do clube ou gestor da arena); cobrança e avisos vão ao representante | ✔ os gestores da entidade leem a filiação e a lista de documentos (`fedMemberOwner` → `fedOrgManager`) | ✔ `members` aprova/suspende; `finance` confirma | ✔ | **Cloud Function** `federationMembership` (`request` com `org`, `represent`); rules |
| Passar a representar a entidade filiada (`represent`) | ✖ | ◐ outro gestor da mesma entidade; as cobranças em aberto passam a ele | — | — | — | **Cloud Function** `federationMembership` |
| Decidir ou apagar o espelho `federation_affiliations` de uma filiação por plano (`member_id`) | ✖ | ✖ | ✖ | ✖ (decide-se na filiação) | ✔ (admin da plataforma pelo `fedPlat`) | rules; só o servidor grava o espelho |
| Editar o catálogo de tipos de filiação (`platform_settings/federations`) | ✖ | ✖ | ✖ | ✖ | ✔ | rules de `platform_settings` (leitura pública) |
| Ver o arquivo enviado / aceitar ou recusar o documento | ✖ | ✖ | ✔ o dono (o arquivo) | ✔ `members`/`admin` (arquivo pela **Cloud Function** `federationDocument`; decisão só `status`/`review`) | ✔ | function + rules |
| Anexar o comprovante ao "Já paguei" (`declared_proof`) | ✖ | ✖ | ✔ o pagador, só arquivo da própria pasta `federacao/{uid}/…` (PDF/JPG/PNG/WebP); pode re-declarar para anexar | ✖ | — | rules (`federation_charges`) + `storage.rules` |
| Abrir o comprovante de uma cobrança | ✖ | ✖ | ✔ o pagador | ✔ `finance`/`members`/`fiscal`/`admin` (**Cloud Function** `federationDocument` com `chargeId`; registro `federation_charge_proof_view`) | ✔ | function |
| Ver cada parte da PASTA do filiado na Central (Etapa 3) | ✖ | ✖ | — | ◐ cada parte com a permissão da coleção: cobranças `finance`/`members`/`fiscal`; documentos e dados reservados `members`; cursos `courses` (inscrições também `finance`); arbitragem `courses` com o módulo; sanções `discipline`; pontos qualquer pessoa da equipe (são públicos). Sem a permissão a tela não consulta e diz quem vê | ✔ | rules das coleções (a pasta não tem regra própria) |
| Pedir/cancelar transferência de clube ou federação | ✖ | ✖ | ✔ o dono (filiação viva, carência) | — | — | **Cloud Function** `federationTransfer` |
| Aprovar/recusar transferência | ✖ | ✖ | ✖ | ✔ `members` da federação **atual** (a de destino só lê) | ✔ | **Cloud Function** `federationTransfer`; silêncio no prazo = liberada pela varredura |
| Importar filiados (lista com e-mail) | ✖ | ✖ | ✖ | ✔ `members` | ✔ | **Cloud Function** `federationImportMembers`; `federation_imports` só a equipe lê |
| Convidar quem estava na importação sem conta, ao criar a conta | ✖ | ✖ | ✖ | ✖ | ✖ | **Cloud Function** `federationImportInvite` (gatilho); aceitar é da própria pessoa (`federationMembership`) |
| Criar/editar curso (módulo `courses`) | ✖ | ✖ | ✖ | ✔ `courses` ou `admin` (`federation_id`/`enrolled_count` intocáveis) | ✔ | rules (`fedModuleOn`); apagar `admin` sem inscritos ou Plat |
| Ler curso | ◐ não `draft` | ◐ não `draft` | ◐ não `draft` | ✔ `courses`/`admin` | ✔ | rules |
| Inscrever-se / cancelar inscrição em curso | ✖ | ✔ (filiação ativa se o curso exige) | ✔ | — | — | **Cloud Function** `federationCourse` |
| Aprovar/reprovar inscrito; emitir credencial | ✖ | ✖ | ✖ | ✔ `courses` | ✔ | **Cloud Function** `federationCourse` |
| Ler credencial | ◐ só pública e válida | ◐ só pública e válida | ✔ a própria | ✔ `courses`/`admin` | ✔ | rules |
| Tornar a credencial pública/privada | ✖ | ✖ | ✔ só `public`/`public_photo` | ✖ | — | rules |
| Revogar credencial | ✖ | ✖ | ✖ | ✔ `courses`/`admin` (só `status`/`review`) | ✔ | rules |
| Aplicar sanção, decidir recurso, encerrar (módulo `discipline`) | ✖ | ✖ | ✖ | ✔ `discipline` | ✔ | **Cloud Function** `federationDiscipline` |
| Recorrer de sanção (uma vez) | ✖ | ✖ | ✔ o dono | — | — | **Cloud Function** `federationDiscipline` |
| Ler sanção | ✖ | ✖ | ✔ o dono | ✔ `discipline`/`admin` | ✔ | rules (**nunca pública**; o ranking não desconta) |
| Inscrever-se em torneio "só filiados" com suspensão em vigor | ✖ | ✖ (`discipline_until_ms` ≥ agora) | ✖ | — | — | rules (`tournamentMembershipOk`) |
| Abrir manifestação na ouvidoria (identificada ou anônima) | ✖ | ✔ (módulo `discipline` ligado; anônima ⇒ sem `reporter_uid`; nunca `notes`/`handled_by`) | ✔ | — | — | rules |
| Consultar manifestação pelo protocolo | ✖ | ◐ a própria, ou qualquer anônima (`get`) | ✔ | ✔ `discipline`/`admin` | ✔ | rules |
| Responder/encerrar manifestação | ✖ | ✖ | ✖ | ✔ `discipline`/`admin` (só `status`/`notes`/`handled_by`) | ✔ | rules; apagar só Plat |
| Ler notícia da federação (módulo `news`) — PR 4 | ◐ publicada e pública | ◐ publicada e pública; "só filiados" com filiação **ativa** | ✔ publicada | ✔ `comms`/`admin` (rascunhos, agendadas e a lista inteira) | ✔ | rules (`fedMemberActive`) |
| Escrever/apagar notícia (inclusive agendar: `scheduled` exige `publish_at_ms`) | ✖ | ✖ | ✖ | ✔ `comms`/`admin` (sem `notified_*`, sem trocar a federação) | ✔ | rules (`fedModuleOn`) |
| Publicar a notícia agendada na hora (e avisar, se pedido) | ✖ | ✖ | ✖ | ✖ | ✖ | **Cloud Function** `federationNewsPublish` (varredura a cada 15 min) |
| Avisar os filiados de uma notícia | ✖ | ✖ | ✖ | ✔ `comms`/`admin`, uma vez por notícia | ✔ | **Cloud Function** `federationNews` |
| Patrocinadores (`sponsors`, ≤ 12) e governança (`governance`) | ✖ | ✖ | ✖ | ✔ `admin` | ✔ | rules (`federations`) |
| Cupom/campanha com a federação como emissora (módulo `promos`) | ✖ | ✖ | ✖ | ✔ `comms`/`admin` (o emissor não muda) | ✔ | rules (`isPromoIssuer`); a campanha da federação não manda aviso |
| Abrir/operar a loja do clube no Mercado (`market_sellers/club_{id}`) | ✖ | ✖ | ✖ | ✔ administrador do clube ou cargo com `finance`, com a flag `club_association` ligada; criar só com a associação publicada (nasce `active`, sem selo) | ✔ | rules (`isMarketOperator`, `cxPub`); servidor `operatorUids` com a mesma resposta |
| Abrir/operar a loja oficial no Mercado (`market_sellers/federation_{id}`, módulo `store`) | ✖ | ✖ | ✖ | ✔ `admin`/`finance` (nasce `active`, sem selo) | ✔ | rules (`isMarketOperator`); servidor `operatorUids` com a mesma resposta |
| Qualquer escrita com a flag desligada | ✖ | ✖ | ✖ | ✖ | ✖ (apagar documento/resultado também exige a flag) | rules (`fedOn()`) e funções (`flagLigada`, inclusive `federationReview` e `federationVerify`) |
| Qualquer permissão de equipe em qualquer federação | ✖ | ✖ | ✖ | — | ✔ (`fedHas` inclui o admin da plataforma; guarda `federacaoPermissoes.test.js`) | rules |

### 4.8b Clube como associação (flag `club_association`) — detalhe em [`52`](./52-CLUBE-ASSOCIACAO.md)

| Ação | Visitante | Atl (conta) | Associado (o próprio) | Admin/cargo do clube | Plat | Onde |
|---|---|---|---|---|---|---|
| Ver planos públicos de clube publicado | ✔ | ✔ | ✔ | ✔ | ✔ | rules `club_x/…/plans` (`published` + `public`) |
| Ver planos internos / criar, editar, pausar plano | ✖ | ✖ | ✖ | ✔ admin ou `finance` | — | rules (`cxHas` exige `ps.size() > 0`) |
| Pedir associação, "Já paguei", renovar, encerrar | ✖ | ✔ (login) | ✔ só a própria | — | — | **Cloud Function** `clubAssociation` (`aff`/`charges`: `write: if false`) |
| Aprovar/recusar/suspender/reativar, associar membro, aplicar plano gratuito | ✖ | ✖ | ✖ | ✔ `members` ou admin | — | **Cloud Function** `clubAssociation` |
| Confirmar ou cancelar cobrança | ✖ | ✖ | ✖ | ✔ `finance` ou admin | — | **Cloud Function** `clubAssociation` |
| Importar lista de associados (CSV) | ✖ | ✖ | ✖ | ✔ `members` ou admin | — | **Cloud Function** `clubAssociation` (ação `import`) |
| Nomear, trocar de cargo, prorrogar mandato, tirar da diretoria | ✖ | ✖ | ✖ | ✔ master/administração; `staff` só cargos que já tem, nunca master nem a si mesmo | — | **Cloud Function** `clubStaff` (`staff`/`roles`: `write: if false`) |
| Montar os cargos do clube | ✖ | ✖ | ✖ | ✔ só cargo master (ou administração do clube) | — | **Cloud Function** `clubStaff` |
| Ler a diretoria e os cargos | ✖ | ✖ | ✖ | ✔ `staff`; o próprio lê o seu cargo | — | rules (`staff`, `roles`) |
| Cargo vale sem ser membro do clube | ✖ | — | — | ✖ — o cargo só conta enquanto a pessoa é membro | — | rules (`cxPerms`) e servidor (`permsDe`) |
| Ver a vitrine pública de vantagens, os comunicados públicos e os patrocinadores | ✔ | ✔ | ✔ | ✔ | — | rules `club_x/…/{benefits,news,sponsors}` (`published` + `public`) |
| Ver o "como usar" e o código das vantagens | ✖ | ✖ | ✔ só associado em dia, do plano que a vantagem alcança | ✔ `comms` (edita) | — | **Cloud Function** `clubContent` (`bsec`: só `comms` lê) |
| Criar/editar/apagar cupom e campanha do clube | ✖ | ✖ | ✖ | ✔ `comms` ou administrador do clube, com a flag ligada **e** a associação publicada; o emissor não muda | — | rules (`promo_*`, `isPromoIssuer`, `promoPageOk`) |
| Ler comunicado "só associados" | ✖ | ✖ | ✔ qualquer membro do clube | ✔ `comms` | — | rules (`news`, `audience == members` + `isClubMember`) |
| Criar/editar/apagar vantagem, comunicado e patrocinador | ✖ | ✖ | ✖ | ✔ `comms` ou admin | — | rules (`cxWritePerms`) |
| Ver e exportar o que os clubes guardam de mim (filiação, cobranças, sanções, convocações, eleições) | ✔ só os meus | ✔ só os meus | ✔ só os meus | ✔ só os meus | — | **Cloud Function** `clubMine` (uid de quem chama; nota interna e código da carteirinha não saem) |
| Avisar os associados de um comunicado | ✖ | ✖ | ✖ | ✔ `comms` ou admin — uma vez por comunicado | — | **Cloud Function** `clubContent` (`news_notify`) |
| Preparar orçamento, lançamentos e prestação de contas do clube | ✖ | ✖ | ✖ | ✔ `finance` ou admin | — | **Cloud Function** `clubAccounts` (`budgets`/`ledger`/`reports`: `write: if false`) |
| Ver as contas do clube e dar o parecer da prestação | ✖ | ✖ | ✖ | ✔ conselho fiscal (`fiscal`): lê orçamento, lançamentos, prestação e as cobranças; o parecer só depois do envio | — | rules (`cxReadPerms`) e **Cloud Function** `clubAccounts` (`opinion`) |
| Ver o orçamento e a prestação PUBLICADOS | ✔ | ✔ | ✔ | ✔ | — | rules (`budgets`/`reports` com `pub: true`, clube publicado) |
| Preparar, publicar, retificar e avisar os documentos oficiais do clube | ✖ | ✖ | ✖ | ✔ `docs` ou admin (retirar do ar: só admin) | — | **Cloud Function** `clubDocs` (`docs`/`seq`: `write: if false`) |
| Ver os documentos oficiais PUBLICADOS | ✔ os públicos (`pub`) | ✔ | ✔ os públicos e os "só associados" (qualquer membro do clube) | ✔ `docs`/admin leem tudo, rascunho inclusive | — | rules (`docs` com `pub`/`members`, clube publicado) e **Cloud Function** `clubDocs` (`file`) |
| Convocar assembleia/reunião do clube e registrar o resultado (pauta, quórum, ata) | ✖ | ✖ | ✖ | ✔ `docs` ou admin (`sports` não cuida do institucional) | — | **Cloud Function** `clubAgenda` (`convene`/`record`; o campo `meeting` mora em `events`, `write: if false`) |
| Marcar, remarcar, adiar, cancelar e apagar eventos da agenda oficial do clube | ✖ | ✖ | ✖ | ✔ `docs` ou admin (qualquer tipo); `sports` só a agenda esportiva | — | **Cloud Function** `clubAgenda` (`events`: `write: if false`) |
| Ver a agenda oficial do clube | ✔ os eventos públicos (`pub`) e a agenda assinável | ✔ | ✔ os públicos e os "só associados" (qualquer membro do clube) | ✔ `docs`/`sports`/admin leem tudo | — | rules (`events` com `pub`/`members`, clube publicado) |
| Aplicar, encerrar e decidir recurso de sanção disciplinar do clube | ✖ | ✖ | ✖ | ✔ `discipline` ou admin | — | **Cloud Function** `clubDiscipline` (`cases`: `write: if false`) |
| Ver as sanções do clube e a ouvidoria | ✖ | ✖ | ✔ **as próprias sanções** (consulta com `user_id == eu`) e recorrer, uma vez | ✔ `discipline`/admin leem tudo; a ouvidoria só eles | — | rules (`cxReadPerms`: `cases`, `ombud`) e **Cloud Function** `clubDiscipline` |
| Mandar manifestação à ouvidoria do clube e acompanhar pelo protocolo | ✖ (precisa de conta) | ✔ anônima ou identificada | ✔ | ✔ | — | **Cloud Function** `clubDiscipline` (`report`/`report_status`; só o estado) |
| Cadastrar bens, emprestar, registrar devolução e dar baixa no patrimônio do clube | ✖ | ✖ | ✖ | ✔ `finance`, `sports` ou admin | — | **Cloud Function** `clubManagement` (`assets`: `write: if false`) |
| Ver o patrimônio do clube | ✖ | ✖ | ✖ | ✔ `finance`/`sports`/`fiscal`/admin | — | rules (`cxReadPerms`: `assets`) |
| Criar torneio em nome do clube (selo "Realizado pelo clube") e pô-lo no torneio depois | ✖ | ✖ | ✖ | ✔ `sports` ou admin do clube, com a flag `club_association` ligada | — | rules `tournaments` (`tournamentClubOk()`, no create e em mudança de `club_id`/`club_name`); sem coleção nova |
| Aceitar o compromisso de conduta e enviar a certidão de antecedentes (cargo na diretoria ou designado) | ✖ | ✖ | ✔ o próprio, só sendo membro do clube | ✔ o próprio | — | **Cloud Function** `clubSafeguarding` (`pledge`/`sg_submit`); arquivo no Storage `clube-protecao/{uid}/` (só o dono) |
| Conferir ou revogar certidão, incluir alguém no quadro, mudar as regras e ver quem trabalha com menores | ✖ | ✖ | ✖ | ✔ `discipline` ou admin (nunca a própria certidão) | — | **Cloud Function** `clubSafeguarding` (`safeguard`: `write: if false`; leitura só `discipline`/admin) |
| Montar, publicar, encerrar e cancelar convocações da seleção; convocar e retirar atletas e comissão técnica | ✖ | ✖ | ✖ | ✔ `sports` ou admin (menor só com o responsável autorizando; comissão só com a proteção em dia) | — | **Cloud Function** `clubSelection` (`callups`/`callup_members`: `write: if false`; convites só `sports`/admin leem) |
| Ver a lista dos confirmados da seleção | ✔ (com a associação publicada) | ✔ | ✔ | ✔ | — | rules `callups` (`pub`) |
| Montar, publicar, conduzir e apurar a eleição do clube; dar posse aos eleitos | ✖ | ✖ | ✖ | ✔ administração (a comissão nomeada conduz) | — | **Cloud Function** `clubElections` (`elections`/`candidacies`/`voters`/`endorsements`: `write: if false`; `club_ballots` sem regra e sem uid) |
| Ver o edital, registrar chapa, apoiar, impugnar e votar (voto secreto, um associado em dia = um voto) | ✖ | ✖ | ✔ o associado em dia | ✔ | — | **Cloud Function** `clubElections` (`overview` devolve `member: false` a quem não é do clube) |
| Ver a conformidade do clube (Indicadores → Conformidade) | ✖ | ✖ | ✖ | ✔ administração | — | leitura de `staff`/`docs`/`events`/`budgets`/`reports` e da visão das eleições, que só a administração lê; nenhuma escrita |
| Confirmar ou recusar a própria convocação | ✖ | ✖ | ✔ o próprio convidado | ✔ | — | **Cloud Function** `clubSelection` (`answer`) |
| Registrar o responsável legal de um associado menor de idade | ✖ | ✖ | ✔ o próprio menor | ✔ `members`, `discipline` ou admin | — | **Cloud Function** `clubSafeguarding` (`guardian_save`; `minors` só `discipline`/admin leem) |
| Emitir declaração de associação | ✖ | ✖ | ✔ a própria, em dia | ✔ `members` (de qualquer associado em dia) | — | zero banco (cliente) |
| Ler filiações / cobranças | ✖ | ✖ | ✔ as próprias | ✔ `members`/`finance` | — | rules (`aff` e `charges`) |
| Gravar o Pix do clube (`cfg`) | ✖ | ✖ | ✖ | ✔ **só admin** | — | rules |
| Verificar carteirinha por código | ✔ (só o mínimo) | ✔ | ✔ | ✔ | ✔ | **Cloud Function** `clubAssociationVerify` |
| Qualquer escrita com a flag desligada | ✖ | ✖ | ✖ | ✖ | ✖ | rules (`cxOn()`) e funções |

### 4.9 Plataforma (admin e dono)

| Ação | Plat | Dono | Onde |
|---|---|---|---|
| Ligar/desligar flags e configurar a plataforma | ✔ | ✔ | rules (`platform_settings`) |
| Definir as listas padrão do torneio (`platform_settings/tournament_lists`, docs/26 §22.4) | ✔ | ✔ | rules (`platform_settings`) + auditoria `tournament_lists_default_changed`; leitura pública |
| Painel `/admin/painel` | ✔ | ✔ | **só UI** (`AdminRoute`/`isPlatformAdmin`), e as regras de cada coleção |
| Escrever ranking/rating pelo cliente | ✖ | ✖ | rules (`allow write: if false`) |
| Cadastrar raquetes de marca do avatar (`platform_settings/avatar_catalog`) | ✔ | ✔ | rules (`platform_settings`) + auditoria `avatar_catalog_changed`; leitura pública |
| Montar os formatos padrão de torneio da plataforma (`platform_settings/tournament_formats`) | ✔ | ✔ | rules (`platform_settings`) + auditoria `tournament_format_patterns_changed`; leitura pública. Os padrões de UM torneio (`tournaments.format_patterns`) seguem a regra de editar o torneio (criador, equipe do torneio, admin) |
| Configurar o criador de avatar: ligar, chave do provedor, modelo, qualidade e limites (`platform_settings/avatar_ai`, `platform_secrets/avatar_ai`) | ✔ | ✔ | **servidor** (`avatarAi`, ações `config`/`config_save`, `isPlatformAdminUser`); a chave é só de escrita — nem o admin a lê de volta; auditoria `avatar_ai_config_changed` |
| Escrever `season_rankings` pelo cliente | ✔ pelas regras (`isPlatformAdmin`) | ✔ | rules; na prática quem escreve é a função diária |
| Excluir contas / unificar históricos (**executar**) | ✖ | ✔ | **Cloud Function** (e-mail do dono verificado) |
| Suspender / bloquear / revelar contato | ✔ | ✔ | **Cloud Function** |
| Ver ocorrências do servidor, resolvê-las e pausar/retomar um serviço (`ops_incidents`, `platform_settings/ops`) | ✔ | ✔ | **servidor** (`opsIncidents`, `isPlatformAdminUser`); `ops_incidents` sem regra (o cliente não lê); pausar exige motivo e grava auditoria `ops_pause_on`/`ops_pause_off` |
| Restaurar o próprio `role` (bootstrap) | — | ✔ | rules (`isOwner && isPlatformOwnerEmail`) e `FirebaseAuthContext` |
| Revogar o poder de outra conta | ✖ | ✔ | rules |
| Comunicações: chaves dos provedores, domínio, testes, registro de envios | ✔ via função | ✔ | **Cloud Function** `messagingAdmin`; `platform_secrets` é `read, write: if false` (nem o admin lê pelo cliente — o painel vê só "configurada") |
| Aviso em massa com e-mail/WhatsApp/SMS (`broadcast`) | ✔ | ✔ | rules (`broadcast` só de `isPlatformAdmin()`) + servidor confere de novo |
| Promover a admin | ✖ | ✖ | só console |

Quase toda coleção tem um ramo `|| adm()` (o atalho de `isPlatformAdmin()`, ~400 ocorrências no
arquivo): o admin da plataforma é um superusuário **da leitura e da maioria das
escritas**, com as exceções acima (ranking, concessão de `role`, campos
privados de usuário, passos que exigem o dono).

## 5. Como a UI decide (e por que não basta)

| Pergunta da tela | Hook / função | Fonte | Garante? |
|---|---|---|---|
| Sou admin da plataforma? | `useAuth().isPlatformAdmin` (`role == 'platform_admin'` **e** não está em `viewAsUser`) | `users/{uid}` carregado no login | ✖ só tela; a regra relê o documento |
| Sou o dono? | `isOwnerEmail(user.email)` | constante em `src/core/config/owners.js` | ✖ só tela; a regra usa o e-mail do **token** |
| Administro este torneio? | `useIsTournamentAdmin(tournamentId)` | `getDoc(tournament_admins/{tid}_{uid})` | ✖; a regra aceita também criador e `Plat` |
| Sou do clube / admin do clube? | `useMyMembership(clubId)` | `club_members/{clubId}_{uid}` | ✖ |
| Quais arenas eu gerencio? | `useMyManagedArenas()` | `arena_managers` | ✖ (chave React Query compartilhada com o `V2Layout`) |
| O que posso fazer neste dia de jogo? | `useGameDayRoles(gameDay, participants)` → `ehCriador`, `ehGestorDaArena`, `ehAdminDoClube`, `ehAdmin`, `podeGerenciar`, `podeConfigurar`, `podeEditarGrupos` | `gameDayRoles.js` (puro) + os dois hooks acima | ✖ — "o que a TELA mostra; quem recusa de verdade é a regra" (cabeçalho do hook) |
| Sou professor? | `useCoach(uid)` → `isCoach` | `coaches/{uid}` | ✖ |
| A arena ligou este módulo? | `useArenaModules(arenaId)` | `platform_settings/arena_modules` + `arena_module_states` | ✖ — esconde, não bloqueia |
| A funcionalidade está ligada? | `useFeatureFlag(key)` (`core/lib/FeatureFlagsContext`) | `platform_settings/global` | ✖ (exceto Mercado, onde `marketOn()` está na regra) |
| Grupos do Play | `usePlayGroups` / `usePlayGroupsContext` | flag + dia | ✖ |

Princípios que seguem daí:

1. **Comando sem permissão não é renderizado** (nunca só desabilitado) — mas o
   teste de segurança é sempre a regra: `tests/rules/*.test.js` (emulador) prova
   cada recusa. Teste de consulta com uma conta que **não** é admin:
   `isPlatformAdmin()` na regra esconde consulta mal filtrada.
2. **Consulta de coleção restrita filtra pelo campo que a regra confere**
   (`arena_id` para a arena, `user_id` para o dono, `coach_id` para o professor).
3. **O nome do campo que a regra usa é contrato** (`user_id` na matrícula,
   `created_by` na inscrição, `arena_id`/`club_id` no dia de jogo).
4. **Dado pessoal em coleção de leitura ampla é proibido**; e-mail/telefone ficam
   em subcoleções `private` ou em `users`.

## 6. Mapa de provas (onde cada garantia é testada)

| Tema | Teste |
|---|---|
| Dia de jogo, papéis e escalada | `tests/rules/gameDayRoles.rules.emulator.mjs`, `gameDaySingles.rules.test.js`, `playGroups.rules.test.js`, `openMatchGameDay.rules.test.js`, `accessEscalation.rules.test.js` |
| Dia de jogo futuro (arena/clube) | `publicGameDaysAhead.rules.test.js`, `clubGameDaysAhead.rules.test.js`, `houseRanking.rules.test.js` |
| Torneio e inscrição | `registrations.rules.test.js`, `securitySweep.rules.test.js`, `misc.rules.test.js` |
| Arena (documentos `{arena}_{uid}`, fila, módulos) | `arenaUserDocs.rules.test.js`, `matchmaking.rules.test.js`, `arenaModules.rules.test.js`, `couponsReferrals.rules.test.js`, `campaignBanners.rules.test.js`, `couponArt.rules.test.js` |
| Usuário, poder e auditoria | `users.rules.test.js`, `auditlogs.rules.test.js`, `adminAccessLogs.rules.test.js` |
| Avisos por e-mail e celular (origem do aviso, segredos, celular confirmado) | `messaging.rules.test.js` |
| Contato no perfil público só com permissão | `athleteContacts.rules.test.js` |
| Professor | `coachLessons.rules.test.js`, `promoMarketing.rules.test.js` |
| Gamificação (inclui as metas do mês ainda sem documento: só o dono lê o ausente) | `gamificationV2.rules.test.js`, `gamification.rules.emulator.mjs` |
| Treino | `training.rules.test.js` |
| Mercado | `marketplace.rules.test.js`, `marketplace.functions.test.js` |
| Ligas (leitura só; nenhuma escrita pelo cliente, nem do admin) | `leagues.rules.test.js` + `functions/leagues.test.js` |
| Storage | `storage.rules.test.js` |
| Rodar tudo | `npm run test:rules` (emulador de Firestore + Storage) |

## 7. O que não está coberto por regra (atenção ao evoluir)

- **Quem cria torneio / pool**: qualquer conta logada (as regras não consultam
  `can_create_pools`).
- **Admin de torneio promove/remove admin** sem distinguir o dono do torneio.
- **Play**: qualquer membro opera a fila mesmo em `owner_only` (§4.3).
- **Recepção da arena** sem conta de gestor: não existe papel intermediário.
- **Evento de clube legado**: qualquer membro edita participantes e jogos.
- **Módulo de arena desligado** e **flags de funcionalidade** controlam a tela,
  não a escrita (a exceção é o Mercado).
- **`viewAsUser`** não reduz poder no servidor.
