import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { expectNoHorizontalOverflow, modal, visitWorkspace } from './browser-helpers.js';

async function violations(page) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return result.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) }));
}

async function doubleComputedText(page, includeDocument = false) {
  await page.evaluate((wholeDocument) => {
    const elements = [...document.querySelectorAll(wholeDocument ? 'html, body, body *' : 'body *')];
    for (const element of elements) element.style.removeProperty('font-size');
    const sizes = elements.map((element) => Number.parseFloat(getComputedStyle(element).fontSize));
    for (const [index, element] of elements.entries()) {
      element.style.fontSize = sizes[index] * 2 + 'px';
    }
  }, includeDocument);
}

test('landing loads the local scene lazily and publishes all links and content without motion', async ({ page }) => {
  const local = new Set();
  const outside = [];
  page.on('request', (request) => {
    if (new URL(request.url()).hostname === '127.0.0.1') local.add(new URL(request.url()).pathname);
    else outside.push(request.url());
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/web/');
  const scene = page.locator('.scene-fallback');
  await expect(scene).toBeVisible();
  await expect(page.locator('.scene-live')).toHaveCount(0);
  expect(local.has('/web/scene.js')).toBe(false);
  expect(outside).toEqual([]);
  expect(await violations(page)).toEqual([]);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.reload();
  await expect(page.locator('.scene-live')).toBeVisible();
  await expect(page.locator('.deck')).toHaveCount(3);
  expect(local.has('/web/scene.js')).toBe(true);
  await page.locator('#tour').scrollIntoViewIfNeeded();
  await expect(page.locator('[data-reveal]').first()).toHaveClass(/revealed/);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(scene).toBeVisible();
});

test('keyboard navigation shows skip focus, scopes the modal and returns focus on Escape', async ({ page }) => {
  await page.route('**/health', (route) => route.abort());
  await visitWorkspace(page, 'Demonstração offline');
  expect(await violations(page)).toEqual([]);

  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Pular para o painel' });
  await expect(skip).toBeFocused();
  const focus = await skip.evaluate((element) => ({
    style: getComputedStyle(element).outlineStyle,
    width: getComputedStyle(element).outlineWidth,
  }));
  expect(focus).toEqual({ style: 'solid', width: '3px' });
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  const trigger = page.getByRole('button', { name: 'Novo projeto' });
  await trigger.focus();
  await page.keyboard.press('Enter');
  const dialog = modal(page);
  await expect(dialog.getByRole('heading')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(dialog.getByRole('button', { name: 'Fechar' })).toBeFocused();
  expect(await violations(page)).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('360px with full-document text doubled fits the landing and workflow heading', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/web/');
  await doubleComputedText(page, true);
  await expectNoHorizontalOverflow(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.getByRole('heading', { name: 'Cada entrega tem um caminho.' }).scrollIntoViewIfNeeded();
  await expectNoHorizontalOverflow(page);
});

test('360px with each rendered font doubled fits the filters, board and task editor', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('**/health', (route) => route.abort());
  await visitWorkspace(page, 'Demonstração offline');
  await page.getByRole('button', { name: 'Quadro' }).click();
  await expect(page.getByRole('region', { name: 'Em andamento' })).toBeVisible();
  await doubleComputedText(page);
  await expectNoHorizontalOverflow(page);

  await page.getByRole('button', { name: /Operação Aurora/ }).click();
  await page.getByRole('button', { name: 'Nova tarefa' }).click();
  const dialog = modal(page);
  await doubleComputedText(dialog.page());
  await expectNoHorizontalOverflow(page);
  const field = dialog.getByLabel('Título', { exact: true });
  await field.fill('Com texto ampliado');
  await expect(field).toHaveValue('Com texto ampliado');
});

test('when JavaScript is disabled the landing keeps its local static illustration and readable tour', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('/web/');
    await expect(page.locator('.scene-fallback')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Cada entrega tem um caminho.' })).toBeVisible();
    await page.getByRole('link', { name: 'Entrar no painel' }).click();
    await expect(page.locator('noscript p')).toContainText('O painel precisa de JavaScript.');
  } finally {
    await context.close();
  }
});
