# 60 — Custos e ocorrências dos serviços automáticos

> **O que é**: o inventário de tudo o que roda sozinho na plataforma (Cloud
> Functions, tarefas agendadas, gatilhos do banco, workflows do GitHub e APIs
> de fora), quanto cada um custa e que risco carrega, o que já foi otimizado e
> o plano das próximas etapas — incluindo o sistema de **ocorrências por
> gravidade** que substitui "conferir de tempos em tempos".
>
> **Estado**: etapas 1, 2 e 3 implementadas (§4, §5 e §7.1). As etapas 4 e 5
> (§6) estão planejadas.
> Os números de funções vêm de `docs/46-INVENTARIO.md` §7 (gerado do código).

---

## 1. Resumo para o dono

- A plataforma roda **142 funções** no servidor: 23 agendadas, 40 gatilhos do
  banco, 74 chamadas pela tela e 6 endereços públicos. Nenhuma é inútil, mas
  várias trabalham **mais do que precisam**.
- O maior desperdício estava no **deploy**, não no uso: todo merge em `main`
  republicava as ~141 funções (um build pago cada), mesmo quando o PR só mexia
  numa tela. E a limpeza das imagens dos builds falhava em todo deploy, então
  elas se acumulavam no Artifact Registry (armazenamento cobrado por GB).
  **Corrigido na etapa 1** (§5.1 e §5.2).
- O segundo maior gasto é de **leituras e escritas no banco** feitas por
  rotinas que repetem a mesma conta sem nada ter mudado — a recuperação do
  ranking a cada 30 min (corrigida, §5.3) e o ranking de clube, que apagava e
  regravava tudo a cada escrita (corrigido na etapa 2, §5.4).
- Antes, um erro numa rotina do servidor **só ia para o log** e ninguém era
  avisado. Desde a etapa 3 cada erro vira uma **ocorrência** (§4) agrupada pela
  causa e classificada por gravidade: a grave avisa o admin na hora, a média
  quando se repete, a leve acumula no Painel admin → Sistema → Ocorrências. Ali
  também ficam os **interruptores de emergência** (§7.1), que pausam sem
  deploy os serviços que custam a cada uso.
- Algumas proteções de custo só existem do lado do Google e **dependem do
  dono** (orçamento com alerta, limpeza de imagens). As duas estão em vigor
  desde 2026-12-15; a §8 diz como estão e como mudar.

**Números com honestidade**: esta sessão não tem acesso ao faturamento do
Google Cloud. Os custos abaixo são **estimativas** a partir do código e dos
logs do GitHub Actions, não valores medidos na fatura. Os valores reais saem do
orçamento da §8.1 (os avisos de 50%, 90% e 100% chegam por e-mail).

---

## 2. Inventário

### 2.1 Tarefas agendadas (23)

Invocação de função é barata (2 milhões grátis por mês); o custo real está nas
**leituras** que cada passada faz e no **Cloud Scheduler** (US$ 0,10 por tarefa
por mês além das 3 grátis ≈ US$ 2/mês para as 23).

| Função | Frequência | O que custa por passada | Risco | Decisão |
|---|---|---|---|---|
| `tournamentScheduleWorker` | 5 min | **lê um documento** (a sentinela); os torneios só com data devida, mudança ou de hora em hora | baixo | feito (§5.5) |
| `advanceOpenSlotWaitlist` | 10 min | vagas com chamada vencida | baixo | manter |
| `messagingQueue` | 10 min | fila de e-mail/WhatsApp/SMS | baixo (sai cedo com a fila vazia) | manter |
| `duprSubmitWorker` | 15 min | com a flag ligada, **lê quatro documentos**; as partidas só com resultado novo, envio vencendo ou de 6 em 6 h | baixo | feito (§5.6) |
| `federationNewsPublish` | 15 min | notícias agendadas | baixo | manter |
| `catchUpPlatformRankings` | 30 min | **antes**: todos os torneios e ligas; **agora**: 1 documento | resolvido | §5.3 |
| `marketHousekeeping` | 60 min | pedidos/ofertas vencidos | baixo | manter |
| `leagueAutoConfirmWorker` | 60 min | placares pendentes há 72 h | baixo | manter |
| `eventReminders` | 60 min (min. 20) | eventos com lembrete ligado | baixo | manter |
| `gamificationChallengeStandings` | 3 h | desafios ativos | baixo | manter |
| sob demanda: `eventProofCheck` | 1 por arquivo de comprovante escolhido, com a flag `payment_proof_check` | lê 1 arquivo do Storage (até 5 MB) e 1 consulta `array-contains`; 1 GiB por até ~5 s de leitura (imagem) ou menos de 1 s (PDF) | baixo; teto de 30 leituras por participação | manter |
| diárias (9): `aggregateNpsDaily`, `autoCloseChecklists`, `recomputeSeasonRankingDaily`, `gamificationDailyUpkeep`, `federationMembershipSweep`, `marketSavedSearchAlerts`, `clubAssociationSweep`, `careerReminders`, `tournamentBagDaily` | 1×/dia | varreduras da coleção do assunto (`tournamentBagDaily`: só os torneios com o prazo de pagamento HOJE e só as participações que guardam arquivo de comprovante — docs/64 §8a) | baixo | manter |
| semanais/mensais/anuais (5): `refreshLadderWeekly`, `gamificationWeeklyDuels`, `gamificationWeeklyDigest`, `recomputeAllClubsMonthly`, `federationRankingRolling` | raras | recálculo amplo | baixo | manter |

### 2.2 Gatilhos do banco (40)

Cada escrita num documento observado acorda a função. O risco é o **efeito
cascata**: gatilho que escreve e dispara outro gatilho, ou que refaz uma conta
inteira por uma mudança que não importa.

| Família | Gatilhos | Achado | Decisão |
|---|---|---|---|
| Ranking da plataforma (`platformRankings`) | partidas de torneio, jogos de dia de jogo, torneios, ligas | já filtram "o resultado mudou?" (`mudouResultado`) e coalescem por lease | manter |
| **Ranking de clube** (`clubRanking`) | `recomputeClubRankingOn{ClubGame,ClubEventGame,TournamentMatch,MemberChange,AthleteProfileChange}` | **era**: sem filtro de mudança; cada recálculo **apagava e regravava** todos os documentos do clube em 4 coleções; qualquer escrita no perfil recalculava todos os clubes da pessoa | resolvido na etapa 2 (§5.4) |
| Avisos (`notifications`) | push + mensageria no mesmo documento | dois gatilhos no mesmo caminho | etapa 5: juntar em duas fases |
| Torneios / partidas / jogos de evento / anúncios do Mercado / usuários / dias de jogo | 2–3 gatilhos no mesmo caminho | cada escrita acorda todos | etapa 5: juntar em duas fases |
| Demais (federação, carreira, mural, convites, Mercado…) | um por caminho | escrevem só quando a régua manda | manter |

### 2.3 Chamadas pela tela (74) e endereços públicos (6)

As 74 chamadas (`onCall`, 49 delas pela `federationCallable`) só rodam quando
alguém age na tela; o custo acompanha o uso. Todas conferem login e permissão
no servidor (docs/48).

Uma delas roda ao ABRIR uma tela, e não num clique: `arenaBookedSlots`
(2026-12-15) é chamada quando quem não gere a arena abre o calendário dela, e
de novo a cada minuto com a tela aberta. Cada chamada lê todas as reservas da
arena — o mesmo que a tela do gestor já lia direto do banco. Se o volume de
reservas crescer, o caminho é um espelho por dia mantido por gatilho
(docs/23 §16).

Os seis endereços públicos (`onRequest`) recebem pedidos de qualquer um:

| Endereço | Proteção hoje | Risco |
|---|---|---|
| `clientErrorReport` (`/api/erro`) | corta e limpa o corpo; não grava no banco | baixo; etapa 3 conta rajadas como ocorrência |
| `federationAgendaFeed` (`.ics`) | só leitura do que é público | baixo |
| `federationPixHook` | nunca confia no aviso: busca o pagamento no provedor | baixo |
| `federationWalletHook` | autenticação do Apple Wallet | baixo |
| `messagingHook` | assinatura do provedor | baixo |
| `duprWebhook` | segredo do DUPR | baixo |

`setGlobalOptions({ maxInstances: 3 })` limita cada função a 3 instâncias
simultâneas: é o teto natural contra uma enxurrada de pedidos virar fatura.

### 2.4 Workflows do GitHub (8)

O repositório é público, então **minutos do Actions não custam**. O custo que
os workflows geram é o que eles disparam no Google.

| Workflow | Quando | O que dispara no Google | Decisão |
|---|---|---|---|
| `ci.yml` | PR | nada (emuladores) | manter |
| `deploy-firebase.yml` | push em `main` | **antes**: ~141 builds por merge; **agora**: builds só quando `functions/` muda | §5.1 |
| `functions-watchdog.yml` | :07 e :37 | **antes**: republicava as 141 se UMA sumia; **agora**: só as que sumiram | §5.1 |
| `firestore-rules-catchup.yml` | :22 e :52 | uma leitura da API de regras; publica só se o ar divergir | manter |
| `firestore-rules-diagnostico.yml`, `firestore-manual-export.yml`, `privacy-legacy-email-cleanup.yml`, `dupr-uat.yml` | manual | só quando acionados | manter |

### 2.5 APIs de fora (7)

| Serviço | Onde | Teto de gasto hoje |
|---|---|---|
| OpenAI (imagens do avatar) | `avatarAi` | 3/dia e 15/mês por pessoa; 2.000/mês na plataforma; reserva em transação |
| E-mail / WhatsApp / SMS (SES, Resend, Twilio, Zenvia, Meta) | `messaging` | tetos por pessoa e orçamento mensal no Painel admin → Comunicações |
| DUPR | `duprClient` | sem custo por chamada; limite de taxa do DUPR |
| Pix (Mercado Pago, Asaas) | `federationPayments` | chave por federação; sem custo para a plataforma |
| Apple / Google Wallet | `federationWallet` | sem custo por passe |

Nenhuma delas tem hoje um **interruptor geral** que o admin desligue num
clique se algo sair do controle — é a etapa 3 (§7.1).

---

## 3. Onde está o dinheiro (do maior para o menor, estimado)

1. **Builds dos deploys** (Cloud Build + Artifact Registry). Medido no log do
   deploy do #447: 141 "Successful update operation" com `functions/` sem
   mudança. Com vários merges por dia, eram milhares de builds por mês. →
   resolvido em §5.1/§5.2.
2. **Leituras do ranking de clube**: cada escrita de jogo ou perfil lê o clube
   inteiro e regravava 4 coleções. → resolvido em §5.4 (filtro, rajadas
   juntas, só a diferença); a leitura do clube a cada recálculo continua.
3. **Varreduras frequentes** (5 e 15 min) que leem coleções inteiras. → corrigidas na etapa 5 (§5.5 e §5.6).
4. **Recuperação do ranking a cada 30 min** lendo todos os torneios e ligas.
   → resolvido em §5.3.
5. **APIs pagas** (OpenAI, SMS/WhatsApp): já têm teto; falta o interruptor.

---

## 4. Ocorrências por gravidade

Em vez de "conferir a cada X horas", **cada falha registra uma ocorrência**, e
a gravidade decide quando alguém é avisado. Código em `functions/ops.js`
(regra pura `proximoEstado`, testada em `functions/ops.test.js`).

| Classe | De onde vem hoje | Quem é avisado e quando |
|---|---|---|
| **P1 — agora** | a vigilância achou função apagada; o deploy das funções falhou (`scripts/functions-health.cjs`); o **freio de laço** pulou um gatilho (§4.1); P2 que segue repetindo há mais de 1 h | todo admin da plataforma, na hora (aviso no sino, marcado como essencial — sai também por e-mail/celular quando a mensageria estiver ligada); repete no máximo a cada 6 h enquanto continuar |
| **P2 — quando repete** | gatilho ou tarefa agendada que **terminou com erro** (o `vigiar` em volta de `onDocument*`/`onSchedule`) | ao chegar a **3 na mesma hora**, uma vez por janela de 1 h |
| **P3 — acumula** | qualquer `logger.error` de qualquer módulo; erro inesperado numa chamada da tela (`onCall`/`onRequest`; recusa de permissão ou de dado inválido, `HttpsError`, não conta); erro de tela relatado em `/api/erro` | ninguém; com **10 na mesma hora** vira P2 e avisa |
| **P4 — só registro** | reservado (nada usa ainda) | só no painel |

Regras que valem para todas:

- **Agrupar por assinatura**: origem (o nome da função, `FUNCTION_TARGET`) +
  mensagem limpa (`limparMensagem`: sem e-mail, sem id de documento, números
  viram `#`), num sha1 de 24 caracteres que é o id do documento. A mesma falha
  500 vezes é UMA ocorrência com contagem 500, não 500 avisos.
- **Sem enxurrada no banco**: cada instância grava a mesma assinatura no
  máximo uma vez por minuto e soma o resto na gravação seguinte.
- **Registrar nunca derruba quem registra**: falha ao gravar é engolida, e a
  execução espera o registro terminar antes de acabar (`esvaziar`).
- **Encerramento**: o admin marca como resolvida no painel, com nota
  opcional. Se a falha voltar, a ocorrência **reabre sozinha** ("Voltou a
  acontecer") e conta de novo. Não há fechamento automático: uma falha que
  parou não prova que foi corrigida.
- **Sem dado pessoal**: a mensagem é limpa antes de gravar, e o aviso leva só
  origem, mensagem limpa e contagem.
- **Só o servidor grava; só o admin lê**: `ops_incidents` não tem regra no
  `firestore.rules` (o cliente não alcança) e a tela lê pela chamada
  `opsIncidents`, que confere o admin da plataforma.

### 4.1 Freio de laço (etapa 4)

Um gatilho que grava no próprio documento que o disparou pode se disparar sem
fim — cada volta é uma execução e uma escrita cobradas, e a fatura cresce
sem nenhum erro aparecer. Todo gatilho do banco (`onDocumentWritten/Created/
Updated/Deleted`, em `functions/index.js`) passa pelo `vigiar` com
`freio: 60`: se o **mesmo documento** disparar a mesma função mais de 60
vezes em 1 minuto naquela instância, as execuções seguintes daquele minuto
**são puladas** e abre uma ocorrência **P1** com o caminho do documento no
detalhe. Outro documento não é afetado; no minuto seguinte a conta zera.
60 por minuto fica muito acima de qualquer rajada legítima no mesmo
documento (placar, contador de vagas), e o laço real passa disso em segundos.
Agendas e chamadas pela tela não têm freio. Regra pura em `freado`
(`functions/ops.js`), testada em `functions/ops.test.js`.

### 4.2 Alerta do orçamento: pelo e-mail do próprio Google

A etapa 4 trouxe uma função de Pub/Sub (`budgetAlert`) para o alerta do
orçamento virar ocorrência no painel. O deploy de 2026-12-14 provou que a
conta de serviço do deploy **não pode criar tópico do Pub/Sub** ("Unexpected
error creating Pub/Sub topic", três tentativas), e a vigilância tentaria
recriá-la a cada 30 min, abrindo um P1 a cada vez. A função saiu: o alerta do
orçamento chega pelo **e-mail do próprio Google** aos administradores do
faturamento (§8.1), que é o canal certo para dinheiro e não depende de nada
daqui. Voltar a ter o alerta no painel exige dar à conta do deploy o papel
**Editor do Pub/Sub** — não compensa enquanto o e-mail resolver.

### 4.3 Conferências que seguem por relógio

Frequência das conferências de segurança que continuam por relógio (porque o
fato a observar é "algo deixou de existir", que não gera evento):

| Conferência | Intervalo | Por quê |
|---|---|---|
| funções no ar (vigilância) | 30 min | o outro app do projeto pode apagá-las a qualquer momento |
| regras do Firestore no ar | 30 min | serviço de regras teve quedas de horas |
| recuperação do ranking | 30 min, mas **só lê o banco com motivo** (§5.3) | — |

---

## 5. Etapa 1 — o que já mudou

### 5.1 Deploy só quando as funções mudam

**Causa**: a firebase-tools 13 só pula funções sem mudança quando o deploy
**não** usa `--only functions:…` (`toSkipPredicate` exige
`!targetedByOnly`). Como o deploy daqui é por nome (proteção obrigatória do
projeto compartilhado, docs/03 §9.1), ela republicava tudo sempre.

**Correção** (`.github/workflows/deploy-firebase.yml`): o deploy calcula a
**impressão da fonte** — o hash do git da pasta `functions/` mais a seção
`functions` do `firebase.json` — e compara com a do último deploy **inteiro
bem-sucedido** (`platform_settings/functions_health.deploy.source`). Igual ⇒
pula o passo e registra `deploy.skipped_at`; o Painel admin → Sistema →
Diagnóstico → "Funções no ar" diz que os deploys seguintes não mexeram nas
funções. Deploy com falha grava `source: null`, então o próximo publica tudo
de novo. Só vale em push (o disparo manual sempre publica).

**Vigilância** (`functions-watchdog.yml`): republica só as funções que
sumiram ou estão sem o rótulo do codebase, pela variável `FUNCOES_SO` de
`scripts/functions-deploy.sh` (nome que o código não exporta é ignorado;
lista vazia não publica nada).

Guarda: `src/core/guards/funcoesNoAr.test.js`.

### 5.2 Limpeza das imagens dos builds

Cada build deixa uma imagem no Artifact Registry
(`gcf-artifacts`, southamerica-east1), e a limpeza que a CLI tenta ao fim do
deploy falha em todo deploy ("Unhandled error cleaning up build images"). O
deploy agora tenta instalar uma **política de limpeza** de 1 dia
(`firebase functions:artifacts:setpolicy --days 1`), que o próprio Google
aplica. A conta de serviço do deploy não tem permissão de gravá-la, e por isso
o dono a instalou em 2026-12-15 (§8.2). O passo confere se a política de 1 dia
já está no repositório e só avisa, apontando para a §8.2, se ela sumir.

### 5.3 Recuperação do ranking por ocorrência

`catchUpPlatformRankings` lia todos os torneios e ligas a cada 30 min. Agora
lê **um documento** (`platform_settings/ranking_worker`) e só confere o banco
quando há motivo (`motivoDaConferencia`, `functions/rankingCatchUp.js`):

| Motivo | Quando |
|---|---|
| `sem-registro` | nunca conferiu |
| `pedido` | a vigilância achou função faltando e gravou `catchup_requested_ms` |
| `falha` | a última passada do ranking falhou |
| `lease-preso` | uma passada ficou "rodando" há mais de 9 min |
| `periodica` | 6 h desde a última conferência (rede de segurança) |

O resto da lógica (comparar a impressão e recalcular se faltou) é o de antes.
De 48 leituras completas por dia para ~4.

### 5.4 Ranking de clube sem regravar à toa (etapa 2)

Três cortes, detalhados em docs/47 §3:

1. **Filtro nos gatilhos**: sortear, começar um jogo, mudar a quadra, o papel
   de um membro ou a cidade do perfil não acordam mais o recálculo. Só o que
   muda o resultado (placar, lados, vencedor, status decidido, entrar/sair do
   clube, nome ou foto que aparecem na linha).
2. **Rajadas juntas**: publicar um dia de jogo com 20 jogos acordava 20
   recálculos inteiros do clube; agora um lease por clube
   (`club_ranking_worker/{clubId}`) transforma a rajada em 1–2 passadas.
3. **Só a diferença**: a escrita compara com o que está gravado e mexe só nas
   linhas que mudaram — num jogo novo, tipicamente as 4–8 pessoas daquele
   jogo, em vez de todo o clube nas 4 coleções.

### 5.5 Prazos do torneio por sentinela (etapa 5)

`tournamentScheduleWorker` lia todos os torneios publicados e abertos a cada
5 min — e essa lista só cresce, porque torneio esquecido fica "aberto" para
sempre. Agora a passada lê primeiro `platform_settings/tournament_schedule`
(`next_due_ms`, `scanned_ms`) e só lê os torneios quando (`motivoDaVarredura`):

- a próxima data de abertura ou encerramento chegou;
- não há sentinela (primeira passada);
- passou 1 h da última leitura (conferência — cobre o que escapou).

Quem baixa a sentinela é o gatilho que já existia, `tournamentScheduleNotify`:
quando um torneio passa a ter uma data a cumprir (publicou, mudou a data,
abriu à mão), `marcarProximaVirada` grava o mínimo numa transação. A passada,
ao terminar, recalcula a próxima data e respeita o que o gatilho marcou
enquanto ela lia. O pior caso (gatilho perdido) é a virada sair na
conferência, até 1 h depois. Código em `functions/tournamentSchedule.js`,
testes em `tournamentSchedule.test.js`.

### 5.6 Envio ao DUPR só com motivo (etapa 5)

Com a flag ligada, `duprSubmitWorker` lia todas as partidas encerradas, os
torneios, o livro e as contas a cada 15 min. Agora lê quatro documentos
(flag, política, `platform_settings/dupr_submissions` e
`platform_settings/ranking_worker`) e só faz a passada quando
(`motivoDaPassada`):

- **um resultado mudou** — todo placar de torneio, dia de jogo e liga passa
  pelo recálculo do ranking, e a hora dele (`last_run_at`, `running_since`,
  `last_error_at`) é mais nova que a última passada;
- **algo do livro venceu** (`next_due_ms`, `proximoVencimento`): fim da
  carência, nova tentativa de uma falha, partida adiada pelo teto de 60
  chamadas, apagar que falhou;
- **alguém acordou a passada** (`acordarPassada`): o admin aprovou, pediu
  nova tentativa ou destravou; uma conta conectou ou desconectou o DUPR;
- **a política mudou** (hash em `policy_hash`);
- **conferência de 6 em 6 h** (assinatura do DUPR vencida, papel de admin no
  piloto, o que escapou). "Processar agora" sempre roda.

O que muda para quem usa: nada — o envio segue saindo na mesma passada de
15 min em que sairia. O painel mostra a "Última passada" (a que leu de
fato) e o motivo dela fica gravado em `last_reason`.

### 5.7 Gatilhos repetidos no mesmo caminho: decidido não juntar

Sete caminhos têm mais de um gatilho (`tournaments` 3, `market_listings` 3,
`users`, `tournament_matches`, `notifications`, `game_days`,
`club_event_games` 2 cada). Juntar economizaria uma invocação por escrita
(US$ 0,40 por milhão) e exigiria apagar as funções antigas — que, até serem
apagadas, continuam rodando e cobrando. Em troca acoplaria tarefas
diferentes (ranking da plataforma com ranking de clube, push com e-mail), e
a falha ou a demora de uma passaria a atrasar a outra. O ganho não paga o
risco: ficam separados. Rever se o painel de custos mostrar um desses
caminhos entre os maiores gastos.

---

## 6. Próximas etapas

| Etapa | O que | Ganho |
|---|---|---|
| ~~2 — ranking de clube~~ | feito (§5.4) | — |
| ~~3 — ocorrências e interruptores~~ | feito (§4 e §7.1) | — |
| ~~4 — freio e orçamento~~ | freio feito (§4.1); orçamento pelo e-mail do Google (§4.2) | — |
| ~~5 — varreduras e gatilhos~~ | feito (§5.5, §5.6); juntar gatilhos decidido não (§5.7) | — |

---

## 7. Controles de custo e segurança

### 7.1 Interruptores de emergência (etapa 3)

Painel admin → Sistema → Ocorrências → "Interruptores de emergência". Pausar e
retomar exigem **motivo**, vão para a Auditoria (`ops_pause_on`/
`ops_pause_off`) e gravam `platform_settings/ops.paused.{chave}` pelo
servidor (chamada `opsIncidents`, ação `pause`). O servidor lê o documento
com cache de 60 s, então a pausa vale em até 1 minuto. Leitura que falha
**não pausa** (o interruptor é para emergência, não pode desligar serviço por
uma queda de rede). Nada é apagado.

| Chave | O que para | O que continua |
|---|---|---|
| `avatar_ai` | a ação `generate` do `avatarAi` responde "pausada pelo admin" | ver, salvar e recuperar o último avatar; a configuração do admin |
| `external_messaging` | o envio por e-mail/WhatsApp/SMS de cada aviso novo e a fila (`messagingQueue`) | o aviso no sino; o aviso **essencial** (segurança da conta) segue saindo; o que ficou na fila sai ao retomar |
| `dupr_submit` | a varredura `duprSubmitWorker` | o livro `dupr_submissions`; ao retomar, a próxima passada envia o que ficou |

### 7.2 App Check

Nenhuma função exige App Check, **por decisão** (2026-12-14): as chamadas que
gastam dinheiro já têm limite por pessoa, reserva em transação, teto mensal
da plataforma e interruptor de emergência (§7.1, §7.3); o App Check exigiria
uma chave do reCAPTCHA Enterprise (custo por verificação acima da cota
grátis) e deixaria de fora celulares antigos que já deram tela branca. Rever
se as ocorrências mostrarem abuso nessas chamadas.

### 7.3 Limites que já existem

`maxInstances: 3` por função; tetos do avatar e da mensageria; webhooks que
nunca confiam no corpo; relato de erro de tela com corpo de até 16 KB e limite por minuto (`criarLimite`, `functions/clientErrors.js`).

---

## 8. O que depende do dono

### 8.1 Orçamento com alerta — em vigor

Conferido em 2026-12-15: o orçamento **"Firebase Project antonov-82411"** já
existia — **R$ 25 por mês**, período mensal, créditos incluídos, alertas em
**50%, 90% e 100%** do gasto, por e-mail aos administradores do faturamento
(sem tópico do Pub/Sub, §4.2). Ele cobre o projeto inteiro, ou seja, **os
dois aplicativos** que dividem o projeto.

Para mudar o valor: Google Cloud Console → **Faturamento** → **Orçamentos e
alertas** → o orçamento acima → Editar. A consulta pela linha de comando
precisa da API "Cloud Billing Budget" ligada no projeto (ligada em
2026-12-15, gratuita).

### 8.2 Limpeza das imagens — em vigor

Instalada pelo dono em 2026-12-15 no repositório `gcf-artifacts`
(southamerica-east1): política `firebase-functions-cleanup`, **apagar
qualquer imagem com mais de 1 dia** (o mesmo que o `setpolicy --days 1` do
Firebase), sem modo de teste. Antes dela o repositório tinha ~3,5 GB e
nenhuma limpeza; o Google aplica a política sozinho, e o volume cai nos dias
seguintes.

A conta de serviço do deploy continua sem permissão de regravá-la, e não
precisa: o passo "Política de limpeza das imagens das funções" confere se a
política de 1 dia está no repositório e, estando, não avisa nada. Só se ela
sumir o passo mostra o tamanho do repositório, as permissões que faltam à
conta de deploy (só leitura; o deploy nunca se dá papel) e o aviso. Aí há
dois caminhos (um basta):

- **Uma vez, no terminal**, com a sua conta:
  `firebase functions:artifacts:setpolicy --location southamerica-east1 --days 1 --project <projeto>`
- Ou dar à conta de serviço do deploy o papel **Administrador do Artifact
  Registry** (IAM → a conta do segredo `FIREBASE_SERVICE_ACCOUNT` →
  Adicionar papel). O deploy seguinte instala a política sozinho.

### 8.3 Avisos por e-mail dos erros (dispensável)

Desde a etapa 3 o erro de tela vira ocorrência (P3, e P2 com aviso no sino a
10 por hora), então o e-mail do Error Reporting não é mais necessário. Quem
quiser mesmo assim: Google Cloud Console → **Error Reporting** →
**Configurar notificações** → seu e-mail.

### 8.4 Decisões

- App Check: decidido "não agora" (§7.2).
- Apagar as funções duplicadas depois da junção da etapa 5: a lista sai
  nome a nome para o seu OK, como já é feito com as aposentadas.
