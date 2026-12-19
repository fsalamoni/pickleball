/**
 * CENTRAL DE AJUDA — conteúdo puro, sem I/O e sem React.
 *
 * O manual da plataforma, dividido por TIPO DE USUÁRIO. A divisão não é
 * cosmética: quem administra uma arena e quem só joga têm perguntas
 * completamente diferentes, e um único texto corrido faria cada um garimpar o
 * que interessa no meio do que não interessa.
 *
 *   · Começar aqui   — vale para todo mundo, é a porta de entrada
 *   · Atleta         — jogar, competir, evoluir, conviver
 *   · Arena          — abrir, configurar, receber reservas, vender, medir
 *   · Professor      — perfil, agenda, alunos, pacotes, clínicas
 *   · Conta e dados  — privacidade, notificações, documentos, sair
 *
 * ## Por que conteúdo é DADO, e não JSX
 *
 *  1. conteúdo muda muito mais que interface — quem for corrigir um texto não
 *     precisa entender React;
 *  2. dá para TESTAR: que todo artigo tem título e corpo, que os ids não se
 *     repetem, que todo link interno aponta para uma rota que existe;
 *  3. dá para BUSCAR sem depender da tela;
 *  4. os ids são endereço: `/ajuda?s=atleta&a=inscrever-torneio` abre direto
 *     no artigo. Renomear um id quebra links que já circulam.
 *
 * ## Blocos
 *
 * Cada artigo é uma lista de blocos tipados, em vez de HTML solto:
 *
 *   { type: 'p',     text }            parágrafo
 *   { type: 'steps', items: [...] }    passo a passo numerado
 *   { type: 'list',  items: [...] }    lista de itens
 *   { type: 'tip',   text }            dica
 *   { type: 'warn',  text }            atenção — o que costuma dar errado
 *   { type: 'link',  to, label }       atalho para a tela de que se está falando
 *
 * Assim a tela desenha cada tipo do seu jeito, e o conteúdo nunca carrega
 * marcação — nada de `<b>` perdido num texto que um dia vira outra coisa.
 *
 * ## Artigo de funcionalidade atrás de flag
 *
 * `flags: ['chave']` no artigo: ele só aparece na central quando QUALQUER uma
 * dessas flags está ligada (`helpCatalog`). Assim o texto nasce junto com a
 * funcionalidade e aparece sozinho no dia em que o admin a liga — sem mandar
 * ninguém, antes disso, para uma porta que não abre.
 *
 * ## "Mostre na tela" (dicas guiadas)
 *
 * `guias: ['id']` no artigo: com a flag `guided_tips`, o fim do artigo ganha
 * um botão que começa o GUIA daquele assunto na tela de verdade (`guias.js`) —
 * ler e depois fazer, sem procurar o botão sozinho. Só aparecem os guias
 * visíveis para a pessoa (flags e papel); há teste conferindo que cada id
 * existe no catálogo de guias.
 *
 * ## O que NÃO vai aqui
 *
 * Regra de negócio. Este texto descreve o que a plataforma faz; quem decide o
 * que ela faz é o domínio de cada módulo. E, como todo manual, ele só vale
 * enquanto for verdade: **mexeu numa tela, passe por aqui.**
 */

import { t, tk } from '@/core/i18n';
import { SPORT_FLAGS } from '@/core/domain/sports';

/** Ids das seções. São endereço — ver o cabeçalho. */
export const HELP_SECTION = Object.freeze({
  START: 'comecar',
  ATHLETE: 'atleta',
  ARENA: 'arena',
  COACH: 'professor',
  ACCOUNT: 'conta',
});

/* ---------------------------------------------------------- atalhos de bloco */

const p = (text) => ({ type: 'p', text });
const steps = (...items) => ({ type: 'steps', items });
const list = (...items) => ({ type: 'list', items });
const tip = (text) => ({ type: 'tip', text });
const warn = (text) => ({ type: 'warn', text });
const link = (to, label) => ({ type: 'link', to, label });

/* =========================================================== COMEÇAR AQUI == */

const COMECAR = {
  id: HELP_SECTION.START,
  label: tk('Começar aqui'),
  tagline: tk('Vale para todo mundo — cinco minutos e você se vira sozinho.'),
  audience: tk('Todos'),
  articles: [
    {
      id: 'o-que-e',
      title: tk('O que é o PickleRush'),
      summary: tk('Para que serve a plataforma e o que dá para fazer nela.'),
      keywords: ['início', 'plataforma', 'visão geral', 'começar'],
      guias: ['conhecer-a-plataforma'],
      blocks: [
        p(tk('O PickleRush reúne, num lugar só, o que o pickleball amador brasileiro faz espalhado: organizar torneios, marcar o jogo de sábado, encontrar com quem jogar, achar quadra, achar professor, e acompanhar a própria evolução.')),
        p(tk('Você usa a plataforma em um ou mais papéis ao mesmo tempo. A maioria das pessoas começa como ATLETA. Quem tem quadra também vira ARENA. Quem dá aula também vira PROFESSOR. Não é preciso escolher: os papéis convivem na mesma conta.')),
        list(
          tk('ATLETA — jogar, se inscrever em torneios, entrar em dias de jogo, ver ranking e evolução.'),
          tk('ARENA — publicar suas quadras, receber reservas, vender no balcão, medir o movimento.'),
          tk('PROFESSOR — ter perfil público, agenda de aulas, alunos, pacotes e clínicas.'),
        ),
        tip(tk('Esta central é dividida por esses papéis. Vá direto para a parte que é a sua — e volte aqui quando assumir outro.')),
      ],
    },
    {
      id: 'primeiros-passos',
      title: tk('Primeiros passos: conta e perfil'),
      summary: tk('O que preencher logo no começo, e por quê.'),
      keywords: ['conta', 'cadastro', 'perfil', 'criar conta', 'entrar'],
      guias: ['completar-perfil'],
      blocks: [
        p(tk('Crie a conta e preencha o perfil. Não é burocracia: quase tudo na plataforma usa esses dados para funcionar bem.')),
        steps(
          tk('Informe nome de exibição, cidade e estado — é como as outras pessoas te encontram.'),
          tk('Diga o seu NÍVEL (ou faça o nivelamento). É o que faz os sorteios montarem jogos equilibrados.'),
          tk('Diga a CATEGORIA em que você joga (masculina ou feminina). É o que monta as duplas mistas do dia de jogo e as categorias dos torneios.'),
          tk('Se você tem rating DUPR, informe: ele entra como ponto de partida do seu rating na plataforma.'),
          tk('Escolha os seus interesses — eles orientam o que a plataforma te sugere.'),
          tk('Decida o que fica público. Contato só aparece se você quiser (veja "Privacidade").'),
        ),
        link('/perfil/editar', tk('Abrir e completar meu perfil')),
        tip(tk('Perfil incompleto é a causa número um de "ninguém me chama para jogar": sem cidade e sem nível, você não aparece nas buscas certas.')),
      ],
    },
    {
      id: 'navegar',
      title: tk('Como a plataforma é organizada'),
      summary: tk('O menu, os hubs e onde cada coisa mora.'),
      keywords: ['menu', 'navegação', 'hub', 'onde fica', 'barra lateral', 'personalizar o menu', 'esconder', 'minha arena', 'painel do professor'],
      guias: ['conhecer-a-plataforma', 'personalizar-menu'],
      blocks: [
        p(tk('O menu lateral tem HUBS (temas). Ao entrar num hub, aparece uma segunda barra com as páginas daquele tema. É sempre dois níveis — nada fica escondido num terceiro.')),
        list(
          tk('Início — seu ponto de partida, com o que pede ação agora.'),
          tk('Jogar — dia de jogo, vagas e pessoas do seu nível.'),
          tk('Competir — torneios, circuitos e rankings.'),
          tk('Arenas — reservar quadra e as suas reservas.'),
          tk('Comunidade — atletas, clubes, novidades e mensagens.'),
          tk('Aulas — professores e as aulas que você faz.'),
          tk('Minha área — tudo o que é seu, inclusive o que você gere: a sua arena, o painel do professor e as configurações.'),
        ),
        p(tk('O MENU É SEU. Em Configurações → Menu você começa por um padrão — ATLETA (o de cima), ARENA (a Central da sua arena logo depois do Início) ou PROFESSOR (o painel do professor logo depois do Início) — e depois liga, desliga e ordena cada item. Quem gere arena ou dá aula já começa no padrão do seu papel. Início e Minha área ficam sempre.')),
        p(tk('O que sai do menu continua ao alcance: pela Minha área (seções Arenas e Professor) e pela busca do topo, que procura em toda a plataforma — atletas, torneios, arenas, clubes e todas as telas.')),
        tip(tk('O menu lateral recolhe, se você quiser mais espaço na tela. Tanto o recolher quanto a escolha dos itens ficam guardados neste aparelho, na sua conta.')),
        link('/configuracoes', tk('Personalizar o meu menu')),
      ],
    },
    {
      id: 'minha-area',
      title: tk('Minha área: tudo o que é seu, num lugar só'),
      summary: tk('O que precisa de você agora e as seções do seu perfil.'),
      keywords: [
        'minha área', 'perfil', 'meu perfil', 'precisa de você', 'pendências', 'central',
        'meus dados', 'minhas coisas', 'gerencio', 'resumo',
      ],
      guias: ['minha-area'],
      blocks: [
        p(tk('O Perfil virou a MINHA ÁREA: a sua central na plataforma. No topo, o seu cartão (foto, nível, cidade) e "Editar perfil".')),
        p(tk('Logo abaixo, a faixa PRECISA DE VOCÊ junta o que espera uma resposta sua — cada linha leva ao lugar que resolve. Sem nada pendente, ela não aparece. Se uma parte não carregou, a faixa diz qual, em vez de afirmar que está tudo em dia.')),
        list(
          tk('VOCÊ — resumo, perfil, jogo (rating e desempenho), agenda, torneios, clubes e conta. Com o Treino ligado, também o treino.'),
          tk('GERENCIO — aparece só para quem dá aula, gere uma arena ou administra a plataforma: é a porta da Central da arena, do Painel do professor e do Painel admin. Quem prefere esses acessos no menu lateral liga em Configurações → Menu.'),
        ),
        p(tk('Uma seção só carrega quando você a abre — a Minha área abre rápido mesmo para quem tem muita coisa.')),
        link('/perfil', tk('Abrir a Minha área')),
      ],
    },
    {
      id: 'avatar',
      flags: ['avatar_creator'],
      title: tk('Seu avatar: um jogador de pickleball com a sua cara'),
      summary: tk('Escolha rosto, cabelo, roupa, raquete e pose: o avatar sai pronto e pode virar a sua foto do perfil.'),
      keywords: ['avatar', 'boneco', 'personagem', 'foto do perfil', 'inteligência artificial', 'ia', 'raquete', 'patrocinado', 'marca', 'limite'],
      blocks: [
        p(tk('O AVATAR é o seu jogador de pickleball em desenho 3D, no estilo dos avatares do celular: você escolhe a pessoa, o cabelo, a roupa, os acessórios, a raquete, a pose e o fundo, e a imagem é criada na hora por inteligência artificial. Leva cerca de meio minuto.')),
        steps(
          tk('Abra a Minha área e toque em "Criar avatar".'),
          tk('Escolha por assunto: Pessoa, Cabelo, Roupa, Acessórios, Raquete, Pose e Fundo. "Surpreenda-me" sorteia a roupa, a pose e o fundo sem gastar criação.'),
          tk('Toque em "Criar avatar" e espere a imagem aparecer.'),
          tk('Gostou? Toque em "Salvar avatar". Com "Usar como foto do perfil" ligado, ele passa a ser a sua foto no ranking, nos jogos, nos torneios e nos clubes.'),
        ),
        list(
          tk('A SUA FOTO NÃO SE PERDE — a foto de antes fica guardada, e "Voltar para a minha foto" a devolve quando você quiser.'),
          tk('RAQUETES DE MARCA — na aba Raquete podem aparecer raquetes de marcas parceiras, sempre com o selo "Patrocinado". Usar é escolha sua, e tocar nela de novo devolve a sua raquete.'),
          tk('MESMO ROSTO, OUTRA ROUPA — depois do primeiro avatar aparece "Manter o rosto e mudar o resto": a pessoa continua a mesma e mudam a roupa, os acessórios, a raquete, a pose e o fundo.'),
          tk('LIMITE DE CRIAÇÕES — cada imagem conta: há um número de criações por dia e por mês, e a tela mostra quantas restam. Se você criou e saiu sem salvar, a tela oferece ver o último avatar de novo.'),
          tk('SUA PRIVACIDADE — a imagem nasce só das opções que você tocou. Nenhuma foto, nome ou dado seu é enviado ao serviço que cria a imagem.'),
        ),
        tip(tk('Cada criação é um desenho novo: o resultado pode variar um pouco das escolhas. Se não ficou como queria, ajuste e crie de novo.')),
        link('/avatar', tk('Abrir o meu avatar')),
      ],
    },
    {
      id: 'dicas',
      title: tk('Dicas: a plataforma mostra na tela, quando você pedir'),
      summary: tk('Guias que apontam o botão de verdade, e pontos que explicam cada tela.'),
      keywords: ['dicas', 'dica', 'guia', 'tutorial', 'seta', 'como faço', 'ajuda na tela', 'passo a passo', 'como funciona'],
      guias: ['conhecer-a-plataforma'],
      blocks: [
        p(tk('O botão DICAS, no topo de toda tela (a lâmpada), abre o painel das dicas. Nada aparece sozinho: as dicas surgem quando você pede — nunca no meio do que você está fazendo.')),
        steps(
          tk('Toque em "Dicas" e escreva o que você quer fazer ("reservar quadra", "criar torneio") — ou escolha um guia da lista, separada por assunto. Em "Nesta tela" ficam os guias do lugar onde você está.'),
          tk('O guia leva você até a tela certa, escurece o resto e aponta com uma SETA o botão em que tocar.'),
          tk('Faça o que o passo pede — tocar no botão, abrir o formulário — e o guia avança sozinho. "Voltar", "Próximo" e o X ficam no cartão; o Esc também sai.'),
        ),
        p(tk('Ligando "Dicas na tela", aparecem PONTOS pulsando ao lado dos botões de cada tela. Tocar num ponto explica aonde aquele botão leva e, quando há, oferece "Me mostre como". "Entendi" marca o ponto como visto: ele para de pulsar.')),
        tip(tk('O botão "Como funciona" das ferramentas (torneio, dia de jogo) também vira um guia na tela. E, no fim dos artigos desta central, "Mostre na tela" começa o guia daquele assunto.')),
        p(tk('A escolha é da sua conta e fica guardada neste aparelho — num tablet compartilhado, ninguém herda as dicas do outro. Para desligar, ligar de novo ou mostrar outra vez os pontos já vistos: Configurações, cartão "Dicas".')),
        link('/configuracoes', tk('Ajustar as dicas')),
      ],
    },
    {
      id: 'inicio-sob-medida',
      title: tk('A sua tela inicial: você escolhe os cards'),
      summary: tk('Ligue, desligue e ponha na ordem o que aparece no seu início.'),
      keywords: ['início', 'tela inicial', 'home', 'personalizar', 'cards', 'cartões', 'ordem', 'esconder', 'mostrar', 'página inicial', 'enxuto', 'poluído', 'cheio'],
      guias: ['escolher-cards-do-inicio'],
      blocks: [
        p(tk('A tela inicial mostra os CARDS que você escolher, na ordem que você quiser. De começo vêm três: DIAS DE JOGO, HORÁRIOS DA ARENA e RANKING. Qualquer um deles pode sair, e os outros podem entrar.')),
        steps(
          tk('Toque em "Personalizar", no topo da tela inicial — ou vá em Configurações, no cartão "Página inicial".'),
          tk('Ligue ou desligue cada card no interruptor. O que você liga entra no fim da lista.'),
          tk('Use as setas para subir ou descer um card. A tela muda na hora — não há o que salvar.'),
        ),
        p(tk('Para acrescentar há, entre outros: Sua agenda, Atalhos, Torneios, Seu último torneio, Aulas e professores, Seus clubes e Comunidade — e, para quem gere arena, dá aula ou organiza torneio, o card de cada uma dessas frentes. Sua evolução aparece quando essa funcionalidade está ligada na plataforma. As PROMOÇÕES E DESTAQUES da sua região não são card: aparecem para todo mundo, acima dos cards, sempre que houver algo para mostrar — e somem quando não há.')),
        tip(tk('Em "Sugeridos para você" ficam os cards do que você FAZ na plataforma (a sua arena, as suas aulas, os torneios que organiza) e do que marcou nos interesses do perfil, com o motivo e um toque em "Adicionar". É sugestão: a tela não volta a se encher sozinha.')),
        p(tk('O que tem PRAZO aparece sempre, fora dos cards — como a chamada da fila de um jogo aberto, que vence em 1 hora. Dá até para deixar o início só com o resumo do dia: desligue tudo. "Restaurar o padrão" volta aos três de começo.')),
        tip(tk('A escolha é da SUA conta e fica guardada neste aparelho: num tablet compartilhado, cada pessoa vê o próprio início. Em outro aparelho, escolha de novo. Card escondido não carrega nada — o início fica mais leve.')),
        warn(tk('Como sempre, o início nunca mostra coisa vencida, e uma parte que não carregar diz que não carregou, com "Tentar de novo" — ela não afirma que você não tem nada.')),
        link('/configuracoes', tk('Escolher os cards do meu início')),
      ],
    },
    {
      id: 'nivelamento',
      title: tk('Nível, rating e ranking: o que é cada coisa'),
      summary: tk('Três conceitos que parecem o mesmo e não são.'),
      keywords: ['nível', 'rating', 'ranking', 'dupr', 'elo', 'nivelamento'],
      guias: ['completar-perfil', 'entender-ranking'],
      blocks: [
        p(tk('São três coisas diferentes, e confundi-las gera muita dúvida:')),
        list(
          tk('NÍVEL — o que você declara (ou valida no nivelamento): iniciante, intermediário, avançado… Serve para montar jogos equilibrados.'),
          tk('RATING — um número que se move com os seus resultados. A plataforma tem dois: o ELO (ranking nacional) e um na escala 2.0–8.0, no estilo DUPR.'),
          tk('RANKING — a sua posição comparada à das outras pessoas, calculada a partir do rating.'),
        ),
        p(tk('Para SORTEAR jogos equilibrados, a plataforma usa uma régua única (2.0–8.0), alimentada nesta ordem: DUPR informado → rating da plataforma → ELO → nível declarado. Você não precisa fazer nada: ela usa a melhor informação que tiver sobre você.')),
        link('/nivelamento', tk('Fazer o nivelamento')),
        link('/ranking', tk('Ver o ranking')),
        tip(tk('Sem nenhuma dessas informações, o sorteio ainda funciona — só não consegue equilibrar. Vale preencher.')),
      ],
    },
    {
      // Só aparece com pelo menos um esporte além do pickleball liberado (docs/62 §5B).
      id: 'esportes-que-jogo',
      flags: [...SPORT_FLAGS],
      title: tk('Esportes que você joga e o nível em cada um'),
      summary: tk('Marque os seus esportes, diga a sua categoria e escolha o esporte ativo.'),
      keywords: ['esporte', 'esportes', 'beach tennis', 'tênis', 'tênis de mesa', 'categoria', 'classe', 'nível', 'esporte ativo', 'perfil'],
      blocks: [
        p(tk('A plataforma recebe outros esportes de raquete além do pickleball. Você diz quais joga, e em cada um informa o nível com o nome que o esporte usa: categoria no beach tennis e no padel, classe no tênis, no badminton e no squash, e a letra do rating no tênis de mesa.')),
        steps(
          tk('Abra "Editar perfil" e procure o cartão "Esportes que você joga".'),
          tk('Marque todos os esportes que você joga.'),
          tk('Em cada esporte que não é pickleball, escolha a categoria ou classe em que você joga hoje.'),
          tk('Toque em "Salvar esportes".'),
        ),
        p(tk('Os esportes e os níveis aparecem no seu perfil público, na Minha área e na lista de atletas, que ganha um filtro por esporte. No pickleball o nível continua sendo o de sempre: o nivelamento, o rating e o DUPR.')),
        p(tk('Quem joga mais de um esporte ganha o seletor ESPORTE ATIVO no topo da tela (no celular, dentro do menu). As listas que têm filtro de esporte, como a de arenas e a de atletas, abrem no esporte escolhido. Dá para ver todos a qualquer momento pelo filtro da lista.')),
        link('/perfil/editar', tk('Abrir e completar meu perfil')),
        tip(tk('O nível dos outros esportes é declarado por você: use a classificação do seu clube, do seu professor ou da federação. Ele não muda sozinho com os resultados.')),
        p(tk('O dia de jogo, o convite do Procura-se jogo, o torneio e a liga dizem o esporte, e a tela de Ranking tem o ranking de cada esporte, com os jogos de torneio, de liga e de dia de jogo publicado. No perfil e em "Meu desempenho", o bloco "Outros esportes" mostra a sua posição e os seus jogos em cada um, e o card Ranking do início segue o esporte ativo.')),
        p(tk('Professores, clubes e anúncios do Mercado também dizem os esportes, e as listas deles têm o filtro por esporte, que abre no seu esporte ativo.')),
      ],
    },
    {
      id: 'aprender-o-esporte',
      title: tk('Aprender o esporte'),
      summary: tk('Regras, nivelamento, história e conduta.'),
      keywords: ['regras', 'aprender', 'história', 'conduta', 'fair play', 'nivelamento'],
      blocks: [
        p(tk('O menu Pickleball reúne o conteúdo sobre o esporte em si — útil para quem está começando e para quem vai arbitrar ou organizar.')),
        list(
          tk('REGRAS — as regras do jogo, em português.'),
          tk('NIVELAMENTO — como os níveis funcionam e como descobrir o seu.'),
          tk('HISTÓRIA DO ESPORTE — de onde veio o pickleball.'),
          tk('CONDUTA E FAIR PLAY — o combinado de convivência da plataforma.'),
        ),
        link('/regras', tk('Ver as regras')),
        link('/nivelamento', tk('Entender o nivelamento')),
        link('/conduta', tk('Conduta e fair play')),
      ],
    },
    {
      id: 'buscar',
      title: tk('Achar qualquer coisa na plataforma'),
      summary: tk('A busca do topo, e o que ela alcança.'),
      keywords: ['busca', 'procurar', 'encontrar', 'pesquisa'],
      blocks: [
        p(tk('A busca no topo da tela procura em toda a plataforma de uma vez: atletas, torneios, arenas e clubes. É o caminho mais curto quando você sabe o nome do que procura.')),
        link('/buscar', tk('Abrir a busca')),
        tip(tk('Procurando uma FUNCIONALIDADE, e não um nome? Use a busca desta central de ajuda — ela procura no corpo dos textos, não só nos títulos.')),
      ],
    },
    {
      id: 'instalar-o-app',
      title: tk('Instalar o PickleRush no celular'),
      summary: tk('O app na tela inicial, sem loja de aplicativos.'),
      keywords: ['instalar', 'app', 'aplicativo', 'baixar', 'tela inicial', 'ícone', 'android', 'iphone', 'pwa'],
      blocks: [
        p(tk('O PickleRush se instala direto do navegador, sem App Store nem Play Store. Instalado, ele abre em tela cheia, como um aplicativo, e fica com o ícone na tela inicial.')),
        steps(
          tk('ANDROID — no Chrome, toque em "Instalar" na faixa "Instale o PickleRush" ou, no menu ⋮ do navegador, em "Instalar app" (ou "Adicionar à tela inicial").'),
          tk('IPHONE E IPAD — no Safari (ou no Chrome, a partir do iOS 16.4), toque em Compartilhar e em "Adicionar à Tela de Início", e confirme em "Adicionar".'),
          tk('COMPUTADOR — no Chrome ou no Edge, clique no ícone de instalar na barra de endereço.'),
        ),
        p(tk('O ícone sai na versão clara ou escura do logo, conforme o tema do celular na hora de instalar. Ele não troca sozinho depois: para ter a outra versão, remova o app e instale de novo com o celular no outro tema.')),
        list(
          tk('As notificações push no iPhone e no iPad só funcionam com o PickleRush adicionado à Tela de Início.'),
          tk('Dentro do navegador de outro aplicativo (Instagram, WhatsApp) não dá para instalar: abra o link no Chrome ou no Safari.'),
          tk('Tocou em "Agora não" na faixa? Ela volta depois de 30 dias; o menu do navegador instala a qualquer hora.'),
        ),
      ],
    },
  ],
};

/* ================================================================ ATLETA == */

const ATLETA = {
  id: HELP_SECTION.ATHLETE,
  label: tk('Atleta'),
  tagline: tk('Jogar, competir, evoluir e conviver.'),
  audience: tk('Quem joga'),
  articles: [
    {
      id: 'achar-jogo',
      title: tk('Achar com quem e onde jogar'),
      summary: tk('Quatro caminhos diferentes para sair do sofá.'),
      keywords: ['jogar', 'parceiro', 'procura-se jogo', 'encontrar jogadores', 'quadra', 'jogo aberto', 'participar', 'entrar', 'sair', 'clube', 'dia de jogo'],
      guias: ['encontrar-jogo', 'encontrar-jogadores'],
      blocks: [
        p(tk('A plataforma tem quatro caminhos, e eles servem a situações diferentes:')),
        list(
          tk('ENCONTRAR JOGADORES — para achar gente do seu nível, perto de você. Bom quando você quer montar um jogo do zero.'),
          tk('PROCURA-SE JOGO — mural de convites abertos. Alguém já marcou algo e está chamando; você pede para entrar.'),
          tk('JOGOS ABERTOS NAS ARENAS — horário com vaga que uma arena publicou. Você entra direto, sem convite e sem precisar de dupla. Aparecem em "Procura-se jogo" e na página da arena.'),
          tk('DIA DE JOGO — o evento organizado (treino de sábado, open play do clube, o dia que a arena marca no calendário). Você entra como participante.'),
        ),
        p(tk('Tocar em "Jogar" abre o DIA DE JOGO: os seus dias e, logo abaixo, "Com vaga para você". Ao lado ficam Procura-se jogo e Encontrar jogadores.')),
        p(tk('Os dias de jogo dos próximos dias aparecem no "Jogar" do início, em "Procura-se jogo" e no Dia de jogo: os públicos (dos atletas e das arenas) e os dos CLUBES de que você é membro — esses são privados do clube, e só quem é do clube os vê. Cada um tem o botão de entrar ali mesmo: "Participar" (no dia da arena, "Marcar presença"; quando a arena inscreve por quadra, "Escolher a quadra"). O que você já marcou fica com "Você vai" e o botão de sair. O que já passou não aparece.')),
        p(tk('No início só aparece o que você pode entrar: o jogo aberto fora da sua faixa de nível fica em "Procura-se jogo", com o motivo escrito.')),
        link('/dia-de-jogo', tk('Ver os dias com vaga para você')),
        link('/procura-jogo', tk('Ver jogos com vaga e convites')),
        link('/encontrar-jogadores', tk('Encontrar jogadores')),
        link('/arenas', tk('Procurar uma quadra')),
        tip(tk('Quer jogar hoje? Toque em "Jogar": os dias com vaga estão logo ali, com o botão de entrar.')),
      ],
    },
    {
      id: 'minha-regiao',
      title: tk('Ver o que acontece perto de você (Minha região)'),
      summary: tk('A sua cidade e um raio, o estado, outro lugar ou todo lugar.'),
      keywords: ['região', 'regiao', 'cidade', 'perto', 'distância', 'distancia', 'raio', 'km', 'localização', 'viajar', 'outro estado', 'todo lugar'],
      blocks: [
        p(tk('Dias de jogo, torneios, arenas, professores, clubes e promoções aparecem a partir da SUA região. O padrão é a cidade do seu perfil e as cidades a até 50 km.')),
        steps(
          tk('Toque no botão com o alfinete (ex.: "Porto Alegre + 50 km") em qualquer uma dessas telas — ou vá em Configurações → Minha região.'),
          tk('Escolha: só a sua cidade, a cidade e as vizinhas (10, 25, 50, 100 ou 200 km), o estado inteiro, outro lugar ou todo lugar.'),
          tk('Pronto: muda na hora, em toda a plataforma.'),
        ),
        list(
          tk('OUTRO LUGAR — vai viajar? Digite a cidade (ou só escolha o estado). Também dá para usar a localização do aparelho: ela serve só para achar a cidade mais próxima, não é enviada nem guardada.'),
          tk('TODO LUGAR — sem filtro, inclusive outros estados e países. O que está mais perto continua aparecendo primeiro.'),
          tk('O QUE FICA DE FORA não some: cada tela diz quantos são ("3 em outras regiões") e deixa ver também, só naquela tela.'),
          tk('BUSCAR PELO NOME (uma arena, um clube) procura em todo lugar — quem digita o nome quer achar onde ela estiver.'),
        ),
        link('/configuracoes#minha-regiao', tk('Escolher a minha região')),
        tip(tk('A distância é medida entre as CIDADES. Sem cidade no perfil, a plataforma mostra tudo e pede a cidade — informe no seu perfil.')),
      ],
    },
    {
      id: 'gamificacao-jornada',
      title: tk('Gamificação: o que é e onde fica cada coisa'),
      summary: tk('XP, missões, conquistas, temporada, avaliações e recompensas — tudo medido pelo que você joga de verdade, sem cobrança.'),
      keywords: ['gamificação', 'gamificacao', 'xp', 'nível', 'nivel', 'missão', 'missao', 'conquista', 'hall da fama', 'temporada', 'desafio', 'recompensa', 'duelo', 'mentoria', 'avaliação', 'carta', 'reputação', 'revisão', 'como funciona', 'jornada'],
      guias: ['gamificacao-entender'],
      blocks: [
        p(tk('A gamificação transforma o que você já faz — jogar, disputar torneios, avaliar parceiros — em XP, nível e conquistas. Nada aqui é cobrança: ninguém perde pontos por ficar uma semana sem jogar, e nada se compra com XP.')),
        p(tk('A tela "Gamificação" tem cinco seções. Cada uma começa com um cartão "Como funciona" curto, e cada conceito tem um "?" ao lado do nome que explica em uma frase.')),
        list(
          tk('JORNADA — o seu tier, o nível, a sequência de semanas, os primeiros passos, a revisão da semana e as conquistas em destaque.'),
          tk('MISSÕES — metas curtas por dia, semana e mês, cumpridas só de jogar.'),
          tk('COMPETIR — a temporada do mês, o duelo da semana e os desafios abertos.'),
          tk('SOCIAL — avaliações de jogos, cartas aos companheiros, reputação, e os vínculos (rivais, crews e mentorias).'),
          tk('RECOMPENSAS — benefícios que a plataforma, arenas, professores e clubes oferecem a quem cumpre um critério.'),
        ),
        link('/gamification', tk('Abrir a Gamificação')),
        link('/gamification/como-funciona', tk('O guia completo, com busca')),
        link('/conquistas', tk('Minhas conquistas')),
        link('/hall-da-fama', tk('Hall da Fama e temporada')),
        link('/gamification/configuracoes', tk('Preferências e privacidade')),
        tip(tk('Cada parte pode estar desligada pela plataforma. Se uma seção não aparece para você, é porque ela ainda não foi ativada — o seu XP e as suas conquistas continuam valendo.')),
        tip(tk('Jogos combinados entre as mesmas pessoas para inflar números são marcados para revisão da plataforma — nunca punidos automaticamente.')),
      ],
    },
    {
      id: 'gamificacao-xp',
      title: tk('XP, nível e tier: como a conta é feita'),
      summary: tk('De onde vem o seu XP, o que é nível, o que é tier e por que ele não é moeda.'),
      keywords: ['xp', 'nível', 'nivel', 'tier', 'pontos', 'calouro', 'imortal', 'de onde vem', 'bônus', 'conta'],
      guias: ['gamificacao-entender'],
      blocks: [
        p(tk('O XP não é um contador que você clica: ele é recalculado do zero a partir da sua atividade real. Por isso não dá para "ganhar de mentirinha" — e, se um resultado for corrigido, o seu XP acompanha.')),
        list(
          tk('JOGOS E TORNEIOS — cada jogo disputado e cada vitória somam; disputar um torneio soma, e o pódio e o título somam mais.'),
          tk('CONQUISTAS — muitas dão um bônus de XP, uma vez só.'),
          tk('MISSÕES e PRIMEIROS PASSOS — o bônus de quem cumpre todas as de um período, e o roteiro de quem chegou agora.'),
          tk('PRÊMIOS DA PLATAFORMA — temporada, duelo e desafios. Quem concede é o servidor; o seu aparelho não consegue escrevê-los.'),
        ),
        p(tk('NÍVEL é o degrau dentro da sua faixa: cada nível pede um pouco mais de XP que o anterior, e a barra do hub mostra quanto falta. TIER é a faixa da jornada, do Calouro ao Imortal — é identidade, não prêmio.')),
        warn(tk('O XP não é moeda: não se gasta nem se compra nada com ele. Ele mede a sua trajetória, e é por isso que pedir uma recompensa nunca diminui o seu XP.')),
        warn(tk('Não confunda o nível da gamificação com o seu NÍVEL DE JOGO (2.0–8.0): aquele mede a sua habilidade e vem do nivelamento e dos resultados; o da gamificação mede a sua participação.')),
        tip(tk('No hub, "De onde vem o meu XP" mostra a conta parcela por parcela. Não existe XP escondido.')),
        link('/gamification', tk('Ver o meu XP')),
        link('/gamification/como-funciona', tk('Os valores exatos, no guia')),
      ],
    },
    {
      id: 'gamificacao-missoes',
      title: tk('Missões e primeiros passos'),
      summary: tk('Metas por dia, semana e mês — e o roteiro de quem acabou de chegar.'),
      keywords: ['missão', 'missao', 'missões', 'diária', 'semanal', 'mensal', 'bônus', 'primeiros passos', 'roteiro', 'onboarding', 'resgatar'],
      guias: ['gamificacao-missoes'],
      blocks: [
        p(tk('As missões são metas pequenas, medidas pelo que você joga: jogos, torneios, avaliações, reservas. Não existe botão de "marcar como feita" — o progresso anda sozinho.')),
        steps(
          tk('Abra a Gamificação e toque em "Missões".'),
          tk('Escolha o período: hoje, esta semana ou este mês.'),
          tk('Cumpriu todas as do período? Toque em "Resgatar +XP" para receber o bônus.'),
        ),
        list(
          tk('O DIA vira à meia-noite (horário de Brasília), a SEMANA na segunda-feira e o MÊS no dia 1º.'),
          tk('Missão não cumprida simplesmente expira. Não há punição nem dívida.'),
          tk('O sorteio mistura os tipos e não sorteia missão de um recurso que esteja desligado.'),
        ),
        p(tk('Já os PRIMEIROS PASSOS são um roteiro curto para quem chegou agora — nível, foto, cadastro, ranking, atletas, clube, torneio e convite. A plataforma detecta sozinha o que você já fez. O roteiro some quando você conclui ou dispensa, e dá para trazê-lo de volta em Preferências.')),
        link('/gamification', tk('Ver as minhas missões')),
        link('/gamification/configuracoes', tk('Preferências (mostrar os primeiros passos de novo)')),
      ],
    },
    {
      id: 'gamificacao-sequencia',
      title: tk('Sequência, folga automática e férias'),
      summary: tk('Semanas seguidas jogando: como se conta, o que perdoa uma semana parada e como pausar de propósito.'),
      keywords: ['sequência', 'sequencia', 'streak', 'semanas', 'folga', 'férias', 'ferias', 'pausa', 'recorde', 'em risco', 'quebrou', 'viagem'],
      guias: ['gamificacao-sequencia'],
      blocks: [
        p(tk('A sequência conta as semanas seguidas em que você jogou pelo menos uma vez — torneio, dia de jogo ou partida com resultado registrado. A semana vai de segunda a domingo, no horário de Brasília.')),
        list(
          tk('A SEMANA DE AGORA ainda está aberta: se você não jogou nela, nada se perde até domingo à meia-noite. Ela aparece como "em risco", não como quebrada.'),
          tk('FOLGA AUTOMÁTICA — uma semana sem jogar por mês não quebra a sequência. Duas seguidas, ou duas no mesmo mês, quebram. Você não faz nada: é uma regra, não um saldo.'),
          tk('FÉRIAS — vai viajar, se machucar ou descansar? Avise no cartão da sequência: até 4 semanas por vez não contam nem quebram, e só dá para tirar outras 90 dias depois.'),
          tk('Semanas de folga e de férias não somam: "8 semanas" são oito semanas em que você realmente jogou.'),
          tk('RECORDE — fica guardado. As conquistas de sequência usam o recorde; a tela e as recompensas usam a sequência de agora.'),
        ),
        steps(
          tk('Abra a Gamificação → Jornada e ache o cartão "Sequência".'),
          tk('Toque em "Avisar férias" e confirme em "Começar férias".'),
          tk('Voltou antes? Toque em "Encerrar férias" no mesmo cartão.'),
        ),
        warn(tk('Quem para por muito tempo, sem férias, volta a zero — mas o recorde fica. Voltar a jogar já começa uma sequência nova.')),
        link('/gamification', tk('Ver a minha sequência')),
      ],
    },
    {
      id: 'gamificacao-competir',
      title: tk('Temporada, Hall da Fama, duelo e desafios'),
      summary: tk('As quatro formas de competir na gamificação e como cada uma é decidida.'),
      keywords: ['temporada', 'hall da fama', 'duelo', 'desafio', 'ranking', 'placar', 'competir', 'prêmio', 'estado', 'posição', 'evento'],
      guias: ['gamificacao-competir', 'gamificacao-hall'],
      blocks: [
        list(
          tk('TEMPORADA — cada mês é uma temporada, disputada com o XP ganho NO mês: quem chegou agora também disputa. No fim do mês o servidor concede prêmios em XP pela colocação e pela participação.'),
          tk('HALL DA FAMA — o placar público dos maiores XP de todos os tempos, com filtro por estado. Há um tier mínimo para aparecer.'),
          tk('DUELO DA SEMANA — toda segunda-feira o servidor emparelha você com alguém de nível parecido. Vence quem somar mais vitórias até domingo. Recusar é um toque e não tem penalidade.'),
          tk('DESAFIOS — competições com começo, fim e placar, criadas pela plataforma, por arenas, professores e clubes. Entrar é opcional; quem mede é o servidor.'),
        ),
        steps(
          tk('Abra a Gamificação e toque em "Competir".'),
          tk('Veja o banner da temporada, o seu duelo e os desafios abertos — com o que cada um mede, o prazo e o prêmio.'),
          tk('Para o placar completo, abra o Hall da Fama.'),
        ),
        warn(tk('Aparecer para os outros, com nome e foto, depende da sua escolha em Preferências. Escondido, você continua ranqueando e recebendo os prêmios — só ninguém vê.')),
        tip(tk('Enquanto um sinal grave de integridade está aberto, a conta fica fora do placar PÚBLICO até a equipe olhar — mas continua com a posição, o XP e os prêmios.')),
        link('/gamification', tk('Competir')),
        link('/hall-da-fama', tk('Hall da Fama e temporada')),
      ],
    },
    {
      id: 'gamificacao-social',
      title: tk('Avaliações, cartas, reputação e vínculos'),
      summary: tk('Reconhecer quem jogou com você — com anonimato, controle de quem recebe e saída em um toque.'),
      keywords: ['avaliação', 'avaliacao', 'avaliar', 'carta', 'reputação', 'reputacao', 'elogio', 'estrelas', 'kudos', 'rival', 'crew', 'mentoria', 'mentor', 'vínculos', 'vinculos', 'denunciar'],
      guias: ['gamificacao-social', 'gamificacao-vinculos'],
      blocks: [
        list(
          tk('AVALIAÇÃO — depois do jogo, estrelas e elogios (sem texto livre). Quem recebe vê só a média e os elogios mais citados, nunca quem deu qual nota.'),
          tk('REPUTAÇÃO — a média que você recebeu; só fica pública depois de avaliações suficientes, para uma nota ruim isolada não definir ninguém.'),
          tk('CARTA AO COMPANHEIRO — uma frase de gratidão ao parceiro de dupla. Anônima por padrão; quem recebe pode apagar ou denunciar.'),
          tk('RIVAIS — de quem você mais enfrenta, com o placar entre vocês.'),
          tk('CREWS — a sua turma fixa de dupla ou de quadra. Dá para sair quando quiser.'),
          tk('MENTORIAS — um mentor acompanha aprendizes. O convite precisa ser ACEITO pela outra pessoa; enquanto isso, nada acontece.'),
        ),
        steps(
          tk('Abra a Gamificação e toque em "Social".'),
          tk('Em "Avalie seus jogos", escolha o jogo e dê a nota.'),
          tk('Para rivais, crews e mentorias, abra "Vínculos".'),
        ),
        warn(tk('Só avalia quem jogou aquela partida, uma vez por pessoa. Trocas de nota por vingança ou favor são marcadas para a equipe revisar — nunca punidas automaticamente.')),
        tip(tk('Não quer receber avaliações ou cartas? Desligue em Preferências. Cada um tem o seu interruptor, sem explicação.')),
        link('/gamification', tk('Abrir a seção Social')),
        link('/vinculos', tk('Rivais, crews e mentorias')),
      ],
    },
    {
      id: 'gamificacao-recompensas',
      title: tk('Recompensas: como pedir e receber'),
      summary: tk('Benefícios reais liberados por marcos — não se compram com XP.'),
      keywords: ['recompensa', 'recompensas', 'prêmio', 'brinde', 'benefício', 'código', 'resgatar', 'elegível', 'critério'],
      guias: ['gamificacao-recompensas'],
      blocks: [
        p(tk('Uma recompensa é uma porta que se abre quando você cruza um marco: ser de um tier, ter uma conquista, estar entre os melhores da temporada, manter uma sequência ou ter jogado um número de partidas. O XP mostra a sua trajetória; ele não é moeda, então nada é "comprado".')),
        steps(
          tk('Abra a Gamificação e toque em "Recompensas".'),
          tk('Cada recompensa mostra, critério por critério, o que você já cumpre e o que falta.'),
          tk('Elegível? Toque em "Pedir esta recompensa" e guarde o seu código.'),
          tk('Apresente o código a quem oferece (arena, professor, clube ou a plataforma). Ele confere e marca como usada.'),
        ),
        warn(tk('Nada é entregue sozinho: quem oferece confere e libera. A conferência usa os dados públicos de progressão da pessoa, nunca dados pessoais.')),
        link('/gamification', tk('Ver as recompensas')),
      ],
    },
    {
      id: 'gamificacao-privacidade',
      title: tk('Privacidade na gamificação'),
      summary: tk('O que os outros veem de você e como mudar — a regra vale no servidor, não só na tela.'),
      keywords: ['privacidade', 'placar', 'hall', 'perfil', 'esconder', 'aparecer', 'ocultar', 'preferências', 'avisos', 'título', 'lgpd'],
      guias: ['gamificacao-privacidade'],
      blocks: [
        p(tk('Você decide o que os outros veem. Cada interruptor responde na hora e vale no servidor: a temporada e o Hall já nascem sem quem pediu para ficar de fora.')),
        list(
          tk('APARECER NO PLACAR PÚBLICO — nome e foto na temporada e no Hall da Fama. Desligado, você continua ranqueando e recebendo os prêmios, mas ninguém vê.'),
          tk('MOSTRAR TIER E CONQUISTAS NO PERFIL — desligado, a página de conquistas públicas fica indisponível para quem abrir o seu perfil.'),
          tk('DUELOS, AVALIAÇÕES E CARTAS — cada um tem o seu interruptor.'),
          tk('AVISOS — resumo da semana, duelo e resultado de desafios: o que você desligar, não chega.'),
          tk('COMO APARECE PARA MIM — as comemorações dos marcos e o título ao lado do seu nome (o tier ou uma conquista que você escolher).'),
        ),
        link('/gamification/configuracoes', tk('Abrir as preferências')),
        tip(tk('Há também um tier mínimo para aparecer no placar público, definido pela plataforma. Abaixo dele, você ranqueia e recebe prêmios, mas não aparece.')),
      ],
    },
    {
      id: 'gamificacao-clube',
      title: tk('Engajamento do seu clube (gamificação)'),
      summary: tk('Para quem administra um clube: atividade, metas, desafios e recompensas para os membros.'),
      keywords: ['clube', 'atividade', 'engajamento', 'membros', 'desafio', 'recompensa', 'meta', 'administrar', 'gamificação'],
      blocks: [
        p(tk('Quem administra um clube abre a Central do clube (o botão fica na página do clube) e entra em Engajamento. Ali está a vida do clube pelo que foi publicado — partidas dos dias de jogo, membros que jogaram, membros novos — e só quem administra vê.')),
        list(
          tk('METAS DO MÊS — números que você escolhe, com o progresso medido pelos registros (partidas publicadas, membros novos), não por marcação manual.'),
          tk('DESAFIOS — competições entre os membros, com métrica, prazo e prêmio em XP. O servidor mede e premia.'),
          tk('RECOMPENSAS — benefícios para membros que cruzam um marco. Você confere o código e marca como usado.'),
        ),
        link('/clubes', tk('Abrir os meus clubes')),
        tip(tk('As abas Desafios e Recompensas só aparecem se a plataforma deixou o módulo ligado.')),
      ],
    },
    {
      id: 'jogo-aberto-arena',
      title: tk('Entrar num jogo aberto de uma arena'),
      summary: tk('Horário com vaga, sem precisar montar o grupo.'),
      keywords: ['jogo aberto', 'open match', 'vaga', 'fila de espera', 'arena', 'parceiro', 'dia de jogo', 'formato', 'quem vai'],
      blocks: [
        p(tk('Algumas arenas publicam horários com vagas — o "jogo aberto". Você entra sozinho, e a arena junta quem entrou. Não precisa levar dupla.')),
        steps(
          tk('Na página da arena, veja "Jogos abertos": os que cabem no seu nível vêm primeiro.'),
          tk('Toque em "Quero jogar". Pronto: você está no jogo, e ele aparece em "Minhas reservas" e em "Dia de jogo".'),
          tk('Não vai mais? Toque em "Sair deste jogo" — a vaga volta para quem está esperando.'),
        ),
        p(tk('Cada jogo aberto é também um DIA DE JOGO. Em "Ver o jogo: regras e quem vai" você vê o formato (Americano, Play, Mexicano…), como as partidas saem, se há placar, as quadras e a lista de quem vai — e, na hora, as partidas e o ranking do dia.')),
        p(tk('O jogo diz a faixa de nível e o seu nível, lado a lado. Fora da faixa, o botão avisa e não deixa entrar. Se a plataforma ainda não sabe o seu nível, você pode entrar.')),
        p(tk('Jogo lotado vira FILA DE ESPERA: entre na fila e, quando alguém sair, a vaga é oferecida a você — com um prazo para confirmar, e o horário-limite aparece na própria chamada. A chamada aparece na página da arena e em "Minhas reservas".')),
        link('/procura-jogo', tk('Ver jogos abertos em todas as arenas')),
        link('/minhas-reservas', tk('Meus jogos e filas')),
        tip(tk('Sem jogo pronto? Na mesma seção da arena há "veja quem joga aqui no seu nível", para combinar um jogo com alguém que frequenta o lugar.')),
        warn(tk('Chamado da fila e não vai poder? Toque em "Não vou poder": a vaga passa na hora para o próximo, em vez de ficar presa até o prazo acabar.')),
      ],
    },
    {
      id: 'ranking-da-casa',
      title: tk('O ranking da casa de uma arena'),
      summary: tk('Jogos abertos e torneios da casa somando pontos, por temporada.'),
      keywords: ['ranking da casa', 'ranking', 'classificação', 'pontos', 'temporada', 'arena', 'torneio da casa', 'jogo aberto', 'ladder'],
      blocks: [
        p(tk('Arenas com o ranking da casa ligado somam, numa classificação só, o que acontece nas quadras delas: os JOGOS ABERTOS com placar (e os demais dias de jogo da arena) e os TORNEIOS DA CASA — os torneios da plataforma sediados ali.')),
        steps(
          tk('Na página da arena, toque em "Ver o ranking" (em "Ranking da casa").'),
          tk('Escolha a temporada (o ano) e, se quiser, a modalidade: Americano, Mexicano, Rei da Quadra… ou só os torneios.'),
          tk('A sua linha aparece destacada, e a sua posição fica no topo quando você está fora do pódio.'),
        ),
        list(
          tk('Cada jogo aberto dá pontos pela colocação no ranking do dia: 1º 100, 2º 70, 3º 50, 4º 35, e 10 para quem jogou.'),
          tk('Cada categoria de torneio da casa vale o dobro: 1º 200, 2º 140, 3º 100, 4º 70, e 20 para quem jogou.'),
          tk('Empate em pontos: vale quem tem mais títulos, depois mais vitórias, depois quem somou em menos eventos.'),
        ),
        p(tk('O ranking se monta sozinho, a cada resultado lançado — ninguém precisa clicar em nada. Torneio conta quando termina (a colocação só existe no fim). O Play não tem placar, então não pontua.')),
        tip(tk('Em "De onde vêm os pontos" estão a tabela, cada jogo e torneio que entrou e o que ainda não entrou, com o motivo.')),
      ],
    },
    {
      id: 'loja-arena',
      title: tk('Pedir na loja de uma arena'),
      summary: tk('Água, grip, aluguel de raquete: peça pelo app e retire no balcão.'),
      keywords: ['loja', 'pedido', 'comprar', 'produto', 'dividir a conta', 'pix', 'arena'],
      blocks: [
        p(tk('Arenas com a loja ligada mostram "Loja" na página delas. Você pede pelo aplicativo e a arena é avisada na hora — é só retirar no balcão, sem fila.')),
        steps(
          tk('Na página da arena, toque em "Fazer um pedido" (ou "Abrir a loja").'),
          tk('Coloque os produtos no pedido e toque em "Fazer o pedido".'),
          tk('Retire no balcão. O pedido aparece como "Entregue" quando a arena entregar.'),
        ),
        list(
          tk('PAGAR — se a arena tem Pix, a chave aparece nas suas compras daquela loja. Quem confirma o recebimento é a arena.'),
          tk('DIVIDIR A CONTA — se a arena permitir, busque quem divide com você. Cada um recebe um aviso e registra a própria parte.'),
          tk('DESISTIR — enquanto não foi entregue, toque em "Desistir" no pedido. Conta dividida se cancela no balcão, porque alguém pode já ter pago.'),
        ),
        link('/minhas-reservas', tk('Minhas compras (em Minhas reservas)')),
        tip(tk('Seus pedidos de todas as arenas, e as contas divididas com você, ficam em "Minhas reservas → Compras nas arenas".')),
        warn(tk('Vale o preço da arena no momento do pedido. Se ela mudou o preço depois que você abriu a loja, o pedido sai com o preço novo.')),
      ],
    },
    {
      id: 'clube-associar',
      flags: ['club_association'],
      title: tk('Associar-se a um clube'),
      summary: tk('Pedir a filiação, pagar por Pix ao clube, usar a carteirinha, as vantagens e os comunicados — e acompanhar tudo em Minha área.'),
      guias: ['clube-associar'],
      keywords: ['clube', 'associação', 'associar', 'filiação', 'filiar', 'mensalidade', 'anuidade', 'carteirinha', 'vantagens', 'comunicados', 'pix', 'sócio', 'associado', 'eleição', 'assembleia'],
      blocks: [
        p(tk('Um clube que virou associação tem, na página dele, a aba "Associação": os planos (gratuito, mensal ou anual), o que cada um dá e como pagar. Você continua podendo ser só membro do clube; a filiação é um passo a mais, e perder a filiação não tira você do clube.')),
        steps(
          tk('Abra o clube em Clubes e toque na aba "Associação". Escolha o plano e envie o pedido — plano de faixa de idade pede a data de nascimento no perfil.'),
          tk('Plano gratuito com aprovação automática ativa na hora. Nos outros, a secretaria aprova e o plano pago gera a cobrança: pague o Pix pelo QR ou pelo "copia e cola" e toque em "Já paguei". O dinheiro vai direto para a chave do clube; a plataforma não recebe.'),
          tk('Quando o clube confirma o recebimento, a filiação fica em dia e a carteirinha aparece na própria aba, com número, validade e um QR que qualquer pessoa pode ler para conferir se está em dia.'),
          tk('Perto do vencimento o sino avisa. "Renovar" gera a nova cobrança; a validade nova começa no fim da atual.'),
        ),
        list(
          tk('VANTAGENS — a aba "Vantagens" mostra o que o clube dá a quem está em dia: descontos, cupons e o "como usar" de cada uma. O código só aparece para o associado em dia.'),
          tk('COMUNICADOS — a aba "Comunicados" traz os avisos do clube, inclusive os que são só para associados.'),
          tk('AGENDA, DOCUMENTOS E ELEIÇÕES — o clube publica a agenda oficial (assembleias e reuniões), os documentos (estatuto, atas, prestação de contas) e as eleições. Em eleição da qual você faz parte do colégio, a votação é secreta e pelo aplicativo.'),
          tk('MINHA ÁREA — em Minha área → Clubes, "Suas associações" mostra o estado e a validade de cada filiação, e "Precisa de você" avisa a cobrança esperando o Pix, a filiação vencendo, a convocação com prazo, a votação aberta e a sanção que ainda cabe recurso.'),
          tk('SEUS DADOS — Configurações → exportar meus dados leva tudo o que os clubes guardam de você (filiação, cobranças, cargos, sanções, convocações, eleições). A nota interna da secretaria e o seu voto não saem: o voto é secreto e nunca foi ligado a você.'),
          tk('SAIR — cancelar a filiação ou sair do clube se pede na própria aba. Não há reembolso automático: isso é com o clube.'),
        ),
        link('/clubes', tk('Ver clubes')),
        warn(tk('Pague só pela cobrança que aparece na plataforma, para a chave do clube. Mensagem pedindo Pix fora dela não é do clube.')),
      ],
    },
    {
      id: 'clube-gerir',
      flags: ['club_association'],
      title: tk('Administrar o clube como associação'),
      summary: tk('Ligar a associação, montar planos e Pix, aprovar filiados, nomear a diretoria e cuidar de contas, documentos, agenda, eleições e conformidade.'),
      guias: ['clube-gerir'],
      keywords: ['clube', 'associação', 'presidente', 'secretaria', 'tesouraria', 'diretoria', 'cargos', 'mandato', 'planos', 'pix', 'contas', 'documentos', 'agenda', 'eleições', 'conformidade', 'conselho fiscal', 'central do clube'],
      blocks: [
        p(tk('Quem administra o clube abre a Central em Clubes → o clube → "Central do clube". Ela é dividida em dois grupos: Atender (o trabalho do dia — Hoje, Associados, Disciplina, Proteção de menores, Seleção, Torneios, Financeiro) e Gerir (como o clube é — Planos, Comunicação, Documentos, Agenda, Contas, Patrimônio, Loja, Diretoria, Indicadores, Configurações).')),
        steps(
          tk('Em Configurações, ligue a associação do clube e escolha quando abrir ao público. Clubes que não ligarem continuam exatamente como eram.'),
          tk('Em Planos, crie ao menos um: gratuito, mensal ou anual, com o valor, a idade e se aprova na hora. Em Configurações → Recebimento, cadastre a chave Pix; sem ela, plano pago não gera cobrança.'),
          tk('Em Diretoria, nomeie quem vai ajudar escolhendo a pessoa na lista, o cargo e o mandato (início e fim). O cargo só vale enquanto a pessoa é membro do clube e enquanto o mandato vale. O cargo de conselho fiscal dá o parecer das contas.'),
          tk('Chegou pedido? Associados → Pedidos: aprovar ou recusar com motivo. Aprovado em plano pago, a pessoa recebe a cobrança; quando ela informar o pagamento, Financeiro → Cobranças: confira o Pix na conta e "Confirmar recebimento". Isso ativa a filiação, emite a carteirinha e avisa a pessoa.'),
          tk('Quando estiver pronto, abra a associação ao público: a página do clube ganha a aba "Associação" com os planos.'),
        ),
        list(
          tk('IMPORTAR — quem já é membro do clube pode ser adotado em lote num plano gratuito, e uma lista de pessoas sem conta fica guardada para a secretaria convidar.'),
          tk('CONTAS — o orçamento do ano, os lançamentos e a prestação de contas, que passa pelo parecer do conselho fiscal antes de ir à assembleia. A receita das mensalidades pagas entra sozinha.'),
          tk('DOCUMENTOS — o acervo oficial: estatuto, atas, editais e resoluções, com número e arquivo conferido. Documento publicado não se edita: retifica-se com motivo.'),
          tk('AGENDA E ASSEMBLEIAS — a agenda oficial do clube, com reunião ou assembleia convocada com antecedência, pauta e ata.'),
          tk('ELEIÇÕES — edital, chapas, impugnação, votação secreta no aplicativo, apuração, resultado e posse, que dá os cargos aos eleitos.'),
          tk('DISCIPLINA, PROTEÇÃO DE MENORES E SELEÇÃO — advertência, multa ou suspensão com recurso; compromisso e certidão de quem trabalha com menores; convocações de atletas e comissão técnica, que respeitam a proteção de menores.'),
          tk('CONFORMIDADE — em Indicadores → Conformidade, oito itens do que o Código Civil e a boa governança pedem de uma associação (estatuto, mandatos, eleição antes do fim do mandato, conselho fiscal, assembleia ordinária, contas, orçamento e transparência). É aviso: não trava nada, e "não deu para conferir" não é reprovação.'),
          tk('TRANSPARÊNCIA — nos Documentos oficiais da página do clube, o cartão de Transparência mostra o que está publicado ao público e o que falta.'),
          tk('LOJA, CUPONS E PATROCÍNIO — o clube vende pelo Mercado, emite cupons e campanhas na página dele e registra patrocinadores.'),
        ),
        link('/clubes', tk('Ver clubes')),
        warn(tk('A plataforma não recebe o dinheiro nem cobra taxa sobre as mensalidades: o Pix vai direto para o clube, e recibo e tributos são dele.')),
      ],
    },
    {
      id: 'federacoes-filiar',
      flags: ['federations'],
      guias: ['federacao-filiar'],
      title: tk('Filiar-se a uma federação'),
      summary: tk('Escolher o plano, pagar por Pix à federação e receber a carteirinha digital com QR de verificação.'),
      keywords: ['federação', 'federar', 'filiação', 'filiar', 'carteirinha', 'anuidade', 'mensalidade', 'pix', 'federado', 'filiado', 'cadastrado', 'documentos', 'qr', 'verificar'],
      blocks: [
        p(tk('No menu, Federações mostra as federações abertas ao público, perto de você primeiro. A federação aprovada só aparece depois que quem a administra a torna pública, em Página pública → Publicação. Cada uma tem página pública, planos de filiação e, quando a federação liga, torneios chancelados e ranking oficial. A federação é uma entidade própria: a plataforma organiza o pedido, a cobrança e a carteirinha, e o dinheiro vai por Pix direto para a conta dela.')),
        steps(
          tk('Abra a federação e toque em "Filiar-se". Escolha o tipo (atleta, professor ou árbitro) e o plano: mensal ou anual, cadastro gratuito ou filiado. O preço mostra o desconto que vale para você (por idade, por exemplo).'),
          tk('Se o plano pede documentos, cada um aparece com o espaço para escolher o arquivo ali mesmo (PDF ou imagem, até 5 MB). Eles sobem junto com o pedido; o que faltar dá para enviar depois, na aba Minha filiação.'),
          tk('Se joga por um clube, indique-o; se quiser, deixe uma observação para a secretaria. Aceite os termos e envie. Planos por faixa de idade pedem a data de nascimento no perfil.'),
          tk('Plano gratuito com aprovação automática ativa na hora. Nos outros, a secretaria aprova e o plano pago gera a cobrança: pague o Pix pelo QR ou pelo "copia e cola" e toque em "Já paguei".'),
          tk('Quando a federação confirma o recebimento, a filiação fica em dia e a carteirinha aparece: na página da federação e em Minha área → Federações. Dá para compartilhar, baixar PNG ou imprimir.'),
          tk('Perto do vencimento, o sino avisa. "Renovar" gera a nova cobrança; a validade nova começa no fim da atual, nunca antes.'),
        ),
        list(
          tk('CARTEIRINHA — traz número, validade e um QR. Quem lê o QR vê, sem conta, se a filiação está em dia: nome, foto (se você permitir), federação, vínculo, número e validade. Nada mais.'),
          tk('CADASTRADO × FILIADO — cadastrado é o vínculo gratuito, só para constar; filiado é o vínculo pago com a federação, o que pontua no ranking oficial dela.'),
          tk('O QUE A FEDERAÇÃO VÊ — nome, foto, categoria, plano e o que você escrever. E-mail, telefone, nascimento e endereço não vão no pedido.'),
          tk('CANCELAR — a qualquer hora, em Minha área → Federações. Não há reembolso automático: isso é com a federação.'),
          tk('DECLARAÇÃO DE VÍNCULO — com a filiação em dia, "Declaração de vínculo" (na página da federação ou em Minha área → Federações) gera a folha para Bolsa Atleta, escola, empregador ou patrocinador: seus dados de filiado, a validade, os resultados oficiais nesta federação e o QR que confere tudo. Renovou ou foi suspenso? O código muda: emita de novo.'),
          tk('TORNEIO CHANCELADO — o selo "Chancelado · SIGLA" no torneio diz que a federação o reconhece e que o resultado vai para o ranking oficial dela; "Realizado pela SIGLA" é o torneio da própria federação. Junto vem a categoria (por exemplo FGP 1000 · G1). Quando vem "só filiados", só quem está em dia na federação consegue se inscrever — a tela avisa antes.'),
          tk('RANKING OFICIAL — na página da federação, por temporada e categoria: pontos pela colocação em cada torneio chancelado, pela tabela da categoria do torneio ("Quanto vale cada torneio" mostra todas), contando os melhores resultados do ano. Só filiados em dia na data do torneio pontuam, se a federação assim decidir.'),
          tk('CLUBES E ARENAS FILIADOS — também aparecem na página da federação, com o selo "Filiado" na página do clube ou da arena.'),
          tk('FILIAR O CLUBE OU A ARENA POR PLANO — quem gere a entidade abre a gestão do clube ou a Central da arena, na parte Federação. Se a federação tem plano para clubes ou arenas, "Ver os planos e filiar" abre o pedido: plano, seu cargo e os documentos da entidade. Você fica como representante e recebe a cobrança; outro gestor pode passar a representar a entidade.'),
          tk('CPF E DOCUMENTOS — a federação pode pedir o CPF (fica guardado à parte, só a secretaria lê, com motivo registrado) e documentos do plano (identidade, atestado médico, comprovante de residência, autorização do responsável e os documentos próprios que a federação nomear). Você envia no próprio pedido ou na aba Minha filiação e acompanha a conferência; documento recusado volta com o motivo.'),
          tk('MENOR DE IDADE — de 12 a 17 anos a filiação pede nome, contato e consentimento do responsável, e a autorização de foto é separada. Abaixo de 12, só como DEPENDENTE: o responsável filia pela própria conta ("Filiar um dependente"), responde pela cobrança e pelos documentos e vê a carteirinha do menor em Minha área → Federações.'),
          tk('TRANSFERÊNCIA — trocar de clube dentro da federação ou sair para outra federação se pede em "Minha filiação → Transferência". A federação responde; sem resposta no prazo dela, a troca de federação é liberada sozinha. Há carência entre transferências (a federação define).'),
          tk('CURSOS E CREDENCIAIS — a federação pode publicar cursos e clínicas (arbitragem, capacitação, formação de professor). Aprovado num curso que emite credencial, você recebe a credencial com código verificável, igual à carteirinha, e escolhe se aparece no diretório público de credenciados.'),
          tk('SANÇÕES E OUVIDORIA — advertência, multa ou suspensão aplicadas pela federação aparecem em Minha área → Federações, com recurso em até 15 dias. Suspenso, você não se inscreve em torneio chancelado "só filiados" até o fim do prazo. A ouvidoria da federação recebe manifestações (anônimas, se quiser) e dá um protocolo para acompanhar.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        link('/legal', tk('Termos de Filiação (Central legal)')),
        warn(tk('Pague só pela cobrança que aparece na plataforma, para a chave da federação. A plataforma não recebe o dinheiro nem cobra taxa.')),
      ],
    },
    {
      id: 'federacao-gerir',
      flags: ['federations'],
      guias: ['federacao-gerir'],
      title: tk('Abrir e administrar uma federação'),
      summary: tk('Pedir a abertura, montar planos e Pix, aprovar filiados, confirmar pagamentos e cuidar da equipe.'),
      keywords: ['federação', 'abrir federação', 'presidente', 'secretaria', 'tesouraria', 'filiados', 'cobranças', 'pix', 'planos', 'equipe', 'cnpj', 'carteirinha', 'central da federação'],
      blocks: [
        p(tk('Qualquer conta pode pedir a abertura de uma federação em Federações → "Abrir uma federação": nome, sigla, abrangência (nacional, estadual, regional ou municipal), contato público e os dados da entidade (CNPJ e razão social, que só a equipe do PickleRush lê). A equipe da plataforma analisa; aprovada, quem pediu vira presidente e ganha a Central da federação.')),
        steps(
          tk('Na Central → Configurações → Planos, crie ao menos um plano: para quem (atleta, professor, árbitro), cadastrado ou filiado, mensal ou anual, o valor (0 = gratuito), descontos por idade, os documentos exigidos e se aprova na hora. Em "Outro documento", dê o nome de cada um (até 5): é o que a pessoa lê na hora de enviar.'),
          tk('Em Configurações → Recebimento, cadastre a chave Pix e o nome de quem recebe. Sem Pix, plano pago não gera cobrança.'),
          tk('Em Página pública → Conteúdo, capriche no "Sobre", na cor e no logo: é o que aparece em picklerush.web.app/f/sua-sigla. "Ver como visitante", no topo da Central, mostra a página como o público a vê.'),
          tk('Aprovada, a federação nasce OCULTA: só a equipe e os filiados a veem, para você montar tudo com calma. Quando estiver pronta, Página pública → Publicação → "Tornar pública" (só o admin) abre a página, o diretório e a filiação para todo mundo. "Tirar do ar" volta a esconder, sem apagar nada.'),
          tk('Em Equipe, nomeie quem vai ajudar, escolhendo a pessoa pela lista de usuários, o cargo e o mandato. Os cargos de modelo (presidente, diretor, secretaria, financeiro, diretor técnico, de arbitragem, de comunicação e conselho) podem ser editados ou trocados por cargos próprios em Equipe → Cargos.'),
          tk('Chegou pedido? Filiados e cadastrados → Pedidos: aprovar ou recusar com motivo. Aprovado em plano pago, a pessoa recebe a cobrança.'),
          tk('Filiados e cadastrados → Cadastro tem uma aba por tipo (atleta, professor, árbitro, clube, arena e os outros que a plataforma liberar), com os planos daquele tipo e o filtro entre filiados (vínculo pagante) e cadastrados. "Abrir pasta" mostra tudo de cada um: cobranças com o comprovante que a pessoa anexou e o recibo, documentos, cursos e credenciais, pontos por ano, arbitragem, sanções e o histórico. Cada parte segue a função de quem olha.'),
          tk('A pessoa pagou e informou? Financeiro → Cobranças: confira o Pix na conta e "Confirmar recebimento". Isso ativa a filiação, emite a carteirinha e avisa a pessoa.'),
        ),
        list(
          tk('PÚBLICO × EQUIPE — a página da federação é a mesma para todo mundo, dividida em abas (Visão geral, Notícias, Agenda, Competições, Documentos, Cursos, Clubes e arenas, Contato). Quem é da equipe vê no topo dela uma barra escura, só da equipe, com "Abrir a Central" e "Ver como visitante". Toda a gestão fica na Central; o que muda a página fica na seção Página pública.'),
          tk('HOJE — os números do dia e o que falta para a federação funcionar (plano, Pix). A faixa "Precisa de você" mostra pedidos e pagamentos esperando.'),
          tk('FILIADOS — em dia, vencendo em 30 dias, vencidos, suspensos. Suspender exige motivo e a carteirinha deixa de verificar; reintegrar devolve.'),
          tk('RECEBIDOS — o que entrou por mês, com CSV. A plataforma não toca no dinheiro: recibo, nota e tributos são da federação.'),
          tk('INDICADORES — os últimos 12 meses num lugar só: filiados em dia, pedidos por mês, quem venceu sem renovar, a taxa de renovação, o que entrou por mês e por origem e o que está em atraso. Cada bloco aparece para quem tem a permissão (filiados ou financeiro), e o CSV baixa tudo para a prestação de contas.'),
          tk('COMPETIÇÕES (módulos Torneios e Ranking) — Chancelas: os pedidos dos organizadores, para aprovar (definindo a categoria do torneio e se é só para filiados), recusar ou revogar com motivo. Resultados: o que cada torneio chancelado enviou, por categoria; recusar tira do ranking, readmitir devolve. Ranking: as categorias de torneio (sigla, grupo, tabela de pontos e requisitos de cada uma, como FGP 1000 · G1), quantos resultados contam e o ranking oficial, recalculado pelo servidor a cada envio. "Criar torneio da federação", em Chancelas, cria o torneio já com o selo "Realizado pela".'),
          tk('CLUBES E ARENAS (módulo Filiações) — em Filiados e cadastrados → Vínculos de clubes e arenas: os pedidos dos clubes e das arenas, para aprovar, recusar ou suspender com motivo. Aprovados aparecem na página da federação e ganham o selo "Filiado". Também dá para convidar: "Convidar clube ou arena" escolhe da lista da plataforma, e quem gere o clube ou a arena aceita (vira filiado na hora) ou recusa.'),
          tk('PLANOS PARA CLUBES E ARENAS — em Configurações → Planos, "Para quem" pode ser clube ou arena (os tipos vêm da configuração da plataforma). Com um plano assim, o clube ou a arena se filia como uma pessoa: plano, cobrança Pix, documentos da entidade, número e certificado. O pedido aparece em Filiados e cadastrados, com o representante; a pasta da entidade junta documentos, cobranças, representantes, as pessoas da entidade e os torneios dela.'),
          tk('SECRETARIA — em Filiados e cadastrados: Transferências (troca de clube: aprovar ou recusar; saída para outra federação: liberar, ou a plataforma libera sozinha no prazo das Regras), Documentos (conferir e aprovar ou recusar com motivo o que os filiados enviaram) e Importar (planilha CSV de filiados que já existem: quem tem conta entra ativo; quem não tem recebe o convite ao criar a conta e, confirmando, entra ativo sem cobrança). Na pasta de cada filiado o CPF e os dados do responsável só aparecem com motivo, e o acesso fica registrado.'),
          tk('REGRAS — em Configurações → Regras: pedir ou não o CPF na filiação, a carência entre transferências e o prazo de liberação automática. Os documentos que cada plano exige se marcam no próprio plano.'),
          tk('DECLARAÇÃO DE VÍNCULO — na lista de filiados, "Declaração" emite a folha para imprimir ou salvar em PDF, com o QR que confere a filiação. Em Configurações → Regras a federação decide se o filiado também emite a própria (padrão: sim).'),
          tk('CURSOS (módulo Cursos) — publicar cursos e clínicas (vagas, preço, preço de filiado, se só para filiados, se emite credencial e por quanto tempo), ver os inscritos e aprovar ou reprovar. A aprovação emite a credencial com código verificável; Credenciais lista todas, com revogar e restaurar.'),
          tk('DISCIPLINA (módulo Disciplina) — Sanções: advertência, multa ou suspensão a um filiado, com motivo e prazo; o filiado recorre e a federação decide. Ouvidoria: as manifestações que chegaram pela página pública (anônimas ou identificadas), com anotações internas e o estado que a pessoa acompanha pelo protocolo.'),
          tk('MÓDULOS — em Configurações → Módulos cada federação liga o que quiser: torneios chancelados, ranking oficial, clubes e arenas filiados, cursos, disciplina, notícias, patrocinadores, cupons, loja, acervo oficial, calendário, arbitragem, contas e eleições. Desligar pede confirmação e não apaga nada.'),
          tk('VARREDURA DIÁRIA — toda manhã a plataforma marca as filiações vencidas e avisa quem vence em 30, 7 e 1 dia; libera as transferências de federação sem resposta no prazo (a suspensão disciplinar termina sozinha na data marcada).'),
        ),
        link('/federacoes/abrir', tk('Abrir uma federação')),
        link('/legal', tk('Termos para Federações (Central legal)')),
        tip(tk('Os selos "Verificada" (a plataforma conferiu a entidade) e "Oficial" (a federação reconhecida da região) são dados pela equipe do PickleRush, não pela federação.')),
      ],
    },
    {
      id: 'federacao-equipe',
      flags: ['federations'],
      guias: ['federacao-equipe'],
      title: tk('Cargos, mandatos e admins master da federação'),
      summary: tk('Criar cargos com atribuições próprias, nomear com mandato, prorrogar, passar a administração e o acesso do suporte.'),
      keywords: ['federação', 'equipe', 'cargo', 'cargos', 'mandato', 'prorrogar', 'prorrogação', 'admin master', 'presidente', 'diretoria', 'permissões', 'atribuições', 'passar a administração', 'transferir', 'suporte'],
      blocks: [
        p(tk('A federação monta a própria estrutura: cada cargo diz o que abre na Central, cada pessoa ocupa um cargo por um mandato com início e fim, e sempre há pelo menos um admin master, que tem todos os poderes.')),
        steps(
          tk('Em Equipe → Cargos (só admin master), edite os cargos de modelo ou crie os seus: nome, atribuições, mandato padrão em meses e o que o cargo abre na Central (configurações, filiados, financeiro, competições, comunicação, cursos, disciplina, equipe). Marcar "admin master" dá todos os poderes.'),
          tk('Em Equipe → Pessoas, "Nomear para um cargo": busque a pessoa pela lista de usuários da plataforma, escolha o cargo e confira o início e o fim do mandato (em branco, sem data de fim). A pessoa recebe um aviso.'),
          tk('Perto do fim, quem nomeia recebe o aviso. "Prorrogar" pede a nova data, o motivo e, se houver, o ato (ata, portaria). O histórico de cada mandato fica na ficha da pessoa.'),
          tk('Mandato vencido fecha o acesso à Central. O único admin master é a exceção: ele continua até haver outro, para a federação nunca ficar sem administração.'),
          tk('"Passar a administração" torna outra pessoa admin master, com todos os poderes; marcando "e sair", você deixa a equipe na mesma hora. Pode haver vários admins master ao mesmo tempo, e quem recebe pode depois tirar quem passou.'),
        ),
        list(
          tk('PERMISSÃO DE EQUIPE — quem não é admin master mas tem o poder de equipe nomeia, prorroga e tira pessoas só de cargos que não são admin master, nunca a si mesmo, e só dá permissões que ele próprio tem.'),
          tk('MUDOU O CARGO? — mudar as permissões de um cargo vale na hora para todos que o ocupam. Cargo com gente não pode ser apagado.'),
          tk('ACESSO DO SUPORTE — a equipe do PickleRush só entra numa Central informando o motivo e por quanto tempo (de 1 a 8 horas). O acesso termina sozinho no prazo e fica registrado no registro interno da plataforma.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Espelhe o estatuto: crie os cargos que ele prevê, com os mandatos que ele fixa, e registre na prorrogação o ato que a aprovou.')),
      ],
    },
    {
      id: 'federacao-torneios',
      flags: ['federations'],
      guias: ['federacao-chancela', 'federacao-categorias', 'federacao-final-circuito'],
      title: tk('Torneio chancelado por uma federação'),
      summary: tk('Pedir a chancela, exigir filiação na inscrição e enviar a colocação ao ranking oficial.'),
      keywords: ['federação', 'chancela', 'chancelado', 'ranking oficial', 'torneio oficial', 'só filiados', 'filiados', 'resultado', 'pontos', 'temporada', 'etapa'],
      blocks: [
        p(tk('Quem organiza um torneio pode pedir a chancela de uma federação que chancela torneios. Chancelado, o torneio ganha o selo da federação, pode ficar só para filiados em dia e manda a colocação de cada categoria para o ranking oficial dela. Quem aprova é a federação — e a plataforma não cobra nada por isso.')),
        steps(
          tk('Em Gerenciar → Geral → Federação, escolha a federação, proponha a categoria do torneio (cada federação tem as suas, como FGP 1000 · G1 ou FGP 500 · G2, com a tabela de pontos e os requisitos à vista) e marque "Só filiados em dia se inscrevem" se for o caso. Envie: a diretoria técnica da federação é avisada.'),
          tk('A federação aprova (podendo mudar a categoria e a exigência), recusa ou revoga depois, sempre com motivo. Você e quem criou o torneio recebem o aviso. Enquanto está pendente, dá para retirar o pedido.'),
          tk('Com "só filiados", a inscrição de quem não está em dia na federação é recusada pelo próprio banco — a tela avisa antes e leva à página da federação para filiar-se. Quem organiza continua inscrevendo qualquer pessoa.'),
          tk('Quando uma categoria encerra, em Resultados aparece "Enviar ao ranking oficial": vai a colocação do pódio (a mesma dos cartões de campeões), com quem jogou em cada lado. Corrigiu um placar? Reenvie — o envio novo substitui o anterior.'),
          tk('Na hora do envio, o servidor LANÇA os pontos de cada atleta daquele torneio, naquela data, no histórico dele — o atleta vê em Minha filiação → Meus pontos no ranking. O ranking do ano soma esses lançamentos: por categoria (sexo, idade e formato) e geral. Só quem tem conta na plataforma pontua; quem estava sem filiação na data do torneio não pontua se a federação exigir filiados.'),
        ),
        list(
          tk('PONTOS — pela tabela da categoria do torneio: cada colocação vale o que a federação definiu (até o 64º), mais a participação de quem ficou fora da tabela. No mata-mata, quem cai nas quartas fica em 5º, nas oitavas em 9º, nos 16 avos em 17º. Contam os melhores N resultados do ano em cada categoria de jogo (a federação configura tudo em Competições → Ranking). Mudar a tabela vale para os próximos envios: o que já foi lançado fica como foi, com a sigla da categoria daquele dia.'),
          tk('TORNEIO DA FEDERAÇÃO — quem cuida de competições cria em Central → Competições → Chancelas → "Criar torneio da federação": escolhe a categoria e se é só para filiados, e o torneio já nasce com o selo "Realizado pela SIGLA".'),
          tk('ANO FECHADO — cada ano é um ranking próprio e fecha em 31 de janeiro do ano seguinte. Fechado, não muda mais: nem reenvio, nem recusa, nem revogação mexe nele. O histórico do atleta soma todos os anos.'),
          tk('REENVIO E RECUSA — reenviar refaz só o lançamento de quem mudou de colocação (o anterior fica anotado); a federação recusar ou retirar o resultado cancela os lançamentos dele, com o motivo, enquanto o ano estiver aberto.'),
          tk('REVOGADA — a chancela revogada tira o selo e o torneio deixa de enviar resultados; o que já foi enviado fica até a federação recusar.'),
          tk('SEM CONTA — o inscrito sem conta na plataforma não pontua; vincule a conta no lápis da inscrição antes de enviar.'),
          tk('PRAZO E DIRETOR — a federação pode pedir a chancela com antecedência mínima e exigir um diretor de torneio credenciado (Configurações → Regras → Chancela de torneios). O servidor confere na hora: fora do prazo, sem data de início ou sem o código de uma credencial de diretor ativa daquela federação, o pedido volta recusado com o motivo. A credencial de diretor sai de um curso da federação do tipo "Diretor de torneio".'),
          tk('TAXA DE CHANCELA — cada categoria pode ter a sua taxa (Competições → Ranking → Categorias). Ela é cobrada por Pix de quem pede, assim que o pedido chega, e aparece na própria gestão do torneio. A federação só aprova depois do Pix confirmado pelo financeiro — que também pode dispensar a taxa. Pedido retirado ou recusado cancela a taxa em aberto; o pedido refeito reaproveita a taxa já paga.'),
          tk('CHECKLIST E RELATÓRIO — aprovada a chancela, o diretor (ou quem organiza, sem diretor credenciado) faz o checklist antes do evento (seguro, arbitragem, local, primeiros socorros, programação) e, a partir do primeiro dia, entrega o relatório: inscritos, W.O., ocorrências, lesões e reclamações. A federação é avisada e vê tudo em Chancelas → "Ver relatório".'),
          tk('PREMIAÇÃO — no pedido, informe a premiação feminina e a masculina. Se forem diferentes, a tela mostra a diferença e lembra que a Lei Geral do Esporte (Lei 14.597/2023) pede premiação igual entre gêneros; a federação vê o mesmo aviso ao analisar.'),
          tk('FINAL DO CIRCUITO — num torneio chancelado, a federação convida os primeiros de cada categoria do ranking do ano, com prazo para responder. Quem é convidado confirma ou recusa em Minha área → Federações; recusar, não responder no prazo ou ser cancelado chama o próximo do ranking, até o torneio começar.'),
        ),
        link('/torneios', tk('Meus torneios')),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('A federação vê os pedidos em Central → Competições → Chancelas e os envios em Resultados; o ranking oficial fica na página pública dela.')),
      ],
    },
    {
      id: 'federacao-comunicacao',
      flags: ['federations'],
      guias: ['federacao-comunicacao'],
      title: tk('Notícias, patrocínio, cupons e loja da federação'),
      summary: tk('Avisar os filiados, mostrar patrocinadores, dar desconto aos filiados, vender pelo Mercado e publicar a governança.'),
      keywords: ['federação', 'notícia', 'aviso', 'comunicado', 'filiados', 'patrocinador', 'patrocínio', 'cupom', 'desconto', 'campanha', 'banner', 'loja', 'mercado', 'uniforme', 'governança', 'diretoria', 'estatuto', 'ata', 'transparência'],
      blocks: [
        p(tk('Cada uma destas ferramentas é um módulo que a federação liga em Configurações → Módulos. Desligado, some da Central e da página pública.')),
        steps(
          tk('NOTÍCIAS — em Comunicação → Notícias, escreva o aviso e escolha quem lê: todo mundo (página pública da federação) ou só os filiados em dia. "Avisar os filiados" manda o aviso no sino de cada filiado em dia, uma vez por notícia. Notícia fixada fica no topo. Em "Agendada", escolha a data e a hora: a notícia entra no ar sozinha (e avisa os filiados, se marcado).'),
          tk('CUPONS E CAMPANHAS — em Comunicação → Cupons e campanhas, crie cupons de desconto ou vales e banners. "Só para os filiados" esconde de quem não está em dia. O que for público aparece na página da federação, em Promoções e, com a região certa, no início de quem está perto.'),
          tk('PATROCINADORES — em Comunicação → Patrocinadores (presidência e diretoria), cadastre nome, logo, site e a cota. Eles aparecem no rodapé da página da federação e o nome sai na carteirinha.'),
          tk('LOJA OFICIAL — em Configurações → Loja, abra o painel do Mercado como "Pela federação". Quem tem admin ou financeiro na equipe anuncia, aceita pedidos e confirma o Pix, que vai direto para a conta cadastrada na loja.'),
          tk('GOVERNANÇA — em Página pública → Transparência, publique a diretoria, o conselho, o estatuto e as atas. Fica numa seção própria da página pública.'),
        ),
        list(
          tk('FILIADO — quem está em dia vê as notícias só para filiados e os cupons só para filiados na página da federação. Na tela inicial, o card "Federação" (Personalizar o início) mostra as filiações, o que falta pagar ou renovar e a última notícia.'),
          tk('SEM AVISO POR CAMPANHA — a campanha da federação não manda aviso no sino: o aviso aos filiados é sempre a notícia.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('A loja da federação aparece no Mercado com o selo "Federação" e na página da federação, no botão "Loja oficial".')),
      ],
    },
    {
      id: 'federacao-acervo',
      flags: ['federations'],
      guias: ['federacao-acervo'],
      title: tk('Acervo oficial: normas, atos, atas e transparência'),
      summary: tk('Publicar estatuto, regulamentos, resoluções, atas, súmulas e prestação de contas com número, versão e código de integridade, e o mural público.'),
      keywords: ['federação', 'acervo', 'diário oficial', 'mural', 'norma', 'estatuto', 'regulamento', 'resolução', 'portaria', 'ata', 'súmula', 'edital', 'convocação', 'deliberação', 'transparência', 'prestação de contas', 'balanço', 'retificação', 'revogação', 'integridade', 'seguir'],
      blocks: [
        p(tk('O acervo é o diário oficial da federação: tudo o que ela publica fica numerado, datado e guardado para sempre. Liga-se em Configurações → Módulos ("Acervo oficial") e quem publica é quem tem a permissão do acervo ou a presidência.')),
        steps(
          tk('RASCUNHO — em Acervo oficial → Documentos, "Novo documento": escolha o tipo (estatuto, regulamento, resolução, ata, súmula, edital, balanço e outros), escreva título e ementa, anexe os arquivos (PDF, imagem, áudio ou vídeo) ou um link de vídeo, e diga quem lê: todo mundo, só os filiados em dia ou só a equipe.'),
          tk('RELAÇÕES — se o ato revoga, altera ou corrige outro, aponte qual. Ao publicar, o ato antigo ganha o aviso "Revogado por…" e continua no acervo.'),
          tk('PUBLICAR — o número sai sozinho por tipo e ano (Resolução nº 3/2026), os arquivos ganham o código de integridade (SHA-256) e o documento não se edita mais.'),
          tk('RETIFICAR — erro depois de publicado vira uma nova versão, com o motivo. A versão anterior continua visível, com os arquivos dela.'),
          tk('RETIRAR DO AR — só a presidência, com motivo (ordem judicial, dado pessoal publicado por engano). Nada é apagado; o link público para de funcionar.'),
        ),
        list(
          tk('PÁGINA PÚBLICA — o acervo tem endereço próprio (/f/sigla/acervo) com o mural das publicações mais recentes, a busca com filtros e a aba Transparência, que mostra o que a Lei Geral do Esporte pede que seja publicado e o que já está.'),
          tk('CADA DOCUMENTO — abre numa página para ler ali mesmo, baixar, imprimir, compartilhar pelo link, WhatsApp ou QR e conferir se um arquivo recebido é o oficial (o código é calculado no seu aparelho; nada é enviado).'),
          tk('SEGUIR — quem toca em "Seguir o acervo" recebe um aviso no sino a cada ato publicado ou retificado que pode ler.'),
          tk('MURAL DA SEDE — "Cartaz para a sede" imprime uma folha com o QR do acervo, para fixar no mural físico, como a lei pede.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('O que é só para filiados aparece para quem está em dia; o que é só da equipe, para quem tem qualquer cargo. Quem não pode ler vê "Documento indisponível".')),
      ],
    },
    {
      id: 'federacao-agenda',
      flags: ['federations'],
      guias: ['federacao-agenda'],
      title: tk('Calendário oficial: competições, assembleias e eventos'),
      summary: tk('A agenda esportiva e institucional da federação, com adiamentos e cancelamentos explicados e a agenda para assinar no celular.'),
      keywords: ['federação', 'calendário', 'agenda', 'assembleia', 'ordinária', 'extraordinária', 'diretoria', 'conselho fiscal', 'reunião', 'prazo', 'evento', 'competição', 'etapa', 'adiado', 'cancelado', 'remarcado', 'assinar', 'ics', 'google agenda'],
      blocks: [
        p(tk('O calendário oficial reúne tudo o que a federação marca: competições e etapas, seletivas, cursos, assembleias gerais (ordinárias, extraordinárias e eleitorais), reuniões da diretoria, do conselho fiscal e das comissões, prazos oficiais e eventos. Liga-se em Configurações → Módulos ("Calendário oficial"). Marca quem tem a permissão do acervo ou a presidência; a diretoria de competições marca a agenda esportiva.')),
        steps(
          tk('MARCAR — em Agenda → Calendário oficial, "Marcar na agenda": escolha o tipo, a data (com horário de Brasília ou dia inteiro), o local ou o link da transmissão, o órgão que se reúne, a descrição e quem vê (todo mundo, só filiados em dia ou só a equipe). Ligue o edital ou o regulamento do acervo, se houver.'),
          tk('AVISAR — ao divulgar, marque "Avisar quem segue a federação" para cada seguidor receber o aviso no sino.'),
          tk('MUDAR — evento já divulgado que muda de data pede o motivo: a data anterior e o motivo ficam no histórico do evento, e quem segue é avisado.'),
          tk('ADIAR OU CANCELAR — o evento não some: fica na agenda como "Adiado — nova data a definir" ou riscado, com o motivo. Quando houver data, edite e ele volta a confirmado.'),
          tk('APAGAR — só o que nunca foi divulgado (só a equipe viu).'),
        ),
        list(
          tk('PÁGINA PÚBLICA — a agenda tem endereço próprio (/f/sigla/agenda), com próximos e anteriores por mês, busca e filtro por agenda (esportiva, institucional e eventos). Cada evento abre numa página para compartilhar, ver no mapa e acompanhar online.'),
          tk('NO SEU CALENDÁRIO — "Adicionar ao calendário" baixa o evento para o celular ou o computador; "Google Agenda" abre já preenchido. "Assinar a agenda" põe todos os eventos públicos no seu calendário, e eles se atualizam sozinhos quando a federação remarca ou cancela.'),
          tk('TORNEIOS CHANCELADOS — entram na agenda sozinhos, com o link para o torneio.'),
          tk('SEGUIR — o mesmo botão de seguir do acervo avisa os eventos marcados, remarcados, adiados e cancelados que você pode ver.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('A agenda assinada leva só o que é público. O que é só para filiados ou para a equipe aparece na página da agenda para quem pode ver, e cada evento tem o seu "Adicionar ao calendário".')),
      ],
    },
    {
      id: 'federacao-reuniao',
      flags: ['federations'],
      title: tk('Assembleias e reuniões: convocação, pauta e resultado'),
      summary: tk('O edital com a pauta e o quórum, o prazo do estatuto, e depois a presença, o que se decidiu em cada item e a ata.'),
      keywords: ['federação', 'assembleia', 'reunião', 'convocação', 'edital', 'pauta', 'ordem do dia', 'quórum', 'segunda chamada', 'presença', 'votação', 'eleição', 'ata', 'deliberação', 'prazo', 'estatuto'],
      blocks: [
        p(tk('Assembleias (ordinárias, extraordinárias e especiais) e reuniões da diretoria, do conselho fiscal e das comissões são eventos da agenda com duas etapas a mais: a CONVOCAÇÃO, antes, e o RESULTADO, depois. Quem cuida é a presidência ou quem tem a permissão do acervo.')),
        steps(
          tk('CONVOCAR — na Agenda da Central, "Convocar" no evento: a data do edital, o edital publicado no acervo, o quórum da primeira chamada, o horário e o quórum da segunda chamada e a pauta (cada item como deliberação, eleição ou informe, na ordem do dia). Na primeira convocação, quem segue a federação pode ser avisado.'),
          tk('PRAZO — em Configurações → Regras fica o prazo mínimo de convocação do estatuto (padrão 8 dias). Convocação com menos antecedência mostra um aviso na Central, mas não é barrada: o estatuto pode prever urgência.'),
          tk('MUDAR A PAUTA — depois de divulgada, mudar a convocação pede o motivo, que fica no histórico do evento, e quem segue é avisado.'),
          tk('REGISTRAR O RESULTADO — a partir do horário da reunião, "Registrar o resultado": a chamada em que começou, presentes e aptos, se houve quórum e, item a item, aprovado, rejeitado, eleição realizada, informado, adiado ou retirado, com os votos e um resumo. Ligue a ata, a lista de presença, o registro de votação e o ato que saiu de cada item.'),
          tk('SEM QUÓRUM — nada se decide: cada item fica adiado ou sai da pauta.'),
          tk('CORRIGIR — resultado já publicado se corrige com motivo, e a correção também fica no histórico.'),
        ),
        list(
          tk('NA PÁGINA DO EVENTO — quem pode ver o evento vê a convocação, a pauta com quantos dias de antecedência ela saiu e, depois, a presença e o que se decidiu em cada item.'),
          tk('DOCUMENTOS — edital, ata e lista vêm do acervo, publicados. Documento restrito aparece com um cadeado e abre só para quem pode ver.'),
          tk('DATA — a reunião não pode ser marcada antes da própria convocação, e depois de registrado o resultado a data não muda mais.'),
        ),
        tip(tk('Publique o edital no acervo antes de convocar: assim a convocação aponta para o documento oficial, numerado, que ninguém altera depois.')),
      ],
    },
    {
      id: 'federacao-comentarios',
      flags: ['federations'],
      title: tk('Comentários nos documentos e eventos da federação'),
      summary: tk('Comentar, responder oficialmente, denunciar e moderar, e abrir uma consulta pública com prazo.'),
      keywords: ['federação', 'comentário', 'comentar', 'denunciar', 'denúncia', 'moderação', 'ocultar', 'resposta oficial', 'consulta pública', 'prazo', 'acervo', 'agenda'],
      blocks: [
        p(tk('Documento publicado do acervo e evento da agenda têm comentários no fim da página. Comenta quem tem conta e pode ler aquele conteúdo: no documento só para filiados, só os filiados e a equipe. O comentário é público, com o nome da pessoa.')),
        list(
          tk('RESPOSTA OFICIAL — quem cuida do acervo (ou administra a federação) responde em nome da federação, em destaque, e quem comentou é avisado.'),
          tk('DENUNCIAR — "Denunciar", com o motivo. Quem escreveu não sabe quem denunciou; três denúncias de pessoas diferentes ocultam o comentário até a moderação olhar.'),
          tk('OCULTAR E REABRIR — a moderação oculta com motivo (quem escreveu recebe o motivo) e pode reabrir, o que zera as denúncias. A fila fica na Central, na aba Comentários do Acervo oficial (ou da Agenda, sem acervo).'),
          tk('ABERTOS, FECHADOS OU CONSULTA — em cada documento ou evento a equipe escolhe: comentários abertos, fechados ou consulta pública aberta até uma data (até o fim do dia, horário de Brasília). Encerrada, ninguém comenta e o que foi escrito continua à vista.'),
          tk('APAGAR — quem escreveu apaga o próprio comentário a qualquer hora; a resposta oficial a ele sai junto.'),
          tk('DESLIGAR — Configurações → Regras → "Comentários nos documentos e eventos" fecha os comentários da federação inteira.'),
        ),
        tip(tk('Comentário não é recurso nem denúncia formal: para isso existe a ouvidoria, com protocolo e prazo de resposta.')),
      ],
    },
    {
      id: 'federacao-arbitragem',
      flags: ['federations'],
      guias: ['federacao-arbitragem'],
      title: tk('Arbitragem da federação: quadro, escalas, súmulas e diárias'),
      summary: tk('Montar o quadro de árbitros, convocar para os eventos, receber a confirmação e a súmula, avaliar e pagar as diárias.'),
      keywords: ['federação', 'arbitragem', 'árbitro', 'juiz', 'escala', 'convocação', 'convocar', 'súmula', 'diária', 'deslocamento', 'avaliação', 'impedimento', 'conflito de interesse', 'disponibilidade', 'quadro', 'avaliador', 'nível', 'promoção', 'progressão', 'credencial vencida', 'reciclagem', 'carência'],
      blocks: [
        p(tk('Com o módulo Arbitragem ligado (Configurações → Módulos), a seção Arbitragem da Central fica com a diretoria de arbitragem e com a presidência. Nada sobre árbitros é gravado pelo navegador: cada passo passa pelo servidor, que confere quem pode.')),
        steps(
          tk('REGRAS E NÍVEIS — defina os níveis do quadro (com a ordem), o nível mínimo e quantos árbitros cada função pede num evento, a diária e o deslocamento padrão e o prazo para responder à convocação.'),
          tk('QUADRO — "Incluir árbitro": escolha a pessoa na lista de usuários, o nível, as funções que exerce e as credenciais. Inativo ou suspenso não pode ser convocado.'),
          tk('ESCALAS — cada torneio chancelado e cada competição da agenda aparece com a cobertura por função. "Convocar" sugere primeiro quem não tem nenhum alerta e atuou menos. Os alertas (marcou que não pode, outra escala no dia, inscrito como atleta, nível abaixo do mínimo) avisam, mas não barram.'),
          tk('A RESPOSTA — o árbitro confirma ou recusa em Minha área → Federações → Minhas escalas de arbitragem. Se declarar conflito de interesse, só a equipe vê. Quem não respondeu recebe um lembrete na véspera do prazo.'),
          tk('DEPOIS DO EVENTO — "Fechar o evento" marca quem não veio; os demais confirmados ficam como atuaram. O árbitro envia a súmula, e a equipe avalia a atuação em cinco critérios (o árbitro vê a nota e o comentário).'),
          tk('AVALIADOR — escale alguém na função "Avaliador(a) de arbitragem": no evento, ele avalia a equipe pela mesma ficha, em Minha área → escalas → "Avaliar a equipe". Não avalia a si mesmo nem corrige a avaliação de outra pessoa; a equipe vê quem avaliou.'),
          tk('PROGRESSÃO DE NÍVEL — em Regras e níveis, diga o que cada nível pede no nível de baixo: atuações, média das avaliações e meses no nível. O árbitro vê quanto falta e, cumprindo, pede a promoção; a equipe promove ou recusa com motivo no Quadro, e tudo fica no histórico de nível.'),
          tk('VENCIMENTO DA CREDENCIAL — também em Regras e níveis: exigir credencial em dia, avisar antes, dar carência e o que acontece depois (só avisar, não convocar mais, ou não convocar e tirar das escalas futuras). Vale no servidor: a convocação e a confirmação são recusadas, e a varredura diária avisa e libera as escalas. Renovar é passar num curso de reciclagem que emite credencial nova.'),
          tk('DIÁRIAS — marque as pagas, em lote, e baixe a planilha. Com o módulo de contas ligado, a diária paga já entra como despesa de arbitragem, sem lançar de novo.'),
        ),
        list(
          tk('TROCAR OU CANCELAR — "Substituir" troca a pessoa e avisa quem saiu; cancelar uma convocação pede o motivo.'),
          tk('NA PÁGINA PÚBLICA — a aba Competições mostra o quadro de arbitragem com quem está ativo e aceitou aparecer (nome, nível, cidade e foto) e, nos torneios chancelados públicos, quem está confirmado em cada função. Valor, nota, conflito e disponibilidade nunca aparecem.'),
          tk('PARA O ÁRBITRO — em Minhas escalas: responder, ver a equipe do evento (se a federação permitir), mandar a súmula, conferir avaliação e diária, marcar os dias em que não pode e decidir se aparece no quadro público.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Marque na disponibilidade os dias em que não pode apitar: a convocação mostra o alerta e a equipe escolhe outra pessoa antes de chamar você.')),
      ],
    },
    {
      id: 'federacao-adaptado',
      flags: ['federations'],
      guias: ['federacao-adaptado'],
      title: tk('Pickleball adaptado: categorias, classificação e laudo'),
      summary: tk('Modalidades adaptadas nos torneios chancelados (cadeira de rodas, em pé, deficiência intelectual) e a classificação do atleta pela comissão, com o laudo privado.'),
      keywords: ['federação', 'adaptado', 'paralímpico', 'cadeira de rodas', 'deficiência', 'PcD', 'classificação', 'laudo', 'inclusão', 'acessibilidade'],
      blocks: [
        p(tk('Com o módulo "Pickleball adaptado" ligado (Configurações → Módulos), a aba Adaptado aparece em Competições para a equipe de competições e a presidência. Pedir, classificar, recusar e cancelar passam pelo servidor, que confere quem pode.')),
        steps(
          tk('CATEGORIAS — a federação começa com três (cadeira de rodas, em pé e deficiência intelectual) e pode renomear, descrever, tirar ou criar as suas, até dez. O código de cada uma fica gravado: renomear mantém quem já foi classificado.'),
          tk('O PEDIDO — o filiado em dia abre a página da federação → Minha filiação → "Pickleball adaptado", escolhe a categoria e envia o laudo médico ou funcional (PDF ou foto, até 5 MB). A comissão é avisada pelo sino.'),
          tk('A DECISÃO — na aba Adaptado, a comissão abre o laudo (cada abertura fica registrada), classifica com uma data de revisão opcional ou recusa com o motivo. Quem pediu não decide o próprio pedido.'),
          tk('NO TORNEIO — no torneio chancelado, quem organiza marca a modalidade como adaptada e escolhe a categoria. "Conferir classificação" mostra a situação de cada inscrito (classificado, outra categoria, vencida, em análise ou sem classificação) sem mostrar o laudo.'),
        ),
        list(
          tk('LAUDO PRIVADO — o arquivo sai da pasta do atleta para uma pasta fechada: só ele e a comissão abrem, pelo servidor. Reclassificar troca o laudo e apaga o antigo; cancelar ou recusar apaga o laudo do pedido.'),
          tk('REVISÃO — a varredura diária avisa o atleta antes da data de revisão e quando ela passa. Pedido em análise não tira a classificação que a pessoa já tem.'),
          tk('NA PÁGINA PÚBLICA — a aba Competições mostra as categorias adaptadas e como pedir. Ninguém de fora vê quem é classificado.'),
        ),
        link('/federacoes', tk('Ver as federações')),
      ],
    },
    {
      id: 'federacao-licencas',
      flags: ['federations'],
      guias: ['federacao-licencas', 'federacao-minha-licenca'],
      title: tk('Licença de professor da federação e o selo no perfil'),
      summary: tk('Níveis com curso de formação, horas de atualização por ano e renovação; o professor licenciado ganha o selo "Professor credenciado" no perfil da plataforma.'),
      keywords: ['federação', 'licença', 'professor', 'credenciado', 'credenciamento', 'selo', 'renovação', 'nível', 'horas de atualização', 'curso de formação'],
      blocks: [
        p(tk('Com o módulo "Licença de professor" ligado (Configurações → Módulos), a seção Professores da Central fica com a equipe de cursos e com a presidência. Pedir, conceder, renovar, suspender e cassar passam pelo servidor, que confere os requisitos e quem pode.')),
        steps(
          tk('NÍVEIS DA LICENÇA — para cada nível: se exige a credencial do curso de formação (o curso da federação com o mesmo nome do nível), quantas horas de atualização nos últimos 12 meses e por quantos meses a licença vale. Mudar um nível não muda licença já concedida.'),
          tk('O PEDIDO — o professor pede em Minha área → Federações → "Licença de professor e proteção de menores", vendo o que já cumpre. A equipe também pode conceder direto, em "Conceder licença".'),
          tk('A ANÁLISE — "Analisar" mostra a credencial, as horas e a proteção de menores conferidas pelo servidor. Faltando o curso ou as horas, dá para conceder com dispensa e motivo, que fica na licença e na auditoria. A proteção de menores, quando ligada, não se dispensa. Ninguém concede a própria licença.'),
          tk('A RENOVAÇÃO — um mês antes do vencimento o professor é avisado e pede a renovação; vencida, o selo sai do perfil até a federação renovar.'),
        ),
        list(
          tk('O SELO — "Professor credenciado pela FGP" (com a sigla da federação) aparece no perfil de professor enquanto a licença vale. O professor pode escondê-lo em Minha área.'),
          tk('NA PÁGINA PÚBLICA — a aba Cursos lista os professores credenciados, com o nível e a validade.'),
          tk('SUSPENDER E CASSAR — pedem motivo, avisam o professor e tiram o selo; a reativação devolve o selo enquanto a licença valer.'),
        ),
        link('/federacoes', tk('Ver as federações')),
      ],
    },
    {
      id: 'federacao-protecao-menores',
      flags: ['federations'],
      guias: ['federacao-protecao', 'federacao-minha-licenca'],
      title: tk('Proteção de menores na federação: curso, certidão e denúncias'),
      summary: tk('No modelo SafeSport: quem trabalha com crianças e adolescentes precisa de curso de proteção válido e certidão de antecedentes conferida; a denúncia de proteção é prioritária e de acesso restrito.'),
      keywords: ['federação', 'proteção', 'menores', 'criança', 'adolescente', 'safesport', 'safe play', 'certidão', 'antecedentes', 'denúncia', 'ouvidoria', 'abuso', 'disque 100', 'conselho tutelar'],
      blocks: [
        p(tk('Com o módulo "Proteção de menores" ligado, a seção de mesmo nome da Central fica só com quem tem a permissão de proteção de menores e com o admin master. Nem a disciplina nem a ouvidoria comum veem o que está lá.')),
        steps(
          tk('REGRAS — escolha quem precisa estar em dia (professores licenciados, árbitros do quadro, diretores de torneio) e por quantos meses a certidão vale a partir da emissão.'),
          tk('O CURSO — é um curso da federação do tipo "Proteção de menores". Quem é aprovado recebe a credencial, e ela vale pelo prazo do curso.'),
          tk('A CERTIDÃO — a pessoa envia a certidão de antecedentes em Minha área → Federações. O responsável confere o arquivo e decide; registrada a decisão, o arquivo é apagado e a federação guarda só a data, a validade e quem conferiu.'),
          tk('O EFEITO — sem curso e certidão em dia, a escala de arbitragem, a licença de professor e a chancela com diretor de torneio são recusadas. Um mês antes de vencer, a pessoa é avisada.'),
        ),
        list(
          tk('A DENÚNCIA — na página pública da federação, aba Contato, a ouvidoria tem o assunto "Proteção de criança ou adolescente". Ela vai direto ao responsável, com prioridade, e aparece em "Precisa de você" de quem cuida da proteção.'),
          tk('RISCO AGORA — se a criança ou o adolescente corre perigo, ligue 190. Violação de direitos também pode ser denunciada no Disque 100 ou ao Conselho Tutelar.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('A denúncia anônima não leva o nome de quem denunciou; o protocolo serve para acompanhar a resposta.')),
      ],
    },
    {
      id: 'federacao-regularidade',
      flags: ['federations'],
      guias: ['federacao-regularidade', 'federacao-minha-regularidade'],
      title: tk('Regularidade do filiado: documentos com validade, nível oficial, autorizações e seguro'),
      summary: tk('Atestado que vence, nível atribuído pela federação com pedido de revisão, uso de imagem e o seguro esportivo com o registro de ocorrências.'),
      keywords: ['federação', 'atestado', 'atestado médico', 'validade', 'documento vencido', 'nível oficial', 'revisão de nível', 'LGPD', 'consentimento', 'uso de imagem', 'seguro', 'apólice', 'ocorrência', 'lesão', 'acidente', 'sinistro'],
      blocks: [
        p(tk('Quatro coisas que dizem se o filiado está em dia além da anuidade. Tudo o que muda a situação de alguém (validade, nível, autorizações, ocorrências) é gravado pelo servidor, com registro.')),
        steps(
          tk('VALIDADE DOS DOCUMENTOS — em Configurações → Planos, cada documento exigido ganha um prazo (3 meses a 5 anos, ou "não vence"). Ao aceitar, a secretaria confirma a data sugerida. A pessoa recebe aviso 30 e 7 dias antes e no dia; vencido, a pasta e a lista de filiados mostram "Documento vencido" e a pessoa manda o novo em Minha filiação.'),
          tk('TRAVA OPCIONAL — em Configurações → Regras, "Documento vencido impede a inscrição em torneio só para filiados". Desligada, todo mundo é avisado, mas nada trava.'),
          tk('NÍVEL OFICIAL — a escala é da federação (Configurações → Regras; padrão 2.5 a 5.5+). Na pasta do filiado, "Definir o nível" pede o motivo, que vai no aviso ao atleta e fica no histórico. A régua da plataforma aparece só como sugestão. O atleta pode pedir revisão em Minha filiação; a equipe aceita (definindo o nível) ou mantém, sempre com motivo.'),
          tk('AUTORIZAÇÕES — uso de imagem, novidades e compartilhamento com a confederação, mais até cinco próprias da federação. A pessoa marca no pedido de filiação e muda quando quiser em Minha filiação; cada mudança fica registrada com a data. A pasta do filiado mostra o que ela autorizou.'),
          tk('SEGURO E OCORRÊNCIAS — com o módulo ligado, a presidência cadastra a apólice (seguradora, vigência, quem está coberto, como acionar). O filiado vê se está coberto e registra uma ocorrência (lesão, acidente, mal súbito); a equipe também registra e acompanha: registrada, seguro acionado (com o número do sinistro) e encerrada.'),
        ),
        list(
          tk('NA CARTEIRINHA — o nível oficial só aparece na verificação pública se a federação ligar essa opção nas Regras.'),
          tk('QUEM VÊ A OCORRÊNCIA — o atleta (ou o responsável), quem registrou e a equipe de filiados, competições e presidência. Ninguém mais.'),
          tk('EXCLUSÃO DE CONTA — a ocorrência fica para o sinistro em andamento, mas sem o nome e sem o relato de saúde.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Para o atestado médico, um prazo de 1 ano costuma bastar: a pessoa é lembrada antes de vencer e manda o novo sem precisar de cobrança.')),
      ],
    },
    {
      id: 'federacao-seguro-termo-certificado',
      flags: ['federations'],
      guias: ['federacao-seguro-termo-certificado'],
      title: tk('Termo do seguro e certificado de seguro para eventos'),
      summary: tk('O aceite eletrônico do termo do seguro na filiação e na renovação, e o certificado com QR que clubes e arenas filiados pedem para um evento.'),
      keywords: ['federação', 'seguro', 'termo', 'aceite', 'apólice', 'certificado', 'certificado de seguro', 'evento', 'QR', 'verificação', 'clube', 'arena', 'renovação'],
      blocks: [
        p(tk('Com o módulo "Seguro e ocorrências" ligado e a apólice cadastrada, a federação pode pedir o aceite do termo do seguro e emitir certificados de seguro para eventos. Tudo é gravado pelo servidor.')),
        steps(
          tk('O TERMO — em Filiados → Seguro e ocorrências, "Editar a apólice", ligue "Pedir o aceite do termo" e escreva o texto. Se a apólice cobre só os filiados (não os cadastrados), só eles aceitam.'),
          tk('NA FILIAÇÃO E NA RENOVAÇÃO — o pedido mostra o termo e só segue com a caixa marcada; a renovação abre o termo antes de gerar a cobrança. O aceite guarda a versão do texto, a data e quem aceitou (o responsável, no caso de dependente).'),
          tk('TEXTO NOVO — mudar o texto pede um aceite novo. Quem já é filiado vê o aviso em Minha filiação e aceita ali, ou na próxima renovação. A aba mostra quantos filiados em dia já aceitaram a versão de hoje.'),
          tk('O CERTIFICADO — quem gere um clube ou uma arena filiada pede na parte Federação da gestão: nome do evento, local, cidade, datas (até 31 dias) e quantas pessoas. A equipe de filiados recebe o aviso.'),
          tk('EMITIR — na aba Seguro e ocorrências, "Emitir" só funciona se a apólice estiver em vigor e cobrir todas as datas do evento. O certificado sai com a apólice, o período e um QR; quem pediu é avisado e imprime ou mostra o QR.'),
          tk('RECUSAR OU CANCELAR — sempre com motivo, que vai no aviso. O certificado cancelado continua no QR, mas a verificação passa a dizer que foi cancelado.'),
        ),
        list(
          tk('A VERIFICAÇÃO — quem recebe o certificado abre o QR, sem conta: vê se é válido, o evento, a organização, as datas e a seguradora. Depois do evento, diz "Evento já encerrado".'),
          tk('QUEM VÊ OS PEDIDOS — quem gere a organização e a equipe de filiados e a presidência. O financeiro não.'),
          tk('QUEM EMITE — a equipe de filiados ou a presidência, nunca quem também gere a organização que pediu.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Escreva o termo em frases curtas: o que o seguro cobre, o que não cobre e como acionar. Ele aparece inteiro antes do aceite.')),
      ],
    },
    {
      id: 'federacao-pix-automatico',
      flags: ['federations'],
      title: tk('Pix com confirmação automática'),
      summary: tk('Ligar o Mercado Pago ou o Asaas da federação para que cada cobrança fique paga sozinha quando o banco confirma.'),
      keywords: ['federação', 'pix', 'pagamento', 'cobrança', 'confirmação automática', 'baixa automática', 'mercado pago', 'asaas', 'webhook', 'financeiro'],
      blocks: [
        p(tk('Sem nada configurado, a cobrança da federação usa o Pix da chave cadastrada e o financeiro confirma depois do "Já paguei". Com a confirmação automática, cada cobrança ganha um Pix próprio no provedor da federação e fica paga sozinha.')),
        steps(
          tk('LIGAR — na Central, Configurações → Recebimento, em "Confirmação automática", escolha o Mercado Pago ou o Asaas e cole a chave da conta da federação. A plataforma confere a chave com o provedor antes de salvar.'),
          tk('ASAAS — o aviso de pagamento é cadastrado sozinho; se não der, a tela mostra o endereço do webhook para colar no Asaas. O Asaas exige o CPF de quem paga: ligue "Pedir o CPF na filiação" nas regras.'),
          tk('QUEM PAGA — abre a cobrança e vê o Pix com o aviso "Confirmação automática". Pago, a filiação ativa (ou o curso, a multa, a taxa de chancela) na hora, com o mesmo aviso de sempre.'),
          tk('NÃO CHEGOU? — "Já paguei — conferir agora" pergunta ao provedor na hora.'),
        ),
        list(
          tk('A CHAVE — fica só no servidor. Ninguém a vê de novo, nem a equipe: a tela mostra só o fim dela.'),
          tk('O DINHEIRO — cai direto na conta da federação no provedor; as taxas são as do provedor. A plataforma não intermedeia.'),
          tk('SE O PROVEDOR CAIR — a cobrança mostra o Pix da chave da federação e o financeiro confirma como antes.'),
          tk('ESTORNO — devolução de dinheiro é feita no provedor; a cobrança na plataforma o financeiro acerta à mão.'),
        ),
        link('/federacoes', tk('Ver as federações')),
      ],
    },
    {
      id: 'federacao-dupr',
      flags: ['federations'],
      title: tk('Resultados dos torneios chancelados no DUPR'),
      summary: tk('Baixar a planilha de partidas do torneio chancelado no formato do DUPR e subir na conta DUPR da federação.'),
      keywords: ['federação', 'dupr', 'planilha', 'csv', 'resultados', 'chancela', 'torneio', 'rating'],
      blocks: [
        p(tk('Cada torneio chancelado ganha a "Planilha DUPR" em Central → Competições → Chancelas. É o mesmo formato de importação de partidas que a plataforma já usa, com o placar de cada game.')),
        steps(
          tk('BAIXAR — toque em "Planilha DUPR" no torneio chancelado. Vão as partidas com placar em que todos os jogadores têm o ID DUPR no perfil.'),
          tk('QUEM FALTA — a tela diz os nomes sem ID DUPR; peça que eles informem o ID no perfil e baixe de novo.'),
          tk('SUBIR — na conta DUPR da federação (clube ou parceiro), use a importação de partidas e envie o arquivo.'),
        ),
        list(
          tk('UM REMETENTE — as partidas de torneio chancelado saem da exportação geral da plataforma: quem manda é a federação, para o mesmo jogo não entrar duas vezes.'),
          tk('ENVIO AUTOMÁTICO — mandar direto, sem planilha, depende de acesso de parceiro à API do DUPR, que o DUPR concede caso a caso.'),
        ),
        link('/federacoes', tk('Ver as federações')),
      ],
    },
    {
      id: 'federacao-cobranca-dividida',
      flags: ['federations'],
      title: tk('Cobrança dividida e troca de plano'),
      summary: tk('Repassar ao clube e à confederação a parte deles em cada filiação paga, e o filiado trocar para um plano mais caro pagando só a diferença.'),
      keywords: ['federação', 'repasse', 'cobrança dividida', 'confederação', 'clube', 'troca de plano', 'upgrade', 'diferença'],
      blocks: [
        p(tk('O filiado faz um pagamento só, à federação. No plano, a federação diz quanto vai para o clube que o filiado representa e quanto vai para a confederação.')),
        steps(
          tk('PORCENTAGENS — em Central → Configurações → Planos, abra o plano de filiado e preencha "Ao clube (%)" e "À confederação (%)". Cada parte vai até 50%, e as duas juntas até 90%.'),
          tk('A REPASSAR — confirmado o pagamento, cada parte aparece em Financeiro → Recebidos → Repasses. Clube que não é filiado à federação e federação sem confederação não recebem: a parte fica com a federação.'),
          tk('REPASSADO — faça a transferência e toque em "Marcar repassado". Aí o repasse entra nas contas, como despesa da federação e receita da confederação. Marcou por engano? "Desfazer", com o motivo.'),
        ),
        list(
          tk('TROCA DE PLANO — com a filiação em dia, o filiado toca em "Trocar de plano" na aba Minha filiação e paga só a diferença para um plano mais caro do mesmo período. A validade continua a mesma.'),
          tk('PLANO MAIS BARATO — a renovação segue no mesmo plano; para descer de plano, fale com a federação.'),
          tk('PERÍODO FECHADO — depois da prestação de contas enviada, o repasse daquele período não muda.'),
        ),
        link('/federacoes', tk('Ver as federações')),
      ],
    },
    {
      id: 'federacao-carteira-celular',
      flags: ['federations'],
      title: tk('Carteirinha na carteira do celular'),
      summary: tk('Adicionar a carteirinha ao Apple Wallet ou ao Google Wallet; ela se atualiza sozinha quando a filiação muda.'),
      keywords: ['federação', 'carteirinha', 'apple wallet', 'google wallet', 'carteira', 'celular', 'iphone', 'android', 'filiação'],
      blocks: [
        p(tk('Além da carteirinha digital da plataforma, o filiado pode guardá-la na carteira do próprio celular, ao lado dos cartões e ingressos — abre sem internet e sem entrar no app.')),
        steps(
          tk('ADICIONAR — abra a carteirinha (Minha filiação → Carteirinha digital) e toque em "Adicionar ao Apple Wallet" ou "Adicionar ao Google Wallet".'),
          tk('SEMPRE EM DIA — renovou, venceu ou foi suspensa: a carteirinha na carteira muda sozinha. O QR leva à mesma verificação pública de sempre.'),
          tk('SÓ VOCÊ — os botões aparecem só para o titular (ou para o responsável, no caso de dependente).'),
        ),
        list(
          tk('NÃO APARECEU O BOTÃO? — a plataforma ainda não configurou a carteira daquele celular; a carteirinha digital continua valendo igual.'),
          tk('ADMIN DA PLATAFORMA — as credenciais (emissor do Google e Pass Type ID da Apple) ficam em Painel admin → Federações → Configuração → Carteira do celular. Só o servidor as guarda.'),
        ),
        link('/federacoes', tk('Ver as federações')),
      ],
    },
    {
      id: 'federacao-contas',
      flags: ['federations'],
      guias: ['federacao-contas'],
      title: tk('Orçamento e prestação de contas da federação'),
      summary: tk('O orçamento do ano, os lançamentos, o orçado × realizado, o parecer do conselho fiscal e as contas publicadas na transparência.'),
      keywords: ['federação', 'orçamento', 'prestação de contas', 'contas', 'balanço', 'demonstrações', 'conselho fiscal', 'parecer', 'receita', 'despesa', 'lançamento', 'estorno', 'transparência', 'lei geral do esporte', 'prazo'],
      blocks: [
        p(tk('Com o módulo "Orçamento e prestação de contas" ligado, a seção Contas fica com o financeiro e a presidência (que preparam) e com o conselho fiscal (que lê tudo e dá o parecer). Filiado e visitante só veem o que foi publicado.')),
        steps(
          tk('ORÇAMENTO — em Contas → Orçamento, preencha o ano por categoria de receita e de despesa (o realizado do ano anterior aparece ao lado), envie, aprove (pode ligar a reunião da agenda que aprovou) e publique. Mexer depois de aprovado é reformular, com motivo.'),
          tk('LANÇAMENTOS — "Novo lançamento" para o que não passa pela plataforma: data (nunca no futuro), categoria, valor, contraparte e o comprovante. As filiações, cursos e multas pagos pelo Pix já entram sozinhos, e as diárias pagas da arbitragem também. Lançamento não se apaga: estorna-se com motivo.'),
          tk('EXTRATO — "Importar extrato" lê o arquivo do banco (OFX, o "extrato para programas financeiros", ou planilha CSV): crédito vira receita, débito vira despesa, e você confere a categoria de cada movimento antes de importar. O que já está no livro, no futuro ou em período fechado chega desmarcado; importar o mesmo extrato de novo não duplica. Desmarque os Pix que a plataforma já lançou sozinha.'),
          tk('VISÃO GERAL — o ano mês a mês e o orçado × realizado por categoria, com aviso perto do limite e quando estoura.'),
          tk('PRESTAÇÃO DE CONTAS — abra o período (o ano ou um trimestre), anexe as demonstrações (balanço, resultado, fluxo de caixa e notas) e envie ao conselho: os totais ficam congelados e ninguém lança mais naquele período.'),
          tk('PARECER — o conselho fiscal recebe o aviso e dá o parecer (pela aprovação, com ressalvas ou pela rejeição) com o texto. Depois, se houver, registre a assembleia que votou as contas.'),
          tk('PUBLICAR — com o parecer, "Publicar na transparência". Com o acervo ligado saem dois atos numerados: as demonstrações e o parecer.'),
        ),
        list(
          tk('PRAZO — a prestação do ano anterior deve estar publicada até o último dia útil de abril. A partir de março, a faixa "Precisa de você" lembra.'),
          tk('NA PÁGINA PÚBLICA — aba Documentos: os orçamentos e as prestações publicados, sempre o retrato aprovado, e a remuneração dos dirigentes informada em Página pública → Transparência.'),
          tk('REABRIR — a prestação enviada volta a rascunho, com motivo, só antes do parecer.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Nomeie o conselho fiscal em Equipe com o cargo "Conselho fiscal": ele ganha a leitura das contas e o botão do parecer, sem poder lançar nada.')),
      ],
    },
    {
      id: 'federacao-eleicoes',
      flags: ['federations'],
      guias: ['federacao-eleicao', 'federacao-votar'],
      title: tk('Eleições na federação: edital, chapas e voto secreto'),
      summary: tk('Preparar o edital, registrar chapas, impugnar, votar pelo aplicativo com sigilo e publicar o resultado.'),
      keywords: ['federação', 'eleição', 'eleições', 'votar', 'voto', 'voto secreto', 'chapa', 'candidato', 'edital', 'colégio eleitoral', 'comissão eleitoral', 'impugnação', 'apoio', 'apuração', 'resultado', 'posse', 'comprovante'],
      blocks: [
        p(tk('Com o módulo Eleições ligado, a presidência prepara a eleição na Central e a comissão eleitoral conduz. O voto é secreto por construção: a cédula guardada não tem nome nem conta, e a lista de quem votou fica separada dela.')),
        steps(
          tk('PREPARAR — Central → Eleições → "Nova eleição": os cargos (chapa ou individual, vagas, mínimo de cada sexo), o calendário (edital, registro de chapas, impugnação, defesa, votação, resultado e posse), o colégio eleitoral com os pesos de atletas, professores, árbitros, clubes e arenas (a prévia mostra quantos votam e se os atletas têm ao menos 1/3) e a comissão.'),
          tk('PUBLICAR O EDITAL — os filiados são avisados e, com o acervo ligado, o edital sai numerado. Depois disso, só o calendário e o colégio mudam, com motivo.'),
          tk('CHAPAS — o filiado em dia registra a chapa na aba Eleições da página da federação e compartilha o link de apoio, se o edital pedir apoios. A comissão aceita ou indefere, com alertas de menos de 30% de mulheres e de recondução.'),
          tk('IMPUGNAR — qualquer filiado pode impugnar uma chapa aceita, com o motivo; a chapa se defende no prazo e a comissão julga depois da defesa.'),
          tk('VOTAR — na data e hora do edital a comissão abre a votação e o colégio é congelado: quem não está em dia nesse momento não vota. O filiado vota na aba Eleições, um cargo por tela, revisa, confirma e guarda o comprovante, que prova que o voto entrou, nunca em quem.'),
          tk('APURAR E PUBLICAR — encerrada a votação, a comissão apura (com os votos da mesa, se for presencial ou mista) e publica o resultado e a ata. A presidência pode levar os eleitos para a governança da página.'),
        ),
        list(
          tk('DURANTE A VOTAÇÃO — aparece só a participação em percentual; não existe parcial.'),
          tk('CLUBES E ARENAS — votam pelo representante que pediu a filiação. Dependentes não votam.'),
          tk('CANCELAR — só a presidência, com motivo, e todos os filiados são avisados.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Marque as datas do edital também na agenda da federação: quem segue recebe o aviso e põe no calendário do celular.')),
      ],
    },
    {
      id: 'federacao-selecao',
      flags: ['federations'],
      guias: ['federacao-convocacao', 'federacao-editais', 'federacao-edital-inscricao'],
      title: tk('Seleção estadual e editais de apoio ao atleta'),
      summary: tk('Convocar a delegação para os campeonatos nacionais e abrir editais de auxílio-viagem, bolsa ou material, com recurso e pagamento nas contas.'),
      keywords: ['federação', 'seleção', 'convocação', 'delegação', 'suplente', 'brasileiro', 'uniforme', 'edital', 'auxílio-viagem', 'bolsa', 'apoio', 'recurso', 'contemplado'],
      blocks: [
        p(tk('Com os módulos Seleção e delegações e Editais de apoio ao atleta ligados, a federação ganha a seção Seleção e editais na Central. A equipe de competições conduz; o financeiro vê os custos e registra os pagamentos.')),
        steps(
          tk('CONVOCAR — Central → Seleção e editais → Convocações → "Nova convocação": campeonato, datas, local e quem é convocado — pelo ranking oficial de um ano (as categorias e quantos por categoria) ou a dedo. Diga os documentos de viagem, se pede o tamanho do uniforme e o prazo para responder.'),
          tk('PUBLICAR — os melhores de cada categoria recebem o convite e respondem em Minha área → Federações. Quem recusa, não responde no prazo ou é cancelado com motivo dá a vaga ao próximo do ranking sozinho. A dedo, convoque cada pessoa pela lista de usuários, com a categoria ou função (técnico, chefe de delegação).'),
          tk('ACOMPANHAR — confira os documentos de viagem de cada convocado, o uniforme e a anotação da comissão. "Fechar delegação" encerra os convites em aberto e avisa quem aceitou.'),
          tk('CUSTOS — passagens, hospedagem e inscrição ficam na convocação. Quando o financeiro marca a data do pagamento, o custo entra nas contas como despesa de viagem, sem lançar de novo.'),
          tk('EDITAL — Editais → "Novo edital": tipo de apoio, vagas, valor, critérios, período de inscrição, documentos pedidos, dias para recurso e se é só para filiados em dia. Publicado, as regras não mudam; só o prazo de inscrição pode ser estendido, com motivo.'),
          tk('INSCRIÇÃO E RESULTADO — o atleta se inscreve na aba Competições da federação, com a justificativa e os arquivos. No fim do prazo o edital passa para análise; a equipe decide cada inscrição (com motivo, se não contemplar) e publica o resultado, que abre o prazo de recurso.'),
          tk('RECURSO E PAGAMENTO — quem não foi contemplado pode recorrer no prazo; a equipe julga e a pessoa é avisada. O financeiro registra o pagamento de cada contemplado, que entra nas contas e na prestação pública. Com os recursos julgados e o prazo vencido, o edital é encerrado.'),
        ),
        list(
          tk('NA PÁGINA — a convocação publicada mostra a delegação por categoria; o edital mostra as regras e, depois do resultado, os contemplados. Nenhum dos dois mostra conta, documento ou anotação de ninguém.'),
          tk('PRIVACIDADE — os documentos da inscrição ficam na pasta do atleta e só a equipe de competições os abre. O financeiro não lê os convocados (documentos de viagem e uniforme são dado da pessoa).'),
          tk('ACERVO — com o acervo oficial ligado, o edital publicado vira um ato numerado.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Use a final do circuito (em Chancelas) para convidar os melhores a um torneio; a convocação é para levar a seleção a um campeonato de fora.')),
      ],
    },
    {
      id: 'federacao-conformidade',
      flags: ['federations'],
      title: tk('Conformidade com a Lei Geral do Esporte'),
      summary: tk('A lista que confere estatuto, mandatos, eleição, conselho fiscal, assembleia, contas, orçamento, transparência e participação de mulheres e atletas.'),
      keywords: ['federação', 'conformidade', 'lei geral do esporte', 'lei 14.597', 'governança', 'mandato', 'transparência', 'conselho fiscal', 'estatuto', 'mulheres', 'atletas', 'prestação de contas'],
      blocks: [
        p(tk('Em Central → Indicadores → Conformidade, a presidência vê o que a Lei 14.597/2023 e a boa governança pedem a uma federação, conferido contra o que já está na plataforma. Nada é gravado e nada trava: é um aviso para arrumar a casa.')),
        list(
          tk('O QUE CONFERE — estatuto publicado; ao menos 30% de mulheres na direção; mandato informado, de até 4 anos e em vigor; eleição marcada até 180 dias antes do fim do mandato; conselho fiscal nomeado; assembleia ordinária do ano convocada no prazo do estatuto; contas do ano anterior publicadas; orçamento do ano aprovado; página de transparência; ouvidoria e disciplina; atletas na direção; premiação igual entre gêneros nos torneios chancelados do ano; e o módulo de proteção de crianças e adolescentes ligado.'),
          tk('RESOLVER — cada item diz o fundamento e leva à aba que resolve: governança, equipe, eleições, agenda, contas, acervo, chancelas ou módulos.'),
          tk('PREMIAÇÃO — o organizador declara no pedido de chancela quanto paga em cada gênero. Torneio que não declarou não reprova: o item diz que falta a declaração.'),
          tk('NÃO DEU PARA CONFERIR — se uma informação não carregou, o item diz isso, em vez de reprovar. A plataforma não sabe o que a federação guarda fora dela.'),
        ),
        tip(tk('Comece pelos itens vermelhos que dependem só de cadastro, como o mandato e a quantidade de mulheres na direção: em poucos minutos o placar muda.')),
      ],
    },
    {
      id: 'federacao-administracao',
      flags: ['federations'],
      guias: ['federacao-administracao'],
      title: tk('Contratos de patrocínio e patrimônio da federação'),
      summary: tk('A vigência, as parcelas e as contrapartidas de cada patrocinador, com a receita nas contas; e o inventário com empréstimos e devoluções.'),
      keywords: ['federação', 'patrocínio', 'patrocinador', 'contrato', 'parcela', 'contrapartida', 'vencimento', 'patrimônio', 'inventário', 'bem', 'equipamento', 'empréstimo', 'devolução'],
      blocks: [
        p(tk('Com o módulo Patrocinadores (contratos) ou Patrimônio ligado, a Central ganha a seção Administração. Os contratos ficam com a presidência e o financeiro; o patrimônio, também com a equipe de competições; o conselho fiscal consulta os dois. Só a administração da federação cancela ou apaga.')),
        steps(
          tk('CONTRATO — Administração → Contratos de patrocínio → "Novo contrato": patrocinador, cota, vigência e valor. Divida em parcelas mensais com um toque ou monte à mão, e liste o que a federação prometeu entregar (logo no uniforme, faixa no torneio, post) com o prazo de cada entrega.'),
          tk('RECEBER — quando o dinheiro cair, marque a parcela como recebida com a data. Ela entra nas contas como receita de patrocínio, sem lançar de novo. Período de contas já fechado não aceita recebimento nem desfazer.'),
          tk('CONTRAPARTIDAS — marque cada entrega feita. O que passou do prazo sem entrega aparece em vermelho e avisa a administração.'),
          tk('AVISOS — a plataforma avisa a administração e o financeiro 30 dias antes do fim do contrato, e o financeiro quando uma parcela vence sem ser recebida. Cada aviso sai uma vez.'),
          tk('PATRIMÔNIO — Administração → Patrimônio → "Novo bem": nome, categoria, quantidade, código, local, estado, data e valor de aquisição.'),
          tk('EMPRESTAR — escolha o bem, a quantidade, para quem vai (clube, arena, evento) e a data para voltar. Na volta, registre a data e o estado em que chegou: chegou com defeito, o bem fica marcado assim. Empréstimo vencido avisa quem emprestou.'),
          tk('BAIXA — bem perdido, doado ou sem uso sai do inventário com motivo e pode ser reativado; o histórico fica. Apagar só o que nunca foi emprestado.'),
        ),
        list(
          tk('PLANILHA — "Baixar planilha (CSV)" no Patrimônio entrega o inventário para a contabilidade e o balanço.'),
          tk('PRIVACIDADE — contratos e patrimônio ficam só na Central. Quem recebe um empréstimo é uma entidade ou evento escrito à mão, nunca uma pessoa da plataforma.'),
        ),
        tip(tk('Cadastre o contrato assim que ele for assinado: as parcelas e as contrapartidas viram a agenda de cobrança e de entrega da federação.')),
      ],
    },
    {
      id: 'federacao-jogo-limpo',
      flags: ['federations'],
      guias: ['federacao-jogo-limpo'],
      title: tk('Jogo limpo: equipamentos homologados e antidopagem'),
      summary: tk('A lista pública de equipamentos que valem nos torneios chancelados e o que a federação publica sobre antidopagem.'),
      keywords: ['federação', 'jogo limpo', 'equipamento', 'homologação', 'homologado', 'descertificado', 'raquete', 'bola', 'rede', 'antidopagem', 'doping', 'ABCD', 'ADEL', 'JogoLimpo'],
      blocks: [
        p(tk('Com o módulo "Equipamentos homologados" ou "Antidopagem" ligado, a página da federação ganha a aba "Jogo limpo" e a Central, a seção de mesmo nome. A equipe de competições cuida da lista; o texto da antidopagem é da administração.')),
        steps(
          tk('EQUIPAMENTOS — Jogo limpo → Equipamentos → "Cadastrar equipamento": tipo, marca, modelo, referência do fabricante e de onde veio o ensaio. A lista é pública, com busca.'),
          tk('SITUAÇÃO — "Mudar situação" troca entre homologado, reprovado e descertificado, com a data e o motivo (o motivo aparece na lista). Cada mudança fica no histórico.'),
          tk('DESCERTIFICAR, NÃO APAGAR — um modelo que deixou de valer continua na lista com a data, para ninguém ser surpreendido no torneio. Só a administração apaga, e só o que entrou por engano.'),
          tk('CONFEDERAÇÃO — a federação estadual filiada mostra também a lista da confederação, marcada como tal.'),
          tk('ANTIDOPAGEM — Jogo limpo → Antidopagem: o texto da página (em branco, vale o padrão do #JogoLimpo), um contato e até cinco links. Os links da ABCD e da Agência Mundial aparecem sempre.'),
        ),
        list(
          tk('TORNEIO CHANCELADO — a página do torneio mostra a lista de equipamentos da federação e as cláusulas-padrão de antidopagem, inclusive a lista de inscritos publicada 30 dias antes.'),
          tk('RELATÓRIO DO DIRETOR — com o módulo ligado, o relatório pede duas confirmações: equipamentos conferidos e cláusulas no regulamento.'),
          tk('SUSPENSÃO POR DOPING — na Disciplina, a suspensão ou a exclusão pode ser marcada como "Cumpre decisão de antidopagem". O efeito é o da suspensão de sempre: a pessoa não se inscreve em torneio "só filiados" até o fim do prazo.'),
          tk('CURSO ADEL — em Cursos, o tipo "Antidopagem (ADEL)" vira credencial com validade, como os demais cursos.'),
        ),
        tip(tk('Comece pelas bolas oficiais dos torneios chancelados: é o equipamento que mais gera dúvida na inscrição.')),
      ],
    },
    {
      id: 'federacao-certidoes-incentivo',
      flags: ['federations'],
      guias: ['federacao-certidoes-incentivo'],
      title: tk('Certidões da federação e Lei de Incentivo'),
      summary: tk('O cofre das certidões negativas, o dossiê do art. 36, o relatório de proteção da infância e os projetos da Lei de Incentivo ao Esporte.'),
      keywords: ['federação', 'regularidade', 'certidão', 'CND', 'FGTS', 'CNDT', 'certidão negativa', 'TCU', 'art. 36', 'dossiê', 'Lei de Incentivo', 'Lei 11.438', 'captação', 'aporte', 'patrocínio', 'doação', 'proteção da infância'],
      blocks: [
        p(tk('Para receber verba pública (convênio, loteria, Lei de Incentivo) a federação precisa provar a regularidade. Com os módulos "Certidões da federação" e "Lei de Incentivo ao Esporte" ligados, a Central ganha a seção "Certidões e incentivo". O financeiro e a administração cuidam; o conselho fiscal vê tudo em leitura.')),
        steps(
          tk('CERTIDÕES — Certidões e incentivo → Certidões → "Anexar certidão": o tipo (CND federal, FGTS, CNDT, estadual, municipal ou outra), o número, a emissão, a validade e o arquivo (PDF ou imagem, até 9 MB).'),
          tk('AVISO — a administração e o financeiro recebem aviso 30, 7 e 1 dia antes de vencer e no dia em que vence. "Anexar a nova" guarda a renovada; a antiga fica no histórico.'),
          tk('CONFORMIDADE — certidão vencida ou faltando (CND federal, FGTS e CNDT) aparece em Indicadores → Conformidade, porque trava o repasse público (Acórdão TCU 2331/2025).'),
          tk('DOSSIÊ DO ART. 36 — na Conformidade, "Dossiê do art. 36" monta uma folha com cada exigência da Lei Geral do Esporte, a situação e onde ela está na Central. Imprima ou salve em PDF.'),
          tk('LEI DE INCENTIVO — Certidões e incentivo → Lei de Incentivo → "Novo projeto": o nome, o processo, o valor aprovado, o prazo de captação e a conta vinculada.'),
          tk('APORTES — "Registrar aporte" a cada depósito de patrocinador ou doador. O aporte entra sozinho em Contas como receita de convênios e repasses; o lançado errado sai por "Estornar", com o motivo.'),
          tk('ETAPAS — captação, execução, prestação de contas (com a data de envio e o protocolo) e encerrado (com o resultado). Voltar uma etapa pede o motivo; projeto sem aporte pode ser cancelado.'),
        ),
        list(
          tk('PRAZO DE CAPTAÇÃO — 30 dias antes do fim, a federação é avisada com quanto já captou, para pedir a prorrogação a tempo.'),
          tk('PERÍODO FECHADO — com a prestação de contas do período já enviada ao conselho fiscal, aporte novo e estorno daquele período são recusados.'),
          tk('PROTEÇÃO DA INFÂNCIA — em Proteção de menores → Relatório anual, a folha com os números do ano: quem trabalha com menores, quantos estão em dia e as denúncias recebidas. Só números, nenhum nome.'),
          tk('ARQUIVOS — a certidão fica numa pasta fechada do servidor e só abre pela Central, para quem pode ver.'),
        ),
        tip(tk('Comece pelas três certidões que todo repasse federal pede: CND federal, FGTS e CNDT.')),
      ],
    },
    {
      id: 'federacao-sedes-copa',
      flags: ['federations'],
      guias: ['federacao-sedes', 'federacao-copa'],
      title: tk('Edital de sede e Copa das Federações'),
      summary: tk('Escolher a sede dos campeonatos com regra pública, e a competição entre as federações estaduais da rede da confederação.'),
      keywords: ['federação', 'confederação', 'sede', 'edital de sede', 'carta de intenção', 'proposta', 'comissão', 'nota', 'copa', 'elenco', 'clube', 'arena'],
      blocks: [
        p(tk('Com o módulo "Edital de sede" ligado, a Central ganha a aba Seleção e editais → Sedes. A Copa das Federações é um módulo só da confederação: Rede nacional → Copa.')),
        steps(
          tk('EDITAL — "Novo edital de sede": o evento, as datas, até quando chegam as cartas e as propostas, o que a sede precisa ter e os critérios de avaliação com peso. Publicado, as regras ficam como foram anunciadas; só os prazos podem ser estendidos, com motivo, e quem já se candidatou é avisado.'),
          tk('CARTA — quem gere um clube ou arena filiado vê o edital no cartão "Federação" da organização e manda a carta de intenção. Edital da confederação recebe carta dos clubes e arenas filiados às estaduais da rede.'),
          tk('SELEÇÃO — a equipe marca quem segue para a proposta. Todos são avisados: os escolhidos com o prazo, os demais de que não seguiram.'),
          tk('PROPOSTA — a escolhida responde a cada critério e anexa planta, fotos e cartas de apoio. Os arquivos ficam na pasta de quem mandou e só quem gere a organização e a equipe da federação abrem.'),
          tk('NOTAS — no prazo, as propostas fecham sozinhas. Cada avaliador dá nota de 0 a 10 em cada critério; a nota da proposta é a média ponderada pelos pesos.'),
          tk('RESULTADO — escolher outra que não a maior nota exige justificativa, que sai publicada. A página mostra a sede escolhida e a nota de cada proposta; quem mandou proposta é avisado.'),
          tk('COPA — a confederação cria a Copa com as categorias e o tamanho do elenco. Aberta, as estaduais da rede são avisadas e inscrevem os filiados em dia em Confederação → Copa das Federações. A confederação aprova ou devolve, com motivo; o elenco aprovado aparece na página e cada atleta é avisado.'),
        ),
        link('/federacoes', tk('Ver as federações')),
        tip(tk('Abra o edital com folga: a sede precisa de tempo para reservar quadras e buscar apoio local.')),
      ],
    },
    {
      id: 'federacao-embaixadores-selo',
      flags: ['federations'],
      guias: ['federacao-embaixadores-selo'],
      title: tk('Embaixadores regionais e selo de clube certificado'),
      summary: tk('Filiados que representam a federação numa região, e o selo que clubes e arenas ganham ao cumprir os critérios da federação.'),
      keywords: ['federação', 'embaixador', 'região', 'código de conduta', 'relatório', 'selo', 'clube certificado', 'certificação', 'arena', 'critérios'],
      blocks: [
        p(tk('Com os módulos "Embaixadores regionais" e "Selo de clube certificado" ligados, a Central ganha a seção "Rede e desenvolvimento". A secretaria e a administração cuidam dela.')),
        steps(
          tk('REGRAS — Rede e desenvolvimento → Embaixadores → Regras do programa: abrir ou fechar as candidaturas, de quantos em quantos meses vem o relatório e o código de conduta. Mudar o texto do código pede a cada embaixador que aceite de novo.'),
          tk('CANDIDATURA — o filiado em dia toca em "Quero ser embaixador" na aba "Minha filiação", diz a região, conta por que quer e aceita o código de conduta.'),
          tk('NOMEAÇÃO — na Central, "Nomear": a região que aparece na página e, se quiser, o fim do mandato. A filiação em dia e, se a federação exige, a proteção de menores são conferidas na hora. Ninguém nomeia a si mesmo.'),
          tk('RELATÓRIO — o embaixador é lembrado quando o relatório vence e manda pela área dele. A equipe lê na Central; atrasado aparece em destaque.'),
          tk('SELO — Rede e desenvolvimento → Selo de clubes → Regras do selo: o nome, a validade em meses e os critérios, cada um obrigatório ou opcional.'),
          tk('PEDIDO — quem gere um clube ou arena filiado pede pelo cartão "Federação" da organização, mandando explicação ou arquivo para cada critério.'),
          tk('DECISÃO — a equipe abre as evidências, marca o que atende e concede, recusa (com o motivo) ou, mais tarde, cassa. Quem gere a organização não decide o próprio selo.'),
        ),
        list(
          tk('PÁGINA PÚBLICA — os embaixadores aparecem na Visão geral com nome, foto e região, nunca com contato. O selo em dia aparece ao lado do nome em "Clubes e arenas".'),
          tk('CONFERÊNCIA AUTOMÁTICA — para arena, a plataforma confere sozinha dois critérios: ter sediado torneio chancelado nos últimos 12 meses e ter professor com licença da federação em dia.'),
          tk('VALIDADE — 30 dias antes de vencer, quem gere a organização é avisado para pedir a renovação; vencido, o selo sai da página sozinho.'),
          tk('ARQUIVOS — a evidência fica na pasta de quem enviou e só a equipe da federação a abre.'),
        ),
        tip(tk('Comece por poucos critérios que a federação consegue conferir de verdade: proteção de menores e professor licenciado.')),
      ],
    },
    {
      id: 'federacao-confederacao',
      flags: ['federations'],
      guias: ['federacao-confederacao'],
      title: tk('Confederação e rede nacional'),
      summary: tk('A confederação tem as federações estaduais como filiadas: ranking nacional, homologação das transferências entre estados e anuidade da rede.'),
      keywords: ['federação', 'confederação', 'nacional', 'estadual', 'rede', 'filiada', 'ranking nacional', 'homologação', 'transferência', 'anuidade', 'repasse'],
      blocks: [
        p(tk('A plataforma marca uma federação como confederação (no Painel admin). A partir daí ela convida as federações estaduais, ou aceita o pedido delas, e a Central das duas ganha uma seção nova: "Rede nacional" na confederação e "Confederação" na estadual. Cada estadual se filia a uma confederação só.')),
        steps(
          tk('FILIAR — a administração da estadual pede em Confederação → "Pedir filiação"; ou a confederação convida em Rede nacional → Federações filiadas → "Convidar". O outro lado aceita ou recusa. Sair ou desfiliar pede motivo, e o histórico fica.'),
          tk('RANKING NACIONAL — os pontos que cada filiada lança pelos torneios chancelados (e os da própria confederação) somam no ranking nacional do ano, na página pública da confederação. Ele segue as mesmas regras do ranking oficial: fecha em 31/01 do ano seguinte e mudar a tabela não é retroativo.'),
          tk('HOMOLOGAÇÃO — quando a troca é entre duas estaduais da mesma confederação, depois que a federação de origem libera, a confederação homologa ou nega com motivo. Sem resposta no prazo das regras (padrão 15 dias), fica homologada. A confederação pode desligar a homologação nas regras.'),
          tk('ANUIDADE — a confederação define nas regras um valor fixo, um valor por filiado ativo e o vencimento, e lança o ano para cada filiada. A estadual declara que pagou; a confederação confirma com a data, reabre ou dispensa com motivo. A paga entra sozinha nas contas das duas: despesa da estadual e receita da confederação.'),
        ),
        list(
          tk('QUEM VÊ — a rede é da administração; a homologação, de quem cuida dos filiados; a anuidade, do financeiro e do conselho fiscal. Ninguém de fora lê os vínculos nem as anuidades.'),
          tk('PÁGINA PÚBLICA — a confederação mostra a aba "Federações filiadas" (só as que têm página pública) e cada filiada leva o selo "Filiada à" com a sigla.'),
          tk('AVISOS — pedido, convite, decisão, homologação e anuidade vencida avisam a outra federação e aparecem em "Precisa de você" na Central.'),
        ),
        tip(tk('Defina as regras da rede antes de lançar a primeira anuidade: o valor é calculado com o número de filiados ativos da estadual no dia do lançamento.')),
      ],
    },
    {
      id: 'federacao-relatorio-anual',
      flags: ['federations'],
      guias: ['federacao-relatorio-anual'],
      title: tk('Relatório anual e planilhas da federação'),
      summary: tk('O retrato do ano para a assembleia, para imprimir ou salvar em PDF, e as planilhas de filiados, resultados, ranking e patrimônio.'),
      keywords: ['federação', 'relatório anual', 'relatório de atividades', 'assembleia', 'PDF', 'imprimir', 'planilha', 'CSV', 'Excel', 'exportar', 'filiados', 'ranking'],
      blocks: [
        p(tk('Em Central → Indicadores → Relatório anual, a administração da federação escolhe o ano e vê o retrato pronto: diretoria, filiados, competições, ranking, cursos, disciplina, finanças e conformidade. Nada é gravado: o relatório sai do que a Central já leu.')),
        list(
          tk('FINANÇAS — com a prestação de contas do ano enviada, valem os números congelados nela. Sem ela, o relatório mostra o que entrou pela plataforma e diz que a prestação ainda não foi enviada.'),
          tk('NÃO CARREGOU — se uma parte não carregou, o relatório diz qual, em vez de mostrar zero. Um zero falso numa assembleia é uma afirmação sobre a federação.'),
          tk('SEM NOMES — disciplina e ouvidoria entram só como contagens.'),
          tk('IMPRIMIR — "Imprimir ou salvar em PDF" abre a impressão do navegador, com a folha limpa e clara.'),
        ),
        steps(
          tk('FILIADOS — Filiados → Cadastro: "Baixar planilha (CSV)" com a lista filtrada, situação de hoje, plano e validade.'),
          tk('RESULTADOS — Competições → Resultados: uma linha por atleta em cada categoria, na ordem de colocação.'),
          tk('RANKING — na aba Ranking da página, quem é da equipe baixa o geral e cada classe do ano escolhido.'),
          tk('PATRIMÔNIO — Administração → Patrimônio, o inventário inteiro.'),
        ),
        tip(tk('As planilhas abrem no Excel e no Google Planilhas com acentos e vírgula decimal. Nenhuma leva telefone, e-mail ou documento de ninguém.')),
      ],
    },
    {
      id: 'mercado-comprar',
      flags: ['marketplace'],
      guias: ['mercado-comprar'],
      title: tk('Comprar no Mercado'),
      summary: tk('Raquetes, bolas e acessórios de atletas, professores, arenas e lojas, com Pix direto a quem vende.'),
      keywords: ['mercado', 'comprar', 'compra', 'carrinho', 'raquete', 'usado', 'pix', 'pedido', 'oferta', 'favorito', 'loja', 'marketplace', 'vender', 'busca salva', 'aviso', 'preço'],
      blocks: [
        p(tk('O Mercado é a vitrine de produtos esportivos do PickleRush. Quem vende pode ser outro atleta, um professor, uma arena ou uma loja aprovada. O pagamento é por Pix, direto para quem vende: a plataforma não recebe nem guarda o seu dinheiro.')),
        steps(
          tk('Abra o Mercado (Comprar) e busque pelo nome, ou navegue pelos departamentos. Os filtros ajudam com marca, estado (novo ou usado), preço, cidade e entrega.'),
          tk('No anúncio, veja fotos, vídeo, ficha técnica e as perguntas já respondidas. Toque em "Adicionar ao carrinho" ou em "Comprar agora".'),
          tk('No carrinho, cada vendedor vira um pedido separado. Escolha a entrega e envie.'),
          tk('Quando o vendedor aceitar, a chave Pix aparece no pedido. Pague, anexe o comprovante se quiser e toque em "Já paguei".'),
          tk('Recebeu? Toque em "Recebi o produto" e avalie quem vendeu.'),
          tk('Tudo de quem compra fica em "Minhas compras" (pedidos, ofertas e vales) e em "Salvos" (favoritos e buscas). O que espera por você aparece também na Minha área.'),
        ),
        list(
          tk('OFERTA — quando o anúncio aceita, "Fazer oferta" manda um valor menor. O vendedor aceita, recusa ou faz uma contraproposta.'),
          tk('PERGUNTAS — pergunte no próprio anúncio. A resposta fica lá para todo mundo ver.'),
          tk('FAVORITOS — o coração guarda o anúncio para depois. Se o preço baixar, você recebe um aviso.'),
          tk('BUSCAS SALVAS — numa busca, toque em "Salvar busca". Quando chegar anúncio novo que combine, chega um aviso (no máximo um por dia por busca). Elas ficam em Buscas salvas, onde dá para desligar o aviso ou apagar.'),
          tk('VISTOS RECENTEMENTE — a vitrine mostra os últimos anúncios que você abriu neste aparelho, para voltar onde parou.'),
          tk('PROBLEMA — se algo deu errado depois de pagar, "Tive um problema" no pedido leva o caso à moderação, que ouve os dois lados.'),
        ),
        link('/mercado', tk('Abrir o Mercado')),
        link('/mercado/pedidos', tk('Minhas compras')),
        link('/mercado/buscas', tk('Buscas salvas')),
        warn(tk('Pague só pelo pedido, para a chave que aparece nele depois do aceite. Desconfie de quem pedir pagamento por fora, em outro aplicativo ou para outra chave.')),
        tip(tk('Anúncio estranho (falsificação, golpe, produto proibido)? Toque em "Denunciar este anúncio". Quem vende não sabe quem denunciou.')),
      ],
    },
    {
      id: 'mercado-vender',
      flags: ['marketplace'],
      guias: ['mercado-vender'],
      title: tk('Vender no Mercado'),
      summary: tk('Anunciar o que você tem parado, receber por Pix e acompanhar as vendas.'),
      keywords: ['mercado', 'vender', 'venda', 'anunciar', 'anúncio', 'pix', 'recebimento', 'professor', 'loja', 'cnpj', 'marketplace'],
      blocks: [
        p(tk('Qualquer pessoa com conta pode vender no Mercado: toque em "Vender" na barra do Mercado ou na seção Mercado da Minha área. O painel é separado das compras, em seções: Resumo, Anúncios, Negociações (vendas, ofertas e perguntas), Divulgação e Minha loja. O professor pode anunciar também como professor (com o selo de professor), e quem gere uma arena, pela arena.')),
        steps(
          tk('Abra o painel e cadastre a sua chave Pix em "Minha loja" → "Recebimento". Sem ela, não dá para aceitar pedidos.'),
          tk('Toque em "Novo anúncio": fotos (a primeira é a capa), o que é, preço e estado, entrega. Dá para salvar como rascunho.'),
          tk('Quando chegar um pedido, aceite ou recuse. Aceito, o comprador vê a sua chave e paga.'),
          tk('Confira o Pix e toque em "Recebi o pagamento". Depois, "Marcar como enviado" (com o rastreio) ou "Pronto para entregar".'),
        ),
        list(
          tk('RESUMO — o que espera por você: vendas, perguntas e ofertas para responder.'),
          tk('VITRINE — a sua página no Mercado, com foto, descrição e avaliações.'),
          tk('ESTOQUE — cada pedido separa as unidades. Se o pedido for cancelado ou expirar, elas voltam ao anúncio.'),
          tk('PROFESSOR — na loja do Painel do professor, "Anunciar no Mercado" abre o anúncio já preenchido com o produto.'),
        ),
        link('/mercado/vender', tk('Vender no Mercado')),
        tip(tk('Tem CNPJ e vende sempre? Peça para abrir uma loja: ela ganha página própria e passa pela aprovação da equipe do PickleRush.')),
        link('/mercado/loja/abrir', tk('Abrir minha loja')),
        warn(tk('A plataforma não cobra comissão e não entra no pagamento. O que for combinado por fora do pedido não tem a mediação da moderação.')),
      ],
    },
    {
      id: 'mercado-cupons-vales',
      flags: ['marketplace'],
      title: tk('Cupons, vale-presente e divulgação no Mercado'),
      summary: tk('Desconto com código, vale-presente da loja para dar de presente e o cartão para compartilhar o anúncio.'),
      keywords: ['mercado', 'cupom', 'desconto', 'código', 'vale', 'vale-presente', 'presente', 'gift card', 'frete grátis', 'compartilhar', 'divulgar', 'cartão', 'whatsapp', 'promoção', 'de por'],
      blocks: [
        p(tk('Quem vende pode criar cupons e vender vales-presente da própria loja. Quem compra aplica o cupom e usa o vale no carrinho, e o desconto é conferido de novo na hora do pedido, com o estoque e o preço de verdade.')),
        list(
          tk('CUPOM — um código da loja: valor em reais, porcentagem ou frete grátis, com pedido mínimo, validade, limite de usos, "uma vez por pessoa" e "só na primeira compra". Cupom marcado como público aparece na loja e no anúncio, com um toque para copiar e no carrinho para aplicar.'),
          tk('PREÇO "DE/POR" — no anúncio, o vendedor pode informar o preço antigo. A vitrine mostra o desconto e o carrinho diz quanto você economizou.'),
          tk('VALE-PRESENTE — compre na página da loja ("Dar vale-presente"), escolha o valor e escreva um recado. Depois de pago, o vale aparece em Vales-presente: mande o código para quem vai ganhar (com o cartão e o QR) ou use você mesmo.'),
          tk('USAR O VALE — quem ganhou digita o código em Vales-presente, e o saldo passa a ser dele. No carrinho da mesma loja, marque o vale: o valor sai do total, e o que sobrar fica para a próxima compra.'),
          tk('CANCELOU? — se o pedido for cancelado ou expirar, o uso do cupom e o saldo do vale voltam.'),
          tk('COMPARTILHAR — "Compartilhar" no anúncio e na loja gera um cartão com foto, preço e QR para mandar no WhatsApp ou postar.'),
        ),
        steps(
          tk('Para vender: em "Vender no Mercado", abra "Cupons e vales".'),
          tk('Crie o cupom (o código não muda depois) ou ligue o vale-presente (precisa do Pix cadastrado) e escolha os valores.'),
          tk('Para premiar alguém, "Emitir vale" gera um vale sem pagamento, com o código para entregar.'),
          tk('Em "Desempenho" ficam as vendas, o ticket médio, os descontos dados e os vales vendidos, com a planilha para baixar.'),
        ),
        link('/mercado/vales', tk('Meus vales-presente')),
        link('/mercado/vender', tk('Vender no Mercado')),
        warn(tk('O vale vale só na loja que o emitiu, e o Pix da compra do vale vai direto para ela, como num pedido comum.')),
      ],
    },
    {
      id: 'vantagens-arena',
      title: tk('Promoções, indicação e pontos numa arena'),
      summary: tk('Descontos divulgados, "indique e ganhe" e o que conta como fidelidade.'),
      keywords: ['promoção', 'cupom', 'desconto', 'código', 'copiar', 'indicação', 'indique e ganhe', 'fui indicado', 'vale', 'pontos', 'fidelidade', 'pesquisa', 'nps', 'banner', 'tela inicial', 'cidade', 'região'],
      blocks: [
        p(tk('Arenas com o marketing ligado podem ter vantagens para quem joga lá. Tudo aparece na própria página da arena:')),
        list(
          tk('PROMOÇÕES — descontos e vales que a arena divulgou, cada um num tíquete com a regra em uma linha (valor mínimo, prazo, uma vez por pessoa). TOQUE NO CÓDIGO para copiar. O desconto aparece no pedido de reserva com um toque para aplicar (ou cole o código); o VALE (uma bebida, uma aula, um brinde) você mostra na recepção.'),
          tk('INDIQUE E GANHE — toque em "Quero meu código" e mande para um amigo; o cartão mostra as regras da arena (quanto cada lado ganha). Quem você indicar digita o seu código no campo "Foi indicado por alguém?" ao pedir a primeira reserva, e a arena credita quando confirmar. Todos os seus códigos ficam no seu Perfil, em "Meus códigos de indicação" (com a Minha área, na seção Perfil e conta).'),
          tk('PONTOS — para quem é membro da arena, cada reserva concluída soma pontos, que a recepção troca por crédito. Seus pontos ficam em "Você nesta arena".'),
          tk('PESQUISA — depois de jogar, a arena pode perguntar de 0 a 10 o quanto você a recomendaria. A nota vai no toque; o comentário é opcional.'),
        ),
        steps(
          tk('Abra a página da arena e veja "Promoções" e "Indique e ganhe".'),
          tk('Na reserva, toque na promoção (ou digite o código) antes de enviar o pedido.'),
          tk('O desconto aparece no valor estimado. Ele é conferido de novo quando a arena confirma.'),
        ),
        link('/arenas', tk('Procurar uma arena')),
        tip(tk('Na TELA INICIAL, "Promoções" mostra as promoções que as arenas da SUA CIDADE escolheram divulgar ali. Pelo seletor ao lado você troca para o seu estado, para outra cidade (se vai viajar) ou para o Brasil todo; a escolha fica guardada. A cidade vem do seu perfil — sem ela, a tela pede que você escolha.')),
        tip(tk('O código de indicação é seu naquela arena: cada arena tem o próprio. Ele não é criado só porque você abriu a página — só quando você pede.')),
        tip(tk('Foi indicado? O campo "Foi indicado por alguém?" aparece no pedido de reserva quando a arena tem o programa ligado (e, se ele vale só para quem nunca reservou ali, na sua primeira reserva). A arena confere o código ao confirmar — se não valer, a reserva mostra o motivo.')),
        warn(tk('O cupom só é contado como usado quando a arena CONFIRMA a reserva. Pedido recusado não gasta o seu cupom.')),
      ],
    },
    {
      id: 'promocoes-plataforma-professores',
      title: tk('Promoções da plataforma e dos professores'),
      summary: tk('Onde achar os cupons, como usar na aula e quando o desconto vale.'),
      keywords: ['promoção', 'promoções', 'cupom', 'código', 'desconto', 'professor', 'aula', 'plataforma', 'campanha', 'vale', 'aula experimental', 'copiar'],
      blocks: [
        p(tk('Além das arenas, a própria plataforma e os professores podem lançar cupons e campanhas. Tudo o que está valendo agora fica em "Promoções" — e, se for da sua região, também na tela inicial.')),
        list(
          tk('DESCONTO NA AULA — o professor dá um percentual ou um valor na aula. Você usa ao pedir a aula.'),
          tk('AULA EXPERIMENTAL — uma aula por conta do professor. Também entra no pedido de aula.'),
          tk('VALES — clínica, brinde, equipamento, evento. Mostre o código ao professor (ou à equipe da plataforma) na hora: eles registram o uso.'),
        ),
        steps(
          tk('Abra "Promoções" (ou a seção Promoções no perfil do professor). TOQUE NO CÓDIGO para copiar.'),
          tk('Para aula: toque em "Usar ao pedir a aula" — o pedido já abre com o cupom. No pedido, os cupons do professor também aparecem para tocar.'),
          tk('O pedido mostra a estimativa com o desconto. O desconto é conferido e aplicado quando o professor CONFIRMA a aula; o valor final aparece na aula, em "Minhas aulas".'),
        ),
        tip(tk('Alguns cupons de professor são "só para alunos" — você os vê se já for aluno dele. Se o cupom não valer (venceu, esgotou, você já usou, é só para alunos), a tela diz o motivo antes de você enviar.')),
        tip(tk('Aula recorrente: o cupom vale para UMA aula (a primeira da série), porque ele conta um uso só.')),
        warn(tk('A aula foi cancelada ou recusada depois de o cupom ser aplicado? O uso volta para você, e dá para usar o cupom de novo noutro pedido.')),
        link('/promocoes', tk('Ver as promoções')),
        link('/minhas-aulas', tk('Minhas aulas')),
      ],
    },
    {
      id: 'planos-arena',
      title: tk('Pacote de horas, saldo e mensalidade numa arena'),
      summary: tk('Comprar horas adiantado, onde conferir o que você tem, e quando é abatido.'),
      keywords: ['pacote', 'horas', 'plano', 'membro', 'saldo', 'carteira', 'mensalidade', 'nível', 'desconto'],
      blocks: [
        p(tk('Arenas com o programa de membros ligado mostram "Planos e vantagens" na página delas, logo depois dos preços. Ali você vê o seu nível, as horas de pacote que restam, o saldo e a mensalidade.')),
        steps(
          tk('Na página da arena, em "Planos e vantagens", toque em "Quero este pacote".'),
          tk('A arena recebe o pedido. Quando ela receber o pagamento, as horas entram na sua carteira daquela arena.'),
          tk('Nas próximas reservas, as horas são abatidas sozinhas do valor — você vê o abatimento no pedido.'),
        ),
        list(
          tk('ONDE CONFERIR — "Minhas reservas → Planos e saldo nas arenas" junta o que você tem em cada arena, e quando o primeiro pacote vence.'),
          tk('QUAL PACOTE SAI PRIMEIRO — o que vence antes. Assim nenhum pacote expira com horas sobrando enquanto outro é gasto.'),
          tk('SALDO — crédito na carteira da arena (de indicação, por exemplo) também é abatido da reserva, depois das horas e dos descontos.'),
        ),
        link('/minhas-reservas', tk('Meus planos e saldo')),
        warn(tk('As horas só saem da carteira quando a arena CONFIRMA a reserva. Pedido recusado não gasta nada.')),
      ],
    },
    {
      id: 'dia-de-jogo',
      title: tk('Participar de um dia de jogo'),
      summary: tk('Como funciona do lado de quem joga.'),
      keywords: ['dia de jogo', 'play', 'americano', 'fila', 'participar', 'simples', 'duplas'],
      guias: ['encontrar-jogo'],
      blocks: [
        p(tk('Dia de jogo é o evento de um dia: o treino, o open play, o americano do clube. Quem organiza cria; você entra como participante.')),
        p(tk('O que você faz depende do formato:')),
        list(
          tk('PLAY — há uma FILA (ordem de participação). Você entra nela, joga, e volta para o fim. A tela mostra a sua posição e quem entra a seguir.'),
          tk('AMERICANO — a grade de jogos é sorteada de uma vez. Você vê as suas partidas e os resultados.'),
          tk('AMERICANO APRIMORADO — como o Play (fila, partida a partida), mas com placar e ranking do dia.'),
        ),
        p(tk('No Play e no Americano aprimorado dá para ficar indisponível por algumas partidas ou até voltar (sem número: fica de fora até tocar em “Voltar a jogar”) e pedir dupla fixa com alguém. No Play você mesmo marca; no Americano aprimorado, quem organiza.')),
        p(tk('Os jogos podem ser de DUPLAS ou de SIMPLES (um contra um) — quem organiza escolhe, quadra a quadra ou no sorteio. Quando o dia tem os dois, são dois rankings do dia, separados, e cada resultado publicado vai para o rating certo: simples para o de simples, duplas para o de duplas.')),
        link('/dia-de-jogo', tk('Ver dias de jogo')),
        tip(tk('Há um TELÃO por dia de jogo, feito para a TV da quadra: mostra quem está jogando, quem entra depois e o ranking do dia.')),
      ],
    },
    {
      // Só aparece com pelo menos um esporte além do pickleball liberado (docs/62 §5C).
      id: 'dia-de-jogo-esportes',
      flags: [...SPORT_FLAGS],
      title: tk('Dia de jogo e convite de outros esportes'),
      summary: tk('Como dizer o esporte do dia de jogo e achar os jogos do seu esporte.'),
      keywords: ['esporte', 'esportes', 'beach tennis', 'tênis', 'dia de jogo', 'procura-se jogo', 'convite', 'ranking', 'nível', 'grupos'],
      blocks: [
        p(tk('O dia de jogo e o convite do Procura-se jogo dizem de qual esporte são. Quem não escolhe nada cria um dia de pickleball, como sempre.')),
        list(
          tk('AO CRIAR — em "Novo dia de jogo" e em "Procuro jogo", escolha o esporte. O campo já vem no seu esporte ativo.'),
          tk('DEPOIS — o esporte muda em "Configurações do dia de jogo", na parte "Como se joga", enquanto o dia não tiver partidas.'),
          tk('NA ARENA — o dia de jogo da arena é do esporte que as quadras escolhidas recebem. Quando elas recebem mais de um, a arena escolhe.'),
        ),
        p(tk('No "Jogar", cada dia e cada convite mostra o selo do esporte. O Procura-se jogo tem o filtro por esporte, que abre no seu esporte ativo. O início sugere só os jogos dos esportes que você marcou no perfil (sem nenhum marcado, os de pickleball). O que você já combinou continua aparecendo, seja qual for o esporte.')),
        p(tk('Formatos, fila, ranking do dia e telão funcionam igual em todo esporte.')),
        p(tk('PLACAR — cada esporte conta do seu jeito. No tênis, no padel e no beach tennis o placar é em games (6-4), e dá para combinar set curto, pro set, melhor de 3 sets ou o 3º set em match tie-break de 10. No badminton, no tênis de mesa e no squash é em pontos, em um ou mais games ou sets. Quem organiza escolhe o formato em "Configurações do dia de jogo", na parte "Como se joga", e ele aparece nas regras do dia. A tela de lançar o resultado já abre no formato escolhido, e um placar diferente do combinado é só avisado: se foi isso que aconteceu na quadra, pode salvar.')),
        p(tk('SIMPLES OU DUPLAS — no tênis de mesa e no squash as partidas começam em simples (um contra um); nos outros esportes, em duplas. É só o ponto de partida: em cada quadra dá para trocar entre "Duplas" e "Simples" antes de criar a partida, e no Americano a escolha aparece no sorteio.')),
        p(tk('NÍVEL — num dia de outro esporte, o sorteio equilibra pelo nível que cada pessoa declarou NAQUELE esporte, no cadastro ou no perfil. Quem ainda não declarou joga normalmente, só entra sem nível na conta. Nos grupos do Play, as faixas e a diferença máxima usam os níveis do esporte, com os nomes dele (categoria, classe, rating), e o nível do convidado avulso é escolhido na mesma lista. Trocar o esporte do dia limpa essas faixas e o nível dos convidados: o nível de um esporte não vale no outro.')),
        p(tk('JOGO ABERTO DA ARENA — o jogo aberto é do esporte que as quadras escolhidas recebem (com mais de um, a arena escolhe) e mostra o selo dele. A faixa de nível é pedida e mostrada com os nomes do esporte, e quem entra é conferido pelo nível que declarou naquele esporte. Quem ainda não declarou pode entrar.')),
        p(tk('ENCONTRAR JOGADORES — escolha o esporte no topo da tela. Nos outros esportes aparece quem marcou o esporte no perfil, com o nível declarado nele, e "Nível parecido" mostra quem está a até um nível do seu.')),
        link('/dia-de-jogo', tk('Ver dias de jogo')),
        link('/encontrar-jogadores', tk('Encontrar jogadores')),
        warn(tk('Quem organiza pode publicar o dia de outro esporte no ranking daquele esporte, separado do pickleball (tela de Ranking, escolhendo o esporte). DUPR e controle de linhas seguem só no pickleball.')),
      ],
    },
    {
      id: 'organizar-dia-de-jogo',
      title: tk('Organizar o seu próprio dia de jogo'),
      summary: tk('Você não precisa ser clube nem arena para organizar.'),
      keywords: ['organizar', 'criar dia de jogo', 'formato', 'quadras', 'simples', 'duplas', 'um contra um'],
      guias: ['criar-dia-de-jogo'],
      blocks: [
        p(tk('Qualquer atleta cria um dia de jogo. Escolha o formato, o número de quadras, a data e quem pode organizar as partidas (só você e quem você nomear, ou qualquer inscrito).')),
        p(tk('Americano e Play estão sempre na lista. Americano aprimorado, Mexicano e Rei da Quadra são formatos opcionais: aparecem quando a plataforma os oferece. Um dia de jogo já criado num deles continua funcionando normalmente, mesmo que o formato deixe de ser oferecido.')),
        p(tk('Cada formato tem um tutorial completo dentro da própria tela — o botão "Como funciona" explica passo a passo, sempre que você quiser.')),
        list(
          tk('SIMPLES OU DUPLAS — no Play e no Americano aprimorado, cada quadra tem "Duplas | Simples": na de simples entram os dois primeiros da fila. No Americano, o tipo se escolhe no sorteio. A partida criada à mão também pode ser dos dois tipos.'),
          tk('RANKING DO DIA — com jogo simples e em duplas no mesmo dia, são duas tabelas, independentes. Uma vitória no simples não soma nas duplas.'),
          tk('NA PUBLICAÇÃO — o simples vai para o rating de simples; as duplas, para o rating e o ranking de duplas.'),
        ),
        p(tk('Administra um clube ou gere uma arena? Nas Configurações do dia, a seção "Clube ou arena" vincula este dia a ele, sem sair do dia e sem criar nada de novo dentro do clube ou da arena. As partidas passam a contar nas estatísticas do clube ou da arena; quem não é de lá joga como convidado e mantém todas as suas estatísticas. O dia vinculado fica sempre público — nunca exclusivo de membros — e você desvincula quando quiser.')),
        link('/dia-de-jogo', tk('Criar um dia de jogo')),
        tip(tk('Se o seu grupo varia (gente chegando e saindo), use Play ou Americano aprimorado. Se é o mesmo grupo do começo ao fim, o Americano é mais simples.')),
      ],
    },
    {
      id: 'controle-de-linhas',
      flags: ['line_control'],
      title: tk('Controle de linhas por câmera'),
      summary: tk('Uma ou várias câmeras por quadra (celular, webcam, câmera de ação) marcam bola fora, saque curto ou na área errada, pé na cozinha no voleio, pé no saque e os dois quiques.'),
      keywords: [
        'câmera', 'linha', 'fora', 'dentro', 'cozinha', 'pé na cozinha', 'voleio', 'arbitragem',
        'celular', 'webcam', 'gopro', 'tripé', 'calibrar', 'central', 'revisar',
        'replay', 'saque', 'telão', 'planilha', 'quadra', 'pé no saque', 'dois quiques', 'saque curto', 'torneio',
      ],
      guias: ['controle-de-linhas-quadras', 'controle-de-linhas-camera', 'controle-de-linhas-central'],
      blocks: [
        p(tk('Quem organiza o dia de jogo (ou o torneio) liga o "Controle de linhas por câmera" QUADRA POR QUADRA, no cartão do dia — até com o jogo em andamento. Cada quadra escolhe quantas câmeras usa: uma pode ter uma câmera e a do lado, cinco. Depois, cada aparelho que vai filmar toca em "Abrir câmera" na quadra dele e escolhe a posição. A central de cada quadra junta o que as câmeras dela viram e mostra cada lance.')),
        list(
          tk('FORA — longa (passou da linha de fundo) ou lateral. Bola que toca a linha é dentro: a câmera mede a borda da marca que a bola deixa no chão.'),
          tk('SAQUE — tem de passar a rede e cair na área em diagonal, além da cozinha. Na linha da cozinha é CURTO (fora); na linha de fundo, na lateral ou na central da área, é dentro.'),
          tk('PÉ NA COZINHA — no voleio, pé na cozinha ou na linha dela, no golpe ou no impulso logo depois (mesmo com a bola já morta). E quem estava na cozinha precisa firmar os dois pés fora dela antes de volear.'),
          tk('PÉ NO SAQUE — no instante do saque, ao menos um pé no chão atrás da linha de fundo, sem tocar nela, e entre as extensões da lateral e da linha central.'),
          tk('DOIS QUIQUES — a devolução do saque e a 3ª bola têm de quicar antes de serem batidas. A câmera só marca quando viu todas as batidas do ponto.'),
        ),
        list(
          tk('QUANTAS CÂMERAS — de 1 a 5. Para começar, uma câmera no FUNDO, atrás da linha de fundo, no alto. Com duas, a melhor dupla é fundo + LATERAL DA REDE (a lateral é a que melhor vê o pé na cozinha). Com quatro, os dois fundos + as duas laterais da rede.'),
          tk('CÂMERA DE CIMA (no centro, apontando para baixo) — ótima para ONDE a bola caiu, mas precisa de 7 a 9 m de altura (ou 4 a 5 m com lente grande-angular linear), não vê bem o momento do quique e não julga o pé na cozinha. Use como complemento.'),
          tk('VÁRIOS CELULARES — cada pessoa usa o próprio celular, entrando com a própria conta (quem participa ou organiza o dia). Também dá para usar a mesma conta em vários aparelhos. Cada um escolhe uma posição diferente; o desenho mostra quais já estão ocupadas.'),
          tk('O VÍDEO NÃO SAI DO APARELHO — só as marcações (dentro/fora, a distância e a hora) vão para a central.'),
          tk('SÓ UMA PARTE DA QUADRA — cada câmera pode vigiar a quadra inteira ou só uma parte (um lado, um fundo, as duas cozinhas, uma cozinha). Escolha em "O que esta câmera vigia": você marca os quatro cantos daquela parte e a câmera só marca lances que caem nela.'),
          tk('ZOOM — na marcação, aproxime com dois dedos ou com o botão +. Os pontos ficam presos na quadra: dar ou tirar zoom não mexe em nenhum. A tela cheia deixa a imagem maior, com os botões por cima dela.'),
        ),
        steps(
          tk('Combine com quem vai filmar qual é o lado A da quadra (por exemplo, o lado da entrada). Todos usam o mesmo desenho.'),
          tk('Em cada aparelho: "Abrir câmera" → escolha a posição → leia "Como posicionar esta câmera" e monte o tripé no lugar e na altura indicados.'),
          tk('Abra a câmera (a traseira, no celular), toque nos quatro pontos da quadra na ordem que o desenho pisca e confira se as linhas azuis caem em cima das linhas da quadra. Segurando o dedo, uma lupa mostra o ponto de perto; "Ajustar os pontos" deixa arrastar cada um.'),
          tk('Toque no 5º ponto que a tela pede (o "T" da linha central com a cozinha): ela diz o erro da calibração em centímetros. Até 3 cm é ótimo; acima de 6 cm, ajuste.'),
          tk('Antes do jogo, "Testar com a bola": ponha a bola parada em cima de uma linha e toque nela — a tela diz a quantos centímetros da linha ela está. Mostre aos jogadores.'),
          tk('Se a bola não for amarela ou verde-limão, toque nela parada no chão para ensinar a cor. Depois, "Começar a analisar".'),
          tk('Na mesa da organização (ou numa TV), abra "Abrir central": as câmeras no ar, com bateria e erro de cada uma, e cada lance, com o que cada câmera viu.'),
        ),
        list(
          tk('REPLAY — toda marcação tem replay em câmera lenta e quadro a quadro, com o rastro da bola e a marca do quique ampliada. Fica só no aparelho que filmou (os 12 mais recentes).'),
          tk('SAQUE — com o detector de pés ligado, o primeiro quique depois do saque é julgado pela área de saque em diagonal: bola na linha da cozinha, no saque, é fora.'),
          tk('BOLA NA LINHA É DENTRO — a câmera mede a marca que a bola deixa no chão; se ela toca a linha, é dentro.'),
          tk('PALAVRA FINAL — na central, quem organiza decide os lances "Revisar" (ou corrige qualquer um). O que as câmeras marcaram não muda; a decisão fica ao lado.'),
          tk('VOZ E TELÃO — "Falar o lance" anuncia só a falta ("Fora!", "Curta!", "Pé no saque!") e vibra o aparelho. No aparelho que filma, "revisar" fica calado, para não parar o ponto. O telão mostra o último lance de cada quadra ligada, e a central baixa a planilha da quadra.'),
        ),
        tip(tk('"Revisar" quer dizer que a distância até a linha é menor que a precisão da câmera, ou que as câmeras discordaram. Aí a decisão volta para a quadra, como sem câmera.')),
        warn(tk('A câmera ajuda; não substitui a regra do jogo. Câmera Wi-Fi não abre direto no navegador (use o OBS Studio com a "Câmera virtual" num computador) e Bluetooth não transmite vídeo.')),
      ],
    },
    {
      id: 'controle-de-linhas-montagem',
      flags: ['line_control'],
      title: tk('Montar o controle de linhas: celular, computador ou OBS'),
      summary: tk('Os quatro jeitos de montar, do celular no alambrado ao estúdio com OBS e câmeras sem fio, e quando usar cada um.'),
      keywords: [
        'montar', 'montagem', 'kit', 'obs', 'obs studio', 'câmera virtual', 'sem fio', 'wi-fi', 'ndi', 'srt',
        'rtsp', 'câmera ip', 'notebook', 'computador', 'pc', 'usb', 'captura', 'hdmi', 'qr', 'celular separado',
      ],
      guias: ['controle-de-linhas-camera', 'controle-de-linhas-central'],
      blocks: [
        p(tk('Na tela do controle de linhas, "Como você vai montar?" mostra os quatro jeitos, com o passo a passo, o que o seu aparelho aguenta e os arranjos que combinam. Quanto mais câmeras e mais estável a ligação, menos lances "revisar".')),
        list(
          tk('UM CELULAR (dia a dia) — um celular num tripé ou no alambrado, atrás do fundo, de 2 a 4 m de altura, no carregador. Monta em 5 minutos; julga melhor a metade de quadra perto da câmera.'),
          tk('VÁRIOS CELULARES (clube e arena) — 2 a 5 celulares, cada um numa posição. Cada um analisa sozinho e só envia as marcações: nada de vídeo pela rede. Na central, cada posição vazia tem um QR que abre o celular já naquela posição.'),
          tk('COMPUTADOR COM CÂMERAS (torneio) — um notebook ou PC recebendo câmeras por cabo (USB ou placa de captura HDMI). É o jeito mais estável: 60 a 120 quadros por segundo, nada depende de bateria. Várias câmeras na mesma tela ("Mais uma câmera nesta tela") ou uma aba por câmera.'),
          tk('ESTÚDIO COM OBS (profissional) — câmeras sem fio (celular com app NDI ou SRT, câmera IP por RTSP, câmera NDI) ou com fio chegando ao OBS Studio, que entrega cada uma ao navegador como câmera. A mesma câmera serve à transmissão.'),
          tk('CÂMERA IP COM A PONTE (arena) — câmeras fixas com cabo de rede (PoE) e um computador ao lado da quadra rodando a go2rtc (grátis), que transforma o vídeo RTSP da câmera para o navegador. No Chrome desse computador, escolha "Câmera IP (ponte local)" e cole o endereço da ponte, por exemplo http://localhost:1984/api/webrtc?src=quadra1. Uma aba por câmera.'),
        ),
        steps(
          tk('Celular dos jogadores ou celular separado? Prefira aparelhos SEPARADOS para o jogo inteiro: o celular do jogador sai da quadra com ele. Celular separado entra com a conta de quem organiza, ou com uma conta incluída como participante do dia.'),
          tk('Sem fio, faça uma rede só para as câmeras: um roteador em 5 GHz perto da quadra, ligado ao computador por cabo. Wi-Fi dividido com o público engasga, e engasgo na hora do lance vira "revisar".'),
          tk('No OBS: uma cena por câmera; Configurações → Vídeo em 1920×1080 a 60 quadros por segundo (o padrão é 30). O OBS entrega UMA câmera virtual por vez: para várias, use uma saída virtual por câmera (plug-in de câmera virtual múltipla ou o "Webcam Input" das ferramentas NDI) ou uma cópia do OBS por câmera.'),
          tk('Ao abrir a câmera, a tela reconhece a fonte (OBS, NDI, celular sem fio, placa de captura) e dá a dica certa para ela.'),
          tk('Antes do jogo, abra a central: cada câmera mostra se está no ar, a bateria, os quadros por segundo e o erro da calibração. Comece quando todas estiverem verdes. O telão mostra quantas câmeras estão analisando e avisa quando um lance está em revisão.'),
        ),
        tip(tk('Notebook pede menos: uma webcam USB num tripé alto atrás do fundo já é melhor que a câmera embutida na tela.')),
        tip(tk('Câmera IP: prefira H.264 a 60 quadros por segundo, obturador rápido (1/1000 s ou mais) e cabo, não Wi-Fi. Usuário e senha da câmera ficam só no arquivo da go2rtc, nunca no PickleRush. No iPhone e no Safari a ponte ainda não abre: use o Chrome num computador.')),
        warn(tk('Bola EXATAMENTE na linha, ao milímetro, como nos grandes torneios, exige câmeras sincronizadas por hardware e software próprio. Aqui, o que fica abaixo da precisão vira "revisar" e a decisão volta para quem organiza.')),
      ],
    },
    {
      id: 'play-grupos',
      title: tk('Dividir o Play em grupos'),
      summary: tk('Grupos por nível ou por tipo de dupla, cada um com a sua fila.'),
      keywords: [
        'grupos', 'play', 'nível', 'turma', 'mista', 'mesmo sexo', 'fila', 'iniciante',
        'convidado', 'avulso', 'revezar', 'prioridade',
      ],
      guias: ['play-grupos'],
      blocks: [
        p(tk('No Play comum há uma fila só: entra quem espera há mais tempo. Com GRUPOS, o dia ganha uma fila por grupo e as partidas saem DENTRO de cada um — iniciantes jogam com iniciantes, as mistas ficam entre si. Quem está sem grupo segue numa fila própria, como sempre foi.')),
        list(
          tk('POR NÍVEL — o grupo tem uma faixa (por exemplo, de 2.0 a 3.5) e só recebe quem está nela. A régua é a mesma de todos os sorteios da plataforma, de 2.0 a 8.0.'),
          tk('POR TIPO DE DUPLA — "mista" monta uma dupla com um homem e uma mulher de cada lado; "mesmo sexo" monta duplas só de homens ou só de mulheres.'),
          tk('DIFERENÇA MÁXIMA — limita a distância de nível entre quem joga a mesma partida, mesmo dentro da faixa.'),
          tk('EXIGIR OU PREFERIR — "exigir" faz o grupo esperar até haver uma partida que cumpra as regras; sem exigir, ele tenta cumpri-las e, se não der, joga assim mesmo, para a quadra não ficar parada por uma preferência.'),
          tk('QUADRAS DO GRUPO — o grupo pode jogar só em certas quadras (a quadra 1 para o avançado, por exemplo).'),
          tk('COMPLETAR COM QUEM ESTÁ SEM GRUPO — quando faltar gente no grupo, ele chama quem não tem grupo, sem tirar ninguém dos outros.'),
          tk('ENTRADA — o grupo pode ser fechado: só a organização coloca gente nele.'),
        ),
        steps(
          tk('No dia de jogo (formato Play), abra o cartão Grupos e escolha um modelo, ou crie do zero.'),
          tk('Toque em "Distribuir por nível": a prévia mostra onde cada pessoa cairia, e nada muda até você confirmar.'),
          tk('Ao inserir um CONVIDADO sem conta, informe o nível e o sexo dele — é o que o coloca no grupo certo.'),
          tk('Numa quadra livre, deixe em "Automático" ou mande um grupo específico para ela.'),
        ),
        p(tk('Quando mais de um grupo está pronto para a mesma quadra, a POLÍTICA decide: por tempo de espera (o grupo cujo primeiro da fila espera há mais), revezando os grupos em círculo, ou por prioridade (a ordem da lista).')),
        p(tk('Um grupo sem partida pronta diz o porquê no próprio cartão: falta gente, falta alguém do sexo que a formação pede, o nível não combina, está em pausa. Ninguém precisa adivinhar.')),
        p(tk('A dupla vinculada só vale entre pessoas do MESMO grupo. A tela avisa quando o parceiro está em outro, e mover um dos dois leva o outro junto.')),
        list(
          tk('PARA QUEM JOGA — você vê o seu grupo, a sua posição NA FILA DELE e pode trocar de grupo, entre os que estão abertos.'),
          tk('NO TELÃO — a partida em quadra mostra o selo do grupo, a previsão diz de que grupo é cada quadra e a fila se divide por grupo.'),
        ),
        link('/dia-de-jogo', tk('Abrir um dia de jogo')),
        tip(tk('Quem cria o dia e os administradores nomeados montam e editam os grupos; quem só conduz as partidas (num dia de gestão aberta) move as pessoas entre eles.')),
        warn(tk('Com a funcionalidade desligada pela plataforma, os grupos gravados no dia são ignorados e o Play volta a ter uma fila só — nada se perde: ligando de novo, eles voltam.')),
      ],
    },
    {
      id: 'inscrever-torneio',
      title: tk('Se inscrever num torneio'),
      summary: tk('Do achar ao check-in no dia.'),
      keywords: ['torneio', 'inscrição', 'inscrever', 'modalidade', 'dupla'],
      guias: ['inscrever-em-torneio'],
      blocks: [
        p(tk('Torneios públicos aparecem na busca. Torneios privados exigem link ou código de acesso.')),
        steps(
          tk('Abra o torneio e veja as MODALIDADES — cada uma é uma disputa (por exemplo, "Dupla Masculina B").'),
          tk('Escolha a modalidade compatível com o seu gênero, faixa etária e nível.'),
          tk('Se for de duplas, informe o parceiro. Ele não precisa ter conta para ser inscrito, mas sem conta não pontua no ranking.'),
          tk('Confirme. Sua inscrição entra como pendente até quem organiza confirmar o pagamento.'),
          tk('No dia, se o torneio usar, faça o CHECK-IN: ele é opcional e só confirma que você chegou — com ou sem check-in, a inscrição confirmada joga e entra no sorteio.'),
        ),
        p(tk('O botão "Fazer check-in" aparece na modalidade quando o torneio começa, para quem FEZ a inscrição. Se foi a sua dupla ou a organização que inscreveu você, o check-in é com ela ou na mesa da organização.')),
        link('/torneios', tk('Ver torneios abertos')),
        warn(tk('Modalidade cheia coloca você na LISTA DE ESPERA. Se alguém desistir, quem organiza promove da lista — vale ficar de olho.')),
      ],
    },
    {
      id: 'durante-torneio',
      title: tk('Acompanhar o torneio no dia'),
      summary: tk('Onde ver a chave, o horário e o resultado.'),
      keywords: ['chave', 'jogos', 'horário', 'resultado', 'telão'],
      blocks: [
        p(tk('A página pública do torneio mostra chaves, grupos, jogos, horários e classificação, atualizados conforme os resultados são lançados. Não precisa estar logado para ver.')),
        p(tk('No ginásio, costuma haver um TELÃO numa TV — a mesma informação, em letra grande, atualizando sozinha.')),
        tip(tk('Os grupos e as chaves também podem ser impressos por quem organiza, para afixar na parede.')),
      ],
    },
    {
      id: 'minha-participacao-torneio',
      flags: ['tournament_personal_view'],
      title: tk('Ver os meus jogos e acompanhar outros inscritos'),
      summary: tk('As abas "Minha participação" e "Acompanhar": os jogos de todas as categorias, por dia e horário, com o que vem pela frente na chave.'),
      keywords: ['minha participação', 'meus jogos', 'acompanhar', 'seguir', 'linha do tempo', 'próximo jogo', 'horário', 'quadra', 'chave', 'dupla', 'alunos'],
      blocks: [
        p(tk('Dentro do torneio, quem está inscrito ganha a aba "Minha participação": todos os seus jogos, de todas as categorias em que você se inscreveu, numa lista só, por dia e horário. Ela já sai da sua conta, então não há nada para escolher, e se atualiza sozinha enquanto a página está aberta.')),
        list(
          tk('CADA JOGO — horário, quadra, categoria, fase e rodada, os dois lados e, depois do jogo, o placar e "Vitória" ou "Derrota". O jogo em quadra aparece marcado e o próximo fica em destaque.'),
          tk('SUAS CATEGORIAS — a colocação quando a categoria termina, quantos jogos, vitórias e derrotas, e "Ver a chave", que abre a chave com o seu nome em negrito.'),
          tk('O QUE VEM PELA FRENTE — na chave, contra quem você joga se vencer (ou quem ainda pode chegar); nos grupos, quando saem os classificados.'),
          tk('SEU PRÓXIMO JOGO — uma faixa no topo do torneio, em todas as abas, com o horário, a quadra e o adversário.'),
          tk('ACOMPANHAR — a aba ao lado: escolha um ou mais inscritos (até 10) e veja os jogos deles juntos, do mesmo jeito. A lista só traz quem está inscrito neste torneio. A escolha fica guardada neste aparelho e vai no link, para mandar à família ou aos alunos.'),
        ),
        tip(tk('Depois do torneio, a mesma aba vira o resumo da sua participação: todos os resultados e a colocação em cada categoria.')),
      ],
    },
    {
      id: 'achar-modalidades-torneio',
      flags: ['tournament_modality_finder'],
      title: tk('Achar a modalidade certa num torneio grande'),
      summary: tk('Busca, filtros, cores por categoria e o selo "serve para você" na Visão geral do torneio.'),
      keywords: ['modalidade', 'modalidades', 'categoria', 'filtro', 'buscar', 'faixa etária', 'nível', 'feminino', 'masculino', 'mista', 'serve para você', 'indicar', 'outra pessoa', 'dupla', 'compartilhar'],
      blocks: [
        p(tk('Na Visão geral do torneio, as modalidades aparecem numa lista que dá para buscar e filtrar. A cor da faixa à esquerda diz a categoria: roxo é masculino, amarelo é feminino, verde-limão é misto e cinza é aberto.')),
        list(
          tk('BUSCA — escreva parte do nome ou da categoria ("mista 50+", "iniciante"); acentos não importam.'),
          tk('PARA VOCÊ — mostra só as modalidades que aceitam o seu perfil. Idade e categoria barram a inscrição; o nível só avisa. Sem data de nascimento ou categoria no perfil, a lista diz que falta o dado.'),
          tk('FILTROS — categoria, faixa etária, nível, simples ou duplas, dia, situação (minhas, com vaga, lotada) e valor. O número ao lado de cada opção diz quantas modalidades sobram se você marcá-la.'),
          tk('AGRUPAR E ORDENAR — por categoria, dia, faixa etária ou nível; e por nome, vagas, data ou valor. A escolha fica guardada neste aparelho.'),
          tk('PARA OUTRA PESSOA — escolha um atleta e a lista passa a mostrar o que serve para ele, pelo perfil público (idade, categoria e nível). Depois, "Compartilhar" manda o link para ele.'),
          tk('COM MINHA DUPLA — escolha com quem vai jogar e a lista mostra onde vocês dois podem se inscrever juntos (no misto, um homem e uma mulher).'),
          tk('COMPARTILHAR — o botão manda o endereço da lista como está, com busca e filtros; quem abrir vê a mesma lista.'),
        ),
        tip(tk('Tocar numa modalidade abre o cartão de sempre, com inscrição, lista de espera, pagamento e check-in.')),
      ],
    },
    {
      id: 'ligas',
      flags: ['leagues_athletes', 'leagues_clubs', 'leagues_arenas', 'leagues_coaches', 'leagues_federations'],
      title: tk('Ligas: uma temporada de jogos, rodada a rodada'),
      summary: tk('Liga é diferente de torneio: dura semanas ou meses, com rodadas no calendário e classificação por pontos.'),
      keywords: ['liga', 'ligas', 'temporada', 'rodada', 'divisão', 'pontos corridos', 'classificação', 'criar liga', 'liga flexível', 'playoff', 'confirmar placar', 'dupr'],
      blocks: [
        p(tk('O torneio acontece num fim de semana. A liga é uma temporada: cada divisão joga em pontos corridos, uma rodada por data, e a classificação se atualiza a cada placar. Os dois ficam lado a lado — "Criar liga" ou "Criar torneio".')),
        steps(
          tk('Em Ligas → "Criar liga", escolha em nome de quem ela é (você, um clube, uma arena, o seu perfil de professor ou uma federação — o que estiver liberado para você).'),
          tk('Escolha o formato (duplas por divisão, liga flexível, simples, escadas ou equipes da MiLP), o calendário (toda semana, a cada 2 semanas, todo mês ou datas escolhidas) e a pontuação. Dá para ligar o playoff no fim da temporada.'),
          tk('Monte as divisões: cada uma é uma tabela própria, separada por nível (DUPR) e por categoria. Há um conjunto sugerido por DUPR.'),
          tk('A liga nasce como rascunho. Em "Gerenciar liga" → Situação, abra as inscrições; depois, em Rodadas, gere os jogos de cada divisão.'),
        ),
        list(
          tk('ENTRAR — na página da liga, toque em "Inscrever-se" no card da divisão e escolha a dupla. Quem está fora da faixa de nível ou da categoria não entra sozinho; a organização pode inscrever por exceção.'),
          tk('PLACAR — quem gere a liga lança o placar de cada jogo (até 5 games) ou o W.O. Na liga flexível, quem joga lança e o outro lado confirma (o jogo aparece em "Precisa de você", na Minha área); sem resposta em 72 horas, o placar vale; se houver contestação, a organização decide.'),
          tk('DESEMPATE — a ordem padrão da liga é vitórias, confronto direto, saldo de games, saldo de pontos e pontos feitos. Quem gere a liga pode trocá-la em "Gerenciar liga" → Temporada, com o mesmo editor do torneio, e ela vale para todas as divisões. A ordem que está valendo aparece na Visão geral da liga, no cartão "Critério de classificação" — a mesma da tabela.'),
          tk('ESCADA E EQUIPES — a escada joga por sessão: a organização faz a chamada, as quadras saem pela posição, o 1º sobe e o último desce. Nas equipes, cada confronto tem um game por jogo e, no 2 a 2, o DreamBreaker decide.'),
          tk('RANKING E DUPR — os jogos da liga contam no ranking da plataforma (nacional, 2.0–8.0 e duplas) e vão ao DUPR como os de torneio, a partir do lançamento do placar. Placar a confirmar ainda não conta; W.O. não vai ao DUPR e vale no ranking conforme a regra da plataforma para o motivo registrado; jogo com atleta sem conta fica de fora. Nas equipes, cada jogo do confronto conta quando a organização diz quem jogou (a escalação).'),
          tk('PLAYOFF — com ele ligado, os 2, 4 ou 8 primeiros de cada divisão disputam um mata-mata no fim da temporada (aba Playoff). A chave sai da tabela e cada fase sai quando a anterior termina.'),
          tk('SAIR — quem sai depois das rodadas geradas fica como desistência: os placares já lançados continuam valendo para os adversários.'),
        ),
        link('/ligas', tk('Abrir as ligas')),
      ],
    },
    {
      id: 'organizar-torneio',
      title: tk('Organizar um torneio'),
      summary: tk('Criar, gerir modalidades, inscrições, sorteio e resultados.'),
      keywords: ['organizar torneio', 'criar torneio', 'sorteio', 'gestão', 'provisório', 'trocar inscrito', 'e-mail provisório', 'ligar à conta', 'transferir inscrição', 'trocar de modalidade', 'nível', 'categoria acima', 'painel'],
      guias: ['criar-torneio', 'tutorial:torneio'],
      blocks: [
        p(tk('Qualquer pessoa cria um torneio. O caminho é sempre: criar → modalidades → inscrições → sorteio → resultados. O encerramento é automático quando o último resultado entra.')),
        p(tk('Há um tutorial completo dentro do console de gestão, com os sete passos detalhados — sempre à mão no botão "Como funciona".')),
        p(tk('Se o número de inscritos não bateu com o formato ideal — grupos de tamanhos diferentes, chave que não fecha, alguém que precisa entrar mais à frente — veja "Quando o número de inscritos não é o ideal".')),
        p(tk('Inscreveu alguém sem conta, com um e-mail provisório, e depois a pessoa se cadastrou com o e-mail dela? Em Inscrições, toque no lápis da inscrição e, no jogador sem conta, escolha a conta dele. Ao salvar, a inscrição passa a usar os dados do cadastro — conta, nome, e-mail, nível, categoria e foto —, o e-mail provisório deixa de valer e os jogos já lançados entram no ranking. Inscrição ligada antes, ainda com nome ou e-mail provisório: no mesmo lápis, "Usar os dados do cadastro".')),
        p(tk('Inscrição na modalidade errada? Em Inscrições, toque em ⇄ na linha dela e escolha a outra modalidade: cada uma diz se recebe a inscrição ou por que não (formato, jogador já inscrito, jogos já sorteados). Lotada, a inscrição entra na lista de espera.')),
        p(tk('Nível: o atleta sempre pode se inscrever numa categoria acima do nível dele, com um aviso. Abaixo, só a organização inscreve, e a lista de inscritos marca a exceção.')),
        p(tk('O Painel, a primeira aba da gestão, tem "Tudo do torneio": um atalho para cada parte, com a situação de agora.')),
        link('/torneios/criar', tk('Criar um torneio')),
        link('/torneios/guia', tk('Guia dos formatos de chave')),
        tip(tk('Não sabe qual modelo de chave usar? O Guia de formatos explica cada um e quantos participantes cada um pede.')),
      ],
    },
    {
      // Só aparece com pelo menos um esporte além do pickleball liberado (docs/62 §5H).
      id: 'torneio-esportes',
      flags: [...SPORT_FLAGS],
      title: tk('Torneio com modalidades de outros esportes'),
      summary: tk('Cada modalidade do torneio diz o seu esporte.'),
      keywords: ['esporte', 'esportes', 'beach tennis', 'tênis', 'torneio', 'modalidade', 'categoria', 'ranking', 'dupr'],
      blocks: [
        p(tk('No torneio, o esporte é de cada MODALIDADE. O mesmo torneio pode ter, por exemplo, duplas de pickleball e duplas de beach tennis. Quem não escolhe nada cria uma modalidade de pickleball, como sempre.')),
        list(
          tk('AO CRIAR — em "Nova modalidade", escolha o esporte no topo. O campo já vem no seu esporte ativo.'),
          tk('DEPOIS — o esporte muda ao editar a modalidade, enquanto ela não tiver inscritos nem jogos. Depois disso não muda mais: crie outra modalidade para o outro esporte.'),
          tk('NA TELA — a modalidade mostra o selo do esporte na lista, na página dela, na página pública e na impressão.'),
        ),
        p(tk('Inscrições, sorteio, fases, chaves, horários, quadras e telão funcionam igual em todo esporte.')),
        warn(tk('Por enquanto, só as modalidades de pickleball vão para o DUPR e o ranking oficial de federação, e só elas têm o formato de equipes. Os jogos com placar das modalidades de outro esporte formam o ranking daquele esporte, na tela de Ranking. Os números de "Meu desempenho" e do perfil ainda são os de pickleball. Troféus e histórico de torneios valem em todo esporte.')),
        p(tk('A categoria da modalidade e o nível de cada inscrito usam os nomes do esporte dela (classe no tênis, categoria no beach tennis e no padel). A modalidade de outro esporte nasce aberta a todos os níveis (OPEN). Quem se inscreve já vem com o nível que declarou naquele esporte no perfil, e é esse nível que ordena os cabeças e equilibra o sorteio. O nível de pickleball nunca entra no lugar.')),
        tip(tk('O placar de cada fase segue o esporte da modalidade: melhor de 3 sets no tênis e no padel, com o 3º set em match tie-break no beach tennis, e pontos no badminton, no tênis de mesa e no squash. Quem organiza troca o formato em cada fase, ao editar a modalidade ("Pontuação da fase"). O que for lançado fora do formato é avisado, nunca barrado. Na classificação, os esportes de games mostram GF e GC (games ganhos e perdidos), e o match tie-break vale um set e um game.')),
        p(tk('Onde houver "Sugerir modalidades", escolha o esporte no topo do planejamento: o ritmo de jogo, as faixas de nível e o tipo de jogo (duplas ou simples) passam a ser os dele, e o que for criado já nasce com o esporte e o placar dele. Tênis de mesa e squash começam em simples.')),
      ],
    },
    {
      id: 'liga-esportes',
      flags: [...SPORT_FLAGS],
      title: tk('Liga de outro esporte'),
      summary: tk('A liga inteira é de um esporte, com as divisões pelo nível dele.'),
      keywords: ['liga', 'ligas', 'esporte', 'esportes', 'divisão', 'divisões', 'classe', 'categoria', 'ranking', 'dupr'],
      blocks: [
        p(tk('Na liga, o esporte é da liga inteira: todas as divisões jogam o mesmo esporte. Escolha o esporte no passo "Formato" de "Criar liga"; o campo já vem no seu esporte ativo. Depois de criada, a liga não muda de esporte.')),
        list(
          tk('DIVISÕES — em outro esporte não há DUPR: a divisão é aberta a todos ou vai de um nível a outro do esporte (por exemplo, da 5ª à 3ª classe no tênis), pelo nível que cada atleta declarou no perfil. "Uma divisão por nível do esporte" monta uma divisão para cada nível.'),
          tk('INSCRIÇÃO — quem se inscreve leva o nível que declarou no esporte. Quem ainda não declarou só entra se a divisão aceitar; a organização pode inscrever fora da faixa, e a inscrição fica marcada como exceção.'),
          tk('PLACAR — cada jogo tem até 5 parciais (sets ou games): ganha a parcial quem fez mais, e ganha o jogo quem ganhou mais parciais.'),
        ),
        warn(tk('Por enquanto, só as ligas de pickleball vão para o DUPR e os números de "Meus jogos", e só elas têm o formato de equipes. Os jogos com placar da liga de outro esporte formam o ranking daquele esporte, na tela de Ranking. A agenda, a Carreira e os troféus valem em todo esporte.')),
      ],
    },
    {
      id: 'torneio-rascunho-e-prazos',
      title: tk('Rascunho, publicação e prazos das inscrições'),
      summary: tk('Quem vê o torneio antes de publicar, e como as inscrições abrem e encerram sozinhas.'),
      keywords: ['rascunho', 'publicar', 'publicar torneio', 'abertura', 'encerramento', 'prazo', 'prazo de pagamento', 'inscrições em breve', 'abrir inscrições', 'encerrar inscrições'],
      blocks: [
        p(tk('Todo torneio nasce como RASCUNHO: só quem o criou e os administradores dele o veem. Ele não aparece em lista nenhuma, o link e o código ainda não abrem para os outros e ninguém se inscreve. É o tempo de montar as modalidades e conferir as datas com calma.')),
        steps(
          tk('Na criação (ou depois, em Configurações → Datas operacionais), marque a ABERTURA e o ENCERRAMENTO das inscrições, com data e hora, e o PRAZO PARA PAGAMENTO (igual ou depois do encerramento; em branco, vale o encerramento).'),
          tk('Quando estiver pronto, toque em "Publicar torneio". Ele passa a aparecer para todos; com a abertura no futuro, mostra "Inscrições em breve" e abre sozinho na hora marcada.'),
          tk('No encerramento as inscrições fecham sozinhas e a organização recebe um aviso. O botão de pagar a inscrição fica à vista da abertura até o prazo para pagamento.'),
        ),
        tip(tk('Dá para abrir ou encerrar antes da hora em Configurações → Status, e voltar para rascunho enquanto ninguém se inscreveu. A organização inscreve pessoas a qualquer momento, mesmo fora do prazo.')),
      ],
    },
    {
      id: 'torneio-sacola',
      flags: ['tournament_bag'],
      title: tk('A sacola de inscrições do torneio'),
      summary: tk('Todas as suas inscrições num lugar só, com o valor de cada uma, o total e um pagamento só.'),
      keywords: ['sacola', 'inscrição', 'inscrições', 'pagar', 'pagamento', 'pix', 'link de pagamento', 'valor', '2ª inscrição', 'desconto', 'comprovante', 'devolução'],
      guias: ['torneio-sacola'],
      blocks: [
        p(tk('Quando a organização liga a sacola, a Visão geral do torneio mostra a "Sacola de inscrições": cada modalidade em que você se inscreveu, o valor de cada uma, o total, o que já foi pago e o que falta.')),
        list(
          tk('VALOR POR MODALIDADE — cada inscrição custa o valor da modalidade, como sempre.'),
          tk('VALOR POR NÚMERO DE INSCRIÇÕES — a 1ª inscrição custa um valor, a 2ª outro, e assim por diante, sem importar a ordem. Ao se inscrever, a tela já diz qual será a sua e quanto a sacola passa a custar.'),
          tk('NA DUPLA — cada um paga a própria inscrição, na própria sacola. As equipes pagam o valor da modalidade, pelo capitão.'),
        ),
        steps(
          tk('Inscreva-se em todas as modalidades que quiser.'),
          tk('Na sacola, pague o total pelo Pix (QR ou "copia e cola") ou pelo link de pagamento da organização, o que ela tiver liberado.'),
          tk('Toque em "Já paguei" e junte o comprovante (pode ser mais de um, cada um com o valor pago). Com o comprovante a inscrição já vale e aparece "Comprovante a verificar"; a organização confere cada um e você é avisado se ela aceitar ou recusar.'),
        ),
        tip(tk('Para quem organiza: em Financeiro → Configurar escolha se o comprovante é obrigatório ou opcional. Os comprovantes chegam em Inscrições → "Comprovante a verificar" e no Caixa do Financeiro; aceite com o valor que caiu na conta ou recuse com o motivo.')),
        tip(tk('Pagou só uma parte? As inscrições mais antigas são confirmadas primeiro. O que falta aparece em Minha área → "Precisa de você".')),
        warn(tk('Cancelou uma inscrição já paga? A sacola baixa o último valor da contagem e a diferença é devolvida ou vira crédito no torneio, como a organização escolheu.')),
        warn(tk('O PRAZO — no último dia para pagar você recebe um aviso, e a sacola e a Minha área mostram "Hoje é o último dia". Depois do prazo, "Já paguei" some: só a organização registra o pagamento, então fale com ela. Nada é cancelado sozinho.')),
      ],
    },
    {
      id: 'comprovante-robo',
      flags: ['payment_proof_check'],
      title: tk('O robô que confere o comprovante'),
      summary: tk('Ao escolher o arquivo do comprovante, a plataforma lê o valor, a data e a chave Pix e avisa na hora se algo não bate.'),
      keywords: ['comprovante', 'robô', 'conferir', 'pix', 'foto', 'pdf', 'ilegível', 'valor diferente'],
      blocks: [
        p(tk('Quando você escolhe o arquivo do comprovante (PDF do banco ou foto), o robô da própria plataforma lê o valor, a data, a chave Pix, o nome de quem recebeu e o código da transação. Nada sai da plataforma.')),
        list(
          tk('NÃO DEU PARA LER — tire outra foto, reta e com boa luz, ou envie o PDF do banco.'),
          tk('VALOR DIFERENTE — o robô mostra o valor que leu e oferece usá-lo no lugar do que você digitou.'),
          tk('OUTRA CHAVE PIX ou O MESMO PIX JÁ ENVIADO — confira se pagou a organização certa e se escolheu o comprovante certo.'),
        ),
        tip(tk('Você sempre pode trocar o arquivo ou tocar em "Enviar assim mesmo". O aviso nunca impede o envio.')),
        warn(tk('O robô só ajuda: ele não aceita nem recusa e não prova que o comprovante é verdadeiro. Quem confirma o pagamento é a organização, que vê o selo "Conferido pelo robô" em cada comprovante.')),
      ],
    },
    {
      id: 'torneio-financeiro',
      flags: ['tournament_bag'],
      title: tk('Cobrar as inscrições do torneio pela sacola'),
      summary: tk('Valor por modalidade ou por número de inscrições, Pix, link de pagamento, caixa e contas.'),
      keywords: ['financeiro', 'sacola', 'cobrar', 'valor por número de inscrições', 'tabela', 'pix', 'link de pagamento', 'tesoureiro', 'devolução', 'crédito', 'prestação de contas'],
      blocks: [
        p(tk('No console do torneio, a aba Financeiro reúne tudo o que é dinheiro, como no financeiro dos eventos. A sacola nasce desligada: configure e ligue quando estiver pronto.')),
        list(
          tk('COMO COBRAR — por modalidade (o valor de cada uma) ou por número de inscrições (uma tabela: 1ª, 2ª, 3ª e "a partir da", que vale para as seguintes). Cada modalidade pode entrar na contagem, ter valor próprio ou ser gratuita.'),
          tk('LIMITE E DEVOLUÇÃO — o máximo de inscrições por atleta, e o que acontece quando alguém cancela uma inscrição paga: devolver a diferença, deixar como crédito ou não devolver depois de uma data.'),
          tk('PAGAMENTO — a chave Pix, um link de pagamento (cartão ou outro serviço), os dois ou nenhum, e as instruções.'),
          tk('CAIXA — a sacola de cada atleta, o que entrou, os comprovantes, pagamentos em partes, "Registrar devolução" e "Ajustar valor" (cortesia, patrocínio), sempre com motivo.'),
          tk('CONTAS — despesas, receitas e prestação de contas, com os pagamentos da sacola entrando sozinhos.'),
        ),
        warn(tk('Depois de inscrições pagas, a tabela só pode baixar: subir mudaria o valor de quem já pagou.')),
      ],
    },
    {
      id: 'formatos-padrao',
      flags: ['tournament_format_patterns'],
      title: tk('Formatos padrão pelo número de inscritos'),
      summary: tk('O formato da modalidade muda sozinho com o número de inscrições, e o que fazer abaixo do mínimo fica combinado antes.'),
      keywords: ['formato padrão', 'padrões', 'número de inscritos', 'faixa', 'mínimo', 'juntar', 'cancelar', 'mesclar', 'desfazer', 'grupos', 'formato'],
      guias: ['torneio-formatos-padrao', 'modalidade-padrao-formato'],
      blocks: [
        p(tk('Um formato padrão diz, para cada faixa de inscritos, como a modalidade é jogada: "até 5, um grupo só"; "6 ou 7, um grupo de 3 e um de 4, passam 2". A plataforma tem os dela (Painel admin → Torneios → Formatos padrão) e cada torneio pode ter os seus, na aba Padrões da gestão.')),
        steps(
          tk('Na gestão do torneio, abra Padrões e toque em "Novo padrão" (ou copie um da plataforma).'),
          tk('Diga para quem vale (simples, duplas, equipes), o mínimo de inscritos e o que fazer abaixo dele, e monte as faixas com as mesmas opções de fase de sempre. O que ficar em branco é decidido na modalidade.'),
          tk('Ao criar ou editar a modalidade, escolha em "De onde vem o formato" um padrão do torneio, um da plataforma ou "Configurar aqui, à mão".'),
        ),
        list(
          tk('PADRÃO DO TORNEIO — na aba Padrões, em "Padrão do torneio", escolha o padrão que vale para o torneio e quais modalidades o seguem (todas, algumas ou nenhuma). Quem segue não tem formato próprio; as outras ficam com formato específico. O regulamento diz quais são quais.'),
          tk('ATÉ O SORTEIO — as fases da modalidade acompanham o número de inscritos. Depois do sorteio, nada muda sozinho.'),
          tk('ABAIXO DO MÍNIMO — na modalidade, escolha juntar com outra (em ordem de preferência, com as condições), cancelar ou manter. Ao encerrar as inscrições, o Painel do torneio mostra o que ficou abaixo, com "Juntar agora" e "Aplicar as sugestões"; marcado "Fazer sozinho quando as inscrições encerrarem", a plataforma já faz e avisa.'),
          tk('DESFAZER — a junção volta enquanto o destino não tiver jogos, e a modalidade cancelada pode ser reaberta até o torneio começar. Quem foi mudado de modalidade é avisado.'),
          tk('PÚBLICO — o padrão marcado como público aparece na página do torneio, na pública e na impressão, em "Formato pelo número de inscritos".'),
        ),
        warn(tk('Modalidade cancelada pela organização sempre devolve o valor das inscrições.')),
      ],
    },
    {
      id: 'montagem-por-etapas',
      flags: ['tournament_stage_builder'],
      title: tk('Montar a modalidade por fases e etapas'),
      summary: tk('Fase a fase, etapa a etapa: grupos, mata-mata e Americano, e cada lado de cada jogo dizendo de onde vem.'),
      keywords: ['etapas', 'fases', 'montar', 'mata-mata', 'eliminatória', 'chave', 'semifinal', 'final', 'grupos', 'origem', 'a dedo', 'sorteio', 'automático'],
      guias: ['torneio-montagem-por-etapas'],
      blocks: [
        p(tk('Com a montagem por etapas, quem organiza desenha a modalidade como quiser: cada fase tem uma ou mais etapas (Grupos, Mata-mata, Americano e, em "Mais formatos", Suíço, Mexicano e Dupla eliminação). No mata-mata, cada lado de cada jogo diz de onde vem: 1º do Grupo A, melhor 3º colocado, vencedor do jogo 3, cabeça de chave 2 ou alguém escolhido a dedo.')),
        steps(
          tk('Na gestão do torneio, abra Modalidades e crie ou edite uma modalidade.'),
          tk('Em "Montagem por etapas", acrescente as fases e as etapas de cada uma.'),
          tk('Toque em "Montar eliminatória completa": a plataforma cria as rodadas até a final, cruzando os classificados (1º de um grupo contra o 2º de outro). Depois, mude o jogo que quiser.'),
          tk('Salve. O regulamento descreve tudo jogo a jogo, e a página do torneio, a pública, a impressão e o telão mostram a chave com a origem de cada vaga.'),
        ),
        list(
          tk('AUTOMÁTICO — terminados os jogos de uma etapa, o mata-mata nasce sozinho: cada jogo aparece quando os dois lados estão definidos, e o vencedor segue para o jogo seguinte a cada resultado. Ninguém precisa clicar.'),
          tk('SORTEIO — fica manual só o que é sorteio de verdade: a 1ª etapa, grupos novos entre classificados e os rodízios (Americano, Mexicano, Suíço). A aba Sorteio diz quando é a vez de sortear.'),
          tk('LIGAÇÃO AUTOMÁTICA — as rodadas criadas por "Montar eliminatória completa" são refeitas no sorteio pelo número REAL de grupos. Mexeu num jogo à mão, aquela rodada passa a valer exatamente como você deixou.'),
          tk('A DEDO — quem entra a dedo é escolhido na aba Sorteio, antes de sortear a 1ª etapa, e não joga as etapas anteriores.'),
          tk('FORMATOS PADRÃO — os padrões de fábrica da plataforma já vêm montados por etapas, e cada faixa de um padrão pode ser montada do mesmo jeito. Modalidade antiga não muda.'),
        ),
        warn(tk('Depois do sorteio, mudar a estrutura apagaria jogos: a plataforma não deixa trocar etapa que já tem jogo com placar.')),
      ],
    },
    {
      id: 'regulamento-do-torneio',
      flags: ['tournament_regulation'],
      title: tk('O regulamento do torneio'),
      summary: tk('Gerado da configuração ou trazido de fora, aprovado, publicado em versões e aceito na inscrição.'),
      keywords: ['regulamento', 'regras', 'aprovar', 'publicar', 'errata', 'versão', 'pdf', 'aceite', 'federação', 'chancela', 'modelo'],
      guias: ['torneio-regulamento'],
      blocks: [
        p(tk('Na gestão do torneio, a aba Regulamento monta o texto a partir do que o torneio já tem: modalidades, fases, grupos e chaves, desempate, junções, inscrição, sacola e as regras do dia (W.O., aquecimento, arbitragem, protestos). Quem organiza ajusta cada seção, acrescenta seções próprias ou usa um regulamento de fora, em texto ou PDF.')),
        steps(
          tk('Abra Regulamento, confira o rascunho e salve.'),
          tk('Envie para aprovação com o motivo. Quem criou o torneio aprova; se o torneio exigir, uma segunda pessoa da organização também.'),
          tk('Aprovado, vira a versão em vigor: aparece na aba Regulamento da página do torneio e na página pública.'),
        ),
        list(
          tk('PUBLICADO NÃO SE EDITA — corrija com uma errata ou publique uma nova versão com o motivo; quem está inscrito é avisado.'),
          tk('INSCRIÇÃO — ao se inscrever, a pessoa marca que leu o regulamento em vigor. Ninguém aceita no lugar de outra pessoa.'),
          tk('CONFIGURAÇÃO MUDOU — se a configuração do torneio muda depois de publicar, o Painel avisa que o regulamento pode estar desatualizado.'),
          tk('TORNEIO CHANCELADO — a equipe de competições da federação também aprova cada versão, em Central da federação → Competições → Chancelas. Ela pode devolver com um pedido de ajuste.'),
          tk('MODELO — o admin da plataforma define, em Painel admin → Torneios → Modelo do regulamento, as regras do dia e os textos de conduta, imagem e casos omissos que todo torneio novo recebe. Mudar o modelo não reescreve regulamento já salvo.'),
        ),
        tip(tk('O regulamento não trava a publicação nem as inscrições: sem ele, o Painel só avisa.')),
      ],
    },
    {
      id: 'dois-turnos',
      title: tk('Dois turnos (ida e volta)'),
      summary: tk('Cada confronto duas vezes, com os lados trocados no returno.'),
      keywords: ['turno', 'turnos', 'returno', 'ida e volta', 'dois turnos', '2 turnos', 'pontos corridos', 'grupos', 'americano'],
      blocks: [
        p(tk('Em pontos corridos, fase de grupos e Americano, cada fase pode ter 1 ou 2 TURNOS. Com 2, tudo o que acontece no 1º turno se repete no returno, com os lados trocados — o dobro de jogos para cada um.')),
        steps(
          tk('No console do torneio, abra Modalidades e edite (ou crie) a modalidade.'),
          tk('No cartão da fase, em "Turnos", escolha "2 turnos (ida e volta)".'),
          tk('Salve. O sorteio já sai com os dois turnos, e a explicação da fase mostra quantos jogos dá.'),
        ),
        list(
          tk('PONTOS CORRIDOS E GRUPOS — cada um enfrenta cada outro duas vezes. É a saída para o grupo de 3, que no 1 turno daria só 2 jogos por atleta.'),
          tk('AMERICANO — cada dupla joga junta duas vezes, e você enfrenta cada outro jogador 4 vezes no total.'),
          tk('Vale também numa modalidade com VÁRIAS fases: cada fase tem o seu.'),
        ),
        tip(tk('Mudou de ideia depois de sortear? Trocar os turnos vale para o próximo sorteio — re-sortear apaga os jogos da fase, e a tela avisa antes.')),
      ],
    },
    {
      id: 'trocar-de-grupo',
      title: tk('Trocar duas pessoas de grupo depois do sorteio'),
      summary: tk('Uma pessoa de um grupo troca de lugar com outra de outro grupo, e só os jogos das duas são refeitos.'),
      keywords: ['trocar', 'troca', 'grupo', 'grupos', 'editar grupos', 'substituir', 'mover', 'sorteio'],
      blocks: [
        steps(
          tk('No console do torneio, abra a aba Sorteio e toque em "Editar grupos".'),
          tk('Na pessoa que vai sair do grupo, abra "Trocar com…" e escolha quem vem de outro grupo.'),
          tk('Leia a confirmação: ela diz quantos jogos são refeitos e quantos placares voltam a zero. Confirme.'),
        ),
        list(
          tk('Cada uma fica no LUGAR da outra: os jogos dela passam a ser com quem entrou, nos mesmos horários e quadras.'),
          tk('Jogo das duas que já tinha placar volta a zero — o resultado foi com a outra pessoa.'),
          tk('Os outros jogos dos dois grupos, com os placares, e os demais grupos não mudam.'),
          tk('Só dá para trocar enquanto a fase seguinte não foi gerada.'),
        ),
        tip(tk('"Mover para" leva alguém a outro grupo sem trazer ninguém de volta — e aí todos os jogos da fase são refeitos.')),
      ],
    },
    {
      id: 'americano-etapas',
      title: tk('Americano aprimorado em etapas'),
      summary: tk('Grupos refeitos a cada etapa e uma classificação só, somando tudo.'),
      keywords: ['americano', 'etapas', 'etapa', 'grupos misturados', 'mistura', 'rotação', 'classificação única', 'americano aprimorado'],
      blocks: [
        p(tk('Um formato de fase para inscrição INDIVIDUAL. Os atletas jogam em etapas; em cada etapa, um Americano em grupos — num grupo de 4, cada um forma dupla com cada outro uma vez: 3 jogos. Terminada a etapa, os grupos são REFEITOS, misturando quem ainda não se encontrou, e a etapa seguinte começa.')),
        p(tk('A classificação é UMA só, somando o que cada um fez em todas as etapas. O campeão é quem teve o melhor desempenho no total.')),
        list(
          tk('EXEMPLO — 8 atletas, grupos de 4, 3 etapas: 2 grupos por etapa, 3 jogos por etapa, 9 jogos para cada um. Na etapa 2, cada grupo leva dois de cada grupo da etapa 1; na etapa 3, quem seguiu junto encontra os dois que ainda faltavam — e todos terminam tendo jogado com e contra todos.'),
          tk('A MISTURA — a plataforma escolhe os grupos de cada etapa para criar o máximo de jogos inéditos. Repetição sempre chega (8 atletas se esgotam rápido), mas ela é a menor possível e espalhada.'),
          tk('QUANTAS ETAPAS — você escolhe, de 1 a 12, e pode mudar no meio: a próxima etapa só é gerada quando a anterior termina.'),
          tk('TAMANHO DOS GRUPOS — 4, 5, 8 ou 9 (os tamanhos que fecham um Americano). Quando os inscritos não dividem certo, saem grupos vizinhos (9 = 5 + 4) e a mistura reveza quem fica no grupo maior.'),
          tk('DOIS TURNOS — em cada etapa, cada dupla pode jogar junta duas vezes.'),
        ),
        steps(
          tk('Em Modalidades, crie a modalidade com inscrição Simples (individual).'),
          tk('Na fase, escolha "Americano aprimorado em etapas", o número de etapas e os atletas por grupo. A explicação ao lado mostra quantos jogos dá e a previsão de encontros inéditos.'),
          tk('Na aba de sorteio, sorteie: sai a etapa 1.'),
          tk('Quando os jogos da etapa terminarem, toque em "Gerar etapa 2 de 3". Repita até a última.'),
        ),
        tip(tk('Quer uma fase depois (semifinal e final com os melhores)? Adicione uma fase de chave: ela só é gerada depois da última etapa, com os primeiros da classificação geral.')),
      ],
    },
    {
      id: 'inscritos-numero-incomum',
      title: tk('Quando o número de inscritos não é o ideal'),
      summary: tk('Grupos de tamanhos diferentes, repescagem, byes e quem entra direto.'),
      keywords: [
        'inscritos', 'ímpar', 'grupos desiguais', 'repescagem', 'bye',
        'entrada direta', 'desempate', 'chave incompleta', 'qualificatória',
      ],
      blocks: [
        p(tk('Chegaram 19 inscritos? Isso é o caso NORMAL de torneio amador, não um erro a corrigir. O que um número "quebrado" exige não é um inscrito a mais — é a regra de comparação certa.')),
        p(tk('Na aba de sorteio, a plataforma mostra as divisões possíveis para o número REAL de inscritos, com quantos jogos cada uma dá, quantos jogos por atleta e se a chave fecha. Grupo de 4 ou 5 costuma ser o melhor tamanho; grupo de 3 pede ida e volta, senão são só 2 jogos para quem viajou até lá.')),
        list(
          tk('GRUPOS DE TAMANHOS DIFERENTES — comparados por COLOCAÇÃO primeiro (todos os 1ºs, depois os 2ºs) e, dentro dela, por APROVEITAMENTO: 3 vitórias em 3 jogos valem mais que 3 em 4.'),
          tk('REPESCAGEM — se faltam classificados para fechar a chave, ela chama os melhores da colocação seguinte ao corte. Um 4º nunca entra na frente de um 3º: a comparação é sempre entre iguais.'),
          tk('BYES — numa chave que não é potência de 2, quem passa direto na primeira rodada são os melhores cabeças, e são exatamente as vagas que faltam. Não existe "partida" de ninguém contra ninguém.'),
          tk('ENTRADA DIRETA — os N melhores cabeças (ou uma lista escolhida a dedo) podem pular as primeiras fases e entrar mais à frente. É o modelo de qualificatória: os favoritos esperam, os demais disputam as vagas.'),
        ),
        p(tk('O desempate dentro do grupo segue o regulamento: vitórias, CONFRONTO DIRETO, saldo, saldo no confronto direto, pontos a favor e pontos sofridos. Empate de três ou mais é resolvido numa mini-tabela só entre os empatados.')),
        p(tk('E nada disso é obrigatório: a ordem dos critérios de desempate se troca UMA vez, nas regras gerais do torneio (Gestão → Geral → Classificação e desempate), e vale para todas as modalidades. Em cada fase, o bloco "Regras avançadas" deixa você trocar o método de comparação entre grupos, quantos passam em cada grupo e de qual colocação sai a repescagem.')),
        link('/torneios/guia', tk('Guia dos formatos de chave')),
        tip(tk('Quem organiza não precisa decorar nada disso: cada controle tem a explicação ao lado, e a fase mostra na tela de sorteio quais regras estão em vigor.')),
      ],
    },
    {
      id: 'excecoes-de-formato',
      flags: ['format_exceptions'],
      title: tk('Exceções à regra: quando o formato não fecha'),
      summary: tk('Americano com 7, alguém que desiste no meio, chave que precisa de um substituto e a chave de consolação.'),
      keywords: ['exceção', 'exceção à regra', 'americano com 7', 'complemento', 'desistência', 'abandono', 'lucky loser', 'substituto', 'consolação', 'w.o.', 'atraso', 'chegada atrasada', 'turno', 'média por jogo', 'nível'],
      blocks: [
        p(tk('Alguns números não fecham o formato: um Americano com 7 inscritos, por exemplo, não dá a todos o mesmo número de jogos. Para esses casos a plataforma tem EXCEÇÕES À REGRA, que quem organiza escolhe na aba de sorteio. Sempre que uma fase usa uma exceção, o aviso "Exceção à regra" aparece na fase, na tabela e na página do torneio — ninguém é pego de surpresa.')),
        list(
          tk('JOGO DE COMPLEMENTO — no Americano que não fecha, a dupla que sobrou joga mais uma partida (contra os dois últimos, os dois de nível mais próximo, dois sorteados ou dois escolhidos). Você escolhe se esse jogo descarta o pior resultado, conta para todos ou conta só para a dupla.'),
          tk('SEM JOGO EXTRA — se preferir não fazer o jogo de complemento, a dupla que sobrou fica com um jogo a menos e a tabela compara a média por jogo (aproveitamento e saldo por partida), para ninguém sair prejudicado.'),
          tk('DESISTÊNCIA NO MEIO — em pontos corridos ou grupos, os jogos que faltavam viram W.O., quem desistiu sai da tabela e, por padrão, os jogos com ele não contam para ninguém (regra 12.C.4.a da USA Pickleball).'),
          tk('DESISTÊNCIA NO AMERICANO — como o parceiro muda a cada jogo, não há W.O.: outro atleta do grupo entra como substituto nos jogos que faltam. O jogo vale para os outros três e o substituto não pontua com ele.'),
          tk('CHEGADA ATRASADA NO AMERICANO — quem só chega no turno da tarde tem um substituto nas rodadas antes da chegada, e a fase passa a classificar por média por jogo (aproveitamento e saldo por partida), já que nem todos jogam o mesmo número de jogos.'),
          tk('SUBSTITUTO NA CHAVE (LUCKY LOSER) — quem não pode seguir no mata-mata é trocado por quem perdeu na rodada anterior, e a chave continua.'),
          tk('CHAVE DE CONSOLAÇÃO — quem perde o primeiro jogo disputa uma segunda chave, criada quando todos os primeiros jogos terminam. Ela não muda o pódio da chave principal.'),
        ),
        tip(tk('Rating e DUPR contam todos os jogos de verdade, mesmo os que a tabela deixa de fora.')),
      ],
    },
    {
      id: 'idade-nas-faixas',
      flags: ['tournament_lists'],
      title: tk('Faixas etárias: como a idade é contada no torneio'),
      summary: tk('Idade na inscrição ou idade no ano (31/12): a organização escolhe uma vez, e vale para todas as modalidades com faixa etária.'),
      keywords: ['idade', 'faixa etária', 'sub-19', '50+', '31/12', '31 de dezembro', 'idade no ano', 'categoria de idade', 'sub', 'master'],
      blocks: [
        p(tk('Cada modalidade pode ter uma faixa etária (Open, Sub-19, 35+, 50+, 60+, 70+). "Sub-19" quer dizer até 18 anos; "50+" quer dizer 50 anos ou mais. Na aba Geral do torneio, em "Idade nas faixas etárias", a organização escolhe como a idade é contada:')),
        list(
          tk('IDADE NA INSCRIÇÃO — vale a idade que a pessoa tem no dia em que se inscreve. É o que vale nos torneios antigos.'),
          tk('IDADE NO ANO — vale a idade que a pessoa completa até 31/12 do ano do torneio, a regra da USA Pickleball e das confederações brasileiras. Quem faz 50 anos em novembro já joga o 50+ em março; quem faz 19 em dezembro não joga mais o Sub-19. O torneio novo já nasce assim.'),
        ),
        tip(tk('A escolha vale para todas as modalidades do torneio que têm faixa etária. Inscrições já feitas não são refeitas; a organização pode inscrever alguém fora da faixa, e a tela avisa.')),
      ],
    },
    {
      id: 'listas-do-torneio',
      flags: ['tournament_lists'],
      title: tk('Listas do torneio: faixas etárias, níveis, gêneros e formatos'),
      summary: tk('Cada torneio escolhe o que aparece ao criar uma modalidade: o padrão da plataforma ou uma lista própria, com faixas como Sub-10, Sub-12, 40+ ou 75+.'),
      keywords: ['listas', 'faixa etária', 'sub-10', 'sub-12', 'sub-14', '40+', '45+', '65+', '75+', '90+', 'nível', 'categoria', 'gênero', 'formato', 'lista própria', 'padrão'],
      blocks: [
        p(tk('Em Gerenciar torneio → Listas, a organização decide o que aparece nos seletores da modalidade. Para cada lista há duas escolhas: "Usar o padrão" (o que a plataforma oferece a todos) ou "Lista própria do torneio".')),
        list(
          tk('FAIXA ETÁRIA — escolha do catálogo (Sub-10 a Sub-19, 35+ a 90+), use um pacote pronto (juniores, seniores de 5 em 5 anos) ou crie uma faixa própria com nome e idade mínima e/ou máxima. A ordem da lista é a ordem do seletor.'),
          tk('NÍVEL — escolha e ordene as categorias de cada esporte, ou crie uma categoria própria só com o nome (por exemplo, "Série A"). A plataforma não confere o nível de quem se inscreve numa categoria própria.'),
          tk('GÊNERO E FORMATO — marque só os que o torneio vai usar.'),
          tk('PERGUNTAS DA INSCRIÇÃO — até 10 perguntas (tamanho da camiseta, almoço, transporte), respondidas no formulário de inscrição. Só a organização e quem é da inscrição veem as respostas; o resumo e a planilha ficam na aba Inscrições. Não pergunte dados de saúde, religião ou documentos.'),
          tk('GERAR MODALIDADES — na aba Modalidades, marque formatos, gêneros, faixas e níveis: a plataforma mostra cada combinação com o nome pronto (dá para editar ou desmarcar) e cria todas de uma vez, com as mesmas vagas e o mesmo valor. Nome que já existe vem desmarcado.'),
        ),
        tip(tk('Tirar um item da lista não muda as modalidades que já o usam: cada modalidade guarda a sua escolha, e a tela mostra quantas modalidades usam cada item.')),
        tip(tk('Num torneio com chancela de federação, a faixa etária própria aparece como "Exceção à regra": a modalidade acontece normalmente, mas não pontua no ranking oficial da federação.')),
      ],
    },
    {
      id: 'inscritos-da-modalidade',
      flags: ['tournament_registrants_view'],
      title: tk('Quem se inscreveu e quantas vagas sobram'),
      summary: tk('As vagas aparecem para todos; os nomes, conforme o torneio escolhe. A sua inscrição aparece na modalidade mesmo antes de confirmada.'),
      keywords: ['inscritos', 'vagas', 'lotado', 'lista de espera', 'aguardando pagamento', 'quem se inscreveu', 'público', 'nomes', 'privacidade'],
      blocks: [
        p(tk('Na página de cada modalidade, a aba Inscrição mostra quantas vagas estão ocupadas e quantas sobram, quantas inscrições já estão confirmadas, quantas aguardam pagamento e quantas estão na lista de espera. Inscrição aguardando pagamento já ocupa a vaga.')),
        p(tk('Na aba Geral do torneio, em "Inscritos visíveis ao público", a organização escolhe o que quem olha de fora vê:')),
        list(
          tk('NOMES SÓ DOS CONFIRMADOS — como sempre foi.'),
          tk('NOMES DE TODOS, COM A SITUAÇÃO — ajuda quem procura dupla ou adversário.'),
          tk('SÓ OS NÚMEROS — ninguém de fora vê nomes antes do sorteio.'),
        ),
        tip(tk('Quem organiza vê todas as inscrições, com a situação de cada uma, e cada pessoa vê sempre a própria — inclusive a posição na lista de espera. Contato nunca aparece, e depois do sorteio os nomes aparecem nos jogos de qualquer jeito.')),
      ],
    },
    {
      id: 'sugerir-modalidades',
      flags: ['format_planner'],
      title: tk('Sugerir modalidades: a plataforma monta o evento ou o torneio'),
      summary: tk('Diga turnos, quadras, quem vai e o que importa: a plataforma sugere até três formas de organizar e cria a que você escolher.'),
      keywords: ['sugerir', 'sugestão', 'modalidades', 'cenário', 'implementar', 'desfazer', 'turno', 'quadras', 'formato', 'planejar'],
      guias: ['sugerir-modalidades-evento', 'sugerir-modalidades-torneio'],
      blocks: [
        p(tk('Não sabe qual formato usar para a turma que vem? "Sugerir modalidades" faz a conta: com os turnos, as quadras de cada um, o ritmo dos jogos, quem vai e o que importa para você (mais jogos, nível parecido, terminar no horário…), a plataforma monta até três cenários e mostra, em cada um, quantos jogos cada pessoa faz e se cabe no horário.')),
        steps(
          tk('NUM EVENTO DE CLUBE — Gerir evento → Jogos → "Sugerir modalidades". Quem vai sai da lista do evento; dá para ajustar a categoria e o turno de cada pessoa só para a simulação.'),
          tk('NUM TORNEIO AVULSO — Gerenciar torneio → Modalidades → "Sugerir modalidades". Ainda não há inscritos, então você diz quantas pessoas espera, por categoria, faixa de nível e turno.'),
          tk('Escolha um cenário e toque em "Implementar este cenário". A plataforma mostra o que vai criar e cria passo a passo, pelos mesmos caminhos de sempre.'),
        ),
        list(
          tk('NO EVENTO — cria as modalidades com as inscrições de quem vai e os dias de jogo nas datas escolhidas.'),
          tk('NO TORNEIO — cria só as modalidades, vazias: as inscrições abrem como sempre.'),
          tk('DESFAZER — logo ao terminar, "Desfazer" apaga o que foi criado e ainda não tem jogo.'),
          tk('TURNO DE QUEM VAI — no evento, dá para perguntar "Em que turno você joga?" a quem confirma. Só a organização vê as respostas, e a sua marcação vence a resposta.'),
        ),
        tip(tk('Sugerir não grava nada: dá para mudar os turnos ou o que importa e pedir de novo quantas vezes quiser.')),
      ],
    },
    {
      id: 'sugerir-duplas',
      flags: ['format_planner'],
      title: tk('Sugerir duplas e grupos'),
      summary: tk('Duplas equilibradas para quem veio sem par, e grupos por nível para uma turma grande no Play.'),
      keywords: ['sugerir duplas', 'duplas', 'parceiro', 'equilibrar', 'mista', 'grupos', 'nível', 'turma', 'quadras'],
      guias: ['sugerir-duplas-e-grupos'],
      blocks: [
        p(tk('Quem veio sem parceiro? "Sugerir duplas" forma as duplas pelo critério que você escolher — nível parecido, duplas equilibradas entre si ou mistas — e explica cada uma antes de aplicar.')),
        list(
          tk('NO DIA DE JOGO — no Play, no Americano e no Americano aprimorado: ao aplicar, cada dupla passa a entrar junta nas partidas, como a dupla vinculada de sempre.'),
          tk('NA MODALIDADE DE DUPLAS DO TORNEIO — em Inscrições: cria as inscrições das duplas sugeridas, sem mexer nas que já existem.'),
          tk('TURMA GRANDE NO PLAY — sem grupos e com gente para pelo menos dois, o cartão Grupos sugere dividir pelo nível de quem veio, com as quadras repartidas pelo tamanho de cada grupo. Quem não tem nível conhecido vai para o grupo do meio.'),
        ),
      ],
    },
    {
      id: 'circuitos',
      title: tk('Circuitos: torneios em série'),
      summary: tk('Quando vários torneios formam uma temporada.'),
      keywords: ['circuito', 'série', 'temporada', 'etapa', 'ranking'],
      blocks: [
        p(tk('Um CIRCUITO é um conjunto de torneios que correm juntos como uma temporada: cada torneio é uma etapa, e a classificação do circuito soma o desempenho das etapas.')),
        p(tk('Você não se inscreve no circuito — você se inscreve nas etapas. A classificação acompanha sozinha.')),
        link('/circuits', tk('Ver circuitos')),
      ],
    },
    {
      id: 'ranking-evolucao',
      title: tk('Ranking, rating e a sua evolução'),
      summary: tk('De onde vêm os números e quando eles mudam.'),
      keywords: ['ranking', 'rating', 'evolução', 'desempenho', 'duplas', 'dupr'],
      guias: ['entender-ranking'],
      blocks: [
        p(tk('Os resultados que contam vêm de duas fontes, e elas têm gatilhos diferentes: em TORNEIO público, cada placar lançado já conta — não é preciso esperar o torneio encerrar; em DIA DE JOGO, contam quando quem organiza PUBLICA os resultados no ranking.')),
        p(tk('Fica de fora o que não é resultado de verdade: torneio em rascunho, cancelado, privado ou arquivado. E como a conta é sempre refeita por inteiro, cancelar ou arquivar TIRA do ranking o que já tinha contado.')),
        warn(tk('Só contam partidas em que TODOS os atletas têm conta na plataforma. Se alguém foi inscrito ou inserido só pelo nome, a partida fica fora do ranking para TODOS da partida — inclusive para você. Quem organiza resolve: no dia de jogo, em "Resultados no ranking" → "Vincular a uma conta"; no torneio, no lápis da inscrição. Os jogos já lançados passam a contar sozinhos.')),
        p(tk('Em MEU DESEMPENHO aparecem TODOS os seus jogos, contem ou não no ranking — e, quando algum não conta, o motivo, com o dia de jogo para abrir.')),
        p(tk('W.O. (vitória sem jogo) nunca entra no 2.0–8.0 nem vai ao DUPR, porque não tem placar. Quanto ele vale no ranking nacional e no de duplas é a regra da plataforma, por MOTIVO (não compareceu, desistiu, lesão, outro) — quem organiza só registra o motivo. A regra em vigor aparece em "Como funciona o ranking?", na página do ranking.')),
        list(
          tk('RANKING NACIONAL — a classificação geral, pelo rating ELO.'),
          tk('RATING 2.0–8.0 — no estilo DUPR, baseado no placar e não só em vitória/derrota. Uma derrota apertada contra alguém muito mais forte pode subir o seu rating.'),
          tk('RANKING DE DUPLAS — classifica PARCERIAS (você com cada pessoa), por aproveitamento.'),
          tk('MEU DESEMPENHO — a sua evolução ao longo do tempo, jogo a jogo.'),
        ),
        p(tk('Tudo isso é atualizado NA HORA em que um resultado é publicado. Não há espera nem processamento noturno.')),
        link('/ranking', tk('Ranking nacional')),
        link('/ranking/duplas', tk('Ranking de duplas')),
        link('/meu-desempenho', tk('Minha evolução')),
        tip(tk('No ranking de duplas você escolhe uma AMOSTRA MÍNIMA (a partir de quantos jogos uma parceria entra). A escolha fica salva para as suas próximas visitas.')),
      ],
    },
    {
      id: 'comunidade',
      title: tk('Clubes, mensagens e comunidade'),
      summary: tk('Conviver com quem joga com você.'),
      keywords: ['clube', 'comunidade', 'mensagem', 'chat', 'fórum', 'mural'],
      guias: ['entrar-num-clube', 'criar-clube'],
      blocks: [
        p(tk('CLUBES são grupos de pessoas que jogam juntas. Dentro de um clube há mural, fóruns, eventos, membros e um ranking interno — só dos jogos daquele clube.')),
        p(tk('Você entra num clube por convite ou pedindo para entrar. Quem administra aprova.')),
        list(
          tk('Atletas — o diretório de quem está na plataforma (quem optou por aparecer).'),
          tk('Mensagens — conversa direta com outros atletas.'),
          tk('Novidades — o que está acontecendo na sua rede.'),
        ),
        link('/clubes', tk('Ver clubes')),
        link('/chat', tk('Minhas mensagens')),
      ],
    },
    {
      id: 'eventos-clube',
      title: tk('Eventos do clube: participar e organizar'),
      summary: tk('Responder ao convite de um evento e, para quem organiza, a área "Gerir evento".'),
      keywords: ['evento', 'clube', 'convite', 'confirmar', 'vou', 'talvez', 'não vou', 'gerir', 'organizar', 'datas'],
      guias: ['evento-gerir'],
      blocks: [
        p(tk('Os eventos ficam na aba Eventos do clube: confraternização, torneio interno, dia de jogo de várias datas. A página do evento é de quem participa: detalhes, datas, a sua resposta, a conversa e o que o clube ligou para aquele evento.')),
        list(
          tk('EM ABERTO E ENCERRADOS — a aba mostra primeiro os eventos que ainda vão acontecer, o mais próximo no topo, com a situação de cada um (Hoje, Agendado, Data a definir). Os que já aconteceram ficam em "Eventos encerrados", logo abaixo, do mais recente ao mais antigo. Um evento de várias datas só se encerra quando não sobra nenhuma data por vir.'),
          tk('RESPONDER — "Vou", "Talvez" ou "Não vou", e por data quando o evento tem mais de uma. Convite sem resposta aparece em Minha área → "Precisa de você".'),
          tk('DIA DE JOGO — se a data tem dia de jogo, quem vai entra nele e joga como em qualquer dia de jogo.'),
          tk('GERIR EVENTO — quem organiza (quem criou e quem administra o clube) vê o botão "Gerir evento". Ele abre uma área separada, com os dados do evento, as datas e os participantes, para a organização não se misturar com o que os participantes veem.'),
        ),
        link('/clubes', tk('Ver clubes')),
      ],
    },
    {
      id: 'eventos-de-pessoas',
      flags: ['events_for_all'],
      title: tk('Criar o seu evento'),
      summary: tk('Qualquer pessoa cria um evento, convida quem quiser e acompanha quem vai.'),
      keywords: ['evento', 'eventos', 'criar evento', 'confraternização', 'encontro', 'viagem', 'clínica', 'convidar', 'vou', 'vagas', 'rascunho', 'publicar', 'denunciar'],
      blocks: [
        p(tk('Em Eventos, qualquer pessoa cria o próprio evento: não precisa de clube, arena ou professor. "Organizado por" diz em nome de quem: você, ou um clube, arena ou perfil de professor que você administra.')),
        steps(
          tk('Toque em "Criar evento", preencha nome, data, local e quem pode ver, e crie o rascunho. Em rascunho só você vê.'),
          tk('Em "Gerir evento" → Participantes, convide pessoas. Em rascunho o convite fica guardado.'),
          tk('Publique. Quem foi convidado é avisado, e o evento aberto a todos entra na lista de Eventos.'),
          tk('Quem vai toca em "Vou". Com vagas, o evento lotado não aceita mais ninguém.'),
        ),
        list(
          tk('SÓ PARA CONVIDADOS — só quem está na lista vê o evento.'),
          tk('CANCELAR — com gente confirmada, o evento não volta para rascunho: cancele dizendo o motivo, e quem ia é avisado.'),
          tk('EXCLUIR — só enquanto ninguém confirmou. Não tem volta.'),
          tk('PÁGINA — em Gerir evento → Página do evento, escolha a cor e se a lista de quem vai aparece.'),
          tk('FERRAMENTAS — em Gerir evento → Geral, "O que este evento usa" liga o mural, o financeiro (com a aba Financeiro) e o convite por link, quando a plataforma oferece. Tudo nasce desligado.'),
        ),
        warn(tk('Evento falso, enganoso ou impróprio pode ser denunciado na própria página. A moderação da plataforma pode ocultá-lo.')),
        link('/eventos', tk('Ver eventos')),
      ],
    },
    {
      id: 'evento-convite-vagas',
      flags: ['event_invite_links'],
      title: tk('Convite por link, vagas e lista de espera'),
      summary: tk('Chamar gente pelo WhatsApp com um link e controlar quantos cabem no evento.'),
      keywords: ['evento', 'convite', 'link', 'whatsapp', 'vagas', 'lotado', 'lista de espera', 'acompanhantes', 'prazo', 'responder por', 'confirmou por fora', 'joga', 'categoria', 'adulto', 'criança'],
      guias: ['evento-convite'],
      blocks: [
        p(tk('Em Gerir evento → Participantes, quem organiza cria o link de convite do evento (ou do dia de jogo) e manda no grupo. Quem abre o link sem conta se cadastra e volta direto para responder.')),
        list(
          tk('VAGAS — o limite de lugares. Contam a pessoa e quem vai com ela.'),
          tk('ACOMPANHANTES — quantas pessoas cada um pode levar. Para cada uma: a categoria em que vai e quem é — alguém da plataforma ou o nome, com o e-mail se tiver. Criança não precisa de conta.'),
          tk('CATEGORIA — quem confirma diz em que categoria vai, e cada acompanhante também. São as categorias do financeiro do evento, com o valor; sem financeiro, Adulto que joga, Adulto que não joga e Criança. O valor a pagar e a sugestão de modalidades seguem a escolha, e a organização vê quantos vão em cada uma.'),
          tk('E-MAIL DO ACOMPANHANTE — fica só com a organização, nunca aparece para os outros participantes. Quando a pessoa cria a conta com ele, recebe o convite e passa a aparecer no seu grupo.'),
          tk('NINGUÉM CONTA DUAS VEZES — se o acompanhante também respondeu "Vou" por conta própria, ele ocupa um lugar só, nas vagas e na sugestão de modalidades.'),
          tk('RESPONDER POR UM CONVIDADO — quem organiza toca em "Responder" ao lado da pessoa quando ela avisou por fora. A pessoa é avisada; se ela mesma responder depois, vale a dela.'),
          tk('PRAZO — até quando responder. Depois dele só dá para responder "Não vou"; quem já vai mantém o lugar, mas não aumenta o grupo.'),
          tk('LISTA DE ESPERA — lotou, quem confirma entra na fila. Abriu vaga, o primeiro da fila sobe sozinho e é avisado.'),
          tk('APAGAR O LINK — ele para de funcionar na hora e gerar outro apaga o anterior; quem já respondeu continua no evento.'),
          tk('PELO E-MAIL — no evento de clube, "Convidar quem não está na plataforma" guarda o nome e o e-mail; você manda o convite pelo seu e-mail ou WhatsApp, e ele aparece para a pessoa quando ela criar a conta com esse e-mail.'),
        ),
        warn(tk('Quem tem o link entra no evento. Mande só para quem deve ir.')),
      ],
    },
    {
      id: 'evento-pagar',
      flags: ['event_finance'],
      title: tk('Pagar a participação num evento'),
      summary: tk('A categoria de cada um, o Pix do evento e o "Já paguei" com comprovante.'),
      keywords: ['evento', 'pagar', 'pagamento', 'pix', 'comprovante', 'já paguei', 'categoria', 'criança', 'adulto'],
      guias: ['evento-pagar'],
      blocks: [
        p(tk('Quando a organização liga o financeiro, a página do evento ganha a aba Financeiro, com os preços de cada categoria (por exemplo adulto que joga, adulto que não joga, criança) e os extras.')),
        steps(
          tk('Na aba Financeiro, escolha a categoria de cada pessoa que vai com você e os extras.'),
          tk('Pague pelo Pix que aparece: o QR ou o "copia e cola", já com o valor que falta.'),
          tk('Toque em "Já paguei" e junte o comprovante. Ele fica numa pasta que só você e a organização abrem.'),
          tk('Quando a organização confirma o recebimento, a sua participação fica como paga e você é avisado.'),
        ),
        tip(tk('O que falta pagar aparece em Minha área → "Precisa de você" até você informar o pagamento.')),
        warn(tk('Você nunca se marca como pago: quem confirma é a organização ou a tesouraria do evento.')),
      ],
    },
    {
      id: 'evento-financeiro',
      flags: ['event_finance'],
      title: tk('Organizar o financeiro e as contas do evento'),
      summary: tk('Categorias com preço, Pix, quem pagou, despesas, rateio e prestação de contas.'),
      keywords: ['evento', 'financeiro', 'tesoureiro', 'pix', 'categoria', 'despesa', 'receita', 'rateio', 'prestação de contas', 'fechar', 'planilha', 'pagar por outro', 'acompanhante', 'quem paga'],
      guias: ['evento-financeiro'],
      blocks: [
        p(tk('O financeiro é opcional: nasce desligado em cada evento, e um dia de jogo sem dinheiro envolvido fica assim. Em Gerir evento → Financeiro, quem organiza liga o financeiro e nomeia os tesoureiros, que cuidam do dinheiro junto.')),
        list(
          tk('CONFIGURAR — categorias com preço (adulto ou criança, joga ou não), extras com opções, a chave Pix, as instruções, o prazo de pagamento e o que quem participa vê dos totais.'),
          tk('CAIXA — cada participação com o valor, o que entrou e a situação. "Registrar pagamento" aceita pagamento em partes; estornar pede motivo e nada se apaga. Pagamento registrado errado se corrige em "Corrigir", com motivo. O comprovante abre aqui.'),
          tk('QUEM PAGA POR OUTROS — em "Quem é cada pessoa", quem paga diz por quem paga: uma conta da plataforma ou o nome (com e-mail, se tiver). Quem tem conta é avisado de que a parte dele está paga, vê isso no próprio financeiro e não consegue pagar de novo; quem já tem a própria participação não entra na de outra pessoa. A lista do caixa mostra os nomes e a busca os acha.'),
          tk('CONTAS — despesas e receitas além das participações (quadra, churrasqueira, patrocínio), com anexo. O que ainda vai acontecer entra como previsto e não conta no saldo. O lápis corrige um lançamento errado, com motivo, e guarda a versão de antes.'),
          tk('RATEIO — dividir uma despesa entre os participantes pelo peso de cada categoria; a soma fecha no centavo.'),
          tk('FECHAR — a prestação de contas congela os números e diz o destino da sobra. Reabrir pede motivo.'),
        ),
        tip(tk('As participações pagas entram nas contas sozinhas. Não lance de novo.')),
      ],
    },
    {
      id: 'evento-administradores',
      flags: ['event_admins'],
      title: tk('Administradores do evento'),
      summary: tk('Dividir a organização do evento com membros do clube, atletas da plataforma ou pessoas de fora dela.'),
      keywords: ['evento', 'administrador', 'organizador', 'ajudante', 'equipe', 'e-mail', 'fora da plataforma'],
      guias: ['evento-administradores'],
      blocks: [
        p(tk('Em Gerir evento → Administradores, quem criou o evento (ou administra o clube) escolhe até 10 pessoas para organizar junto: membros do clube, atletas da plataforma ou alguém que ainda não tem conta.')),
        list(
          tk('O QUE ELES FAZEM — tudo o que a organização faz no evento: datas, participantes, convite, financeiro e os dias de jogo do evento.'),
          tk('QUEM AINDA NÃO TEM CONTA — escreva o nome e o e-mail e mande o convite pelo seu e-mail ou WhatsApp. A pessoa assume quando criar a conta com esse e-mail e confirmá-lo.'),
          tk('PRAZO — o chamado pelo e-mail vale 90 dias; depois, chame de novo.'),
          tk('QUEM MUDA A LISTA — só quem criou o evento ou administra o clube. Sair do clube não tira ninguém da lista: quem escolheu tira.'),
        ),
      ],
    },
    {
      id: 'evento-operacao',
      flags: ['event_operations'],
      title: tk('O dia do evento: presença, avisos, tarefas e duplicar'),
      summary: tk('As ferramentas da organização para o dia: chegada, lembretes, aviso por grupo, tarefas e o próximo evento.'),
      keywords: ['evento', 'presença', 'chegada', 'aviso', 'lembrete', 'tarefa', 'duplicar', 'repetir'],
      guias: ['evento-operacao'],
      blocks: [
        list(
          tk('PRESENÇA — marque quem chegou entre quem confirmou. O total conta os acompanhantes; com o financeiro ligado, há um atalho para receber de quem ainda deve.'),
          tk('LEMBRETES — ligados por evento: um dia antes para quem confirmou, perto do prazo de resposta para quem não respondeu e perto do prazo de pagamento para quem deve. Cada lembrete sai uma vez só.'),
          tk('AVISO PARA UM GRUPO — confirmados, sem resposta, talvez, lista de espera ou quem não pagou. A tela diz quantas pessoas recebem antes de enviar, e espera 10 minutos entre um aviso e outro.'),
          tk('TAREFAS — quem leva o quê, com quem faz e o que já está feito. Só a organização vê.'),
          tk('DUPLICAR — em Dados do evento, cria o próximo com as vagas, o financeiro, os administradores e os lembretes, e você marca o que mais levar: a equipe (quem tem conta recebe o convite de novo), o quadro e as tarefas (todas abertas), os parceiros como contatos (sem valores nem acordos) e o local. Datas, respostas e pagamentos não são copiados.'),
        ),
      ],
    },
    {
      id: 'evento-painel-equipe-tarefas',
      flags: ['event_operations', 'events_for_all'],
      title: tk('Painel, equipe e quadro de tarefas do evento'),
      summary: tk('O evento num relance, quem faz o quê e as tarefas em quadro ou em lista.'),
      keywords: ['evento', 'painel', 'dashboard', 'equipe', 'função', 'tarefa', 'quadro', 'kanban', 'lista', 'prazo', 'responsável', 'fechamento', 'encerrar', 'desligar', 'abas'],
      blocks: [
        p(tk('Em Gerir evento, a primeira aba é o PAINEL: um cartão por ferramenta ligada (participantes, presença, tarefas, equipe, financeiro, parceiros, programação, competições), com os números e o atalho para a aba.')),
        list(
          tk('PERSONALIZAR — quem organiza escolhe os cartões e a ordem para toda a organização. Cada pessoa ainda esconde um cartão só para si.'),
          tk('EQUIPE — chame pessoas da plataforma ou de fora dela, com uma ou mais funções (direção, financeiro, mesa, arbitragem, quadras, imprensa, recepção, saúde, voluntário) ou funções criadas por você. Quem tem conta recebe o convite e aceita.'),
          tk('QUEM É DA EQUIPE — vê a equipe e as tarefas e move as próprias tarefas, sem ver o resto da organização.'),
          tk('TAREFAS — com responsáveis, prazo, prioridade, etiquetas e checklist. Veja como quadro (colunas que você nomeia, de 2 a 8) ou como lista. Os modelos prontos de torneio e de evento criam as tarefas com o prazo contado a partir do primeiro dia.'),
          tk('NO CARTÃO — Editar, Excluir (pede confirmação) e Responsável, para entregar a tarefa a alguém da equipe sem abrir nada. Para mudar de coluna, arraste o cartão (no celular, pela alça ⋮⋮) ou use "Mover para".'),
          tk('PRAZOS — na véspera do prazo, o responsável é avisado. As tarefas de cada pessoa aparecem em Minha área → "Precisa de você".'),
          tk('FECHAMENTO — no fim do Painel, "Fechamento do evento" mostra o que ficou em aberto depois do evento (tarefas, pagamentos, contas, contrapartidas e parcelas) e leva à aba que resolve.'),
          tk('LIGAR E DESLIGAR — em Gerir evento → Geral, "Abas desta gestão" desliga as ferramentas que este evento não usa (programação, presença, avisos, equipe, tarefas, financeiro, parceiros, local, competições). A aba e o cartão do Painel somem para a organização; nada é apagado, e ligar de novo traz tudo de volta.'),
        ),
        tip(tk('No evento de clube, a equipe e as tarefas aparecem com a operação do dia ligada.')),
      ],
    },
    {
      id: 'evento-parceiros',
      flags: ['event_partners'],
      title: tk('Patrocinadores, fornecedores e locações do evento'),
      summary: tk('Cada parceiro com contato, acordo, parcelas e contrapartidas.'),
      keywords: ['evento', 'parceiro', 'patrocinador', 'patrocínio', 'apoio', 'fornecedor', 'prestador', 'locação', 'aluguel', 'contrato', 'contrapartida', 'parcela', 'relatório', 'banner', 'logo', 'telão', 'cota', 'mídia kit'],
      blocks: [
        p(tk('Em Gerir evento → Parceiros, quem organiza guarda cada patrocinador, apoio, parceiro institucional, mídia, fornecedor, prestador de serviço e locação, do primeiro contato ao fim do acordo. Só a organização vê.')),
        list(
          tk('SITUAÇÃO — em conversa, proposta enviada, fechado, entregue, encerrado ou recusado.'),
          tk('DINHEIRO — a receber (patrocínio), a pagar (fornecedor, locação), permuta ou sem valor. Cada parcela tem vencimento; a paga entra sozinha nas contas do evento e a que falta entra como prevista.'),
          tk('CONTRAPARTIDAS — o que o evento entrega ao parceiro (logo, faixa, nome da quadra), com prazo, marcadas como entregues.'),
          tk('NA PÁGINA — o patrocinador com acordo fechado pode aparecer na página do evento e no torneio dele, apresentando o evento, uma modalidade ou uma quadra.'),
          tk('BANNER, TELÃO E DESCRIÇÃO — em "Na página", envie o banner (4:1, ideal 1600 × 400 px), a imagem do telão (16:9, ideal 1920 × 1080 px), um texto sobre a marca e o link. O banner aparece na faixa do patrocínio, a imagem do telão vira uma tela do telão, e tocar na logo abre a ficha com tudo.'),
          tk('COTAS — em Cotas, a ordem da lista é a ordem na página; cada cota escolhe o tamanho da logo, se vai para os cartões de campeões e se aparece em "Seja patrocinador", com descrição, imagem, vagas e o link do mídia kit.'),
          tk('RELATÓRIO AO PATROCINADOR — um texto pronto para mandar à marca: o que foi combinado, as contrapartidas entregues e os números do evento (presenças, inscrições, atletas e jogos), sem nome nem contato de ninguém.'),
        ),
        warn(tk('Parcela paga não muda nem some: desfaça o pagamento antes. Com as contas do evento fechadas, o dinheiro dos parceiros fica travado até alguém reabrir.')),
      ],
    },
    {
      id: 'evento-local',
      flags: ['event_venue'],
      title: tk('O local do evento e as quadras na arena'),
      summary: tk('Onde vai ser, como chegar, áreas, materiais e o pedido de quadras a uma arena.'),
      keywords: ['evento', 'local', 'endereço', 'como chegar', 'área', 'material', 'quadra', 'arena', 'reservar', 'pedido', 'locação'],
      blocks: [
        p(tk('Em Gerir evento → Local, quem organiza diz onde o evento acontece: numa arena da plataforma ou num lugar de fora, com endereço e instruções de como chegar.')),
        list(
          tk('ÁREAS — quadras, recepção, estacionamento e o que mais o lugar tiver, cada uma com a sua observação.'),
          tk('MATERIAIS — o que precisa (redes, bolas, tendas), quantos, de quem e quanto custa, com a situação de cada um.'),
          tk('NA PÁGINA — com "Mostrar na página", o local, as instruções e as áreas aparecem para quem vê o evento. Os materiais nunca aparecem.'),
          tk('PEDIR QUADRAS — escolha a arena, os dias, os horários e as quadras e mande o pedido. A arena confirma ou recusa; confirmado, as quadras ficam bloqueadas no calendário dela e, com valor, nasce uma locação em Parceiros.'),
        ),
        tip(tk('Pedido ainda sem resposta pode ser cancelado por quem organiza.')),
      ],
    },
    {
      id: 'torneio-com-ferramentas-de-evento',
      flags: ['tournament_org_tools'],
      title: tk('Torneio básico ou com ferramentas de organização'),
      summary: tk('Ficar só com inscrições, modalidades e jogos, ou organizar a realização do torneio inteira por aqui.'),
      keywords: ['torneio', 'evento', 'ferramentas de organização', 'mega evento', 'organização', 'patrocínio', 'equipe', 'tarefas', 'avisos', 'local', 'fornecedor', 'premiação', 'troféu', 'medalha', 'brinde', 'kit', 'prêmio'],
      guias: ['torneio-ferramentas', 'torneio-premiacao'],
      blocks: [
        p(tk('O torneio é o evento. Todo torneio nasce BÁSICO: inscrições, modalidades, sorteio, jogos, resultados e o Financeiro (a sacola, por modalidade ou pelo número de inscrições). Quem organiza um torneio maior liga as "Ferramentas de organização": a gestão ganha as abas Equipe, Tarefas, Avisos aos inscritos, Patrocínio e fornecedores, Local e Premiação e brindes.')),
        list(
          tk('NA CRIAÇÃO — em Criar torneio, marque "Com ferramentas de organização".'),
          tk('DEPOIS — no torneio já criado, aba Geral → "Ferramentas de organização". Desligar só esconde as abas; nada é apagado.'),
          tk('EQUIPE — quem administra o torneio já aparece na equipe, com tudo liberado. Quem você chama vê Tarefas e Equipe e cada parte da gestão que você liberar (Geral, Inscrições, Sorteio, Resultados, Financeiro, Avisos, Local…), pela função ou só para a pessoa, quantas quiser. Quem tem "Montar a equipe" chama outras pessoas, dando só o que ele tem.'),
          tk('AVISOS — vão a todos os inscritos, a quem está na lista de espera, a quem ainda não pagou ou aos de uma modalidade.'),
          tk('PATROCÍNIO E LOCAL — patrocinadores, apoios, fornecedores e locações com parcelas, e o local (arena da plataforma ou não), com o pedido de quadras à arena.'),
          tk('PREMIAÇÃO E BRINDES — troféus, medalhas, prêmio em dinheiro, kits e brindes por modalidade e colocação, comprados ou de um parceiro. "Montar sugestão" cria o 1º, o 2º e o 3º de cada modalidade. O que falta comprar aparece como previsão nas contas do Financeiro; o que você marcar aparece na página do torneio, sem valores de custo.'),
        ),
        tip(tk('Torneio que já estava dentro de um evento segue funcionando; em Gerir evento → Competições, "Voltar a torneio básico" o tira do evento sem apagar nada.')),
        link('/torneios/criar', tk('Criar torneio')),
      ],
    },
    {
      id: 'evento-mural',
      flags: ['event_wall'],
      title: tk('O mural do evento'),
      summary: tk('Fotos, comentários e curtidas de quem participa.'),
      keywords: ['evento', 'mural', 'foto', 'comentário', 'curtir', 'denunciar'],
      guias: ['evento-mural', 'evento-ferramentas'],
      blocks: [
        p(tk('O mural é escolha de quem organiza cada evento: ele nasce desligado e só aparece depois de ligado (em Gerir evento → "O que este evento usa" ou, no dia de jogo, no cartão Mural). Ligado, a aba Mural é um espaço de quem participa: textos com fotos, curtidas e comentários. No dia de jogo do clube, o mural é o do evento.')),
        list(
          tk('QUEM VÊ — quem pode ver o evento. Nos Ajustes do mural, a organização escolhe se todos publicam ou só ela, e se os comentários ficam abertos.'),
          tk('APAGAR — quem publicou edita e apaga o que é seu; a organização fixa, oculta e apaga o que não cabe, e o autor é avisado.'),
          tk('DENUNCIAR — três denúncias de pessoas diferentes tiram a publicação do ar até a organização devolver ou apagar.'),
        ),
      ],
    },
    {
      id: 'reservas-aulas',
      title: tk('Reservar quadra e marcar aula'),
      summary: tk('Do lado de quem contrata.'),
      keywords: ['reserva', 'quadra', 'aula', 'professor', 'agendar', 'lista de espera', 'espera'],
      guias: ['reservar-quadra', 'minhas-reservas', 'encontrar-professor'],
      blocks: [
        p(tk('Em Arenas você encontra quadras por cidade, vê preços e horários, e pede a reserva. A arena responde confirmando ou recusando — você acompanha em "Minhas reservas".')),
        p(tk('Em Aulas você encontra professores, vê o perfil, os pacotes e a agenda, e marca. Suas aulas ficam em "Minhas aulas".')),
        p(tk('Se a arena tem agenda de aulas, as próximas aparecem na própria página dela, em "Aulas e professores" — dá para se matricular ali mesmo. As matrículas de todas as arenas também ficam em "Minhas aulas".')),
        link('/arenas', tk('Procurar quadra')),
        link('/minhas-reservas', tk('Minhas reservas')),
        link('/coaches', tk('Procurar professor')),
        link('/minhas-aulas', tk('Minhas aulas')),
        tip(tk('Ao marcar aula, só aparecem os horários livres do professor. Nenhum serve, ou ele ainda não publicou horários? Mande uma mensagem para combinar ou entre na lista de espera: avisamos quando ele abrir horários ou uma vaga for liberada.')),
        warn(tk('Pedir reserva não é o mesmo que ter reserva: só vale depois que a arena confirma.')),
      ],
    },
    {
      id: 'treino',
      title: tk('Organizar o meu treino'),
      summary: tk('O treino de hoje, planos de semanas, o diário e a evolução.'),
      keywords: [
        'treino', 'treinar', 'drill', 'plano', 'planejar', 'diário', 'registrar', 'evolução',
        'carga', 'rotina', 'modo quadra', 'semana', 'organizar meu treino',
      ],
      guias: ['treino-hoje', 'treino-plano', 'treino-evolucao'],
      blocks: [
        p(tk('O Treino reúne, num lugar só, o que você vai treinar, o que já treinou e como está evoluindo. Ele fica na Minha área e no card "Treino" do início (se você o escolher).')),
        list(
          tk('HOJE — o treino do dia: o do seu plano ativo; se não houver, o que o seu professor mandou com prazo; senão, uma sugestão pelo seu foco e pelo seu nível. "Modo quadra" deixa a tela acesa e conta o tempo de cada bloco.'),
          tk('PLANOS — de 1 a 16 semanas, nos dias e no tempo que você tem. O assistente monta e você ajusta dia a dia: "Editar o dia" acrescenta vários itens da biblioteca de uma vez (com busca, tipo, "do meu nível" e "salvos"), muda a ordem, mostra se o dia cabe no tempo do plano e pode repetir o dia nas semanas seguintes. No dia de hoje, "Treinar agora" abre o modo quadra. O plano ativo vira o "Hoje".'),
          tk('DIÁRIO — o que você fez, semana a semana, com o planejado ao lado. O que ficou para depois não é falha: a semana segue.'),
          tk('EVOLUÇÃO — minutos e carga por semana (o esforço que você deu, de 0 a 10, vezes os minutos), quanto variou, em que áreas você treinou, uma autoavaliação a cada 4 semanas e o que você já domina.'),
        ),
        steps(
          tk('Abra o Treino e responda às três perguntas da rotina (dias, tempo, onde treina).'),
          tk('Em Hoje, toque em "Começar" — ou escolha um drill na Biblioteca e "Pôr no meu treino".'),
          tk('Ao terminar, registre: o que fez, quanto tempo e o esforço. Leva três toques.'),
        ),
        p(tk('Você pode compartilhar uma sessão do diário com o seu professor: ele vê, comenta e confirma. Só quem você escolheu vê; o resto do diário é só seu.')),
        p(tk('O vínculo de aluno vale enquanto aquele professor for seu professor. Em "Minhas aulas → Meus professores" você aceita ou recusa um convite e, quando quiser, deixa de ser aluno: ele para de ver o que você compartilhou e de enviar treinos. Só volta se você aceitar um novo convite.')),
        link('/treino', tk('Abrir o Treino')),
        warn(tk('Não registre informações de saúde (dor, lesão, remédio) no diário. Para isso, procure um profissional de saúde.')),
      ],
    },
    {
      id: 'carreira-registrar',
      flags: ['athlete_career'],
      title: tk('Registrar um torneio de fora'),
      summary: tk('A Carreira junta os torneios daqui e os que você jogou fora do PickleRush, numa linha do tempo só sua.'),
      keywords: [
        'carreira', 'minha carreira', 'torneio de fora', 'registrar torneio', 'histórico', 'linha do tempo',
        'medalha', 'pódio', 'foto', 'federação', 'modo lista', 'vários de uma vez', 'repetir',
      ],
      guias: ['carreira-registrar'],
      blocks: [
        p(tk('Na Carreira, "Registrar torneio" pede só o nome, a data, o formato (Simples, Duplas, Equipe ou Americano), a categoria (Masc, Fem ou Mista) e, se quiser, a medalha. Data passada entra como jogado; data futura, como planejado. Depois de salvar, "Outra categoria" acrescenta mais uma.')),
        list(
          tk('A FICHA — toque no torneio para completar em camadas: o resultado (colocação, faixa, pontos que a federação deu, a federação e o link), a foto da medalha, do pódio ou da chave, a dupla e o balanço. O cartão diz "3 de 4" e o próximo passo.'),
          tk('VÁRIOS DE UMA VEZ — para o passado: uma linha por torneio (ano, nome, categoria, medalha), tudo salvo junto.'),
          tk('REPETIR — o torneio do ano passado volta com o nome, o organizador, a cidade e a federação preenchidos.'),
          tk('SEM SINAL — o que você salvou fica guardado no aparelho e é enviado quando a conexão volta.'),
          tk('É ESTE? — se o torneio parece um do PickleRush em que você jogou, a ficha pergunta. Confirmando, ele aparece uma vez só, com o selo oficial.'),
        ),
        p(tk('Os pódios de fora aparecem na estante de troféus, na aba "Fora da plataforma", com o cartão para compartilhar (com o rodapé "resultado declarado").')),
        link('/carreira', tk('Abrir a Carreira')),
        tip(tk('Por padrão, só você vê a sua carreira. A dupla que você convida vê a data e o resultado para confirmar; o professor vê só o torneio que você mandar, mas inteiro, com as anotações, o link e as fotos; o perfil público, só o que você publicar.')),
        warn(tk('O resultado que você digita é declarado: ele nunca entra em ranking, rating nem XP. Evite fotos com o rosto de crianças.')),
      ],
    },
    {
      id: 'carreira-balanco',
      flags: ['athlete_career'],
      title: tk('O balanço do torneio de fora e a retrospectiva'),
      summary: tk('Depois do torneio, o balanço vira a semana de treino sugerida; no fim do ano, a temporada vira um cartão.'),
      keywords: [
        'balanço', 'torneio de fora', 'semana de treino', 'drills', 'retrospectiva', 'temporada', 'cartão',
        'parceria', 'meu desempenho', 'declarados',
      ],
      guias: ['carreira-registrar'],
      blocks: [
        p(tk('Na ficha do torneio de fora, a camada "Balanço" abre o mesmo balanço do jogo do Centro de Treino, já com o torneio: como foi, o que funcionou e o que faltou (até 3 de cada). Só aparece para torneio já jogado, e é um balanço por torneio — refazer substitui o anterior.')),
        list(
          tk('A SEMANA SUGERIDA — salvo o balanço, a plataforma junta o que faltou com os seus balanços recentes e sugere os dias e os drills. Nada entra nos seus treinos sem você tocar em "Adicionar".'),
          tk('SEM COBRANÇA — o torneio de fora não vira pendência de balanço. O convite é o botão na ficha.'),
          tk('MEU DESEMPENHO — o bloco "Fora da plataforma" mostra os torneios, pódios e títulos declarados, à parte. "Incluir declarados" mostra a soma com os números daqui, com o selo e dizendo de onde vem cada parte; o aproveitamento continua só com os jogos daqui.'),
          tk('RETROSPECTIVA — na temporada que acabou (e, na do ano, a partir de dezembro), a linha do tempo oferece o cartão com os torneios, as medalhas e a parceria do ano, para baixar ou compartilhar. Se houver torneio de fora na conta, o cartão diz "Inclui resultado declarado".'),
        ),
        link('/carreira', tk('Abrir a Carreira')),
        warn(tk('O resultado declarado nunca entra em ranking, rating nem XP, nem pelo cartão. O balanço conta nas missões de balanço como o de qualquer jogo — é a reflexão que vale, não a colocação.')),
      ],
    },
    {
      id: 'carreira-selos',
      flags: ['athlete_career'],
      title: tk('Selos de confiança da carreira'),
      summary: tk('Declarado ou oficial: de onde veio cada resultado da sua linha do tempo.'),
      keywords: ['selo', 'declarado', 'oficial', 'confiança', 'verificado', 'carreira'],
      blocks: [
        p(tk('Cada item da linha do tempo leva um selo, que a plataforma calcula — ninguém o digita.')),
        list(
          tk('OFICIAL — veio da plataforma: um torneio do PickleRush em que você jogou, um dia de jogo publicado ou os pontos lançados por uma federação. Também o torneio de fora em que você respondeu "É este" a um torneio daqui.'),
          tk('CONFIRMADO PELA DUPLA — você registrou e a dupla (com conta, maior de 18) confirmou que foi assim. Mudar a data, a categoria ou a colocação pede a confirmação de novo; trocar o nome do torneio, não.'),
          tk('DECLARADO — você registrou. Fica na sua carreira e na estante "Fora da plataforma", mas nunca soma em ranking, rating nem XP.'),
        ),
        link('/carreira', tk('Abrir a Carreira')),
      ],
    },
    {
      id: 'carreira-dupla',
      flags: ['athlete_career'],
      title: tk('A dupla confirma o torneio de fora'),
      summary: tk('Peça para quem jogou com você confirmar o resultado — e, se quiser, deixar a visão dela sobre o seu jogo.'),
      keywords: ['dupla', 'parceiro', 'parceira', 'confirmar', 'confirmação', 'visão da dupla', 'carreira', 'denunciar', 'selo'],
      guias: ['carreira-registrar'],
      blocks: [
        p(tk('Na ficha de um torneio de fora já jogado, escolha a dupla da lista de usuários (aparecem primeiro as pessoas com quem você já jogou). Salvo, a camada "Dupla" oferece "Pedir confirmação": a dupla recebe um aviso e responde "Confirmo" ou "Não foi assim". Confirmado, o torneio ganha o selo "Confirmado pela dupla".')),
        list(
          tk('SÓ QUEM FOI CITADO CONFIRMA — e só maiores de 18 anos pedem ou confirmam. Dupla sem conta continua na ficha e pode ser convidada pelo WhatsApp.'),
          tk('MUDOU A DATA OU O RESULTADO? — a confirmação fica pendente de novo e a dupla é avisada. Trocar só o nome do torneio não pede nada.'),
          tk('A VISÃO DA DUPLA — depois de confirmar, a dupla pode dizer até 3 pontos fortes e 3 a melhorar, e sugerir um treino. Só vocês dois veem. Você escolhe "Usar no meu treino" (entra no foco dos seus balanços, dizendo que veio dela) ou "Guardar".'),
          tk('PÔR NA MINHA CARREIRA TAMBÉM — quem confirmou pode copiar o torneio para a própria carreira, já preenchido; os dois registros ficam ligados.'),
          tk('DENUNCIAR — algo ofensivo, falso ou com dado pessoal: "Denunciar" leva à moderação da plataforma, que decide com motivo e avisa quem perdeu algo.'),
        ),
        link('/carreira', tk('Abrir a Carreira')),
        warn(tk('A confirmação e a visão da dupla nunca entram em ranking, rating nem XP. Apagar o pedido, retirar a visão ou desfazer a confirmação pede um segundo toque e vale a qualquer hora, menos para quem foi denunciado enquanto a denúncia está aberta. Há um limite de pedidos por dia e de pedidos abertos com a mesma pessoa.')),
      ],
    },
    {
      id: 'carreira-dupla-sem-conta',
      flags: ['athlete_career'],
      title: tk('Convidar a dupla que não tem conta'),
      summary: tk('Pelo WhatsApp, com um link que vale uma vez: quem entrar por ele vira a dupla do torneio e confirma.'),
      keywords: ['dupla', 'sem conta', 'convite', 'convidar', 'whatsapp', 'link', 'carreira', 'parceiro'],
      guias: ['carreira-registrar'],
      blocks: [
        p(tk('Na ficha de um torneio de fora já jogado, a dupla digitada só com o nome ganha o botão "Convidar pelo WhatsApp". A ficha mostra o link na hora, com "Abrir o WhatsApp" (a mensagem já vem pronta e você escolhe o contato) e "Copiar link". O link só aparece naquele momento: mande ou copie antes de fechar a ficha.')),
        list(
          tk('UM USO, 14 DIAS — o link vale uma vez só e vence em 14 dias. Gerar um novo derruba o anterior; "Cancelar o convite" faz ele parar de valer na hora.'),
          tk('QUEM ABRE O LINK — cria a conta (ou entra) e toca em "Sou eu". A conta passa a ser a dupla do torneio e o pedido de confirmação abre em seguida, como em qualquer dupla com conta.'),
          tk('NUNCA TROCA UMA CONTA — se a dupla já tiver uma conta no registro, o link não vale. E você não pode aceitar o próprio convite.'),
          tk('MENORES DE 18 — não convidam nem são convidados.'),
          tk('NENHUM TELEFONE — a plataforma não guarda o número nem o link inteiro, só uma marca que serve para conferir.'),
        ),
        link('/carreira', tk('Abrir a Carreira')),
      ],
    },
    {
      id: 'carreira-vitrine',
      flags: ['athlete_career'],
      title: tk('Mostrar um torneio de fora no perfil público'),
      summary: tk('Você escolhe, torneio a torneio, o que aparece no seu perfil — e tira quando quiser.'),
      keywords: ['vitrine', 'perfil público', 'mostrar', 'publicar', 'parcerias', 'carreira', 'privacidade', 'foto'],
      guias: ['carreira-registrar'],
      blocks: [
        p(tk('A carreira é só sua até você escolher. Na ficha de um torneio de fora já jogado, a camada "Perfil público" mostra o que vai e o que nunca vai; "Mostrar no meu perfil público" põe o torneio no bloco "Carreira" do seu perfil, com o selo à vista.')),
        list(
          tk('O QUE VAI — o nome do torneio, a data, a cidade, a categoria, a colocação, o selo e as fotos que você escolher (até 6 na vitrine toda, só com descrição, sem os dados escondidos da foto).'),
          tk('O QUE NUNCA VAI — anotações, link, custo, metas, o balanço e a visão da dupla.'),
          tk('A DUPLA — aparece como "com dupla". O nome e a foto dela entram só se ela confirmou o torneio e permitiu, nos pedidos das duplas; ela desliga quando quiser. As parcerias do perfil saem só dessas duplas.'),
          tk('MENORES DE 18 — não têm vitrine pública: a carreira continua só deles.'),
          tk('TIRAR — "Tirar do perfil" apaga o item e as fotos públicas na hora. Apagar o torneio ou a conta também tira.'),
        ),
        link('/carreira', tk('Abrir a Carreira')),
        warn(tk('No perfil, "Declarado" quer dizer que ninguém conferiu. O resultado declarado nunca entra em ranking, rating nem XP.')),
      ],
    },
    {
      id: 'carreira-planejar',
      flags: ['athlete_career'],
      title: tk('Os próximos torneios, as metas e o professor'),
      summary: tk('Planejar a temporada: o plano com prazos e foco, as metas, a posição no ranking e o que mostrar ao professor.'),
      keywords: [
        'próximos', 'planejar', 'plano', 'prazo de inscrição', 'contagem', 'principal', 'meta', 'metas da temporada',
        'foco', 'professor', 'ranking', 'posição', 'calendário', 'carreira',
      ],
      guias: ['carreira-planejar'],
      blocks: [
        p(tk('A aba "Próximos" da Carreira junta o seu plano e os torneios que vêm por aí: os da agenda das federações em que você é filiado, os chancelados e os públicos do PickleRush, na sua região. "Pôr no meu plano" cria o torneio planejado já preenchido; nada entra sem o seu toque.')),
        list(
          tk('PRIORIDADE — Principal, Importante ou Só para jogar. A contagem regressiva vai para o principal mais próximo (sem nenhum principal, para o próximo torneio do plano), aqui e no card "Carreira" do início.'),
          tk('PRAZO DE INSCRIÇÃO — com o prazo na ficha, chega um aviso 3 dias antes, enquanto você não marcar "Já me inscrevi". Um dia depois do torneio chega o "Como foi?": na ficha, responda "Joguei" ou "Não fui". O "não fui" fica guardado e sai das contagens de torneios jogados.'),
          tk('META E FOCO — a ficha do planejado guarda a meta do torneio e o foco do treino até lá, sugerido pelo que mais aparece a melhorar nos seus balanços. Depois do torneio, a ficha pergunta se o foco funcionou.'),
          tk('METAS DA TEMPORADA — de resultado (torneios jogados, pódios, federados) ou de processo. Cada número diz de onde conta; deixar uma meta de lado não é falhar.'),
          tk('POSIÇÃO NO RANKING — a oficial vem do ranking das federações daqui; a de outro ranking você anota. As duas nunca se misturam na mesma linha do gráfico.'),
          tk('MANDAR AO MEU PROFESSOR — na ficha, mostra o torneio e o balanço dele ao professor, enquanto o vínculo estiver ativo. O registro vai inteiro: anotações, link e fotos também. Ele recebe um aviso e encontra o torneio no Centro de Treino, na aba "Alunos", abrindo o seu nome. Terminou o vínculo, o acesso fecha sozinho.'),
        ),
        link('/carreira?aba=proximos', tk('Abrir os próximos')),
        warn(tk('Planejar, metas e posições anotadas nunca entram em ranking, rating nem XP.')),
      ],
    },
    {
      id: 'carreira-xp',
      flags: ['athlete_career'],
      title: tk('A carreira na gamificação: ficha completa e conquistas'),
      summary: tk('O que a Carreira rende de XP e de conquistas — e por que o resultado declarado não rende nada.'),
      keywords: ['xp', 'ficha completa', 'gamificação', 'conquista', 'historiador', 'teto', 'carreira', 'pontos', 'nível'],
      blocks: [
        p(tk('A plataforma premia registrar e refletir sobre os torneios de fora, nunca o resultado que você digitou: campeão e fase de grupos rendem o mesmo.')),
        list(
          tk('FICHA COMPLETA — a ficha de um torneio já jogado com a colocação de cada categoria, ao menos uma foto e o balanço respondido rende um pouco de XP, concedido pelo servidor, uma vez por torneio e com teto por mês. Os valores de hoje estão no guia da gamificação.'),
          tk('DESFAZER — apagar o registro, tirar a foto ou apagar o balanço zera o XP daquela ficha. Refazer a mesma ficha não rende de novo.'),
          tk('FORA DA TEMPORADA — o XP da ficha não entra no placar da temporada, como os outros prêmios do servidor. O torneio ligado a um do PickleRush ("É este") não rende: o oficial já conta.'),
          tk('MAIORES DE 18 — o XP da ficha é só para maiores de 18 anos, com a data de nascimento no cadastro. Quem é menor registra, completa e reflete do mesmo jeito; só o XP não é concedido.'),
          tk('CONQUISTAS — a família "Torneios de fora" tem conquistas de hábito: o primeiro registro, a coleção de registros, as fichas completas, balanços e a meta de processo cumprida.'),
        ),
        link('/gamification/como-funciona?termo=ficha-completa', tk('Os valores exatos, no guia')),
        warn(tk('O resultado declarado nunca entra em ranking, rating, placar da temporada nem conquista.')),
      ],
    },
    {
      id: 'balanco-do-jogo',
      title: tk('O balanço do jogo e a semana de treino sugerida'),
      summary: tk('Depois de jogar, contar como foi — e receber drills para a semana.'),
      keywords: [
        'balanço', 'balanço do jogo', 'depois do jogo', 'desempenho', 'ponto forte', 'ponto fraco',
        'melhorar', 'evoluir', 'sugestão', 'drill da semana', 'plano', 'autoavaliação do jogo',
      ],
      guias: ['treino-balanco'],
      blocks: [
        p(tk('O balanço do jogo é opcional e só seu: cada pessoa liga para si, no Treino → Balanço ou em Configurações. Ligado, depois de um dia de jogo, de um torneio ou de uma reserva de quadra a plataforma pergunta como foi — e sugere o que treinar na semana.')),
        list(
          tk('AS PERGUNTAS — como foi o jogo (1 a 5), o que funcionou e o que faltou (até 3 de cada), se você sente que evoluiu, como estavam o corpo e a cabeça, e uma anotação, se quiser. Leva um minuto.'),
          tk('A SUGESTÃO — até 2 focos, saídos do que faltou HOJE e do que se repete nos seus balanços, mais um ponto forte para manter. Os drills vêm da Biblioteca, no seu nível, nos dias da sua rotina.'),
          tk('SEMANA MAIS LEVE — se o corpo ou a cabeça estavam no limite, a sugestão tem menos dias e menos intensidade.'),
          tk('VOCÊ DECIDE — escolha os dias e toque em "Adicionar aos meus treinos". Com um plano ativo em andamento, os dias entram nele; sem plano, vira um plano curto, a "Semana do balanço". Ou toque em "Agora não": o balanço fica salvo do mesmo jeito.'),
        ),
        steps(
          tk('Ligue o balanço no Treino → Balanço (ou em Configurações).'),
          tk('Depois de jogar, o jogo aparece no Balanço e no seu início. Toque em "Fazer o balanço".'),
          tk('Veja a semana sugerida, tire os dias que não servem e adicione aos seus treinos.'),
        ),
        p(tk('Jogou e o jogo não aparece? Use "Balanço de outro jogo" e diga a data. Só entram os jogos dos últimos 7 dias, depois que terminam, e só os de depois que você ligou — ligar não cobra o passado.')),
        tip(tk('Com a gamificação ligada, quem usa o balanço ganha missões da semana e do mês para fazer os balanços.')),
        link('/treino?aba=balanco', tk('Abrir o Balanço')),
      ],
    },
    {
      id: 'treino-biblioteca',
      title: tk('Achar, salvar e indicar drills e treinos'),
      summary: tk('A biblioteca, quem criou cada item, copiar e adaptar, indicar a outro atleta.'),
      keywords: [
        'biblioteca', 'drill', 'exercício', 'jogada', 'fundamento', 'físico', 'estudo', 'regra',
        'indicar', 'compartilhar', 'copiar', 'adaptar', 'favorito', 'recebidos', 'autor',
      ],
      guias: ['treino-biblioteca'],
      blocks: [
        p(tk('A Biblioteca mostra tudo o que você pode ver: o conteúdo da Equipe PickleRush, o que os professores publicaram, o que a comunidade publicou e o que o SEU professor deixou só para os alunos dele. Cada item diz quem o criou — e leva o selo "IA" quando foi feito com ajuda de inteligência artificial.')),
        list(
          tk('TIPOS — drill (exercício de quadra), treino (uma sessão em blocos), fundamento (golpe), jogada (tática), exercício físico e estudo (regra, vídeo, leitura).'),
          tk('FILTROS — por tipo, habilidade, nível (2.0 a 8.0), local e origem. "Do meu nível" usa o seu nível na plataforma; quem não tem nível vê tudo.'),
          tk('A FICHA — o diagrama da quadra, o objetivo, a montagem, o passo a passo, o corpo ponto a ponto (nos golpes), dicas curtas, o CERTO ao lado do ERRADO, erros comuns com a correção, como saber se você fez certo, as fases do movimento, como deixar mais fácil ou mais difícil, a meta e a segurança. Ficha longa ganha um índice no topo.'),
        ),
        steps(
          tk('Abra um item e toque em "Indicar" para mandá-lo a outros atletas, com um recado.'),
          tk('O que mandarem para você aparece em "Recebidos"; marque como feito quando fizer.'),
          tk('Gostou mas quer mudar? "Copiar e adaptar" cria uma cópia sua, com crédito a quem fez o original.'),
        ),
        tip(tk('Achou algo errado ou perigoso num item? Use "Denunciar" na ficha: a equipe da plataforma revisa.')),
        link('/treino?aba=biblioteca', tk('Abrir a Biblioteca')),
      ],
    },
    {
      id: 'treino-golpes',
      title: tk('Aprender os golpes: a trilha dos golpes'),
      summary: tk('Cada golpe e movimento do pickleball, do básico ao avançado, com o certo e o errado.'),
      keywords: [
        'golpe', 'golpes', 'trilha', 'fundamento', 'técnica', 'movimento', 'aprender', 'saque', 'devolução',
        'drive', 'dink', 'drop', 'voleio', 'reset', 'lob', 'smash', 'erne', 'empunhadura', 'certo e errado',
      ],
      guias: ['treino-golpes'],
      blocks: [
        p(tk('A trilha dos golpes reúne os golpes e movimentos do pickleball numa ordem de aprender: o que vem antes é a base do que vem depois. Ela fica no topo da Biblioteca, em "Trilha dos golpes".')),
        list(
          tk('FAMÍLIAS — base do jogo (empunhadura, prontidão, deslocamento), saque e devolução, golpes de fundo, transição, cozinha, rede e jogadas avançadas.'),
          tk('CADA GOLPE — o passo a passo, o corpo ponto a ponto (empunhadura, olhar, pés, pernas, tronco, braço, punho e raquete), o certo ao lado do errado com o porquê, os erros comuns com a correção, como saber se você fez certo e quando usar no jogo.'),
          tk('NA FICHA — o golpe anterior e o próximo da trilha, e os drills que treinam aquele golpe.'),
        ),
        steps(
          tk('Abra a Biblioteca e toque em "Trilha dos golpes".'),
          tk('Comece pelo "Seu próximo golpe" ou escolha uma família.'),
          tk('Na ficha, leia o ponto a ponto, treine um drill sugerido e marque o seu domínio: Aprendendo, Consistente ou Dominado.'),
        ),
        tip(tk('"Só os que faltam dominar" esconde o que você já marcou como dominado. O seu domínio é só seu: ninguém mais vê.')),
        link('/treino/golpes', tk('Abrir a trilha dos golpes')),
      ],
    },
    {
      id: 'treino-criar',
      title: tk('Criar um drill ou um treino'),
      summary: tk('O modelo, o certo e o errado, o diagrama, as imagens e vídeos — e quem vê.'),
      keywords: [
        'criar', 'drill', 'treino', 'publicar', 'privado', 'público', 'revisão', 'diagrama',
        'vídeo', 'imagem', 'foto', 'upload', 'enviar vídeo', 'youtube', 'ia', 'inteligência artificial',
      ],
      guias: ['treino-criar'],
      blocks: [
        p(tk('Qualquer pessoa cria. O formulário segue o modelo que os cursos de treinador usam, e só mostra as partes que valem para o tipo escolhido. Um medidor mostra o que ainda falta — ele orienta, não impede salvar.')),
        list(
          tk('DICAS CURTAS — uma ideia por dica, apontando para FORA do corpo: "mire no pé do adversário" ensina mais que "dobre o joelho".'),
          tk('CERTO × ERRADO — o errado só ajuda AO LADO do certo. Escreva os dois.'),
          tk('ERROS COMUNS — sempre com a correção.'),
          tk('DIAGRAMA — toque na quadra para pôr jogadores, bola, cones, alvos e setas; arraste para mover (ou use os botões de seta).'),
          tk('MÍDIA — imagem ou vídeo por link (YouTube, Vimeo) ou enviando o arquivo: vídeo de até 60 segundos e 60 MB, imagem de até 3 MB.'),
        ),
        list(
          tk('SÓ EU — fica só para você.'),
          tk('PÚBLICO — vai para a Biblioteca de todos depois da revisão da equipe. O professor que a equipe já verificou publica direto.'),
          tk('MEUS ALUNOS — só para professor: os alunos com vínculo ativo veem.'),
        ),
        steps(
          tk('Toque em "Criar" no Treino e escolha o tipo.'),
          tk('Preencha o que fizer sentido; a prévia mostra como a ficha vai ficar.'),
          tk('Escolha quem vê e salve. O rascunho fica guardado no aparelho enquanto você escreve.'),
        ),
        p(tk('"Criar com IA" monta um pedido para você copiar e colar na IA que preferir; a resposta dela, colada de volta, preenche o formulário. Revise tudo antes de publicar: a IA erra.')),
        warn(tk('Quem tem menos de 18 anos não envia arquivos — o link de um vídeo continua valendo. E publique só imagem e vídeo que você tem direito de usar.')),
        link('/treino/novo', tk('Criar agora')),
      ],
    },
  ],
};

/* ================================================================= ARENA == */

const ARENA = {
  id: HELP_SECTION.ARENA,
  label: tk('Arena'),
  tagline: tk('Abrir, configurar, receber reservas, vender e medir.'),
  audience: tk('Quem tem quadra'),
  articles: [
    {
      id: 'gamificacao-engajamento-arena',
      title: tk('Engajamento dos seus clientes (gamificação)'),
      summary: tk('Saúde da arena, metas, desafios e recompensas para quem joga aí.'),
      keywords: ['gamificação', 'gamificacao', 'engajamento', 'clientes', 'desafio', 'recompensa', 'meta', 'saúde', 'fidelizar', 'prêmio', 'código'],
      guias: ['gamificacao-oferecer-arena', 'gamificacao-recompensa-arena'],
      blocks: [
        p(tk('Na Central da arena, em Desempenho → Engajamento, você acompanha a saúde da arena, define metas e oferece desafios e recompensas a quem joga aí. Tudo nasce do que acontece nas suas quadras — nada é digitado à mão.')),
        list(
          tk('SAÚDE — uma nota de 0 a 100 que só você vê, com o número que motivou cada dimensão e sugestões com motivo concreto. Uma arena nova não tem "nota zero em satisfação": tem satisfação ainda não medida.'),
          tk('METAS DO MÊS — números que você escolhe (jogos, jogadores novos…); o progresso sai das reservas reais e a meta recomeça todo mês.'),
          tk('DESAFIOS — competições com métrica, prazo e prêmio em XP. O servidor mede e credita; você não calcula nada.'),
          tk('RECOMPENSAS — um benefício (hora de quadra, bebida, desconto) para quem cumpre critérios. Quem se qualifica pede e recebe um código; você confere e marca como usado.'),
        ),
        steps(
          tk('Abra a Central da arena → Desempenho → Engajamento.'),
          tk('Em "Desafios", toque em "Novo desafio": dê um nome, escolha o que medir, as datas e os prêmios.'),
          tk('Em "Recompensas", toque em "Nova recompensa" e defina o critério e a quantidade.'),
          tk('Quando alguém pedir, use Liberar, Marcar como usada ou Recusar na lista de pedidos.'),
        ),
        warn(tk('Fonte que não carregou aparece como "não deu para medir", nunca como zero — e o desafio publicado não pode mais ser editado, só cancelado.')),
        tip(tk('Cada módulo (saúde, desafios, recompensas) pode estar desligado pela plataforma; a aba mostra só o que está ligado.')),
      ],
    },
    {
      id: 'criar-arena',
      title: tk('Publicar a sua arena'),
      summary: tk('O mínimo para aparecer e começar a receber pedidos.'),
      keywords: ['criar arena', 'cadastrar', 'publicar', 'onboarding'],
      guias: ['cadastrar-arena'],
      blocks: [
        p(tk('Criar a arena leva poucos minutos. O que a faz ser encontrada é o básico bem preenchido: nome, cidade, endereço, fotos e quadras.')),
        steps(
          tk('Crie a arena e preencha as informações: nome, descrição, endereço, contato.'),
          tk('Envie FOTOS. É o que mais pesa na decisão de quem procura quadra.'),
          tk('Cadastre as QUADRAS: quantas, tipo de piso, cobertura, iluminação.'),
          tk('Defina PREÇOS por faixa de horário e dia da semana.'),
          tk('Escreva as REGRAS da casa (antecedência, cancelamento, o que está incluído).'),
        ),
        link('/arenas/criar', tk('Criar minha arena')),
        tip(tk('Há um roteiro de onboarding que conduz esses passos na ordem. Vale seguir até o fim antes de divulgar.')),
      ],
    },
    {
      id: 'gerir-reservas',
      title: tk('Receber e gerenciar reservas'),
      summary: tk('Solicitações, calendário e clientes.'),
      keywords: ['reserva', 'solicitação', 'calendário', 'agenda', 'cliente'],
      guias: ['responder-reservas'],
      blocks: [
        p(tk('Pedidos de reserva chegam em SOLICITAÇÕES. Você confirma ou recusa, e quem pediu é avisado. O contador no menu mostra quantos estão aguardando.')),
        list(
          tk('SOLICITAÇÕES — a fila de pedidos aguardando resposta.'),
          tk('CALENDÁRIO — a visão de ocupação das quadras.'),
          tk('RESERVAS (ADMIN) — criar e ajustar reservas você mesmo, inclusive para quem ligou por telefone.'),
          tk('CLIENTES — quem já reservou na sua arena.'),
        ),
        tip(tk('No topo da Central, "Precisa de você" junta o que está esperando a arena agir — reservas para confirmar, pedidos do app para entregar, faltas para marcar e mensalidades em atraso. Toque num item para ir direto à aba que resolve.')),
        warn(tk('Pedido sem resposta trava o horário na cabeça do cliente e não trava na sua agenda. Responder rápido é o que evita conflito de horário.')),
      ],
    },
    {
      id: 'pedidos-de-eventos',
      flags: ['event_venue'],
      title: tk('Pedidos de quadras para eventos'),
      summary: tk('Quem organiza um evento pede quadras e horários; a arena confirma ou recusa.'),
      keywords: ['evento', 'pedido', 'quadra', 'reserva', 'bloqueio', 'torneio', 'locação'],
      blocks: [
        p(tk('Em Reservas → Pedidos de eventos chegam os pedidos de quem organiza um evento na sua arena: os dias, os horários, as quadras e o valor combinado.')),
        list(
          tk('CONFIRMAR — as quadras ficam bloqueadas no seu calendário naqueles horários, e reserva nenhuma cai em cima.'),
          tk('CONFLITO — se já há reserva ou bloqueio no horário, a tela avisa e você decide se confirma mesmo assim.'),
          tk('RECUSAR — diga o motivo; quem pediu é avisado.'),
        ),
        tip(tk('Pedido esperando resposta aparece em "Precisa de você", no topo da Central.')),
      ],
    },
    {
      id: 'precos-regras',
      title: tk('Estrutura, preços e regras'),
      summary: tk('Quadras, faixas de preço e as condições da casa.'),
      keywords: ['preço', 'quadra', 'regras', 'horário', 'valor'],
      guias: ['configurar-quadras'],
      blocks: [
        p(tk('Em "Estrutura e preços" ficam as três coisas que definem o que você vende:')),
        list(
          tk('QUADRAS — cada quadra com as suas características.'),
          tk('PREÇOS — por faixa de horário e dia. É comum ter valor diferente em horário de pico.'),
          tk('REGRAS — antecedência mínima, política de cancelamento, o que está incluído.'),
        ),
        tip(tk('Regras escritas com clareza evitam a maior parte dos atritos. Quem lê antes reclama menos depois.')),
      ],
    },
    {
      // Só aparece com pelo menos um esporte além do pickleball liberado (docs/62).
      id: 'esportes-da-quadra',
      flags: [...SPORT_FLAGS],
      title: tk('Esportes de cada quadra'),
      summary: tk('Diga quais esportes se jogam em cada quadra da arena.'),
      keywords: ['esporte', 'esportes', 'beach tennis', 'tênis', 'tênis de mesa', 'areia', 'saibro', 'quadra', 'mesa', 'piso', 'reserva', 'reservar'],
      blocks: [
        p(tk('Além do pickleball, a plataforma recebe outros esportes de raquete: beach tennis, tênis, padel, badminton, tênis de mesa e squash. Cada um aparece quando a plataforma o libera. Na arena, o primeiro passo é dizer em quais quadras cada esporte se joga.')),
        steps(
          tk('Abra a Central da arena e vá em "Estrutura e preços", aba QUADRAS.'),
          tk('Crie uma quadra ou toque no lápis de uma que já existe.'),
          tk('Em "Esportes desta quadra", marque todos os esportes que se jogam nela. A mesma quadra pode receber mais de um.'),
          tk('Escolha o PISO. A lista mostra os pisos dos esportes marcados, como areia para o beach tennis e saibro para o tênis.'),
          tk('Salve. A página da arena passa a mostrar os esportes de cada quadra, e a arena aparece no filtro por esporte da lista de arenas.'),
        ),
        p(tk('Na RESERVA, quando a arena tem quadras de mais de um esporte, quem reserva escolhe o esporte antes do dia: o calendário e a grade passam a mostrar só as quadras daquele esporte, e a reserva guarda o esporte escolhido. Ele aparece em "Minhas reservas" e, para a arena, na lista e no calendário de reservas da Central, que também filtra por esporte.')),
        p(tk('Na reserva manual e na reserva compartilhada, o esporte só é perguntado quando a quadra escolhida recebe mais de um. Ao trocar a quadra de uma reserva, só aparecem as quadras que recebem o esporte dela.')),
        tip(tk('Quadra que você não marcou continua sendo de pickleball. Nada do que já estava cadastrado muda sozinho.')),
        warn(tk('Se a plataforma deixar de oferecer um esporte, o que você já marcou continua aparecendo. Só não dá para marcar esse esporte em quadras novas.')),
      ],
    },
    {
      id: 'loja-pdv',
      title: tk('Mercado e loja do app (vender na arena)'),
      summary: tk('Um cadastro de produto, dois jeitos de vender: no balcão e pelo aplicativo.'),
      keywords: ['loja', 'pdv', 'venda', 'produto', 'estoque', 'mercado', 'pedido', 'app', 'balcão'],
      blocks: [
        p(tk('A arena pode vender o que quiser: bolinhas, bebidas, aluguel de raquete. Tudo nasce num lugar só — o MERCADO (em "Pagamentos e loja"): produtos, compras (entradas), vendas (saídas), estoque e financeiro. O catálogo padrão já traz itens comuns, e você ajusta.')),
        p(tk('Com o módulo Loja (PDV) ligado, o atleta também pode PEDIR PELO APLICATIVO e retirar no balcão:')),
        steps(
          tk('No Mercado, edite o produto e marque "Vender pelo app". Ele entra na loja com o preço de venda que já está lá — não precisa cadastrar de novo.'),
          tk('O atleta pede pela página da arena. Você recebe um aviso na hora.'),
          tk('Em "Pagamentos e loja → Pedidos do app" está o balcão: o que falta entregar, quem pagou, quem ainda deve a parte da conta.'),
          tk('Ao entregar, toque em "Entreguei": a venda vira uma saída do Mercado, com o nome de quem comprou, e o estoque baixa.'),
        ),
        list(
          tk('PAGAMENTO — o atleta paga por Pix (com a chave da arena, se o módulo Pix estiver ligado) ou no balcão. Quem confirma que recebeu é você: "Confirmar recebimento" ou "Recebi no balcão".'),
          tk('CONTA DIVIDIDA — cada pessoa registra a própria parte. O pedido só aparece como pago quando TODAS as partes estiverem pagas.'),
          tk('CANCELAR — o que já saiu do estoque volta, e quem pediu é avisado com o motivo.'),
          tk('ESTOQUE — a aba Estoque abre em "À venda": só o que você tem para vender agora. Esgotados, vencidos, produtos ainda sem compra registrada e inativos ficam nos filtros ao lado, com a contagem — nada some, só sai da frente.'),
          tk('NA LOJA DO APP — esgotado e vencido saem da vitrine sozinhos. Quem chega por uma campanha de um produto esgotado é avisado de que ele acabou por enquanto.'),
        ),
        tip(tk('Produto sem nenhuma compra (entrada) registrada é vendido pelo app sem limite de estoque — serve para serviços, como aluguel de raquete. Registre uma compra e o app passa a respeitar o estoque.')),
        tip(tk('Puxou itens do catálogo e ainda não comprou? Eles aparecem em "Sem compra registrada", não como esgotados — e não disparam alerta de reposição. O alerta é só do que você já comprou alguma vez.')),
        warn(tk('O valor do pedido é o da tabela do Mercado na hora do pedido. Se um pedido chegar com valor que não bate com a tabela de hoje, a tela de pedidos avisa — confira antes de entregar.')),
      ],
    },
    {
      id: 'mercado-arena',
      flags: ['marketplace'],
      title: tk('A arena vendendo no Mercado'),
      summary: tk('Levar produtos da arena para a vitrine de todo o PickleRush.'),
      keywords: ['mercado', 'marketplace', 'vender', 'anunciar', 'arena', 'estoque', 'loja', 'produto', 'pix'],
      blocks: [
        p(tk('Além da loja do app (que vende para quem está na arena), a arena pode anunciar no Mercado, a vitrine de todo o PickleRush. Quem gere a arena vende por ela: o pedido chega para toda a equipe de gestão.')),
        steps(
          tk('Em "Vender no Mercado" (Minha área), escolha vender "Pela arena".'),
          tk('Cadastre a chave Pix da arena em "Recebimento".'),
          tk('Crie os anúncios. Para retirada no balcão, marque "Retirar no local" e diga onde.'),
        ),
        link('/mercado/vender', tk('Vender no Mercado')),
        p(tk('ESTOQUE ÚNICO: na Central da arena → Mercado → Estoque, cada produto tem "Anunciar no Mercado". O anúncio nasce preenchido com o produto e passa a usar o MESMO estoque do balcão e da loja do app. A quantidade do anúncio é o que está na prateleira menos o que já foi pedido e ainda não foi pago. Quando você confirma o pagamento, a venda entra no estoque como saída (marcada "Mercado PickleRush"); se o pedido for cancelado, ela volta.')),
        tip(tk('A página da arena ganha "Também no Mercado" com os produtos que estão no ar, e a vitrine da arena no Mercado leva de volta para a página dela. Produto sem nenhuma compra registrada não tem estoque controlado: aí a quantidade do anúncio é você quem ajusta.')),
      ],
    },
    {
      id: 'marketing-arena',
      title: tk('Marketing: promoções, campanhas, satisfação e indicação'),
      summary: tk('Trazer gente, trazer de volta e saber o que acharam — dentro da gestão.'),
      keywords: ['marketing', 'cupom', 'promoção', 'campanha', 'mensagem', 'nps', 'satisfação', 'indicação', 'fidelidade', 'vale', 'hora grátis', 'bebida', 'controle de uso', 'custo', 'banner', 'tela inicial', 'arte', 'modelo', 'tíquete', 'copiar'],
      blocks: [
        p(tk('Com o módulo Marketing ligado, a gestão da arena ganha a seção MARKETING, com uma aba para cada ferramenta que você ligar em Configurações → Módulos:')),
        list(
          tk('CUPONS — comece escolhendo o que o cupom DÁ. Desconto e hora grátis entram sozinhos no preço da reserva. Aula particular, aula em grupo, clínica, comida, bebida, brinde, aluguel de equipamento e inscrição em evento são VALES: a pessoa mostra o código na recepção e você toca em "Registrar uso". Cada cupom tem mínimo, limite de usos, prazo e "uma vez por pessoa"; marque "Divulgar na página da arena" para ele virar PROMOÇÃO — e, logo abaixo, "Também como banner na tela inicial" para ele aparecer na tela inicial de quem é da SUA CIDADE.'),
          tk('ARTE DO CUPOM — cada cupom é um TÍQUETE, com o código no canhoto (toque nele para copiar — na lista também, para mandar a alguém). Escolha um dos cinco modelos (Clássico, Neon, Quadra, Festa, Sol), personalize textos e cores, ou envie a sua imagem: 1200 × 600 px (2:1), mínimo 800 × 400, sem o código escrito nela — a plataforma põe o código ao lado. "Salvar como meu modelo" guarda o desenho para os próximos cupons; os cinco da plataforma nunca mudam.'),
          tk('CONTROLE DE USO (dentro de Cupons) — usos, custo e receita de cada cupom e de cada tipo. Custo é o desconto dado, os vales entregues (usos × o custo que você informa, que só a arena vê) e os créditos de indicação; receita é o que pagaram as reservas que usaram o cupom.'),
          tk('CAMPANHAS — um BANNER (na página da arena e, se quiser, na tela inicial) que leva a um lugar da plataforma, e/ou um aviso no aplicativo para um público (membros, sumidos, frequentes, todo mundo). A tela diz para quantas pessoas vai o aviso ANTES de enviar, e não envia para público vazio. Veja "Banners de campanha".'),
          tk('SATISFAÇÃO — a nota de 0 a 10 que os atletas dão depois de jogar, com os COMENTÁRIOS, que é onde está o que fazer.'),
          tk('INDICAÇÕES — defina as REGRAS do programa: quanto ganha quem indica, quanto ganha quem chega, se vale só para quem nunca reservou aqui e o limite por pessoa. O atleta pega o código na página da arena, que já mostra essas regras. Quando alguém chegar dizendo que foi indicado, registre aqui: os valores vêm das regras e são conferidos.'),
        ),
        steps(
          tk('Configurações → Módulos: ligue Marketing e as ferramentas que for usar.'),
          tk('Abra a seção Marketing da gestão. Cada ferramenta ligada é uma aba.'),
          tk('Crie uma promoção e marque "Divulgar na página da arena" para ela chegar a quem procura horário.'),
        ),
        tip(tk('Desligue o cupom em vez de apagar: apagar leva junto a contagem de usos, e aí ninguém responde mais "quanto essa promoção rendeu?".')),
        tip(tk('Na arte, título e texto em branco usam o benefício e a descrição do próprio cupom. Assim, se você mudar o desconto depois, o tíquete acompanha sozinho.')),
        tip(tk('Vale sem custo informado aparece com "Informar" no controle de uso — e o custo total fica marcado como incompleto, nunca como zero.')),
        warn(tk('O desconto é conferido de novo pelo sistema quando o pedido é gravado, e o uso só é contado na CONFIRMAÇÃO. Um cupom desligado depois do pedido não vale mais.')),
      ],
    },
    {
      id: 'banners-campanha',
      title: tk('Banners de campanha: criar, enviar a sua arte e para onde levar'),
      summary: tk('Um banner que leva a pessoa direto à reserva, ao torneio, ao produto — feito aqui ou enviado pronto.'),
      keywords: ['banner', 'campanha', 'modelo', 'arte', 'imagem', 'tamanho', 'destaque', 'link', 'divulgar', 'tela inicial', 'upload'],
      blocks: [
        p(tk('Em Marketing → Campanhas, "Nova campanha" monta o banner em cinco passos: o nome, para onde ele leva, o desenho, onde aparece e até quando, e (se quiser) um aviso no aplicativo.')),
        list(
          tk('PARA ONDE LEVA — a página da campanha, reservar quadra, jogos abertos, um dia de jogo, um torneio, um produto da loja, planos e membros, aulas, promoções ou o ranking da casa. Só aparecem os destinos dos módulos que a arena ligou. Nenhum link é digitado: o banner inteiro é clicável e leva ao lugar certo.'),
          tk('CRIAR NA PLATAFORMA — comece por um dos cinco modelos (Destaque, Oferta, Evento, Vitrine e Chamado), troque os textos e as cores e veja como fica no computador e no celular. "Usar a cor da arena" aplica a sua marca. Quando a cor do texto some no fundo, a tela avisa.'),
          tk('MEUS MODELOS — "Salvar como meu modelo" guarda o desenho para a próxima campanha. Os cinco modelos da plataforma nunca mudam: editar um deles e salvar cria um modelo SEU, ao lado deles.'),
          tk('ENVIAR A SUA IMAGEM — a tela mostra a especificação antes de você escolher: 1600 × 800 px (proporção 2:1), no mínimo 1200 × 600, JPG, PNG ou WebP, até 2 MB (máximo 5 MB). Texto e logo dentro da ÁREA SEGURA (os 80% centrais da largura e 70% da altura), porque no celular as laterais são cortadas. Não desenhe botão: o banner já é clicável.'),
          tk('ONDE APARECE — "Na página da arena" põe o banner no topo, em Em destaque. "Também na tela inicial" põe no carrossel de quem é da cidade ou do estado da arena. O banner sai sozinho na data que você escolher (até 120 dias).'),
        ),
        steps(
          tk('Configurações → Módulos: ligue Marketing e Campanhas.'),
          tk('Marketing → Campanhas → Nova campanha.'),
          tk('Escolha o destino, depois o modelo (ou envie a imagem), e confira a pré-visualização.'),
          tk('Marque onde o banner aparece e até quando. O aviso no aplicativo é opcional.'),
          tk('Publicar campanha: a confirmação resume onde aparece, para onde leva e para quantas pessoas vai o aviso.'),
        ),
        tip(tk('Na lista, "Ver como o atleta vê" abre o destino; "Pausar" tira o banner do ar sem apagar nada, e "Voltar ao ar" traz de volta. "Editar o banner" troca desenho, destino e data — o aviso já enviado não é reenviado.')),
        warn(tk('A imagem enviada precisa de uma DESCRIÇÃO: é o que o leitor de tela lê e o que aparece se a imagem não carregar. Tudo o que estiver escrito na imagem precisa estar na descrição.')),
      ],
    },
    {
      id: 'operacao-arena',
      title: tk('Operação: a rotina do dia, manutenção e estoque'),
      summary: tk('O que está pendente hoje, numa olhada — e o conserto que fecha a quadra.'),
      keywords: ['operação', 'rotina', 'checklist', 'abertura', 'fechamento', 'manutenção', 'estoque', 'plantão', 'equipamento'],
      blocks: [
        p(tk('Com o módulo de operação ligado, a gestão ganha a seção OPERAÇÃO. Cada ferramenta liga separadamente, em Configurações → Módulos:')),
        list(
          tk('HOJE — o resumo do dia: itens de rotina pendentes, ordens de manutenção abertas, produto acabando e quem está de plantão. Cada número leva à aba que resolve.'),
          tk('ROTINAS — abertura e fechamento escritos uma vez e cumpridos todo dia. Cada dia recomeça, e os últimos 30 ficam guardados como prova do que foi feito.'),
          tk('MANUTENÇÃO — o conserto vira ordem com prazo. Se marcar "fechar a quadra", o horário sai da venda no calendário; concluir ou cancelar devolve na hora.'),
          tk('EQUIPAMENTOS — com o módulo de equipamentos, o cadastro do que existe na arena (totem, luz, sensor) e onde fica.'),
        ),
        p(tk('O plantão (quem trabalha na arena, com função e turno) fica em Equipe e parceiros → Plantão.')),
        tip(tk('Abra "Hoje" de manhã: se está tudo em dia, a tela diz isso numa linha, sem cartões para conferir.')),
        warn(tk('Quem vai jogar vê o horário fechado como "Manutenção programada", sem o motivo. O motivo da ordem fica só com a arena.')),
      ],
    },
    {
      id: 'presenca-arena',
      title: tk('Presença e totem de chegada'),
      summary: tk('Quem chegou, quem não veio — sem ninguém no balcão.'),
      keywords: ['presença', 'chegada', 'check-in', 'totem', 'qr', 'falta', 'no-show'],
      blocks: [
        p(tk('Com o totem ligado, a gestão ganha a aba PRESENÇA, em Reservas. Ali estão as reservas do dia, quem chegou e quem não veio.')),
        steps(
          tk('Em Reservas → Presença, toque em "Abrir o totem" num tablet da recepção.'),
          tk('O atleta aponta a câmera para o QR do totem. Com um único horário marcado, a chegada é confirmada sozinha.'),
          tk('Quem chegou sem o celular: na lista do dia, toque em "Chegou".'),
          tk('Depois que a janela do horário fecha, a tela oferece marcar as faltas do dia de uma vez.'),
        ),
        tip(tk('A taxa de falta é calculada sobre o que já foi decidido no dia — às 9h da manhã ela não conta como falta o jogo das 20h.')),
        warn(tk('A falta só é afirmada depois que a janela fecha (o horário mais 30 minutos). Antes disso, a pessoa pode estar estacionando.')),
      ],
    },
    {
      id: 'equipe',
      title: tk('Equipe, professores e clubes parceiros'),
      summary: tk('Quem mais pode operar a arena.'),
      keywords: ['admin', 'equipe', 'professor', 'clube', 'parceiro'],
      blocks: [
        p(tk('Você não precisa operar sozinho:')),
        list(
          tk('ADMINS — outras pessoas com poder de gerir a arena.'),
          tk('PROFESSORES — professores parceiros, que aparecem ligados à sua arena.'),
          tk('CLUBES — clubes que usam a sua estrutura.'),
          tk('PLANTÃO — com o módulo de operação, a lista de quem trabalha na arena: nome, função e turno. Não pede telefone nem e-mail — serve para saber quem estava aqui quando algo aconteceu.'),
        ),
        tip(tk('Nomear um admin é o jeito certo de dividir a operação. Compartilhar senha, não.')),
      ],
    },
    {
      id: 'desempenho-arena',
      title: tk('Medir o movimento'),
      summary: tk('Como foi a semana, métricas e retornos.'),
      keywords: ['métricas', 'desempenho', 'semana', 'ocupação', 'retorno'],
      blocks: [
        p(tk('Em "Desempenho" a arena vê o que aconteceu, sem precisar de planilha:')),
        list(
          tk('SEMANA — o resumo de "como foi sua semana".'),
          tk('MÉTRICAS — ocupação, reservas, receita.'),
          tk('RETORNOS — o que os clientes acharam.'),
          tk('INTELIGÊNCIA — com o módulo ligado, a leitura dos últimos 30 dias: média, previsão da semana e preço sugerido por horário. É sugestão: nada muda de preço sozinho.'),
          tk('REDE — com o módulo de multi-unidade, a rede de unidades que você administra. O atleta passa a ver as outras unidades na página da arena.'),
        ),
        tip(tk('Olhar o resumo semanal é o hábito que mais rende: dá para ver o horário ocioso antes que ele vire prejuízo do mês.')),
      ],
    },
    {
      id: 'modulos-arena',
      title: tk('Módulos: ligar só o que você usa'),
      summary: tk('A arena não precisa de tudo ligado.'),
      keywords: ['módulos', 'ativar', 'funcionalidades', 'open match', 'marketing'],
      guias: ['ligar-modulos'],
      blocks: [
        p(tk('A gestão da arena é modular. Você liga só os módulos que fazem sentido para a sua operação — e a tela fica só com o que você usa.')),
        list(
          tk('Jogo aberto — vira a seção JOGO ABERTO da gestão: você publica horário com vaga, vê quem vem e quem está na fila. Cada jogo aberto é um DIA DE JOGO (você escolhe o formato, as quadras e quem conduz), e "Organizar o jogo" leva ao sorteio, ao placar e ao telão. A página da arena ganha "Jogos abertos", com o botão de entrar ali mesmo, e os jogos aparecem também em "Procura-se jogo".'),
          tk('Membros — sua base de alunos/mensalistas. Ligado, vira a seção MEMBROS da gestão.'),
          tk('Aulas — a agenda de aulas na sua estrutura. Ligado, vira a seção AULAS da gestão (agenda + professores), e a página da arena ganha "Aulas e professores".'),
          tk('Ranking da casa — soma os jogos abertos com placar e os torneios da casa numa classificação por temporada, sozinho, a cada resultado. Ligado, a seção TORNEIOS da gestão ganha a aba RANKING DA CASA, e a página da arena ganha a chamada para ele. Os torneios da casa são os torneios da PLATAFORMA sediados aqui — crie com "Criar torneio aqui"; o antigo torneio interno saiu (o jogo aberto faz o que ele fazia).'),
          tk('Loja (PDV) — o atleta pede pelo app os produtos do Mercado marcados "Vender pelo app". Ligado, vira a aba PEDIDOS DO APP em "Pagamentos e loja", e a página da arena ganha "Loja".'),
          tk('Marketing — vira a seção MARKETING da gestão (cupons, campanhas, satisfação e indicações). Cupom marcado "Divulgar na página da arena" vira promoção na página e no pedido de reserva, e o atleta pega o código de indicação ali mesmo.'),
          tk('Operação — vira a seção OPERAÇÃO da gestão: o resumo de hoje, rotinas, manutenção (que pode fechar a quadra) e o alerta de estoque. O plantão fica em Equipe e parceiros.'),
          tk('Totem de chegada — vira a aba PRESENÇA, em Reservas: quem chegou, quem não veio e as faltas marcadas de uma vez. Na página da arena, o atleta vê "Chegou?" na hora do jogo.'),
          tk('Marca, rede e inteligência — Marca fica em Perfil (a cor e o logo vão para a página da arena); Rede e Inteligência ficam em Desempenho. A antiga página "Avançado" não existe mais.'),
        ),
        tip(tk('Comece com o essencial (quadras, preços, reservas). Ligue o resto quando sentir falta — não antes.')),
      ],
    },
  ],
};

/* ============================================================= PROFESSOR == */

const PROFESSOR = {
  id: HELP_SECTION.COACH,
  label: tk('Professor'),
  tagline: tk('Ser encontrado, organizar a agenda e acompanhar alunos.'),
  audience: tk('Quem dá aula'),
  articles: [
    {
      id: 'gamificacao-engajamento-professor',
      title: tk('Engajamento dos seus alunos (gamificação)'),
      summary: tk('Saúde da sua base, metas e desafios e recompensas só para os seus alunos.'),
      keywords: ['gamificação', 'gamificacao', 'engajamento', 'alunos', 'desafio', 'recompensa', 'meta', 'saúde', 'fidelizar'],
      guias: ['gamificacao-oferecer-professor'],
      blocks: [
        p(tk('No Painel do professor, a seção "Engajamento" mostra a saúde da sua base (alunos ativos, aulas no mês), as metas que você define e os desafios e recompensas que você oferece aos seus alunos.')),
        list(
          tk('SAÚDE — uma nota que só você vê, com o que ajuda e o que atrapalha. Para o professor, ela olha a agenda, os alunos que voltam e as avaliações.'),
          tk('METAS DO MÊS — números a alcançar (aulas dadas, alunos novos…), medidos pelos seus registros.'),
          tk('DESAFIOS e RECOMPENSAS — só para os seus alunos. O servidor mede os desafios; nas recompensas, o aluno pede, recebe um código e você confere.'),
        ),
        steps(
          tk('Abra o Painel do professor e toque em "Engajamento".'),
          tk('Em "Resumo", veja a saúde e ajuste as metas do mês.'),
          tk('Em "Desafios" ou "Recompensas", toque em "Novo desafio" / "Nova recompensa".'),
        ),
        tip(tk('Os números vêm das suas aulas e alunos reais. Quando uma fonte não carrega, a tela diz "não deu para medir" — nunca mostra zero no lugar.')),
        link('/aulas', tk('Abrir o painel de aulas (aba Engajamento)')),
      ],
    },
    {
      id: 'virar-professor',
      title: tk('Ativar o seu perfil de professor'),
      summary: tk('Como aparecer na busca de professores.'),
      keywords: ['professor', 'virar professor', 'perfil', 'ativar'],
      guias: ['virar-professor'],
      blocks: [
        p(tk('No seu perfil há a opção "Sou professor(a)". Ao marcar, abrem-se os campos do professor: sobre as suas aulas, regiões de atuação e valor (opcional).')),
        steps(
          tk('Marque "Sou professor(a)" no seu perfil.'),
          tk('Descreva as suas aulas: para quem são, como funcionam, o que a pessoa leva.'),
          tk('Informe as regiões onde você atende.'),
          tk('Complete o perfil público na área do professor: fotos, informações e conteúdo.'),
        ),
        link('/perfil/editar', tk('Ativar no meu perfil')),
        link('/aulas', tk('Abrir o painel do professor')),
        tip(tk('Perfil com foto e texto claro sobre "para quem é a aula" recebe mais contato do que perfil com preço e nada mais.')),
      ],
    },
    {
      id: 'agenda-professor',
      title: tk('Agenda e calendário'),
      summary: tk('Onde as suas aulas vivem.'),
      keywords: ['agenda', 'calendário', 'aula', 'horário', 'lista de espera', 'espera'],
      guias: ['disponibilidade-professor'],
      blocks: [
        p(tk('O painel do professor tem a AGENDA (o que vem a seguir) e o CALENDÁRIO (a visão do período). É por ali que você acompanha e organiza as aulas marcadas.')),
        p(tk('Dá aula na agenda de uma arena? Quando a arena vincula o cadastro de professor à sua conta, as aulas dela aparecem na sua agenda — e, abrindo a aula, você vê os alunos matriculados.')),
        link('/aulas', tk('Minha agenda')),
        warn(tk('Mantenha a agenda fiel à realidade: ela é o que o aluno vê ao tentar marcar.')),
        p(tk('Quem não acha horário livre pode entrar na sua LISTA DE ESPERA. Ela aparece em Hoje e na Agenda; ao abrir horários novos, a plataforma avisa quem está esperando.')),
      ],
    },
    {
      id: 'alunos',
      title: tk('Alunos e evolução'),
      summary: tk('Acompanhar quem treina com você.'),
      keywords: ['aluno', 'evolução', 'progresso', 'roster'],
      blocks: [
        p(tk('A área de ALUNOS reúne quem treina com você. Os alunos ficam ligados à evolução deles na plataforma, então você acompanha o progresso sem pedir relatório a ninguém.')),
        tip(tk('O nível validado por um professor vale como semente do rating do aluno — é uma forma de começar certo quem nunca competiu.')),
      ],
    },
    {
      id: 'pacotes-clinicas',
      title: tk('Pacotes, clínicas e o lado comercial'),
      summary: tk('Como você empacota e cobra.'),
      keywords: ['pacote', 'clínica', 'preço', 'comercial', 'loja'],
      blocks: [
        p(tk('Além da aula avulsa, o painel tem:')),
        list(
          tk('PACOTES — conjuntos de aulas vendidos juntos.'),
          tk('CLÍNICAS — eventos coletivos, com vagas.'),
          tk('COMERCIAL — as condições do seu trabalho.'),
          tk('LOJA — o que você vende junto com a aula.'),
        ),
        tip(tk('Pacote costuma resolver o maior problema do professor: a previsibilidade da agenda.')),
      ],
    },
    {
      id: 'divulgacao-professor',
      title: tk('Cupons e campanhas do professor'),
      summary: tk('Criar cupom, divulgar com banner, avisar os alunos e medir o uso.'),
      keywords: ['divulgação', 'cupom', 'campanha', 'banner', 'promoção', 'desconto', 'aula experimental', 'alunos', 'aviso', 'controle de uso', 'vale'],
      blocks: [
        p(tk('No painel do professor, a seção DIVULGAÇÃO tem as mesmas ferramentas das arenas: cupons (com a arte de tíquete e o código para copiar), campanhas com banner e o controle de uso.')),
        steps(
          tk('Abra o painel do professor → Divulgação → Cupons e crie um cupom: desconto na aula, aula experimental ou um vale (clínica, brinde, equipamento…).'),
          tk('Escolha a arte (cinco modelos, os seus modelos ou uma imagem sua), o prazo, o limite de usos e se vale uma vez por pessoa.'),
          tk('Decida onde ele aparece: no seu perfil, na vitrine de Promoções e, se quiser, na tela inicial (Brasil todo, um estado ou uma cidade). Marque "só para os meus alunos" se for exclusivo.'),
          tk('Em Campanhas, publique um banner e/ou um aviso no aplicativo. O público são os seus alunos, CONTADOS antes de enviar; o banner pode levar a "Marcar aula", às suas clínicas, à loja ou ao seu perfil.'),
        ),
        p(tk('O desconto na aula entra no PEDIDO: o aluno informa o código (ou toca no cupom) e, quando você confirma a aula, o cupom é conferido contra o banco e aplicado — o valor já descontado aparece na aula, para você e para o aluno. Se não valer, a aula é confirmada assim mesmo, e o aluno vê o motivo.')),
        list(
          tk('Cancelou ou recusou uma aula com cupom aplicado? O uso volta para o aluno. Se foi o aluno quem cancelou, o uso volta quando você abre a sua agenda.'),
          tk('Aula recorrente: o cupom cobre uma aula da série, não todas.'),
          tk('Vale (clínica, brinde…): na hora de entregar, registre o uso em Divulgação → Cupons → "Registrar uso de um cupom".'),
          tk('Cupons → Controle de uso: quantas vezes cada cupom foi usado, o custo e a receita — "—" quando não dá para saber, nunca zero.'),
        ),
        warn(tk('O aviso de uma campanha não pode ser cancelado depois de enviado. Mantenha a tela aberta até terminar: se a conexão cair no meio, a campanha mostra para quantas pessoas o aviso foi CONFIRMADO.')),
        link('/aulas', tk('Abrir o painel do professor')),
      ],
    },
    {
      id: 'treino-professor',
      title: tk('Treinos para os seus alunos'),
      summary: tk('Conteúdo só para os alunos, envio com prazo, sessões e dúvidas.'),
      keywords: [
        'treino', 'drill', 'aluno', 'alunos', 'enviar', 'prazo', 'tarefa', 'dúvida', 'pergunta',
        'confirmar', 'diário', 'só alunos',
      ],
      guias: ['treino-alunos', 'treino-duvidas'],
      blocks: [
        p(tk('No Treino, o professor tem o que o atleta tem e mais três coisas: publicar só para os alunos, ENVIAR um item a um aluno (com prazo) e a aba "Alunos".')),
        list(
          tk('SÓ MEUS ALUNOS — ao criar, escolha "Meus alunos": quem tem vínculo ativo com você vê na Biblioteca; mais ninguém.'),
          tk('ENVIAR — na ficha de qualquer item seu ou da Biblioteca, "Enviar para alunos". Só aparecem os alunos com vínculo ativo, e o envio chega com o prazo que você der.'),
          tk('ALUNOS — o que cada um recebeu e fez, as sessões que eles compartilharam com você (para confirmar e comentar) e as dúvidas.'),
          tk('DÚVIDAS — perguntas privadas, só entre você e o aluno.'),
        ),
        p(tk('Indicar um item a outros atletas é de todo mundo; ENVIAR para aluno é só do professor, e só para quem é aluno dele.')),
        p(tk('O vínculo vale enquanto você for professor daquele aluno. Na lista de alunos do seu painel, "Encerrar vínculo" termina o vínculo (o aluno também pode sair). A ficha fica no seu histórico, as dúvidas ficam para consulta e o vínculo só volta se o aluno aceitar um novo convite ("Convidar de novo").')),
        link('/treino?aba=alunos', tk('Abrir os meus alunos no Treino')),
        tip(tk('Seu conteúdo público passa pela revisão da equipe até o seu perfil de professor ser verificado; depois entra direto na Biblioteca, sempre com o seu nome.')),
      ],
    },
    {
      id: 'parcerias',
      title: tk('Parcerias com arenas e clubes'),
      summary: tk('Onde você dá aula.'),
      keywords: ['parceria', 'arena', 'clube', 'parceiro'],
      blocks: [
        p(tk('Você pode se vincular a arenas como professor parceiro — passando a aparecer na página delas — e a clubes.')),
        p(tk('A arena também pode te convidar. O vínculo aparece nos dois lados.')),
        link('/coaches', tk('Ver como apareço na busca')),
      ],
    },
  ],
};

/* ================================================= CONTA, DADOS E AJUDA == */

const CONTA = {
  id: HELP_SECTION.ACCOUNT,
  label: tk('Conta e privacidade'),
  tagline: tk('Seus dados, suas escolhas — e onde mexer em cada uma.'),
  audience: tk('Todos'),
  articles: [
    {
      id: 'privacidade',
      title: tk('O que aparece de você, e o que não'),
      summary: tk('Você decide o que é público.'),
      keywords: ['privacidade', 'dados', 'público', 'contato', 'lgpd', 'diretório'],
      guias: ['privacidade-e-dados'],
      blocks: [
        p(tk('Nome de exibição, cidade e nível fazem você ser encontrado — é o que permite te convidarem para jogar. Já CONTATO é escolha sua.')),
        list(
          tk('E-mail, telefone e endereço só ficam visíveis se você marcar como públicos.'),
          tk('Você pode sair do diretório de atletas a qualquer momento ("Aparecer no diretório").'),
          tk('Data de nascimento serve para faixa etária em torneios; não vira informação pública.'),
        ),
        link('/perfil/editar', tk('Revisar minha privacidade')),
        p(tk('Em Configurações, "Baixar meus dados" gera um arquivo com o que a plataforma guarda sobre você: perfil, inscrições e reservas. Se uma parte não carregar, o aviso diz qual ficou de fora — tente de novo depois para ter tudo.')),
        p(tk('Para excluir a conta, peça pelo e-mail do encarregado, que está na Política de Privacidade. A equipe executa: o seu login, perfil e conteúdo privado são apagados, e o seu histórico de jogos fica nos resultados das outras pessoas como "Atleta removido".')),
        link('/legal', tk('Política de Privacidade e o contato')),
        tip(tk('Trocar de ideia é normal: essas opções podem ser mudadas quantas vezes você quiser, e valem imediatamente.')),
      ],
    },
    {
      id: 'treino-dados',
      title: tk('O seu treino: baixar e excluir'),
      summary: tk('O que do Treino vai no arquivo dos seus dados, e o que acontece se você excluir a conta.'),
      keywords: ['treino', 'diário', 'dados', 'exportar', 'baixar', 'excluir', 'lgpd', 'biblioteca'],
      blocks: [
        p(tk('"Baixar meus dados", em Configurações, também leva as suas metas e o seu treino: itens que você criou, diário, planos, envios e dúvidas. Os comentários que você fez, como professor, no diário dos seus alunos ficam no diário de cada aluno.')),
        p(tk('Se a conta for excluída, o diário, os planos, as dúvidas que você fez e o conteúdo privado que ninguém mais recebeu são apagados. O que você criou para outras pessoas (itens publicados, só para alunos ou compartilhados, treinos enviados, respostas e comentários a alunos) fica, com o seu nome como autor.')),
        link('/configuracoes', tk('Abrir as Configurações')),
      ],
    },
    {
      id: 'notificacoes',
      title: tk('Notificações'),
      summary: tk('O que te avisa, e como diminuir.'),
      keywords: ['notificação', 'aviso', 'sino', 'push', 'e-mail'],
      guias: ['escolher-notificacoes'],
      blocks: [
        p(tk('O sino, no topo de toda tela, reúne o que aconteceu com você: convites, respostas de reserva, resultados, movimentação dos seus clubes. O número nele é o de avisos que você ainda não abriu.')),
        list(
          tk('Tocar num aviso leva ao assunto dele e o marca como lido.'),
          tk('A lista do sino rola: os avisos mais antigos ficam embaixo.'),
          tk('"Marcar todas como lidas" zera o número de uma vez.'),
          tk('A engrenagem no rodapé do sino leva às preferências.'),
        ),
        p(tk('Em Configurações você escolhe quais categorias quer ver: uma categoria silenciada some do sino, não conta no número e não chega como notificação no celular.')),
        link('/configuracoes#notificacoes', tk('Ajustar minhas notificações')),
        p(tk('Para receber os avisos no aparelho mesmo com a plataforma fechada, ative as notificações push em Configurações → Notificações push. Vale por aparelho: ative em cada celular ou computador. No iPhone e no iPad, só com o PickleRush adicionado à Tela de Início.')),
        link('/configuracoes#notificacoes-push', tk('Ativar as notificações push')),
        link('/ajuda?s=comecar&a=instalar-o-app', tk('Como instalar o PickleRush no celular')),
      ],
    },
    {
      id: 'email-e-celular',
      flags: ['external_messaging'],
      title: tk('Avisos por e-mail, WhatsApp e SMS'),
      summary: tk('Receba os avisos importantes fora da plataforma, do jeito que você escolher.'),
      keywords: ['e-mail', 'email', 'whatsapp', 'sms', 'celular', 'telefone', 'resumo', 'silêncio', 'bloquear', 'descadastrar', 'promoção'],
      blocks: [
        p(tk('Além do sino e do push, a plataforma pode mandar avisos por e-mail, WhatsApp e SMS. Você escolhe o que chega por onde, em Configurações → "E-mail e celular". Os canais que aparecem lá são os que a plataforma já ligou.')),
        steps(
          tk('Confirme o seu e-mail: toque em "Enviar confirmação" e abra o link que chegar. Sem confirmar, nada é enviado para ele.'),
          tk('Para WhatsApp e SMS, cadastre o celular e digite o código de 6 números que chegar. O número fica guardado só para os avisos e nunca aparece para outras pessoas.'),
          tk('Em "Por área", escolha para cada assunto (jogos, torneios, reservas, mercado…) se vem por e-mail na hora, num resumo do dia ou da semana, ou se não vem.'),
          tk('Em "Horário de silêncio", diga as horas em que nada pode chegar. O que for urgente espera o fim do silêncio; o resto entra no resumo.'),
        ),
        list(
          tk('AVISOS ESSENCIAIS — confirmação de conta, troca de senha e avisos sobre a sua conta chegam sempre por e-mail, mesmo com o resto desligado.'),
          tk('PROMOÇÕES — só chegam se você ligar "Novidades e promoções". Sem isso, nenhuma promoção sai por e-mail, WhatsApp ou SMS.'),
          tk('MENSAGENS DO CHAT — esperam alguns minutos: se você ler na plataforma antes, o e-mail não sai.'),
          tk('SAIR E DENUNCIAR — todo e-mail traz no rodapé como parar de receber aquele assunto. O que veio de outra pessoa traz também "Denunciar este e-mail", que bloqueia quem mandou. Os bloqueados aparecem no cartão, onde dá para desfazer.'),
        ),
        tip(tk('No WhatsApp, responda PARAR para não receber mais por ali. No SMS, responda SAIR (ou STOP).')),
        link('/configuracoes#email-e-celular', tk('Escolher os avisos por e-mail e celular')),
      ],
    },
    {
      id: 'central-de-notificacoes',
      title: tk('Ver as notificações antigas'),
      summary: tk('Todos os seus avisos num lugar só, com filtros e busca.'),
      keywords: ['notificação antiga', 'histórico', 'aviso antigo', 'central de notificações', 'não lida', 'sino', 'perdi um aviso'],
      blocks: [
        p(tk('O sino mostra os avisos mais novos. Todos os outros — inclusive os de meses atrás — ficam em Notificações: toque em "Ver todas as notificações", no rodapé do sino, ou em Notificações no menu.')),
        list(
          tk('Os avisos vêm agrupados por dia: hoje, ontem, os últimos 7 dias e, daí para trás, mês a mês.'),
          tk('"Não lidas" mostra só o que você ainda não abriu.'),
          tk('Os filtros por área separam jogos, torneios, arenas, clubes, aulas, mensagens e promoções.'),
          tk('A busca procura no texto dos avisos — "quadra 2", o nome de quem convidou, o nome do torneio.'),
          tk('O botão ao lado de cada aviso marca como lido — ou como NÃO lido, para lembrar de voltar nele.'),
        ),
        tip(tk('Silenciou uma categoria e quer ver o que chegou dela? Lá aparece quantos avisos estão escondidos, com "Mostrar também".')),
        link('/notificacoes', tk('Abrir minhas notificações')),
      ],
    },
    {
      id: 'modo-escuro',
      title: tk('Modo escuro: claro, escuro ou automático'),
      summary: tk('Escolha a aparência da plataforma — é só sua.'),
      keywords: ['modo escuro', 'escuro', 'tema', 'aparência', 'noite', 'claro', 'automático', 'dark'],
      guias: ['escolher-aparencia'],
      blocks: [
        p(tk('A plataforma tem três aparências: CLARO (o visual de sempre), ESCURO (fundo escuro, mais confortável à noite e com pouca luz) e AUTOMÁTICO, que acompanha o seu aparelho — claro de dia, escuro quando o celular ou o computador escurecer.')),
        steps(
          tk('No computador: toque no seu avatar, no canto de cima, e escolha em "Aparência".'),
          tk('No celular: abra o menu (as três linhas) e escolha em "Aparência".'),
          tk('Ou em Configurações, no cartão "Aparência", que mostra uma miniatura de cada modo.'),
        ),
        tip(tk('A escolha é da SUA conta, e fica guardada neste aparelho. Num tablet compartilhado, cada pessoa que entrar vê a aparência que escolheu — ninguém herda a do outro. Em outro aparelho, escolha de novo.')),
        p(tk('O telão do dia de jogo e do torneio, o totem da arena e a versão para impressão continuam CLAROS de propósito: são feitos para quem está na quadra, na recepção e no papel. Os cards que você baixa para compartilhar e o certificado também saem sempre iguais.')),
        link('/configuracoes', tk('Escolher a aparência')),
      ],
    },
    {
      id: 'documentos',
      title: tk('Termos, privacidade e conduta'),
      summary: tk('Os documentos da plataforma.'),
      keywords: ['termos', 'política', 'privacidade', 'conduta', 'legal', 'documento'],
      blocks: [
        p(tk('Os documentos ficam na central legal, sempre acessível pelo rodapé da navegação: termos de uso, política de privacidade e as políticas específicas.')),
        p(tk('A CONDUTA E FAIR PLAY não é documento jurídico — é o combinado de convivência da plataforma. Vale a leitura.')),
        link('/legal', tk('Central de documentos')),
        link('/conduta', tk('Conduta e fair play')),
      ],
    },
    {
      id: 'parceiros',
      title: tk('Parceiros da plataforma'),
      summary: tk('Quem apoia o pickleball por aqui.'),
      keywords: ['parceiro', 'patrocinador', 'apoio', 'marca'],
      blocks: [
        p(tk('A área de Parceiros reúne as marcas e empresas parceiras da plataforma, com o que cada uma oferece à comunidade.')),
        link('/parceiros', tk('Ver parceiros')),
      ],
    },
    {
      id: 'problemas',
      title: tk('Quando algo não funciona'),
      summary: tk('O que checar antes de pedir ajuda.'),
      keywords: ['problema', 'erro', 'suporte', 'não funciona', 'bug'],
      blocks: [
        p(tk('A maior parte dos "não funciona" tem uma dessas causas:')),
        list(
          tk('Perfil incompleto — sem cidade ou nível, você não aparece em buscas e sorteios.'),
          tk('Falta de permissão — algumas ações são só de quem criou o torneio, o dia de jogo ou a arena.'),
          tk('Estado do item — torneio em rascunho não aparece publicamente; inscrição pendente não é inscrição confirmada.'),
          tk('Página desatualizada — recarregue antes de concluir que quebrou.'),
        ),
        p(tk('Se o problema persistir, descreva o que você tentou fazer, em qual tela, e o que aconteceu. Isso resolve mais rápido do que "deu erro".')),
      ],
    },
  ],
};

/** Todas as seções, na ordem em que a página as apresenta. */
export const HELP_SECTIONS = Object.freeze([COMECAR, ATLETA, ARENA, PROFESSOR, CONTA]);

/* --------------------------------------------------------------- consultas */

/*
 * Todas as consultas existem em duas formas: as exportadas abaixo, sobre o
 * catálogo INTEIRO (é o que os testes de integridade varrem — todo artigo,
 * ligado ou não), e as de `helpCatalog(flags)`, sobre o que está LIGADO para
 * quem abre a central. A tela usa sempre a segunda.
 */
const secaoEm = (secoes, id) => secoes.find((s) => s.id === id) || null;
const artigoEm = (secoes, sectionId, articleId) => {
  const secao = secaoEm(secoes, sectionId);
  return secao ? secao.articles.find((a) => a.id === articleId) || null : null;
};
const todosEm = (secoes) => secoes.flatMap((s) => s.articles.map((a) => ({
  ...a, sectionId: s.id, sectionLabel: s.label,
})));

/** Uma seção pelo id, ou `null`. */
export function getHelpSection(id) {
  return secaoEm(HELP_SECTIONS, id);
}

/** Um artigo pelo par (seção, artigo), ou `null`. */
export function getHelpArticle(sectionId, articleId) {
  return artigoEm(HELP_SECTIONS, sectionId, articleId);
}

/** Todos os artigos, cada um sabendo de que seção veio. */
export function allHelpArticles() {
  return todosEm(HELP_SECTIONS);
}

/** Texto pesquisável de um artigo (título, resumo, palavras-chave e corpo). */
function textoDoArtigo(artigo) {
  const blocos = (artigo.blocks || []).flatMap((b) => {
    if (b.type === 'steps' || b.type === 'list') return b.items;
    if (b.type === 'link') return [b.label];
    return [b.text];
  });
  // O texto JÁ traduzido (a busca é no idioma ativo); as palavras-chave
  // seguem em português — não aparecem na tela.
  return [artigo.title, artigo.summary, ...blocos].filter(Boolean).map((x) => t(x))
    .concat(artigo.keywords || [])
    .join(' ');
}

/** Normaliza para busca: minúsculas e SEM acento — ninguém digita acento. */
export function normalizeForSearch(texto) {
  return String(texto || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');
}

/**
 * Busca nos artigos. Todos os termos precisam aparecer (E, não OU): quem digita
 * duas palavras está estreitando a busca, não ampliando.
 *
 * @param {string} termo
 * @param {{ sectionId?: string|null }} [opts] limita a uma seção
 * @returns {Array<object>} artigos, com `sectionId`/`sectionLabel`
 */
export function searchHelp(termo, opts = {}) {
  return buscarEm(HELP_SECTIONS, termo, opts);
}

function buscarEm(secoes, termo, opts = {}) {
  const base = opts.sectionId
    ? todosEm(secoes).filter((a) => a.sectionId === opts.sectionId)
    : todosEm(secoes);

  const termos = normalizeForSearch(termo).split(/\s+/).filter(Boolean);
  if (termos.length === 0) return base;

  return base.filter((artigo) => {
    const alvo = normalizeForSearch(textoDoArtigo(artigo));
    return termos.every((t) => alvo.includes(t));
  });
}

/* ===================================================== AJUDA CONTEXTUAL == */

/**
 * De onde a pessoa VEIO → o que provavelmente ela quer saber.
 *
 * É a diferença entre uma central de ajuda útil e uma inútil. Sem isto, quem
 * travou na tela de sorteio precisa: achar o link de ajuda, adivinhar que o
 * assunto é "Atleta", e caçar o artigo no meio de dez. Quatro passos de
 * atrito no exato momento em que a pessoa já está irritada.
 *
 * O padrão aceita um asterisco como UM segmento de rota: o molde
 * "/torneios/(asterisco)/gerenciar" casa com "/torneios/abc123/gerenciar".
 * A ordem importa: vence o primeiro que casar, então o específico vem antes
 * do genérico.
 */
export const HELP_ROUTE_HINTS = Object.freeze([
  // --- torneio (do mais específico ao mais genérico) -----------------------
  { pattern: '/torneios/criar', label: tk('criar um torneio'),
    refs: [[HELP_SECTION.ATHLETE, 'organizar-torneio'], [HELP_SECTION.ATHLETE, 'torneio-rascunho-e-prazos'], [HELP_SECTION.START, 'nivelamento']] },
  { pattern: '/torneios/*/linhas', label: tk('o controle de linhas'),
    refs: [[HELP_SECTION.ATHLETE, 'controle-de-linhas'], [HELP_SECTION.ATHLETE, 'controle-de-linhas-montagem']] },
  { pattern: '/torneios/*/gerenciar', label: tk('gerenciar o torneio'),
    refs: [
      [HELP_SECTION.ATHLETE, 'organizar-torneio'],
      [HELP_SECTION.ATHLETE, 'torneio-rascunho-e-prazos'],
      [HELP_SECTION.ATHLETE, 'sugerir-modalidades'],
      [HELP_SECTION.ATHLETE, 'excecoes-de-formato'],
      [HELP_SECTION.ATHLETE, 'idade-nas-faixas'],
      [HELP_SECTION.ATHLETE, 'listas-do-torneio'],
      [HELP_SECTION.ATHLETE, 'inscritos-numero-incomum'],
      [HELP_SECTION.ATHLETE, 'formatos-padrao'],
      [HELP_SECTION.ATHLETE, 'montagem-por-etapas'],
      [HELP_SECTION.ATHLETE, 'regulamento-do-torneio'],
      [HELP_SECTION.ATHLETE, 'durante-torneio'],
    ] },
  { pattern: '/torneios/*/modalidades/*', label: tk('a modalidade'),
    refs: [
      [HELP_SECTION.ATHLETE, 'organizar-torneio'],
      [HELP_SECTION.ATHLETE, 'inscritos-numero-incomum'],
      [HELP_SECTION.ATHLETE, 'inscrever-torneio'],
    ] },
  { pattern: '/torneios/guia', label: tk('os formatos de chave'),
    refs: [[HELP_SECTION.ATHLETE, 'organizar-torneio'], [HELP_SECTION.ATHLETE, 'inscritos-numero-incomum']] },
  // As abas do torneio (/jogos, /ranking, /minha-participacao, /acompanhar…):
  // depois de linhas e gerenciar, que são telas próprias.
  { pattern: '/torneios/*/*', label: tk('este torneio'),
    refs: [
      [HELP_SECTION.ATHLETE, 'minha-participacao-torneio'],
      [HELP_SECTION.ATHLETE, 'durante-torneio'],
      [HELP_SECTION.ATHLETE, 'inscrever-torneio'],
      [HELP_SECTION.ATHLETE, 'regulamento-do-torneio'],
    ] },
  { pattern: '/torneios/*', label: tk('este torneio'),
    refs: [[HELP_SECTION.ATHLETE, 'inscrever-torneio'], [HELP_SECTION.ATHLETE, 'durante-torneio']] },
  { pattern: '/torneios', label: tk('torneios'),
    refs: [[HELP_SECTION.ATHLETE, 'inscrever-torneio'], [HELP_SECTION.ATHLETE, 'organizar-torneio']] },
  // --- eventos de pessoas ---------------------------------------------------
  { pattern: '/eventos/*/gerir', label: tk('a gestão do evento'),
    refs: [[HELP_SECTION.ATHLETE, 'eventos-de-pessoas'], [HELP_SECTION.ATHLETE, 'evento-painel-equipe-tarefas'], [HELP_SECTION.ATHLETE, 'evento-parceiros'],
      [HELP_SECTION.ATHLETE, 'evento-local'], [HELP_SECTION.ATHLETE, 'torneio-com-ferramentas-de-evento']] },
  { pattern: '/eventos/*', label: tk('o evento'), refs: [[HELP_SECTION.ATHLETE, 'eventos-de-pessoas']] },
  { pattern: '/eventos', label: tk('eventos'), refs: [[HELP_SECTION.ATHLETE, 'eventos-de-pessoas']] },
  // --- ligas ----------------------------------------------------------------
  { pattern: '/ligas/*/*', label: tk('a liga'), refs: [[HELP_SECTION.ATHLETE, 'ligas']] },
  { pattern: '/ligas/*', label: tk('a liga'), refs: [[HELP_SECTION.ATHLETE, 'ligas']] },
  { pattern: '/ligas', label: tk('ligas'), refs: [[HELP_SECTION.ATHLETE, 'ligas']] },
  // --- federações -----------------------------------------------------------
  { pattern: '/federacoes/abrir', label: tk('abrir uma federação'),
    refs: [[HELP_SECTION.ATHLETE, 'federacao-gerir']] },
  { pattern: '/federacoes/*/gerir', label: tk('a Central da federação'),
    refs: [[HELP_SECTION.ATHLETE, 'federacao-gerir'], [HELP_SECTION.ATHLETE, 'federacao-equipe'], [HELP_SECTION.ATHLETE, 'federacao-torneios'], [HELP_SECTION.ATHLETE, 'federacao-comunicacao'], [HELP_SECTION.ATHLETE, 'federacao-acervo'], [HELP_SECTION.ATHLETE, 'federacao-agenda'], [HELP_SECTION.ATHLETE, 'federacao-reuniao'], [HELP_SECTION.ATHLETE, 'federacao-comentarios'], [HELP_SECTION.ATHLETE, 'federacao-arbitragem'], [HELP_SECTION.ATHLETE, 'federacao-licencas'], [HELP_SECTION.ATHLETE, 'federacao-protecao-menores'], [HELP_SECTION.ATHLETE, 'federacao-contas'], [HELP_SECTION.ATHLETE, 'federacao-eleicoes'], [HELP_SECTION.ATHLETE, 'federacao-conformidade'], [HELP_SECTION.ATHLETE, 'federacao-administracao'], [HELP_SECTION.ATHLETE, 'federacao-confederacao'], [HELP_SECTION.ATHLETE, 'federacao-relatorio-anual']] },
  { pattern: '/federacoes/*/filiar', label: tk('a filiação'),
    refs: [[HELP_SECTION.ATHLETE, 'federacoes-filiar']] },
  { pattern: '/federacoes/*', label: tk('esta federação'),
    refs: [[HELP_SECTION.ATHLETE, 'federacoes-filiar'], [HELP_SECTION.ATHLETE, 'federacao-eleicoes'], [HELP_SECTION.ATHLETE, 'federacao-gerir']] },
  { pattern: '/federacoes', label: tk('as federações'),
    refs: [[HELP_SECTION.ATHLETE, 'federacoes-filiar'], [HELP_SECTION.ATHLETE, 'federacao-gerir']] },
  // --- mercado ---------------------------------------------------------------
  { pattern: '/mercado/vender/anuncio/*', label: tk('o seu anúncio'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-vender']] },
  { pattern: '/mercado/vender/*', label: tk('o seu anúncio'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-vender']] },
  { pattern: '/mercado/pedidos', label: tk('as suas compras'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-comprar'], [HELP_SECTION.ATHLETE, 'mercado-cupons-vales']] },
  { pattern: '/mercado/favoritos', label: tk('os salvos'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-comprar']] },
  { pattern: '/mercado/buscas', label: tk('as buscas salvas'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-comprar']] },
  { pattern: '/mercado/vales', label: tk('os vales-presente'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-cupons-vales']] },
  { pattern: '/mercado/vender', label: tk('vender no Mercado'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-vender'], [HELP_SECTION.ATHLETE, 'mercado-cupons-vales'], [HELP_SECTION.ARENA, 'mercado-arena']] },
  { pattern: '/mercado/vendas/*', label: tk('esta venda'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-vender']] },
  { pattern: '/mercado/loja/abrir', label: tk('abrir uma loja'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-vender']] },
  { pattern: '/mercado/*', label: tk('o Mercado'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-comprar'], [HELP_SECTION.ATHLETE, 'mercado-vender']] },
  { pattern: '/mercado', label: tk('o Mercado'),
    refs: [[HELP_SECTION.ATHLETE, 'mercado-comprar'], [HELP_SECTION.ATHLETE, 'mercado-vender']] },
  // --- treino --------------------------------------------------------------
  { pattern: '/treino/novo', label: tk('criar um drill ou treino'),
    refs: [[HELP_SECTION.ATHLETE, 'treino-criar'], [HELP_SECTION.COACH, 'treino-professor']] },
  { pattern: '/treino/item/*/editar', label: tk('editar o item'),
    refs: [[HELP_SECTION.ATHLETE, 'treino-criar']] },
  { pattern: '/treino/item/*', label: tk('este item do treino'),
    refs: [[HELP_SECTION.ATHLETE, 'treino-biblioteca'], [HELP_SECTION.ATHLETE, 'treino-golpes'], [HELP_SECTION.ATHLETE, 'treino-criar'], [HELP_SECTION.COACH, 'treino-professor']] },
  { pattern: '/treino/golpes', label: tk('a trilha dos golpes'),
    refs: [[HELP_SECTION.ATHLETE, 'treino-golpes'], [HELP_SECTION.ATHLETE, 'treino-biblioteca']] },
  { pattern: '/treino/planos/*', label: tk('este plano'),
    refs: [[HELP_SECTION.ATHLETE, 'treino']] },
  { pattern: '/treino', label: tk('o treino'),
    refs: [[HELP_SECTION.ATHLETE, 'treino'], [HELP_SECTION.ATHLETE, 'balanco-do-jogo'], [HELP_SECTION.ATHLETE, 'treino-biblioteca'], [HELP_SECTION.ATHLETE, 'treino-criar'], [HELP_SECTION.COACH, 'treino-professor']] },
  // Carreira (as abas são `?aba=`). O link de convite da dupla sem conta
  // (`/carreira/convite/:token`) vem ANTES do genérico.
  { pattern: '/carreira/convite/*', label: tk('o convite de dupla'),
    refs: [[HELP_SECTION.ATHLETE, 'carreira-dupla-sem-conta'], [HELP_SECTION.ATHLETE, 'carreira-dupla']] },
  { pattern: '/carreira', label: tk('a sua carreira'),
    refs: [[HELP_SECTION.ATHLETE, 'carreira-registrar'], [HELP_SECTION.ATHLETE, 'carreira-planejar'], [HELP_SECTION.ATHLETE, 'carreira-balanco'], [HELP_SECTION.ATHLETE, 'carreira-selos'], [HELP_SECTION.ATHLETE, 'carreira-dupla'], [HELP_SECTION.ATHLETE, 'carreira-dupla-sem-conta'], [HELP_SECTION.ATHLETE, 'carreira-vitrine'], [HELP_SECTION.ATHLETE, 'carreira-xp']] },
  { pattern: '/circuits', label: tk('circuitos'),
    refs: [[HELP_SECTION.ATHLETE, 'circuitos']] },
  { pattern: '/meus-jogos', label: tk('seus jogos'),
    refs: [[HELP_SECTION.ATHLETE, 'ranking-evolucao'], [HELP_SECTION.ATHLETE, 'achar-jogo']] },

  // --- dia de jogo ---------------------------------------------------------
  { pattern: '/clubes/*/eventos/*/gerir', label: tk('a gestão deste evento'),
    refs: [[HELP_SECTION.ATHLETE, 'eventos-clube'], [HELP_SECTION.ATHLETE, 'evento-operacao'], [HELP_SECTION.ATHLETE, 'evento-financeiro'],
      [HELP_SECTION.ATHLETE, 'evento-convite-vagas'], [HELP_SECTION.ATHLETE, 'evento-administradores'], [HELP_SECTION.ATHLETE, 'organizar-dia-de-jogo'],
      [HELP_SECTION.ATHLETE, 'sugerir-modalidades'], [HELP_SECTION.ATHLETE, 'evento-painel-equipe-tarefas'], [HELP_SECTION.ATHLETE, 'evento-parceiros'],
      [HELP_SECTION.ATHLETE, 'evento-local']] },
  { pattern: '/clubes/*/eventos/*', label: tk('este evento do clube'),
    refs: [[HELP_SECTION.ATHLETE, 'eventos-clube'], [HELP_SECTION.ATHLETE, 'evento-pagar'], [HELP_SECTION.ATHLETE, 'evento-mural'],
      [HELP_SECTION.ATHLETE, 'dia-de-jogo'], [HELP_SECTION.ATHLETE, 'comunidade']] },  { pattern: '/dia-de-jogo/*/linhas', label: tk('o controle de linhas'),
    refs: [[HELP_SECTION.ATHLETE, 'controle-de-linhas'], [HELP_SECTION.ATHLETE, 'controle-de-linhas-montagem']] },
  { pattern: '/dia-de-jogo/*', label: tk('este dia de jogo'),
    refs: [[HELP_SECTION.ATHLETE, 'dia-de-jogo'], [HELP_SECTION.ATHLETE, 'organizar-dia-de-jogo'], [HELP_SECTION.ATHLETE, 'play-grupos'],
      [HELP_SECTION.ATHLETE, 'sugerir-duplas']] },
  { pattern: '/dia-de-jogo', label: tk('dia de jogo'),
    refs: [[HELP_SECTION.ATHLETE, 'organizar-dia-de-jogo'], [HELP_SECTION.ATHLETE, 'dia-de-jogo']] },
  { pattern: '/procura-jogo', label: tk('procura-se jogo'),
    refs: [[HELP_SECTION.ATHLETE, 'achar-jogo'], [HELP_SECTION.ATHLETE, 'jogo-aberto-arena'], [HELP_SECTION.ATHLETE, 'minha-regiao']] },
  { pattern: '/encontrar-jogadores', label: tk('encontrar jogadores'),
    refs: [[HELP_SECTION.ATHLETE, 'achar-jogo']] },

  // --- ranking e evolução --------------------------------------------------
  { pattern: '/ranking/duplas', label: tk('o ranking de duplas'),
    refs: [[HELP_SECTION.ATHLETE, 'ranking-evolucao'], [HELP_SECTION.START, 'nivelamento']] },
  { pattern: '/gamification/como-funciona', label: tk('o guia da gamificação'),
    refs: [[HELP_SECTION.ATHLETE, 'gamificacao-jornada'], [HELP_SECTION.ATHLETE, 'gamificacao-xp']] },
  { pattern: '/gamification/revisao', label: tk('a sua revisão'),
    refs: [[HELP_SECTION.ATHLETE, 'gamificacao-jornada'], [HELP_SECTION.ATHLETE, 'gamificacao-missoes']] },
  { pattern: '/gamification/configuracoes', label: tk('as preferências da gamificação'),
    refs: [[HELP_SECTION.ATHLETE, 'gamificacao-privacidade'], [HELP_SECTION.ATHLETE, 'gamificacao-social']] },
  { pattern: '/gamification', label: tk('a gamificação'),
    refs: [
      [HELP_SECTION.ATHLETE, 'gamificacao-jornada'],
      [HELP_SECTION.ATHLETE, 'gamificacao-xp'],
      [HELP_SECTION.ATHLETE, 'gamificacao-missoes'],
      [HELP_SECTION.ATHLETE, 'gamificacao-sequencia'],
    ] },
  { pattern: '/hall-da-fama', label: tk('o Hall da Fama'),
    refs: [[HELP_SECTION.ATHLETE, 'gamificacao-competir'], [HELP_SECTION.ATHLETE, 'gamificacao-privacidade']] },
  { pattern: '/vinculos', label: tk('rivais, crews e mentorias'),
    refs: [[HELP_SECTION.ATHLETE, 'gamificacao-social']] },
  { pattern: '/conquistas', label: tk('suas conquistas'),
    refs: [[HELP_SECTION.ATHLETE, 'gamificacao-jornada'], [HELP_SECTION.ATHLETE, 'gamificacao-xp']] },
  { pattern: '/ranking', label: tk('o ranking'),
    refs: [[HELP_SECTION.ATHLETE, 'ranking-evolucao'], [HELP_SECTION.START, 'nivelamento']] },
  { pattern: '/meu-desempenho', label: tk('seu desempenho'),
    refs: [[HELP_SECTION.ATHLETE, 'ranking-evolucao'], [HELP_SECTION.ATHLETE, 'carreira-balanco']] },
  { pattern: '/nivelamento', label: tk('o nivelamento'),
    refs: [[HELP_SECTION.START, 'nivelamento']] },

  // --- arena ---------------------------------------------------------------
  { pattern: '/arenas/criar', label: tk('criar uma arena'),
    refs: [[HELP_SECTION.ARENA, 'criar-arena']] },
  { pattern: '/arenas/*/onboarding', label: tk('configurar a arena'),
    refs: [[HELP_SECTION.ARENA, 'criar-arena'], [HELP_SECTION.ARENA, 'precos-regras']] },
  { pattern: '/arenas/*/open-match', label: tk('os jogos abertos desta arena'),
    refs: [[HELP_SECTION.ATHLETE, 'jogo-aberto-arena']] },
  { pattern: '/arenas/*/matchmaking', label: tk('quem joga nesta arena'),
    refs: [[HELP_SECTION.ATHLETE, 'jogo-aberto-arena'], [HELP_SECTION.ATHLETE, 'achar-jogo']] },
  { pattern: '/arenas/*/loja', label: tk('a loja desta arena'),
    refs: [[HELP_SECTION.ATHLETE, 'loja-arena']] },
  { pattern: '/arenas/*/gerir/operacoes', label: tk('a operação da arena'),
    refs: [[HELP_SECTION.ARENA, 'operacao-arena']] },
  { pattern: '/arenas/*/gerir/presenca', label: tk('a presença do dia'),
    refs: [[HELP_SECTION.ARENA, 'presenca-arena']] },
  { pattern: '/arenas/*/gerir/avancado', label: tk('marca, rede e inteligência'),
    refs: [[HELP_SECTION.ARENA, 'desempenho-arena'], [HELP_SECTION.ARENA, 'modulos-arena']] },
  { pattern: '/arenas/*/avancado', label: tk('marca, rede e inteligência'),
    refs: [[HELP_SECTION.ARENA, 'desempenho-arena'], [HELP_SECTION.ARENA, 'modulos-arena']] },
  { pattern: '/arenas/*/gerir/marketing', label: tk('o marketing da arena'),
    refs: [[HELP_SECTION.ARENA, 'marketing-arena'], [HELP_SECTION.ARENA, 'banners-campanha']] },
  { pattern: '/arenas/*/marketing', label: tk('o marketing da arena'),
    refs: [[HELP_SECTION.ARENA, 'marketing-arena'], [HELP_SECTION.ARENA, 'banners-campanha']] },
  { pattern: '/arenas/*/torneios', label: tk('os torneios e o ranking da casa'),
    refs: [[HELP_SECTION.ATHLETE, 'ranking-da-casa'], [HELP_SECTION.ARENA, 'modulos-arena']] },
  { pattern: '/arenas/*/membros', label: tk('você nesta arena'),
    refs: [[HELP_SECTION.ATHLETE, 'vantagens-arena']] },
  { pattern: '/arenas/*/gerir/pdv', label: tk('os pedidos do app'),
    refs: [[HELP_SECTION.ARENA, 'loja-pdv']] },
  { pattern: '/arenas/*/gerir/modulos', label: tk('os módulos da arena'),
    refs: [[HELP_SECTION.ARENA, 'modulos-arena']] },
  { pattern: '/arenas/*/gerir/professores', label: tk('professores parceiros'),
    refs: [[HELP_SECTION.ARENA, 'equipe'], [HELP_SECTION.COACH, 'parcerias']] },
  { pattern: '/arenas/*/gerir', label: tk('gerenciar a arena'),
    refs: [[HELP_SECTION.ARENA, 'gerir-reservas'], [HELP_SECTION.ARENA, 'pedidos-de-eventos'], [HELP_SECTION.ARENA, 'precos-regras'], [HELP_SECTION.ARENA, 'desempenho-arena'], [HELP_SECTION.ARENA, 'loja-pdv'], [HELP_SECTION.ARENA, 'marketing-arena'], [HELP_SECTION.ARENA, 'banners-campanha']] },
  { pattern: '/minhas-reservas', label: tk('suas reservas'),
    refs: [[HELP_SECTION.ATHLETE, 'reservas-aulas'], [HELP_SECTION.ATHLETE, 'jogo-aberto-arena'], [HELP_SECTION.ATHLETE, 'loja-arena'], [HELP_SECTION.ATHLETE, 'planos-arena']] },
  { pattern: '/arenas', label: tk('arenas'),
    refs: [[HELP_SECTION.ATHLETE, 'reservas-aulas'], [HELP_SECTION.ARENA, 'criar-arena']] },

  // --- professor -----------------------------------------------------------
  { pattern: '/aulas', label: tk('o painel do professor'),
    refs: [[HELP_SECTION.COACH, 'agenda-professor'], [HELP_SECTION.COACH, 'alunos'], [HELP_SECTION.COACH, 'pacotes-clinicas'], [HELP_SECTION.COACH, 'divulgacao-professor']] },
  { pattern: '/minhas-aulas', label: tk('suas aulas'),
    refs: [[HELP_SECTION.ATHLETE, 'reservas-aulas'], [HELP_SECTION.ATHLETE, 'promocoes-plataforma-professores']] },
  { pattern: '/coaches/*', label: tk('este professor'),
    refs: [[HELP_SECTION.ATHLETE, 'reservas-aulas'], [HELP_SECTION.ATHLETE, 'promocoes-plataforma-professores']] },

  // --- promoções da plataforma e dos professores --------------------------
  { pattern: '/promocoes', label: tk('promoções'),
    refs: [[HELP_SECTION.ATHLETE, 'promocoes-plataforma-professores'], [HELP_SECTION.ATHLETE, 'vantagens-arena']] },
  { pattern: '/campanhas/*', label: tk('esta campanha'),
    refs: [[HELP_SECTION.ATHLETE, 'promocoes-plataforma-professores']] },
  { pattern: '/coaches', label: tk('professores'),
    refs: [[HELP_SECTION.ATHLETE, 'reservas-aulas'], [HELP_SECTION.COACH, 'virar-professor']] },

  // --- comunidade e conta --------------------------------------------------
  { pattern: '/clubes/*/gerir', label: tk('a Central do clube'),
    refs: [[HELP_SECTION.ATHLETE, 'clube-gerir']] },
  { pattern: '/clubes/*', label: tk('este clube'),
    refs: [[HELP_SECTION.ATHLETE, 'comunidade'], [HELP_SECTION.ATHLETE, 'clube-associar']] },
  { pattern: '/clubes', label: tk('clubes'),
    refs: [[HELP_SECTION.ATHLETE, 'comunidade']] },
  { pattern: '/novidades', label: tk('as novidades da comunidade'),
    refs: [[HELP_SECTION.ATHLETE, 'comunidade']] },
  { pattern: '/parceiros', label: tk('os parceiros'),
    refs: [[HELP_SECTION.ACCOUNT, 'parceiros']] },
  { pattern: '/buscar', label: tk('a busca'),
    refs: [[HELP_SECTION.START, 'buscar'], [HELP_SECTION.START, 'navegar']] },
  { pattern: '/regras', label: tk('as regras do jogo'),
    refs: [[HELP_SECTION.START, 'aprender-o-esporte']] },
  { pattern: '/conduta', label: tk('o código de conduta'),
    refs: [[HELP_SECTION.START, 'aprender-o-esporte'], [HELP_SECTION.ACCOUNT, 'documentos']] },
  { pattern: '/historia', label: tk('a história do pickleball'),
    refs: [[HELP_SECTION.START, 'aprender-o-esporte'], [HELP_SECTION.START, 'o-que-e']] },
  { pattern: '/chat', label: tk('mensagens'),
    refs: [[HELP_SECTION.ATHLETE, 'comunidade']] },
  { pattern: '/atletas', label: tk('o diretório de atletas'),
    refs: [[HELP_SECTION.ACCOUNT, 'privacidade']] },
  // O perfil de outra pessoa: o bloco "Carreira" (vitrine, PR 7) — o artigo segue atrás da flag.
  { pattern: '/atleta/*', label: tk('o perfil de um atleta'),
    refs: [[HELP_SECTION.ATHLETE, 'carreira-vitrine'], [HELP_SECTION.ACCOUNT, 'privacidade']] },
  { pattern: '/avatar', label: tk('o seu avatar'), refs: [[HELP_SECTION.START, 'avatar']] },
  { pattern: '/perfil/editar', label: tk('editar seu perfil'),
    refs: [[HELP_SECTION.START, 'primeiros-passos'], [HELP_SECTION.START, 'esportes-que-jogo'], [HELP_SECTION.ACCOUNT, 'privacidade'], [HELP_SECTION.COACH, 'virar-professor']] },
  { pattern: '/perfil', label: tk('seu perfil'),
    refs: [[HELP_SECTION.START, 'minha-area'], [HELP_SECTION.START, 'primeiros-passos'], [HELP_SECTION.ACCOUNT, 'privacidade']] },
  { pattern: '/notificacoes', label: tk('as notificações'),
    refs: [[HELP_SECTION.ACCOUNT, 'central-de-notificacoes'], [HELP_SECTION.ACCOUNT, 'notificacoes'], [HELP_SECTION.ACCOUNT, 'email-e-celular']] },
  { pattern: '/configuracoes', label: tk('configurações'),
    refs: [[HELP_SECTION.ACCOUNT, 'modo-escuro'], [HELP_SECTION.ATHLETE, 'minha-regiao'], [HELP_SECTION.START, 'inicio-sob-medida'], [HELP_SECTION.START, 'dicas'], [HELP_SECTION.ACCOUNT, 'notificacoes'], [HELP_SECTION.ACCOUNT, 'email-e-celular'], [HELP_SECTION.ACCOUNT, 'privacidade']] },
  { pattern: '/legal', label: tk('os documentos'),
    refs: [[HELP_SECTION.ACCOUNT, 'documentos']] },
]);

/** O padrão casa com o caminho? `*` vale por UM segmento. */
function casaRota(pattern, pathname) {
  const p = String(pathname || '').split('?')[0].replace(/\/+$/, '') || '/';
  const alvo = p.split('/').filter(Boolean);
  const molde = pattern.split('/').filter(Boolean);
  if (molde.length > alvo.length) return false;
  return molde.every((seg, i) => seg === '*' || seg === alvo[i]);
}

/**
 * Artigos sugeridos para quem chegou de uma determinada tela.
 *
 * @param {string} pathname caminho de onde a pessoa veio
 * @returns {{ label: string, articles: Array<object> }|null} `null` quando a
 *   rota não tem pista — a tela então não mostra o bloco, em vez de mostrar
 *   uma sugestão qualquer. Sugestão errada é pior que nenhuma: ensina a
 *   pessoa a ignorar o bloco.
 */
export function helpForRoute(pathname) {
  return pistaEm(HELP_SECTIONS, pathname);
}

function pistaEm(secoes, pathname) {
  if (!pathname) return null;
  const pista = HELP_ROUTE_HINTS.find((r) => casaRota(r.pattern, pathname));
  if (!pista) return null;

  const artigos = pista.refs
    .map(([s, a]) => {
      const artigo = artigoEm(secoes, s, a);
      if (!artigo) return null;
      const secao = secaoEm(secoes, s);
      return { ...artigo, sectionId: s, sectionLabel: secao.label };
    })
    .filter(Boolean);

  return artigos.length > 0 ? { label: pista.label, articles: artigos } : null;
}

/* ============================================================ PERGUNTAS == */

/**
 * As perguntas que mais aparecem, na linguagem de quem pergunta.
 *
 * Ficam na tela inicial da central porque a maioria das dúvidas é a mesma —
 * e porque "buscar" pressupõe saber o nome da coisa. Quem não sabe o nome
 * precisa reconhecer a pergunta.
 */
export const HELP_FAQ = Object.freeze([
  { q: tk('Como me inscrevo num torneio?'), section: HELP_SECTION.ATHLETE, article: 'inscrever-torneio' },
  { q: tk('Como organizo um dia de jogo?'), section: HELP_SECTION.ATHLETE, article: 'organizar-dia-de-jogo' },
  { q: tk('Como funciona a fila do Play?'), section: HELP_SECTION.ATHLETE, article: 'dia-de-jogo' },
  { q: tk('Por que meu ranking não mudou?'), section: HELP_SECTION.ATHLETE, article: 'ranking-evolucao' },
  { q: tk('Qual a diferença entre nível, rating e ranking?'), section: HELP_SECTION.START, article: 'nivelamento' },
  { q: tk('Quem vê meu telefone e meu e-mail?'), section: HELP_SECTION.ACCOUNT, article: 'privacidade' },
  { q: tk('Como publico minha arena?'), section: HELP_SECTION.ARENA, article: 'criar-arena' },
  { q: tk('Como apareço como professor?'), section: HELP_SECTION.COACH, article: 'virar-professor' },
  { q: tk('Como instalo o PickleRush no celular?'), section: HELP_SECTION.START, article: 'instalar-o-app' },
  { q: tk('O professor não tem horário livre. E agora?'), section: HELP_SECTION.ATHLETE, article: 'reservas-aulas' },
  // Some com a flag external_messaging desligada, junto com o artigo.
  { q: tk('Como recebo avisos por e-mail ou WhatsApp?'), section: HELP_SECTION.ACCOUNT, article: 'email-e-celular' },
  // Gamificação: com a flag desligada, as perguntas somem junto com os artigos.
  { q: tk('Como o meu XP é calculado?'), section: HELP_SECTION.ATHLETE, article: 'gamificacao-xp' },
  { q: tk('Perdi a minha sequência. E agora?'), section: HELP_SECTION.ATHLETE, article: 'gamificacao-sequencia' },
  { q: tk('Quem vê o meu nome no Hall da Fama?'), section: HELP_SECTION.ATHLETE, article: 'gamificacao-privacidade' },
  { q: tk('Como peço uma recompensa?'), section: HELP_SECTION.ATHLETE, article: 'gamificacao-recompensas' },
  // Treino: com a flag desligada, as perguntas somem junto com os artigos.
  { q: tk('Como organizo o meu treino?'), section: HELP_SECTION.ATHLETE, article: 'treino' },
  { q: tk('Como crio um drill e escolho quem vê?'), section: HELP_SECTION.ATHLETE, article: 'treino-criar' },
  // Federações: com a flag desligada, as perguntas somem junto com os artigos.
  { q: tk('Como me filio a uma federação e recebo a carteirinha?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Como abro uma federação na plataforma?'), section: HELP_SECTION.ATHLETE, article: 'federacao-gerir' },
  { q: tk('Como crio cargos e nomeio a diretoria da federação, com mandato?'), section: HELP_SECTION.ATHLETE, article: 'federacao-equipe' },
  { q: tk('Como passo a administração da federação para outra pessoa?'), section: HELP_SECTION.ATHLETE, article: 'federacao-equipe' },
  { q: tk('Como peço a chancela de uma federação para o meu torneio?'), section: HELP_SECTION.ATHLETE, article: 'federacao-torneios' },
  { q: tk('O torneio diz "só filiados" e não consigo me inscrever. E agora?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Como o ranking oficial da federação é calculado?'), section: HELP_SECTION.ATHLETE, article: 'federacao-torneios' },
  { q: tk('Como filio o meu clube ou a minha arena a uma federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-gerir' },
  { q: tk('Como filio meu filho (menor de idade) a uma federação?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Como troco de clube ou de federação (transferência)?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Como envio os documentos que a federação pede?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Como me inscrevo num curso da federação e recebo a credencial?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Recebi uma sanção da federação. Como recorro?'), section: HELP_SECTION.ATHLETE, article: 'federacoes-filiar' },
  { q: tk('Como a federação importa os filiados que já tem numa planilha?'), section: HELP_SECTION.ATHLETE, article: 'federacao-gerir' },
  { q: tk('Como a federação avisa os filiados de uma notícia?'), section: HELP_SECTION.ATHLETE, article: 'federacao-comunicacao' },
  { q: tk('Como a federação publica estatuto, resoluções, atas e a prestação de contas?'), section: HELP_SECTION.ATHLETE, article: 'federacao-acervo' },
  { q: tk('Como sei se o regulamento que recebi é o oficial da federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-acervo' },
  { q: tk('Como ponho as datas da federação no calendário do meu celular?'), section: HELP_SECTION.ATHLETE, article: 'federacao-agenda' },
  { q: tk('A assembleia foi adiada. Onde vejo a nova data e o motivo?'), section: HELP_SECTION.ATHLETE, article: 'federacao-agenda' },
  { q: tk('Onde vejo a pauta da assembleia e o que foi decidido?'), section: HELP_SECTION.ATHLETE, article: 'federacao-reuniao' },
  { q: tk('A assembleia não teve quórum. O que acontece com a pauta?'), section: HELP_SECTION.ATHLETE, article: 'federacao-reuniao' },
  { q: tk('Como denuncio um comentário num documento da federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-comentarios' },
  { q: tk('Como abro uma consulta pública sobre um regulamento?'), section: HELP_SECTION.ATHLETE, article: 'federacao-comentarios' },
  { q: tk('Como a federação vende uniforme e material pelo Mercado?'), section: HELP_SECTION.ATHLETE, article: 'federacao-comunicacao' },
  { q: tk('Fui convocado para apitar. Onde confirmo e mando a súmula?'), section: HELP_SECTION.ATHLETE, article: 'federacao-arbitragem' },
  { q: tk('Como subo de nível na arbitragem da federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-arbitragem' },
  { q: tk('Jogo em cadeira de rodas. Como entro nas modalidades adaptadas?'), section: HELP_SECTION.ATHLETE, article: 'federacao-adaptado' },
  { q: tk('Como peço a licença de professor da federação e ganho o selo no perfil?'), section: HELP_SECTION.ATHLETE, article: 'federacao-licencas' },
  { q: tk('Onde denuncio um risco a criança ou adolescente na federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-protecao-menores' },
  { q: tk('Como a federação faz o orçamento e publica a prestação de contas?'), section: HELP_SECTION.ATHLETE, article: 'federacao-contas' },
  { q: tk('Como voto na eleição da federação? O meu voto é secreto?'), section: HELP_SECTION.ATHLETE, article: 'federacao-eleicoes' },
  { q: tk('Como registro uma chapa na eleição da federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-eleicoes' },
  { q: tk('A federação cumpre a Lei Geral do Esporte? Onde confiro?'), section: HELP_SECTION.ATHLETE, article: 'federacao-conformidade' },
  { q: tk('Como controlo os contratos de patrocínio e os equipamentos da federação?'), section: HELP_SECTION.ATHLETE, article: 'federacao-administracao' },
  { q: tk('Como a federação estadual se filia à confederação e entra no ranking nacional?'), section: HELP_SECTION.ATHLETE, article: 'federacao-confederacao' },
  { q: tk('Como tiro o relatório anual da federação para a assembleia?'), section: HELP_SECTION.ATHLETE, article: 'federacao-relatorio-anual' },
  // Com as dicas guiadas desligadas, a pergunta some junto com o artigo.
  { q: tk('Como a plataforma me mostra onde tocar?'), section: HELP_SECTION.START, article: 'dicas' },
]);

/** As perguntas frequentes já resolvidas em artigos (ignora ref quebrada). */
export function faqArticles() {
  return perguntasEm(HELP_SECTIONS);
}

function perguntasEm(secoes) {
  return HELP_FAQ
    .map((f) => {
      const artigo = artigoEm(secoes, f.section, f.article);
      if (!artigo) return null;
      return { ...artigo, question: f.q, sectionId: f.section, sectionLabel: secaoEm(secoes, f.section).label };
    })
    .filter(Boolean);
}

/**
 * Quebra um texto nos trechos que casam com os termos buscados, para a tela
 * poder destacá-los. Devolve pedaços `{ text, match }` em ordem.
 *
 * Existe porque um resultado de busca sem destaque obriga a pessoa a reler o
 * artigo inteiro procurando por que ele apareceu.
 */
export function highlightParts(texto, termo) {
  const original = String(texto || '');
  const termos = normalizeForSearch(termo).split(/\s+/).filter(Boolean);
  if (termos.length === 0 || !original) return [{ text: original, match: false }];

  // Compara na versão normalizada mas RECORTA no original: é o que preserva
  // acento e maiúscula no texto mostrado.
  const normalizado = normalizeForSearch(original);
  const marcas = new Array(original.length).fill(false);
  termos.forEach((t) => {
    let de = normalizado.indexOf(t);
    while (de !== -1) {
      for (let i = de; i < de + t.length && i < marcas.length; i += 1) marcas[i] = true;
      de = normalizado.indexOf(t, de + t.length);
    }
  });

  const partes = [];
  let inicio = 0;
  for (let i = 1; i <= original.length; i += 1) {
    if (i === original.length || marcas[i] !== marcas[inicio]) {
      partes.push({ text: original.slice(inicio, i), match: marcas[inicio] });
      inicio = i;
    }
  }
  return partes;
}

/**
 * Um pedaço do CORPO do artigo em volta do primeiro termo encontrado.
 *
 * A busca procura no texto inteiro, então um artigo pode aparecer por causa de
 * uma frase no meio dele. Sem mostrar essa frase, o resultado parece
 * arbitrário — a pessoa abre, não acha, e desconfia da busca.
 *
 * @returns {string|null} `null` quando o casamento foi só no título/resumo,
 *   que a tela já mostra.
 */
export function searchSnippet(artigo, termo, janela = 150) {
  const termos = normalizeForSearch(termo).split(/\s+/).filter(Boolean);
  if (termos.length === 0 || !artigo) return null;

  const corpo = (artigo.blocks || []).flatMap((b) => {
    if (b.type === 'steps' || b.type === 'list') return b.items;
    if (b.type === 'link') return [];
    return [b.text];
  }).filter(Boolean).map((x) => t(x));

  for (const texto of corpo) {
    const alvo = normalizeForSearch(texto);
    const pos = termos.map((t) => alvo.indexOf(t)).filter((i) => i >= 0);
    if (pos.length === 0) continue;

    const centro = Math.min(...pos);
    if (texto.length <= janela) return texto;
    const de = Math.max(0, centro - Math.floor(janela / 3));
    const ate = Math.min(texto.length, de + janela);
    return `${de > 0 ? '…' : ''}${texto.slice(de, ate).trim()}${ate < texto.length ? '…' : ''}`;
  }
  return null;
}

/**
 * O artigo seguinte DENTRO da mesma seção, ou o primeiro da próxima.
 *
 * Quem termina de ler raramente terminou de aprender. Sem isso, o fim do
 * artigo é um beco: só resta rolar de volta e procurar de novo.
 *
 * @returns {object|null} `null` no último artigo da última seção.
 */
export function nextHelpArticle(sectionId, articleId) {
  return proximoEm(HELP_SECTIONS, sectionId, articleId);
}

function proximoEm(secoes, sectionId, articleId) {
  const todos = todosEm(secoes);
  const i = todos.findIndex((a) => a.sectionId === sectionId && a.id === articleId);
  if (i < 0 || i + 1 >= todos.length) return null;
  return todos[i + 1];
}

/* ======================================================= LIGADO OU NÃO == */

/**
 * O artigo vale para quem abre a central? Artigo sem `flags` vale sempre. Com
 * `flags`, vale quando QUALQUER uma delas está ligada — documentar o que está
 * desligado manda a pessoa para uma porta que não abre (a lição da
 * gamificação). Assim o artigo já nasce escrito, e aparece sozinho no dia em
 * que o admin liga a funcionalidade.
 *
 * Duas formas a mais, para quando uma funcionalidade MUDA outra:
 *  - `flagsTodas`: vale só com TODAS ligadas (o início sob medida só existe
 *    sobre o início personalizado);
 *  - `semFlags`: some quando QUALQUER uma está ligada — o artigo que descreve
 *    o jeito antigo sai no dia em que o novo entra, em vez de os dois
 *    ensinarem coisas diferentes para o mesmo botão.
 *
 * @param {object} artigo
 * @param {Record<string, boolean>} [flags]
 */
export function helpArticleVisible(artigo, flags = {}) {
  const lista = (x) => (Array.isArray(x) ? x : []);
  const ligada = (f) => Boolean(flags?.[f]);
  const algum = lista(artigo?.flags);
  return (algum.length === 0 || algum.some(ligada))
    && lista(artigo?.flagsTodas).every(ligada)
    && !lista(artigo?.semFlags).some(ligada);
}

/**
 * A central como QUEM ABRE a vê: as mesmas consultas, só sobre os artigos
 * ligados. Seção sem nenhum artigo ligado não aparece.
 *
 * @param {Record<string, boolean>} [flags]
 */
export function helpCatalog(flags = {}) {
  const secoes = HELP_SECTIONS
    .map((s) => ({ ...s, articles: s.articles.filter((a) => helpArticleVisible(a, flags)) }))
    .filter((s) => s.articles.length > 0);
  return {
    sections: secoes,
    getSection: (id) => secaoEm(secoes, id),
    getArticle: (s, a) => artigoEm(secoes, s, a),
    all: () => todosEm(secoes),
    search: (termo, opts) => buscarEm(secoes, termo, opts),
    forRoute: (pathname) => pistaEm(secoes, pathname),
    faq: () => perguntasEm(secoes),
    next: (s, a) => proximoEm(secoes, s, a),
  };
}

/**
 * O endereço da central A PARTIR de uma tela — reexportado de `helpLink.js`.
 *
 * É o que faz o link de ajuda de qualquer canto chegar já sabendo do que se
 * trata. Sem isto, quem clica em "ajuda" na tela de sorteio cai numa página
 * genérica e recomeça a procura do zero.
 *
 * Mora noutro arquivo porque quem o chama é o LAYOUT, presente em toda tela:
 * importá-lo daqui arrastaria os 33 artigos para o chunk que todo mundo baixa.
 * Quem monta um link deve importar de `helpLink.js`.
 */
export { helpLinkFor } from './helpLink.js';
