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

const flagDoPadel = (ligada) => semear(
  'platform_settings/global',
  { feature_flags: { sport_padel: ligada } },
  { campos: ['feature_flags.sport_padel'] },
);

test.afterAll(async () => { await flagDoPadel(false); });

test('@emuladores esportes: o gestor marca o esporte da quadra e a arena entra no filtro', async ({ page }) => {
  const gestor = await criarConta('gestor');
  const arena = `arena-esp-${Date.now()}`;
  const nome = `Arena dos Esportes ${arena.slice(-6)}`;
  await semear(`users/${gestor.uid}`, {
    uid: gestor.uid,
    email: gestor.email,
    role: 'user',
    platform_name: 'Gestora de Teste',
    full_name: 'Gestora de Teste',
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
  });
  await semear(`arenas/${arena}`, { name: nome, owner_id: gestor.uid, city: 'Porto Alegre', state: 'RS', active: true });
  await semear(`arena_managers/${arena}_${gestor.uid}`, { arena_id: arena, user_id: gestor.uid, role: 'owner' });
  await semear(`arena_courts/${arena}-q1`, { arena_id: arena, name: 'Quadra 1', court_type: 'indoor', is_active: true, sort_order: 1 });
  await flagDoPadel(true);

  await page.goto('/login');
  await page.locator('input[type="email"]').fill(gestor.email);
  await page.locator('input[type="password"]').fill(gestor.senha);
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/);
  const aviso = page.getByRole('dialog', { name: 'Antes de continuar' });
  await aviso.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(aviso).toBeHidden();

  // O gestor marca o padel na quadra.
  await page.goto(`/arenas/${arena}/gerir?aba=quadras`);
  await page.getByRole('button', { name: 'Editar quadra' }).click();
  const esportes = page.getByRole('group', { name: 'Esportes desta quadra' });
  await expect(esportes.getByRole('button', { name: 'Pickleball' })).toHaveAttribute('aria-pressed', 'true');
  await esportes.getByRole('button', { name: 'Padel' }).click();
  await page.getByRole('button', { name: 'Salvar alterações' }).click();

  // A cópia na arena é gravada pela conta do gestor, com as regras valendo.
  await expect.poll(async () => JSON.stringify((await ler(`arenas/${arena}`)).sports || null)).toContain('padel');
  expect(JSON.stringify((await ler(`arena_courts/${arena}-q1`)).sports)).toContain('pickleball');

  // A lista de arenas filtra por esporte.
  await page.goto('/arenas');
  const filtro = page.getByRole('group', { name: 'Filtrar por esporte' });
  await filtro.getByRole('button', { name: 'Padel' }).click();
  const cartao = page.locator('main').getByRole('link', { name: new RegExp(`${nome}.*Padel`) });
  await expect(cartao).toBeVisible();

  // Flag desligada: o filtro some, o que foi marcado continua aparecendo.
  await flagDoPadel(false);
  await page.goto('/arenas');
  await expect(cartao).toBeVisible();
  await expect(page.getByRole('group', { name: 'Filtrar por esporte' })).toHaveCount(0);
  await page.goto(`/arenas/${arena}`);
  await expect(page.getByText('Padel').first()).toBeVisible();
});
