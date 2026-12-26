import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { apiPost, createOwner, enterOwner, modal, visitWorkspace, WORKSPACE } from './browser-helpers.js';

test('password confirmation never sends mismatched credentials and accepts the new password after logout', async ({ page, request }) => {
  const username = 'password_browser';
  const oldPassword = 'test-old-password';
  const newPassword = 'test-new-password';
  await apiPost(request, '/auth/register', { username, email: 'password@example.com', password: oldPassword });
  await visitWorkspace(page);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();

  const dialog = modal(page);
  const login = async (password) => {
    await dialog.getByLabel('Usuário ou e-mail').fill(username);
    await dialog.getByLabel('Senha', { exact: true }).fill(password);
    await dialog.getByRole('button', { name: 'Entrar', exact: true }).click();
  };
  await login(oldPassword);
  await page.getByRole('button', { name: 'Conta: ' + username }).click();
  await dialog.getByRole('button', { name: 'Alterar senha' }).click();
  const current = dialog.getByLabel('Senha atual');
  const next = dialog.getByLabel('Nova senha', { exact: true });
  const confirm = dialog.getByLabel('Confirme a nova senha');
  const save = dialog.getByRole('button', { name: 'Salvar nova senha' });

  const passwordCalls = [];
  page.on('request', (item) => {
    if (new URL(item.url()).pathname === '/auth/change-password') passwordCalls.push(item.method());
  });
  await current.fill(oldPassword);
  await next.fill(newPassword);
  await confirm.fill('different-password');
  await save.click();
  await expect(dialog.getByRole('alert')).toHaveText('As novas senhas não coincidem.');
  await expect(confirm).toHaveAttribute('aria-invalid', 'true');
  expect(passwordCalls).toEqual([]);

  await confirm.fill(newPassword);
  await save.click();
  await expect(page.locator('#notice')).toHaveText('Senha alterada. Entre novamente para continuar.');
  expect(passwordCalls).toEqual(['POST']);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await login(oldPassword);
  await expect(dialog.getByRole('alert')).toHaveText('Usuário, e-mail ou senha inválidos.');
  await login(newPassword);
  await expect(page.getByRole('button', { name: 'Conta: ' + username })).toBeVisible();
});

test('stale filter responses cannot overwrite the currently selected filter', async ({ page, request }) => {
  const owner = await createOwner(request, 'filtros_browser');
  await page.route('**/health', (route) => route.fulfill({ json: { status: 'healthy' } }));
  let release;
  const delay = new Promise((resolve) => { release = resolve; });
  let arrived;
  const firstRequest = new Promise((resolve) => { arrived = resolve; });
  const respond = (title) => ({ json: {
    items: [{
      id: 99, project_id: 1, title, description: '', status: 'todo', priority: 'medium',
      assignee_id: null, due_date: null, tags: [],
    }],
    total: 1, page: 1, pages: 1,
  } });

  await page.route((url) => url.pathname === '/tasks', async (route) => {
    const search = new URL(route.request().url()).searchParams.get('search');
    if (search === 'slow') {
      arrived();
      await delay;
    }
    try {
      await route.fulfill(respond(search === 'slow' ? 'Stale response' : 'Current response'));
    } catch (error) {
      if (search !== 'slow') throw error;
    }
  });
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await expect(page.getByRole('button', { name: 'Current response' })).toBeVisible();
  const filters = page.locator('#task-filters');
  await filters.getByLabel('Título ou descrição').fill('slow');
  await filters.getByRole('button', { name: 'Aplicar filtros' }).click();
  await firstRequest;
  try {
    await filters.getByLabel('Título ou descrição').fill('fast');
    await filters.getByRole('button', { name: 'Aplicar filtros' }).click();
    await expect(page.getByRole('button', { name: 'Current response' })).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('button', { name: 'Stale response' })).toHaveCount(0);
  await expect(page).toHaveURL((url) => url.searchParams.get('search') === 'fast');
});

test('using text resembling HTML in project and task details does not create elements', async ({ page }) => {
  await page.route('**/health', (route) => route.abort());
  await page.goto(WORKSPACE);
  await expect(page.locator('#mode')).toHaveText('Demonstração offline');
  await page.getByRole('button', { name: 'Novo projeto' }).click();
  const dialog = modal(page);
  const markup = '<img id="unexpected-image" src="/should-not-load">';
  await dialog.getByLabel('Nome', { exact: true }).fill(markup);
  await dialog.getByRole('button', { name: 'Criar projeto' }).click();
  await expect(page.getByRole('heading', { name: markup, exact: true })).toBeVisible();
  await expect(page.locator('#unexpected-image')).toHaveCount(0);
});

test('the complete task detail view has no automated accessibility violations', async ({ page }) => {
  await page.route('**/health', (route) => route.abort());
  await visitWorkspace(page, 'Demonstração offline');
  await page.getByRole('button', { name: 'Prototipar a revisão semanal' }).click();
  const dialog = modal(page);
  await expect(dialog.getByText('lia-demo')).toBeVisible();
  const report = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(report.violations.map(({ id, nodes }) => [id, nodes.map(({ target }) => target)])).toEqual([]);
});
