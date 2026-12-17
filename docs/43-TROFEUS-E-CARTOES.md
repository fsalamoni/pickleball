# 43 — Troféus e cartões de campeões

> Pedido do dono (2026-10-12): *"quando uma modalidade se encerra, tenha um
> cartão dos medalhistas e campeões, em conjunto e separado, de divulgação,
> com o logo do PickleRush… opção de inserir a foto ou só o nome… dentro de
> Minha área, um espaço para coleção de troféus, com separação entre torneios
> e dia de jogo… divulgável e imprimível, inclusive em PDF… os admins podem
> imprimir e compartilhar… outros atletas podem parabenizar e ganhar pontos
> em gamificação… divulgação do torneio, da plataforma, da arena e dos
> medalhistas."*

**Banco: zero.** Nenhuma coleção, campo, índice, regra ou função nova. Tudo
é DERIVADO do que já está gravado, e o parabéns é o kudo de sempre.

## 1. O que existe

| Onde | O quê |
|---|---|
| Gestão do torneio → Resultados · aba Jogos do atleta · `/p/:id` (público) | **Pódio** de cada categoria ENCERRADA: os três degraus, "Cartão" por degrau, "Cartão do pódio" e **Parabenizar** |
| Minha área → **Troféus** (`/perfil?secao=trofeus`) | A estante da pessoa: Torneios e, para quem tem pódio de liga, **Ligas**; contagem por metal (as duas juntas), cada troféu abre o cartão |
| Perfil público do atleta (`/atletas/:uid`) | A mesma estante, compacta, com **Parabenizar** em cada troféu |
| Carreira → **Conquistas** e a própria estante, aba **Fora da plataforma** (flag `athlete_career`, só na estante da PRÓPRIA pessoa) | Os pódios dos torneios de fora que ela registrou (`careerTrophies`), com o selo **Declarado** e o cartão com o rodapé **"Resultado declarado"** (`event.declared`, também no texto de compartilhar), sem link público. Nunca contam em ranking, rating nem XP — ver `docs/54-CARREIRA-DO-ATLETA.md` |

O cartão (`MedalCard`) é arte da marca: fundo ink com a quadra riscada em
acid, o degrau em Outfit preto, as pessoas com foto (ou as iniciais num anel
do metal), o evento, a data por extenso, quem sediou (nome e logo da arena,
só do Storage do projeto), o logo do PickleRush e o QR para a página pública.
Desde 2026-12-17 (docs/65 §5.5) leva também a faixa **Patrocínio**: até 4
logos — quem apresenta a categoria, quem apresenta o evento e as cotas marcadas
"Logo nos cartões de campeões" (`cardSponsors`, `core/domain/sponsors.js`,
montado em `PodiumBlock`); sem patrocinador com logo, a faixa não aparece.
O texto é em `cqw`: a mesma arte serve à prévia no celular, ao PNG em 3× e à
folha A4.

**Sair com ele**: Compartilhar (Web Share com a imagem → WhatsApp → copiar),
Imagem (PNG 3×, `html-to-image`), **Imprimir / PDF** (`window.print()` com
`@media print` — só o cartão vai para a folha, A4, "Salvar como PDF" do
navegador) e Link. Com as fotos ou só com os nomes é escolha de quem gera.
Quem gera é **qualquer pessoa que vê o pódio**: organização, medalhistas e
torcida — o cartão divulga o torneio, a arena e a plataforma, não só quem
ganhou.

## 2. De onde vem

- **Pódio** — `tournament/domain/podium.js` (`modalityPodium`): fonte única,
  usada também pelo ranking da casa (`houseRanking.js` importa dela), pelo
  histórico do atleta e pelos títulos do perfil. Mata-mata:
  final decide 1º e 2º (só com a final DECIDIDA); 3º lugar pela disputa de 3º
  ou, sem ela, os dois semifinalistas; dupla eliminação pela grande final (o
  jogo de desempate quando a chave dos perdedores vence o primeiro) e pela
  chave dos perdedores; outros formatos pela MESMA tabela que a tela mostra
  (`phaseStandings`, docs/26 §15). **Só
  com a categoria completa** (`isModalityComplete`) — pódio parcial anunciaria
  um campeão que ainda está jogando.
- **Troféus** — `modules/trophies/domain/trophies.js`: de torneio
  (inscrições da pessoa × torneios ENCERRADOS e não arquivados, conferindo a
  CONTA na inscrição). **Só torneio dá troféu**: dia de jogo não é torneio —
  mesmo com ranking do dia, não tem medalha, pódio nem cartão de campeão
  (pedido do dono, 2026-11-05; `TROPHY_KIND` tem `torneio` e `liga`, nunca dia de jogo).
- **Troféus de LIGA** (2026-11-13) — os três primeiros de cada DIVISÃO de uma
  liga ENCERRADA levam troféu, a dupla ou a equipe inteira. O pódio é da
  própria liga, `leagues/domain/leaguePodium.js` (`leagueDivisionPodium`):
  com playoff CONCLUÍDO, campeão e vice são os da final e o 3º é o do jogo de
  3º lugar (sem esse jogo, o melhor da tabela entre os que não chegaram à
  final); playoff começado e não terminado não tem pódio; sem playoff, os três
  primeiros da tabela (`computeLeagueStandings`) entre quem jogou e não saiu;
  na escada, os três do topo (`computeLadder`) depois de uma sessão completa.
  `leagueTrophies(uid, fontes)` confere a CONTA na inscrição; a leitura é
  `listLeaguePodiumSourcesOf` (só ligas encerradas, só as divisões em que a
  pessoa jogou, uma igualdade ou um `in` por consulta — zero índice). Nada é
  gravado: reabrir a liga ou corrigir um placar muda a estante sozinho
  (`useLeagueAction` invalida `['trophies']`). A liga não tem página pública:
  o cartão sai sem link nem QR.
  `groupTrophies` conta por metal e diz o que **ficou de fora** quando
  uma fonte falhou (nunca zero). Serviço em `trophyService.js`
  (`Promise.allSettled`), hooks em `useTrophies.js`.
- **Cartão** — `modules/trophies/domain/medalCard.js` (`buildMedalCard`):
  degrau ou pódio inteiro, frase por colocação (estável pelo evento), texto de
  compartilhamento, nome do arquivo. Modo `temporada` (`buildSeasonCard`,
  `MedalCardDialog` com `season`): a retrospectiva da Carreira —
  torneios, medalhas (só de torneio) e a parceria do ano, sem link; com torneio
  de fora na conta, o rodapé diz "Inclui resultado declarado"
  (`docs/54-CARREIRA-DO-ATLETA.md` §4.7). Zero banco, como os outros.

**Outro esporte** (docs/62 §5M): o troféu, o pódio e o cartão de uma
categoria (ou liga) de outro esporte levam o esporte na frente do nome
("Tênis · Simples"), por `withSportLabel` (`trophies/domain/trophies.js`).
Pickleball fica como sempre. Nada é gravado: o esporte vem da modalidade ou
da liga.

## 3. Parabenizar = kudo

`CongratulateButton` dá um kudo `positive` (escopo `tournament` ou
`universal`) a cada medalhista com conta, com `contextId = trofeu:…`
(`trophyContextId`). É a MESMA máquina dos kudos: XP para quem dá, missões,
antifarm, limite diário. Quem recebe ganha o aviso no sino (tipo
`gamification`, link para a estante). Para si mesmo o botão não aparece;
deslogado vira "Entre para parabenizar"; "já parabenizei" fica no navegador
por pessoa e conquista.

Desde o PR 7 da carreira, o pódio de um torneio de FORA que a pessoa escolheu
mostrar no perfil público (bloco "Carreira", `CareerPublicBlock`) também tem o
botão, com `contextId = trofeu:ext:{evento}:{categoria}:{colocação}`
(`showcaseTrophyContextId`) e escopo `universal` — o mesmo kudo, nenhuma conta
de pontos nova. O resultado declarado continua sem pontuar
(`docs/54-CARREIRA-DO-ATLETA.md` §4.13).

## 4. O que saiu

`CertificateButton`/`CertificateDialog` (o certificado em que qualquer um
digitava um nome de campeão). O cartão só nasce do pódio REAL.
"Pickleholics" nos textos de compartilhamento virou "PickleRush".

### Estante e a Carreira (2026-11-11)

- O pódio de fora ligado a um torneio da plataforma ("É este") só é mostrado
  com os torneios da pessoa carregados; sem eles fica de fora e a estante diz
  que não deu para conferir (antes aparecia como Declarado e duplicado).
- No perfil de outra pessoa, "Ver todos os N" abre a lista ali mesmo.
- Parabéns de pódio de fora (`trofeu:ext:…`) leva a `/carreira?aba=conquistas`.

## 5. O que não pode regredir

1. Pódio nunca de categoria incompleta.
2. O elemento capturado pelo `toPng` leva `tema-claro` (guarda `modoEscuro`).
3. Logo da arena no cartão só com `isAllowedImageUrl`.
4. Foto de outro domínio que derruba a captura ⇒ o cartão sai sem fotos, e
   a pessoa é avisada (nunca "falhou" sem imagem nenhuma).
5. Fonte de troféus que falhou é dita; a estante não afirma vazio (torneios e
   ligas falham cada um sozinho: `faltou` diz qual).
6. Liga só tem troféu ENCERRADA, e quem saiu (`withdrawn`) não sobe ao pódio.
   O parabéns do troféu de liga é um kudo de escopo `universal` com
   `contextId` `trofeu:liga:{liga}:{divisão}:{posição}` (a lista de escopos
   do kudo não tem "liga"; o formato do id é gravado — não renomeie).
