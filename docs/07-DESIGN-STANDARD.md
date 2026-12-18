# DESIGN_STANDARD — padrão visual da plataforma ("Athleisure Premium")

Documento normativo para páginas, abas e diálogos da PickleRush. Existe para
eliminar deriva visual: toda tela nova deve parecer parte do mesmo produto.
O visual atual é o **Athleisure Premium** do V2 (tinta escura + verde-ácido +
papel claro); o antigo padrão "emerald/arena-panel" (`PlatformSurfaceCard` etc.,
`src/components/ui/platform-page.jsx`) é **legado** — não use em tela nova.

Fontes de verdade (se este texto divergir, o código vence e este texto está
errado — corrija): `tailwind.config.js`, `src/core/theme/palette.js`,
`src/v2/ui/primitives.jsx`, `src/v2/ui/pageFrame.js`, `src/index.css`.

## 1. Escopo

Obrigatório em páginas novas, abas que funcionam como páginas, diálogos com
mais de um bloco e qualquer refino de tela existente. Exceção só deliberada e
escrita (ex.: telão, totem, impressão têm layout próprio e ficam sempre claros).

## 2. Tokens

### 2.1 Cores da marca (`tailwind.config.js` ← `palette.js` `BRAND`)

| Token | Valores | Uso |
|---|---|---|
| `acid` | `DEFAULT #D4F82E`, `light #E5FA7A`, `dark #A6C61A` | ação primária, destaque, selo |
| `ink` | `DEFAULT #0B0F19`, `light #1A2235`, `lighter #2D3A54` | texto principal, superfície escura, botão secundário |
| `paper` | `DEFAULT #F7F9FC`, `pure #FFFFFF`, `dark #E2E8F0` | fundo da aplicação (`paper`), cartão (`paper-pure`/`white`) |

Texto secundário é `text-gray-500` (nunca `gray-400` em fundo claro: 2,5:1,
reprova no AA). Estado usa só as famílias `green`, `amber`, `red`, `blue`
(`V2Badge` também admite `cyan` e `purple`). Os tokens shadcn (`background`,
`primary`, `border`…) existem por compatibilidade com Radix; em tela V2 prefira
os da marca.

### 2.2 Tipografia

- **Inter** (corpo, via `index.css`) e **Outfit** (`font-display`, títulos),
  carregadas do Google Fonts em `index.html`. Classes: `font-display`, `font-inter`.
- Título da página (h1): `PAGE_TITLE` (fundo claro) ou `HERO_TITLE` (herói escuro)
  — `font-display text-3xl sm:text-4xl font-bold tracking-tight`, **um tamanho só**
  (`TITLE_TYPE`). Nunca escreva h1 à mão.
- Título de seção: `V2SectionHeader` (`font-display text-2xl sm:text-3xl font-bold`).
- Eyebrow/legenda: `text-2xs font-bold uppercase tracking-widest text-gray-500`.
- **Piso tipográfico: 11 px** (`text-2xs`, só selo e legenda). `text-[10px]` e
  menores são dívida e o guarda reprova aumento.

### 2.3 Raios, sombras e espaçamento

- Raios: `--radius` 1.25rem (1rem no mobile); `rounded-2.5xl` (1.25rem),
  `rounded-3xl` (1.75rem), `rounded-4xl` (2.25rem) — os "squircles" do V2.
- Sombras: `shadow-organic` e `shadow-organic-sm` (difusas; mais fundas no
  escuro, vêm de variáveis da paleta) e `shadow-glow` (brilho ácido, só em ação
  primária).
- Cartões: `V2Surface` com `variant` `padrao` (seção, `rounded-4xl`, `p-6/8`),
  `compacto` (cartão interno, `rounded-3xl`, `p-4`) ou `plano` (apoio, sem sombra).
  Cartão ou campo "escrito à mão" fora de `src/v2/ui` é dívida (guarda).
- Espaçamento vertical entre blocos: `space-y-*` no container da página; o
  recuo lateral/superior é do `<main>` do layout.

## 3. Primitivos

### 3.1 `src/v2/ui/primitives.jsx` (exportações reais)

`SURFACE_VARIANTS`, `V2Surface`, `V2CollapsibleSection`, `PAGE_FRAME`,
`TITLE_TYPE`, `PAGE_TITLE`, `HERO_TITLE`, `V2Page`, `V2PageIntro`, `V2BackLink`,
`V2PageHeader`, `V2SectionHeader`, `V2Button`, `V2Badge`, `V2StatCard`,
`V2Avatar`, `V2AvatarStack`, `V2EmptyState`, `V2ErrorState`, `V2Skeleton`,
`V2FilterChip`, `V2SearchInput`, `V2Field`, `V2Input`, `V2Textarea`, `V2Select`,
`V2Toggle`, `V2ContentHero`, `V2ContentSection`, `V2BulletList`.

- `V2Button`: `variant` = `primary | secondary | ghost | subtle | danger`;
  `size` = `sm | md | lg | icon`. `sm`/`md` levam `coarse:min-h-11`; `icon` é 44×44.
- `V2Badge`: `tone` = `neutral | acid | ink | green | blue | amber | red | cyan | purple`.
- `V2Select` aceita `children` **ou** `options`. Tem a altura padrão dos campos
  (`h-12`), o texto centrado sem `py` e a seta própria (`.v2-select` em
  `src/index.css`, com `pr-9` aplicado por último). **Não passe `h-10`/`h-9`**:
  🐞 o seletor de clube e arena do dia de jogo fazia isso, e com o `py-3` do campo
  o texto ficava cortado e sem seta. `V2Input` com altura própria (`h-…`) perde o
  `py` sozinho pelo mesmo motivo — mas prefira a altura padrão.
- `V2Field` junta rótulo (sempre acima), dica e erro.
- **Campo de número** (`type="number"`): `V2Input`, o `Input` de
  `components/ui` e o `NumberInput` (o mesmo, sem estilo) passam por
  `useNumberDraft` (`src/core/lib/`): enquanto o campo está em foco ele mostra
  o que a pessoa DIGITOU, e ao sair volta o valor da tela. 🐞 Antes, tela que
  convertia no `onChange` (`Number(v) || 1`, `Math.max(1, …)`) devolvia o
  número na hora em que a pessoa apagava o último dígito — no celular só
  funcionava selecionar tudo e digitar por cima. **Nunca** escreva
  `<input type="number">` nativo numa tela (guarda
  `src/core/guards/campoNumerico.test.js`).
- **`V2NumberInput`** (`src/v2/ui/V2NumberInput.jsx`): campo de número com
  botões − e + (44 px no celular), para contagens pequenas com limite —
  quadras, rodadas, vagas, semanas, grupos, cabeças de chave, atletas por
  equipe. Os botões param em `min`/`max`, falam pelo MESMO `onChange` do campo
  (`{ target: { value } }`) e o campo pede o teclado numérico. `compacto` usa a
  altura dos diálogos (o `Input` de 40 px); `rotulo` nomeia os botões para o
  leitor de tela. Preço, placar e nota seguem como campo simples. Em coluna
  estreita o número nunca some: o campo do meio fica sem recuo lateral e com
  no mínimo 2,5rem, e os botões é que encolhem (até 36 px). Mesmo assim, dê à
  coluna ao menos 11rem quando der (os botões no tamanho cheio).

### 3.2 Seletor de pessoas — `PersonPicker` (padrão fixo)

⭐ **Toda** funcionalidade que escolhe usuário (dupla, convidado, organizador,
membro, aluno, professor, equipe, comissão, filiado…) usa
`src/v2/components/people/PersonPicker.jsx` — decisão do dono, 2026-11-05.
Antes cada tela tinha o seu: a dupla da Carreira era uma busca cega (a lista
só aparecia depois de digitar), o dia de jogo abria a lista com "Inserir", o
chat tinha caixas de seleção, o circuito um `<select>` com a plataforma toda.

O que o padrão garante, e que nenhuma tela reescreve:

- **lista já aberta**, em ordem alfabética, com foto, nome e cidade; a busca
  (nome, cidade ou o `detalhe` da linha, sem acento) só **estreita**;
  **sem limite de nomes** (pedido do dono, 2026-12-01: até então só os 50
  primeiros apareciam e o resto exigia digitar) — a tela desenha 100 por vez
  e o lote seguinte entra sozinho quando a pessoa rola até o fim
  (`useListaProgressiva` + `MostrarMais`, `src/v2/ui/listaProgressiva.jsx`),
  com o botão "Mostrar mais (N restantes)" como reserva; `buscaInicial` abre
  já filtrando (ex.: o nome do convidado a vincular a uma conta);
- quem não pode ser escolhido aparece **com o motivo** (`excluir`: Map id →
  motivo) e sem botão — sumir calado faz achar que a pessoa não tem conta;
  quem não deve nem aparecer (a própria pessoa) sai por `ocultar`;
- `sugestoes` vêm antes da lista ("Com quem você já jogou"); `primeiro`
  sobe um grupo (ex.: quem confirmou presença);
- lista que **falhou** é dita, com "Tentar de novo" — nunca "ninguém
  encontrado" (docs/27);
- três modos: **um** (`selecionados` com 0–1; escolhido vira cartão com
  "Trocar"), **vários** (`multiple`, fichas com ×, `max`) e **ação**
  (`onEscolher` + `rotuloAcao`, ex. "Inserir", "Convidar", "Nomear").

Fonte: `pessoas` (lista própria — membros do clube, participantes do dia) ou,
sem ela, o diretório de atletas (`diretorio="listados"`, padrão) ou todos os
perfis (`diretorio="todos"`, gestão). O item volta como veio. Wrappers que
só adaptam o formato do valor podem existir (`PartnerPicker`,
`AthleteMultiPicker`, `FedPersonPicker`, o `AthletePicker` da recepção), mas
**renderizam o `PersonPicker`**. Guarda: `src/core/guards/seletorDePessoas.test.js`
(reprova componente `…Picker` de pessoas que não o use, a volta de um
seletor próprio nas telas convertidas e o corte da lista em N nomes).

Em 2026-12-01 viraram `PersonPicker` as buscas feitas à mão que paravam em
6–8 nomes: vincular conta na inscrição do torneio, convocação e quadro de
proteção do clube, sanção da federação, unificar contas (admin), incluir
membro e parceiro professor (arena); o vincular convidado do dia de jogo
deixou de cortar em 50. As fontes também deixaram de cortar: `listCoaches`
(era 100 de 500), `listArenaMembers` (era 200), o "buscar parceiro" da arena
(eram os 120 primeiros do diretório e só 30 na tela) e o nível unificado (era
300 atletas, docs/13 §6).

### 3.3 Campos padrão — use sempre estes

Campo novo de um destes tipos usa a peça da tabela; escrever outro é
divergência (e a maioria tem guarda).

| Campo | Peça | Guarda / doc |
|---|---|---|
| Escolher pessoa(s) | `PersonPicker` (§3.2) | `seletorDePessoas.test.js` |
| Número digitado | `V2Input`/`Input`/`NumberInput` com `type="number"` (`useNumberDraft`) | `campoNumerico.test.js` |
| Contagem pequena com limite | `V2NumberInput` (− e +) | §3.1 |
| Lista de opções | `V2Select` (altura padrão) | §3.1 |
| Filtrar uma lista | `V2SearchInput` | — |
| Rótulo, dica e erro | `V2Field` | — |
| Rating e ID do DUPR digitados | `DuprRatingInput` / `DuprIdInput` (`v2/components/rating/DuprFields.jsx`) | docs/33 |
| UF | lista de `BR_UFS` (`core/domain/ufs.js`) | docs/33 |
| Código (cupom, indicação) | `CopyCodeButton` | docs/24/03 §13 |
| Seção recolhível | `V2CollapsibleCard` / `SettingsSection` | docs/14 §1 |
| Falha de carregamento | `V2ErrorState` (`inline` numa seção) | `falhaNaoEVazio.test.js` |
| Confirmar ação destrutiva | `ConfirmDialog` | — |
| Data na tela | `formatSlotLabel` / `formatDateShortBR` / `fmtData` | docs/23 §13, docs/44 |

### 3.4 Demais peças de `src/v2/ui/`

`V2CollapsibleCard` (seção colapsável que lembra por pessoa; `sectionId`
estável, ações em `actions`), `V2SectionNav` + `V2SubTabs` (barras de seções
que **quebram em linhas, nunca rolam de lado**), `V2Pagination`, `BrandMark`
(logo que troca por tema), `CopyCodeButton` (código = botão de copiar),
`rolarAte`/`useHashScroll`/`useAncoraDoAviso` (rolagem por âncora — nunca
`scrollIntoView` cru), `useDesfazivel` (desfazer).
Endereço ou local numa tela é `PlaceMap` (`src/v2/components/maps/`: mapa do
Google + "Como chegar"; `compact` só os links, `preview` no formulário), com a
busca montada por `placeQuery` — nunca um link do Google Maps à mão (docs/66).
Confirmação de ação destrutiva usa `ConfirmDialog` (`src/components/`), não `confirm()`.
Componentes Radix/shadcn de `src/components/ui/` são a base de diálogos e menus.

## 4. Moldura única de página

Toda página está dentro de `<V2Page>` (`PAGE_FRAME` = `mx-auto w-full
max-w-[1200px]`), **sem recuo próprio**: o recuo é do `<main>` do `V2Layout`.
`className` do `V2Page` leva `space-y-*`, nunca `p-*`/`px-*`/`pt-*`/`mt-*`.
Estados de carregamento, erro e vazio ficam **dentro** da moldura. A barra de
abas usa a mesma moldura. Isentos (com motivo): telão, totem, login, convite,
modo quadra, apresentação. Guarda: `larguraDePagina.test.js`. Ver
`docs/45-MOLDURA-DAS-PAGINAS.md`.

## 5. Composição por tipo de tela

1. **Página de entrada/lista**: `V2PageHeader` (título, subtítulo, ações) →
   filtros (`V2FilterChip`/`V2SearchInput`) → lista em `V2Surface`.
2. **Página de detalhe**: herói (`V2ContentHero` ou painel `bg-ink` com
   `HERO_TITLE`) com poucas badges → grade curta de `V2StatCard` → seções em
   `V2Surface`/`V2CollapsibleCard` → abas em `V2SectionNav`/`V2SubTabs`.
3. **Diálogo complexo**: blocos com título e descrição curta; não misturar
   identidade, vagas, pontuação e operação; rolagem interna (`DialogContent`
   já traz `max-h-[90dvh] overflow-y-auto`).
4. **Formulário**: rótulo acima, ajuda no mesmo bloco, configuração avançada
   depois da básica, `gap-3`/`gap-4`.

Regras de densidade: no máximo uma camada de destaque forte por viewport
inicial; métrica pequena responde a uma pergunta concreta; texto explicativo
longo vai em bloco contextual, não espalhado em cartões ornamentais.

**Gestão × página pública (torneio e liga).** A área de quem organiza usa
tinta com azul (`CompetitionAdminHeader`: grade fina, barra e selo azuis,
"Área da organização"; botões de gestão `bg-blue-600`). O ácido fica para a
chamada da página do atleta. Assim se sabe de relance em qual ambiente se
está (docs/26 §31).

## 6. Navegação

- **Barra lateral** (desktop): hubs de nível 1, recolhível; cada pessoa escolhe
  o que aparece (padrão por papel: atleta, arena, professor), em Configurações →
  Menu. Lógica pura em `core/domain/sidebarNav.js`; `Início` fica em 1º e
  `Minha área`/`Admin` nunca saem. A busca indexa todos os hubs.
- **Barra inferior do celular**: 5 itens fixos em ordem (`Início · Jogar ·
  Arenas · [contextual] · Minha área`), o quarto muda com a pessoa
  (`core/domain/bottomNav.js`); não é configurável. Gaveta do celular espelha o menu.
- **Cabeçalho**: busca, sino de notificações (uma assinatura compartilhada),
  idioma, menu do usuário, ajuda e dicas.
- **Paleta de comandos**: `Ctrl/⌘+K` (`V2CommandPalette`, lazy): ações por papel,
  telas, atletas, torneios, arenas, clubes e artigos da ajuda; teclado por setas,
  Enter, Esc (combobox/listbox WAI-ARIA).
- **Centrais** (arena, professor, torneio): `V2SectionNav` + `V2SubTabs`; a aba
  ativa vive na URL (`?aba=`/`?secao=`), e os valores são contrato de link.
- Link de "voltar" é `V2BackLink`; link de ajuda por tela, `helpLinkFor`.

## 7. Modo escuro

Sempre disponível (`dark_mode`, incorporada em 2026-10-10); Claro, Escuro ou Automático por pessoa (`docs/30-MODO-ESCURO.md`).
**A tela não precisa de nada**: a paleta compila cada cor de `bg-*`/`text-*`/
`border-*` como `rgb(calc(CLARO + (ESCURO − CLARO) × var(--k)))`; `--k` vale 0
no claro (idêntico ao de sempre, provado token a token) e 1 no escuro
(`.dark`, só na tela — impresso é claro). Texto e linha usam um segundo
interruptor `--kf`, que "superfícies de cor" (`bg-ink`, `bg-acid`) zeram para o
design original continuar valendo lá dentro.

1. Use os tokens de sempre (`bg-white` cartão, `bg-paper` recuo, `text-ink`/
   `text-gray-500`, `bg-ink` destaque). Cor arbitrária (`bg-[#…]`, `style`)
   **não** troca.
2. **Nunca** use `dark:` para cor — só para trocar arquivo (logo, via `BrandMark`).
3. O que precisa ficar claro: `tema-claro` no trecho (arte exportada, moldura
   de QR) ou `<AparenciaClara>` na rota (telão, totem, impressão).
4. `palette.js`/`tailwindTheme.js` são de build: importá-los numa tela põe
   `tailwindcss/colors` no pacote (guarda `modoEscuro.test.js`).
5. Confira a tela no escuro antes de concluir.

## 8. Acessibilidade

- **Alvo de toque 44 px** em ponteiro grosso: variante `coarse:` (= `@media
  (pointer: coarse)`, em `tailwind.config.js`); `V2Button` e `V2BackLink` já
  cumprem.
- **Piso de 11 px** de fonte e contraste AA (texto secundário `gray-500`; o
  escuro tem contraste conferido por teste).
- Botão só com ícone leva nome acessível (`aria-label`); `<button>` sempre com
  `type` (dentro de `<form>`, sem `type` envia o formulário). Guardas:
  `botaoSoIcone.test.js`, `dividaDeDesign.test.js`.
- Navegação com `aria-label`, listas/combobox com os papéis ARIA corretos;
  nada crítico depende de hover; respeitar "menos movimento" (carrosséis).
- Rotas públicas passam pelo **axe** (`tests/e2e/acessibilidade.spec.js`:
  violações `serious`/`critical` em WCAG 2 A/AA barram).

## 9. Estados de interface

- **Carregando**: `V2Skeleton` com a geometria real da página; telas inteiras
  em `Suspense` caem no spinner do `V2App`.
- **Erro**: `<V2ErrorState onRetry={refetch} />` (`tipo` `rede`/`servidor`,
  `inline` para uma seção que falhou numa tela que carregou). Nunca um bloco de
  erro escrito à mão, nunca "não encontrado" para uma falha de rede.
- **Vazio**: `V2EmptyState`, e **só** quando `podeAfirmarVazio(consulta)`
  (`core/lib/queryState.js`: terminou e não falhou). Sem a lista na mão, não
  renderize "Criar"/"Salvar" que dependam dela. Guarda: `falhaNaoEVazio.test.js`.
- Aviso operacional: bloco contextual no mesmo lugar do que ele explica
  (na impressão, o aviso de falha **deve** sair no papel).

## 10. Responsividade

Phone-first; sem rolagem horizontal da página (`overflow-x: clip` no corpo, para
não quebrar `sticky`). Herói e painel lateral viram uma coluna no celular;
métricas refluem 1–2 colunas antes de 4; barras de abas quebram linha. Gutter
lateral vem do `<main>`.

## 11. Texto e idioma

Todo texto visível passa por `t('…')`/`tk('…')` com `en` e `es` nos catálogos
(`docs/44-IDIOMAS.md`); datas e números por `fmtData`/`fmtNumero`/`fmtMoeda`.
Nunca `'pt-BR'` fixo em tela nova.

## 12. Checklist de revisão visual

1. Está em `<V2Page>` e usa `PAGE_TITLE`/`HERO_TITLE`?
2. Usa primitivos V2 (sem cartão/campo/botão/erro escrito à mão)?
3. Carregando, erro e vazio tratados (e o vazio só quando é verdade)?
4. Mobile legível, alvos de 44 px, nada abaixo de 11 px, contraste AA?
5. Conferida no escuro; nenhuma cor arbitrária nem `dark:` para cor?
6. Texto em `t()` com catálogos; ajuda/dicas atualizadas se houver guia (`data-dica`)?
7. Há mais de uma camada de destaque forte no primeiro viewport? Se sim, reduza.

## 13. Regra final

Se uma implementação precisar inventar um padrão fora destes primitivos e
regras, trate como exceção deliberada, escreva o motivo no código e atualize
este documento — não como liberdade default.
