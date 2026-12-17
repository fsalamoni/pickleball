# 66 — Mapa do local ("Como chegar")

> Pedido do Flavio (2026-12-17): *"só indicar o local e ele já puxa no google"*.
> Quem informa o local de um torneio, evento, arena ou dia de jogo não faz mais
> nada: a página mostra o mapa do Google com o pino no lugar e o botão **Como
> chegar**. Zero banco, zero regra, zero flag, zero chave.

## 1. Onde aparece

| Tela | O que aparece | De onde sai o lugar |
|---|---|---|
| Torneio (Visão geral do app e página pública `/p/:id`) | mapa + "Como chegar" + "Abrir no Google Maps" | `venue_public` (aba Local da gestão, docs/65 §6); sem ela, `venue` + `city` + `state` do torneio |
| Evento de clube (`V2EventDetail`) | o mesmo mapa; o botão "Como chegar" do cabeçalho virou `mapDirectionsUrl` | `venue_public`; sem ela, `location` |
| Evento de pessoa (`V2PersonEvent`) | o mesmo mapa | `venue_public`; sem ela, `venue` + `city` + `state` |
| Página da arena (`V2ArenaDetail`) | seção **Como chegar** (`#arena-como-chegar`, recolhível, entra no índice "Nesta página") | `address` + `neighborhood` + `city`/`state`; sem endereço, nome + cidade |
| Dia de jogo (`V2GameDays`, cabeçalho do detalhe) | só os links "Como chegar" e "Ver no mapa" (`compact`) — o mapa grande empurraria o dia para baixo de quem conduz | `location` (ou `arena_name`) + `city`/`state` |
| Página do clube (`V2ClubDetail`) | o selo do local da casa (`home_venue`) vira link "Como chegar" | `home_venue` + `city`/`state` |
| Agenda da federação (`AgendaEventView`) | mapa no evento que não foi cancelado | `place.name`/`address`/`city`/`state` |
| Datas do evento de clube (`V2EventDatesPanel`, data aberta) | links (`compact`), no corpo da data — o cabeçalho é um botão e não pode ter link dentro | `location` da data |
| Liga (capa, `V2League`) | links "Como chegar" debaixo do número de inscritos (`compact onDark`, fundo escuro) | `location` + `city`/`state` da liga |
| Convite por link (`/convite/evento/:token`, `V2EventInvite`) | links, também para quem não tem conta | `location` do convite |
| Minhas aulas (`V2StudentLessons`) | links na aula que tem local | `location` da aula |

**Prévia no formulário** (`PlaceMap preview`): criar torneio, aba Geral do torneio,
aba Local de "Gerir evento", evento de pessoa, criar arena, editar arena, criar
dia de jogo (`CreateGameDayDialog`), "Nome, data e local" das configurações do
dia (`GameDaySettingsCard`), criar/editar evento de clube (`EventFormDialog`),
nova data e editar data do evento de clube (na nova data, só quando o lugar é
diferente do evento), criar liga e aba Geral da gestão da liga. Ela
espera a pessoa parar de digitar (800 ms) e diz: *"Confira se o ponto no mapa é o
local certo. Se não for, complete o endereço"* — é assim que um nome ambíguo é
corrigido antes de ir para a página.

**Só a cidade não vira mapa**: o pino cairia no meio da cidade e mandaria gente
para o lugar errado. Com só cidade/UF, nada aparece (e a prévia pede o endereço).

## 2. Como funciona

- **Uma regra só** monta busca, link e mapa: `src/core/domain/maps.js` —
  `placeQuery` (endereço + extras + cidade; sem endereço, nome + cidade),
  `placeOf(nome, cidade, uf)`, `mapQuery` (sem repetir a cidade que já está no
  endereço, palavra inteira e sem acento), `mapSearchUrl`, `mapDirectionsUrl`
  (rota a partir de onde a pessoa está, abre o app no celular) e `mapEmbedUrl`.
- **Um componente só** desenha: `src/v2/components/maps/PlaceMap.jsx`
  (`query`, `title`, `compact`, `preview`, `onDark` — links claros para fundo
  escuro). O `<iframe>` leva
  `loading="lazy"` (só carrega perto da tela) e `referrerPolicy="no-referrer"`
  (o Google não sabe de qual página veio), no idioma da tela (`localeAtivo()`),
  e some na impressão.
- Guarda `src/core/guards/mapaDoLocal.test.js`: nenhum arquivo fora de
  `maps.js` escreve endereço do Google Maps, e só o `PlaceMap` usa
  `mapEmbedUrl` (com as duas proteções do iframe).

## 3. Custo, chave e o plano B

- O mapa usa a incorporação **sem chave** (`https://www.google.com/maps?q=…&output=embed`),
  que redireciona para `/maps/embed?…` e não bloqueia moldura (conferido em
  2026-12-17 com captura de tela). Custo zero e nada a configurar.
- Ela não é documentada pelo Google. Se um dia parar, a troca é **um arquivo**
  (`mapEmbedUrl`): a [Maps Embed API](https://developers.google.com/maps/documentation/embed/usage-and-billing)
  oficial (`/maps/embed/v1/place?key=…&q=…`) é gratuita e sem limite de
  requisições, mas pede uma chave restrita ao domínio
  ([quickstart](https://developers.google.com/maps/documentation/embed/quickstart)).
- Os botões usam as [URLs oficiais do Maps](https://developers.google.com/maps/documentation/urls/get-started)
  (`/maps/search/?api=1`, `/maps/dir/?api=1`), que não pedem chave.

## 4. Privacidade e CSP

- O mapa é conteúdo de terceiros: o Google recebe o IP de quem abre a página e
  pode usar os próprios cookies. A **Política de Cookies** diz isso desde
  2026-12-17 (nova vigência, `version` mantida, sem novo aceite: `gate: false`),
  junto com os vídeos do YouTube/Vimeo, que já eram incorporados. Traduções en/es
  com a impressão `fonte` refeita.
- A CSP (`firebase.json`, em modo Report-Only) já permitia `frame-src https://*.google.com`.
  Nada mudou nela.

## 5. O que não foi feito (de propósito)

- Nenhuma geocodificação nem coordenada gravada: o Google acha o lugar pelo texto.
  "Minha região" segue por cidade (docs/34).
- Sem mapa grande no dia de jogo (só os links), pelo motivo da §1.
- Na lista de eventos do clube (`V2ClubEvents`) o cartão inteiro é um link para o
  evento: o mapa fica na página do evento, não no cartão (link dentro de link).
- Disponibilidade do professor (`V2CoachAgenda`) e dispositivos da arena: o
  "local" ali é uma anotação interna (quadra 2, recepção), não um endereço.
- Conferido em 2026-12-17 num iPhone 13 emulado: o mapa carrega e o pino cai no
  lugar certo.

## 6. O local que vale: a aba Local (2026-12-17)

O torneio tinha dois locais: o da aba Geral (`venue`, `city`, `state`) e o da
aba Local (`venue_public`, gravado pelo servidor quando quem organiza marca
"Mostrar na página"). A capa lia um, o cartão do mapa o outro. Agora é UMA
conta, `src/core/domain/venuePlace.js`:

- `resolvedPlace(doc)` — a aba Local vale quando tem nome, endereço ou cidade;
  senão, os campos do documento. A aba Local não pergunta a UF: ela vem do
  documento quando a cidade é a mesma. `source: 'local' | 'doc' | null`.
- `placeLine` (capa, listas, cartão de compartilhar, página pública),
  `placeFullLine` (calendário .ics, impressão), `placeCityText` ("Torres / RS").
- `VenueInfo` mostra a aba Local (com a UF do documento) e o mapa leva a UF na
  busca — sem ela, "Praia Grande" caía em São Paulo.
- Na liga, a visão geral não repete o local: o "Como chegar" fica na capa,
  debaixo do número de inscritos (`V2League`).

Na aba Geral, com a aba Local publicada, o campo "Local (quadra/clube)" vira o
aviso "Local na página: …" com "Editar na aba Local"; a cidade e a UF da aba
Geral seguem valendo para a busca por região. Nada foi migrado: torneio sem
aba Local publicada mostra o da aba Geral, como antes.
