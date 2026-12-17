/**
 * Catálogo de feature flags da plataforma.
 *
 * As flags são guardadas em um único documento do Firestore
 * (`platform_settings/global`, campo `feature_flags`) e podem ser ligadas/
 * desligadas em tempo de execução pelo admin master na página de Métricas.
 *
 * NOTA (2026-10-10): as 33 funcionalidades que estavam LIGADAS em produção
 * foram incorporadas — deixaram de ser flags e vivem em `PERMANENT_FEATURE`,
 * sempre `true`. Restam as flags de `FEATURE_FLAG` abaixo (lista viva em
 * `docs/46-INVENTARIO.md` §8), DESLIGADAS por padrão. A navegação
 * v3 (`nav_v3`, Fase 1 do plano de UX) foi ligada para todos e virou código
 * em 2026-10-11 — o ramo antigo foi apagado, não há mais flag. O documento
 * do Firestore ainda contém as chaves antigas: `normalizeFeatureFlags` as
 * ignora (só lê chaves conhecidas), então nada precisa ser alterado no banco.
 */

import { tk } from './i18n/engine.js';

export const FEATURE_FLAG = Object.freeze({
  /**
   * Integração OFICIAL com o DUPR (`docs/51-DUPR.md`): conta conectada pelo
   * login do DUPR, rating por webhook e selo. Enquanto vale para a pessoa
   * (ver `useDuprMode` — o "público" da política pode limitá-la aos admins),
   * o rating PRÓPRIO da plataforma (ELO "Nacional" e "Nível 2.0–8.0") sai da
   * tela dela: o contrato faz do DUPR o sistema de rating da plataforma. O
   * servidor segue calculando o próprio em silêncio; desligada, volta tudo.
   */
  DUPR_OFFICIAL_SYNC: 'dupr_official_sync',

  /**
   * Dia de jogo — MEXICANO como formato ESCOLHÍVEL.
   *
   * O Mexicano sempre existiu no dia de jogo; a partir da Onda CE ele passa a
   * ser opcional, ligado pelo admin da plataforma. A flag decide só se o
   * formato APARECE para ser escolhido — na criação, na edição do formato e
   * no sorteio de grade, em toda origem (atleta, arena, clube, jogo aberto).
   *
   * O que ela NÃO faz, de propósito: tirar nada de quem já usa. Um dia de
   * jogo gravado como Mexicano continua abrindo, sorteando, lançando placar e
   * publicando como sempre, e o seletor dele mostra o formato que está
   * gravado mesmo com a flag desligada. Nenhum dado é lido de outro jeito,
   * nenhum é regravado. Fonte única das opções: `gameDayFormatChoices`.
   */
  GAMEDAY_MEXICANO: 'gameday_mexicano',

  /**
   * Dia de jogo — REI DA QUADRA como formato ESCOLHÍVEL.
   *
   * Mesma regra do Mexicano, com a própria chave: o admin liga um sem o
   * outro. Desligada, o Rei da Quadra some das listas de escolha daqui para
   * frente; os dias já gravados nele seguem funcionando (a próxima rodada,
   * que sai dos RESULTADOS da anterior, continua sendo gerada normalmente).
   */
  GAMEDAY_KING_OF_COURT: 'gameday_king_of_court',

  /**
   * MERCADO — o marketplace próprio da plataforma (`/mercado`).
   *
   * Vitrine de produtos de pickleball com busca, filtros, carrinho, favoritos,
   * perguntas, ofertas, pedidos com Pix direto ao vendedor e avaliações.
   * Vendem atletas e professores (Minha área → Vender), arenas (inclusive
   * produtos do Mercado da arena, com estoque único) e lojas aprovadas pelo
   * admin. NÃO é o Mercado interno da arena (`arena_*`): usa só coleções
   * `market_*`.
   *
   * Desligada, nada aparece — rota, menu, card do início, seção da Minha
   * área — e nenhuma coleção `market_*` é lida. Ligar e desligar não apaga
   * nada. Ver `src/modules/marketplace/README.md`.
   */
  MARKETPLACE: 'marketplace',

  /**
   * FEDERAÇÕES — a gestão de federação de pickleball (`/federacoes`).
   *
   * Uma federação (estadual, regional ou nacional) abre a sua página, define
   * planos de filiação (mensal ou anual), aprova filiados, recebe por Pix
   * manual, emite a carteirinha digital (com código de verificação pública)
   * e, pelas funcionalidades internas que ela mesma liga (`modules` no
   * documento), chancela torneios, mantém ranking oficial, filia clubes e
   * arenas, dá cursos e aplica a disciplina. A abertura passa pela aprovação
   * do admin da plataforma.
   *
   * Desligada, nada aparece — rotas, menu, seção da Minha área, aba do Painel
   * admin — e a REGRA recusa toda escrita nas coleções `federation_*`
   * (`fedOn()` no `firestore.rules`, como o Mercado). Ligar e desligar não
   * apaga nada. Ver `src/modules/federations/README.md` e `docs/50-FEDERACAO.md`.
   */
  FEDERATIONS: 'federations',

  /**
   * ASSOCIAÇÃO DO CLUBE — o clube como associação (filiação paga ou gratuita).
   *
   * Cada clube liga para si (Gestão do clube → Configurações → Associação) e a
   * abre ao público quando quiser: planos mensais/anuais/gratuitos, pedido de
   * filiação, Pix direto ao clube, carteirinha digital com verificação pública,
   * vantagens e gestão (secretaria, financeiro, cargos).
   *
   * Desligada, nada aparece e a REGRA recusa toda escrita em `club_x`
   * (`cxOn()` no `firestore.rules`); os clubes e membros de hoje seguem como
   * estão. Ver `docs/52-CLUBE-ASSOCIACAO.md`.
   */
  CLUB_ASSOCIATION: 'club_association',

  /**
   * VÁRIOS IDIOMAS — português (padrão), inglês e espanhol.
   *
   * Cada pessoa escolhe o idioma em Configurações (e na tela de entrada); na
   * primeira visita vale o idioma do navegador, se for um dos suportados. O
   * texto em português continua sendo o código: sem catálogo ou sem tradução,
   * aparece em português. Catálogos por módulo, carregados só do idioma
   * escolhido (`src/core/i18n`, plano em docs/44-IDIOMAS.md).
   *
   * A escolha fica no aparelho (`picklerush:idioma`) e é copiada para
   * `users/{uid}.language` (campo opcional), para o aviso e o push saírem no
   * idioma de quem recebe e a escolha seguir a pessoa. Desligada,
   * tudo em português e nenhum seletor aparece — inclusive para quem tinha
   * escolhido outro idioma (a escolha é apagada ao abrir).
   */
  MULTI_LANGUAGE: 'multi_language',

  /**
   * AVISOS POR E-MAIL E CELULAR — os avisos do sino também saem por e-mail
   * (Amazon SES ou Resend), WhatsApp (Cloud API da Meta) e SMS (Twilio ou
   * Zenvia), conforme o que o admin configurou em Painel admin →
   * Comunicações e o que cada pessoa escolheu em Configurações → E-mail e
   * celular. Cada canal tem a sua chave no painel e só envia quando está
   * pronto (domínio verificado, chaves, modelos aprovados). Desligada, nada
   * sai da plataforma e o push segue como sempre. O servidor confere esta
   * flag (`platform_settings/global.feature_flags.external_messaging`).
   * Ver docs/49-AVISOS-POR-EMAIL-E-CELULAR.md.
   */
  EXTERNAL_MESSAGING: 'external_messaging',

  /**
   * CONTROLE DE LINHAS por câmera (`docs/53-CONTROLE-DE-LINHAS.md`).
   *
   * Ligada, quem organiza um dia de jogo (o criador, o gestor da arena, o
   * admin do clube) liga o controle naquele jogo — ou em todos os seus — e
   * abre `/dia-de-jogo/:id/linhas` no aparelho com a câmera: calibra a quadra
   * tocando nos quatro cantos, e o navegador marca o quique (dentro, fora ou
   * revisar) e a falta de pé na cozinha no voleio. Tudo roda no aparelho; o
   * vídeo não é gravado nem enviado. O único dado gravado é o campo opcional
   * `game_days.line_control`. Desligada, nada aparece e o campo é ignorado.
   */
  LINE_CONTROL: 'line_control',

  /**
   * MINHA CARREIRA (`docs/54-CARREIRA-DO-ATLETA.md`): `/carreira` junta numa
   * linha do tempo os torneios e dias de jogo da plataforma e os torneios de
   * FORA que a pessoa registra (resultado declarado, foto, dupla). Coleção
   * `career_events` e pasta `carreira/` do Storage, só do dono. A regra
   * confere a flag ao criar e ao editar — nunca ao apagar (LGPD). O resultado
   * declarado nunca entra em ranking, rating nem XP. Desligada, nada aparece.
   */
  ATHLETE_CAREER: 'athlete_career',

  /**
   * AVATAR (docs/58): o criador `/avatar`, onde a pessoa escolhe as partes
   * do próprio jogador (rosto, cabelo, roupa, raquete, pose) e o servidor
   * pede a imagem a um serviço de IA (callable `avatarAi`, que confere a
   * flag, a chave e os limites). O avatar pode virar a foto do perfil. Grava
   * só no próprio `users` (campo `avatar`) e na própria pasta do Storage;
   * raquetes de marca em `platform_settings/avatar_catalog`. Desligada, o
   * criador some; quem já usa o avatar como foto pode voltar à foto de antes.
   */
  AVATAR_CREATOR: 'avatar_creator',

  /**
   * TORNEIO — "Minha participação" e "Acompanhar" (docs/55): dentro do
   * torneio, a linha do tempo dos jogos da pessoa em TODAS as categorias, em
   * ordem de dia e horário, com fase, quadra, placar e o próximo confronto
   * possível na chave; e a mesma linha do tempo para outros inscritos que
   * ela escolher. Só lê o que o quadro do torneio já mostra (inscrições,
   * categorias e jogos, de leitura pública). Zero coleção, zero índice, zero
   * regra; quem acompanha quem fica no navegador. Desligada, as abas somem.
   */
  TOURNAMENT_PERSONAL_VIEW: 'tournament_personal_view',

  /**
   * TORNEIO — explorador de modalidades (docs/63): na Visão geral do torneio,
   * as modalidades viram uma lista com busca, filtros com contagem (categoria,
   * faixa etária, nível, tipo, dia, situação, valor), agrupar e ordenar, faixa
   * de cor por categoria e o selo "serve para você" pela régua da inscrição.
   * Zero coleção, zero índice, zero regra; filtros no endereço e a escolha de
   * agrupar/ordenar no navegador. Desligada, a tela volta aos cards de antes.
   */
  TOURNAMENT_MODALITY_FINDER: 'tournament_modality_finder',

  /**
   * TORNEIO — padrões de formato por número de inscritos (docs/26 §21): o
   * torneio (aba "Padrões") e a plataforma (Painel admin → Torneios → Formatos
   * padrão) guardam padrões que dizem, faixa a faixa de inscritos, como a
   * modalidade é jogada e o que fazer abaixo do mínimo. Zero coleção, zero
   * índice, zero regra: `tournaments.format_patterns` e
   * `platform_settings/tournament_formats`. Desligada, a aba some.
   */
  TOURNAMENT_FORMAT_PATTERNS: 'tournament_format_patterns',

  /**
   * EXCEÇÕES DE FORMATO (docs/61): quando o número de inscritos não fecha o
   * formato, a organização escolhe uma exceção à regra, que aparece SEMPRE
   * com o aviso "Exceção à regra" e a descrição. Hoje: o Americano com jogo
   * de complemento (7, 10, 11… inscritos). Grava só em
   * `tournament_modalities.stages[].exceptions` e no jogo
   * (`tournament_matches.exception`); zero coleção, zero índice, zero regra.
   * Desligada, a opção some; o que já foi configurado continua valendo.
   */
  FORMAT_EXCEPTIONS: 'format_exceptions',

  /**
   * "Sugerir modalidades" (docs/61 §12): em "Gerir evento" → Jogos, quem
   * organiza diz turnos, quadras, ritmo e o que importa, e o motor
   * (`modules/planner`) devolve até três cenários. Só sugere: nada é gravado.
   * Zero coleção, zero índice, zero regra. Desligada, o botão some.
   */
  FORMAT_PLANNER: 'format_planner',
  /**
   * Sacola e financeiro do torneio (docs/64): o torneio cobra por
   * modalidade (como sempre) ou pelo NÚMERO de inscrições da pessoa
   * (1ª, 2ª, 3ª… com valor próprio, a ordem não importa). O atleta vê a
   * sacola com as inscrições e o total e paga por Pix ou link; a aba
   * Financeiro do torneio é a do evento (pagamentos, comprovante, devolução,
   * tesoureiros, contas). Tudo pela função `eventFinance` (alvo
   * `tournament`) e pelo gatilho `tournamentBagSync`. Desligada, a sacola
   * some e o servidor recusa — nada é apagado.
   */
  TOURNAMENT_BAG: 'tournament_bag',

  /**
   * LISTAS DO TORNEIO (docs/26 §22): a organização escolhe as listas do
   * próprio torneio a partir das listas padrão da plataforma. Hoje: na aba
   * Geral, como a idade é contada nas faixas etárias (na inscrição ou no ano,
   * em 31/12), valendo para todas as modalidades. Grava só
   * `tournaments.age_ref`; zero coleção, zero índice, zero regra. Desligada,
   * a escolha some e o que foi gravado continua valendo.
   */
  TOURNAMENT_LISTS: 'tournament_lists',

  /**
   * LIGAS (`docs/57-LIGAS.md`) — a competição de longa duração: temporada com
   * rodadas no calendário, divisões, classificação acumulada e playoff
   * opcional, nos formatos do DUPR (duplas fixas, flexível, escadas, equipes
   * MiLP). Uma flag por GRUPO de quem cria, para o admin liberar a quem quiser:
   * atletas, clubes, arenas, professores e federações. Com qualquer uma ligada
   * a área Ligas aparece para todos (ver e se inscrever); a flag do grupo
   * decide quem vê o "Criar liga" naquele papel. O admin da plataforma cria
   * sempre. A liga é um `tournaments` com `competition_type: 'league'`: zero
   * coleção, zero regra. Desligadas, nada aparece e os torneios não mudam.
   */
  LEAGUES_ATHLETES: 'leagues_athletes',
  LEAGUES_CLUBS: 'leagues_clubs',
  LEAGUES_ARENAS: 'leagues_arenas',
  LEAGUES_COACHES: 'leagues_coaches',
  LEAGUES_FEDERATIONS: 'leagues_federations',

  /**
   * EVENTOS — descrição formatada (docs/59): o formulário do evento de clube
   * ganha o editor com barra (títulos, negrito, listas, citação, linha,
   * tabela, link) e a página desenha o texto formatado, com segurança
   * (Markdown sem HTML). O texto antigo continua igual (as quebras de linha
   * são preservadas). Zero coleção, zero regra. Desligada, volta a caixa de
   * texto simples e o texto aparece como antes.
   */
  EVENT_RICH_TEXT: 'event_rich_text',
  /**
   * Mural do evento (docs/59 §3): fotos, textos, curtidas e comentários no
   * evento de clube e no dia de jogo, com a moderação de quem organiza. Tudo
   * pela função `eventWall` (as coleções do mural não têm regra). Desligada,
   * a aba e o cartão somem e o servidor recusa — nada é apagado.
   */
  EVENT_WALL: 'event_wall',
  /**
   * Convite por link do evento (docs/59 §4): quem organiza gera um link para o
   * WhatsApp; quem abre entra ou cria a conta, responde "vou / talvez / não
   * vou" e diz se vai jogar nas datas com dia de jogo. Tudo pela função
   * `eventInvite` (a coleção dos links não tem regra). Desligada, o cartão e a
   * página somem e o servidor recusa — nada é apagado.
   */
  EVENT_INVITE_LINKS: 'event_invite_links',
  /**
   * Financeiro do evento (docs/59 §6): cada evento de clube ou dia de jogo
   * liga o seu — categorias com preço (adulto que joga, que não joga,
   * criança), itens extras, Pix com o valor, "Já paguei" com comprovante,
   * pagamentos em dinheiro/cartão/parcial, tesoureiros e o resumo. Tudo pela
   * função `eventFinance` (as coleções não têm regra). Desligada, a aba some
   * e o servidor recusa — nada é apagado.
   */
  EVENT_FINANCE: 'event_finance',
  /**
   * Administradores do evento de clube (docs/59 §8): quem criou o evento (ou
   * administra o clube) nomeia até 10 membros do clube para organizar junto —
   * participantes, datas, vagas, convite, mural e financeiro, e os dias de
   * jogo do evento. Lista em `event_admins` (sem regra), pela função
   * `eventManage`. Desligada, ninguém novo é nomeado e nada é apagado.
   */
  EVENT_ADMINS: 'event_admins',
  /**
   * Operação do evento de clube (docs/59 §9), na área "Gerir evento":
   * presença no dia, aviso para um grupo, lembretes automáticos, tarefas da
   * organização e duplicar o evento. `event_ops` (sem regra), pela função
   * `eventManage` e a varredura `eventReminders`. Desligada, as abas somem,
   * os lembretes param e nada é apagado.
   */
  EVENT_OPERATIONS: 'event_operations',
  /**
   * Jogos do evento de clube (docs/59 §12): a aba "Datas" de "Gerir evento"
   * vira "Jogos", com "Novo jogo" — dias de jogo e as MODALIDADES de um
   * torneio do evento (o torneio da plataforma, criado pela função
   * `eventManage`), a página do evento com os resultados e o telão do
   * evento. Desligada, nada novo é criado e o que já existe segue no ar.
   */
  EVENT_GAMES: 'event_games',
  /**
   * Evento de qualquer pessoa (docs/65 §2): o menu "Eventos" e `/eventos`,
   * onde qualquer conta cria o próprio evento (rascunho → publicar), com
   * página, "Vou", vagas, convites e denúncia. `person_events` e
   * `person_event_people` (sem regra), pela função `eventManage` (`pe_*`).
   * Desligada, ninguém cria evento novo e o que existe segue no ar.
   */
  EVENTS_FOR_ALL: 'events_for_all',

  /**
   * PARCEIROS E CONTRATOS DO EVENTO (docs/65 §5): patrocinadores, apoiadores,
   * fornecedores, prestadores e locações, com parcelas que entram sozinhas
   * nas contas do evento e contrapartidas. `event_partners` (sem regra),
   * pela função `eventManage` (`partner*`). Desligada, a aba some e nada é
   * apagado.
   */
  EVENT_PARTNERS: 'event_partners',

  /**
   * ESPORTES (docs/62): a plataforma recebe outros esportes de raquete além
   * do pickleball — uma conta, um banco, o esporte como informação a mais em
   * quadra, jogo, torneio e ranking. UMA flag por esporte (decisão do dono,
   * 2026-12-15); o pickleball não tem flag. O catálogo é
   * `core/domain/sports.js` (`SPORT_META[id].flag`). Sem esporte gravado =
   * pickleball: nada é migrado. Com todas desligadas, nada muda na tela. A
   * flag tira a opção de ESCOLHER o esporte; o que já foi gravado com ele
   * continua aparecendo e funcionando.
   */
  SPORT_BEACH_TENNIS: 'sport_beach_tennis',
  SPORT_TENNIS: 'sport_tennis',
  SPORT_PADEL: 'sport_padel',
  SPORT_BADMINTON: 'sport_badminton',
  SPORT_TABLE_TENNIS: 'sport_table_tennis',
  SPORT_SQUASH: 'sport_squash',

});
/**
 * Funcionalidades INCORPORADAS (2026-10-10): eram flags, estavam ligadas em
 * produção e viraram permanentes por decisão do dono. Não são lidas do banco,
 * não aparecem no painel admin e valem `true` sempre — as constantes só
 * existem até os `if` que as consultam serem removidos, tela a tela
 * (guarda: `src/core/guards/flagsIncorporadas.test.js`).
 */
export const PERMANENT_FEATURE = Object.freeze({

  /**
   * Exportação de partidas para o DUPR (admin da plataforma): uma seção no
   * painel admin que extrai o histórico de partidas disputadas (torneios +
   * dias de jogo/eventos espelhados no ranking), com filtros por data, torneio,
   * clube, dia de jogo, evento, atleta e tipo, e gera um CSV no formato de
   * upload de clubes do DUPR (27 colunas). Aditivo e somente leitura —
   * desligada, a seção não existe e nada muda.
   */
  DUPR_MATCH_EXPORT: 'dupr_match_export',

  /**
   * Home orientada a ação: a tela inicial ganha um bloco "O que fazer agora"
   * (próximo jogo, convites de dupla pendentes, torneios perto de você) e uma
   * faixa de evolução (streak, XP/nível, próxima conquista e metas). Aditivo —
   * desligada, a home segue exatamente como está.
   */
  ACTION_HOME: 'action_home',

  /**
   * Matchmaking inteligente: em "Encontrar jogadores", ordena e explica a
   * compatibilidade cruzando nível (escala 2.0–8.0), lado da quadra, cidade e
   * interesses em comum. Aditivo — desligada, a lista segue como está.
   */
  SMART_MATCHMAKING: 'smart_matchmaking',

  /**
   * Fluxo pós-jogo enxuto: ao lançar um resultado, o organizador vê um atalho
   * para "jogar de novo" com os mesmos atletas e um link para a evolução do
   * rating. Aditivo — desligada, o lançamento de resultado segue como está.
   */
  POST_GAME_FLOW: 'post_game_flow',

  /**
   * Notificações push (PWA): opt-in do atleta para receber avisos push
   * ("seu jogo é amanhã", "o sorteio saiu", "resultado lançado", "reserva
   * confirmada"), espelhando as notificações in-app. Requer configuração de
   * VAPID/FCM (env VITE_FIREBASE_VAPID_KEY). Aditivo e gracioso — desligada
   * ou sem VAPID, nada é registrado e nada muda.
   */
  PUSH_NOTIFICATIONS: 'push_notifications',

  /** Arena: painel operacional com KPIs semanais (ocupação, receita, mapa de
   * calor de horários, no-show). Aditivo — desligada, o painel segue como está. */
  ARENA_OPS_KPIS: 'arena_ops_kpis',

  /** Arena: checkout unificado reserva + PDV + Pix num fluxo só (Pix manual,
   * sem gateway). Aditivo — desligada, reserva e PDV seguem separados. */
  ARENA_UNIFIED_CHECKOUT: 'arena_unified_checkout',

  /** Arena: preço dinâmico (desconto em horário de baixa, preço de pico).
   * Aditivo — desligada, o preço segue a tabela padrão. */
  ARENA_DYNAMIC_PRICING: 'arena_dynamic_pricing',

  /** Arena: relacionamento com membros (mensalidade/pacotes, campanhas
   * segmentadas, responder avaliações). Aditivo — desligada, some. */
  ARENA_MEMBER_CRM: 'arena_member_crm',

  /** Professor: perfil público que se acha — filtros por nível/preço/local e
   * depoimentos/avaliações. Aditivo — desligada, o diretório segue como está. */
  COACH_PUBLIC_DISCOVERY: 'coach_public_discovery',

  /** Professor: agenda com reserva + pagamento (Pix manual) num fluxo, com
   * política de no-show. Aditivo — desligada, a solicitação de aula segue igual. */
  COACH_BOOKING_PAY: 'coach_booking_pay',

  /** Professor: gestão de alunos ligada à evolução (nível/rating, pacotes,
   * clínicas) no roster. Aditivo — desligada, o roster segue como está. */
  COACH_STUDENT_PROGRESS: 'coach_student_progress',

  /** Professor: nível validado pelo professor alimenta a semente do rating
   * (elo professor↔atleta↔ranking). Aditivo — desligada, a semente segue a
   * lógica atual (rating DUPR informado / nivelamento). */
  COACH_LEVEL_RATING_SEED: 'coach_level_rating_seed',

  /**
   * GAMIFICATION V2 — master flag.
   *
   * Habilita o sistema novo de progressão (tiers com nome, skill trees,
   * XP multi-fonte, caps, missões, achievements V2 com 5 famílias,
   * streak com proteção). É a porta de entrada para todas as features
   * do roadmap `docs/FUTURO/GAMIFICACAO/00-ROADMAP.md`.
   *
   * **Comportamento desligado**: NADA muda. XP/nível/achievements V1
   * continuam funcionando exatamente como antes.
   *
   * **Comportamento ligado**: as rotas `/gamification`, `/conquistas`,
   * `/conquistas/:uid` e `/hall-da-fama` saem do empty state, e o bloco
   * "Sua progressão" aparece no `/perfil`. O cálculo de XP total V2 convive
   * com V1 via `computeXpCompatV1` (mesma numeração).
   *
   * Não há sub-flags: esta é a única chave da gamificação V2.
   *
   * Aditivo. Default OFF.
   */
  GAMIFICATION_V2: 'gamification_v2',

  /**
   * Dia de jogo (Play): RODÍZIO EQUILIBRADO na criação das partidas.
   *
   * Problema que resolve: hoje a próxima partida pega rigidamente os 4
   * primeiros da fila. Como as partidas terminam mais ou menos na ordem em
   * que começaram, a fila se reforma em blocos de 4 e os MESMOS quartetos
   * voltam a jogar juntos rodada após rodada — em 12 jogadores e 2 quadras,
   * medimos apenas 3 quartetos distintos em 41 partidas, um deles repetido
   * 14 vezes.
   *
   * Ligada, a escolha passa a olhar uma janela curta (4 vagas + 4 seguintes)
   * e prefere a combinação que menos repete encontros já ocorridos, pagando
   * um custo por descer na fila. As duplas dentro do quarteto também variam.
   *
   * Garantias: o primeiro elegível da fila entra SEMPRE; ninguém é chamado de
   * fora da janela; duplas fixas continuam juntas; a maior espera entre duas
   * partidas de um jogador cresce no máximo 1 jogo. Se não houver combinação
   * válida, cai de volta no comportamento atual.
   *
   * Aditiva e sem impacto no banco: o histórico é derivado das partidas já
   * carregadas. Desligada, NADA muda. Ver `games/domain/playRotation.js`.
   */
  PLAY_SMART_ROTATION: 'play_smart_rotation',

  /**
   * Dia de jogo (Play) — GRUPOS dentro do Play.
   *
   * Hoje o Play tem uma fila só: quem espera há mais tempo entra, e o nível só
   * entra na conta DEPOIS de escolhidos os quatro. Ligada, quem organiza cria
   * grupos (por nível, por tipo de dupla ou livres), coloca cada pessoa no seu
   * e o sorteio acontece DENTRO de cada grupo — com formação mista ou de mesmo
   * sexo, diferença máxima de nível, quadras próprias e uma política para
   * quando os grupos disputam as quadras (fila, revezamento ou prioridade).
   * O convidado avulso ganha nível e sexo na entrada e cai no grupo certo.
   *
   * Aditiva e sem impacto no banco: só campos OPCIONAIS (`play_groups` no dia,
   * `play_group_id` no participante, `group_id` na partida) — nenhuma coleção,
   * índice ou regra nova. Desligada, os grupos gravados são IGNORADOS e o Play
   * segue uma fila única, exatamente como antes. Ver `docs/39-PLAY-GRUPOS.md`.
   */
  PLAY_GROUPS: 'play_groups',

  /**
   * Dia de jogo — AMERICANO APRIMORADO.
   *
   * Formato novo (`americano_live`) que mescla os dois modelos existentes: a
   * organização quadra a quadra do Play com o sorteio e o placar do Americano.
   * As partidas são sorteadas UMA A UMA, com os participantes disponíveis
   * naquele momento, usando o motor do Americano — então valem as regras de
   * duplas inéditas, adversários inéditos, equilíbrio de participação e de
   * nível. Cada partida grava resultado, alimenta o ranking do dia e pode ir
   * para o ranking/rating da plataforma e para o DUPR.
   *
   * Aditiva: cria um formato NOVO. Nenhum dia de jogo existente muda de
   * comportamento, porque nenhum deles tem esse formato gravado. Desligada, a
   * opção nem aparece na criação.
   */
  GAMEDAY_AMERICANO_LIVE: 'gameday_americano_live',

  /**
   * CENTRAL DE AJUDA — a página `/ajuda`.
   *
   * Um manual completo da plataforma, separado por tipo de usuário (atleta,
   * arena, professor), mais o que é comum a todos (começar, conta e
   * privacidade). Só leitura: nenhuma consulta, nenhuma escrita, nenhuma
   * coleção. O conteúdo é estático, vem do domínio e é carregado sob demanda.
   *
   * Aditiva: uma rota nova e um link na navegação. Desligada, a rota redireciona
   * para a Home e o link não existe — nada muda para ninguém.
   */
  HELP_CENTER: 'help_center',

  /**
   * DIA DE JOGO DA ARENA — a arena cria o seu próprio dia de jogo.
   *
   * A arena marca o dia de jogo no calendário (o que FECHA a data e as quadras
   * escolhidas para reserva), define horário do dia todo ou por quadra, limite
   * de atletas por dia ou por quadra (ou nenhum), e se só a equipe da arena
   * conduz as partidas ou se os inscritos também. O atleta marca presença pela
   * página e pelo calendário da arena.
   *
   * Aditiva por construção: é o MESMO `game_days` que já existe, com campos
   * novos e opcionais (`arena_id`, `arena_slots`, `signup_mode`, `capacity`).
   * Um dia de jogo sem `arena_id` não é tocado por nada disso. Desligada, a
   * aba não aparece na arena, a seção some da página pública e a rota
   * redireciona — nada muda para ninguém.
   */
  ARENA_GAME_DAY: 'arena_game_day',

  /**
   * MÓDULOS ADICIONAIS DA ARENA — a chave-mestra.
   *
   * Liga o mecanismo de três camadas dos módulos extras de arena:
   * (1) o admin da plataforma LIBERA cada módulo às arenas, em
   * Funcionalidades → Módulos de arena; (2) cada arena ATIVA para si o que foi
   * liberado, em Gestão → Configurações → Módulos; (3) atleta, professor e
   * equipe passam a ver a funcionalidade.
   *
   * Esta flag é a chave geral. Desligada, NADA disso existe: a aba do admin
   * não aparece, a aba da arena não aparece, e todo módulo resolve para
   * desligado — mesmo os que já estiverem liberados e ativados no banco.
   * É o botão de pânico, e é por isso que ele mora aqui e não no documento de
   * liberação.
   *
   * A liberação módulo a módulo NÃO é flag: são 45 módulos de produto, com
   * modo de liberação e observação, guardados em
   * `platform_settings/arena_modules`. Ver `docs/24-MODULOS-DE-ARENA/`.
   */
  ARENA_MODULES: 'arena_modules',

  /**
   * INÍCIO PERSONALIZADO — a tela inicial montada para cada pessoa.
   *
   * Junta o que a pessoa DISSE que quer (os interesses do cadastro/perfil) ao
   * que ela FAZ na plataforma (gere arena, dá aula, organiza torneio) e mostra
   * primeiro o que importa para ela: a agenda de todos os compromissos numa
   * linha do tempo, atalhos diretos (a Central da SUA arena, o painel de
   * professor, "criar torneio"…), torneios com inscrição aberta perto dela, o
   * resultado do último torneio, ranking e duplas, dias de jogo com vaga,
   * horários livres da arena de sempre, aulas e clubes.
   *
   * Só leitura: consulta o que as telas de sempre já consultam (com uma
   * leitura nova, de um documento/lista da própria pessoa, para o ranking) e
   * não grava nada. O único ato de escrita é o "Personalizar", que salva os
   * interesses no MESMO campo e pelo MESMO caminho do editor de perfil.
   * Desligada, a tela inicial segue exatamente como está.
   */
  PERSONALIZED_HOME: 'personalized_home',

  /**
   * INÍCIO SOB MEDIDA — cada pessoa escolhe os cards da tela inicial.
   *
   * Vale sobre a tela inicial personalizada (precisa de `personalized_home`).
   * Em vez de a tela decidir sozinha o que mostrar, a pessoa escolhe — em
   * Configurações → Página inicial ou no "Personalizar" do próprio início —
   * quais cards aparecem e em que ordem. O padrão são TRÊS: Dias de jogo,
   * Horários da arena e Ranking; o resto começa desligado e pode ser ligado
   * (o que a pessoa faz na plataforma vira SUGESTÃO no seletor). Avisos com
   * prazo, como a chamada da fila de um jogo aberto, aparecem sempre.
   *
   * Zero banco: a escolha fica no navegador, por usuário
   * (`v2:view:<uid>:inicio:cards`). Desligada, o início segue decidindo
   * sozinho, como antes.
   */
  HOME_CARDS: 'home_cards',

  /**
   * CAMPANHAS E CUPONS DA PLATAFORMA — o admin anuncia para todo mundo.
   *
   * As mesmas ferramentas do marketing da arena (cupons por tipo com arte de
   * tíquete, banners com cinco modelos ou arte enviada, destino de lista
   * fechada, aviso com o público contado antes, pausa e página da campanha),
   * emitidas pela PLATAFORMA, para todos os usuários ou por região/interesse.
   * Coleções próprias (`promo_coupons`, `promo_campaigns`, `promo_settings`),
   * aditivas: nenhuma coleção de arena é tocada. Desligada, a aba do admin
   * não existe e nada aparece para ninguém.
   */
  PLATFORM_MARKETING: 'platform_marketing',

  /**
   * CAMPANHAS E CUPONS DOS PROFESSORES — cada professor anuncia o que é seu.
   *
   * No painel do professor, a seção "Divulgação": cupons (desconto em aula,
   * aula grátis, clínica, brinde…) e campanhas com banner, para todos os
   * usuários ou só para os alunos, com o aviso indo para os alunos. O cupom
   * pode ser informado no pedido de aula e é contado quando o professor
   * confirma. Mesmas coleções aditivas do marketing da plataforma. Desligada,
   * a seção não existe e nada aparece para ninguém.
   */
  COACH_MARKETING: 'coach_marketing',

  /**
   * MODO ESCURO — cada pessoa escolhe a aparência: Claro, Escuro ou
   * Automático (acompanha o sistema do aparelho).
   *
   * A paleta escura é derivada da própria marca (ink, acid, paper) e mora
   * numa fonte única (`src/core/theme/palette.js`); as telas continuam
   * escrevendo as classes de sempre. Impresso é sempre claro, e o telão, o
   * totem e a moldura dos QR codes ficam claros de propósito.
   *
   * Zero banco: a escolha fica no navegador, por usuário
   * (`v2:view:<uid>:aparencia:tema`). Desligada, todo mundo vê o claro de
   * sempre, pixel a pixel — inclusive quem tinha escolhido o escuro (a escolha
   * fica guardada e volta se a flag for religada).
   */
  DARK_MODE: 'dark_mode',

  /**
   * DICAS GUIADAS — as dicas na tela, que cada pessoa liga ou desliga.
   *
   * Um botão "Dicas" no topo de toda tela. Ligadas, pontos pulsando ao lado
   * dos botões dizem aonde cada um leva, e "O que você quer fazer?" abre um
   * GUIA para cada tarefa — criar dia de jogo, reservar quadra, inscrever-se
   * num torneio, configurar as quadras da arena… — com destaque e SETA sobre
   * o botão de verdade, passo a passo, inclusive dentro dos formulários. Os
   * tutoriais das ferramentas ("Como funciona") viram guias na tela e deixam
   * de abrir sozinhos: nada aparece sem a pessoa pedir.
   *
   * Zero banco: a escolha fica no navegador, por usuário
   * (`v2:view:<uid>:dicas:*`). Desligada, o botão não existe e os tutoriais
   * seguem como antes (abrindo na primeira vez).
   */
  GUIDED_TIPS: 'guided_tips',


  /**
   * CADASTRO ESSENCIAL — o que o sorteio e a busca por perto precisam.
   *
   * O assistente de cadastro já exigia nome, nascimento, telefone, gênero,
   * cidade, UF, experiência, lado da quadra e interesses. Faltavam duas coisas
   * que o sorteio usa e que ficavam em branco: a CATEGORIA em que a pessoa
   * joga (masculina/feminina — a das duplas mistas e das categorias dos
   * torneios) e o NÍVEL (ao menos a autoindicação). Ligada, as duas passam a
   * ser obrigatórias, a UF precisa ser uma UF de verdade, e quem já está
   * dentro é chamado a completar SÓ o que falta, na próxima entrada. DUPR
   * (ID e rating) segue opcional, pedido junto do nível.
   *
   * Zero banco: são campos que o perfil já tinha (`competition_gender`,
   * `leveling_level`, `dupr_id`). Desligada, o cadastro segue como está.
   */
  ESSENTIAL_PROFILE: 'essential_profile',
  MY_REGION: 'my_region',

  /**
   * CENTRAL DE NOTIFICAÇÕES — a página `/notificacoes`, com TODOS os avisos
   * da pessoa, os novos e os antigos: agrupados por dia, filtráveis (não
   * lidas, área, busca), marcar como lida ou não lida. O sino passa a mostrar
   * os 20 mais novos e "Ver todas". Desligada, o sino mostra a lista inteira
   * (agora com rolagem) e a página não existe.
   *
   * Zero banco: lê a mesma consulta do sino (`user_id == uid`), e marcar lida
   * ou não lida usa os campos de sempre (`read`, `read_at`).
   */
  NOTIFICATIONS_CENTER: 'notifications_center',

  /**
   * AMERICANO APRIMORADO EM ETAPAS — formato de fase de torneio (inscrição
   * individual): em cada etapa os atletas jogam um Americano em grupos (de 4,
   * por padrão); a cada etapa os grupos são refeitos misturando quem ainda não
   * se encontrou, e a classificação é uma só, somando todas as etapas.
   * Desligada, o formato não é oferecido no editor de fases — modalidades já
   * criadas nele seguem funcionando.
   *
   * Zero banco: a etapa de cada jogo mora no nome do grupo que o jogo sempre
   * teve, e a fase ganha só `etapa_count` dentro de `stages[]`.
   */
  TOURNAMENT_AMERICANO_ETAPAS: 'tournament_americano_etapas',

  /**
   * MINHA ÁREA — o `/perfil` vira a central de cada pessoa: um resumo no
   * topo e seções pelo que ela FAZ (perfil, treino, jogos, agenda, torneios,
   * clubes, aulas, arena, conta). Desligada, o `/perfil` segue como está.
   * Zero banco: só lê o que as telas de hoje já leem. Ver docs/41-MINHA-AREA.md.
   */
  USER_HUB: 'user_hub',

  /**
   * CENTRO DE TREINO — `/treino`: biblioteca de drills e treinos da
   * plataforma, dos professores e da comunidade; criar com o modelo padrão
   * (passo a passo, certo × errado, diagrama de quadra, fotos e vídeos);
   * indicar a outros atletas e — só professor — enviar aos alunos; o treino
   * de hoje, planos, diário e evolução; dúvidas ao professor; e a seção
   * Treino do painel admin (conteúdo, revisão, denúncias, ajustes).
   * Coleções novas `training_*` e a pasta `treino/` do Storage (regras
   * aditivas). Desligada, nada disso aparece. Ver docs/40-CENTRO-DE-TREINO.md.
   */
  TRAINING_CENTER: 'training_center',
  GAME_DEBRIEF: 'game_debrief',
});

/** Mapa { chave: true } das funcionalidades incorporadas. */
export const PERMANENT_FEATURES_ON = Object.freeze(
  Object.fromEntries(Object.values(PERMANENT_FEATURE).map((key) => [key, true])),
);

/**
 * O que a flag de um esporte faz HOJE — o mesmo texto para os seis, reescrito
 * a cada etapa publicada do plano de multi esportes (docs/62 §3 e §7).
 */
const SPORT_FLAG_DESCRIPTION =tk('Libera este esporte na plataforma, além do pickleball. Hoje: quem gere uma arena marca quais quadras recebem o esporte (uma quadra pode receber mais de um), a página da arena mostra os esportes de cada quadra, a lista de arenas ganha o filtro por esporte e a reserva escolhe e guarda o esporte (o calendário, a grade e as reservas da arena filtram por ele). Cada pessoa marca no cadastro e no perfil os esportes que joga e o nível em cada um, que aparecem no perfil público e na lista de atletas; quem joga mais de um escolhe o esporte ativo no topo da tela. O dia de jogo e o convite do Procura-se jogo dizem o esporte, e o "Jogar" filtra por ele; o sorteio do dia equilibra pelo nível que cada pessoa declarou no esporte, e os grupos do Play usam os níveis dele. O jogo aberto da arena diz o esporte e confere a faixa pelo nível dele, e "Encontrar jogadores" lista quem joga o esporte, pelo nível declarado nele. O placar do dia de jogo segue o esporte: games e sets no tênis, no padel e no beach tennis; pontos no badminton, no tênis de mesa e no squash, no formato que quem organiza escolhe. No torneio, cada modalidade diz o seu esporte (o mesmo torneio pode ter modalidades de esportes diferentes) e os jogos dela ficam fora do ranking e do DUPR do pickleball; a categoria da modalidade e o nível de cada inscrito usam os nomes do esporte, e os cabeças do sorteio saem do nível declarado nele; o placar de cada fase segue o esporte (melhor de 3 sets no tênis e no padel, com o 3º em match tie-break no beach tennis; pontos no badminton, no tênis de mesa e no squash), no formato que quem organiza escolhe, e a classificação conta games onde o esporte conta games. O "Sugerir modalidades" planeja no esporte escolhido, com o ritmo de jogo, os níveis e o tipo de jogo (duplas ou simples) dele. DUPR e controle de linhas seguem só no pickleball. A liga pode ser de outro esporte: as divisões vão pelo nível declarado nele, sem equipes nem DUPR, e os jogos ficam fora do ranking do pickleball. Os jogos com placar de torneio, de liga e de dia de jogo publicado do esporte formam o ranking dele, na tela de Ranking. O professor diz os esportes que ensina, e a aula, a clínica e o pacote dizem o esporte; o clube diz os esportes que joga; e a federação é de um esporte, com o ranking oficial só dele. O Mercado filtra os produtos pelo esporte, a campanha e o aviso em massa podem ir a quem joga o esporte, a busca acha pelo nome do esporte, o início mostra o ranking do esporte ativo e o painel do admin conta o que cada esporte já tem. Desligada, o esporte deixa de ser oferecido; o que já foi marcado com ele continua aparecendo.');

/** Metadados de exibição para o painel de flags (admin master). */
export const FEATURE_FLAG_META = Object.freeze({
  [FEATURE_FLAG.SPORT_BEACH_TENNIS]: { label: tk('Esporte — Beach tennis'), description: SPORT_FLAG_DESCRIPTION },
  [FEATURE_FLAG.SPORT_TENNIS]: { label: tk('Esporte — Tênis'), description: SPORT_FLAG_DESCRIPTION },
  [FEATURE_FLAG.SPORT_PADEL]: { label: tk('Esporte — Padel'), description: SPORT_FLAG_DESCRIPTION },
  [FEATURE_FLAG.SPORT_BADMINTON]: { label: tk('Esporte — Badminton'), description: SPORT_FLAG_DESCRIPTION },
  [FEATURE_FLAG.SPORT_TABLE_TENNIS]: { label: tk('Esporte — Tênis de mesa'), description: SPORT_FLAG_DESCRIPTION },
  [FEATURE_FLAG.SPORT_SQUASH]: { label: tk('Esporte — Squash'), description: SPORT_FLAG_DESCRIPTION },
  [FEATURE_FLAG.GAMEDAY_MEXICANO]: {
    label: tk('Dia de jogo — Mexicano'),
    description: tk('Oferece o Mexicano entre os formatos do dia de jogo: na criação, na troca de formato e no sorteio, no atleta, na arena, no clube e no jogo aberto. Desligada, a opção some daqui para frente — os dias já criados como Mexicano continuam funcionando normalmente.'),
  },
  [FEATURE_FLAG.GAMEDAY_KING_OF_COURT]: {
    label: tk('Dia de jogo — Rei da Quadra'),
    description: tk('Oferece o Rei da Quadra entre os formatos do dia de jogo: na criação, na troca de formato e no sorteio, no atleta, na arena, no clube e no jogo aberto. Desligada, a opção some daqui para frente — os dias já criados como Rei da Quadra continuam funcionando normalmente.'),
  },
  [FEATURE_FLAG.MARKETPLACE]: {
    label: tk('Mercado (marketplace)'),
    description: tk('Abre o Mercado em /mercado: anúncios de atletas, professores, arenas e lojas, com busca, filtros, carrinho, favoritos, perguntas, ofertas, pedidos com Pix direto ao vendedor e avaliações. Desligada, o Mercado some de todo lugar e nada é lido; anúncios e pedidos ficam guardados.'),
  },
  [FEATURE_FLAG.FEDERATIONS]: {
    label: tk('Federações'),
    description: tk('Abre a gestão de federação em /federacoes: a federação pede abertura (o admin da plataforma aprova), define planos de filiação mensais ou anuais, aprova filiados, confirma o Pix e emite a carteirinha digital com verificação pública. As funcionalidades internas (torneios chancelados, ranking oficial, clubes e arenas filiados, cursos, disciplina) cada federação liga para si. Desligada, tudo some e a regra recusa toda escrita; nada é apagado.'),
  },
  [FEATURE_FLAG.CLUB_ASSOCIATION]: {
    label: tk('Associação de clubes'),
    description: tk('Deixa o clube virar associação: cada clube liga para si, define planos de filiação gratuitos, mensais ou anuais, recebe o pedido, confirma o Pix e emite a carteirinha digital com verificação pública, além de vantagens, cargos e financeiro. Desligada, tudo some e a regra recusa toda escrita; os clubes e membros de hoje não mudam.'),
  },
  [FEATURE_FLAG.MULTI_LANGUAGE]: {
    label: tk('Vários idiomas (português, inglês, espanhol)'),
    description: tk('Mostra o seletor de idioma (Configurações e tela de entrada) e, na primeira visita, adota o idioma do navegador. O que ainda não foi traduzido aparece em português. Desligada, tudo em português e a escolha antiga é apagada. A escolha fica no aparelho.'),
  },
  [FEATURE_FLAG.EXTERNAL_MESSAGING]: {
    label: tk('Avisos por e-mail e celular'),
    description: tk('Liga o envio dos avisos por e-mail, WhatsApp e SMS e mostra a cada pessoa o cartão "E-mail e celular" em Configurações. Cada canal só envia depois de configurado e testado em Painel admin → Comunicações. Desligada, nada sai da plataforma e o push segue como sempre.'),
  },
  [FEATURE_FLAG.LINE_CONTROL]: {
    label: tk('Controle de linhas por câmera'),
    description: tk('Deixa quem organiza um dia de jogo ligar o controle de linhas naquele jogo ou em todos os seus, inclusive no jogo em andamento: uma câmera (do celular, USB ou de captura) filma a quadra e o navegador marca se a bola quicou dentro ou fora e se houve pé na cozinha no voleio, dizendo "revisar" quando a distância é menor que a precisão. O vídeo fica no aparelho. Desligada, nada aparece.'),
  },
  [FEATURE_FLAG.ATHLETE_CAREER]: {
    label: tk('Carreira (torneios de fora)'),
    description: tk('Abre /carreira: a linha do tempo da pessoa com os torneios e dias de jogo da plataforma e os torneios de fora que ela registra (resultado declarado, foto, dupla), a estante "Fora da plataforma" e a seção Carreira na Minha área. O resultado declarado nunca entra em ranking, rating nem XP. Desligada, a regra recusa criar e editar; quem já tem registros continua abrindo /carreira para apagar e tirar do perfil público.'),
  },
  [FEATURE_FLAG.AVATAR_CREATOR]: {
    label: tk('Avatar do jogador'),
    description: tk('Abre /avatar: cada pessoa escolhe as partes do próprio avatar de pickleball (rosto, cabelo, roupa, raquete e pose) e a imagem é criada por inteligência artificial, com limite por pessoa. O avatar pode virar a foto do perfil, que então aparece no ranking, nos jogos, nos torneios e nos clubes; a foto anterior fica guardada. Antes de ligar, salve a chave do provedor em Painel admin → Avatares → Criador (cada imagem criada é cobrada pelo provedor). Desligada, o criador some; quem já usa o avatar como foto pode voltar à foto de antes.'),
  },
  [FEATURE_FLAG.TOURNAMENT_PERSONAL_VIEW]: {
    label: tk('Torneio — Minha participação e Acompanhar'),
    description: tk('Dentro de cada torneio, quem está inscrito ganha a aba "Minha participação": todos os seus jogos, de todas as categorias, em ordem de dia e horário, com fase, quadra, placar, colocação e o próximo confronto possível na chave. A aba "Acompanhar" mostra o mesmo para outros inscritos escolhidos na lista do torneio. Só usa o que o quadro do torneio já mostra; nada é gravado. Desligada, as duas abas somem.'),
  },
  [FEATURE_FLAG.TOURNAMENT_MODALITY_FINDER]: {
    label: tk('Torneio — achar modalidades'),
    description: tk('Na Visão geral do torneio, as modalidades viram uma lista com busca, filtros, cor por categoria e o selo "serve para você" (a régua da inscrição). Nada é gravado. Desligada, voltam os cards de antes.'),
  },
  [FEATURE_FLAG.TOURNAMENT_FORMAT_PATTERNS]: {
    label: tk('Torneio — padrões de formato'),
    description: tk('Na gestão do torneio aparece a aba "Padrões": quem organiza monta padrões que dizem, para cada faixa de inscritos, como a modalidade é jogada (as mesmas fases da modalidade) e o que fazer abaixo do mínimo (cancelar, juntar com outra ou decidir na hora). A plataforma também tem os seus, em Painel admin → Torneios → Formatos padrão. Desligada, a aba some; nada do que foi salvo é apagado.'),
  },
  [FEATURE_FLAG.FORMAT_PLANNER]: {
    label: tk('Evento — sugerir modalidades'),
    description: tk('Em "Gerir evento" → Jogos aparece "Sugerir modalidades": quem organiza informa os turnos, as quadras, o ritmo de jogo, quem joga em cada turno e o que importa (mais jogos, separar por nível ou categoria, ter campeão…), e a plataforma monta até três cenários com as modalidades, os formatos, as quadras e quantos jogos cada pessoa faz. Só sugere: nada é criado. Desligada, o botão some.'),
  },
  [FEATURE_FLAG.TOURNAMENT_LISTS]: {
    label: tk('Torneio — listas do torneio'),
    description: tk('O torneio ganha a aba Listas: para a faixa etária, o nível, o gênero e o formato, a organização usa o padrão da plataforma ou monta uma lista própria (faixas como Sub-10, Sub-12, 40+, 75+ ou criadas com nome e idade; categorias de nível com nome próprio) e monta até 10 perguntas da inscrição (como o tamanho da camiseta), com as respostas na planilha da aba Inscrições. Na aba Geral escolhe como a idade é contada: na inscrição ou no ano (até 31/12, regra da USA Pickleball); o torneio novo já nasce com a idade no ano. O padrão da plataforma fica em Painel admin → Torneios → Listas padrão. Desligada, a aba e a escolha somem, os seletores voltam às listas de sempre e o que foi gravado nas modalidades continua valendo.'),
  },
  [FEATURE_FLAG.TOURNAMENT_BAG]: {
    label: tk('Torneio — sacola e valor por número de inscrições'),
    description: tk('Cada torneio pode cobrar por modalidade (como sempre) ou pelo número de inscrições da pessoa: 1ª, 2ª, 3ª e as seguintes com valor próprio, sem importar a ordem. O atleta vê a "sacola" com as inscrições, o total e o que falta pagar, e paga por Pix ou por um link de pagamento da organização. A aba Financeiro do torneio tem os pagamentos, o comprovante, a devolução, os tesoureiros e as contas, como no evento. Desligada, a sacola some; nada é apagado e o pagamento por inscrição volta a valer.'),
  },
  [FEATURE_FLAG.FORMAT_EXCEPTIONS]: {
    label: tk('Torneio — exceções de formato'),
    description: tk('Quando o número de inscritos não fecha o formato, a aba de sorteio oferece uma exceção à regra. Hoje: o Americano com jogo de complemento (por exemplo, 7 inscritos): sobra uma dupla, que faz um jogo a mais contra os dois últimos colocados (ou dois sorteados, ou escolhidos), e a organização decide como esse jogo conta na classificação. A exceção aparece sempre com o aviso "Exceção à regra" nos jogos, na classificação, na página pública, no telão e na impressão. Desligada, a opção some; o que já foi configurado continua valendo.'),
  },
  [FEATURE_FLAG.LEAGUES_ATHLETES]: {
    label: tk('Ligas — atletas criam'),
    description: tk('Qualquer atleta pode criar uma liga (temporada com rodadas no calendário, divisões e classificação acumulada). Com qualquer flag de ligas ligada, a área Ligas aparece para todos verem e se inscreverem. Desligada, o atleta não vê "Criar liga"; as ligas já criadas seguem funcionando.'),
  },
  [FEATURE_FLAG.LEAGUES_CLUBS]: {
    label: tk('Ligas — clubes criam'),
    description: tk('Quem administra um clube pode criar ligas em nome do clube, que aparece como organizador. Desligada, a opção some; as ligas já criadas seguem funcionando.'),
  },
  [FEATURE_FLAG.LEAGUES_ARENAS]: {
    label: tk('Ligas — arenas criam'),
    description: tk('Quem gere uma arena pode criar ligas em nome da arena, que aparece como organizadora. Desligada, a opção some; as ligas já criadas seguem funcionando.'),
  },
  [FEATURE_FLAG.LEAGUES_COACHES]: {
    label: tk('Ligas — professores criam'),
    description: tk('Professores com perfil na plataforma podem criar ligas como professor (para os alunos ou abertas). Desligada, a opção some; as ligas já criadas seguem funcionando.'),
  },
  [FEATURE_FLAG.LEAGUES_FEDERATIONS]: {
    label: tk('Ligas — federações criam'),
    description: tk('A equipe de competições de uma federação pode criar ligas em nome da federação. Desligada, a opção some; as ligas já criadas seguem funcionando.'),
  },
  [FEATURE_FLAG.EVENT_RICH_TEXT]: {
    label: tk('Eventos — descrição formatada'),
    description: tk('O formulário do evento do clube ganha um editor com barra de formatação (títulos, negrito, itálico, listas, citação, linha divisória, tabela e link) e a página do evento mostra o texto formatado. O texto que já existe continua igual. Desligada, volta a caixa de texto simples.'),
  },
  [FEATURE_FLAG.EVENT_WALL]: {
    label: tk('Eventos — mural'),
    description: tk('Cada evento de clube e cada dia de jogo ganha um mural com fotos, textos, curtidas e comentários. Quem organiza fixa, apaga, escolhe quem publica e fecha os comentários; três denúncias tiram a publicação do ar até alguém decidir. Desligada, o mural some da tela e nada é apagado.'),
  },
  [FEATURE_FLAG.EVENT_INVITE_LINKS]: {
    label: tk('Eventos — convite por link'),
    description: tk('Quem organiza um evento de clube ou um dia de jogo gera um link para mandar pelo WhatsApp. Quem abre entra ou cria a conta, responde "vou", "talvez" ou "não vou" e, nas datas com dia de jogo, diz se vai jogar — mesmo sem ser do clube. Desligada, o link para de abrir e nada é apagado.'),
  },
  [FEATURE_FLAG.EVENT_FINANCE]: {
    label: tk('Eventos — financeiro'),
    description: tk('Quem organiza um evento de clube ou um dia de jogo pode ligar o financeiro dele: categorias com preço (adulto que joga, que não joga, criança), itens extras como camiseta, Pix com o valor certo, "Já paguei" com comprovante, pagamentos em dinheiro, cartão ou em parte, tesoureiros e o resumo do que entrou e do que falta. Desligada, a aba some e nada é apagado.'),
  },
  [FEATURE_FLAG.EVENT_ADMINS]: {
    label: tk('Eventos — administradores'),
    description: tk('Quem cria um evento de clube (ou administra o clube) escolhe até 10 membros do clube para organizar junto, na área "Gerir evento": participantes, datas, vagas, convite, mural, financeiro e os dias de jogo do evento. Desligada, ninguém novo é nomeado e quem já foi continua.'),
  },
  [FEATURE_FLAG.EVENT_OPERATIONS]: {
    label: tk('Eventos — operação do dia'),
    description: tk('Na área "Gerir evento" de um evento de clube: marcar quem chegou, mandar um aviso só para um grupo (quem confirmou, quem não respondeu, quem não pagou), lembretes automáticos (o evento é amanhã, o prazo de resposta e de pagamento), tarefas da organização e duplicar o evento para a próxima edição. Desligada, isso some, os lembretes param e nada é apagado.'),
  },
  [FEATURE_FLAG.EVENT_GAMES]: {
    label: tk('Eventos — jogos e torneio'),
    description: tk('Na área "Gerir evento" de um evento de clube, a aba "Datas" vira "Jogos": quem organiza cria dias de jogo e modalidades de torneio com os participantes do evento, com inscrições, sorteio, chaves, resultados e ranking de cada modalidade. A página do evento mostra tudo para acompanhar, e o evento ganha um telão. Desligada, nada novo é criado e o que já existe continua no ar.'),
  },
  [FEATURE_FLAG.EVENTS_FOR_ALL]: {
    label: tk('Eventos — qualquer pessoa cria'),
    description: tk('Liga o menu "Eventos": qualquer pessoa cria o próprio evento (sem precisar de clube, arena ou professor), começa em rascunho e publica quando quiser. O evento tem página, "Vou" com vagas, convites, a lista de quem vai e denúncia; quem organiza diz em nome de quem organiza (você, um clube, uma arena…). Desligada, ninguém cria evento novo e o que já existe continua no ar.'),
  },
  [FEATURE_FLAG.EVENT_PARTNERS]: {
    label: tk('Eventos — parceiros e contratos'),
    description: tk('Na área "Gerir evento" (de clube ou de qualquer pessoa), a aba "Parceiros": patrocinadores, apoiadores, mídia, fornecedores, prestadores de serviço e locações, com contato, responsável, situação da conversa, parcelas e contrapartidas. Cada parcela paga entra sozinha nas contas do evento e a que falta aparece como prevista. Desligada, a aba some e nada é apagado.'),
  },
  [FEATURE_FLAG.DUPR_OFFICIAL_SYNC]: {
    label: tk('DUPR oficial (conexão da conta e rating)'),
    description: tk('Liga a integração oficial com o DUPR: cada pessoa conecta a própria conta pelo login do DUPR (Perfil → Editar perfil), o ID, o rating e o selo "Verificada pelo DUPR" passam a vir do DUPR e se atualizam sozinhos, e o ID e o rating digitados à mão saem da tela. Enquanto ligada, o rating próprio da plataforma (ranking Nacional e Nível 2.0–8.0) fica suspenso e o ranking passa a ser o do DUPR. Quem vê depende do "Público" logo abaixo: só os admins (piloto) ou todo mundo. Exige as credenciais de parceiro gravadas no servidor. Desligada, tudo volta a ser como antes.'),
  },
});

/** Valor padrão (todas as flags desligadas). */
export const DEFAULT_FEATURE_FLAGS = Object.freeze({
  ...PERMANENT_FEATURES_ON,
  ...Object.fromEntries(Object.values(FEATURE_FLAG).map((key) => [key, false])),
});

/** Todas as chaves de flag conhecidas (fonte única de verdade para contagens). */
export const ALL_FLAG_KEYS = Object.freeze(Object.values(FEATURE_FLAG));

/**
 * Conta flags de forma consistente em toda a UI: `total` é o número de flags
 * definidas em `FEATURE_FLAG`; `active` são as ligadas dentre elas (ignora
 * chaves órfãs no mapa do Firestore). Use este helper em TODA exibição de
 * "X ativas de Y" para não divergir entre telas.
 * @param {Record<string, boolean>|null|undefined} flags
 * @returns {{ total: number, active: number }}
 */
export function countFlags(flags) {
  const total = ALL_FLAG_KEYS.length;
  const active = ALL_FLAG_KEYS.filter((key) => Boolean(flags?.[key])).length;
  return { total, active };
}

/**
 * Normaliza um mapa de flags vindo do Firestore, garantindo booleanos e
 * partindo de `DEFAULT_FEATURE_FLAGS` (flags ligáveis desligadas, permanentes
 * ligadas). Só lê chaves de `FEATURE_FLAG`; as demais são ignoradas.
 * @param {Record<string, unknown>|null|undefined} raw
 * @returns {Record<string, boolean>}
 */
export function normalizeFeatureFlags(raw) {
  const out = { ...DEFAULT_FEATURE_FLAGS };
  if (raw && typeof raw === 'object') {
    Object.values(FEATURE_FLAG).forEach((key) => {
      if (typeof raw[key] === 'boolean') out[key] = raw[key];
    });
  }
  return out;
}
