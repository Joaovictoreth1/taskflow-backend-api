import { expect, test } from '@playwright/test';
import { createOwner, createProject, createTask, enterOwner, modal, visitWorkspace, WORKSPACE } from './browser-helpers.js';

test('demo writes stay in the browser and never migrate to real data on reconnect', async ({ page, request }) => {
  const networkWrites = [];
  page.on('request', (item) => {
    if (['PATCH', 'POST', 'DELETE'].includes(item.method())) networkWrites.push(item.url());
  });
  const unavailable = (route) => route.abort('failed');
  await page.route('**/health', unavailable);
  await visitWorkspace(page, 'Demonstração offline');
  await expect(page.getByText('Nenhuma alteração é enviada à API.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toHaveCount(0);

  const project = 'Projeto que só existe offline';
  const title = 'Tarefa guardada neste navegador';
  await createProject(page, project);
  await createTask(page, { title, assignSelf: true });
  const task = page.getByRole('button', { name: title, exact: true });
  await task.click();
  const dialog = modal(page);
  await dialog.getByLabel('Novo comentário').fill('Comentário só da demo');
  await dialog.getByRole('button', { name: 'Publicar comentário' }).click();
  await expect(dialog.getByText('Comentário só da demo')).toBeVisible();

  await page.reload();
  await expect(page.locator('#mode')).toHaveText('Demonstração offline');
  await page.getByRole('button', { name: new RegExp(project) }).click();
  await expect(task).toBeVisible();

  await page.getByRole('button', { name: 'Reconectar API' }).click();
  await expect(page.locator('#notice')).toContainText('ainda não está disponível');
  await expect(task).toBeVisible();

  await page.unroute('**/health', unavailable);
  await page.getByRole('button', { name: 'Reconectar API' }).click();
  await expect(page.locator('#mode')).toHaveText('API conectada');
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(task).toHaveCount(0);
  expect(networkWrites).toEqual([]);

  const owner = await createOwner(request, 'offline_browser');
  const results = await (await owner.get('/projects/paginated?search=' + encodeURIComponent(project))).json();
  expect(results.total).toBe(0);
});

test('an already-open workspace can verify an outage without retrying a write', async ({ page, request }) => {
  const owner = await createOwner(request, 'conexao_browser');
  await page.route('**/analytics/overview', (route) => route.abort());
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  const overview = page.getByRole('region', { name: 'Visão do espaço' });
  await expect(overview.getByRole('alert')).toHaveText('Não foi possível receber uma resposta da API.');
  await overview.getByRole('button', { name: 'Verificar conexão' }).click();
  await expect(page.locator('#notice')).toHaveText('A API responde. Tente carregar novamente.');

  await page.route('**/health', (route) => route.abort());
  await overview.getByRole('button', { name: 'Verificar conexão' }).click();
  await expect(page.locator('#mode')).toHaveText('Demonstração offline');
  await expect(page.getByRole('button', { name: /Operação Aurora/ })).toBeVisible();
});

test('a static server returning HTML for health does not masquerade as the API', async ({ page }) => {
  await page.route('**/health', (route) => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><title>Not the API</title>',
  }));
  await page.goto(WORKSPACE);
  await expect(page.locator('#mode')).toHaveText('Demonstração offline');
});
