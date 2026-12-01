# 60 — Custos e ocorrências dos serviços automáticos

> **O que é**: o inventário de tudo o que roda sozinho na plataforma (Cloud
> Functions, tarefas agendadas, gatilhos do banco, workflows do GitHub e APIs
> de fora), quanto cada um custa e que risco carrega, o que já foi otimizado e
> o plano das próximas etapas — incluindo o sistema de **ocorrências por
> gravidade** que substitui "conferir de tempos em tempos".
>
> **Estado**: etapa 1 publicada (§5). As etapas 2–5 (§6) estão planejadas.
> Os números de funções vêm de `docs/46-INVENTARIO.md` §7 (gerado do código).

---

## 1. Resumo para o dono

- A plataforma roda **142 funções** no servidor: 23 agendadas, 40 gatilhos do
  banco, 73 chamadas pela tela e 6 endereços públicos. Nenhuma é inútil, mas
  várias trabalham **mais do que precisam**.
- O maior desperdício estava no **deploy**, não no uso: todo merge em `main`
  republicava as ~141 funções (um build pago cada), mesmo quando o PR só mexia
  numa tela. E a limpeza das imagens dos builds falhava em todo deploy, então
  elas se acumulavam no Artifact Registry (armazenamento cobrado por GB).
  **Corrigido na etapa 1** (§5.1 e §5.2).
- O segundo maior gasto é de **leituras e escritas no banco** feitas por
  rotinas que repetem a mesma conta sem nada ter mudado — a recuperação do
  ranking a cada 30 min (corrigida, §5.3) e o ranking de clube, que apaga e
  regrava tudo a cada escrita (etapa 2).
- Hoje um erro numa rotina do servidor **só vai para o log** e ninguém é
  avisado. A etapa 3 cria as **ocorrências** (§4): cada erro vira um registro
  classificado por gravidade; o grave avisa o admin na hora, o médio avisa
  quando se repete, o leve entra num resumo.
- Algumas proteções de custo só existem do lado do Google e **dependem do
  dono** (orçamento com alerta, limpeza de imagens se a permissão faltar).
  Estão em §8, passo a passo.

**Números com honestidade**: esta sessão não tem acesso ao faturamento do
Google Cloud. Os custos abaixo são **estimativas** a partir do código e dos
logs do GitHub Actions, não valores medidos na fatura. Os valores reais saem do
orçamento da §8.1, que é o primeiro passo recomendado.

---

## 2. Inventário

### 2.1 Tarefas agendadas (23)

Invocação de função é barata (2 milhões grátis por mês); o custo real está nas
**leituras** que cada passada faz e no **Cloud Scheduler** (US$ 0,10 por tarefa
por mês além das 3 grátis ≈ US$ 2/mês para as 23).

| Função | Frequência | O que custa por passada | Risco | Decisão |
|---|---|---|---|---|
| `tournamentScheduleWorker` | 5 min | lê todos os torneios publicados/abertos | médio (8.640 passadas/mês) | etapa 5: sentinela (próxima data devida num documento) |
| `advanceOpenSlotWaitlist` | 10 min | vagas com chamada vencida | baixo | manter |
| `messagingQueue` | 10 min | fila de e-mail/WhatsApp/SMS | baixo (sai cedo com a fila vazia) | manter |
| `duprSubmitWorker` | 15 min | com a flag ligada, lê TODAS as partidas encerradas | alto quando ligada | etapa 5: por evento (a partida pede o envio) |
| `federationNewsPublish` | 15 min | notícias agendadas | baixo | manter |
| `catchUpPlatformRankings` | 30 min | **antes**: todos os torneios e ligas; **agora**: 1 documento | resolvido | §5.3 |
| `marketHousekeeping` | 60 min | pedidos/ofertas vencidos | baixo | manter |
| `leagueAutoConfirmWorker` | 60 min | placares pendentes há 72 h | baixo | manter |
| `eventReminders` | 60 min (min. 20) | eventos com lembrete ligado | baixo | manter |
| `gamificationChallengeStandings` | 3 h | desafios ativos | baixo | manter |
| diárias (8): `aggregateNpsDaily`, `autoCloseChecklists`, `recomputeSeasonRankingDaily`, `gamificationDailyUpkeep`, `federationMembershipSweep`, `marketSavedSearchAlerts`, `clubAssociationSweep`, `careerReminders` | 1×/dia | varreduras da coleção do assunto | baixo | manter |
| semanais/mensais/anuais (5): `refreshLadderWeekly`, `gamificationWeeklyDuels`, `gamificationWeeklyDigest`, `recomputeAllClubsMonthly`, `federationRankingRolling` | raras | recálculo amplo | baixo | manter |

### 2.2 Gatilhos do banco (40)

Cada escrita num documento observado acorda a função. O risco é o **efeito
cascata**: gatilho que escreve e dispara outro gatilho, ou que refaz uma conta
inteira por uma mudança que não importa.

| Família | Gatilhos | Achado | Decisão |
|---|---|---|---|
| Ranking da plataforma (`platformRankings`) | partidas de torneio, jogos de dia de jogo, torneios, ligas | já filtram "o resultado mudou?" (`mudouResultado`) e coalescem por lease | manter |
| **Ranking de clube** (`clubRanking`) | `recomputeClubRankingOn{ClubGame,ClubEventGame,TournamentMatch,MemberChange,AthleteProfileChange}` | **sem filtro de mudança**; cada recálculo **apaga e regrava** todos os documentos do clube em 4 coleções; mudar a foto do perfil recalcula todos os clubes da pessoa | **etapa 2** (maior gasto de banco) |
| Avisos (`notifications`) | push + mensageria no mesmo documento | dois gatilhos no mesmo caminho | etapa 5: juntar em duas fases |
| Torneios / partidas / jogos de evento / anúncios do Mercado / usuários / dias de jogo | 2–3 gatilhos no mesmo caminho | cada escrita acorda todos | etapa 5: juntar em duas fases |
| Demais (federação, carreira, mural, convites, Mercado…) | um por caminho | escrevem só quando a régua manda | manter |

### 2.3 Chamadas pela tela (73) e endereços públicos (6)

As 73 chamadas (`onCall`, 49 delas pela `federationCallable`) só rodam quando
alguém age na tela; o custo acompanha o uso. Todas conferem login e permissão
no servidor (docs/48).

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
   inteiro e regrava 4 coleções. → etapa 2.
3. **Varreduras frequentes** (5 e 15 min) que leem coleções inteiras. → etapa 5.
4. **Recuperação do ranking a cada 30 min** lendo todos os torneios e ligas.
   → resolvido em §5.3.
5. **APIs pagas** (OpenAI, SMS/WhatsApp): já têm teto; falta o interruptor.

---

## 4. Ocorrências por gravidade (a política)

Em vez de "conferir a cada X horas", **cada fato registra uma ocorrência**, e
a gravidade decide quando alguém é avisado.

| Classe | Exemplos | Quem é avisado e quando |
|---|---|---|
| **P1 — agora** | função apagada por fora; deploy que falhou; orçamento passou de 100%; pagamento confirmado que não deu baixa; regra de segurança fora do ar | admin na hora (aviso no app + e-mail/push pelo canal de mensageria) |
| **P2 — quando repete** | a mesma rotina falhou 3× em 1 h; rajada de erros de tela (≥ 20 em 10 min da mesma assinatura); provedor externo recusando; teto de API atingido | admin quando o limiar é cruzado, uma vez por janela |
| **P3 — no resumo** | erro isolado de rotina; webhook recusado (assinatura inválida); lease preso que se resolveu | resumo diário no Painel admin, sem aviso |
| **P4 — só registro** | rotina que pulou por não ter o que fazer; deploy pulado por falta de mudança | só no painel |

Regras que valem para todas:

- **Agrupar por assinatura** (origem + tipo + mensagem sem números/ids): a
  mesma falha 500 vezes é UMA ocorrência com contagem 500, não 500 avisos.
- **Escala sozinha**: P3 que repete vira P2; P2 que dura mais de 1 h vira P1.
- **Encerramento**: a ocorrência fecha quando a origem volta a funcionar (a
  próxima passada bem-sucedida grava "resolvida"); o admin também pode fechar
  com motivo.
- **Sem dado pessoal** na ocorrência: rota sem ids, mensagem limpa (a mesma
  limpeza de `functions/clientErrors.js`).
- **Só o servidor grava**; só o admin lê.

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
aplica. Se a conta de serviço do deploy não tiver permissão, o passo só avisa
e aponta para a §8.2.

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

---

## 6. Próximas etapas

| Etapa | O que | Ganho |
|---|---|---|
| **2 — ranking de clube** | filtrar os gatilhos pelos campos que a conta usa (placar, sets, pontos, lados, status, vencedor, clube, torneio; no perfil só nome, foto e `club_ids`); **gravar só a diferença** em vez de apagar e regravar; coalescer rajadas como o ranking da plataforma | o maior corte de leituras/escritas |
| **3 — ocorrências e interruptores** | coleção de ocorrências (só o servidor grava), `logger.error` que registra, Painel admin → Sistema → Ocorrências, avisos P1/P2 ao admin; interruptores em `platform_settings/ops` (desligar avatar IA, mensageria externa, envio ao DUPR, varreduras) lidos com cache | ninguém mais descobre problema pelo usuário |
| **4 — freio e orçamento** | freio de laço (gatilho que dispara a si mesmo mais de N vezes por minuto para e abre P1); função que recebe o alerta do orçamento (Pub/Sub) e abre P1 com o percentual | proteção contra fatura surpresa |
| **5 — varreduras e gatilhos** | sentinela para `tournamentScheduleWorker` (um documento com a próxima data devida); envio ao DUPR por evento; juntar gatilhos repetidos do mesmo caminho em duas fases (1: a cópia vira inócua; 2: apagar a função antiga **só com o OK do dono, nome a nome**) | menos passadas e menos funções |

---

## 7. Controles de custo e segurança

### 7.1 Interruptores (etapa 3)

Um documento `platform_settings/ops`, só o admin escreve, lido pelo servidor
com cache de 60 s. Cada chave desliga uma família sem deploy: `avatar_ai`,
`external_messaging`, `dupr_submit`, `sweeps` (varreduras não essenciais).
Desligado ⇒ a função responde "pausado pelo admin" e registra P4. Nunca apaga
nada.

### 7.2 App Check

Nenhuma função exige App Check hoje. Ligar exige registrar o app no console
(reCAPTCHA Enterprise, com custo por verificação acima da cota grátis) e
quebra quem usa versão antiga do PWA até atualizar. **Recomendação**: começar
em modo de observação só nas chamadas que gastam dinheiro (`avatarAi`,
mensageria) — decisão do dono (§8.4).

### 7.3 Limites que já existem

`maxInstances: 3` por função; tetos do avatar e da mensageria; webhooks que
nunca confiam no corpo; relato de erro de tela com corpo de até 16 KB e limite por minuto (`criarLimite`, `functions/clientErrors.js`).

---

## 8. O que depende do dono

### 8.1 Orçamento com alerta (recomendado primeiro)

1. Abra o Google Cloud Console → **Faturamento** → **Orçamentos e alertas** →
   **Criar orçamento**.
2. Escopo: o projeto do PickleRush. Valor: o gasto mensal que você considera
   normal (se não sabe, comece com o valor da última fatura + 50%).
3. Alertas em 50%, 90% e 100% (e-mail para você).
4. Em **Gerenciar notificações**, marque "Conectar um tópico do Pub/Sub" e
   crie o tópico `orcamento-picklerush`. A etapa 4 liga uma função a esse
   tópico para abrir uma ocorrência P1 no painel.

Lembre: o projeto é compartilhado com o outro aplicativo, então o orçamento
cobre os dois.

### 8.2 Limpeza das imagens (se o deploy avisar)

Se o passo "Política de limpeza das imagens das funções" do deploy avisar
falta de permissão, há dois caminhos (um basta):

- **Uma vez, no terminal**, com a sua conta:
  `firebase functions:artifacts:setpolicy --location southamerica-east1 --days 1 --project <projeto>`
- Ou dar à conta de serviço do deploy o papel **Administrador do Artifact
  Registry** (IAM → a conta do segredo `FIREBASE_SERVICE_ACCOUNT` →
  Adicionar papel). O deploy seguinte instala a política sozinho.

### 8.3 Avisos por e-mail dos erros (opcional)

Google Cloud Console → **Error Reporting** → **Configurar notificações** →
seu e-mail. Até a etapa 3, é o único aviso de erro novo em produção.

### 8.4 Decisões

- App Check em modo de observação nas chamadas pagas (§7.2): sim ou não.
- Apagar as funções duplicadas depois da junção da etapa 5: a lista sai
  nome a nome para o seu OK, como já é feito com as aposentadas.
