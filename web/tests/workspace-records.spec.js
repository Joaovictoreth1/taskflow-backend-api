import { expect, test } from '@playwright/test';
import { apiPost, changeFilters, createOwner, enterOwner, expectNoHorizontalOverflow, modal, visitWorkspace } from './browser-helpers.js';

test('project search keeps the active server-side project filter across refresh and clears explicitly', async ({ page, request }) => {
  const owner = await createOwner(request, 'inventario_browser');
  const first = await owner.post('/projects', {
    name: 'Inventário Alfa', description: 'Primeira seleção de busca.',
  });
  const second = await owner.post('/projects', {
    name: 'Inventário Beta', description: 'Segunda seleção de busca.',
  });
  await owner.post('/projects/' + first.id + '/tasks', { title: 'Organizar Alfa' });
  await owner.post('/projects/' + second.id + '/tasks', { title: 'Organizar Beta' });

  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  const search = page.getByRole('search', { name: 'Pesquisar projetos' });
  await search.getByLabel('Nome do projeto').fill('Inventário Alfa');
  const fetched = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/projects/paginated' && url.searchParams.get('search') === 'Inventário Alfa';
  });
  await search.getByRole('button', { name: 'Buscar' }).click();
  expect((await (await fetched).json()).total).toBe(1);

  const projectPanel = page.getByRole('region', { name: 'Projetos', exact: true });
  await projectPanel.getByRole('button', { name: /Inventário Alfa/ }).click();
  await expect(page.getByRole('button', { name: 'Organizar Alfa' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Organizar Beta' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Atualizar dados' }).click();
  await expect(projectPanel.getByRole('button', { name: /Inventário Beta/ })).toHaveCount(0);
  await expect(projectPanel.getByRole('button', { name: /Inventário Alfa/ })).toHaveAttribute('aria-pressed', 'true');
  await search.getByLabel('Nome do projeto').fill('nome-que-nao-existe');
  await search.getByRole('button', { name: 'Buscar' }).click();
  await projectPanel.getByRole('button', { name: 'Limpar busca' }).click();
  await expect(projectPanel.getByRole('button', { name: /Inventário Beta/ })).toBeVisible();
  await expect(search.getByLabel('Nome do projeto')).toHaveValue('');
});

test('the API retains an unassigned task after its assignee is cleared', async ({ page, request }) => {
  const user = await apiPost(request, '/auth/register', {
    username: 'assignment_browser',
    email: 'assign@example.com',
    password: 'test-assignment-password',
  });
  const owner = await createOwner(request, 'responsavel_browser');
  const project = await owner.post('/projects', { name: 'Projeto para mudar responsável' });
  const task = await owner.post('/projects/' + project.id + '/tasks', {
    title: 'Tarefa com responsável que será removido',
    assignee_id: user.id,
  });
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await page.getByRole('button', { name: /Projeto para mudar responsável/ }).click();
  await changeFilters(page, { assignee: String(user.id) });
  const hit = page.getByRole('button', { name: task.title, exact: true });
  await hit.click();
  const detail = modal(page);
  await expect(detail.getByText('Responsável #' + user.id, { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Editar tarefa' }).click();
  await detail.getByLabel('ID do responsável').clear();
  const patched = page.waitForResponse((response) =>
    new URL(response.url()).pathname === '/tasks/' + task.id && response.request().method() === 'PATCH',
  );
  await detail.getByRole('button', { name: 'Salvar tarefa' }).click();
  expect((await (await patched).json()).assignee_id).toBeNull();
  await expect(detail.getByText('Sem responsável', { exact: true })).toBeVisible();
  await detail.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByText('Nenhuma tarefa corresponde aos filtros')).toBeVisible();
  await expect(page.locator('#tasks-title')).toBeFocused();
  await page.getByRole('button', { name: 'Limpar filtros', exact: true }).click();
  await expect(hit).toBeVisible();
});

test('closing an updated task restores focus to its renamed opener across a slow refresh', async ({ page, request }) => {
  const owner = await createOwner(request, 'foco_browser');
  const project = await owner.post('/projects', { name: 'Projeto de foco' });
  await owner.post('/projects/' + project.id + '/tasks', { title: 'Antes da edição' });
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await page.getByRole('button', { name: /Projeto de foco/ }).click();
  const opener = page.getByRole('button', { name: 'Antes da edição', exact: true });
  await opener.click();
  const detail = modal(page);
  await detail.getByRole('button', { name: 'Editar tarefa' }).click();
  await detail.getByLabel('Título', { exact: true }).fill('Depois da edição');
  let release;
  const hold = new Promise((resolve) => { release = resolve; });
  await page.route('**/tasks?*', async (route) => {
    await hold;
    await route.continue();
  });
  try {
    await detail.getByRole('button', { name: 'Salvar tarefa' }).click();
    await expect(detail.getByRole('heading', { name: 'Depois da edição' })).toBeVisible();
    await detail.getByRole('button', { name: 'Fechar' }).click();
    await expect(opener).toBeFocused();
  } finally {
    release();
  }
  await expect(page.getByRole('button', { name: 'Depois da edição', exact: true })).toBeFocused();
});

test('user-generated long words and descriptions do not expand the workspace or detail dialog', async ({ page, request }) => {
  const title = 'Contexto'.repeat(24);
  const description = 'Descrição'.repeat(90);
  const owner = await createOwner(request, 'layout_browser');
  const project = await owner.post('/projects', { name: 'Projeto de conteúdo longo', description });
  await owner.post('/projects/' + project.id + '/tasks', { title, description });
  await page.setViewportSize({ width: 360, height: 800 });
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await page.getByRole('button', { name: /Projeto de conteúdo longo/ }).click();
  const hit = page.getByRole('button', { name: title, exact: true });
  await expect(hit).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await hit.click();
  const detail = modal(page);
  await expect(detail.getByRole('heading', { name: title })).toBeVisible();
  await expect(detail.getByText(description, { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
