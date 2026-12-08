import { test, expect } from '@playwright/test';
import { chamar, criarConta, gravar } from './emulador.js';

/**
 * ⭐ Quem chega por um LINK DE CONVITE e ainda não tem conta: abre o link,
 * cria a conta, aceita os documentos, completa o cadastro e volta ao convite
 * para fazer o que foi chamado a fazer — no build deste código, com Auth,
 * Firestore e as funções nos emuladores (`npm run e2e`).
 *
 * 🐞 Era o relato "muitas pessoas não conseguem entrar, principalmente por um
 * link de convite": sem conta, o convite do evento ficava carregando para
 * sempre, e o login jogava fora o destino (a pessoa entrava e caía no início).
 */
test.use({ locale: 'pt-BR' });

const amanha = () => {
  const d = new Date(Date.now() + 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const unico = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

async function semear(caminho, dados, opcoes) {
  const r = await gravar(caminho, dados, opcoes);
  expect(r.ok, `semear ${caminho}`).toBe(true);
}

/** Quem organiza: conta com o cadastro completo (o nome aparece no convite). */
async function organizador() {
  const org = await criarConta('org');
  await semear(`users/${org.uid}`, {
    uid: org.uid, email: org.email, role: 'user', platform_name: 'Olga Organizadora', full_name: 'Olga Organizadora',
  });
  return org;
}

const ligarConvitePorLink = () => semear(
  'platform_settings/global',
  { feature_flags: { event_invite_links: true } },
  { campos: ['feature_flags.event_invite_links'] },
);

/**
 * Cria a conta pela tela de login (aonde o convite levou), aceita os
 * documentos e completa o cadastro inteiro, como uma pessoa nova faria.
 * Termina de volta em `voltaPara` (o convite), com o cadastro fechado.
 */
async function criarContaPeloConvite(page, voltaPara) {
  await expect(page).toHaveURL(/\/login\?next=/);
  await expect(page.getByText('você volta direto para a página que abriu', { exact: false })).toBeVisible();
  // O convite do evento já abre no cadastro (`modo=criar`); o do clube, no "Entrar".
  if (!/modo=criar/.test(page.url())) await page.getByRole('button', { name: 'Criar conta' }).click();
  const email = `novo.${unico()}@teste.dev`;
  await page.getByPlaceholder('Seu nome').fill('Nina Nova');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill('senha-de-teste-123');
  await page.locator('button[type="submit"]').click();

  // De volta ao convite, com o aviso dos documentos por cima.
  await expect(page).toHaveURL(voltaPara);
  const aviso = page.getByRole('dialog', { name: 'Antes de continuar' });
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(aviso).toBeHidden();

  // O cadastro (obrigatório), por cima do convite.
  const cadastro = page.getByRole('dialog', { name: 'Bem-vindo(a) à PickleRush!' });
  await expect(cadastro).toBeVisible();
  await cadastro.locator('#onb_name').fill('Nina Nova');
  await cadastro.locator('#onb_birth').fill('1992-03-04');
  await cadastro.locator('#onb_phone').fill('(51) 98888-7777');
  await cadastro.locator('#onb_gender').selectOption('female');
  await cadastro.locator('#onb_city').fill('Porto Alegre');
  await cadastro.locator('#onb_uf').selectOption('RS');
  await cadastro.getByRole('button', { name: 'Continuar', exact: true }).click();

  const jogo = page.getByRole('dialog', { name: 'Suas preferências de jogo' });
  await jogo.locator('#onb_exp').selectOption({ index: 1 });
  await jogo.getByRole('button', { name: 'Esquerda' }).click();
  await jogo.getByRole('group', { name: 'Categoria em que você joga' }).getByRole('button').first().click();
  await jogo.getByRole('button', { name: 'Continuar', exact: true }).click();

  const interesses = page.getByRole('dialog', { name: 'O que você quer fazer por aqui?' });
  await interesses.locator('button[aria-pressed]').first().click();
  await interesses.getByRole('button', { name: 'Continuar', exact: true }).click();

  const nivel = page.getByRole('dialog', { name: 'Qual é o seu nível de jogo?' });
  await nivel.locator('#onb_level').selectOption({ index: 1 });
  await nivel.getByRole('button', { name: 'Salvar e concluir' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Continua no convite: o cadastro não leva a pessoa para outro lugar.
  await expect(page).toHaveURL(voltaPara);
  return email;
}

/** Nenhuma tela de erro (a da rota e a do app inteiro). */
async function semErro(page) {
  await expect(page.locator('[role="alert"]').filter({ hasText: /Tentar de novo|Recarregar/ })).toHaveCount(0);
  await expect(page.getByText(/Algo deu errado|Não conseguimos abrir/i)).toHaveCount(0);
}

test.describe('@emuladores convite por link, sem conta', () => {
  test.setTimeout(120_000); // a primeira chamada acorda o processo das funções

  test('⭐ dia de jogo: abre o link, cria a conta, completa o cadastro e entra para jogar', async ({ page }) => {
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));
    await ligarConvitePorLink();
    const org = await organizador();
    const gd = `gd_${unico()}`;
    await semear(`game_days/${gd}`, {
      title: `Racha de quinta ${gd}`, created_by: org.uid, date: amanha(), time: '19:00', location: 'Quadra do Parque',
      format: 'play', visibility: 'private', member_uids: [org.uid], admin_uids: [], invited_uids: [], archived: false,
      play_courts: 1, manage_mode: 'participants', created_at: new Date(),
    });
    const { link } = await chamar('eventInvite', { action: 'link_create', kind: 'game_day', id: gd, days: 7 }, org.token);
    const convite = `/convite/evento/${link.token}`;

    // Sem conta: o convite abre (não fica carregando) e diz quem convidou.
    await page.goto(convite);
    await expect(page.getByText(`Racha de quinta ${gd}`)).toBeVisible();
    await expect(page.getByText('Olga Organizadora convidou você para')).toBeVisible();
    // O horário de Brasília, seja qual for o fuso do aparelho (o do teste é UTC).
    await expect(page.getByText(/19:00/)).toBeVisible();
    await page.getByRole('link', { name: 'Criar conta', exact: true }).click();

    await criarContaPeloConvite(page, new RegExp(`${convite}$`));

    // De volta ao convite, com a conta nova: entra para jogar.
    await page.getByRole('button', { name: 'Vou jogar' }).click();
    await expect(page.getByText('Você está no dia de jogo.', { exact: false })).toBeVisible();
    await page.getByRole('link', { name: 'Abrir o dia de jogo' }).click();
    await expect(page).toHaveURL(new RegExp(`/dia-de-jogo/${gd}$`));
    await expect(page.locator('main h1').first()).toBeVisible();
    await semErro(page);
    expect(errosDaPagina).toEqual([]);
  });

  test('⭐ evento de clube: abre o link, cria a conta, completa o cadastro e confirma presença', async ({ page }) => {
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));
    await ligarConvitePorLink();
    const org = await organizador();
    const club = `cl_${unico()}`;
    const ev = `ev_${unico()}`;
    await semear(`clubs/${club}`, { name: `Clube ${club}`, created_by: org.uid, member_count: 1, created_at: new Date() });
    await semear(`club_members/${club}_${org.uid}`, { club_id: club, user_id: org.uid, role: 'admin', name: 'Olga Organizadora' });
    await semear(`club_events/${ev}`, {
      club_id: club, title: `Confraternização ${ev}`, type: 'social', visibility: 'private', location: 'Sede',
      created_by: org.uid, created_at: new Date(),
    });
    await semear(`club_events/${ev}/dates/d1`, { event_id: ev, club_id: club, date_time: `${amanha()}T19:00`, location: 'Sede' });
    const { link } = await chamar('eventInvite', { action: 'link_create', kind: 'club_event', id: ev, days: 7 }, org.token);
    const convite = `/convite/evento/${link.token}`;

    await page.goto(convite);
    await expect(page.getByText(`Confraternização ${ev}`)).toBeVisible();
    await page.getByRole('link', { name: 'Criar conta', exact: true }).click();

    await criarContaPeloConvite(page, new RegExp(`${convite}$`));

    // Evento privado: o link dá a passagem e a pessoa responde.
    await page.getByRole('button', { name: 'Vou', exact: true }).click();
    await expect(page.getByText('Presença confirmada.').first()).toBeVisible();
    await page.getByRole('link', { name: 'Abrir o evento' }).click();
    await expect(page).toHaveURL(new RegExp(`/clubes/${club}/eventos/${ev}`));
    await expect(page.getByText(`Confraternização ${ev}`).first()).toBeVisible();
    await semErro(page);
    expect(errosDaPagina).toEqual([]);
  });

  test('⭐ clube (link com código): o login volta ao clube com o código, e a pessoa entra', async ({ page }) => {
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));
    const org = await organizador();
    const club = `cl_${unico()}`;
    const codigo = `E2E${unico().slice(-6).toUpperCase()}`.replace(/[^A-Z0-9]/g, '').slice(0, 12);
    await semear(`clubs/${club}`, { name: `Clube ${club}`, created_by: org.uid, member_count: 1, created_at: new Date() });
    await semear(`club_members/${club}_${org.uid}`, { club_id: club, user_id: org.uid, role: 'admin', name: 'Olga Organizadora' });
    await semear(`club_invite_codes/${codigo}`, { code: codigo, club_id: club });

    const destino = `/clubes/${club}?invite=${codigo}`;
    await page.goto(destino);
    await criarContaPeloConvite(page, new RegExp(`/clubes/${club}\\?invite=${codigo}$`));

    await expect(page.getByPlaceholder('TENHO UM CÓDIGO')).toHaveValue(codigo);
    await page.getByRole('button', { name: 'Entrar com código' }).click();
    await expect(page.getByText('Você entrou no clube!')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Entrar com código' })).toHaveCount(0);
    await semErro(page);
    expect(errosDaPagina).toEqual([]);
  });
});

