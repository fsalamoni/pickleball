/**
 * Rótulo e descrição de cada flag, mostrados só ao admin (Painel admin →
 * Funcionalidades). Mora fora de `featureFlags.js` para não pesar no pacote
 * inicial: só a tela do admin importa este arquivo.
 */

import { tk } from './i18n/engine.js';
import { FEATURE_FLAG } from './featureFlags.js';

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
  [FEATURE_FLAG.TOURNAMENT_REGISTRANTS_VIEW]: {
    label: tk('Torneio — inscritos visíveis ao público'),
    description: tk('Na aba Geral do torneio, a organização escolhe o que quem olha de fora vê dos inscritos de cada modalidade: os nomes dos confirmados (como sempre), os nomes de todos com a situação (aguardando pagamento, confirmada, lista de espera) ou só os números. As vagas ocupadas e livres aparecem sempre, e quem organiza vê todas as inscrições. Depois do sorteio, os nomes aparecem nos jogos de qualquer jeito. Desligada, vale o de sempre: nomes só dos confirmados.'),
  },
  [FEATURE_FLAG.TOURNAMENT_BAG]: {
    label: tk('Torneio — sacola e valor por número de inscrições'),
    description: tk('Cada torneio pode cobrar por modalidade (como sempre) ou pelo número de inscrições da pessoa: 1ª, 2ª, 3ª e as seguintes com valor próprio, sem importar a ordem. O atleta vê a "sacola" com as inscrições, o total e o que falta pagar, e paga por Pix ou por um link de pagamento da organização. A aba Financeiro do torneio tem os pagamentos, o comprovante, a devolução, os tesoureiros e as contas, como no evento. Desligada, a sacola some; nada é apagado e o pagamento por inscrição volta a valer.'),
  },
  [FEATURE_FLAG.PAYMENT_PROOF_CHECK]: {
    label: tk('Pagamentos — robô que confere o comprovante'),
    description: tk('Quando o atleta escolhe o arquivo do comprovante (PDF ou foto), o robô da própria plataforma lê o valor, a data, a chave Pix, o nome de quem recebeu e o código da transação. Se não der para ler, se o valor for diferente do digitado, se a chave for outra ou se o mesmo Pix já foi enviado, o atleta vê o aviso na hora e pode trocar o arquivo ou enviar assim mesmo. A organização vê em cada comprovante o selo "Conferido pelo robô" com o que bateu e o que não bateu. O robô nunca aceita nem recusa e não prova que o comprovante é verdadeiro: quem decide é a organização. Nada sai da plataforma. Vale na sacola do torneio e no financeiro dos eventos. Desligada, nada é lido.'),
  },
  [FEATURE_FLAG.TOURNAMENT_ORG_TOOLS]: {
    label: tk('Torneio — ferramentas de organização'),
    description: tk('O torneio é o próprio evento: ao criar, a pessoa escolhe "Torneio básico" ou "Com ferramentas de organização" (e pode ligar depois, na aba Geral). Com as ferramentas, a gestão do torneio ganha Equipe (funções como diretor, mesa de controle, arbitragem), Tarefas em quadro, Avisos aos inscritos (todos, por modalidade ou quem não pagou) e lembretes, Patrocínio e fornecedores (contratos e parcelas nas contas), Local (arena da plataforma, com pedido de quadras, ou outro lugar) e Premiação e brindes (troféus, medalhas, kits e prêmios). Quem é da equipe e não administra o torneio vê só as próprias tarefas. Desligada, as abas somem; nada é apagado.'),
  },
  [FEATURE_FLAG.TOURNAMENT_REGULATION]: {
    label: tk('Torneio — regulamento'),
    description: tk('A gestão do torneio ganha a aba Regulamento, com um modelo montado de toda a configuração do torneio: modalidades, categorias, valores, formatos e fases, sorteio e cabeças de chave, desempate, modalidades canceladas ou juntadas, exceções, premiação, local e regras do dia. Hoje dá para conferir, copiar o texto e imprimir ou salvar em PDF. Desligada, a aba some; nada é gravado.'),
  },
  [FEATURE_FLAG.TOURNAMENT_STAGE_BUILDER]: {
    label: tk('Torneio — montagem por etapas'),
    description: tk('A modalidade do torneio (e o formato padrão) é montada etapa por etapa: Grupos, Mata-mata (uma rodada por etapa), Americano e mais formatos, em fases com nome. Em cada jogo do mata-mata a organização escolhe de onde vem cada lado (1º do Grupo A, vencedor do jogo 3, cabeça de chave 2…), e "Montar eliminatória completa" liga tudo sozinho. Tudo o que for montado entra no regulamento, jogo a jogo. Desligada, as modalidades novas voltam ao jeito de antes; o que já foi montado continua valendo e editável.'),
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
  [FEATURE_FLAG.EVENT_VENUE]: {
    label: tk('Eventos — local e reserva de quadras'),
    description: tk('Na área "Gerir evento" (de clube ou de qualquer pessoa), a aba "Local": onde vai ser (uma arena da plataforma ou outro lugar), como chegar, as áreas do local (credenciamento, atendimento médico…) e os materiais (o que falta, quem fornece, o custo, o que foi emprestado). O pedido de quadras vai à arena, que confirma ou recusa na Central dela; confirmado, os horários ficam bloqueados no calendário da arena e, com valor e os parceiros ligados, a reserva vira uma locação nas contas do evento. Desligada, a aba some e nada é apagado.'),
  },
  [FEATURE_FLAG.DUPR_OFFICIAL_SYNC]: {
    label: tk('DUPR oficial (conexão da conta e rating)'),
    description: tk('Liga a integração oficial com o DUPR: cada pessoa conecta a própria conta pelo login do DUPR (Perfil → Editar perfil), o ID, o rating e o selo "Verificada pelo DUPR" passam a vir do DUPR e se atualizam sozinhos, e o ID e o rating digitados à mão saem da tela. Enquanto ligada, o rating próprio da plataforma (ranking Nacional e Nível 2.0–8.0) fica suspenso e o ranking passa a ser o do DUPR. Quem vê depende do "Público" logo abaixo: só os admins (piloto) ou todo mundo. Exige as credenciais de parceiro gravadas no servidor. Desligada, tudo volta a ser como antes.'),
  },
});
