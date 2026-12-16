import { test, expect } from '@playwright/test';
import { criarConta, gravar, ler } from './emulador.js';

/**
 * ⭐ Multi esportes, etapa 1 (docs/62), num navegador de verdade e com as
 * regras do banco valendo: quem gere a arena marca o esporte de uma quadra, a
 * cópia chega ao documento da arena, a lista de arenas filtra por esporte — e,
 * com a flag desligada de novo, o que foi marcado continua aparecendo, só o
 * filtro some.
 */
async function semear(caminho, dados, opcoes) {
  const r = await gravar(caminho, dados, opcoes);
  expect(r.ok, `semear ${caminho}`).toBe(true);
}

// Os dois projetos (computador e celular) rodam ao mesmo tempo sobre o MESMO
// documento de flags: cada um liga e desliga um esporte só seu, senão um
// desligava a flag no meio do teste do outro.
const esporteDoTeste = (isMobile) => (isMobile
  ? { id: 'squash', nome: 'Squash' }
  : { id: 'padel', nome: 'Padel' });

const flagDoEsporte = (id, ligada) => semear(
  'platform_settings/global',
  { feature_flags: { [`sport_${id}`]: ligada } },
  { campos: [`feature_flags.sport_${id}`] },
);

test.afterAll(async ({}, info) => { // eslint-disable-line no-empty-pattern
  await flagDoEsporte(esporteDoTeste(info.project.name !== 'chromium').id, false);
});

/** Cadastro completo, para a conta entrar direto no aplicativo. */
const perfil = (conta, nome, extra = {}) => semear(`users/${conta.uid}`, {
  uid: conta.uid,
  email: conta.email,
  role: 'user',
  platform_name: nome,
  full_name: nome,
  birth_date: '1990-05-10',
  phone: '(51) 99999-9999',
  pickleball_experience: '1_2_anos',
  gender: 'female',
  competition_gender: 'female',
  leveling_level: 'beginner',
  city: 'Porto Alegre',
  state: 'RS',
  court_side: 'left',
  interests: ['play_tournaments'],
  onboarding_completed_at: new Date(),
  ...extra,
});

async function entrar(page, conta) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(conta.email);
  await page.locator('input[type="password"]').fill(conta.senha);
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/);
  const aviso = page.getByRole('dialog', { name: 'Antes de continuar' });
  await aviso.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(aviso).toBeHidden();
}

test('@emuladores esportes: o gestor marca o esporte da quadra e a arena entra no filtro', async ({ page, isMobile }) => {
  const esp = esporteDoTeste(isMobile);
  const gestor = await criarConta('gestor');
  const arena = `arena-esp-${Date.now()}`;
  const nome = `Arena dos Esportes ${arena.slice(-6)}`;
  await perfil(gestor, 'Gestora de Teste');
  await semear(`arenas/${arena}`, { name: nome, owner_id: gestor.uid, city: 'Porto Alegre', state: 'RS', active: true });
  await semear(`arena_managers/${arena}_${gestor.uid}`, { arena_id: arena, user_id: gestor.uid, role: 'owner' });
  await semear(`arena_courts/${arena}-q1`, { arena_id: arena, name: 'Quadra 1', court_type: 'indoor', is_active: true, sort_order: 1 });
  await flagDoEsporte(esp.id, true);

  await entrar(page, gestor);

  // O gestor marca o esporte na quadra.
  await page.goto(`/arenas/${arena}/gerir?aba=quadras`);
  await page.getByRole('button', { name: 'Editar quadra' }).click();
  const esportes = page.getByRole('group', { name: 'Esportes desta quadra' });
  await expect(esportes.getByRole('button', { name: 'Pickleball' })).toHaveAttribute('aria-pressed', 'true');
  await esportes.getByRole('button', { name: esp.nome }).click();
  await page.getByRole('button', { name: 'Salvar alterações' }).click();

  // A cópia na arena é gravada pela conta do gestor, com as regras valendo.
  await expect.poll(async () => JSON.stringify((await ler(`arenas/${arena}`)).sports || null)).toContain(esp.id);
  expect(JSON.stringify((await ler(`arena_courts/${arena}-q1`)).sports)).toContain('pickleball');

  // A lista de arenas filtra por esporte.
  await page.goto('/arenas');
  const filtro = page.getByRole('group', { name: 'Filtrar por esporte' });
  await filtro.getByRole('button', { name: esp.nome }).click();
  const cartao = page.locator('main').getByRole('link', { name: new RegExp(`${nome}.*${esp.nome}`) });
  await expect(cartao).toBeVisible();

  // Flag desligada: o esporte sai do filtro, o que foi marcado continua aparecendo.
  await flagDoEsporte(esp.id, false);
  await page.goto('/arenas');
  await expect(cartao).toBeVisible();
  await expect(page.getByRole('group', { name: 'Filtrar por esporte' }).getByRole('button', { name: esp.nome })).toHaveCount(0);
  await page.goto(`/arenas/${arena}`);
  await expect(page.getByText(esp.nome).first()).toBeVisible();
});

/**
 * ⭐ Etapa 2: numa arena com quadra de pickleball e quadra de padel, o atleta
 * escolhe o esporte, pede o horário e a reserva guarda o esporte — gravada
 * pela conta dele, com as regras valendo — e aparece em "Minhas reservas".
 * O teste não mexe na flag do padel: o que a reserva oferece vem das quadras.
 */
test('@emuladores esportes: o atleta reserva escolhendo o esporte e ele aparece em Minhas reservas', async ({ page }) => {
  const dono = await criarConta('dono');
  const atleta = await criarConta('atleta');
  const arena = `arena-res-${Date.now()}`;
  await perfil(atleta, 'Atleta de Teste');
  await semear(`arenas/${arena}`, { name: 'Arena de Dois Esportes', owner_id: dono.uid, city: 'Porto Alegre', state: 'RS', active: true });
  await semear(`arena_managers/${arena}_${dono.uid}`, { arena_id: arena, user_id: dono.uid, role: 'owner' });
  await semear(`arena_courts/${arena}-q1`, { arena_id: arena, name: 'Quadra 1', court_type: 'indoor', is_active: true, sort_order: 1 });
  await semear(`arena_courts/${arena}-q2`, { arena_id: arena, name: 'Quadra de padel', court_type: 'indoor', is_active: true, sort_order: 2, sports: ['padel'] });
  await semear(`arena_court_schedules/${arena}-h1`, {
    arena_id: arena, weekdays: [0, 1, 2, 3, 4, 5, 6], start_time: '08:00', end_time: '22:00', is_active: true,
  });
  // Dia 1º do mês que vem: tem horário pela frente seja qual for o dia de hoje.
  // Nele a quadra de padel já está reservada às 10h por OUTRA pessoa.
  const hoje = new Date();
  const mesQueVem = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
  const dia1 = `${mesQueVem.getFullYear()}-${String(mesQueVem.getMonth() + 1).padStart(2, '0')}-01`;
  await semear(`arena_bookings/${arena}-b1`, {
    arena_id: arena, athlete_id: dono.uid, athlete_name: 'Pessoa Reservada', court_id: `${arena}-q2`,
    kind: 'single', status: 'confirmed', slots: [{ date: dia1, start: '10:00', end: '11:00' }],
  });

  await entrar(page, atleta);
  await page.goto(`/arenas/${arena}`);
  const esporte = page.getByRole('group', { name: 'Esporte da reserva' });
  await esporte.getByRole('button', { name: 'Padel' }).click();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await page.getByRole('button', { name: /com quadra livre/ }).first().click();
  // ⭐ O atleta (que não gere a arena) VÊ o horário tomado — sem o nome de quem
  // reservou — e pede o seguinte. Antes a ocupação nem carregava para ele.
  const tomado = page.locator('button[title^="10:00"]');
  await expect(tomado).toBeDisabled();
  await expect(tomado).toHaveAttribute('title', /outro atleta/);
  await page.locator('button[title^="11:00"]').click();
  await page.getByRole('button', { name: 'Continuar' }).click();
  const pedido = page.getByRole('dialog', { name: 'Confirmar reserva' });
  await expect(pedido.getByText('Padel')).toBeVisible();
  await pedido.getByRole('button', { name: 'Solicitar reserva' }).click();
  await expect(pedido).toBeHidden();

  await page.goto('/minhas-reservas');
  const reserva = page.locator('main').getByText('Arena de Dois Esportes').first();
  await expect(reserva).toBeVisible();
  await expect(page.locator('main').getByText('Padel').first()).toBeVisible();
});

/**
 * ⭐ Etapa 3 (docs/62 §5B): a pessoa diz o nível que tem no esporte dela, pela
 * conta dela e com as regras valendo, e o perfil público mostra. O teste não
 * mexe em flag: o esporte que a pessoa JÁ tem gravado aparece para ela mesmo
 * com a flag desligada.
 */
test('@emuladores esportes: o atleta muda o nível do seu esporte no perfil e o perfil público mostra', async ({ page, isMobile }) => {
  const atleta = await criarConta('atleta');
  await perfil(atleta, 'Atleta de Dois Esportes', { sports: ['pickleball', 'tennis'], sport_levels: { tennis: 'c3' } });

  await entrar(page, atleta);
  await page.goto('/perfil/editar');
  const nivel = page.locator('#perfil-esporte-tennis');
  await expect(nivel).toHaveValue('c3');
  await nivel.selectOption('c2');
  await page.getByRole('button', { name: 'Salvar esportes' }).click();
  await expect(page.getByText('Esportes salvos.')).toBeVisible();

  // Quem joga mais de um esporte tem o seletor do esporte ativo no topo
  // (no celular ele mora na gaveta do menu).
  if (!isMobile) await expect(page.getByRole('combobox', { name: 'Esporte ativo' })).toBeVisible();

  await page.goto(`/atleta/${atleta.uid}`);
  await expect(page.locator('main').getByText('Tênis · 2ª classe').first()).toBeVisible();
});

/**
 * ⭐ Etapa 7 (docs/62 §5M): o ranking de um esporte que não é pickleball
 * aparece na tela de Ranking pelo "Esporte do ranking", lido por uma conta que
 * não é admin, com as regras valendo (a linha é gravada só pelo servidor; aqui
 * ela é semeada como o servidor a gravaria).
 */
test('@emuladores esportes: o ranking do esporte mostra quem jogou nele', async ({ page, isMobile }) => {
  const esp = esporteDoTeste(isMobile);
  const atleta = await criarConta('atleta');
  const nome = `Atleta do Ranking ${Date.now().toString().slice(-6)}`;
  await perfil(atleta, nome, { sports: ['pickleball', esp.id], sport_levels: { [esp.id]: 'c3' } });
  await semear(`sport_rankings/${esp.id}_${atleta.uid}`, {
    sport: esp.id, uid: atleta.uid, platform_name: nome, rating: 1532, peak_rating: 1532,
    games: 4, wins: 3, losses: 1, points_for: 40, points_against: 30, points_balance: 10, position: 1,
  });
  await flagDoEsporte(esp.id, true);

  await entrar(page, atleta);
  await page.goto('/ranking');
  await page.getByRole('group', { name: 'Esporte do ranking' }).getByRole('button', { name: esp.nome }).click();
  await expect(page.locator('main').getByText(nome).first()).toBeVisible();
});

/**
 * ⭐ Etapa 4 (docs/62 §5C): o dia de jogo diz o esporte e quem o criou troca
 * nas configurações, pela conta dele e com as regras valendo. Voltar ao
 * pickleball APAGA o campo (pickleball nunca é gravado). O teste não mexe em
 * flag: o esporte que o dia já tem entra no seletor mesmo com a flag desligada.
 */
test('@emuladores esportes: o dia de jogo mostra o esporte e quem criou troca nas configurações', async ({ page }) => {
  const atleta = await criarConta('atleta');
  await perfil(atleta, 'Atleta do Dia de Jogo');
  const gd = `gd-esp-${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  const amanha = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
  await semear(`game_days/${gd}`, {
    title: `Tênis de sábado ${gd.slice(-6)}`, created_by: atleta.uid, date: amanha, time: '19:00', location: 'Quadra do Parque',
    format: 'americano', visibility: 'private', member_uids: [atleta.uid], admin_uids: [], invited_uids: [], archived: false,
    play_courts: 1, manage_mode: 'participants', created_at: new Date(), sport: 'tennis',
  });

  await entrar(page, atleta);
  await page.goto(`/dia-de-jogo/${gd}`);
  await expect(page.locator('main').getByText('Tênis', { exact: true }).first()).toBeVisible();

  await page.getByRole('button', { name: /Configurações do dia de jogo/ }).click();
  const esporte = page.locator(`#gds-esp-${gd}`);
  await expect(esporte).toHaveValue('tennis');
  await esporte.selectOption('pickleball');
  await expect(page.getByText('Esporte atualizado.')).toBeVisible();
  await expect.poll(async () => (await ler(`game_days/${gd}`)).sport ?? null).toBeNull();
});
