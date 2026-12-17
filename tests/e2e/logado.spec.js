import { test, expect } from '@playwright/test';
import { deflateSync } from 'node:zlib';
import { PROJETO, AUTH, FIRESTORE, campo } from './emulador.js';

/**
 * ⭐ A pessoa entra e as telas principais abrem — no build deste código, com
 * Auth e Firestore nos emuladores (`npm run e2e`). Pega o que os testes de
 * unidade não veem: tela que quebra ao montar de verdade, rota que leva ao
 * nada, regra do banco que recusa a leitura de quem acabou de entrar.
 */

/**
 * Conta nova no emulador, com o cadastro completo (o assistente não abre).
 * `incompleto`: sem o lado da quadra, para o assistente de cadastro abrir.
 */
async function criarAtleta({ incompleto = false } = {}) {
  const email = `atleta.${Date.now()}.${Math.random().toString(36).slice(2, 7)}@teste.dev`;
  const senha = 'senha-de-teste-123';
  const conta = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
  }).then((r) => r.json());
  const perfil = {
    uid: conta.localId,
    email,
    role: 'user',
    platform_name: 'Atleta de Teste',
    full_name: 'Atleta de Teste',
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
  };
  if (incompleto) delete perfil.court_side;
  const fields = Object.fromEntries(Object.entries(perfil).map(([k, v]) => [k, campo(v)]));
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/pickleball/documents/users/${conta.localId}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields }),
  });
  expect(r.ok, 'semear o perfil no emulador').toBe(true);
  return { email, senha, uid: conta.localId };
}

async function entrar(page, { email, senha }) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(senha);
  await page.locator('button[type="submit"]').click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Toque de verdade no celular (eventos de toque), clique no computador. */
const tocar = (alvo) => (test.info().project.use.hasTouch ? alvo.tap() : alvo.click());

/**
 * Rola com o gesto de verdade (o dedo no celular, a roda do mouse no
 * computador) até o alvo aparecer inteiro na tela.
 */
async function rolarAte(page, alvo) {
  const { width, height } = page.viewportSize();
  // Inteiro na tela e sem nada por cima (a barra de baixo do celular, por exemplo).
  const emVista = () => alvo.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const meio = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return r.top >= 0 && r.bottom <= window.innerHeight && !!meio && el.contains(meio);
  });
  const cdp = test.info().project.use.hasTouch ? await page.context().newCDPSession(page) : null;
  for (let i = 0; i < 30 && !(await emVista()); i += 1) {
    if (cdp) {
      const x = Math.round(width / 2);
      const y0 = Math.round(height * 0.75);
      const y1 = Math.round(height * 0.3);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
      for (let k = 1; k <= 10; k += 1) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: Math.round(y0 + ((y1 - y0) * k) / 10) }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    } else {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, height * 0.6);
    }
    await page.waitForTimeout(150);
  }
  expect(await emVista(), 'o gesto de rolar leva até o botão').toBe(true);
}

/**
 * Aceita o aviso como uma pessoa: rola até o fim (o botão é a última coisa),
 * e um toque no botão, que nasce ativo, fecha o aviso.
 */
async function aceitar(page, aviso, botao) {
  await expect(aviso).toBeVisible();
  const aceite = aviso.getByRole('button', { name: botao });
  await expect(aceite).toBeEnabled();
  await rolarAte(page, aceite);
  await tocar(aceite);
  await expect(aviso).toBeHidden();
}

/** Liga uma flag da plataforma no emulador (`platform_settings/global`). */
async function ligarFlag(chave) {
  const r = await fetch(
    `${FIRESTORE}/v1/projects/${PROJETO}/databases/pickleball/documents/platform_settings/global?updateMask.fieldPaths=feature_flags.${chave}`,
    {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' },
      body: JSON.stringify({ fields: { feature_flags: { mapValue: { fields: { [chave]: { booleanValue: true } } } } } }),
    },
  );
  expect(r.ok, `ligar a flag ${chave} no emulador`).toBe(true);
}

/** Grava um documento no emulador (sem regras), a partir de um objeto simples. */
async function semear(caminho, dados) {
  const fields = Object.fromEntries(Object.entries(dados).map(([k, v]) => [k, campo(v)]));
  const r = await fetch(`${FIRESTORE}/v1/projects/${PROJETO}/databases/pickleball/documents/${caminho}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields }),
  });
  expect(r.ok, `semear ${caminho}`).toBe(true);
}


/** Um PNG de uma cor só, do tamanho pedido, para subir como imagem de verdade. */
function png(name, width, height, [r, g, b]) {
  const crcTab = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTab[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const bloco = (tipo, dados) => {
    const tam = Buffer.alloc(4);
    tam.writeUInt32BE(dados.length);
    const corpo = Buffer.concat([Buffer.from(tipo), dados]);
    const fim = Buffer.alloc(4);
    fim.writeUInt32BE(crc(corpo));
    return Buffer.concat([tam, corpo, fim]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8 bits por canal
  ihdr[9] = 2; // RGB
  const linha = Buffer.alloc(1 + width * 3);
  for (let x = 0; x < width; x += 1) linha.set([r, g, b], 1 + x * 3);
  const cru = Buffer.concat(Array.from({ length: height }, () => linha));
  const buffer = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr), bloco('IDAT', deflateSync(cru)), bloco('IEND', Buffer.alloc(0)),
  ]);
  return { name, mimeType: 'image/png', buffer };
}

// As telas que quase todo mundo abre. Cada uma tem de montar sem erro e sem
// cair na tela de "Algo deu errado".
const TELAS = ['/', '/dia-de-jogo', '/torneios', '/arenas', '/ranking', '/perfil', '/treino', '/notificacoes', '/configuracoes', '/ajuda'];

test.describe('@emuladores com conta', () => {
  test('entra com e-mail e senha e as telas principais abrem', async ({ page }) => {
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));

    await entrar(page, await criarAtleta());
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    for (const tela of TELAS) {
      await page.goto(tela);
      await expect(page.locator('main h1').first(), `título de ${tela}`).toBeVisible();
      // A tela de erro de cada rota (V2RouteBoundary) e a do app inteiro.
      await expect(page.locator('[role="alert"]').filter({ hasText: /Tentar de novo|Recarregar/ })).toHaveCount(0);
      await expect(page.getByText(/Algo deu errado|Não conseguimos abrir/i)).toHaveCount(0);
    }
    expect(errosDaPagina).toEqual([]);
  });

  // Carreira (flag `athlete_career`, docs/54): `/carreira` só existe com
  // a flag ligada (desligada, redireciona para a Minha área).
  test('⭐ Carreira: /carreira abre com a flag ligada, em todas as abas', async ({ page }) => {
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));
    await ligarFlag('athlete_career');
    await entrar(page, await criarAtleta());
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    for (const tela of ['/carreira', '/carreira?aba=proximos', '/carreira?aba=metas', '/carreira?aba=conquistas']) {
      await page.goto(tela);
      await expect(page.locator('main h1').first(), `título de ${tela}`).toHaveText('Carreira');
      await expect(page.locator('[role="alert"]').filter({ hasText: /Tentar de novo|Recarregar/ })).toHaveCount(0);
      await expect(page.getByText(/Algo deu errado|Não conseguimos abrir/i)).toHaveCount(0);
    }
    await expect(page.locator('[data-dica="carreira-registrar"]')).toBeVisible();
    // PR 2: Meu desempenho ganha o bloco "Fora da plataforma" (o interruptor mora na URL).
    await page.goto('/meu-desempenho?declarados=1');
    await expect(page.locator('[data-dica="desempenho-fora"]')).toBeVisible();
    await expect(page.getByText(/Algo deu errado|Não conseguimos abrir/i)).toHaveCount(0);
    expect(errosDaPagina).toEqual([]);
  });

  // 🐞 No celular os termos do Mercado "travavam": primeiro o assistente de
  // cadastro abria por cima (o diálogo de cima desliga os toques no de baixo);
  // depois o botão só acendia com quatro caixas marcadas, e as últimas ficavam
  // abaixo da dobra. Num celular pequeno: rolar com o dedo até o fim e um
  // toque aceita.
  test('⭐ com o cadastro por completar, os termos do Mercado respondem ao toque', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 600 });
    await ligarFlag('marketplace');
    await entrar(page, await criarAtleta({ incompleto: true }));
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    await page.goto('/mercado');
    // Uma página no lugar do Mercado, não uma janela; o cadastro espera a vez.
    const termos = page.getByRole('region', { name: 'Antes de entrar no Mercado' });
    await expect(termos).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    // Os quatro documentos em ordem; o primeiro abre o texto ali mesmo.
    await expect(termos.locator('summary')).toHaveCount(4);
    await tocar(termos.locator('summary').first());
    await expect(termos.locator('details').first()).toHaveAttribute('open', '');
    await expect(termos.locator('details').first().locator('h4').first()).toBeVisible();
    await aceitar(page, termos, 'Li e aceito, entrar no Mercado');
    // O Mercado abre do topo (não rolado até onde estava o botão)…
    await expect.poll(() => page.locator('main').evaluate((el) => el.scrollTop)).toBe(0);
    // …e, aceitos os termos, é a vez do cadastro.
    await expect(page.getByRole('dialog')).toHaveCount(1);
  });

  // 🐞 Com o professor sem horários publicados, o pedido mostrava "propor
  // horário" e o botão "Solicitar aula" ficava apagado com tudo preenchido.
  // Agora: só horários livres; sem eles, a tela diz e oferece a lista de
  // espera — gravada de verdade, pela regra do banco.
  test('⭐ professor sem horários: o pedido de aula oferece a lista de espera', async ({ page }) => {
    const prof = `prof_${Date.now()}`;
    await semear(`coaches/${prof}`, {
      uid: prof, display_name: 'Prof. Teste', active: true, accepting_students: true, hourly_rate: 100,
    });
    await entrar(page, await criarAtleta());
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    await page.goto(`/coaches/${prof}?marcar=1`);
    const pedido = page.getByRole('dialog', { name: /Solicitar aula com Prof\. Teste/ });
    await expect(pedido).toBeVisible();
    await expect(pedido.getByText('Este professor ainda não tem horários disponíveis.')).toBeVisible();
    await expect(pedido.locator('input[type="date"]')).toHaveCount(0);
    await expect(pedido.getByRole('button', { name: 'Solicitar aula' })).toHaveCount(0);
    await expect(pedido.getByRole('button', { name: 'Mandar mensagem ao professor' })).toBeVisible();

    await tocar(pedido.getByRole('button', { name: 'Noite' }));
    const entrarNaLista = pedido.getByRole('button', { name: 'Entrar na lista de espera' });
    await rolarAte(page, entrarNaLista);
    await tocar(entrarNaLista);
    await expect(pedido.getByText(/Você está na lista de espera desde/)).toBeVisible();
  });

  test('⭐ professor com horários: só os livres aparecem e o pedido sai', async ({ page }) => {
    const prof = `prof_${Date.now()}`;
    await semear(`coaches/${prof}`, {
      uid: prof, display_name: 'Prof. Agenda', active: true, accepting_students: true, hourly_rate: 100,
    });
    await semear(`coach_availability/${prof}`, {
      coach_id: prof, slot_minutes: 60,
      windows: [{ id: 'w1', weekdays: [0, 1, 2, 3, 4, 5, 6], start: '07:00', end: '21:00' }],
    });
    await entrar(page, await criarAtleta());
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    await page.goto(`/coaches/${prof}?marcar=1`);
    const pedido = page.getByRole('dialog', { name: /Solicitar aula com Prof\. Agenda/ });
    await expect(pedido.getByText('Horários livres', { exact: true })).toBeVisible();
    await expect(pedido.locator('input[type="date"], input[type="time"]')).toHaveCount(0);
    const solicitar = pedido.getByRole('button', { name: 'Solicitar aula' });
    await expect(solicitar).toBeDisabled();
    await tocar(pedido.locator('button[aria-pressed]').first());
    await expect(solicitar).toBeEnabled();
    await rolarAte(page, solicitar);
    await tocar(solicitar);
    await expect(pedido).toBeHidden();
  });

  // ⭐ Federações (flag `federations`): o diretório, a página da federação, o
  // formulário de filiação e a página pública sem conta montam de verdade, com
  // a regra do banco deixando a pessoa ler o que a tela mostra. Pedir a
  // filiação é do servidor (Cloud Function) e fica fora: aqui o que se prova é
  // que a leitura e os vínculos (federação → planos → filiar → pública) batem.
  test('⭐ federação: diretório, página, filiação e página pública abrem com a flag ligada', async ({ page }) => {
    const fed = `fed_${Date.now()}`;
    const slug = `fpp-${Date.now().toString(36)}`;
    // Nome ÚNICO por execução: os projetos (chromium, mobile-chrome) dividem o
    // mesmo emulador, e com dois "Federação de Teste" no diretório o `.first()`
    // abria a do outro projeto (foi o que reprovou o CI).
    const nome = `Federação de Teste ${slug}`;
    await ligarFlag('federations');
    const federacao = (published) => ({
      name: nome, acronym: 'FTP', slug, level: 'state', state: 'RS', city: 'Porto Alegre',
      status: 'approved', created_by: 'seed', verified: false, official: false, member_count: 0,
      about: 'A federação dos testes de ponta a ponta.', modules: { tournaments: true, ranking: true },
      branding: { color: '#1d4ed8', logo_url: '' }, contact_public: { email: 'contato@ftp.teste' }, sponsors: [],
      created_at: new Date(), updated_at: new Date(), published,
    });
    await semear(`federations/${fed}`, federacao(false));
    await semear(`federation_plans/${fed}_anual`, {
      federation_id: fed, name: 'Federado anual', description: 'Carteirinha e ranking oficial.', benefits: 'Carteirinha digital\nRanking oficial',
      person_type: 'athlete', tier: 'federated', billing: 'annual', validity: 'rolling', price_cents: 12000, active: true, sort: 0,
      created_at: new Date(), updated_at: new Date(),
    });
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));

    // Aprovada e ainda oculta: a página pública não abre (o admin não publicou).
    await page.goto(`/f/${slug}`);
    await expect(page.getByText(/ainda não está aberta ao público/).first()).toBeVisible();
    await semear(`federations/${fed}`, federacao(true));

    // Sem conta: a página pública lê federação e planos pela regra (aprovada e publicada ⇒ pública).
    await page.goto(`/f/${slug}`);
    await expect(page.getByRole('heading', { name: nome })).toBeVisible();
    await expect(page.getByText('Federado anual').first()).toBeVisible();

    await entrar(page, await criarAtleta());
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    await page.goto('/federacoes');
    await expect(page.locator('main h1').first()).toBeVisible();
    await tocar(page.locator(`a[href="/federacoes/${fed}"]`).first());
    await expect(page).toHaveURL(new RegExp(`/federacoes/${fed}$`));
    await expect(page.getByRole('heading', { name: nome })).toBeVisible();
    await expect(page.getByText('Federado anual').first()).toBeVisible();
    // Aprovada ⇒ o botão de filiar é um link de verdade (numa suspensa ele não existe).
    const filiar = page.getByRole('link', { name: 'Filiar-se', exact: true });
    await expect(filiar).toBeVisible();
    await tocar(filiar);
    await expect(page).toHaveURL(new RegExp(`/federacoes/${fed}/filiar`));
    await expect(page.getByText('Federado anual').first()).toBeVisible();
    await expect(page.locator('#fj-termos')).toBeVisible();

    for (const tela of ['/perfil?secao=federacoes', `/federacoes/${fed}`]) {
      await page.goto(tela);
      await expect(page.locator('main h1').first(), `título de ${tela}`).toBeVisible();
      await expect(page.locator('[role="alert"]').filter({ hasText: /Tentar de novo|Recarregar/ })).toHaveCount(0);
      await expect(page.getByText(/Algo deu errado|Não conseguimos abrir/i)).toHaveCount(0);
    }
    expect(errosDaPagina).toEqual([]);
  });

  // O torneio é o evento (docs/65 §10–§11): com a flag e o torneio "com
  // ferramentas de organização", as abas da organização abrem dentro da
  // gestão do torneio e a premiação monta a sugestão pelo servidor.
  test('⭐ torneio com ferramentas de organização: as abas abrem e a premiação monta a sugestão', async ({ page }) => {
    test.setTimeout(90_000); // a primeira chamada acorda o processo das funções
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));
    await ligarFlag('tournament_org_tools');
    await ligarFlag('tournament_bag');
    const conta = await criarAtleta();
    const tid = `e2e-org-${Date.now()}`;
    await semear(`tournaments/${tid}`, {
      id: tid, name: 'Aberto de Teste', status: 'published', creator_uid: conta.uid, org_tools: true,
      city: 'Porto Alegre', state: 'RS', starts_at: '2027-03-10',
    });
    await semear(`tournament_admins/${tid}_${conta.uid}`, { tournament_id: tid, user_id: conta.uid, role: 'owner' });
    await semear(`tournament_modalities/${tid}-m1`, {
      id: `${tid}-m1`, tournament_id: tid, name: 'Mista 4.0', format: 'doubles', stages: [{ type: 'knockout' }], created_at: new Date(),
    });
    await entrar(page, conta);
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    for (const secao of ['equipe', 'tarefas', 'avisos', 'parceiros', 'local', 'financeiro']) {
      await page.goto(`/torneios/${tid}/gerenciar?secao=${secao}`);
      await expect(page.locator(`[data-dica="torneio-aba-${secao}"]`), `aba ${secao}`).toBeVisible();
      await expect(page.locator('[role="alert"]').filter({ hasText: /Tentar de novo|Recarregar/ }), `erro em ${secao}`).toHaveCount(0);
      await expect(page.getByText(/Algo deu errado|Não conseguimos abrir/i)).toHaveCount(0);
    }
    // Torneio não tem "participantes": tem inscritos e equipe.
    await page.goto(`/torneios/${tid}/gerenciar?secao=avisos`);
    await expect(page.locator('main')).not.toContainText(/participantes/i);

    await page.goto(`/torneios/${tid}/gerenciar?secao=premiacao`);
    const acoes = page.locator('[data-dica="premiacao-acoes"]');
    await expect(acoes).toBeVisible();
    await tocar(acoes.getByRole('button', { name: 'Montar sugestão' }));
    await tocar(page.getByRole('dialog').getByRole('button', { name: 'Acrescentar' }));
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.locator('main')).toContainText('Mista 4.0');
    await expect(page.locator('main')).toContainText('1º lugar');
    await expect(page.locator('main')).toContainText('3º lugar');
    // Um toque, uma sugestão: 1º, 2º e 3º (🐞 no celular ela entrava em dobro).
    await expect(page.locator('div', { has: page.locator('dt', { hasText: 'A providenciar' }) }).last().locator('dd')).toHaveText('3');
    expect(errosDaPagina).toEqual([]);
  });

  // Patrocínio de ponta a ponta (docs/65 §5.5): quem organiza cadastra o
  // patrocinador com logo, banner e imagem do telão SUBINDO os arquivos de
  // verdade (Storage no emulador), e a marca aparece na página do torneio, na
  // ficha, na página pública (também para quem não entrou) e no telão.
  test('⭐ patrocínio: sobe logo, banner e imagem do telão e eles aparecem em cada lugar', async ({ page, browser }) => {
    test.setTimeout(150_000); // a primeira chamada acorda o processo das funções
    const errosDaPagina = [];
    page.on('pageerror', (e) => errosDaPagina.push(`${page.url()}: ${e.message}`));
    await ligarFlag('tournament_org_tools');
    await ligarFlag('event_partners');
    const conta = await criarAtleta();
    const tid = `e2e-pat-${Date.now()}`;
    await semear(`tournaments/${tid}`, {
      id: tid, name: 'Aberto do Patrocínio', status: 'published', creator_uid: conta.uid,
      city: 'Porto Alegre', state: 'RS', starts_at: '2027-03-10',
    });
    await semear(`tournament_admins/${tid}_${conta.uid}`, { tournament_id: tid, user_id: conta.uid, role: 'owner' });
    await semear(`tournament_modalities/${tid}-m1`, {
      id: `${tid}-m1`, tournament_id: tid, name: 'Mista 4.0', format: 'doubles', stages: [{ type: 'knockout' }], created_at: new Date(),
    });
    await entrar(page, conta);
    await aceitar(page, page.getByRole('dialog', { name: 'Antes de continuar' }), 'Aceitar e continuar');

    // O torneio nasce sem as ferramentas: a aba de patrocínio aparece mesmo
    // assim e ensina a ligar (🐞 antes ela sumia e ninguém achava o banner).
    await page.goto(`/torneios/${tid}/gerenciar?secao=parceiros`);
    await tocar(page.getByRole('switch', { name: 'Usar as ferramentas de organização neste torneio' }));
    await tocar(page.getByRole('button', { name: 'Novo parceiro' }));
    const dialogo = page.getByRole('dialog', { name: 'Novo parceiro' });
    await dialogo.getByLabel('Nome', { exact: true }).fill('Loja Alfa');
    await dialogo.getByLabel('Situação').selectOption('closed');
    await expect(dialogo.getByRole('checkbox', { name: /^Mostrar na página/ })).toBeChecked(); // novo patrocinador já nasce para a página

    // Escolher o arquivo como a pessoa: o botão abre o seletor do aparelho.
    const subir = async (botao, arquivo, enviado) => {
      const [seletor] = await Promise.all([page.waitForEvent('filechooser'), tocar(botao)]);
      await seletor.setFiles(arquivo);
      await expect(enviado).toBeVisible({ timeout: 20_000 });
    };
    await subir(dialogo.getByRole('button', { name: 'Enviar logo' }).first(), png('logo.png', 400, 200, [30, 90, 200]),
      dialogo.getByRole('button', { name: 'Alterar' }));
    await dialogo.getByLabel('Sobre o patrocinador').fill('Loja de esportes de raquete com 20 anos em Porto Alegre.');
    await dialogo.getByLabel('Link na página').fill('https://loja-alfa.example.com');
    await dialogo.getByLabel('Texto do link').fill('Ver ofertas');

    // O banner e a imagem do telão ficam à vista (não escondidos): é o que o Flavio não achava.
    const banner = dialogo.getByRole('region', { name: 'Banner na página' });
    await expect(banner).toBeVisible();
    await subir(banner.getByRole('button', { name: 'Escolher a imagem' }), png('banner.png', 1600, 400, [220, 60, 40]),
      banner.getByText('Imagem atual: 1600 × 400 px'));
    await banner.getByLabel('Descrição da imagem').fill('Loja Alfa: raquetes com 15% de desconto');

    const telao = dialogo.getByRole('region', { name: 'Imagem no telão' });
    await subir(telao.getByRole('button', { name: 'Escolher a imagem' }), png('telao.png', 1920, 1080, [20, 140, 80]),
      telao.getByText('Imagem atual: 1920 × 1080 px'));
    await telao.getByLabel('Descrição da imagem').fill('Loja Alfa, patrocinadora oficial');

    await tocar(dialogo.getByRole('button', { name: 'Cadastrar' }));
    await expect(dialogo).toBeHidden({ timeout: 30_000 });
    await expect(page.locator('main')).toContainText('Loja Alfa');

    // A imagem tem de CARREGAR, não só existir no código da página.
    const carregou = async (img) => {
      await img.scrollIntoViewIfNeeded();
      await expect.poll(() => img.evaluate((e) => e.complete && e.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
    };

    // Página do torneio: o banner e a ficha do patrocinador.
    await page.goto(`/torneios/${tid}`);
    const faixa = page.getByRole('region', { name: 'Patrocínio' }).first();
    await expect(faixa).toBeVisible({ timeout: 20_000 });
    await carregou(faixa.getByRole('img', { name: 'Loja Alfa: raquetes com 15% de desconto' }));
    await tocar(faixa.getByRole('button', { name: 'Sobre Loja Alfa' }).first());
    const ficha = page.getByRole('dialog');
    await expect(ficha).toContainText('Loja de esportes de raquete com 20 anos');
    await expect(ficha.getByRole('link', { name: /Ver ofertas/ })).toHaveAttribute('href', 'https://loja-alfa.example.com');
    await page.keyboard.press('Escape');

    // Telão: a tela do patrocinador, com a imagem 16:9.
    await page.goto(`/torneios/${tid}/telao?rodar=1&telas=patrocinio`);
    await carregou(page.getByRole('img', { name: 'Loja Alfa, patrocinadora oficial' }));

    // Página pública, para quem não entrou na plataforma.
    const visitante = await browser.newContext();
    const publica = await visitante.newPage();
    await publica.goto(`/p/${tid}`);
    const faixaPublica = publica.getByRole('region', { name: 'Patrocínio' }).first();
    await expect(faixaPublica).toBeVisible({ timeout: 20_000 });
    await carregou(faixaPublica.getByRole('img', { name: 'Loja Alfa: raquetes com 15% de desconto' }));
    await visitante.close();

    expect(errosDaPagina).toEqual([]);
  });
});
