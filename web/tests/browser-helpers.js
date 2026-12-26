import { expect } from '@playwright/test';

export const WORKSPACE = '/web/workspace.html';

export async function visitWorkspace(page, mode = 'API conectada') {
  await page.goto(WORKSPACE);
  await expect(page.locator('#mode')).toHaveText(mode);
  await expect(page.getByRole('button', {
    name: mode === 'Demonstração offline' ? 'Novo projeto' : 'Entrar', exact: true,
  })).toBeVisible();
}

export function modal(page) {
  return page.getByRole('dialog');
}

export async function createProject(page, name, description = '') {
  await page.getByRole('button', { name: 'Novo projeto' }).click();
  const dialog = modal(page);
  await dialog.getByLabel('Nome', { exact: true }).fill(name);
  if (description) await dialog.getByLabel('Descrição').fill(description);
  await dialog.getByRole('button', { name: 'Criar projeto' }).click();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

export async function createTask(page, { title, description, status, priority, deadline, assignSelf = false }) {
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialog = modal(page);
  await dialog.getByLabel('Título', { exact: true }).fill(title);
  if (description) await dialog.getByLabel('Descrição').fill(description);
  if (status) await dialog.getByLabel('Status').selectOption(status);
  if (priority) await dialog.getByLabel('Prioridade').selectOption(priority);
  if (deadline) await dialog.getByLabel('Prazo (UTC)').fill(deadline);
  if (assignSelf) await dialog.getByRole('button', { name: 'Atribuir a mim' }).click();
  await dialog.getByRole('button', { name: 'Criar tarefa' }).click();
  await expect(dialog).not.toBeVisible();
}

export async function changeFilters(page, values) {
  const filters = page.locator('#task-filters');
  if (values.search !== undefined) await filters.getByLabel('Título ou descrição').fill(values.search);
  if (values.status !== undefined) await filters.getByLabel('Status').selectOption(values.status);
  if (values.priority !== undefined) await filters.getByLabel('Prioridade').selectOption(values.priority);
  if (values.assignee !== undefined) await filters.getByLabel('ID do responsável').fill(values.assignee);
  if (values.tag !== undefined) await filters.getByLabel('Etiqueta').selectOption(values.tag);
  await filters.getByRole('button', { name: 'Aplicar filtros' }).click();
}

export async function apiPost(request, path, data, options = {}) {
  const response = await request.post(path, { ...options, data });
  expect(response.ok(), path + ' returned ' + response.status()).toBe(true);
  return response.json();
}

export async function ownerSession(request, credentials) {
  const { access_token: token } = await apiPost(request, '/auth/login', credentials);
  const headers = { Authorization: 'Bearer ' + token };
  return {
    credentials,
    post: (path, data) => apiPost(request, path, data, { headers }),
    get: (path) => request.get(path, { headers }),
  };
}

export async function createOwner(request, username) {
  const password = 'test-workspace-password';
  await apiPost(request, '/auth/register', { username, password, email: username + '@example.test' });
  return ownerSession(request, { username, password });
}

export async function enterOwner(page, { username, password }) {
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  const form = modal(page);
  await form.getByLabel('Usuário ou e-mail').fill(username);
  await form.getByLabel('Senha', { exact: true }).fill(password);
  await form.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Conta: ' + username })).toBeVisible();
}

export async function expectNoHorizontalOverflow(page) {
  const layout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    dialog: document.querySelector('dialog[open]')?.scrollWidth ?? 0,
    dialogClient: document.querySelector('dialog[open]')?.clientWidth ?? 0,
  }));
  expect(layout.document).toBeLessThanOrEqual(layout.viewport + 1);
  expect(layout.body).toBeLessThanOrEqual(layout.viewport + 1);
  expect(layout.dialog).toBeLessThanOrEqual(layout.dialogClient + 1);
}
