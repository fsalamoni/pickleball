# 63 — Torneio: achar a modalidade certa (explorador)

> Flag `tournament_modality_finder` (default OFF, ligável pelo admin em
> Painel admin → Funcionalidades → Torneios). Pedido do dono em 2026-12-16:
> em torneio grande, os cards lado a lado não deixam achar as modalidades em
> que a pessoa se enquadra, nem as que servem para alguém que ela quer indicar.
> Plano completo (fora do repositório): `/mnt/project-files/torneios/plano-modalidades-visibilidade.md`.

## 1. O que existe hoje (PR 1)

Na **Visão geral** do torneio (`V2OverviewBlock` → `ModalityFinder`), com a
flag ligada, a seção "Escolha onde jogar ou o que acompanhar" vira um
explorador:

| Peça | O que faz |
|---|---|
| **Suas modalidades** | Faixa no topo com as modalidades em que a pessoa está inscrita (atalho para o cartão). |
| **Busca** | Por nome e pelos nomes dos filtros ("mista 50+", "iniciante"); sem acento e sem caixa; cada palavra precisa aparecer. |
| **Todas / Para você** | Só com perfil carregado. "Para você" esconde o que a inscrição recusaria. |
| **Chips de categoria** | Masculino, Feminino, Misto, Aberto, com ícone e contagem — o filtro mais usado fica à vista. |
| **Filtros** (diálogo) | Categoria, faixa etária, nível, simples/duplas/equipes, esporte, dia, situação (minhas, com vaga, lotada) e valor; contagem por opção; botão "Mostrar N modalidades". |
| **Filtros aplicados** | Um chip com × por opção ligada e "Limpar tudo". |
| **Agrupar / Ordenar** | Agrupar por categoria (padrão), dia, faixa etária, nível ou sem grupos; ordenar pela ordem da organização (padrão), nome, mais vagas, data de jogo ou menor valor. |
| **Linha da modalidade** | Faixa de cor e ícone da categoria, nome, faixa etária · nível · tipo · dia, selo "serve para você", vagas e valor. |
| **Detalhe** | Tocar abre o **mesmo** `ModalityCard` da Visão geral num diálogo (inscrição, lista de espera, convite de dupla, Pix, check-in), com os motivos do selo acima. |

Com **menos de 6 modalidades** só aparecem a busca e "Todas / Para você": filtro
e agrupamento atrapalham mais do que ajudam numa lista curta.

Cores por categoria (constante `CATEGORIA_VISUAL` em `ModalityFinder.jsx`):
masculino roxo + ♂, feminino âmbar + ♀, misto verde-limão + ⚥, aberto cinza +
pessoas. A cor nunca é o único sinal: a categoria vem escrita na linha.

## 1a. Jogos, Ranking, topo e página pública (PR 2)

Com a flag ligada e **6 modalidades ou mais** (`FINDER_MIN_MODALITIES`):

- **Abas Jogos e Ranking** (também a aba Resultados da gestão) e a **página
  pública `/p/:id`** mostram o explorador (`ModalitiesBrowse` →
  `ModalityPicker` → `ModalityFinder` com `onSelect`). Tocar numa modalidade a
  **escolhe**: só ela é desenhada, já aberta, e só ela consulta jogos, ranking e
  inscritos. Antes cada modalidade montada fazia as suas consultas (na página
  pública, três por modalidade ao abrir o link). "Todas as modalidades" volta à
  lista. As vagas e "Suas modalidades" saem de UMA consulta das inscrições do
  torneio (`finderStatsFrom`, a mesma conta da Visão geral).
- A escolha mora no endereço, `?modalidade=<id>` (contrato de link), e a troca
  de aba leva o endereço junto (`goTab` em `V2Tournament`): escolhida em Jogos,
  continua escolhida em Ranking. Id que não existe mais cai na lista.
- **Topo da página**: a fileira de etiquetas das modalidades vira um botão
  "N modalidades · Ver e filtrar", que leva à Visão geral.
- Menos de 6 modalidades, ou flag desligada: tudo empilhado, como sempre.

## 2. As regras (fonte única)

Tudo o que a lista decide mora em `src/modules/tournament/domain/modalityFinder.js`
(teste ao lado); a tela só desenha.

- **Filtros só oferecem o que existe** no torneio (valores das modalidades),
  nunca uma lista fixa. Filtro em que todas as modalidades têm o mesmo valor não
  aparece (a não ser que esteja ligado, para dar para desligar).
- **"E" entre filtros, "OU" dentro do mesmo filtro.** A contagem de cada opção
  considera a busca, o "para você" e os OUTROS filtros, nunca o dela; opção que
  daria zero aparece apagada, não some.
- **"Serve para você" usa a régua da inscrição** (`evaluatePlayerEligibility`):
  `fits` (serve), `warn` (serve, com aviso de nível — o nível nunca barra),
  `blocked` (idade ou categoria recusam) e `unknown` (falta data de nascimento
  ou categoria no perfil). "Para você" esconde só `blocked`. A lista nunca diz
  "serve" para algo que a inscrição vai recusar.
- **Faixa etária** pelo resolvedor de `domain/tournamentLists.js`
  (`ageCategoryOf`), o mesmo que a frente das listas do torneio vai estender
  com faixas próprias — o explorador as recebe sem mudar.
- **Nível** pela chave `esporte:nível` (o id de nível é do esporte) e o nome por
  `modalityLevelLabel`; com mais de um esporte no torneio o esporte vem no nome
  e os grupos começam pelo esporte.
- **Situação** sai dos números da própria tela (inscrições já carregadas).
  Inscrições que falharam ⇒ sem números: a lista não afirma "com vaga" nem
  "lotada" (docs/27). Modalidades que falharam ⇒ `V2ErrorState` com "Tentar de
  novo" no lugar da lista (antes dizia "o admin ainda não cadastrou").

## 3. Endereço e preferências (zero banco)

- Busca, filtros e "para você" ficam no endereço:
  `?q=…&modalidade=<id>&categoria=female,mixed&idade=50plus&nivel=pickleball:beginner&tipo=doubles&esporte=…&dia=2027-01-10&situacao=vaga&valor=gratuita&para=eu`.
  Os nomes dos parâmetros são **contrato de link** (indicar a alguém = mandar o
  link). Os outros parâmetros da página são preservados.
- Agrupar e ordenar ficam no navegador, por pessoa:
  `v2:view:<uid>:torneio:modalidades` (`{"group":…,"sort":…}`).
- Nenhuma coleção, índice, regra ou campo novo.

## 4. Ajuda

Artigo `achar-modalidades-torneio` na Central de Ajuda (atrás da flag). Âncoras
de dica: `torneio-modalidades-explorador`, `torneio-modalidades-para-voce`,
`torneio-modalidades-filtros`.

## 5. Próximas partes (ainda NÃO existem)

- PR 3: "Para outra pessoa" (escolher um atleta pelo `PersonPicker` e ver o que
  serve para ele pelo espelho público), "para mim e minha dupla" e botão de
  compartilhar o link filtrado.
