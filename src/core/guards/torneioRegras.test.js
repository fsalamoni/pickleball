/**
 * AS REGRAS DO TORNEIO TÊM UMA FONTE.
 *
 * Dois defeitos desta família custaram caro e nenhum teste de comportamento os
 * pegava, porque cada arquivo, isolado, "funcionava":
 *
 *  1. o comparador de classificação existia DUPLICADO (em `ranking.js` e em
 *     `phaseProgression.js`), e as duas cópias estavam igualmente erradas —
 *     nenhuma tinha confronto direto, que o regulamento põe logo depois das
 *     vitórias;
 *  2. a chave era preenchida da ESQUERDA para a DIREITA, o que amontoava os
 *     inscritos na metade de cima e criava partidas de ninguém contra ninguém.
 *
 * Este guarda lê o CÓDIGO-FONTE, no estilo de `indicesCompostos.test.js` e
 * `diaDeJogoUniforme.test.js`.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const ler = (p) => readFileSync(p, 'utf8');

/** Tira comentários, para não acusar um texto que só EXPLICA a regra. */
const semComentarios = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .split('\n')
  .filter((l) => !l.trim().startsWith('//'))
  .join('\n');

describe('⭐ o desempate tem UMA fonte', () => {
  const CONSUMIDORES = [
    'src/modules/tournament/domain/ranking.js',
    'src/modules/tournament/domain/phaseProgression.js',
    // A liga é um módulo à parte, mas desempata pela MESMA fonte (2026-11-12).
    'src/modules/leagues/domain/leagueResults.js',
  ];

  CONSUMIDORES.forEach((caminho) => {
    it(`⭐ ${caminho.split('/').pop()} classifica por \`tiebreak.js\``, () => {
      expect(semComentarios(ler(caminho))).toMatch(/rankByOfficialCriteria|rankWithTiebreakReasons/);
    });

    it(`${caminho.split('/').pop()} NÃO tem um comparador próprio`, () => {
      const src = semComentarios(ler(caminho));
      // A assinatura da cópia antiga: comparar wins e depois montar o saldo à
      // mão. Se isto voltar, voltou a segunda verdade.
      expect(src, `${caminho} reintroduziu um comparador próprio`)
        .not.toMatch(/y\.wins\s*-\s*x\.wins/);
      expect(src).not.toMatch(/function compareStats\s*\(/);
    });
  });

  it('⭐ a fonte única implementa o confronto direto', () => {
    const src = ler('src/core/domain/tiebreak.js');
    expect(src).toContain('head_to_head');
    expect(src).toContain('miniTable');
    // Confronto direto só com o recorte completo (2026-12-13).
    expect(src).toContain('headToHeadComplete(ids, headToHead)');
    expect(src).toContain('DEFAULT_TIEBREAK_ORDER');
  });
});

describe('⭐ a chave é preenchida pela posição canônica', () => {
  const MOTORES = [
    'src/modules/tournament/domain/draw.js',
    'src/modules/tournament/domain/doubleElimination.js',
  ];

  MOTORES.forEach((caminho) => {
    it(`⭐ ${caminho.split('/').pop()} posiciona por \`seedSlot\``, () => {
      expect(semComentarios(ler(caminho))).toContain('seedSlot(');
    });

    it(`${caminho.split('/').pop()} NÃO despeja nos slots vazios da esquerda para a direita`, () => {
      const src = semComentarios(ler(caminho));
      // O padrão do defeito: varrer os slots e enfiar quem sobrou no primeiro
      // buraco. Isso amontoa na metade de cima e cria par vazio.
      expect(src, `${caminho} voltou a preencher a chave em varredura`)
        .not.toMatch(/if\s*\(\s*slots\[i\]\s*===\s*null\s*\)\s*slots\[i\]\s*=/);
      expect(src).not.toMatch(/rest\.shift\(\)/);
    });
  });

  it('⭐ a ordem canônica existe e é exportada', () => {
    // Mora em drawPrimitives.js (sem dependências) e draw.js a reexporta.
    expect(ler('src/modules/tournament/domain/drawPrimitives.js')).toContain('export function bracketSeedOrder');
    expect(ler('src/modules/tournament/domain/draw.js')).toMatch(/export \{[^}]*bracketSeedOrder/);
  });
});

describe('⭐ comparar grupos desiguais não é feito à mão', () => {
  it('⭐ a progressão entre fases usa `crossGroup.js`', () => {
    const src = semComentarios(ler('src/modules/tournament/domain/phaseProgression.js'));
    expect(src).toContain('rankAcrossGroups');
    expect(src).toContain('selectWildcards');
  });

  it('⭐ o explicador de grupos usa o planejador, não uma conta própria', () => {
    const src = semComentarios(ler('src/modules/tournament/domain/formatExplain.js'));
    expect(src).toContain('describeGroupPlan');
    // 🐞 O conselho inútil que isto substituiu.
    expect(src, 'voltou o "use um número múltiplo de N"').not.toMatch(/múltiplo de/);
  });
});

describe('⭐ o guia público não ensina uma regra que a plataforma não usa', () => {
  // Um guia que ensina o desempate errado é pior que nenhum: quem organiza
  // decora e depois não consegue explicar a tela.
  const GUIA = 'src/v2/pages/V2FormatsGuide.jsx';

  it('⭐ a classificação sai da fonte única, não de um texto escrito à mão', () => {
    const src = semComentarios(ler(GUIA));
    expect(src).toContain('describeTiebreakOrder');
  });

  it('⭐ o guia não repete a ordem ANTIGA (sem confronto direto)', () => {
    const src = semComentarios(ler(GUIA));
    expect(src, 'o guia voltou a listar a ordem antiga à mão')
      .not.toMatch(/saldo de\s*\n?\s*pontos \(a favor − contra\), pontos marcados/);
  });

  it('⭐ o guia fala do número incomum de inscritos e da entrada direta', () => {
    const src = ler(GUIA);
    expect(src).toContain('aproveitamento');
    expect(src).toContain('bye');
    expect(src).toContain('pular fases');
  });
});

describe('⭐ toda configuração de fase é ADITIVA', () => {
  it('⭐ uma fase vazia recebe padrões inertes', async () => {
    const { normalizePhase } = await import('@/modules/tournament/domain/phases');
    const p = normalizePhase({});
    expect(p.round_robin_legs).toBe(1);
    expect(p.custom_group_sizes).toEqual([]);
    expect(p.qualifiers_by_group).toEqual([]);
    expect(p.wildcard_slots).toBe(0);
    expect(p.wildcard_from_position).toBe(0);
    expect(p.tiebreak_order).toEqual([]);
    expect(p.cross_group_method).toBe('rate');
    expect(p.direct_entry).toEqual({ mode: 'none', count: 0, ids: [] });
  });

  it('⭐ os controles do admin têm explicação — nenhum campo mudo', async () => {
    const { TIEBREAK_CRITERIA } = await import('@/modules/tournament/domain/tiebreak');
    const { CROSS_GROUP_METHOD_HELP } = await import('@/modules/tournament/domain/crossGroup');
    const { DIRECT_ENTRY_MODE_HELP } = await import('@/modules/tournament/domain/directEntry');
    TIEBREAK_CRITERIA.forEach((c) => expect(c.help?.length, c.key).toBeGreaterThan(20));
    Object.entries(CROSS_GROUP_METHOD_HELP).forEach(([k, v]) => expect(v.length, k).toBeGreaterThan(40));
    Object.entries(DIRECT_ENTRY_MODE_HELP).forEach(([k, v]) => expect(v.length, k).toBeGreaterThan(30));
  });
});

/**
 * 🐞 A ABA DE SORTEIO TEM DOIS RAMOS, E ELES DIVERGIRAM.
 *
 * `V2TournamentDrawTab` escolhe por `stages.length`: uma fase vai para o
 * `ModalityDrawBlock` (no próprio arquivo), várias fases vão para o
 * `MultiPhaseDrawBlock`. A Onda AT montou o planejador de grupos e a entrada
 * direta SÓ no primeiro — e o `DirectEntryPanel` começa com
 * `if (fases.length < 2) return null`.
 *
 * Ou seja: a entrada direta foi montada exatamente no ramo onde ela não
 * renderiza, e ficou ausente no ramo de VÁRIAS fases, que é o único em que
 * "pular fases" quer dizer alguma coisa. Nenhum teste de comportamento pegava
 * isso, porque cada tela, isolada, funcionava.
 */
describe('⭐ os dois ramos da aba de sorteio oferecem as mesmas ferramentas', () => {
  const UMA_FASE = 'src/v2/components/tournament/V2TournamentDrawTab.jsx';
  const VARIAS_FASES = 'src/modules/tournament/components/MultiPhaseDrawBlock.jsx';

  ['StageExplanation', 'DirectEntryPanel', 'AmericanoExceptionPanel', 'WithdrawalExceptionPanel', 'LateArrivalExceptionPanel', 'ConsolationExceptionPanel', 'ExceptionBadge', 'GroupSwapSelect'].forEach((painel) => {
    it(`⭐ ${painel} é montado nos DOIS ramos`, () => {
      expect(semComentarios(ler(UMA_FASE)), `${painel} sumiu do ramo de fase única`)
        .toContain(`<${painel}`);
      expect(semComentarios(ler(VARIAS_FASES)), `${painel} não chegou ao ramo de várias fases`)
        .toContain(`<${painel}`);
    });
  });

  it('⭐ o ramo de várias fases mostra as regras em vigor e quem passa', () => {
    const src = semComentarios(ler(VARIAS_FASES));
    expect(src).toContain('<PhaseRulesSummary');
    expect(src).toContain('<NextPhasePreview');
  });

  it('⭐ a entrada direta só renderiza com mais de uma fase — por isso precisa estar no multi', async () => {
    const src = semComentarios(ler('src/v2/components/tournament/DirectEntryPanel.jsx'));
    expect(src).toMatch(/fases\.length < 2\)\s*return null/);
  });
});

/**
 * ⭐ A PRÉVIA DA PRÓXIMA FASE E O AVANÇO SAEM DA MESMA FONTE.
 *
 * É a lição do dia de jogo: a previsão de quadra e o sorteio divergiram, e a
 * tela passou a anunciar uma partida e criar outra. Aqui o risco é pior — o
 * que se anuncia é quem vai para a próxima fase de um torneio.
 */
describe('⭐ a próxima fase é montada num lugar só', () => {
  const SERVICO = 'src/modules/tournament/services/phaseService.js';
  const PREVIA = 'src/modules/tournament/components/NextPhasePreview.jsx';

  it('⭐ o serviço monta a próxima fase por `previewPhaseAdvance`', () => {
    const src = semComentarios(ler(SERVICO));
    expect(src).toContain('previewPhaseAdvance');
    expect(src, 'o serviço voltou a chamar o motor por fora da fonte única')
      .not.toContain('buildNextPhaseEntrants');
  });

  it('⭐ a prévia da tela chama a MESMA função', () => {
    expect(semComentarios(ler(PREVIA))).toContain('previewPhaseAdvance');
  });

  it('⭐ a tradução de inscrição → entrant tem uma fonte', () => {
    const painel = semComentarios(ler('src/v2/components/tournament/DirectEntryPanel.jsx'));
    const previa = semComentarios(ler(PREVIA));
    expect(painel).toContain('registrationEntrant');
    expect(previa).toContain('registrationEntrant');
    expect(painel, 'o painel voltou a calcular a força por conta própria')
      .not.toContain('combinedStrength');
  });
});

/**
 * 🐞 O TUTORIAL ENSINAVA UMA REGRA QUE JÁ TINHA SIDO REVOGADA.
 *
 * A Onda AR mudou o gatilho do ranking de torneio do ENCERRAMENTO para o
 * LANÇAMENTO do resultado — e o tutorial continuou afirmando, com todas as
 * letras, que "torneio ainda em andamento não pontua no ranking geral. É de
 * propósito". A ajuda dizia o mesmo ("torneios PÚBLICOS e ENCERRADOS").
 *
 * Tutorial errado é pior que tutorial nenhum: quem segue passo a passo conclui
 * que está fazendo algo errado, e o organizador ia procurar um botão de
 * "encerrar" para liberar um ranking que já estava atualizado.
 */
describe('⭐ o que a ajuda ensina bate com a regra do código', () => {
  const TUTORIAIS = 'src/modules/help/domain/tutorials.js';
  const AJUDA = 'src/modules/help/domain/helpCenter.js';

  it('⭐ torneio EM ANDAMENTO pontua — é o que o código faz', async () => {
    const { RANKING_ELIGIBLE_STATUSES } = await import('@/modules/tournament/domain/rankingEligibility');
    expect(RANKING_ELIGIBLE_STATUSES).toContain('in_progress');
  });

  it('⭐ o tutorial não diz que só torneio encerrado pontua', () => {
    const src = ler(TUTORIAIS);
    expect(src, 'o tutorial voltou a exigir o encerramento')
      .not.toMatch(/torneios públicos e encerrados/i);
    expect(src, 'o tutorial voltou a negar o ranking a torneio em andamento')
      .not.toMatch(/ainda em andamento não pontua/i);
  });

  it('⭐ a ajuda não diz que só torneio encerrado pontua', () => {
    expect(ler(AJUDA), 'a ajuda voltou a exigir o encerramento')
      .not.toMatch(/torneios PÚBLICOS e ENCERRADOS/);
  });

  it('⭐ a ajuda diz que a ordem de desempate é do torneio, não da fase', () => {
    expect(ler(AJUDA)).toMatch(/ordem dos critérios de desempate se troca UMA vez, nas regras gerais/);
  });

  it('⭐ a ajuda cobre o número incomum de inscritos', () => {
    const src = ler(AJUDA);
    expect(src).toContain('inscritos-numero-incomum');
    ['repescagem', 'aproveitamento', 'cabeças'].forEach((termo) => {
      expect(src.toLowerCase(), `a ajuda não fala de ${termo}`).toContain(termo.toLowerCase());
    });
  });
});

describe('⭐ a ordem de desempate é UMA para o torneio inteiro (2026-11-14)', () => {
  // A ordem se define nas regras gerais (`tournaments.tiebreak_order`) e vale
  // para toda modalidade e fase — a tabela, o avanço, a prévia, o pódio e o
  // que a tela explica. Antes ela morava em cada fase e a capa mostrava um
  // texto fixo, sem confronto direto, que não batia com nada.
  // A tabela da tela e a colocação do pódio moram em `phaseStandings.js`
  // (2026-12-05); o guarda abaixo prova que as duas passam por lá.
  const QUEM_CLASSIFICA = [
    'src/modules/tournament/domain/phaseStandings.js',
    'src/modules/tournament/components/PhaseRulesSummary.jsx',
  ];

  it('⭐ o avanço, a prévia e a montagem por etapas usam a MESMA tabela da tela (2026-12-19)', () => {
    // 🐞 O serviço do avanço e a prévia remontavam os grupos cada um do seu
    // jeito (grupo único pelos ids, jogos só "Grupo único", só os decididos):
    // quem a tabela mostrava em 2º podia avançar como 3º. Agora os dois
    // perguntam a `rankedGroupsForAdvance`, que é `phaseStandings`.
    ['src/modules/tournament/services/phaseService.js', 'src/modules/tournament/components/NextPhasePreview.jsx'].forEach((caminho) => {
      const src = semComentarios(ler(caminho));
      expect(src, caminho).toContain('rankedGroupsForAdvance(');
      expect(src, `${caminho} voltou a classificar por conta própria`).not.toMatch(/buildRanking\(|rankEntrantsInGroup\(/);
    });
    expect(semComentarios(ler('src/modules/tournament/domain/phaseStandings.js'))).toMatch(/function rankedGroupsForAdvance[\s\S]*phaseStandings\(/);
  });

  it('⭐ a tabela da tela e o pódio são UMA conta (phaseStandings)', () => {
    // 🐞 A tabela classificava grupo a grupo (com os critérios de equipes);
    // o pódio juntava todos numa tabela por vitórias. O campeão do pódio
    // podia não ser o 1º da tabela.
    ['src/modules/tournament/services/rankingService.js', 'src/modules/tournament/domain/podium.js'].forEach((caminho) => {
      const src = semComentarios(ler(caminho));
      expect(src, caminho).toContain('phaseStandings(');
      expect(src, `${caminho} voltou a classificar por conta própria`).not.toMatch(/buildRanking\(|rankEntrantsInGroup\(/);
    });
    // O histórico do atleta (medalha "1º de N", títulos do perfil) usa o pódio.
    const hist = semComentarios(ler('src/modules/tournament/services/participationService.js'));
    expect(hist).toContain('modalityPlacement(');
    expect(hist).not.toContain('computeModalityRanking');
  });

  it('⭐ o ranking do dia mostra a posição do domínio, nunca o índice da linha', () => {
    // 🐞 O organizador numerava 1..N com quem não jogou no meio; o telão
    // tirava quem não jogou; o ranking da casa dividia os empates. Três
    // números para a mesma pessoa no mesmo dia.
    const telao = semComentarios(ler('src/v2/pages/V2GameDayTelao.jsx'));
    expect(telao).toContain('linha.position');
    const tabela = semComentarios(ler('src/modules/clubs/components/GameDayLeaderboard.jsx'));
    expect(tabela).toContain('r.position');
    expect(tabela).not.toMatch(/\{i \+ 1\}/);
    const casa = semComentarios(ler('src/modules/arenas/domain/houseRanking.js'));
    expect(casa).not.toContain('mesmaCampanha');
  });
  QUEM_CLASSIFICA.forEach((caminho) => {
    it(`⭐ ${caminho.split('/').pop()} pega a ordem por effectiveTiebreakOrder`, () => {
      const src = semComentarios(ler(caminho));
      expect(src).toContain('effectiveTiebreakOrder');
      expect(src, 'voltou a ler a ordem direto da fase').not.toMatch(/tiebreakOrder:\s*\w+\.tiebreak_order/);
    });
  });

  it('⭐ a fase não edita mais a ordem — só mostra', () => {
    const src = semComentarios(ler('src/modules/tournament/components/PhaseAdvancedRules.jsx'));
    expect(src).not.toContain('TiebreakOrderEditor');
    expect(src).not.toMatch(/tiebreak_order:\s*v/);
  });

  it('⭐ a ordem se edita nas regras gerais', () => {
    const src = semComentarios(ler('src/modules/tournament/components/TournamentAdminTab.jsx'));
    expect(src).toContain('TiebreakOrderEditor');
    expect(src).toContain('tiebreak_order');
  });

  it('⭐ capa, ranking e informações da modalidade mostram a ordem que vale', () => {
    [
      'src/v2/components/tournament/V2OverviewBlock.jsx',
      'src/v2/components/tournament/V2RankingBlock.jsx',
      'src/v2/components/tournament/TiebreakCriteriaList.jsx',
    ].forEach((caminho) => {
      const src = semComentarios(ler(caminho));
      expect(src, caminho).toContain('tournamentTiebreakSummary');
      expect(src, `${caminho} voltou à lista fixa sem confronto direto`)
        .not.toMatch(/Empates são resolvidos primeiro pelo saldo|Menor número de pontos sofridos/);
    });
    ['src/v2/components/tournament/V2ModalityInfoContent.jsx', 'src/modules/tournament/components/ModalityInfoContent.jsx']
      .forEach((caminho) => expect(semComentarios(ler(caminho)), caminho).toContain('<TiebreakCriteriaList'));
  });
});
