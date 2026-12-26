import { expect, test } from '@playwright/test';
import { changeFilters, createOwner, createProject, createTask, enterOwner, modal, ownerSession, visitWorkspace, WORKSPACE } from './browser-helpers.js';

test('authenticates with FastAPI, assigns a task, posts a comment and filters the API results', async ({ page, request }) => {
  const username = 'norte_browser';
  const projectName = 'Projeto Norte';
  const title = 'Revisar entrega principal';
  const comment = 'A revisão confirmou a próxima decisão.';

  await visitWorkspace(page);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const dialog = modal(page);
  await dialog.getByRole('button', { name: 'Criar uma conta' }).click();
  await dialog.getByLabel('Usuário', { exact: true }).fill(username);
  await dialog.getByLabel('E-mail', { exact: true }).fill('browser@example.com');
  await dialog.getByLabel('Senha', { exact: true }).fill('test-only-password');
  await dialog.getByRole('button', { name: 'Criar conta', exact: true }).click();
  await expect(page.locator('#notice')).toContainText('Conta criada');

  await dialog.getByLabel('Usuário ou e-mail').fill(username);
  await dialog.getByLabel('Senha').fill('test-only-password');
  await dialog.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Conta: ' + username })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);

  await createProject(page, projectName, 'Projeto criado pelo navegador contra o FastAPI.');
  await createTask(page, {
    title,
    description: 'Registra contexto para a equipe.',
    status: 'in_progress',
    priority: 'high',
    deadline: '2032-07-15',
    assignSelf: true,
  });
  await createTask(page, { title: 'Preparar arquivo secundário', priority: 'low' });
  const hit = page.getByRole('button', { name: title, exact: true });
  await expect(hit).toBeVisible();
  await hit.click();
  await expect(dialog.getByText(/Você · #\d+/)).toBeVisible();

  await dialog.getByLabel('Novo comentário').fill(comment);
  await dialog.getByRole('button', { name: 'Publicar comentário' }).click();
  await expect(dialog.getByText(comment, { exact: true })).toBeVisible();
  await expect(dialog.getByText(username, { exact: true })).toBeVisible();

  await dialog.getByText('Nova etiqueta', { exact: true }).click();
  await dialog.getByLabel('Nome da etiqueta').fill('decisao-browser');
  await dialog.getByRole('button', { name: 'Criar etiqueta' }).click();
  const tag = dialog.getByRole('button', { name: 'decisao-browser', exact: true });
  await tag.click();
  await expect(tag).toHaveAttribute('aria-pressed', 'true');
  await dialog.getByRole('button', { name: 'Fechar', exact: true }).click();

  const query = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === '/tasks' && url.searchParams.get('tag') === 'decisao-browser';
  });
  await changeFilters(page, { search: 'Registra contexto', status: 'in_progress', priority: 'high', tag: 'decisao-browser' });
  const taskResults = await (await query).json();
  expect(taskResults.total).toBe(1);
  expect(taskResults.items[0]).toMatchObject({ title, status: 'in_progress', priority: 'high' });
  const taskId = taskResults.items[0].id;
  const userId = taskResults.items[0].assignee_id;
  expect(userId).toBeGreaterThan(0);
  const owner = await ownerSession(request, { username, password: 'test-only-password' });
  expect((await (await owner.get('/tasks/' + taskId + '/comments')).json())[0]).toMatchObject({
    content: comment,
    author_name: username,
    user_id: userId,
  });

  await page.getByRole('button', { name: 'Quadro' }).click();
  await expect(page.getByRole('region', { name: 'Em andamento' }).getByRole('button', { name: title })).toBeVisible();
  await page.getByRole('button', { name: 'Limpar', exact: true }).click();
  await page.getByRole('button', { name: 'Minhas tarefas' }).click();
  await expect(page.locator('#task-count')).toHaveText('1 tarefa');
  await expect(page.getByRole('button', { name: 'Preparar arquivo secundário' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Conta: ' + username }).click();
  await dialog.getByLabel('E-mail').fill('browser-next@example.com');
  await dialog.getByRole('button', { name: 'Salvar e-mail' }).click();
  await expect(page.locator('#notice')).toHaveText('E-mail atualizado.');
  await page.getByRole('button', { name: 'Conta: ' + username }).click();
  await expect(dialog.getByLabel('E-mail')).toHaveValue('browser-next@example.com');
  await dialog.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Novo projeto' })).toBeHidden();
  const other = await createOwner(request, 'outra_conta');
  await enterOwner(page, other.credentials);
  await expect(page.getByRole('button', { name: 'Novo projeto' })).toBeVisible();
  await expect(page.getByRole('button', { name: title, exact: true })).toHaveCount(0);
  expect((await other.get('/tasks/' + taskId)).status()).toBe(404);
});

test('editing and deleting task records updates the real API without leaving stale cards', async ({ page, request }) => {
  const owner = await createOwner(request, 'edicao_browser');
  const project = await owner.post('/projects', { name: 'Projeto para edição' });
  const task = await owner.post('/projects/' + project.id + '/tasks', {
    title: 'Tarefa para atualizar',
    priority: 'urgent',
  });
  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await page.getByRole('button', { name: 'Tarefa para atualizar', exact: true }).click();
  const dialog = modal(page);
  await dialog.getByRole('button', { name: 'Editar tarefa' }).click();
  await dialog.getByLabel('Título', { exact: true }).fill('Tarefa atualizada pelo painel');
  await dialog.getByLabel('Status').selectOption('done');
  await dialog.getByLabel('Prioridade').selectOption('low');
  await dialog.getByRole('button', { name: 'Salvar tarefa' }).click();
  await expect(dialog.getByRole('heading', { name: 'Tarefa atualizada pelo painel' })).toBeVisible();
  expect(await (await owner.get('/tasks/' + task.id)).json()).toMatchObject({
    title: 'Tarefa atualizada pelo painel', priority: 'low', status: 'done',
  });

  await dialog.getByRole('button', { name: 'Excluir tarefa', exact: true }).click();
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await expect(dialog.getByRole('heading', { name: 'Tarefa atualizada pelo painel' })).toBeVisible();
  await dialog.getByRole('button', { name: 'Excluir tarefa', exact: true }).click();
  await dialog.getByRole('button', { name: 'Excluir tarefa', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  expect((await owner.get('/tasks/' + task.id)).status()).toBe(404);
  await expect(page.getByRole('button', { name: 'Tarefa atualizada pelo painel' })).toHaveCount(0);

  await page.getByRole('button', { name: /Projeto para edição/ }).click();
  await page.getByRole('button', { name: 'Editar projeto' }).click();
  await dialog.getByLabel('Nome', { exact: true }).fill('Projeto para remoção');
  await dialog.getByRole('button', { name: 'Salvar projeto' }).click();
  await expect(page.getByRole('heading', { name: 'Projeto para remoção' })).toBeVisible();

  await page.getByRole('button', { name: 'Excluir projeto' }).click();
  await dialog.getByRole('button', { name: 'Excluir definitivamente' }).click();
  await expect(page.locator('#notice')).toHaveText('Projeto excluído.');
  expect((await owner.get('/projects/' + project.id)).status()).toBe(404);
});

test('paginates filtered FastAPI task results and exports only the active page', async ({ page, request }) => {
  const owner = await createOwner(request, 'paginacao_browser');
  const project = await owner.post('/projects', { name: 'Projeto para paginação' });
  for (let index = 1; index <= 13; index++) {
    await owner.post('/projects/' + project.id + '/tasks', {
      title: 'Registro paginado ' + String(index).padStart(2, '0'),
    });
  }

  await visitWorkspace(page);
  await enterOwner(page, owner.credentials);
  await page.getByRole('button', { name: /Projeto para paginação/ }).click();
  await expect(page.locator('#task-count')).toHaveText('13 tarefas');
  const navigation = page.getByRole('navigation', { name: 'Páginas de tarefas' });
  await expect(navigation).toContainText('Página 1 de 2');
  await expect(navigation.getByRole('button', { name: 'Anterior' })).toBeDisabled();
  await expect(page.locator('#tasks article')).toHaveCount(12);

  await navigation.getByRole('button', { name: 'Próxima' }).click();
  await expect(navigation).toContainText('Página 2 de 2');
  await expect(navigation.getByRole('button', { name: 'Próxima' })).toBeDisabled();
  await expect(page.locator('#tasks article')).toHaveCount(1);
  const title = await page.locator('#tasks .task-link').textContent();

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar página CSV' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe('taskflow-tarefas.csv');
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const csv = Buffer.concat(chunks).toString('utf8');
  expect(csv).toContain('"' + title + '"');
  expect(csv.trim().split('\r\n')).toHaveLength(2);
});

test('API validation rejects an invalid login without switching to demo', async ({ page }) => {
  await page.goto(WORKSPACE);
  const account = page.getByRole('button', { name: 'Entrar', exact: true });
  await account.click();
  const dialog = modal(page);
  await dialog.getByLabel('Usuário ou e-mail').fill('nonexistent-browser');
  await dialog.getByLabel('Senha').fill('test-only-password');
  await dialog.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Usuário, e-mail ou senha inválidos.');
  await expect(page.locator('#mode')).toHaveText('API conectada');
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  await expect(account).toBeFocused();
});
