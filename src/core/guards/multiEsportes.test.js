/**
 * MULTI ESPORTES TEM UMA FONTE SÓ (docs/62).
 *
 * O que nenhum teste de comportamento pega, porque cada tela, isolada,
 * funciona:
 *
 *  1. **Os ids de esporte só são escritos no catálogo** (`core/domain/sports.js`).
 *     Uma tela com a própria lista (`['padel', 'tennis']`) não dá erro: ela só
 *     fica de fora quando entra um esporte novo, ou oferece um esporte com a
 *     flag desligada.
 *  2. **Ninguém escreve o próprio "sem esporte = pickleball".** A leitura é
 *     `sportOf(doc)` / `sportsOf(doc)`. Um `doc.sport || 'x'` escrito à mão é a
 *     cópia que um dia diverge — e aí um jogo antigo cai no esporte errado.
 *  3. **Uma flag por esporte, todas no grupo "Esportes" do painel**, e o
 *     pickleball sem flag.
 *
 * Mesmo estilo de `playGrupos.test.js`: lê o código-fonte.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { semComentarios } from './afirmaVazio.js';
import { FEATURE_FLAG } from '@/core/featureFlags';
import { FLAG_GROUPS, flagGroupId } from '@/core/featureFlagGroups';
import { SPORT_IDS, SPORT_META, DEFAULT_SPORT } from '@/core/domain/sports';

const ler = (p) => readFileSync(p, 'utf8');

function varrer(raiz, filtro) {
  const achados = [];
  const visitar = (dir) => {
    for (const nome of readdirSync(dir)) {
      if (nome === 'node_modules') continue;
      const caminho = join(dir, nome);
      if (statSync(caminho).isDirectory()) visitar(caminho);
      else if (filtro(caminho)) achados.push(caminho);
    }
  };
  visitar(raiz);
  return achados.sort();
}

const ehTeste = (c) => /\.test\.(js|jsx)$/.test(c);
const codigo = (c) => /\.(js|jsx)$/.test(c) && !ehTeste(c);
const CATALOGO = 'src/core/domain/sports.js';
const fontes = [...varrer('src', codigo), ...varrer('functions', codigo)].filter((c) => c !== CATALOGO);

describe('⭐ o catálogo de esportes é a fonte única', () => {
  it('nenhum arquivo fora do catálogo escreve o id de um esporte', () => {
    const ids = SPORT_IDS.filter((id) => id !== DEFAULT_SPORT).join('|');
    const literal = new RegExp(`['"\`](${ids})['"\`]`);
    const quem = fontes.filter((c) => literal.test(semComentarios(ler(c))));
    expect(quem, `use SPORT.X de core/domain/sports.js em vez do id escrito à mão:\n  ${quem.join('\n  ')}`).toEqual([]);
  });

  it('ninguém escreve o próprio padrão nem compara o esporte com texto: é sportOf/sportsOf', () => {
    const naMao = /\.sports?\s*(\|\||\?\?)|\.sport\s*[!=]==\s*['"`]/;
    const quem = fontes.filter((c) => naMao.test(semComentarios(ler(c))));
    expect(quem, `leia o esporte por sportOf(doc)/sportsOf(doc):\n  ${quem.join('\n  ')}`).toEqual([]);
  });
});

describe('uma flag por esporte, no grupo Esportes', () => {
  it('o grupo "sports" do painel tem exatamente as flags do catálogo, na ordem dele', () => {
    const doCatalogo = SPORT_IDS.map((id) => SPORT_META[id].flag).filter(Boolean);
    const grupo = FLAG_GROUPS.find((g) => g.id === 'sports');
    expect(grupo.keys).toEqual(doCatalogo);
    doCatalogo.forEach((f) => expect(flagGroupId(f)).toBe('sports'));
  });

  it('toda flag `sport_*` é de um esporte do catálogo (flag órfã não liga nada)', () => {
    const doCatalogo = new Set(SPORT_IDS.map((id) => SPORT_META[id].flag));
    Object.values(FEATURE_FLAG).filter((k) => k.startsWith('sport_')).forEach((k) => {
      expect(doCatalogo.has(k), k).toBe(true);
    });
  });
});

describe('esportes e nível por esporte da PESSOA (etapa 3, docs/62 §5B)', () => {
  it('o nível por esporte é lido só por sportLevelsOf (o mapa gravado pode ter sobra de esporte que a pessoa largou)', () => {
    const quem = fontes.filter((c) => /\.sport_levels\b/.test(semComentarios(ler(c))));
    expect(quem, `leia por sportLevelsOf(doc):\n  ${quem.join('\n  ')}`).toEqual([]);
  });

  it('o catálogo de níveis não entra no pacote inicial: layout, cadastro e validação não o importam direto', () => {
    const iniciais = [
      'src/v2/components/V2Layout.jsx',
      'src/v2/components/onboarding/V2OnboardingWizard.jsx',
      'src/v2/components/sports/ActiveSportSwitcher.jsx',
      'src/core/lib/useActiveSport.js',
      'src/core/lib/profileValidation.js',
      CATALOGO,
    ];
    const estatico = /^import\s[^;]*?from\s+['"][^'"]*(sportLevels|SportsFields|AthleteSports)(\.jsx?)?['"]/m;
    const quem = iniciais.filter((c) => estatico.test(semComentarios(ler(c))));
    expect(quem, `use lazy()/import() para o catálogo de níveis:\n  ${quem.join('\n  ')}`).toEqual([]);
  });
});

describe('dia de jogo com esporte (etapa 4, docs/62 §5C)', () => {
  // Os esportes não se misturam no ranking. Desde a etapa 7 (docs/62 §5M) o dia
  // de outro esporte é publicado no ranking DELE: o espelho leva a cópia do
  // esporte, e tudo o que SOMA jogos de dia de jogo para o pickleball a pula.
  // Quem tirar um destes filtros põe jogo de beach tennis no rating de pickleball.
  const SO_PICKLEBALL = [
    ['src/modules/games/domain/gameDayRanking.js', /\.\.\.sportField\(sportOf\(gameDay\)\)/],
    ['src/modules/games/services/gameDayService.js', /async function listPublishedGameDayGamesFor[\s\S]*?isDefaultSport\(m\)/],
    ['src/modules/games/services/gameDayService.js', /async function getMyGameDayGames[\s\S]*?isDefaultSport\(/],
    ['src/modules/rating/services/ratingService.js', /clubEventGames\.forEach\(\(g\) => \{\s*if \(!isDefaultSport\(g\)\) return;/],
    ['src/modules/rating/domain/duprMatchExport.js', /clubEventMatches\.forEach\(\(m, idx\) => \{\s*if \(!isDefaultSport\(m\)\) return;/],
    ['src/modules/rating/domain/gameLog.js', /clubEventMatches\.forEach\(\(m\) => \{\s*if \(m\.sport\) return;/],
    ['functions/duprSubmissions.js', /clubEventMatches\.forEach\(\(m\) => \{\s*if \(m\.sport\) return;/],
    ['functions/clubRanking.js', /function normalizeClubEventGame[\s\S]{0,200}?if \(g\.sport\) return null;/],
    ['src/modules/arenas/hooks/useHouseRanking.js', /isDefaultSport/],
    ['src/modules/training/services/recentPlayService.js', /isDefaultSport/],
    ['src/v2/components/games/GameDayLineControlCard.jsx', /isDefaultSport\(gameDay\)/],
    ['src/v2/components/games/GameDaySettingsCard.jsx', /isDefaultSport\(gameDay\) && \(\s*<DuprSubmitChoice/],
  ];

  it.each(SO_PICKLEBALL)('%s segue só do pickleball', (arquivo, marca) => {
    expect(marca.test(semComentarios(ler(arquivo)))).toBe(true);
  });

  it('o dia e o convite gravam o esporte só por sportField/sportPatch (pickleball não grava nada)', () => {
    const naMao = /\bsport:\s*(input|form|patch|gameDay)\.sport\b/;
    const quem = fontes.filter((c) => /src\/modules\/games\//.test(c) && naMao.test(semComentarios(ler(c))));
    expect(quem, `grave por sportField(id)/sportPatch(id):\n  ${quem.join('\n  ')}`).toEqual([]);
  });
});

describe('o nível do esporte no dia de jogo (etapa 4, docs/62 §5D)', () => {
  // O nível de um esporte não vale no outro. Duas portas por onde o nível de
  // pickleball voltaria a entrar num dia de outro esporte, sem erro nenhum:
  it('⭐ nenhuma tela monta a lista de níveis do dia por conta própria: é dayLevelScale(dia)', () => {
    const naMao = /PLAY_GROUP_(LEVEL_STEPS|GAP_OPTIONS)/;
    const quem = fontes.filter((c) => /^src\/v2\//.test(c) && naMao.test(semComentarios(ler(c))));
    expect(quem, `use dayLevelScale(gameDay) (games/domain/dayLevels.js):\n  ${quem.join('\n  ')}`).toEqual([]);
  });

  it('⭐ quem pede o nível dos participantes diz de que dia é', () => {
    const chamada = /fetchUnifiedLevelsByParticipant\(([^()]*(?:\([^()]*\))?[^()]*)\)/g;
    const semDia = [];
    fontes.filter((c) => /^src\/(modules|v2)\//.test(c) && !/unifiedLevelService\.js$/.test(c)).forEach((c) => {
      [...semComentarios(ler(c)).matchAll(chamada)].forEach((m) => {
        if (!m[1].includes(',')) semDia.push(`${c}: ${m[0]}`);
      });
    });
    expect(semDia, `passe o dia: fetchUnifiedLevelsByParticipant(participantes, gameDay):\n  ${semDia.join('\n  ')}`).toEqual([]);
  });
});

describe('o placar de cada esporte (etapa 5, docs/62 §5F)', () => {
  // Formato que sobrou de uma troca de esporte vale o padrão do esporte novo —
  // quem lê `gameDay.scoring` direto mostra o formato do esporte ANTERIOR.
  it('⭐ tela e regra do dia de jogo leem o formato do placar por scoringOf/useDayScoring, nunca `.scoring` direto', () => {
    const doDia = (c) => /^src\/(v2\/components\/games|modules\/games|modules\/clubs\/components)\//.test(c) || /^src\/v2\/pages\/V2GameDay/.test(c);
    const quemPode = ['src/modules/games/hooks/useDayScoring.js', 'src/modules/games/services/gameDayService.js'];
    const quem = fontes.filter((c) => doDia(c) && !quemPode.includes(c) && /\.scoring\b/.test(semComentarios(ler(c))));
    expect(quem, `use scoringOf(dia) ou useDayScoring():\n  ${quem.join('\n  ')}`).toEqual([]);
  });

  it('o serviço normaliza o formato pelo catálogo e o derruba quando o esporte do dia muda', () => {
    const svc = semComentarios(ler('src/modules/games/services/gameDayService.js'));
    expect(svc).toMatch(/editable\.scoring = scoringPatch\(sportOf\(/);
    expect(svc).toMatch(/sportOf\(editable\) !== sportOf\(current\) && current\.scoring\) editable\.scoring = null/);
  });

  it('quem monta o dia (módulo e telão) entrega o placar do esporte às telas', () => {
    ['src/v2/components/games/GameDayModule.jsx', 'src/v2/pages/V2GameDayTelao.jsx'].forEach((c) => {
      expect(ler(c), c).toMatch(/<DayScoringProvider gameDay=\{gameDay\}>/);
    });
  });
});

describe('simples ou duplas como padrão de cada esporte (etapa 5, docs/62 §5G)', () => {
  // A quadra sem jogo começa no padrão do ESPORTE do dia. Quem faz a conta sem
  // o dia anuncia duplas onde o serviço cria simples (previsão ≠ criação).
  it('⭐ toda conta do tipo das quadras leva o dia: courtKindsFromGames(jogos, quadras, dia) e useCourtKinds(jogos, quadras, dia)', () => {
    const donos = ['src/modules/games/domain/gameKind.js', 'src/v2/components/games/useCourtKinds.js'];
    const semDia = [];
    fontes.filter((c) => !donos.includes(c)).forEach((c) => {
      [...semComentarios(ler(c)).matchAll(/\b(courtKindsFromGames|useCourtKinds)\(([^()]*)\)/g)].forEach((m) => {
        if (m[2].split(',').length < 3) semDia.push(`${c}: ${m[0]}`);
      });
    });
    expect(semDia, `passe o dia de jogo como terceiro argumento:\n  ${semDia.join('\n  ')}`).toEqual([]);
    expect(semComentarios(ler(donos[1]))).toMatch(/courtKindsFromGames\(games, courts, gameDay\)/);
  });
});

describe('jogo aberto da arena e "Encontrar jogadores" por esporte (etapa 4, docs/62 §5E)', () => {
  // A vaga de outro esporte confere o nível DAQUELE esporte. A porta por onde o
  // nível de pickleball voltaria, sem erro: uma tela de vaga pedir o nível da
  // régua única direto, em vez do nível pelo esporte da vaga.
  it('⭐ tela de jogo aberto e o "Jogar" pedem o nível por useMyLevelFor, nunca useMyUnifiedLevel direto', () => {
    const daVaga = (c) => /^src\/v2\/components\/arenas\/openMatch\//.test(c) || /usePlayDiscovery\.js$/.test(c);
    const quem = fontes.filter((c) => daVaga(c) && /useMyUnifiedLevel/.test(semComentarios(ler(c))));
    expect(quem, `use useMyLevelFor() (rating/hooks/useMyLevelFor.js):\n  ${quem.join('\n  ')}`).toEqual([]);
  });

  it('a vitrine grava o esporte só por sportField/sportPatch (pickleball não grava nada)', () => {
    const svc = semComentarios(ler('src/modules/arenas/services/openMatchService.js'));
    expect(svc).toMatch(/\.\.\.sportField\(dia\.value\.sport\)/);
    expect(svc).toMatch(/\.\.\.sportPatch\(dia\.value\.sport\)/);
  });

  it('o dia de jogo que troca de esporte leva a vitrine junto e derruba a faixa de nível dela', () => {
    const svc = semComentarios(ler('src/modules/games/services/gameDayService.js'));
    expect(svc).toMatch(/trocouEsporte \? \{ sport: editable\.sport, min_level: null, max_level: null \}/);
  });

  it('"Encontrar jogadores" de outro esporte não lê ranking nem rating de pickleball', () => {
    const tela = semComentarios(ler('src/v2/components/sports/SportPlayersFinder.jsx'));
    expect(tela).not.toMatch(/useNationalRanking|useDuprMode|useMyUnifiedLevel|\.rating\b|dupr/i);
    expect(semComentarios(ler('src/modules/athletes/domain/sportPlayers.js'))).not.toMatch(/rating|dupr|\.level\b/i);
  });
});

describe('modalidade de torneio com esporte (etapa 6, docs/62 §5H)', () => {
  // O jogo leva a CÓPIA do esporte da modalidade, e é só por ela que ranking,
  // DUPR e estatísticas de pickleball o deixam de fora. Jogo criado sem a cópia
  // não dá erro: o resultado de tênis entra no rating de pickleball.
  it('⭐ todo jogo de torneio nasce com a cópia do esporte da modalidade', () => {
    const svc = ['matchService', 'phaseService']
      .map((n) => semComentarios(ler(`src/modules/tournament/services/${n}.js`))).join('\n');
    expect(svc).toMatch(/sportField\(sportOf\(scheduleOptions\.schedulingConfig\)\)/);
    const criadores = svc.match(/const payloads = [^\n]*\.map\(/g) || [];
    const comEsporte = svc.match(/\.\.\.(esporte|sportField\(sportOf\(modality\)\)),/g) || [];
    expect(criadores.length).toBeGreaterThan(0);
    expect(comEsporte.length, 'cada `const payloads = ….map(` de jogos espalha o esporte').toBe(criadores.length);
    expect(semComentarios(ler('src/modules/tournament/domain/groupSwap.js'))).toMatch(/KEEP_FIELDS = \[[^\]]*'sport'/);
  });

  it('a modalidade grava o esporte só por sportField/sportPatch e não o troca com inscritos ou jogos', () => {
    const svc = semComentarios(ler('src/modules/tournament/services/modalityService.js'));
    expect(svc).toMatch(/\.\.\.sportField\(data\.sport\)/);
    expect(svc).toMatch(/sportPatch\(normalizedUpdates\.sport\)/);
    expect(svc).toMatch(/if \(await modalityInUse\(id\)\) \{\s*throw/);
  });

  it('⭐ as somas de pickleball do servidor pulam o jogo de outro esporte', () => {
    ['ranking', 'clubRanking', 'duprSubmissions', 'index']
      .forEach((n) => expect(semComentarios(ler(`functions/${n}.js`)), n).toMatch(/\.sport\) return;/));
    // O recálculo da plataforma separa por esporte (§5M): cada passada só soma
    // os jogos do esporte dela, nas duas fontes (torneio e dia de jogo).
    const pr = semComentarios(ler('functions/platformRankings.js'));
    expect(pr.match(/if \(!doEsporte\(m\)\) return;/g) || []).toHaveLength(2);
  });

  it('as somas de pickleball do aplicativo também', () => {
    [
      'performance/domain/playerStats.js',
      'rating/services/headToHeadService.js',
      'rating/services/ratingService.js',
      'rating/domain/duprMatchExport.js',
      'arenas/domain/houseRanking.js',
    ].forEach((c) => expect(semComentarios(ler(`src/modules/${c}`)), c).toMatch(/isDefaultSport\(/));
  });

  it('o ranking oficial da federação é do esporte DELA, no envio e no servidor (etapa 8, docs/62 §5N)', () => {
    expect(semComentarios(ler('src/modules/federations/services/federationService.js'))).toMatch(/sportOf\(federacao \|\| \{\}\) !== sportOf\(modality\)/);
    const srv = semComentarios(ler('functions/federationRanking.js'));
    expect(srv.match(/await mesmoEsporte\(db, fed,/g) || []).toHaveLength(2);
  });
});

describe('categoria e nível do jogador no esporte da modalidade (etapa 6, docs/62 §5I)', () => {
  // O id `pro` existe na tabela do pickleball e na de vários esportes, e quer
  // dizer coisas diferentes. Tela ou conta que lê a categoria ou o nível do
  // inscrito pela lista do pickleball não dá erro: mostra o nome errado e
  // ordena os cabeças pela tabela errada.
  it('⭐ nenhuma tela de torneio lê a categoria ou o nível pela lista do pickleball', () => {
    const telas = [
      'src/modules/tournament/components', 'src/v2/components/tournament', 'src/v2/components/events/games', 'src/pages',
    ].flatMap((d) => varrer(d, (c) => c.endsWith('.jsx') && !c.includes('.test.')))
      .concat(varrer('src/v2/pages', (c) => /V2(Modality|Tournament)[^/]*\.jsx$/.test(c) && !c.includes('.test.')));
    const fora = telas.filter((c) => /SKILL_LEVEL_LABELS\[|LEVEL_OPTIONS|levelBracketOptions/.test(semComentarios(ler(c))));
    expect(fora, 'use modalityLevelLabel/modalityLevelOptions/playerLevelOptions (tournament/domain/modalityLevel.js)').toEqual([]);
  });

  it('a força do inscrito sai de registrationLevelMeta, no sorteio, nas fases e na prévia', () => {
    ['services/drawService.js', 'services/phaseService.js', 'domain/registrationEntrant.js']
      .forEach((c) => expect(semComentarios(ler(`src/modules/tournament/${c}`)), c).toMatch(/registrationLevelMeta\(modality, /));
  });

  it('a inscrição leva a cópia do esporte e o nível do cadastro é o daquele esporte, no aplicativo e no servidor', () => {
    const svc = semComentarios(ler('src/modules/tournament/services/registrationService.js'));
    expect(svc).toMatch(/\.\.\.sportField\(sportOf\(modality\)\)/);
    expect(svc.match(/declaredLevelIn\(profile, reg, player\.level\)/g)).toHaveLength(2);
    ['adminAthleteRegistration', 'partnerInvite']
      .forEach((n) => expect(semComentarios(ler(`src/modules/tournament/domain/${n}.js`)), n).toMatch(/declaredLevelIn\(/));
    expect(semComentarios(ler('functions/registrationLink.js'))).toMatch(/nivelDoCadastro\(reg, user\)/);
  });
});

describe('o placar do esporte no torneio (etapa 6, docs/62 §5J)', () => {
  const torneio = [
    'src/modules/tournament', 'src/v2/components/tournament', 'src/v2/components/events/games', 'src/pages',
  ].flatMap((d) => varrer(d, (c) => /\.jsx?$/.test(c) && !c.includes('.test.')));

  // O match tie-break vale UM game. Soma escrita à mão conta dez — e a
  // classificação de uma tela passa a divergir da outra sem erro nenhum.
  it('⭐ ninguém soma as parciais de um jogo por conta própria: é gamesTotal', () => {
    const fora = torneio
      .filter((c) => !/domain\/(scoring|teamFormat)\.js$/.test(c))
      .filter((c) => /games(\s*\|\|\s*\[\])?\)?\.reduce\(\(\w+, \w+\) => \w+ \+/.test(semComentarios(ler(c))));
    expect(fora, 'use gamesTotal(jogo.games, lado) (tournament/domain/scoring.js)').toEqual([]);
  });

  it('⭐ o formato da fase é lido só por phaseSportScoring/resolveStageScoringConfig', () => {
    const fora = torneio
      .filter((c) => !/domain\/scoring\.js$/.test(c))
      .filter((c) => /scoring_override\??\.(format|deuce)/.test(semComentarios(ler(c))));
    expect(fora, 'formato que sobrou de outro esporte vale o padrão: pergunte a phaseSportScoring').toEqual([]);
  });

  it('o resultado é gravado com a marca do match tie-break, e as tabelas dizem games onde o esporte conta games', () => {
    expect(semComentarios(ler('src/modules/tournament/services/matchService.js')))
      .toMatch(/games: stampGames\(payload\.games \|\| \[\], scoringConfig\)/);
    ['src/v2/components/tournament/V2RankingBlock.jsx', 'src/pages/PublicTournament.jsx', 'src/pages/PrintTournament.jsx']
      .forEach((c) => expect(semComentarios(ler(c)), c).toMatch(/standingsWords\(/));
  });
});
