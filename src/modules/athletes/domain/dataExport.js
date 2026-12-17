/**
 * Domínio puro de exportação de dados pessoais (LGPD) — flag settings_page.
 *
 * Monta um objeto serializável com os dados do usuário (perfil, inscrições,
 * reservas, aulas, metas e o Centro de Treino) para download em JSON. Sem
 * I/O — a coleta é feita fora (`collectTrainingExport` e a página).
 *
 * Falha não é vazio: o que não deu para ler entra em `incomplete`, e quem
 * baixa o arquivo sabe o que ficou de fora — em vez de concluir que não tem.
 */

/** Firestore Timestamp → ISO, em qualquer profundidade (listas e mapas). */
function limpo(v) {
  if (!v || typeof v !== 'object') return v;
  if (typeof v.toDate === 'function') return v.toDate().toISOString();
  if (Array.isArray(v)) return v.map(limpo);
  const out = {};
  Object.keys(v).forEach((k) => { out[k] = limpo(v[k]); });
  return out;
}

/** Remove campos internos/pesados e mantém um snapshot limpo. */
function pick(obj, drop = []) {
  if (!obj || typeof obj !== 'object') return obj;
  const out = {};
  Object.keys(obj).forEach((k) => {
    if (!drop.includes(k)) out[k] = limpo(obj[k]);
  });
  return out;
}

const lista = (xs) => (Array.isArray(xs) ? xs : []).map((x) => pick(x));

/**
 * O bloco do Centro de Treino. `training` vem de `collectTrainingExport`:
 * cada lista é só o que a regra deixa a pessoa ler (os itens que ela criou,
 * o diário com os comentários, os envios dos dois lados, as dúvidas com as
 * mensagens, as denúncias que ela fez) e os CAMINHOS da mídia que ela enviou
 * — o arquivo em si fica no Storage; o caminho é o que permite pedi-lo.
 */
function trainingBlock(t = {}) {
  const shares = t.shares || {};
  const bloco = {
    items: lista(t.items),
    sessions: lista(t.sessions),
    plans: lista(t.plans),
    meta: t.meta ? pick(t.meta) : null,
    shares: { sent: lista(shares.sent), received: lista(shares.received) },
    questions: lista(t.questions),
    reports: lista(t.reports),
    media_paths: (Array.isArray(t.media_paths) ? t.media_paths : []).filter((p) => typeof p === 'string'),
    // Dito no arquivo, para ninguém concluir que ele está completo.
    not_included: ['Os comentários que você fez, como professor, no diário dos seus alunos (ficam no diário de cada aluno).'],
  };
  bloco.counts = {
    items: bloco.items.length,
    sessions: bloco.sessions.length,
    plans: bloco.plans.length,
    shares_sent: bloco.shares.sent.length,
    shares_received: bloco.shares.received.length,
    questions: bloco.questions.length,
    reports: bloco.reports.length,
    media: bloco.media_paths.length,
  };
  return bloco;
}

/** O bloco do Mercado (`collectMarketExport`): compras, ofertas, perguntas, avaliações, favoritos e o que vende. */
function marketBlock(m = {}) {
  const bloco = {
    orders: lista(m.orders),
    offers: lista(m.offers),
    questions: lista(m.questions),
    reviews: lista(m.reviews),
    favorites: lista(m.favorites),
    saved_searches: lista(m.saved_searches),
    cart: m.cart ? limpo(m.cart) : null,
    selling: (Array.isArray(m.selling) ? m.selling : []).map((s) => limpo(s)),
    media_paths: (Array.isArray(m.media_paths) ? m.media_paths : []).filter((p) => typeof p === 'string'),
    not_included: ['O que você vende pelas arenas que gere (fica com a arena).'],
  };
  bloco.counts = {
    orders: bloco.orders.length,
    offers: bloco.offers.length,
    questions: bloco.questions.length,
    reviews: bloco.reviews.length,
    favorites: bloco.favorites.length,
    selling_as: bloco.selling.length,
    media: bloco.media_paths.length,
  };
  return bloco;
}

/** O bloco das federações (`collectFederationExport`): filiações, cobranças, papéis e federações que pediu para abrir. */
function federationsBlock(f = {}) {
  const bloco = {
    memberships: lista(f.memberships),
    charges: lista(f.charges),
    staff_roles: lista(f.staff_roles),
    federations_created: lista(f.federations_created),
    not_included: ['Os planos e a equipe das federações (são da federação).'],
  };
  bloco.counts = {
    memberships: bloco.memberships.length,
    charges: bloco.charges.length,
    staff_roles: bloco.staff_roles.length,
    federations_created: bloco.federations_created.length,
  };
  return bloco;
}

/**
 * O bloco dos clubes-associação (`collectClubExport`, que vem do servidor): por clube, a filiação, as
 * cobranças, o cargo, as sanções, as manifestações identificadas, a proteção de menores, as convocações,
 * o colégio eleitoral (se votou — nunca em quem), as chapas e os apoios.
 */
function clubsBlock(c = {}) {
  const clubs = (Array.isArray(c.clubs) ? c.clubs : []).map((x) => limpo(x));
  return {
    clubs,
    not_included: [
      'Os planos, as contas, a equipe e os atos do clube (são do clube).',
      'A nota interna da secretaria, o código da carteirinha e o recibo da votação.',
      'O seu voto: ele é secreto e nunca foi ligado a você.',
    ],
    counts: { clubs: clubs.length },
  };
}

/**
 * O bloco da Carreira (`collectCareerExport`): os torneios de fora, os pedidos de
 * confirmação da dupla (os que fez e os que recebeu, com a visão), as denúncias que
 * a pessoa FEZ, os convites à dupla sem conta, a vitrine pública, as posições
 * anotadas e os caminhos das fotos (`carreira/{uid}/`).
 */
function careerBlock(c = {}) {
  const bloco = {
    events: lista(c.events),
    partners: lista(c.partners),
    partner_reports: lista(c.partnerReports),
    partner_invites: lista(c.partnerInvites),
    public: lista(c.public),
    ranks: lista(c.ranks),
    photos: (Array.isArray(c.photos) ? c.photos : []).map(String),
    not_included: [
      'Denúncias feitas sobre você: o motivo, a nota e quem denunciou ficam só com a moderação.',
      'O balanço de cada torneio fica no bloco do Centro de Treino.',
    ],
  };
  bloco.counts = {
    events: bloco.events.length,
    partners: bloco.partners.length,
    partner_reports: bloco.partner_reports.length,
    partner_invites: bloco.partner_invites.length,
    public: bloco.public.length,
    ranks: bloco.ranks.length,
    photos: bloco.photos.length,
  };
  return bloco;
}

/**
 * Monta o pacote de exportação.
 * @param {{ uid, profile, registrations, bookings, lessons, goals?, training?, market?, federations?, clubAssociations?, incomplete? }} input
 *   `goals` e `training` só entram quando foram coletados; `incomplete` lista,
 *   em pt-BR, as partes que falharam na leitura.
 * @returns {object}
 */
export function buildDataExport({
  uid, profile, registrations = [], bookings = [], lessons = [], goals, training, market, federations, clubAssociations, messages, career, leagues, gamification, eventWall, eventFinance, personEvents, incomplete = [],
} = {}) {
  const out = {
    schema: 'picklerush.data-export.v1',
    exported_at: new Date().toISOString(),
    user_id: uid || null,
    profile: pick(profile || {}, ['id']),
    registrations: (registrations || []).map((r) => pick(r)),
    bookings: (bookings || []).map((b) => pick(b)),
    lessons: (lessons || []).map((l) => pick(l)),
    counts: {
      registrations: (registrations || []).length,
      bookings: (bookings || []).length,
      lessons: (lessons || []).length,
    },
    incomplete: [...new Set((incomplete || []).filter(Boolean))],
  };
  if (goals !== undefined) out.goals = lista(goals);
  if (training !== undefined) out.training = trainingBlock(training || {});
  if (market !== undefined) out.market = marketBlock(market || {});
  if (federations !== undefined) out.federations = federationsBlock(federations || {});
  if (clubAssociations !== undefined) out.club_associations = clubsBlock(clubAssociations || {});
  // E-mails, WhatsApp e SMS que a plataforma mandou (90 dias; endereço mascarado).
  if (messages !== undefined) out.messages = lista(messages);
  // Gamificação (`collectGamificationExport`): XP, missões, conquistas, kudos,
  // cartas, avaliações que fez, reputação, desafios, duelos e recompensas.
  if (gamification !== undefined) {
    out.gamification = {
      ...limpo(gamification || {}),
      not_included: [
        'Os sinais de integridade, a fotografia do antifarm e a decisão de moderação (são do admin e do servidor).',
        'Quem avaliou você: só o agregado (a reputação) é seu; a avaliação é de quem a escreveu.',
        'O autor de uma carta anônima que você recebeu.',
      ],
    };
  }
  // Carreira (`collectCareerExport`): cada lista é só o que a regra deixa a pessoa ler.
  if (career !== undefined) out.career = careerBlock(career || {});
  // Ligas (`collectLeagueExport`): cada liga por onde passou e as suas inscrições.
  if (leagues !== undefined) out.leagues = limpo(lista(leagues));
  // Murais de evento (`collectEventWallExport`, docs/59): o que a pessoa publicou e comentou.
  if (eventWall !== undefined) out.event_wall = limpo(eventWall || {});
  // Pagamentos de evento (`collectEventFinanceExport`, docs/59 §6): as participações que a pessoa paga.
  if (eventFinance !== undefined) out.event_finance = limpo(lista(eventFinance));
  // Eventos de pessoa (`collectPersonEventsExport`, docs/65 §2): os que organiza e os que respondeu.
  if (personEvents !== undefined) out.person_events = limpo(personEvents || {});
  return out;
}

/** Nome do arquivo de exportação. */
export function dataExportFilename(name) {
  const base = String(name || 'meus-dados')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase()
    .slice(0, 40) || 'meus-dados';
  const stamp = new Date().toISOString().slice(0, 10);
  return `picklerush-${base}-${stamp}.json`;
}
