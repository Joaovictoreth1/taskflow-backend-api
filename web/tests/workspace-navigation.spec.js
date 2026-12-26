import { expect, test } from '@playwright/test';
import { changeFilters, createOwner, enterOwner, visitWorkspace, WORKSPACE } from './browser-helpers.js';

test('preserves filtered deadlines and selected project after a reload', async ({ page, request }) => {
  const owner = await createOwner(request, 'calendario_browser');
  const project = await owner.post('/projects', { name: 'Projeto de calendário' });
  const taskPath = '/projects/' + project.id + '/tasks';
  await owner.post(taskPath, {
    title: 'Marco final do projeto',
    due_date: '2040-03-15T23:59:59Z',
    status: 'in_progress',
  });
  await owner.post(taskPath, {
    title: 'Trabalho que não tem data',
    status: 'todo',
  });
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await page.getByRole('button', { name: /Projeto de calendário/ }).click();
  await page.getByRole('button', { name: 'Prazos' }).click();
  await changeFilters(page, { status: 'in_progress' });
  const upcoming = page.getByRole('region', { name: 'Mais adiante' });
  await expect(upcoming.getByRole('button', { name: 'Marco final do projeto' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sem prazo' })).toHaveCount(0);
  await expect(page).toHaveURL(new RegExp('project=' + project.id + '.*status=in_progress.*view=schedule'));

  await page.reload();
  await enterOwner(page, owner.credentials);
  await expect(page.getByRole('heading', { name: 'Projeto de calendário' })).toBeVisible();
  await expect(page.locator('#task-filters').getByLabel('Status')).toHaveValue('in_progress');
  await expect(page.getByRole('button', { name: 'Prazos' })).toHaveAttribute('aria-pressed', 'true');
  await expect(upcoming.locator('time')).toHaveAttribute('datetime', '2040-03-15');
  await upcoming.getByRole('button', { name: 'Marco final do projeto' }).click();
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Marco final do projeto' })).toBeVisible();
});

test('an invalid project in a copied URL falls back to all tasks with an explanation', async ({ page, request }) => {
  const owner = await createOwner(request, 'link_browser');
  await page.goto(WORKSPACE + '?project=987655&page=2');
  await expect(page.locator('#mode')).toHaveText('API conectada');
  await enterOwner(page, owner.credentials);
  await expect(page.locator('#notice')).toHaveText('O projeto do link não existe.');
  await expect(page.locator('#tasks-title')).toHaveText('Tarefas');
  await expect(page).toHaveURL((url) => !url.searchParams.has('project'));
});

test('selecting a breakdown bar applies a global filter and clears stale project filters', async ({ page }) => {
  await page.route('**/health', (route) => route.abort());
  await visitWorkspace(page, 'Demonstração offline');
  await page.getByRole('button', { name: /Operação Aurora/ }).click();
  await changeFilters(page, { search: 'does-not-exist', priority: 'low' });
  await expect(page.getByText('Nenhuma tarefa corresponde aos filtros')).toBeVisible();

  await page.locator('#distribution summary').click();
  const byStatus = page.getByRole('region', { name: 'Por status' });
  await expect(byStatus.getByRole('progressbar', { name: 'Concluída: 30%' })).toBeVisible();
  await byStatus.getByRole('button', { name: 'Ver concluída' }).click();
  const fields = page.locator('#task-filters');
  await expect(fields.getByLabel('Status')).toHaveValue('done');
  await expect(fields.getByLabel('Título ou descrição')).toHaveValue('');
  await expect(fields.getByLabel('Prioridade')).toHaveValue('');
  await expect(page.locator('#task-count')).toHaveText('3 tarefas');
  await expect(page.locator('#tasks-title')).toBeFocused();
  await expect(page).toHaveURL((url) => !url.searchParams.has('project') && url.searchParams.get('status') === 'done');
});
