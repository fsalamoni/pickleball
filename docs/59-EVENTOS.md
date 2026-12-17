# 59 — Eventos: descrição formatada, mural, convite por link e financeiro

> Pedido do dono em 2026-11-30. Módulo `src/modules/events/` (README lá).
> Este documento descreve o que **está no código**; cada parte entra numa
> etapa (um PR) e só então ganha a sua seção aqui.

## 1. Qual é o "evento"

| O quê | Onde mora | Organiza |
|---|---|---|
| Evento de clube (dia de jogo, confraternização, torneio interno, reunião, outro) | `club_events/{id}` + `dates`, `date_rsvps`, `messages`, `event_invites/{evento}_{uid}` | quem criou, o admin do clube e os administradores do evento (§8) |
| A data do evento que é dia de jogo | `game_days/{id}` com `club_id` e `club_event_id` | idem (docs/25) |
| Dia de jogo do atleta | `game_days/{id}` | quem criou e os administradores nomeados |

Arena, torneio, liga e a agenda da federação/associação têm páginas e
cobrança próprias e ficam fora destas ferramentas.

## 2. Descrição formatada (flag `event_rich_text`, default OFF)

**O que a pessoa vê.** No formulário do evento de clube, a caixa "Descrição"
vira um editor com barra: negrito, itálico, tachado, título, subtítulo, lista,
lista numerada, citação (recuo), link, código, tabela e linha divisória, com
"Prévia". O limite sobe de 1.000 para 5.000 caracteres (`RICH_TEXT_MAX`). Na
página do evento o texto aparece formatado em "Sobre o evento"; na capa e na
lista de eventos do clube vai um resumo de uma linha, sem a marcação
(`plainTextExcerpt`).

**Como é guardado.** O mesmo campo `club_events.description`, em Markdown.
Zero coleção, zero regra, zero índice. Nada migrado.

**Segurança (XSS).** Quem desenha é `MarkdownContent`
(`src/components/ui/markdown-content.jsx`): `react-markdown` com `skipHtml` e
sem `rehype-raw` — HTML escrito no texto é descartado, links levam
`target="_blank" rel="noopener noreferrer nofollow"` e o `urlTransform` padrão
do `react-markdown` descarta `javascript:`. Nunca troque por
`dangerouslySetInnerHTML`.

**Texto antigo.** No Markdown uma quebra de linha simples vira espaço, e a
descrição antiga (uma linha por item) viraria um parágrafo corrido. A página
passa `preserveBreaks`, que transforma cada quebra simples em quebra de
verdade fora de código e tabela (`preserveLineBreaks`,
`src/core/domain/richText.js`, com teste).

**Desligada**, volta a caixa de texto simples (1.000 caracteres) e o texto
aparece como antes, sem formatação.

O editor (`MarkdownEditor`) é o mesmo do fórum do clube; os botões novos
(tachado, subtítulo, linha divisória) aparecem também lá. Desde 2026-12-16 o
mesmo editor e a mesma leitura valem, sem flag, na descrição do torneio e da
liga e nas observações da modalidade (`CompetitionText`, docs/26 §20).

## 3. Mural (flag `event_wall`, default OFF)

Cada evento de clube e cada dia de jogo ganha um mural: publicações com texto e
até 10 fotos, curtidas e comentários.

**Cada evento escolhe (pedido do dono, 2026-12-01).** O mural é uma escolha de
quem organiza cada evento: o evento pode ser só um dia de jogo simples, que não
precisa de nada além dos jogos. O mural **nasce desligado**
(`walls/{chave}.enabled`, ausente = desligado), e quem organiza o liga em Gerir
evento → "O que este evento usa" (§8.2), no aviso "O mural está desligado neste
evento" da própria aba ou, no dia de jogo, no cartão Mural. Desligado:
- a aba Mural some da página do evento e o cartão Mural do dia de jogo só
  aparece para quem organiza;
- a função recusa ver, publicar e comentar a quem não organiza
  (`failed-precondition`); quem organiza segue vendo o que foi guardado;
- nada é apagado: religar devolve as publicações.

O servidor espelha a escolha no próprio documento (`club_events.wall_on` ou
`game_days.wall_on`, gravado só pela ação `settings`, como o `finance_on`), e a
tela decide por ele sem chamar a função. Ligar e desligar entram em
`audit_logs` (`wall_enabled`, `wall_disabled`). A flag nunca esteve ligada em
produção, então nenhum mural existente foi desligado.

**Onde aparece.**
- Evento de clube: aba **Mural** da página do evento (`?aba=mural`; as abas da
  página moram na URL e usam `V2SubTabs`).
- Dia de jogo do atleta e da arena: cartão **Mural**, recolhido, montado no
  `GameDayModule` (`GameDayWallCard`). As três origens recebem o cartão por
  construção.
- Dia de jogo de um evento de clube (`club_event_id`): não mostra o cartão. O
  mural dele é o do evento, e o servidor resolve o dia para o evento
  (`functions/eventTargets.js`).

**Quem faz o quê.** A conta é do servidor (`resolveTarget`), espelhando as
regras de leitura do evento e do dia:

| | Ver e curtir | Publicar | Comentar | Fixar, ocultar, apagar de outros, ajustes |
|---|---|---|---|---|
| Evento de clube | quem vê o evento (organiza, convidado, membro do clube em evento público) | os mesmos, se o mural for "todos publicam" | os mesmos, com comentários abertos | quem criou, admin do clube, admin da plataforma |
| Dia de jogo | quem participa e, em dia público, quem tem conta | quem participa (criador, administrador nomeado, inscrito, membro do clube do dia) | os mesmos | criador, administrador nomeado, gestor da arena, admin do clube, admin da plataforma |

- Quem publicou edita o próprio texto e apaga o que é seu.
- Ninguém denuncia a própria publicação.
- Com **3 denúncias de pessoas diferentes** a publicação sai do ar
  (`status: 'hidden'`) até quem organiza devolvê-la ou apagá-la. Quem organiza é
  avisado na primeira denúncia.
- Quem organiza escolhe nos **Ajustes do mural** quem publica (`all` ou
  `organizers`), se os comentários ficam abertos e se o mural segue ligado.
- Remoção por quem organiza avisa o autor e grava em `audit_logs`.
- Um comentário avisa o autor da publicação.

**Onde mora.** `wall_posts`, `wall_comments` e `walls/{chave}` (chave
`club_event_{id}`, `game_day_{id}` ou `person_event_{id}` — o evento de
qualquer pessoa, docs/65 §2.4). As três coleções **não têm regra**: só a
função `eventWall` (`functions/eventWall.js`) lê e escreve. O motivo é o teto do
`firestore.rules` (docs/03 §4.3). Isso também traz duas garantias de
privacidade:
- **Nenhum uid chega à tela.** Cada item diz só se é `mine`, e a contagem de
  denúncias só vai a quem modera.
- As **fotos** só são aceitas da pasta da própria pessoa
  (`uploads/{uid}/mural/`) e do bucket do projeto (`validateWallPost`). O envio
  apaga a localização (`uploadImage`).

**Limites.** Texto até 2.000 caracteres, comentário até 1.000, 10 fotos,
20 publicações por página (fixadas primeiro, depois as mais novas). A régua tem
cópia no cliente (`src/modules/events/domain/wall.js`) com paridade
(`functions/eventWall.parity.test.js`).

**Ciclo de vida.**
- Apagar o evento ou o dia de jogo apaga o mural inteiro, com as fotos
  (gatilhos `eventWallCleanupClubEvent` e `eventWallCleanupGameDay`).
- A exclusão de conta apaga as publicações e os comentários da pessoa e tira as
  curtidas e denúncias dela das publicações dos outros (`coletarMural`). O
  comentário de outra pessoa numa publicação apagada só sai quando o mural sai:
  apagar conta nunca apaga o que é de outra pessoa.
- A exportação de dados leva o que a pessoa publicou e comentou (ação `mine`,
  bloco `event_wall`).
- Com a flag desligada o mural some da tela e a função recusa tudo, menos a
  exportação. Nada é apagado.

## 4. Convite por link (flag `event_invite_links`, default OFF)

Quem organiza gera um link para mandar pelo WhatsApp (ou onde quiser). Quem abre
entra (ou cria a conta), diz se vai e, nas datas com dia de jogo, se vai jogar —
**mesmo sem ser do clube**.

**Onde se gera.**
- Evento de clube: aba **Participantes** (`V2EventParticipantsPanel`), quadro
  "Convite por link", para quem criou o evento, o admin do clube e o admin da
  plataforma.
- Dia de jogo do atleta: cartão **Convite por link**, recolhido, no
  `GameDayModule` (`GameDayInviteLinkCard`), só para quem organiza.
- Dia de jogo de **arena** (inclusive o do jogo aberto) **não tem link**: ele
  tem vagas, inscrição por quadra e página própria. O dia de jogo de um evento
  de clube usa o link do evento. Dia arquivado não aceita link.

O quadro (`EventInviteLinkPanel`) deixa escolher a validade (7, 30 ou 90 dias;
padrão 30), copiar, mandar no WhatsApp (`wa.me/?text=`, sem número),
compartilhar, **trocar** (o anterior para de valer) e **desligar**. Mostra até
quando vale e quantas pessoas responderam por ele. Há **um link vivo por
evento**: gerar outro apaga o anterior.

**A página do convite** (`/convite/evento/:token`, `V2EventInvite`):
- Sem conta: o `MainEntry` do `App.jsx` mostra o nome do evento, quem convidou,
  o local e as próximas datas, com **Criar conta** (`/login?next=…&modo=criar`,
  o login já aberto no cadastro) e **Já tenho conta, entrar** (`/login?next=…`)
  — a pessoa volta direto ao convite. O `MainEntry` monta o convite como ROTA (`convite/evento/:token`):
  🐞 até 2026-12-08 ele era escolhido por `startsWith` sob o `/*`, o
  `useParams()` da página vinha sem token e quem abria o link sem conta ficava
  no "carregando" para sempre (`src/App.mainEntry.runtime.test.jsx`).
- O caminho inteiro de quem é NOVO (abrir o link → criar a conta → aceitar os
  documentos → completar o cadastro → voltar ao convite → responder) é provado
  no navegador, com as funções no emulador, em `tests/e2e/convite.spec.js` —
  dia de jogo, evento de clube e o link do clube com código (`?invite=`). O
  aviso dos documentos e o cadastro abrem POR CIMA do convite e não levam a
  pessoa para outro lugar.
- Com conta, evento de clube: **Vou / Talvez / Não vou**; depois, data a data,
  "Vou jogar" / "Não vou jogar" (ou "Vou" / "Não vou" na data sem dia de jogo),
  "Pôr na agenda" (.ics, `buildICS`) e os atalhos para o evento e o dia de jogo.
- Com conta, dia de jogo: **Vou jogar** (entra no dia) e "Pôr na agenda". Sair
  é o "Sair" de sempre, dentro do dia de jogo.
- Quem organiza vê que o link é dele e não responde por ele.
- Link inexistente, vencido, trocado, desligado, de dia arquivado ou com a flag
  desligada: a mesma mensagem neutra ("Este link não está disponível agora").

**O que o servidor grava** (callable `eventInvite`, `functions/eventInvite.js`;
só `peek` aceita quem não entrou):

| Ação | Quem | Efeito |
|---|---|---|
| `link_get` / `link_create` / `link_revoke` | quem organiza (`canModerate`) | lê, cria ou apaga o link do evento em `event_invite_links` |
| `peek` | qualquer um com o token | o mínimo para a página: título, quem convidou, local, próximas datas (até 8) e, com conta, as respostas da pessoa. Com conta, dá também a **passagem** (abaixo) |
| `respond` (evento de clube) | conta logada com o token | cria `event_invites/{evento}_{uid}` com `source: 'link'` e `invited_by`, ou troca o `status`. A pessoa vira convidada e passa a ler o evento pelas regras de sempre (`isEventInvitee`) |
| `respond` (dia de jogo) | idem, só `going` | põe a pessoa no dia (abaixo) |
| `date_join` | convidado do evento (pelo token ou pelo `id`) | grava `date_rsvps/{data}_{uid}`; com "vou" numa data com dia de jogo, põe a pessoa no dia |

**A passagem: o link basta** (pedido do dono, 2026-12-02). Quem abre um link
válido com a conta passa a ver o evento ou o dia de jogo, esteja ou não na
lista de convidados (`darPassagem`): no evento de clube nasce o convite de
sempre ainda sem resposta (`status: 'invited'`, `source: 'link'`), que abre o
evento pelas regras e, pelo §4.2, os dias de jogo dele a quem é de fora do
clube; no dia de jogo, o uid entra em `member_uids` + `invited_uids` (ler,
sem participante). O `date_join` pelo token também dá a passagem, então "Vou
jogar" numa data funciona antes de responder ao evento. Só para quem ainda não
via; conta um uso do link, uma vez. A página do convite mostra "Abrir o
evento" / "Ver o dia de jogo" já antes da resposta.

**Entrar no dia de jogo** (`noDia`, numa transação) acrescenta o uid a
`member_uids` e `invited_uids` e cria o participante no formato de
`buildGameDayParticipant` (`source: 'joined'`, `via_link: true`). É o servidor
quem faz porque a regra do `game_days` não deixa quem é de fora do clube entrar
no dia do clube. Estar em `invited_uids` mantém a pessoa lendo o dia depois e
deixa o "Sair" de sempre (`leaveGameDay`) funcionar. O mesmo caminho serve ao
convidado de fora do clube na página do evento: com a flag ligada, o "Vou" da
data com dia de jogo (`V2EventDatesPanel`) passa por `date_join`.

**Avisos.** A primeira resposta "vou" ou "talvez" de cada pessoa avisa quem
organiza o evento (link para `?aba=participantes`); quem entra num dia de jogo
pelo link avisa quem criou o dia. "Não vou" não avisa. Cada caso grava em
`audit_logs` (`event_invite_link_answered`, `event_invite_link_joined`).

**Participantes.** A aba mostra a resposta de cada convidado (Vai, Talvez, Não
vai, Convidado), as contagens por resposta e o selo "Chegou pelo link de
convite".

**Privacidade e ciclo de vida.**
- `event_invite_links/{sha256(token)}` **não tem regra**: só o servidor lê e
  escreve. O token tem 32 caracteres aleatórios (`INVITE_TOKEN_PATTERN`).
- O token não sai da página do convite: o link de ajuda troca o segmento por
  `link` (`helpLinkFor`) e o relatório de erros já corta segmentos longos.
- Apagar o evento ou o dia de jogo apaga os links (os mesmos gatilhos do mural).
- A exclusão de conta apaga os links que a pessoa gerou; o convite
  (`event_invites`) e as presenças seguem as regras de sempre da exclusão.
- Com a flag desligada a página mostra a mensagem neutra, o quadro some e a
  função recusa tudo. Nada é apagado; quem já respondeu segue no evento.

A régua (validades, respostas, formato do token) tem cópia no cliente
(`src/modules/events/domain/invite.js`) com paridade em
`functions/eventInvite.test.js`.

### 4.1 Convidar quem não está na plataforma (evento de clube, mesma flag)

Pedido do dono, 2026-12-01: como no dia de jogo, o evento de clube convida
gente de fora do clube (o "Convidar atletas" já trazia os atletas de toda a
plataforma) e de fora da plataforma. Em Gerir evento → Participantes, o quadro
**"Convidar quem não está na plataforma"** (`EventGuestEmailInvites`, em
`src/v2/components/events/EventOutsidePeople.jsx`) pede nome e e-mail. Só quem
**organiza** usa (a resposta diz se o e-mail já tem conta, e isso não é para
qualquer participante descobrir).

- Ações da `eventManage` (`functions/eventEmailInvites.js`): `guest_email_add`,
  `guest_email_list`, `guest_email_remove`.
- E-mail de uma conta DAQUI (Auth **e** `users/{uid}`) ⇒ o convite de sempre na
  hora (`event_invites/{evento}_{uid}`, `source: 'email'`) e o aviso. Sem conta
  ⇒ o pedido fica em `event_email_invites/club_event_{id}` (`people[]`,
  `pending_emails[]`, até 200, **90 dias**), **sem regra**: só o servidor lê e
  grava.
- A plataforma **não manda e-mail**: quem organiza manda pelo próprio e-mail
  (`mailto:`) ou WhatsApp, com a mensagem pronta e o link de entrar. Quando a
  pessoa cria a conta com aquele e-mail, o gatilho `eventEmailInviteOnUserCreated`
  troca o pedido pelo convite de sempre (com o aviso) — não precisa confirmar o
  e-mail: é só um convite, ela responde.
- O convidado responde e entra nos dias de jogo como qualquer convidado (o dia
  de jogo continua aceitando o "convidado sem conta" do próprio dia).
- Apagar o evento apaga os pedidos (`cleanupAdmins`).

### 4.2 O convidado de fora do clube vê o evento inteiro (sem flag)

Pedido do dono, 2026-12-02: quem entra num evento pelo convite, mesmo sem ser
do clube, tem o acesso **garantido** — a partir do convite o evento fica
disponível e visível para ele. Valia para o evento, as datas, a conversa e a
lista de participantes (a regra lê `event_invites/{evento}_{uid}`), mas **não**
para o dia de jogo de cada data: o `game_days` do clube só abre para quem é do
clube ou está em `member_uids`. O convidado de fora via "Organização de jogos"
com erro e o dia não aparecia nos dias de jogo dele.

- O servidor (`functions/eventGuestAccess.js`) põe o convidado de FORA do clube
  nos dias de jogo do evento como convidado do dia: `member_uids` +
  `invited_uids` + a cópia `event_guest_uids` (o que veio do evento). Ler não
  dá poder nenhum; jogar segue pelo "Vou" da data.
- Quando: convite criado (gatilho `eventInviteSeats`, qualquer origem — link,
  e-mail, "Convidar atletas", administrador nomeado), dia de jogo novo do
  evento (`eventAdminsGameDay`) e ao abrir o evento (ação `role` da
  `eventManage`), que conserta o convite anterior a esta regra **sem
  migração**.
- Convite apagado tira só o que o evento deu: quem está jogando no dia, quem o
  organiza e quem o criou continuam lendo.
- Quem é do clube não é tocado (já lê pelo clube). **Não depende de flag**, e o
  "Vou" da data do convidado de fora (`eventInvite` → `date_join` pelo id do
  evento) também não: só o caminho pelo token do link exige `event_invite_links`.
- Zero regra nova: `member_uids` e `invited_uids` já existiam.

## 5. Vagas, acompanhantes e prazo (mesma flag `event_invite_links`)

Só no **evento de clube** (o dia de jogo do atleta segue com a inscrição de
sempre).

**Quem organiza** (criador, admin do clube, admin da plataforma) abre, na aba
Participantes, o quadro **Vagas, acompanhantes e prazo**
(`EventSeatsSettings`) e escolhe:
- **Vagas** (1 a 2.000; em branco, sem limite). Contam a pessoa e quem vai com
  ela.
- **Acompanhantes por pessoa** (0 a 10). Cada acompanhante vai numa
  **categoria do evento** e diz **quem é** (§5.1, §5.3). Criança não precisa
  de conta.
- **Responder até** (data e hora; em branco, sem prazo). Depois do prazo só dá
  para responder "Não vou"; quem já vai mantém o lugar, mas não aumenta o grupo.

O quadro mostra quantas vagas estão ocupadas e quantos esperam.

**Quem responde** usa o cartão `EventAttendanceCard`, o mesmo na aba
Participantes e na página do convite. Ele tem Vou / Talvez / Não vou, **em
que categoria a pessoa vai** (§5.3), quem vai junto, as vagas livres, o prazo
e a posição na lista de espera. Com a flag
ligada, a resposta da aba Participantes passa pelo servidor (ação `attend`);
sem a flag, segue o "Participar / Sair do evento" de sempre.

**Quem fica com a vaga** é uma conta só, `allocateSeats`
(`functions/eventSeatsPolicy.js`, cópia em `src/modules/events/domain/seats.js`
com paridade em `functions/eventSeats.test.js`):
1. Quem já está confirmado mantém o lugar, na ordem de chegada (`queue_ms`).
2. A lista de espera ocupa o que sobra, na mesma ordem. Um grupo grande que não
   cabe não segura a fila: quem cabe entra.
3. Diminuir as vagas manda os **últimos** confirmados para a fila, avisando-os.

Quem já vai e tenta aumentar o grupo sem vaga é recusado (não perde o lugar).
Quando alguém sai, responde "Não vou", diminui o grupo ou é removido, a fila
anda e quem entrou é avisado ("Abriu uma vaga: você está confirmado").

**Onde mora.**
- `event_settings/club_event_{id}` (`capacity`, `companions_max`,
  `respond_by_ms`, `updated_ms`, `updated_by`) **não tem regra**: só o servidor
  lê e grava. Gravar audita (`event_seats_settings_saved`).
- A resposta continua no `event_invites/{evento}_{uid}`, que ganha `party`
  (`[{id, kind: 'adult'|'child', name, cat?, plays?, uid?, has_email?}]`,
  §5.1), a categoria da própria pessoa (`self_cat`, `self_kind`,
  `self_plays`, §5.3), `queue_ms`, o status `waitlist` e, quando quem
  organiza respondeu pela pessoa, `answered_by`/`answered_by_name` (§5.2).
- As regras ainda deixam o navegador gravar o convite (o "Participar" antigo, o
  início, o organizador removendo alguém). Por isso o gatilho
  `eventInviteSeats` refaz a conta a cada escrita que mexe nas vagas. Uma
  resposta gravada direto com o evento lotado vai para a fila. A conta é
  determinística: o gatilho que dispara depois da própria escrita não muda
  nada. Sem limite de vagas, o gatilho não faz nada.
- Quem está na lista de espera não entra nos dias de jogo do evento
  (`date_join` recusa) até ser confirmado.
- A agenda do início mostra o evento com "Lista de espera".
- Com a flag, a capa do evento ganha **Adicionar à agenda** (o `.ics` do
  `AddToCalendarButton`, horário de Brasília) e **Como chegar** (o local no
  Google Maps). Nada é gravado.
- Apagar o evento apaga os ajustes. A exclusão de conta apaga o convite da
  pessoa (com os acompanhantes), e a fila anda pelo gatilho.

### 5.1 Quem é cada acompanhante

Cada acompanhante tem duas escolhas no `EventAttendanceCard` (`CompanionRow`):
- **A categoria** (§5.3), que dá o tipo (`kind`, adulto ou criança) e se
  **joga** (`plays`). Acompanhante antigo, gravado sem categoria, segue com o
  `kind`/`plays` que tinha (sem `plays`, adulto joga e criança não —
  `companionPlays`). A sugestão de modalidades conta só quem joga.
- **Quem é**: alguém da plataforma ("Escolher da plataforma", o `PersonPicker`
  com os convidados do evento primeiro) ou um **nome**, com **e-mail** se tiver.

Como o servidor grava (`answerEvent`, `normalizeParty` nas duas cópias):
- Cada acompanhante ganha um `id` estável (`c1`, `c2`…).
- **Com conta** (`uid`): a conta tem de existir; o nome vem do cadastro, não do
  que foi digitado. A própria pessoa e a mesma conta duas vezes são recusadas.
  Quem entra no grupo é avisado ("{nome} incluiu você no grupo…") e, sem
  convite, recebe um `event_invites` com `source: 'party'` (status `invited`).
  Na lista ele aparece como "Vai com {nome}".
- **Sem conta, com e-mail**: o e-mail **não vai para o convite**, que quem
  participa lê. Ele fica no mesmo pedido dos convidados de fora
  (`event_email_invites/club_event_{id}`, sem regra), com `host` (quem levou)
  e `party_id`; o convite guarda só `has_email: true`. Responder de novo com
  `has_email: true` mantém o e-mail; sem ele, o e-mail sai. Quando a pessoa
  cria a conta com aquele e-mail, ela é convidada (`source: 'party'`) e, **com
  o e-mail confirmado**, passa a ser o acompanhante (`uid` + nome do cadastro)
  — `onUserCreated` em `functions/eventEmailInvites.js`. Conta que já existe
  não é procurada pelo e-mail digitado: isso revelaria quem está na
  plataforma. Para ela, escolhe-se a pessoa na lista. Quem organiza vê esses
  e-mails em "Convidar quem não está na plataforma". Apagar o convite de quem
  levou (sair, ser removido, excluir a conta) apaga os e-mails dele
  (gatilho `eventInviteSeats`).
- **Ninguém conta duas vezes.** O acompanhante com conta que também respondeu
  "Vou" (ou está na fila) por conta própria ocupa só o lugar dele: nas vagas
  (`ownSeatUids` em `allocateSeats`/`seatSummary`), no "+N acompanhantes" da
  lista e na sugestão de modalidades.
- O nome do acompanhante com conta fica no grupo de quem o levou mesmo se a
  conta dele for excluída depois (como o nome digitado de quem não tem conta).

### 5.2 Quem organiza responde por um convidado

Em Gerir evento → Participantes, cada pessoa da lista tem **Responder**
(`AnswerForDialog`, o mesmo `EventAttendanceCard` com `paraOutro`). Serve para
quando a pessoa avisou por fora (mensagem, ligação). A ação é `attend_for` da
callable `eventInvite`:
- Só quem organiza (`canModerate`) e só para quem já está na lista do evento.
- O prazo não barra. As vagas sim: lotado, a pessoa vai para a fila.
- Grava a resposta e o grupo como se fosse dela, mais `answered_by` e
  `answered_by_name`. A lista mostra "Resposta registrada por {nome}".
- A pessoa é avisada ("{nome} confirmou a sua presença…", com "se não for
  assim, responda"). Quando ela mesma responde depois, a marca sai e vale a
  resposta dela.
- Audita `event_answer_for`.

### 5.3 Confirmar numa categoria do evento

Quem diz "Vou" ou "Talvez" escolhe **em que categoria vai** ("Você vai como",
ou "{nome} vai como" quando quem organiza responde pela pessoa), e cada
acompanhante também. A lista é a do evento (`attendCategories`, nas duas
cópias da régua):
- Com o **financeiro** ligado (flag `event_finance` + "Cobrar" ligado no
  evento) e categorias cadastradas, são **as categorias do financeiro**, com o
  valor ao lado ("Adulto que joga · R$ 50,00", "Criança · Gratuito"). Uma
  "Criança que joga" é só criar a categoria com "criança" e "joga".
- Sem financeiro, as três padrão: **Adulto que joga** (`adult_play`),
  **Adulto que não joga** (`adult_watch`) e **Criança** (`child`, não joga).
  Os ids são gravados: nunca renomeie.

Como o servidor grava (`answerEvent`, ações `attend`, `attend_for` e a
resposta pelo link, todas com `self_cat`):
- A categoria é conferida contra as do evento lidas **no servidor**
  (`categoriasDoEvento`); dela saem `self_kind`/`self_plays` (e o `kind`/`plays`
  de cada acompanhante). Quem escolhe não consegue dizer que a categoria
  "joga" se ela não joga.
- Categoria que não existe (tirada do financeiro depois) não é gravada:
  `self_cat` fica nulo e o tipo e o "joga" de antes continuam. Na tela, a
  pessoa vê "A categoria escolhida antes saiu do evento" e a equivalente
  (mesmo tipo e mesmo "joga") já escolhida, para salvar de novo.
- Responder sem mandar a categoria (cliente antigo, "Não vou") mantém a de
  antes. O campo é opcional: convite antigo, sem categoria, segue valendo.
- O aviso de quando quem organiza responde pela pessoa diz a categoria
  ("Como \"Adulto que joga\". Se não for assim…").
- `seats_get` devolve `categories`, a lista que a tela mostra.

O que a categoria decide:
- **Quanto pagar.** A escolha sugerida no financeiro (`suggestSelection`,
  `suggestPeople`) põe cada pessoa na categoria em que ela confirmou
  (`categoryOf`: a escolhida; sem ela, a equivalente pelo tipo e pelo "joga").
- **Quem joga.** A sugestão de modalidades (`eventPlayerPool`) traz
  `plays: false` para quem confirmou numa categoria que não joga, e essa
  pessoa vem desmarcada (§12.4a). Acompanhantes, idem (`companionPlays`).
- **O que a organização vê.** Em Participantes, com a flag, uma faixa com
  quantos vão em cada categoria (`attendTotals`: só quem disse "Vou", contando
  a pessoa e os acompanhantes, e quem tem lugar próprio uma vez só); cada
  pessoa mostra a categoria dela e cada acompanhante a dele.

## 6. Financeiro (flag `event_finance`, default OFF)

> O mesmo financeiro é a **sacola de inscrições do torneio** (alvo
> `tournament`, flag `tournament_bag`): ver docs/64. Lá não há categorias nem
> extras (as linhas saem das inscrições) e o link de pagamento
> (`pay_link_url`) e a imagem do QR Pix (`pix_qr_url`, só da pasta
> `uploads/{uid}/pix-qr/`) valem para todo alvo. O bloco "Como pagar" da
> pessoa é o `PixPayBox` (QR + "Pix copia e cola" que quebra em linhas).
>
> E o **evento de qualquer pessoa** (alvo `person_event`, flag
> `events_for_all`) usa este mesmo financeiro, o mural (§3) e o convite por
> link (§4): ver docs/65 §2.4.

Vale no **evento de clube** (aba **Financeiro**, `?aba=financeiro`) e no **dia
de jogo do atleta** (cartão **Financeiro** do `GameDayModule`, recolhido). O
dia de um evento de clube usa o financeiro do evento; dia de arena e jogo
aberto não têm (a arena cobra pela reserva). É **opcional**: quem organiza
liga para o evento dele. O painel é um só, `EventFinancePanel`
(`src/v2/components/events/finance/`), e tudo passa pela callable
`eventFinance` (`functions/eventFinance.js`).

**Quem organiza** (criador, administradores nomeados do dia, admin do clube,
gestor da arena, admin da plataforma: o mesmo `canModerate` de
`functions/eventTargets.js`) abre **Configurar** (`EventFinanceSettings`):
- **Categorias de participação** (até 12): nome, valor, adulto ou criança, joga
  ou não. Nasce com "Adulto que joga", "Adulto que não joga" e "Criança" (0,00).
- **Itens extras** (até 12): camiseta, kit, almoço, com opções (P, M, G) e
  valor. Somam ao total de quem escolhe.
- **Pix**: chave, nome e cidade de quem recebe (o mesmo `buildPixPayload` do
  torneio: o QR e o copia e cola já levam o valor que falta).
- **Pagar até** (data e hora; depois, quem deve aparece como atrasado),
  **instruções** (dinheiro na entrada etc.).
- **Tesoureiros** (até 10, `PersonPicker`): confirmam pagamentos e montam
  participações, sem mexer no resto do evento. Só quem organiza muda a
  configuração.
- **Quem vê o resumo**: só a organização (padrão) ou também quem participa
  (só os totais, nunca quem pagou o quê).

Ligar grava o sinal `finance_on` no `club_events`/`game_days` (só o servidor).
Com ele, quem participa vê a aba/cartão; desligar esconde de novo e não apaga
nada.

**Quem participa** (`MyEventDue`) escolhe quantas pessoas vão em cada categoria
e os extras. No evento de clube a escolha já vem sugerida pelos acompanhantes
da resposta (§5). Vê o total, paga pelo Pix e toca em **Já paguei** (desde 2026-12-17 com um ou mais comprovantes, cada um com o valor, conferidos um a um pela organização — aceitar com o valor que caiu na conta ou recusar com o motivo; o mesmo vale no torneio, docs/64 §8) com uma
observação e o comprovante (PDF ou imagem, `ChargeProofField` da federação,
enviado para `uploads/{uid}/private/evento/`). Nunca se marca como pago: a
organização é avisada e confirma. Pode mudar a escolha enquanto a organização
não dispensou nem cancelou.

**O caixa** (`EventDuesBoard`, organização e tesoureiros):
- o resumo: esperado, recebido, a receber, pessoas, atrasados e quantos de cada
  categoria e extra (para encomendar camisetas, por exemplo);
- a lista com busca e filtros (falta pagar, pagos, atrasados) e a planilha
  (`duesCsv`, com categorias, extras, pago e o que falta);
- em cada participação: **Registrar pagamento** (valor, Pix, dinheiro, cartão
  ou transferência; pagar em parte vale), **Corrigir** um pagamento já
  registrado (`pay_edit`: valor, forma e observação, com motivo; o de antes
  fica no próprio pagamento, em `edits[]`, e aparece embaixo dele; a situação é
  refeita e quem pagou é avisado quando o valor muda; estornado não se
  corrige), **Estornar** com motivo (o pagamento fica riscado, nunca apagado), **Dispensar** e **Cancelar** com motivo,
  **Reabrir**, ver o **comprovante** e **Editar** (categorias, extras e um
  ajuste em reais com motivo; negativo é desconto);
- **+ Participação**: monta a de alguém com conta (`PersonPicker`) ou só com o
  nome (quem não tem conta, quem pagou em dinheiro na porta).

A situação de cada participação é calculada, nunca digitada (`dueStatus`):
cancelada > dispensada > paga > paga em parte > pagamento informado > em
aberto. Valor zero conta como pago ("Gratuito").

**A conta é uma só**, `functions/eventFinancePolicy.js`, com cópia em
`src/modules/events/domain/finance.js` e paridade em
`functions/eventFinance.test.js`. A escolha grava o **preço do momento**:
mudar a tabela depois não muda o que cada um já escolheu.

**Onde mora.**
- `event_finance/{club_event_|game_day_}{id}` (configuração) e
  `event_dues/{chave}__{uid}` (ou `__g…` para quem não tem conta) **não têm
  regra**: só o servidor lê e grava. A tela recebe a participação sem o caminho
  do comprovante; o arquivo só sai pela ação `proof` (dono, organização ou
  tesoureiro), e quando é a organização que abre, fica na auditoria.
- Toda escrita da organização audita (`event_finance_saved`,
  `event_finance_payment`, `event_finance_payment_edited` com o antes e o
  depois, `event_finance_due_set`, `event_finance_due_*`).
- Avisos: "Pagamento informado" a quem organiza e aos tesoureiros (uma vez por
  informe) e "Pagamento confirmado" / "recebido em parte" a quem pagou.
- Apagar o evento ou o dia apaga a configuração e as participações (os mesmos
  gatilhos do mural). A exclusão de conta mantém a participação nas contas do
  evento sem o nome, a observação e o comprovante ("Atleta removido"). A
  exportação de dados leva as participações da pessoa (`event_finance`).

### 6.1 Quem paga por outros diz quem são

Na escolha da participação (a própria, ou a que a organização monta para
alguém), "**Quem é cada pessoa**" (`DuePeople`) diz, categoria por categoria,
por quem se paga: "Sou eu", uma **conta da plataforma** (o mesmo campo do
acompanhante, `WhoIsField`, com o grupo do convite em destaque) ou um
**nome**, com e-mail se tiver. É opcional: a quantidade continua valendo
sozinha. A primeira sugestão já vem do grupo do convite (`suggestPeople`): a
pessoa e os acompanhantes, cada um na categoria do tipo dele (adulto/criança,
joga ou não).

- **Ninguém paga duas vezes** (servidor, `pessoasConferidas`): uma conta só
  entra na participação de outra pessoa se não tiver a própria valendo (não
  cancelada) e não estiver na de mais ninguém; a pessoa incluída não escolhe a
  própria (`choose` recusa: "Sua participação já está na de Fulano") e a
  organização também não a monta; reabrir uma participação cancelada é
  recusado se alguém dela já estiver paga em outro lugar.
- **Quem foi incluído fica sabendo**: um aviso ("Fulano incluiu você no
  pagamento do evento") uma vez por inclusão, e no próprio financeiro a frase
  "Sua participação está na de Fulano. Você não precisa pagar de novo." com a
  situação daquela participação — nunca o valor dela (`covered_by` no `get`).
- **A organização vê os nomes**: "Quem vai: …" em cada participação do caixa,
  a busca acha pelo nome deles e a planilha ganha a coluna "Quem vai".
- **A sugestão de modalidades conta essas pessoas** (§12.4a): conta que está
  numa participação de categoria que joga entra como quem vai (menos quando
  ela mesma respondeu "Não vou"); quem só tem o nome entra como acompanhante
  sem conta, sem repetir quem já veio do grupo do convite (`eventDueGuests`).
  Quem foi pago sem dizer quem é não entra — diga quem é.
- **Onde mora**: `event_dues.people[]` (`id`, `cat`, `uid` ou `name` +
  `email`) e `covered_uids` (as contas, menos quem paga; é por ele que o
  servidor procura). A lista só chega a quem pagou e à organização — o
  documento não tem regra. A exclusão de conta troca o nome da pessoa por
  "Usuário removido" na participação de quem pagou por ela; o pagamento fica.
- A conta das pessoas (`normalizePeople`, `coveredUids`) tem cópia no cliente
  e paridade em `functions/eventFinance.test.js`.

## 7. Contas do evento (mesma flag `event_finance`)

Além do caixa das participações, a organização e os tesoureiros controlam
**todas as receitas e despesas** do evento. O painel ganha duas abas:
**Lançamentos** e **Prestação de contas** (Caixa · Lançamentos · Prestação de
contas · Configurar).

As contas **não dependem de cobrar a participação**: com o financeiro
desligado para quem participa (`settings.enabled` falso), quem organiza segue
vendo Lançamentos, Prestação de contas e Configurar — só o Caixa some, porque
ele é das participações. Um evento gratuito também tem patrocínio, despesas e
parcelas de parceiros. A sub-aba que abre sai de `financeSubTab`
(`domain/finance.js`): Caixa com a cobrança ligada; sem ela, Lançamentos se já
houver algum lançamento e Configurar se não houver. O servidor já aceitava:
`get` devolve as contas a quem organiza e `entry_add` não exige a cobrança
ligada (só rateio e escolha da participação exigem). 🐞 Até a revisão de
2026-12-17 a tela escondia as contas nesse caso, e a parcela de parceiro
recebida, embora gravada, não aparecia em lugar nenhum.

**É a contabilidade da federação e do clube, com o escopo trocado** — nada foi
copiado. A aba Lançamentos é a mesma `FedLedgerTab`; o evento entra como um
terceiro escopo em `accountsScope.js` (`eventAccountsEntity`, `kind: 'event'`):
chama `eventFinance` em vez de `federationAccounts`/`clubAccounts`, envia o
anexo para `evento-contas/{uid}/` e invalida o financeiro do evento. A régua do
lançamento é a mesma `validateEntry` (`functions/federationAccountsPolicy.js` ↔
`domain/accounts.js`, paridade), com `scope: 'event'` escolhendo as categorias
do evento:
- **receitas**: patrocínio, doações, vendas no evento, outras;
- **despesas**: quadra e espaço, bolas e material, comida e bebida, troféus e
  brindes, camisetas e uniformes, arbitragem, transporte, hospedagem,
  decoração, taxas e serviços, reembolsos, outras.

Os ids são gravados: nunca renomeie. **Participações** (`participations`) não
se lança: cada pagamento recebido (não estornado) já entra sozinho como receita
automática ("Participação paga", `duesIncomeItems`). Por isso o evento **não
tem importação de extrato**: ela contaria os pagamentos duas vezes. Também não
há ano nem orçamento: o evento é um período só.

O que o evento tem a mais que a federação:
- **Previsão**: a despesa ou receita que ainda vai acontecer (o aluguel da
  quadra do mês que vem) entra marcada **Previsto**, pode ter data futura e não
  conta no saldo, só no **saldo previsto**. Quando acontece, **Aconteceu**
  (`entry_settle`) confirma a data e o valor de verdade (o previsto fica
  guardado em `planned_amount_cents`).
- **Rateio das despesas** (`split_apply`): as despesas menos as outras receitas
  (com ou sem as previsões, a escolha é de quem divide) repartidas entre as
  participações por **peso de categoria** (0 a 100: a criança paga meia com
  50, quem não joga fica de fora com 0). O valor de cada uma vira
  `split_cents` e **soma** ao preço da categoria; para cobrar só a divisão,
  use categorias com preço zero. A divisão é em centavos inteiros com o maior
  resto (soma exata), dispensadas e canceladas não entram, e a tela manda a
  base que mostrou: se as contas mudaram no meio, o servidor recusa e pede para
  conferir de novo. Quem teve o valor mudado é avisado. Depois de um novo
  lançamento a tela avisa que o rateio ficou desatualizado. **Desfazer**
  (`split_clear`) zera as partes.
- **Fechamento** (`close`, só quem organiza): congela o retrato (participações,
  outras receitas, despesas, saldo, por categoria) e exige dizer o que acontece
  com o que sobrou (devolvido, guardado para o próximo evento, doado, outro
  destino explicado na nota). Fechadas, **nada muda**: nem pagamento, estorno,
  participação, lançamento ou rateio (o servidor recusa; a tela esconde os
  botões). "Já paguei" e o comprovante continuam. **Reabrir**
  (`reopen_accounts`) pede motivo; os dois ficam no **histórico**.
- **Prestação de contas para quem participa**: com "Quem vê o resumo" em
  "também quem participa", o fechamento aparece para todos
  (`EventClosingSummary`) — só os totais, as categorias, o destino e a nota,
  nunca quem pagou o quê — e cada um recebe um aviso ao fechar.

**Parcelas dos parceiros (2026-12-17, flag `event_partners`, docs/65 §5).**
Com os parceiros ligados, a parcela recebida de um patrocinador ou paga a um
fornecedor entra nos Lançamentos sozinha (`auto: 'partner'`, rótulo "Parcela de
parceiro"), e a que ainda não aconteceu aparece como previsão
(`partner_planned`) — sem "Aconteceu" (marca-se na aba Parceiros). Elas entram
no saldo, no rateio e no fechamento como qualquer receita/despesa, mas nunca
viram documento em `event_ledger`; com as contas fechadas, a aba Parceiros não
muda dinheiro.

### 7.1 Corrigir um lançamento (2026-12-13)

Lançamento errado (valor, data, categoria, descrição, quem pagou ou recebeu,
anexo) se **corrige** pelo lápis da linha (`entry_edit`, organização e
tesoureiros), sem estornar e lançar de novo. É **só do evento**: na federação
e no clube o lançamento segue sem edição (a prestação de contas é oficial). Regras:
- **motivo obrigatório** (10 caracteres, a mesma régua do estorno); a versão
  de antes vai para `edits[]` do lançamento (até 20, as mais novas) com quem,
  quando, por quê e o que mudou — a lista mostra "Corrigido N×" com o que era
  antes; a auditoria (`event_ledger_edit`) leva o antes e o depois;
- a régua é a mesma do lançamento novo (`validateEntry`, `scope: 'event'`):
  realizado não vai para o futuro; **previsto segue previsto** (a data pode
  ser futura; vira realizado só em "Aconteceu");
- **estornado não se corrige** (lance de novo) e, com as **contas fechadas**,
  nada muda; participação paga (linha automática) se corrige no Caixa;
- o **anexo** fica até a pessoa tirar ou trocar; o novo vai para um caminho
  novo em `evento-contas-oficial/{chave}/` e o de antes continua guardado;
- "Nada mudou" é recusado; depois da correção, o rateio já feito aparece como
  desatualizado (o mesmo aviso de um lançamento novo).

**Onde mora.** `event_ledger/{id}` (sem regra, só o servidor: `target_key`,
tipo, categoria, data, valor, descrição, contraparte, anexo, `planned`,
estorno com motivo e quem fez); o anexo é copiado pelo servidor para
`evento-contas-oficial/{chave}/` (fechado no Storage, sai pela ação `file`). O
rateio (`split`), o fechamento (`closing`) e o histórico (`closing_history`)
ficam em `event_finance`. As contas e a prévia saem de UMA régua
(`ledgerTotals`, `accountsSummary`, `splitBase`, `splitShares`,
`normalizeWeights`, `normalizeClosing` em `eventFinancePolicy.js` ↔
`domain/finance.js`, paridade). Auditoria: `event_ledger_add`,
`event_ledger_void`, `event_ledger_settle`, `event_ledger_edit`,
`event_finance_split`, `event_finance_split_cleared`, `event_finance_closed`,
`event_finance_reopened`. Apagar o evento apaga os lançamentos e os anexos; a
exclusão de conta tira o nome de quem lançou, estornou, confirmou ou corrigiu
(o lançamento e a participação guardam `editor_uids` para a exclusão achar
quem corrigiu; a correção fica, sem o nome).

## 8. Gerir evento e administradores

**Gerir evento** (`/clubes/:clubId/eventos/:eventId/gerir`, `V2EventManage`)
é a administração do evento de clube, **fora da página pública**. Pedido do dono
em 2026-11-30: a visão da administração não pode confundir nem atrapalhar quem
participa.

| Página pública (`/clubes/:clubId/eventos/:eventId`) | Gerir evento (`…/gerir`) |
|---|---|
| Detalhes, as datas com a minha presença e os jogos de cada dia | **Dados do evento** (`?aba=geral`): resumo e "Editar evento" |
| Participantes: a minha resposta, a lista e "Convidar atletas" | **Datas** (`?aba=datas`): o mesmo `V2EventDatesPanel` com `gerir` — criar, editar e excluir datas e dias de jogo. Com a flag `event_games` vira **Jogos** (`?aba=jogos`, §12) |
| Conversa e mural | **Participantes** (`?aba=participantes`): o mesmo `V2EventParticipantsPanel` com `gestao` — visibilidade, vagas e prazo, convite por link e tirar alguém da lista |
| Financeiro só depois que a organização liga (`finance_on`): a minha participação e o resumo (`EventFinancePanel view="participant"`) | **Administradores** (`?aba=administradores`, flag `event_admins`) |
| "Gerir evento" no topo, só para quem organiza ou é tesoureiro | **Financeiro** (`?aba=financeiro`, flag `event_finance`): caixa, lançamentos, prestação de contas e configuração (`view="staff"`, sem a minha participação) |
| | **Presença**, **Avisos** e **Tarefas** (`?aba=presenca`, `avisos`, `tarefas`, flag `event_operations`, §9) e "Duplicar" na aba Geral |

Quem entra é decidido pelo **servidor** (`useEventRole` → callable
`eventManage`, ação `role`): o documento do evento é gravável por quem
participa e não serve para dizer quem organiza. Quem organiza vê as abas
ligadas (`eventManageTabs`, `domain/manage.js`); o tesoureiro, só o
Financeiro; quem só participa vê "Área da organização do evento" com o caminho
de volta. A ação `role` não depende de flag: a área existe sem nenhuma das
flags de evento. Os valores de `?aba=` são contrato (o aviso ao administrador
leva a `/gerir`). Na página pública, sem a resposta do servidor, quem criou e
quem administra o clube ainda veem o "Gerir evento".

Mudou para quem participa: na página pública ninguém mais cria, edita ou exclui
data, troca a visibilidade nem tira outra pessoa da lista (cada um segue saindo
pelo "Sair do evento"). As regras do Firestore continuam as mesmas: a mudança é
de tela.

### 8.1 Administradores do evento (flag `event_admins`, default OFF)

Quem **criou** o evento, quem **administra o clube** e o admin da plataforma (o
"dono", `owner` em `resolveTarget`) escolhem até **10 pessoas** para organizar
junto (`EventAdminsPanel`). Pedido do dono, 2026-12-01: a escolha é de uma
lista só, no `PersonPicker`, com os **membros do clube** ("Do clube") e os
**atletas da plataforma** ("Da plataforma"), e mais o formulário **"Pessoa de
fora da plataforma"** (nome + e-mail). Os outros administradores veem a lista e
não a mudam.

- A lista mora em `event_admins/club_event_{id}` (`uids`), **sem regra**: só a
  callable `eventManage` grava (ação `admins_set`; a conta tem de existir em
  `users`), com auditoria (`event_admins_set`) e aviso a quem entrou (link para
  `/gerir`).
- **Quem organiza é UMA conta**: `alvoEvento` (`functions/eventTargets.js`) lê a
  lista, então o administrador organiza em todas as ferramentas do evento —
  mural, convite por link, vagas, financeiro e contas — e recebe os avisos da
  organização (`organizerUids`). Vale **seja ou não membro do clube**: a lista
  é escolha do dono, e só ele tira alguém dela.
- No evento **privado**, e para quem **não é do clube**, o administrador ganha o
  convite (`event_invites`, status `invited`, `source` `club` ou `platform`),
  senão não leria o evento; resposta que já existe não é tocada.
- Os **dias de jogo do evento** recebem a lista em `admin_uids` (com a cópia do
  que veio do evento em `event_admin_uids`) e em `member_uids` (quem é de fora
  do clube só lê o dia por ali): trocar a lista tira só o que o evento tinha
  posto e mantém quem o dia nomeou por conta própria. Sair da lista não tira de
  `member_uids` (a pessoa pode estar jogando; ler não dá poder). O dia de jogo
  NOVO de um evento já nasce com os administradores (gatilho
  `eventAdminsGameDay`, `onGameDayCreated`).
- **Pessoa de fora da plataforma** (`functions/eventEmailInvites.js`, ações
  `admin_email_add`/`admin_email_remove`, só o dono): nome e e-mail ficam em
  `event_admins.pending[]` (`{ id, name, email, by, at_ms }`) e
  `pending_emails[]`, contam no limite de 10 e valem **90 dias** (a ação `role`
  devolve `pending_admins`). A plataforma **não manda e-mail**: a tela mostra
  "E-mail" (`mailto:`) e "WhatsApp" (`wa.me/?text=`, sem número) com a mensagem
  pronta e o link `/login?next=/clubes/{clube}/eventos/{id}`. Quem assume:
  - e-mail de uma conta DAQUI (Auth **e** `users/{uid}` — o login é dividido
    com outro aplicativo) **confirmado** ⇒ administrador na hora;
  - conta nova com o e-mail ⇒ o gatilho `eventEmailInviteOnUserCreated`
    (`users/{uid}` criado) a nomeia se o e-mail do Auth estiver **confirmado**;
    se não estiver, ela ganha o convite (`source: 'email'`) e o aviso "Confirme
    o seu e-mail e abra Gerir evento para assumir", e a ação `role` (ao abrir o
    evento) a nomeia quando o token chegar com `email_verified`. E-mail não
    confirmado nunca dá poder: qualquer um cria conta com o e-mail de outro.
- Desligar a flag impede nomear; quem já foi nomeado continua. Apagar o evento
  apaga a lista e os pedidos por e-mail; a exclusão de conta tira a pessoa da
  lista.

### 8.2 O que este evento usa

Pedido do dono em 2026-12-01: quem cria o evento liga as ferramentas extras ou
não, à sua escolha, porque o evento pode ser só um dia de jogo simples ou um
evento com valores. **Tudo nasce desligado**, e cada ferramenta é escolha do
evento, não da plataforma (a flag só diz se a ferramenta existe):

| Ferramenta | Desligada (padrão) | Onde liga |
|---|---|---|
| Mural | sem aba, sem cartão para quem participa (§3) | "O que este evento usa" ou a própria aba |
| Financeiro | sem aba Financeiro na página pública, ninguém paga nada (`finance_on`, §6) | Gerir evento → Financeiro |
| Vagas, acompanhantes e prazo | sem limite, sem acompanhantes, sem prazo (§5) | Gerir evento → Participantes |
| Convite por link | nenhum link existe até alguém gerar (§4) | Gerir evento → Participantes |
| Administradores | só quem criou e quem administra o clube (§8.1) | Gerir evento → Administradores |
| Lembretes automáticos | nenhum (`reminders_on`, §9) | Gerir evento → Avisos |

Presença, Avisos e Tarefas são abas só da organização: quem participa nunca as
vê, então não pesam no evento simples.

O cartão **"O que este evento usa"** (`EventToolsCard`, aba Dados do evento de
`V2EventManage`, âncora `evento-ferramentas`) mostra o mural, o financeiro e as
vagas/convite, cada um com o estado e o botão: o mural liga e desliga ali mesmo
(ação `settings`), o financeiro e as vagas levam à aba deles. Só aparece o que a
plataforma ligou (`event_wall`, `event_finance`, `event_invite_links`); sem
nenhuma das três, o cartão some. "Duplicar" copia também a escolha do mural
(nunca as publicações).

## 9. Operação do dia (flag `event_operations`, default OFF)

> O evento de PESSOA tem a mesma presença, avisos, lembretes e duplicar desde a
> parte 4b (flag `events_for_all`, alvo `person_event`): ver
> [docs/65 §4.3](./65-TORNEIO-PAINEL-E-EVENTO.md).

Ferramentas da organização para o dia a dia do evento de clube, em três abas
novas de **Gerir evento** e num botão na aba Geral. Tudo mora em
`event_ops/club_event_{id}` (**sem regra**) e passa pela callable
`eventManage` (as ações vêm de `functions/eventOps.js`), só para quem
**organiza** (o papel de `eventTargets.js`, administradores do evento
inclusive) e só com a flag.

- **Presença** (`?aba=presenca`, `EventCheckinPanel`): a lista de quem
  confirmou ("vou"), com "Marcar chegada", a hora e o total de lugares contando
  os acompanhantes (`checkinSummary`). Só quem confirmou entra (o servidor
  recusa o resto). Com o financeiro ligado, "Receber um pagamento na hora" leva
  ao Financeiro, onde o pagamento em dinheiro é lançado. A marca guarda só a
  hora (`checkins.{uid}.ms`) e a lista `checkin_uids` (a exclusão de conta
  tira a pessoa).
- **Avisos** (`?aba=avisos`, `EventNoticesPanel`):
  - **Lembretes automáticos**, ligados por evento (`reminders_on`). A varredura
    `eventReminders` (de hora em hora, aos 20 min) manda, com id determinístico
    `evr_…` (nunca repete): "Amanhã: {evento}" a quem confirmou, quando uma
    data começa entre 20 h e 28 h dali (menos quem disse "não vou" para aquela
    data); "Responda ao convite" a quem não respondeu, nas 48 h antes do prazo
    de resposta (docs/59 §5); e "Pagamento do evento" a quem deve e não
    informou "Já paguei", nas 72 h antes do prazo de pagamento (§6). A data
    gravada pela tela (`date_time`, `2026-12-05T19:00`) é hora de Brasília.
  - **Mandar um aviso** para UM grupo (`notice_preview` conta antes, `notify`
    envia): todos que responderam ou foram convidados, quem confirmou, quem não
    respondeu, quem disse talvez, lista de espera e, com o financeiro ligado,
    quem ainda não pagou. Não envia para zero nem para quem manda; até 500
    caracteres; 10 minutos entre um aviso e outro. O aviso leva `sent_by` (texto
    de quem organiza, não do servidor), vai ao sino com o título traduzido e
    entra no histórico (os 20 últimos, só grupo, quantidade e hora), com
    auditoria `event_notice_sent`.
- **Tarefas** (`?aba=tarefas`, `EventTasksPanel`): "quem leva o quê", até 60,
  com responsável em texto livre e feito/não feito. Cada mudança é uma
  transação (`task_add`, `task_toggle`, `task_remove`): duas pessoas da
  organização não se atropelam. Só a organização vê. Desde 2026-12-17 a aba
  Tarefas é o **quadro de tarefas** da equipe (`EventTasksBoard`, docs/65 §4):
  esta lista simples não foi migrada e segue no fim da aba, em "Tarefas
  simples (de antes)", só quando o evento já tinha alguma. Ao lado, a aba
  **Equipe** (`?aba=equipe`) — quem é da equipe entra só nessas duas.
- **Duplicar** (aba Geral, `EventDuplicateDialog`): o evento novo nasce como
  qualquer evento (`createClubEvent`, quem duplica é quem cria) e o servidor
  copia os ajustes (`copy_from`, só do mesmo clube, de um evento que a pessoa
  organiza): vagas e acompanhantes, o financeiro (categorias, extras, Pix,
  tesoureiros, transparência), a escolha do mural (sem as publicações), os
  administradores que ainda são membros, os
  lembretes e as tarefas desmarcadas. Em "Levar também" a pessoa marca ainda a
  equipe, o quadro com as tarefas, os parceiros (como contatos) e o local
  (docs/65 §7.1). **Não** vão datas, respostas, pagamentos,
  lançamentos, rateio, fechamento nem prazos. A tela leva às Datas do evento
  novo; se a cópia falhar, o evento novo fica e a tela avisa.

Desligar a flag tira as abas e o botão e para os lembretes; nada é apagado.
Apagar o evento apaga `event_ops`.

## 10. Minha área, ajuda e dicas

**Precisa de você.** Além do convite sem resposta (que já existia), a faixa da
Minha área mostra "N eventos esperando o seu pagamento" (`eventos:pagar` em
`userAreaPending`). A fonte é a ação `pending` da `eventFinance`: as
participações da pessoa (`payer_uid`) com saldo e sem "Já paguei", só nos
eventos e dias de jogo com o financeiro ligado. O item leva ao financeiro do
evento mais urgente (o prazo de pagamento mais perto): `?aba=financeiro` no
evento de clube, o próprio dia no dia de jogo. Só consulta com a flag
`event_finance`; falha vai para "ficou de fora", nunca vira zero. Pagar,
informar o pagamento ou a organização desligar o financeiro tira o item.

**Ajuda.** Artigos na parte Atleta da Central de Ajuda, logo depois de
"Clubes, mensagens e comunidade":

| Artigo | Flag | Guia |
|---|---|---|
| `eventos-clube` — participar e organizar, "Gerir evento" | — | `evento-gerir` |
| `evento-convite-vagas` — link, vagas, acompanhantes, prazo, espera | `event_invite_links` | `evento-convite` |
| `evento-pagar` — a participação de quem vai | `event_finance` | `evento-pagar` |
| `evento-financeiro` — configurar, caixa, contas, rateio, fechar | `event_finance` | `evento-financeiro` |
| `evento-administradores` | `event_admins` | `evento-administradores` |
| `evento-operacao` — presença, lembretes, aviso, tarefas, duplicar | `event_operations` | `evento-operacao` |
| `evento-mural` — o mural é escolha de cada evento | `event_wall` | `evento-mural`, `evento-ferramentas` |
| — (o artigo `eventos-clube` cobre) | `event_games` | `evento-jogos` (aba Jogos, "Novo jogo", telão) |

A pista de rota `/clubes/*/eventos/*/gerir` leva aos artigos da organização e
`/clubes/*/eventos/*`, aos de quem participa. A página do convite
(`/convite/evento/:token`) não tem pista: o token nunca vai para outra URL.

**Âncoras.** As abas de "Gerir evento" têm âncora escrita por extenso
(`evento-gerir-geral`, `-datas`, `-jogos`, `-participantes`, `-presenca`, `-avisos`,
`-tarefas`, `-administradores`, `-financeiro`, em `ROTULOS` de
`V2EventManage`), e a aba Mural da página do evento, `evento-mural-aba`: o
guarda das dicas só enxerga âncora literal. São contrato dos guias: não
renomeie.

## 11. Em aberto × encerrados na aba Eventos do clube

A aba Eventos da página do clube (`v2/components/clubs/V2ClubEvents.jsx`)
separa os eventos em duas partes. Antes era uma lista só, do mais antigo ao
mais novo, sem dizer o que já tinha acontecido.

- **Próximos e em aberto** — o mais próximo primeiro, com um selo de situação:
  *Hoje*, *Agendado*, *Próxima data a marcar* (recorrente sem data futura) ou
  *Data a definir*. A data mostrada é a PRÓXIMA, não a primeira.
- **Eventos encerrados** — cartão recolhível (`V2CollapsibleCard`,
  `sectionId="clube-eventos-encerrados"`, recolhido por padrão e lembrado por
  pessoa), do mais recente ao mais antigo, com o selo *Encerrado*, a "Última
  data" e o botão "Ver evento". Recolhido, o corpo é desmontado e os cartões
  não consultam nada.

A conta é `clubs/domain/eventTimeline.js` (pura, com teste): um evento só se
encerra quando nenhuma data — a do cadastro (`starts_at`) e as de
`club_events/{id}/dates` (`date_time`) — é de hoje em diante, contando por DIA
local (o evento das 10h segue "Hoje" à noite). O recorrente sem data futura
fica em aberto por `RECURRING_GRACE_DAYS` (60) depois da última data. As datas
da subcoleção só são lidas para os eventos cuja data do cadastro já passou
(`needsEventDates`), por `useEventDatesMany` — a mesma chave de
`useEventDates`, então abrir o evento depois não lê de novo. Datas que não
carregaram nunca viram "encerrado": o evento fica entre os em aberto, sem
selo (docs/27). Zero banco, zero regra. O artigo de ajuda `eventos-clube`
explica a separação.

## 12. Jogos do evento: dias de jogo e modalidades de torneio (flag `event_games`, default OFF)

Pedido do dono em 2026-12-03: um evento de clube (de qualquer tipo) pode ter
**vários jogos** com os participantes dele — dias de jogo e modalidades de
torneio, com tudo o que o torneio tem (inscrições, sorteio, grupos, chaves,
resultados e ranking da modalidade). Nada de módulo novo: o dia de jogo é o
`game_days` de sempre (§25 do dia de jogo como módulo) e as modalidades são de
um **torneio da plataforma** ligado ao evento.

### 12.1 Onde fica

| Quem | Onde | O que vê e faz |
|---|---|---|
| Quem organiza (criador, administradores do evento, admin do clube) | Gerir evento → **Jogos** (`?aba=jogos`; `?aba=datas` continua chegando, `resolveManageTab`) | "**Novo jogo**" (diálogo): *Dia de jogo*, *Modalidade de torneio* ou *Só uma data* (presença). As datas e dias de jogo do `V2EventDatesPanel` (com `jogosOn`); a data simples vazia ganha "Organizar jogos nesta data" (`canUpgradeLegacyDate` — nada a mover). O **painel inteiro do torneio** (`V2TournamentAdminPanel embedded`): Geral, Modalidades, Inscrições, Sorteio, Resultados. Links para a página do torneio, o controle de linhas e o **telão do evento** |
| Quem participa | Página do evento → "**Detalhes e jogos**" (`?aba=jogos` abre ali) | As datas com a presença e o dia de jogo de cada uma (onde **os jogadores lançam placar e chamam jogos**, como em todo dia de jogo); cada modalidade com **Classificação** e **Jogos**, sem comando (`EventModalityView`, as mesmas peças da página da modalidade); botão do telão quando há jogo |
| A TV | `/clubes/:clubId/eventos/:eventId/telao` (`V2EventTelao`) | O telão do torneio (`src/pages/Telao.jsx`) e o de cada dia de jogo (`V2GameDayTelao`), montados por dentro com o id por prop. Barra para trocar de tela e "**Rodar as telas**": em andamento, próximos, resultados, classificação dos grupos e chave de cada fase das modalidades, e o telão de cada dia de jogo de hoje, uma tela por vez no tempo escolhido (10–60 s), pulando as vazias, com pausa, anterior/próxima e link com os ajustes — zero banco (docs/14 §6). Abre no dia de jogo de **hoje**; sem ele, no torneio (`eventTelaoScreens`). Claro (`AparenciaClara`), com login e boundary que se recupera sozinho |

As modalidades de torneio **só a organização** mexe (o torneio nasce com as
inscrições **fechadas** ao público — `registrations_closed` — e quem inscreve é
a equipe). A página do torneio (`/torneios/:id`) continua existindo para ver;
"Gerenciar torneio" e `/torneios/:id/gerenciar` levam à aba Jogos do evento, e
a página ganha "Ver o evento do clube". O torneio do evento **não** aparece na
lista pública de torneios (`listPublicTournaments` o tira): é achado pelo
evento.

### 12.2 O torneio do evento (servidor)

Ação `games_tournament` da callable `eventManage` (`functions/eventGames.js`):

- só quem **organiza** o evento (`resolveTarget(...).canModerate`);
- com `create: true` e a flag ligada, cria **um** torneio: nome e local do
  evento, cidade/UF do clube, `club_id`/`club_name`, `club_event_id`,
  `origin: 'club_event'`, visibilidade igual à do evento, pontuação e ordem de
  desempate padrão (cópia com teste de paridade), `created_at_ms`, auditoria
  `event_tournament_created`;
- a cada abertura da aba (e quando a lista de administradores do evento muda,
  `admins_set`) acerta a **equipe do torneio** com quem organiza o evento:
  grava `tournament_admins/{torneio}_{uid}` com `source: 'club_event'` para
  quem falta e apaga só os `source: 'club_event'` de quem deixou de organizar —
  administrador que alguém pôs à mão no torneio fica.

**Qual é o torneio do evento:** o mais antigo com `club_event_id == evento` **e**
`club_id == clube do evento` (`pickEventTournament`, a mesma conta no
servidor). O `club_id` de torneio só é gravado por quem administra o clube ou
pela diretoria esportiva (regra `tournamentClubOk`), então um torneio qualquer
que diga ser "do evento" não entra. **Zero regra nova, zero índice**: a leitura é
a consulta pública de torneios (`club_event_id ==` + `status in` visíveis) e a
escrita do torneio passa pelas regras de sempre (quem está em
`tournament_admins`).

Apagar o evento **não** apaga o torneio (os resultados já podem estar no
ranking de quem jogou).

### 12.3 Inscrever os participantes do evento

Na aba Jogos, o diálogo de inscrição da modalidade (`ModalityRegistrationDialog`)
recebe, por contexto (`RegistrationPeopleContext`), **os participantes do
evento** (`eventPlayerPool`: convidados que não recusaram e quem respondeu
"vou"/"talvez", um por conta, com nível, categoria e cidade do diretório) no
lugar da lista de usuários da plataforma. Inscrição feita pela organização com
a conta escolhida não pede e-mail (o contato é da conta), e o e-mail de quem
inscreve **não** vai mais para o contato do jogador A.

### 12.4 Dias de jogo

Cada dia de jogo do evento é uma data com `game_day_id` (§25 do dia de jogo
como módulo): quem organiza e quem joga seguem as regras de sempre (organizar no
painel, lançar placar e chamar jogos pelos próprios jogadores no Play e no
Americano aprimorado, telão próprio em `/dia-de-jogo/:id/telao`). Com a flag,
qualquer evento (não só "dia de jogo"/"torneio") mostra os jogos da data que é
um dia de jogo.

### 12.4a Sugerir modalidades (flag `format_planner`)

Com a flag `format_planner`, o cabeçalho da aba Jogos ganha **"Sugerir
modalidades"**: turnos, quadras, ritmo, quem joga e o que importa viram até
três cenários de modalidades. Sugerir não cria nada; **"Implementar este
cenário"** cria as modalidades (com as inscrições, nos formatos de simples) e
os dias de jogo no evento pelos mesmos caminhos de "Novo jogo", passo a
passo, com "Continuar" e "Desfazer". O planejamento fica guardado no servidor
(`event_planner`, sem regra) e, se quem organiza ligar, quem vai ao evento
responde **"Em que turno você joga?"** na aba Participantes e no convite por
link — só a organização vê as respostas. Ver `docs/61-SUGESTAO-E-EXCECOES.md`
§12, §12.4 e §12.5.

### 12.4b Quadras e telão de um evento com partes ao mesmo tempo (2026-12-12)

- Cada modalidade e cada dia de jogo do evento pode dizer **quais quadras do
  local** usa (`court_numbers`): a modalidade na aba Modalidades do torneio
  (com aviso de quadra repetida no mesmo horário, docs/26 §17), o dia de jogo
  no cartão de configurações (docs/25 §17). "Implementar este cenário" já
  reparte as quadras entre as partes do mesmo turno.
- O **telão do evento** mostra só os próximos jogos dentro da janela escolhida
  (padrão 60 min), roda as partes que começam mais tarde de tempos em tempos
  (padrão a cada 10 min, com "Começa às 14:00 · em 3 h") e ganha a
  **Programação** do dia: as modalidades e os dias de jogo de hoje, com hora,
  quadras e situação (`eventTelaoPlaylist`, docs/14 §6.2–6.4). Zero banco.

### 12.5 Desligada

Nada é criado (a ação recusa `create`), a aba volta a ser **Datas** e a página
do evento volta a "Detalhes e datas". O torneio e os dias de jogo já criados
continuam no ar — o telão e a página do torneio seguem funcionando.
