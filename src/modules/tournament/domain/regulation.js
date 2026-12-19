/**
 * O REGULAMENTO GERADO do torneio (docs/26 §28, flag `tournament_regulation`).
 *
 * Lê TODA a configuração do torneio e das modalidades — regras do jogo,
 * categorias, inscrições, sacola, transferência, mínimo e junção, fases,
 * sorteio, desempate, exceções, ranking, premiação, local — e escreve o
 * regulamento em seções. Nada é inventado: a seção sem dado não aparece, e
 * cada frase sai das MESMAS funções que a gestão e a página usam
 * (`describePhaseRules`, `effectiveTiebreakOrder`, `effectiveMinimum`,
 * `bagOf`, `awardsOf`, `resolvedPlace`…), nunca de uma cópia.
 *
 * As "regras do dia" (tolerância do W.O., aquecimento, arbitragem,
 * remarcação…) não existem na configuração: valem os padrões de
 * `DAY_RULES_DEFAULTS` (CBP 3.3.1, USAP 2025 §12), e cada uma pode ser `null`
 * — "não dizer nada".
 *
 * Cada seção leva a IMPRESSÃO (`fingerprint`) dos DADOS que a geraram — não do
 * texto, que muda com o idioma. É ela que diz depois que a configuração mudou
 * desde a versão aprovada.
 *
 * Puro: sem React, sem Firebase. → `{ sections: [{ id, title, blocks, fingerprint }] }`,
 * com blocos `{ kind: 'p', text }`, `{ kind: 'list', items }` e
 * `{ kind: 'table', head, rows }`.
 */
import { t, tk, tn, fmtData, fmtMoeda, fmtLista } from '@/core/i18n';
import { describeTiebreakOrder } from '@/core/domain/tiebreak.js';
import { isDefaultSport } from '@/core/domain/sports.js';
import { resolvedPlace, placeFullLine } from '@/core/domain/venuePlace.js';
import {
  MODALITY_FORMAT_LABELS, TOURNAMENT_STAGE_TYPE_LABELS, RULESET, RULESET_LABELS, GENDER_CATEGORY_LABELS, TOURNAMENT_VISIBILITY,
} from './constants.js';
import { normalizePhases } from './phases.js';
import { KNOCKOUT_ROUND, isStageBuilt } from './stageBuilderConfig.js';
import { describeKnockoutRounds } from './stageBuilder.js';
import { nextPhaseNeedsDraw } from './phaseProgression.js';
import { describePhaseRules } from './phaseRules.js';
import { describePhaseExceptions } from './phaseExceptions.js';
import { resolveStageScoringConfig, phaseScoringLine } from './scoring.js';
import { tournamentTiebreakSummary } from './tournamentTiebreak.js';
import { effectiveMinimum, isModalityClosed } from './modalityMinimum.js';
import { publicPatternsOf, bandLabel, describeStages, MINIMUM_ACTION_LABELS, defaultCoverage, followsTournamentDefault, normalizePatterns } from './formatPatterns.js';
import { ageCategoryOf, ageRefOf, ageReferenceText, AGE_REF } from './tournamentLists.js';
import { modalityLevelLabel } from './modalityLevel.js';
import { bagOf, modalityPriceView, tiersText, REFUND_MODE_LABELS } from './bag.js';
import { awardsOf, awardsByModality, AWARD_KIND_LABELS, AWARD_PLACE_LABELS } from './awards.js';
import { tournamentPeriodLabel } from './tournamentPeriod.js';
import { hasUnlimitedEntries } from './capacity.js';

/** As seções, na ordem do regulamento. Os ids são gravados (partes 2 e 3): nunca renomeie. */
export const REGULATION_SECTIONS = Object.freeze([
  { id: 'apresentacao', title: tk('Apresentação') },
  { id: 'regras', title: tk('Regras do jogo') },
  { id: 'modalidades', title: tk('Modalidades e categorias') },
  { id: 'elegibilidade', title: tk('Quem pode jogar') },
  { id: 'inscricoes', title: tk('Inscrições') },
  { id: 'valores', title: tk('Valores e pagamento') },
  { id: 'desistencia', title: tk('Desistência, cancelamento e devolução') },
  { id: 'transferencia', title: tk('Transferência e troca de parceiro') },
  { id: 'minimo', title: tk('Mínimo de inscritos, junção e cancelamento') },
  { id: 'formato', title: tk('Formato de disputa') },
  { id: 'sorteio', title: tk('Cabeças de chave e sorteio') },
  { id: 'desempate', title: tk('Classificação e desempate') },
  { id: 'horarios', title: tk('Horários, chamada e W.O.') },
  { id: 'excecoes', title: tk('Exceções à regra') },
  { id: 'ranking', title: tk('Ranking, rating, DUPR e federação') },
  { id: 'premiacao', title: tk('Premiação') },
  { id: 'local', title: tk('Local e quadras') },
  { id: 'conduta', title: tk('Conduta, arbitragem, protestos e remarcação') },
  { id: 'imagem', title: tk('Imagem e dados pessoais') },
  { id: 'antidopagem', title: tk('Antidopagem') },
  { id: 'alteracoes', title: tk('Alterações e casos omissos') },
]);

/**
 * O que a configuração não diz e todo regulamento precisa dizer. `null` em
 * qualquer chave = a seção não fala daquilo.
 */
export const DAY_RULES_DEFAULTS = Object.freeze({
  wo_minutes: 15, // CBP 3.3.1; RFET usa 10 a 15
  warmup_minutes: 2,
  timeouts: 1, // por game, de 1 minuto (USAP 2025 §10)
  refereeing: 'self', // 'self' | 'finals' | 'all'
  reschedule: 'agreement', // 'agreement' | 'never'
  reschedule_notice_hours: 12,
  protest_minutes: 30,
  ball: '',
  dress: '',
  director: '',
  referee_director: '',
});

export const REFEREEING_LABELS = Object.freeze({
  self: tk('Os próprios atletas marcam os pontos e as bolas fora (autoarbitragem).'),
  finals: tk('Os próprios atletas marcam (autoarbitragem); semifinais e finais têm árbitro.'),
  all: tk('Todas as partidas têm árbitro.'),
});

/* ------------------------------------------------------------ apoio -- */

/** JSON com as chaves em ordem: a mesma configuração dá sempre a mesma impressão. */
function estavel(v) {
  if (Array.isArray(v)) return `[${v.map(estavel).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().filter((k) => v[k] !== undefined).map((k) => `${JSON.stringify(k)}:${estavel(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v === undefined ? null : v);
}

/** FNV-1a de 32 bits em hexadecimal — impressão, não segurança. */
export function fingerprintOf(dados) {
  const s = estavel(dados);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

const p = (text) => ({ kind: 'p', text });
const list = (items) => ({ kind: 'list', items });
const table = (head, rows) => ({ kind: 'table', head, rows });
const reais = (cents) => fmtMoeda((Number(cents) || 0) / 100);
const quando = (ms) => fmtData(ms, { dateStyle: 'long', timeStyle: 'short' });
const ms = (v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const nomeDe = (m) => String(m?.name || '').trim() || t('Modalidade sem nome');
const tipoDe = (m) => (m?.team_config ? t('Equipes') : MODALITY_FORMAT_LABELS[m?.format] || m?.format || '');
const ehPickleball = (m) => isDefaultSport(m);

/** As modalidades que valem (sem as canceladas e as juntadas a outra). */
const vivas = (modalities) => (Array.isArray(modalities) ? modalities : []).filter((m) => m && !isModalityClosed(m));

/* ------------------------------------------------------------ seções -- */

function apresentacao({ tournament: tt }) {
  const periodo = tournamentPeriodLabel(tt);
  const lugar = placeFullLine(resolvedPlace(tt));
  const sancao = tt.federation_sanction?.status === 'approved' ? tt.federation_sanction : null;
  const blocos = [p(t('Este regulamento vale para o torneio {nome} e para todos os atletas inscritos nele.', { nome: tt.name || '' }))];
  if (periodo && lugar) blocos.push(p(t('O torneio acontece em {periodo}, em {local}.', { periodo, local: lugar })));
  else if (periodo) blocos.push(p(t('O torneio acontece em {periodo}.', { periodo })));
  else if (lugar) blocos.push(p(t('O torneio acontece em {local}.', { local: lugar })));
  if (sancao) {
    const fed = sancao.federation_name || sancao.federation_acronym || '';
    blocos.push(p(sancao.origin === 'federation'
      ? t('Torneio realizado pela {federacao}.', { federacao: fed })
      : t('Torneio chancelado pela {federacao}.', { federacao: fed })));
  }
  blocos.push(p(t('Ao se inscrever, o atleta declara que leu e aceita este regulamento.')));
  return { dados: { nome: tt.name, ini: tt.starts_at, fim: tt.ends_at, lugar, fed: sancao && [sancao.federation_name, sancao.origin] }, blocos };
}

function regras({ tournament: tt, modalities }) {
  const ms0 = vivas(modalities);
  const regra = resolveStageScoringConfig(ms0[0] || {}, tt, 0).ruleset || RULESET.CBP;
  const blocos = [p(t('As partidas seguem as {regras} em vigor, com o que este regulamento acrescenta.', { regras: RULESET_LABELS[regra] || regra }))];
  // A contagem de cada fase, agrupando as modalidades que contam igual.
  const porLinha = new Map();
  ms0.forEach((m) => {
    normalizePhases(m.stages).forEach((_f, i) => {
      const linha = phaseScoringLine(resolveStageScoringConfig(m, tt, i));
      if (!linha) return;
      if (!porLinha.has(linha)) porLinha.set(linha, []);
      const fs = normalizePhases(m.stages);
      let onde = nomeDe(m);
      if (isStageBuilt(fs)) onde = t('{modalidade} ({etapa})', { modalidade: nomeDe(m), etapa: rotuloDaEtapa(fs, i) });
      else if (fs.length > 1) onde = t('{modalidade} (fase {n})', { modalidade: nomeDe(m), n: i + 1 });
      porLinha.get(linha).push(onde);
    });
  });
  if (porLinha.size === 1) blocos.push(p(t('Contagem: {linha}.', { linha: [...porLinha.keys()][0] })));
  else if (porLinha.size > 1) {
    blocos.push(p(t('A contagem de cada modalidade:')));
    blocos.push(list([...porLinha.entries()].map(([linha, onde]) => t('{onde}: {linha}.', { onde: fmtLista(onde), linha }))));
  }
  if (ms0.some((m) => !ehPickleball(m))) blocos.push(p(t('Nas modalidades de outros esportes valem as regras oficiais do esporte, com a contagem da tabela acima.')));
  return { dados: { regra, linhas: [...porLinha.entries()] }, blocos };
}

function modalidades({ tournament: tt, modalities }) {
  const ms0 = vivas(modalities);
  if (!ms0.length) return null;
  const linhas = ms0.map((m) => [
    nomeDe(m),
    tipoDe(m),
    GENDER_CATEGORY_LABELS[m.gender] || m.gender || '',
    ageCategoryOf(m).label || '—',
    modalityLevelLabel(m) || '—',
    hasUnlimitedEntries(m.max_entries) ? t('Sem limite') : String(m.max_entries),
  ]);
  const blocos = [table([t('Modalidade'), t('Tipo'), t('Gênero'), t('Idade'), t('Nível'), t('Vagas')], linhas)];
  const ref = ageReferenceText(tt);
  blocos.push(p(ageRefOf(tt) === AGE_REF.DEC31 && ref
    ? t('A idade é a que o atleta terá {data}.', { data: ref })
    : t('A idade é a do atleta no dia da inscrição.')));
  return { dados: { linhas, ref: ageRefOf(tt), ano: tt.starts_at }, blocos };
}

function elegibilidade({ tournament: tt, modalities }) {
  const ms0 = vivas(modalities);
  const blocos = [list([
    t('A faixa etária vale pela idade contada como diz a seção Modalidades e categorias.'),
    t('O gênero segue a categoria em que o atleta joga, informada no cadastro. Nas duplas mistas, um atleta de cada categoria.'),
    t('Nível: o atleta pode jogar numa categoria acima do seu nível (a plataforma avisa). Numa categoria abaixo, só a organização inscreve, e a lista marca a exceção.'),
    t('O nível conferido é o declarado, o DUPR ou o nível medido pela plataforma — qualquer um deles serve.'),
  ])];
  const sancao = tt.federation_sanction;
  const filiados = sancao?.status === 'approved' && sancao.requires_membership === true;
  if (filiados) blocos.push(p(t('Só atletas filiados à {federacao} e em dia podem se inscrever.', { federacao: sancao.federation_name || sancao.federation_acronym || '' })));
  if (ms0.some((m) => m.team_config)) blocos.push(p(t('Nas modalidades por equipes, a montagem da equipe segue o que a modalidade pede (número de atletas e gênero).')));
  return { dados: { filiados, equipes: ms0.some((m) => m.team_config) }, blocos };
}

function inscricoes({ tournament: tt, modalities }) {
  const abre = ms(tt.registration_opens_ms);
  const fecha = ms(tt.registration_closes_ms);
  const blocos = [];
  if (abre && fecha) blocos.push(p(t('As inscrições abrem em {abre} e encerram em {fecha}, pela página do torneio na PickleRush.', { abre: quando(abre), fecha: quando(fecha) })));
  else if (fecha) blocos.push(p(t('As inscrições encerram em {fecha}, pela página do torneio na PickleRush.', { fecha: quando(fecha) })));
  else blocos.push(p(t('As inscrições são feitas pela página do torneio na PickleRush, enquanto estiverem abertas.')));
  const itens = [
    t('Com as vagas da modalidade preenchidas, a inscrição entra na lista de espera, na ordem de chegada.'),
  ];
  if (vivas(modalities).some((m) => m.format === 'doubles' && !m.team_config)) itens.unshift(t('Nas duplas, a inscrição é da dupla: quem inscreve indica o parceiro.'));
  const max = bagOf(tt)?.max_per_athlete;
  if (max) itens.push(tn(max, 'Cada atleta pode ter até {n} inscrição no torneio.', 'Cada atleta pode ter até {n} inscrições no torneio.', { n: max }));
  itens.push(t('A organização pode inscrever atletas fora do prazo ou fora da regra; a lista marca essas exceções.'));
  blocos.push(list(itens));
  return { dados: { abre, fecha, max: max || null, duplas: blocos.length }, blocos };
}

function valores({ tournament: tt, modalities }) {
  const ms0 = vivas(modalities);
  const sacola = bagOf(tt);
  const prazo = ms(tt.payment_deadline_ms);
  const blocos = [];
  const pagas = ms0.map((m) => ({ m, v: modalityPriceView(sacola, m) }));
  if (sacola?.mode === 'count') {
    blocos.push(p(t('O valor depende do número de inscrições do atleta no torneio, em qualquer modalidade: {tabela}.', { tabela: tiersText(sacola.tiers, reais) })));
    const fora = pagas.filter(({ v }) => v.kind !== 'bag');
    if (fora.length) {
      blocos.push(list(fora.map(({ m, v }) => (v.kind === 'fee'
        ? t('{modalidade}: {valor}, fora da contagem.', { modalidade: nomeDe(m), valor: reais(v.cents) })
        : t('{modalidade}: gratuita.', { modalidade: nomeDe(m) })))));
    }
  } else if (pagas.some(({ v }) => v.kind === 'fee')) {
    blocos.push(table([t('Modalidade'), t('Valor')], pagas.map(({ m, v }) => [nomeDe(m), v.kind === 'fee' ? reais(v.cents) : t('Gratuita')])));
    if (pagas.some(({ m }) => m.format === 'doubles' && !m.team_config)) blocos.push(p(t('Nas duplas, o valor é por atleta.')));
  } else {
    return { dados: { gratis: true }, blocos: [p(t('As inscrições são gratuitas.'))] };
  }
  blocos.push(p(t('A inscrição fica confirmada quando a organização confirma o pagamento.')));
  if (sacola) blocos.push(p(t('O pagamento cobre primeiro as inscrições mais antigas.')));
  if (prazo) blocos.push(p(t('O prazo para pagar é {prazo}.', { prazo: quando(prazo) })));
  return { dados: { sacola, prazo, pagas: pagas.map(({ m, v }) => [m.id, v]) }, blocos };
}

function desistencia({ tournament: tt }) {
  const sacola = bagOf(tt);
  const prazo = sacola && ms(sacola.no_refund_after_ms);
  const blocos = [p(t('Quem desiste pede o cancelamento da inscrição à organização; só ela cancela uma inscrição.'))];
  if (sacola) {
    const regra = t(REFUND_MODE_LABELS[sacola.refund] || '');
    blocos.push(p(t('Ao cancelar uma inscrição paga: {regra}.', { regra: regra.charAt(0).toLowerCase() + regra.slice(1) })));
    if (prazo) blocos.push(p(t('Depois de {prazo}, o valor das inscrições canceladas não é devolvido.', { prazo: quando(prazo) })));
  } else {
    blocos.push(p(t('A devolução de valor pago é combinada com a organização.')));
  }
  blocos.push(p(t('Se a organização cancelar a modalidade ou o torneio, ela avisa os inscritos pela plataforma.')));
  return { dados: { refund: sacola?.refund || null, prazo: prazo || null }, blocos };
}

function transferencia({ tournament: tt }) {
  const itens = [
    t('Só a organização transfere uma inscrição para outra modalidade ou troca o parceiro da dupla, a pedido do atleta.'),
    t('A inscrição transferida perde a posição de cabeça de chave; se a modalidade de destino estiver cheia, entra na lista de espera.'),
    t('Depois que a inscrição está nos jogos sorteados, a transferência só acontece com um novo sorteio da modalidade.'),
  ];
  if (bagOf(tt)) itens.push(t('Com a sacola, o valor das inscrições é recalculado na transferência.'));
  return { dados: { sacola: Boolean(bagOf(tt)) }, blocos: [list(itens)] };
}

function minimo({ modalities }) {
  const todas = Array.isArray(modalities) ? modalities : [];
  const porId = new Map(todas.map((m) => [m.id, m]));
  const itens = [];
  const dados = [];
  vivas(todas).forEach((m) => {
    const min = effectiveMinimum(m);
    if (!min) return;
    let acao = t(MINIMUM_ACTION_LABELS[min.action] || min.action).toLowerCase();
    const alvos = (min.targets || []).map((id) => porId.get(id)).filter(Boolean).map(nomeDe);
    if (min.action === 'merge' && alvos.length) {
      acao = t('juntar com {alvos}', { alvos: fmtLista(alvos) });
      if (min.onlyIfTargetBelow) acao = t('{acao}, se ela também não tiver o mínimo', { acao });
    }
    const auto = min.auto ? t(' (feito pela plataforma ao encerrar as inscrições)') : '';
    itens.push(t('{modalidade}: mínimo de {n} inscrições; abaixo disso, {acao}{auto}.', { modalidade: nomeDe(m), n: min.count, acao, auto }));
    dados.push([m.id, min]);
  });
  const fechadas = todas.filter(isModalityClosed).map((m) => (m.closed?.kind === 'merged' && porId.get(m.closed?.into)
    ? t('{modalidade} foi juntada a {destino}.', { modalidade: nomeDe(m), destino: nomeDe(porId.get(m.closed.into)) })
    : t('{modalidade} foi cancelada.', { modalidade: nomeDe(m) })));
  if (!itens.length && !fechadas.length) return null;
  const blocos = [];
  if (itens.length) {
    blocos.push(p(t('Ao encerrar as inscrições, cada modalidade precisa do número mínimo de inscritos:')));
    blocos.push(list(itens));
    blocos.push(p(t('Juntar ou cancelar só é decidido depois que as inscrições se encerram, quando o número de inscritos é conhecido. Quem é juntado a outra modalidade continua inscrito, sem pagar de novo; quem tem a modalidade cancelada é avisado pela plataforma.')));
  }
  if (fechadas.length) blocos.push(list(fechadas));
  return { dados: { dados, fechadas }, blocos };
}

/** As fases de uma modalidade, linha a linha (as mesmas linhas da gestão). */
function fasesDe(m) {
  const fases = normalizePhases(m.stages);
  if (isStageBuilt(fases)) return etapasDe(fases);
  return fases.map((f, i) => {
    const { rows } = describePhaseRules(f, { isFirst: i === 0, isLast: i === fases.length - 1, tiebreakOrder: [] });
    return {
      titulo: fases.length > 1
        ? t('Fase {n}: {tipo}', { n: i + 1, tipo: TOURNAMENT_STAGE_TYPE_LABELS[f.type] || f.type })
        : TOURNAMENT_STAGE_TYPE_LABELS[f.type] || f.type,
      // A ordem de desempate é do torneio: tem seção própria.
      linhas: rows.filter((r) => r.key !== 'desempate' && r.value).map((r) => `${r.label}: ${r.value}`),
    };
  });
}

/** "Fase 2 · Final — Semifinal": a fase (com o nome dado) e a etapa. */
function rotuloDaEtapa(fases, i) {
  const f = fases[i];
  const no = f.phase_no || i + 1;
  const nomeFase = fases.find((x) => (x.phase_no || 0) === no && x.phase_name)?.phase_name;
  const fase = nomeFase ? t('Fase {n} · {nome}', { n: no, nome: nomeFase }) : t('Fase {n}', { n: no });
  return t('{fase} — {etapa}', { fase, etapa: f.name || t(TOURNAMENT_STAGE_TYPE_LABELS[f.type] || f.type) });
}

/**
 * Montagem por etapas (docs/26 §32): cada etapa com o título dela e, no
 * mata-mata, jogo a jogo — de onde vem cada lado, quem entra direto e se as
 * ligações são refeitas no sorteio. O que o organizador montou vira texto.
 */
function etapasDe(fases) {
  const rodadas = new Map(describeKnockoutRounds(fases).map((r) => [r.index, r]));
  return fases.map((f, i) => {
    const titulo = rotuloDaEtapa(fases, i);
    const r = rodadas.get(i);
    if (r) {
      const linhas = [...r.games];
      if (r.direct.length) linhas.push(t('Entram direto nesta etapa: {quem}', { quem: fmtLista(r.direct) }));
      if (r.auto) linhas.push(t('Os confrontos desta etapa são refeitos no sorteio com o número real de grupos, na mesma lógica'));
      return { titulo, linhas };
    }
    // Quem passa para um mata-mata montado à mão está escrito nos jogos dele.
    const fora = fases[i + 1]?.type === KNOCKOUT_ROUND
      ? ['desempate', 'classificados', 'repescagem', 'entrada_direta']
      : ['desempate', 'entrada_direta'];
    const { rows } = describePhaseRules(f, { isFirst: i === 0, isLast: i === fases.length - 1, tiebreakOrder: [] });
    return { titulo, linhas: rows.filter((x) => !fora.includes(x.key) && x.value).map((x) => `${x.label}: ${x.value}`) };
  });
}

function formato({ tournament: tt, modalities }) {
  const ms0 = vivas(modalities);
  if (!ms0.length) return null;
  // Modalidades com as MESMAS fases viram um bloco só ("Masculina A, B e C").
  const grupos = new Map();
  ms0.forEach((m) => {
    if (m.format_rule?.snapshot) return; // o padrão por inscritos é mostrado abaixo
    const fases = fasesDe(m);
    const chave = estavel(fases);
    if (!grupos.has(chave)) grupos.set(chave, { fases, nomes: [] });
    grupos.get(chave).nomes.push(nomeDe(m));
  });
  const blocos = [];
  grupos.forEach(({ fases, nomes }) => {
    blocos.push(p(`${fmtLista(nomes)}:`));
    blocos.push(list(fases.map((f) => (f.linhas.length ? `${f.titulo}. ${f.linhas.join('; ')}.` : `${f.titulo}.`))));
  });
  // O padrão do torneio (docs/26 §21.8): qual é, quem o segue e quem tem
  // formato próprio — a escolha da organização faz parte da regra.
  const cobertura = defaultCoverage(ms0);
  const nomePadrao = tt?.format_default?.pattern_id
    // O padrão escolhido HOJE: uma modalidade sorteada pode seguir um anterior.
    ? ((tt.format_default.origin !== 'platform'
      && normalizePatterns(tt.format_patterns).find((x) => x.id === tt.format_default.pattern_id)?.name)
      || ms0.find((m) => followsTournamentDefault(m) && m.format_rule.pattern_id === tt.format_default.pattern_id)?.format_rule?.name
      || '')
    : '';
  if (nomePadrao) {
    const itens = [t('O formato padrão deste torneio é “{nome}”: a modalidade que o segue não tem formato próprio, e as fases dela saem do número de inscritos.', { nome: nomePadrao })];
    itens.push(cobertura.following.length
      ? t('Seguem o padrão do torneio: {modalidades}.', { modalidades: fmtLista(cobertura.following) })
      : t('Nenhuma modalidade segue o padrão do torneio.'));
    if (cobertura.own.length) itens.push(t('Têm formato específico, definido pela organização: {modalidades}.', { modalidades: fmtLista(cobertura.own) }));
    blocos.unshift(list(itens));
  }
  const padroes = publicPatternsOf(tt, ms0, { includeUsed: true }).filter((x) => x.modalities.length);
  padroes.forEach(({ pattern, modalities: nomes }) => {
    blocos.push(p(t('{modalidades}: o formato depende do número de inscritos ao encerrar as inscrições.', { modalidades: fmtLista(nomes) })));
    blocos.push(table([t('Inscritos'), t('Formato')], (pattern.bands || []).map((b) => [bandLabel(b), describeStages(b.stages, b.from)])));
    // Faixa montada por etapas: jogo a jogo, como na modalidade.
    (pattern.bands || []).filter((b) => isStageBuilt(b.stages)).forEach((b) => {
      blocos.push(p(t('{faixa}, etapa por etapa:', { faixa: bandLabel(b) })));
      blocos.push(list(etapasDe(normalizePhases(b.stages)).map((f) => (f.linhas.length ? `${f.titulo}. ${f.linhas.join('; ')}.` : `${f.titulo}.`))));
    });
  });
  return {
    dados: {
      grupos: [...grupos.keys()],
      padroes: padroes.map((x) => [x.pattern, x.modalities]),
      ...(nomePadrao ? { padrao: [nomePadrao, cobertura.following, cobertura.own] } : {}),
    },
    blocos,
  };
}

function sorteio({ modalities }) {
  const ms0 = vivas(modalities);
  const direta = ms0.some((m) => normalizePhases(m.stages).some((f) => f.direct_entry && f.direct_entry.mode && f.direct_entry.mode !== 'none'));
  const outro = ms0.some((m) => !ehPickleball(m));
  const itens = [
    outro
      ? t('Os cabeças de chave saem do nível dos atletas: no pickleball, DUPR, rating da plataforma ou nível declarado; nos outros esportes, o nível declarado naquele esporte.')
      : t('Os cabeças de chave saem do nível dos atletas na régua da plataforma: DUPR, rating da plataforma ou nível declarado, nessa ordem.'),
    t('O sorteio é feito pela plataforma depois do encerramento das inscrições. Nos grupos, os cabeças ficam um em cada grupo antes do sorteio dos demais.'),
    t('Na chave, cada inscrito entra pela posição do seu número de cabeça; quando o número de inscritos não fecha a chave, quem avança direto (bye) são os cabeças mais bem colocados.'),
  ];
  if (direta) itens.push(t('Algumas fases têm entrada direta: os atletas indicados na seção Formato de disputa pulam as fases anteriores.'));
  // O que é automático e o que é sorteado (docs/26 §32). Sai das fases, que
  // já entram na impressão do Formato: aqui não muda a impressão desta seção.
  const varias = ms0.filter((m) => normalizePhases(m.stages).length > 1);
  if (varias.length) {
    itens.push(t('Quando uma fase termina, a próxima é gerada sozinha pela plataforma com os classificados, na ordem da classificação — sem novo sorteio.'));
    const sorteadas = varias.filter((m) => normalizePhases(m.stages).some((f, i) => i > 0 && nextPhaseNeedsDraw(f)));
    if (sorteadas.length) {
      itens.push(t('Exceção: em {modalidades}, a organização sorteia a fase seguinte, porque o formato dela forma grupos ou duplas novos.', { modalidades: fmtLista(sorteadas.map(nomeDe)) }));
    }
    if (varias.some((m) => isStageBuilt(m.stages))) {
      itens.push(t('No mata-mata montado jogo a jogo, cada jogo nasce sozinho quando os dois lados estão definidos.'));
    }
  }
  return { dados: { direta, outro }, blocos: [list(itens)] };
}

function desempate({ tournament: tt, modalities }) {
  const resumo = tournamentTiebreakSummary(tt, vivas(modalities));
  const descrever = (ordem) => describeTiebreakOrder(ordem).map((c) => (c.help ? `${c.label} — ${c.help}` : c.label));
  const blocos = [p(t('Nas fases com tabela (pontos corridos, grupos, Americano), a classificação segue, nesta ordem:'))];
  if (resumo.uniform) blocos.push(list(descrever(resumo.order)));
  else {
    resumo.variants.forEach((v) => {
      blocos.push(p(`${fmtLista(v.where.map((w) => t('{modalidade} (fase {n})', { modalidade: w.modalityName || t('Modalidade sem nome'), n: w.stageIndex + 1 })))}:`));
      blocos.push(list(descrever(v.order)));
    });
  }
  blocos.push(p(t('Critério que não se aplica (por exemplo, confronto direto entre quem não se enfrentou) é pulado, nunca inventado. No mata-mata, quem vence a partida avança.')));
  if (resumo.hasTeamModality) blocos.push(p(t('Nas modalidades por equipes, a classificação conta os confrontos e, no empate, os games de cada linha.')));
  return { dados: { order: resumo.order, variants: resumo.variants.map((v) => v.order), equipes: resumo.hasTeamModality }, blocos };
}

function horarios({ day }) {
  const itens = [];
  if (day.wo_minutes != null) itens.push(t('O atleta ou a dupla que não estiver pronto na quadra {min} minutos depois de chamado perde por W.O.', { min: day.wo_minutes }));
  itens.push(t('O W.O. dá a vitória ao adversário sem mexer no saldo de pontos de ninguém.'));
  if (day.warmup_minutes != null) itens.push(t('Aquecimento de até {min} minutos na quadra antes da partida.', { min: day.warmup_minutes }));
  if (day.timeouts != null) itens.push(tn(day.timeouts, 'Cada lado tem {n} tempo técnico de 1 minuto por game.', 'Cada lado tem {n} tempos técnicos de 1 minuto por game.', { n: day.timeouts }));
  itens.push(t('Os horários são uma previsão: as partidas são chamadas pela ordem da programação, assim que a quadra fica livre. Fique atento à chamada e à página do torneio.'));
  itens.push(t('O check-in na plataforma é opcional e só avisa a organização de que o atleta chegou.'));
  return { dados: { wo: day.wo_minutes, aq: day.warmup_minutes, tt: day.timeouts }, blocos: [list(itens)] };
}

function excecoes({ modalities }) {
  const itens = [];
  vivas(modalities).forEach((m) => {
    const fases = normalizePhases(m.stages);
    fases.forEach((f, i) => describePhaseExceptions(f, { isLast: i === fases.length - 1 }).forEach((e) => {
      itens.push(`${nomeDe(m)}${fases.length > 1 ? ` (${t('fase {n}', { n: i + 1 })})` : ''} — ${e.title}: ${e.lines.join(' ')}`);
    }));
  });
  if (!itens.length) return null;
  return {
    dados: itens,
    blocos: [p(t('Estas modalidades usam exceções à regra, avisadas também na página, nos jogos e na classificação:')), list(itens)],
  };
}

function ranking({ tournament: tt, modalities }) {
  const ms0 = vivas(modalities);
  const blocos = [];
  if (tt.visibility === TOURNAMENT_VISIBILITY.PRIVATE) {
    blocos.push(p(t('Este torneio é privado: os resultados não contam no ranking nem no rating da plataforma.')));
  } else {
    blocos.push(list([
      t('Cada placar conta no ranking e no rating da plataforma assim que é lançado.'),
      t('A partida com atleta sem conta na plataforma não conta para ninguém dela.'),
      t('Nas modalidades de outros esportes, os resultados contam no ranking daquele esporte.'),
    ].filter((_x, i) => i < 2 || ms0.some((m) => !ehPickleball(m)))));
  }
  const sancao = tt.federation_sanction?.status === 'approved' ? tt.federation_sanction : null;
  const dupr = ms0.filter((m) => m.dupr_submit === true && ehPickleball(m)).map(nomeDe);
  if (sancao) {
    const cat = sancao.tier_name || sancao.tier_code || '';
    blocos.push(p(cat
      ? t('Os resultados valem para o ranking oficial da {federacao}, categoria {categoria}, e são enviados ao DUPR pela federação.', { federacao: sancao.federation_name || '', categoria: cat })
      : t('Os resultados valem para o ranking oficial da {federacao} e são enviados ao DUPR pela federação.', { federacao: sancao.federation_name || '' })));
  } else if (dupr.length) {
    blocos.push(p(t('Os resultados destas modalidades são enviados ao DUPR: {modalidades}.', { modalidades: fmtLista(dupr) })));
  }
  return { dados: { vis: tt.visibility, sancao: sancao && [sancao.federation_name, sancao.tier], dupr }, blocos };
}

function premiacao({ tournament: tt, modalities }) {
  const lista = awardsOf(tt);
  if (!lista.length) return null;
  const nomes = new Map((Array.isArray(modalities) ? modalities : []).map((m) => [m.id, nomeDe(m)]));
  const blocos = [];
  awardsByModality(lista).forEach(({ modality_id: mid, items }) => {
    blocos.push(p(`${mid ? nomes.get(mid) || t('Modalidade') : t('Todo o torneio')}:`));
    blocos.push(list(items.map((a) => {
      const lugar = a.place ? t(AWARD_PLACE_LABELS[a.place] || a.place) : '';
      const oque = [AWARD_KIND_LABELS[a.kind] && t(AWARD_KIND_LABELS[a.kind]), a.name].filter(Boolean).join(' — ');
      const valor = a.prize_cents ? ` (${reais(a.prize_cents)})` : '';
      return lugar ? `${lugar}: ${oque}${valor}` : `${oque}${valor}`;
    })));
  });
  return { dados: lista, blocos };
}

function local({ tournament: tt }) {
  const lugar = resolvedPlace(tt);
  const linha = placeFullLine(lugar);
  if (!linha && !lugar?.instructions && !lugar?.areas?.length) return null;
  const blocos = [];
  if (linha) blocos.push(p(t('Local: {local}.', { local: linha })));
  if (lugar?.instructions) blocos.push(p(lugar.instructions));
  if (lugar?.areas?.length) blocos.push(list(lugar.areas.map((a) => (a.note ? `${a.name} — ${a.note}` : a.name))));
  blocos.push(p(t('A organização distribui as partidas pelas quadras e pode mudar a quadra de uma partida para manter a programação.')));
  return { dados: { linha, i: lugar?.instructions, a: lugar?.areas }, blocos };
}

function conduta({ day }) {
  const itens = [];
  if (day.refereeing && REFEREEING_LABELS[day.refereeing]) itens.push(t(REFEREEING_LABELS[day.refereeing]));
  if (day.ball) itens.push(t('Bola oficial: {bola}.', { bola: day.ball }));
  if (day.dress) itens.push(t('Vestimenta: {regra}.', { regra: day.dress }));
  itens.push(t('Espera-se respeito aos adversários, à arbitragem, à organização e ao público. Conduta antidesportiva pode levar a advertência, perda de ponto, perda da partida ou exclusão do torneio, por decisão da direção.'));
  if (day.protest_minutes != null) itens.push(t('Protestos são feitos à direção do torneio até {min} minutos depois do fim da partida; a decisão da direção é final.', { min: day.protest_minutes }));
  if (day.reschedule === 'never') itens.push(t('As partidas não são remarcadas.'));
  else if (day.reschedule === 'agreement') {
    itens.push(day.reschedule_notice_hours != null
      ? t('Uma partida só é remarcada com o acordo dos dois lados e da organização, pedido com {h} horas de antecedência. Semifinais e finais não são remarcadas.', { h: day.reschedule_notice_hours })
      : t('Uma partida só é remarcada com o acordo dos dois lados e da organização. Semifinais e finais não são remarcadas.'));
  }
  if (day.director) itens.push(t('Direção do torneio: {nome}.', { nome: day.director }));
  if (day.referee_director) itens.push(t('Direção de arbitragem: {nome}.', { nome: day.referee_director }));
  return { dados: { r: day.refereeing, b: day.ball, d: day.dress, pr: day.protest_minutes, re: day.reschedule, h: day.reschedule_notice_hours, di: day.director, rd: day.referee_director }, blocos: [list(itens)] };
}

function imagem() {
  return {
    dados: 1,
    blocos: [list([
      t('Ao se inscrever, o atleta autoriza o uso gratuito da sua imagem e do seu nome em fotos, vídeos e transmissões do torneio, para divulgação do torneio e do esporte.'),
      t('Os nomes dos atletas aparecem nos jogos, na classificação, no telão e na impressão, e podem aparecer na lista de inscritos da página do torneio.'),
      t('Os dados pessoais seguem a Política de Privacidade da PickleRush: o contato do atleta é visto só pela organização.'),
    ])],
  };
}

function antidopagem({ tournament: tt }) {
  if (tt.federation_sanction?.status !== 'approved') return null;
  return {
    dados: 1,
    blocos: [p(t('Como torneio chancelado, valem as regras antidopagem da Autoridade Brasileira de Controle de Dopagem (ABCD) e do Código Mundial Antidopagem (WADA). O atleta pode ser chamado para o controle.'))],
  };
}

function alteracoes({ day }) {
  const itens = [
    t('A organização pode alterar este regulamento. Cada alteração vira uma nova versão, publicada na página do torneio, e os inscritos são avisados pela plataforma.'),
    day.director
      ? t('Os casos omissos são decididos pela direção do torneio ({nome}).', { nome: day.director })
      : t('Os casos omissos são decididos pela direção do torneio.'),
  ];
  return { dados: { d: day.director }, blocos: [list(itens)] };
}

const GERADORES = {
  apresentacao, regras, modalidades, elegibilidade, inscricoes, valores, desistencia, transferencia,
  minimo, formato, sorteio, desempate, horarios, excecoes, ranking, premiacao, local, conduta, imagem,
  antidopagem, alteracoes,
};

/** As regras do dia que valem: o padrão por baixo do que foi gravado. */
export function dayRulesOf(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = { ...DAY_RULES_DEFAULTS };
  Object.keys(DAY_RULES_DEFAULTS).forEach((k) => { if (k in r) out[k] = r[k]; });
  return out;
}

/**
 * O regulamento gerado. `modalities` são as do torneio (as canceladas e as
 * juntadas só aparecem na seção do mínimo). `dayRules` é opcional.
 */
export function buildRegulation({ tournament, modalities = [], dayRules } = {}) {
  const ctx = { tournament: tournament || {}, modalities: Array.isArray(modalities) ? modalities : [], day: dayRulesOf(dayRules) };
  const sections = [];
  REGULATION_SECTIONS.forEach(({ id, title }) => {
    const r = GERADORES[id](ctx);
    if (!r || !r.blocos.length) return;
    sections.push({ id, title: t(title), blocks: r.blocos, fingerprint: fingerprintOf({ id, dados: r.dados }) });
  });
  return { sections };
}

/** O regulamento em texto corrido (para copiar e para o arquivo .txt). */
export function regulationText({ title, sections }) {
  const linhas = [title || '', ''];
  sections.forEach((s, i) => {
    linhas.push(`${i + 1}. ${s.title}`, '');
    s.blocks.forEach((b) => {
      if (b.kind === 'p') linhas.push(b.text);
      else if (b.kind === 'list') b.items.forEach((x) => linhas.push(`• ${x}`));
      else if (b.kind === 'table') [b.head, ...b.rows].forEach((r) => linhas.push(r.join(' | ')));
      linhas.push('');
    });
  });
  return linhas.join('\n').trim();
}

/**
 * O que mudou na configuração desde o regulamento PUBLICADO (docs/26 §28.2):
 * as seções geradas cuja impressão de agora difere da gravada no espelho
 * `tournaments.regulation_public.fingerprints` (`id:impressão`), contando a
 * seção que apareceu ou sumiu. Regulamento próprio (texto/PDF) não tem
 * impressão: devolve `[]`. → ids das seções que mudaram.
 */
export function regulationDrift(published, sections = []) {
  const antes = new Map((Array.isArray(published?.fingerprints) ? published.fingerprints : [])
    .map((x) => String(x).split(':')).filter((p) => p.length === 2));
  if (!antes.size) return [];
  const agora = new Map(sections.map((x) => [x.id, x.fingerprint]));
  return [...new Set([...antes.keys(), ...agora.keys()])].filter((id) => antes.get(id) !== agora.get(id));
}
