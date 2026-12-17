# 63 — Torneio: sacola de inscrições e valor por número de inscrições

> Flag `tournament_bag` (default OFF, ligável no Painel admin → Funcionalidades,
> grupo Torneio). Pedido do Flavio em 2026-12-16; plano em
> `/mnt/project-files/torneios/plano-preco-por-quantidade-e-sacola.md` (fora do
> repositório), aprovado com as recomendações D1–D6.

## 1. O que é

O torneio passa a ter uma **sacola**: cada atleta vê, num lugar só, as
inscrições dele no torneio, o valor de cada uma, o total, o que já pagou e o
que falta — e paga tudo de uma vez pelo Pix do torneio, por um **link de
pagamento** da organização, pelos dois, ou combina por fora.

A organização escolhe **como cobrar**:

| Modo | Id gravado | Conta |
|---|---|---|
| Valor por modalidade (o de sempre) | `modality` | cada inscrição custa `entry_fee_cents` da modalidade; na dupla, o titular paga a inscrição toda |
| Valor por número de inscrições | `count` | tabela de degraus (`tiers`, centavos): a 1ª custa `tiers[0]`, a 2ª `tiers[1]`… e o último vale para as seguintes. Cada atleta paga a **quantidade** dele, a ordem não importa |

No modo `count` cada modalidade pode **entrar na contagem** (`count`, padrão),
ter **valor próprio** fora da contagem (`own`, o `entry_fee_cents`) ou ser
**gratuita** (`free`) — `pricing.modality_kinds[modalityId]`. Equipe paga sempre
o valor da modalidade, pelo capitão (`kind: 'team'`), fora da contagem.

Exemplo do pedido: tabela 100 / 75 / 50 / 40. Três inscrições = 225; cinco =
305. Cancelar qualquer uma tira o último degrau (40), nunca a 1ª.

## 2. Decisões (aprovadas em 2026-12-16)

- **D1** Na dupla, cada atleta paga a própria inscrição, na própria sacola
  (só no modo `count`; no `modality` vale o de sempre: o titular paga).
- **D2** Pagamento parcial confirma as inscrições **mais antigas** primeiro
  (`coveredRegs`). Confirmada nunca volta a pendente por dinheiro.
- **D3** Cancelou inscrição paga: a diferença é **devolvida** (`refund`, padrão)
  ou vira **crédito** no torneio (`credit`); com `no_refund_after_ms`, depois da
  data a inscrição cancelada **continua na sacola** (`bag_kept: true`) e o valor
  não volta.
- **D4** Depois de pagamentos, a tabela **só baixa**: o "Salvar" roda a sacola
  em prévia (`dryRun`) e recusa se alguém passaria a dever mais.
- **D5** Sem lotes de preço por data.
- **D6** Equipes pagam o valor próprio da modalidade.

## 3. Onde mora (zero coleção nova, zero regra nova, zero índice)

A sacola **é o financeiro dos eventos** (docs/59 §6–§7) com um terceiro tipo de
alvo, `tournament` (`FINANCE_KINDS` em `functions/eventTargets.js`,
`alvoTorneio`). Tudo passa pela callable `eventFinance`; as coleções seguem sem
regra (só o servidor lê e grava).

| Onde | O quê |
|---|---|
| `event_finance/tournament_{id}` | a configuração: `enabled`, Pix, `pay_link_url`/`pay_link_label`, tesoureiros, `pricing` (`mode`, `tiers`, `modality_kinds`, `max_per_athlete`, `refund`, `no_refund_after_ms`), contas e fechamento. Categorias e extras ficam vazios no torneio |
| `event_dues/tournament_{id}__{pessoa}` | a sacola de cada atleta: `lines` (uma por inscrição: `cat` = id da inscrição, `price_cents`, `tier`, `modality_id`, `with`, `outside`), `payments` (com `kind: 'refund'` para devolução), `slot_refs`, `adjust_cents` |
| `event_ledger` | as contas do torneio (lançamentos e prestação), iguais às do evento |
| `tournaments/{id}.bag` | **espelho público** só para a tela: `on`, `mode`, `tiers`, `max_per_athlete`, `refund`, `no_refund_after_ms`, `modality_kinds`. Gravado pelo servidor no "Salvar"; nenhuma conta o lê |
| `tournament_registrations/{id}` | campos opcionais do servidor: `bag_paid_ms` (confirmada pelo pagamento da sacola), `bag_kept` (cancelada depois do prazo de devolução, segue cobrando — nunca quando `cancel_origin: 'modality'`, a modalidade cancelada pela organização, que sempre devolve), `bag_over_max` (recusada por passar do máximo por atleta), `merged_fee_cents` (veio de uma modalidade juntada: a taxa é o menor entre a do destino e este valor, `docs/26` §21) |

Quem é "a pessoa" da sacola (`quemPaga` em `functions/tournamentBag.js`): a
conta do atleta (`uid`); sem conta, o e-mail do contato privado (hash); sem
os dois, o lugar da inscrição. Quando o inscrito provisório ganha conta, os
pagamentos acompanham o lugar (`slot_refs`) e a sacola antiga vira
`merged_into` a nova.

## 4. Quem recalcula (o servidor, sempre)

- `tournamentBagSync` (gatilho em `tournament_registrations/{id}`): a cada
  escrita relevante (`CAMPOS`), refaz a sacola do torneio inteiro
  (`sincronizar`). Inscrição que acabou de entrar **confirmada** sem estar
  coberta volta a `pending_payment` (fecha a brecha da regra, que aceita
  `confirmed` quando `entry_fee_cents == 0`); passou do máximo por atleta é
  cancelada com `bag_over_max` e o atleta é avisado; coberta pelo que entrou
  vira `confirmed` com `bag_paid_ms`.
- As ações de dinheiro da `eventFinance` (`pay`, `revert`, `refund`,
  `pay_edit`, `staff_set`, `waive`, `reopen`, `split_*`) refazem a sacola em
  seguida (`ACERTA_INSCRICOES`).
- `tournamentBagCleanup` (torneio apagado): apaga configuração, sacolas e
  lançamentos do torneio.
- A régua é UMA, com cópia: `functions/tournamentBagPolicy.js` ↔
  `src/modules/tournament/domain/bag.js` (paridade em
  `functions/tournamentBag.test.js`). Mexer num lado só reprova.
- O `choose` e o `cancel` do evento são recusados no torneio (a sacola sai das
  inscrições, ninguém escolhe categoria). O `staff_set` vira só **ajuste**
  (`adjust_cents` + motivo: cortesia, patrocínio).

Limite conhecido: `sincronizar` lê e grava sem transação; duas escritas quase
juntas podem deixar as linhas um instante atrasadas até a próxima escrita no
torneio (comentário `ponytail:` no código).

## 5. Telas

| Quem | Onde | Peça |
|---|---|---|
| Atleta | Visão geral do torneio → "Sacola de inscrições" (`#torneio-sacola`, `?sacola=1` abre e rola até ela) | `TournamentBagCard`, um cartão que **abre e fecha** (`V2CollapsibleCard`, `sectionId` `torneio:sacola`, nasce fechado; a escolha de cada pessoa fica no navegador, zero banco). Fechado, o cabeçalho diz o número de inscrições, a tabela e a situação (`bagBadge`: **Comprovante a verificar**, **Falta R$ X**, **Pago a mais R$ X** ou **Paga**); o painel de pagamento só é baixado ao abrir. Aberto: `EventFinancePanel view="participant"` → `MyEventDue`: as linhas (`BagLines`, cada uma com o selo **Paga** / **A pagar** de `coveredRegs`), a faixa Total · Pago · Falta pagar e o bloco **Como pagar** (`PixPayBox`: QR com o valor que falta, o "Pix copia e cola" inteiro numa caixa que quebra em linhas e o botão "Copiar código Pix"; o link de pagamento; o prazo), depois "Já paguei" com um ou mais comprovantes (§8), crédito ou devolução |
| Atleta | Diálogo de inscrição | `BagRegistrationPreview`: "Esta será sua 2ª inscrição: R$ 75. Sua sacola passa de R$ 100 para R$ 175", ou o aviso do máximo |
| Atleta | Cartão da modalidade | "Cobrada na sacola de inscrições do torneio" e "Ver sacola" no lugar do Pix por inscrição — nenhum valor na modalidade |
| Atleta | Minha área → "Precisa de você" | `torneios:pagar` ("1 torneio esperando o seu pagamento") |
| Organização | Console do torneio → aba **Financeiro** (`?secao=financeiro`, só com a flag; aparece em todo torneio, também no que abre dentro de um evento de pessoa — 🐞 até 2026-12-17 sumia ali, e com ela o valor por número de inscrições; só o torneio do evento de CLUBE, `origin: 'club_event'`, cobra pelo financeiro do evento) | o MESMO `EventFinancePanel view="staff"`: Configurar (`TournamentBagPricing` + Pix + link), Caixa (`EventDuesBoard`: sacola de cada atleta, "Registrar devolução", "Ajustar valor"), Contas, Prestação de contas |
| Organização | Inscrições → filtro **Comprovante a verificar** e o selo de mesmo nome na linha da inscrição | `BagProofsDialog`: os comprovantes das sacolas que contêm a inscrição, cada um com Ver, Aceitar (valor que caiu na conta) e Recusar (motivo) — o MESMO `DueProofs` do Caixa (§8) |
| Organização | Inscrições → cancelar | confirmação dizendo o que acontece com a sacola (último degrau, valor da modalidade ou prazo de devolução passado) |

**Como a sacola conta e cobre (2026-12-17, pedido do Flavio):** cada PESSOA
tem a própria sacola — na dupla, cada lado é uma linha na sacola de cada um
(D1). As linhas são numeradas pela ordem em que as inscrições foram feitas
(`created_ms`), não importa quando nem com quem: a 3ª inscrição feita dias
depois paga o 3º degrau. Cada pagamento soma ao que já entrou, e o total pago
cobre as linhas da mais antiga para a mais nova (`coveredRegs`, D2); a
inscrição só é confirmada quando a linha dela está coberta — na dupla, as
linhas dos DOIS. A tela mostra isso linha a linha; a conta é do servidor.

**QR do Pix:** sem imagem, a plataforma gera o QR de cada pessoa com o valor
que falta (o mesmo payload do "copia e cola"). Quem organiza pode enviar a
imagem do QR do próprio banco (Configurar → Pix e prazo, `pix_qr_url`, pasta
`uploads/{uid}/pix-qr/`, conferida pela mesma expressão nos dois lados de
`normalizeFinance`); ela aparece no lugar do gerado com o aviso de conferir o
valor, e o "copia e cola" segue com o valor certo.

Com a flag desligada, ou com a sacola desligada no torneio, tudo volta ao
pagamento por inscrição de sempre; nada é apagado nem migrado.

No torneio as telas do financeiro falam a língua do torneio (`alvo.kind ===
'tournament'`): "sacolas" e "inscrições" no lugar de "participações", "os
inscritos" no lugar de "quem participa", "contas do torneio" (resumo,
tesoureiros, quem vê o resumo, prestação e fechamento). 🐞 Até 2026-12-17
essas telas diziam "participações" e "resto do evento" dentro do torneio.

## 6. O que não pode regredir

1. **Dinheiro só no servidor**: preço, cobertura e situação da inscrição saem
   de `sincronizar`. A tela só mostra (`previewNewRegistration`,
   `previewCancel` são prévias).
2. **A ordem não muda o total** (`tierTotal(tiers, n)`); cancelar tira o
   último degrau.
3. **Tabela só baixa** depois de pagamentos (D4, prévia no "Salvar").
4. **Confirmada não volta** a pendente por dinheiro; dispensada cobre tudo.
5. **O espelho `tournaments.bag` é só vitrine**: nenhuma conta o lê.
6. Ids gravados (`modality`/`count`, `count`/`own`/`free`, `refund`/`credit`,
   `kind: 'refund'`, os campos `bag_*`) são contrato: nunca renomeie.
7. **Cobrando pela contagem, a modalidade não fala de valor** (pedido do
   Flavio, 2026-12-17): toda tela que mostra o preço de uma modalidade
   pergunta a `modalityPriceView(sacola, modalidade)` (`domain/bag.js`) —
   `bag` ⇒ nada de preço (nunca "Gratuita"): cartão da gestão, editor (o
   campo de valor vira o aviso de que o valor sai da sacola), visão geral,
   informações, página da modalidade e explorador (fora do filtro de valor).
   A sacola na tela é `useTournamentBag(torneio)` (flag + espelho). Fora da
   contagem (`free`, `own`, equipe) segue o valor de sempre.
8. Ajuda (`torneio-sacola`, `torneio-financeiro`) e guia (`torneio-sacola`)
   levam `flags: ['tournament_bag']`.

## 7. Extras na sacola e resultado por modalidade (docs/65 §5.4)

- **Extras** (camiseta, almoço, estacionamento…): a organização os cadastra
  em Financeiro → Configurar → "Itens extras", com preço e opções (as mesmas
  peças do evento; no torneio não há categorias de pessoa). O atleta escolhe
  na PRÓPRIA sacola ("Escolher extras", `MyEventDue` com
  `DueSelection onlyExtras`) e eles somam ao valor dele. O servidor
  (`choose` → `chooseExtras` em `functions/eventFinance.js`) só aceita
  extras — linhas vêm sempre das inscrições —, confere pela régua
  `normalizeExtras` (cópia cliente×servidor com paridade) e exige a sacola
  com ao menos uma inscrição. O pagamento cobre **primeiro as inscrições**
  (`coveredRegs` ignora os extras) e a sacola refeita mantém os extras. A
  contagem de cada extra para quem organiza é a do quadro do Caixa.
- **Resultado por modalidade**: o lançamento das contas do torneio pode
  levar a modalidade (`event_ledger.modality_id`, opcional, só no alvo
  `tournament`, conferida no servidor como modalidade DESTE torneio, e
  corrigível com motivo como os outros campos). O Painel do torneio mostra
  "Por modalidade" no cartão Dinheiro (`modalityResults` em
  `tournament/domain/painel.js`): receita prevista, recebido (pela mesma
  conta que confirma as inscrições), despesas pagas, despesas previstas (o
  orçamento: lançamento `planned` com a modalidade), o resultado até agora e
  o resultado previsto (docs/65 §8.6); as despesas sem modalidade ficam numa
  linha à parte.

## 7a. Sacola e ferramentas de organização (docs/65 §10)

A sacola continua sendo O financeiro do torneio, com ou sem as ferramentas de
organização (`tournament_org_tools`): por modalidade ou pelo número de
inscrições. As ferramentas só somam, nas contas do torneio, as parcelas de
patrocínio e fornecedores (linha automática) e usam "quem ainda não pagou" da
sacola como grupo de aviso. O torneio ligado a um evento de pessoa voltou a
usar a sacola (PR #532); só o torneio de evento de CLUBE usa o financeiro do
evento.

## 8. Comprovantes (pedido de 2026-12-17, plano aprovado com as recomendações)

Quem paga anexa **um ou mais comprovantes**, cada um com o valor pago (até 10
por pessoa, `PROOFS_MAX`). O comprovante enviado **confirma a inscrição na
hora, provisoriamente**: o servidor soma os comprovantes a verificar ao que já
foi pago (`pendingProofCents`) e, se a inscrição fica coberta, ela passa de
`pending_payment` a `confirmed` com `bag_provisional: true` (só esse
booleano vai para a inscrição, que é pública; valor e arquivo ficam na sacola).
A régua é `nextRegPatch` (`tournamentBagPolicy.js` ↔ `tournament/domain/bag.js`,
paridade em `functions/tournamentBag.test.js`): coberta por pagamento ⇒ sai do
provisório; o comprovante recusado ou retirado sem pagamento ⇒ volta a
`pending_payment`; inscrição confirmada pela organização à mão
(`payment_confirmed_at`) nunca volta.

- **Enviar** (`declare` com `proofs[]`): o arquivo é da pasta
  `uploads/{uid}/private/evento/` de quem chama, existe, tem até 5 MB e
  **nunca foi enviado antes** — nem nesta sacola nem em outra da plataforma
  (a impressão MD5 do Storage vai para `proof_hashes`, consultada por
  `array-contains`). Quem organiza recebe "Comprovante a verificar", com o
  link para Inscrições → Comprovante a verificar.
- **Obrigatório ou opcional**: cada torneio escolhe em Financeiro →
  Configurar → "Comprovante do pagamento" (`event_finance.proof_mode`
  optional|required, padrão opcional). Obrigatório: "Já paguei" sem arquivo é
  recusado na tela e no servidor.
- **Conferir** (`proof_review`, organização e tesoureiros, contas abertas):
  cada comprovante sozinho. Aceitar registra o pagamento Pix com o valor que
  caiu na conta (corrigível; o pagamento leva `proof_id`) e avisa quem pagou;
  recusar exige o motivo, avisa e a pessoa pode enviar outro. Os dois ficam na
  auditoria (`event_finance_proof_accepted`/`_rejected`), e abrir o arquivo
  também (`event_finance_proof_view`).
- **Retirar** (`proof_remove`): só quem enviou, só o que ninguém conferiu; o
  arquivo é apagado.
- **Onde aparece**: na sacola do atleta (`DueProofs` com a situação de cada
  um), no Caixa do Financeiro (selo, filtro "Comprovantes a verificar" e a
  contagem `proofs_pending` no resumo) e na aba Inscrições (§5).
- **Exclusão de conta**: `proofs` e `proof_hashes` saem junto com o nome.
- O `declared_proof` antigo (um arquivo, sem valor) segue como está: "Ver meu
  comprovante" e o botão "Comprovante" do Caixa continuam abrindo. Nada migrado.

O robô conferidor (entrega 3) está no §8b.

## 8a. Prazo e avisos de pagamento (entrega 2)

- **A régua do prazo** é `payWindow(pay_by_ms, agora)` (`eventFinancePolicy.js`
  ↔ `events/domain/finance.js`, paridade): `none` sem prazo, `open` antes
  do dia, `last_day` no dia do prazo (Brasília) até a hora, `closed` depois.
  O prazo é o do financeiro e, na falta dele, o `payment_deadline_ms` da aba
  Geral. O `get` do torneio leva `settings.pay_window` calculado no servidor.
- **Depois do prazo, só a organização registra**: no torneio, `declare` com
  `pay_window: 'closed'` é recusado ("O prazo para pagar terminou…"). O
  atleta vê o aviso vermelho na sacola e o formulário some; a organização
  segue com "Registrar pagamento" e com a conferência dos comprovantes já
  enviados. Nada é cancelado sozinho.
- **"Falta confirmar o pagamento" sempre à vista**: a ação `pending` (Minha
  área → "Precisa de você") mantém o torneio na lista até a organização
  confirmar — com "Já paguei" ou comprovante a verificar ele continua, dizendo
  "comprovante em conferência" (`checking_cents`, `declared`) — e o tira quando
  o torneio termina, é cancelado ou arquivado. Cada item leva `pay_window`;
  o do último dia vai à frente. O selo da sacola diz "Último dia: falta R$ X"
  ou "Prazo encerrado: falta R$ X" (`bagBadge(my, janela)`).
- **"Hoje é o último dia"**: a varredura diária `tournamentBagDaily` (8h,
  `functions/tournamentBagDaily.js`) lê só os torneios com o prazo HOJE (duas
  consultas de intervalo num campo só: `event_finance.pay_by_ms` e
  `tournaments.payment_deadline_ms`) e avisa quem ainda deve sem comprovante
  que cubra o que falta. Um aviso por pessoa e torneio
  (`notifications/bag_lastday_tournament_{id}_{uid}`), `origin: 'server'`,
  link `/torneios/{id}?sacola=1`. Rascunho, encerrado, cancelado, arquivado ou
  financeiro desligado: ninguém é avisado. Flag desligada: nada é lido.
- **Arquivo apagado 90 dias depois do torneio**: o comprovante enviado no
  torneio marca a participação com `proof_files: true`; a mesma varredura lê
  só essas participações e, passados 90 dias do dia do torneio (`ends_at`, ou
  `starts_at`), apaga os arquivos e grava no comprovante `path: null` e
  `purged_ms` (o registro — valor, data, situação — fica; `proof_hashes`
  também, para o mesmo arquivo não voltar). Torneio sem data guarda o arquivo.
  Abrir um comprovante apagado diz o porquê; a tela recebe `purged`.
- Testes: `functions/tournamentBagDaily.test.js`, a paridade de `payWindow`
  em `functions/eventFinance.test.js` e o "Precisa de você" em
  `athletes/domain/userArea.test.js`.

## 8b. Robô conferidor de comprovantes (entrega 3, flag `payment_proof_check`)

Decisão do dono em 2026-12-17: robô INTERNO e gratuito. Nada sai da
plataforma, então não depende da revisão do advogado. Desligado por padrão
(Painel admin → Funcionalidades → "Pagamentos — robô que confere o
comprovante"). Vale onde houver envio de comprovante: a sacola do torneio e o
financeiro do evento.

- **Quando lê**: logo que a pessoa escolhe o arquivo em "Já pagou? Envie o
  comprovante" (`MyEventDue`). Com a flag ligada, o arquivo sobe na hora para
  a pasta privada (`uploads/{uid}/private/evento/`) e a tela chama a função
  `eventProofCheck` (`functions/proofCheck.js`, 1 GiB, até 120 s). Trocar
  ou tirar o arquivo antes de enviar apaga o que subiu (`discardProofUpload`).
- **Como lê** (`functions/proofText.js`): PDF pela camada de texto do
  próprio arquivo (`unpdf`, até 3 páginas, linha a linha); imagem (JPG, PNG,
  WebP) pelo Tesseract (`tesseract.js`) com o modelo português empacotado no
  deploy (`@tesseract.js-data/por`) — sem download nem serviço de fora. PDF
  só de imagem (escaneado) não tem texto: dá "não conseguimos ler".
- **O que lê** (`functions/proofReader.js`, puro, com testes): valor (a linha
  "Valor"/"Total"/"Pago", nunca "Tarifa"/"Saldo"), data (dd/mm/aaaa ou por
  extenso; sem data, a do código E2E), o código E2E do Pix (32 caracteres,
  com O lido no lugar de 0 corrigido), a chave Pix logo depois de "Chave"
  (só um formato de chave: e-mail, aleatória, CPF, CNPJ, telefone, com
  máscara) e se o nome de quem recebe aparece. A chave é comparada com
  tolerância de leitura (uma letra trocada não vira "outra chave"); sem chave
  legível, só confirma se a nossa aparece no texto — nunca diverge.
- **O que avisa a quem envia, na hora**: não deu para ler, valor diferente do
  digitado (com o botão "Usar R$ X"), chave Pix de outra pessoa, o mesmo Pix
  (E2E) já enviado em outro comprovante, data no futuro. Botões "Trocar o
  arquivo" e "Enviar assim mesmo". **Nunca impede o envio**: o aviso sem
  resposta só pede uma das duas escolhas; erro de rede ou limite seguem sem
  leitura, como antes.
- **O que guarda**: a leitura fica em `event_dues.proof_checks` (até 10, por
  um resumo do caminho do arquivo) até o envio; o `declare` a reavalia com o
  valor final e grava no comprovante `proofs[].check` (`status` ok /
  partial / diverge / unreadable, `issues`, valor e data lidos, E2E, se a
  chave e o nome conferem, `method` pdf/ocr). O E2E entra em
  `event_dues.e2e_ids` (e sai quando o comprovante é retirado). Limite de 30
  leituras por participação (`proof_checks_n`); passou, segue sem leitura.
  Nenhum texto do comprovante é guardado.
- **O que a organização vê**: em cada comprovante (Caixa do Financeiro e
  diálogo de comprovantes das Inscrições, `DueProofs` → `ProofRobotSummary`)
  o selo "Conferido pelo robô: confere / confira / leitura parcial" ou "O robô
  não conseguiu ler", o que foi lido e o que não bate, e o lembrete "Leitura
  automática: não prova que o comprovante é verdadeiro. Confira no extrato."
  **O robô nunca aceita nem recusa**: a decisão segue sendo a de §8.
- **Quem pode**: só quem paga, o próprio arquivo, da própria pasta, com o
  financeiro e a flag ligados (as mesmas portas de `eventFinance`).
- Testes: `functions/proofReader.test.js` (leitura e comparação) e
  `functions/proofCheck.test.js` (flag, pasta, aviso, envio com leitura,
  E2E repetido, ilegível, limite). Conferido à mão com um comprovante de
  exemplo em PDF, em imagem e em foto torta e escura (todos lidos).

## 9. Fora do escopo

Ligas (não usam a sacola). Pix com baixa automática (a federação tem, docs/50
§43; o torneio usa o "Já paguei" + confirmação). Lotes de preço por data (D5).
