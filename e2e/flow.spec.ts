import { randomUUID } from 'node:crypto';
import { expect, test, type Browser, type Page } from '@playwright/test';

async function signIn(browser: Browser, name: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(`${name.toLowerCase()}-${randomUUID()}@example.com`);
  await page.getByRole('button', { name: 'Sign in' }).click();
  return page;
}

async function nav(page: Page, label: string) {
  await page
    .getByRole('navigation', { name: 'Main' })
    .filter({ visible: true })
    .getByRole('link', { name: label })
    .click();
}

test('two flatmates run a month together', async ({ browser }, testInfo) => {
  const flatName = `Flat ${testInfo.project.name}`;

  // Arif creates a flat in a new building
  const arif = await signIn(browser, 'Arif');
  await expect(arif.getByRole('heading', { name: 'Create a new flat' })).toBeVisible();
  await arif.getByRole('button', { name: '+ My building is not listed' }).click();
  await arif.getByLabel('Building name').fill(`Rose Villa ${testInfo.project.name}`);
  await arif.getByLabel('Building address').fill('12 Lake Road');
  await arif.getByLabel('Area').fill('Dhanmondi');
  await arif.getByLabel('Flat name or number').fill(flatName);
  await arif.getByRole('button', { name: 'Create flat' }).click();
  await expect(arif.getByRole('heading', { name: 'Hi, Arif' })).toBeVisible();
  await expect(arif.getByText('Meal manager this month:')).toContainText('You');

  // Arif shares the invite code; Bappy joins
  await nav(arif, 'Flat');
  const code = (await arif.locator('.invite-code').textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

  const bappy = await signIn(browser, 'Bappy');
  await bappy.getByLabel('Invite code').fill(code.toLowerCase());
  await bappy.getByRole('button', { name: 'Join' }).click();
  await expect(bappy.getByRole('heading', { name: 'Hi, Bappy' })).toBeVisible();

  // Bappy sets 2 meals for today
  const inc = bappy.getByRole('button', { name: /^Increase meals on/ }).first();
  await inc.click();
  await inc.click();
  await inc.click();
  await inc.click();
  await expect(
    bappy
      .getByRole('group', { name: /^meals on/ })
      .first()
      .locator('output'),
  ).toHaveText('2');

  // Arif (manager) records a deposit from Bappy and a bazar cost
  await nav(arif, 'Bazar');
  await arif.getByRole('tab', { name: 'Deposits' }).click();
  await arif.locator('select[name="userId"]').selectOption({ label: 'Bappy' });
  await arif.getByLabel(/^Amount/).fill('2000');
  await arif.getByRole('button', { name: 'Save deposit' }).click();
  await expect(arif.locator('.entry-list')).toContainText('Bappy');

  await arif.getByRole('tab', { name: 'Costs' }).click();
  await arif.getByLabel('What did you buy?').fill('Rice and fish');
  await arif.getByLabel(/^Amount/).fill('600');
  await arif.getByRole('button', { name: 'Add cost' }).click();
  await expect(arif.locator('.entry-list')).toContainText('Rice and fish');

  // Meal rate = 600 / 2 meals = 300, Bappy's balance = 2000 - 600 = 1400
  await bappy.reload();
  await expect(bappy.locator('.stat', { hasText: 'Meal rate' })).toContainText('৳300');
  await expect(bappy.locator('.stat', { hasText: 'I get back' })).toContainText('৳1,400');

  // Bappy cannot record deposits (not the manager)
  await nav(bappy, 'Bazar');
  await bappy.getByRole('tab', { name: 'Deposits' }).click();
  await expect(bappy.getByText('Give your deposit to the meal manager')).toBeVisible();

  // Bappy posts a To-Let listing, Arif sees it
  await nav(bappy, 'To-Let');
  await bappy.getByRole('link', { name: 'Post' }).click();
  await bappy.getByLabel('Title').fill(`Seat available ${testInfo.project.name}`);
  await bappy.getByLabel('Rent per month (৳)').fill('3500');
  await bappy.getByLabel('Contact phone').fill('01711000000');
  await bappy.getByRole('button', { name: 'Publish' }).click();
  await expect(bappy.getByText(`Seat available ${testInfo.project.name}`)).toBeVisible();

  await nav(arif, 'To-Let');
  await expect(arif.getByText(`Seat available ${testInfo.project.name}`)).toBeVisible();
  await expect(arif.getByRole('link', { name: 'Call' }).first()).toHaveAttribute(
    'href',
    'tel:01711000000',
  );

  await testInfo.attach('home', {
    body: await bappy.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
});

test('signed-out users cannot reach the app or the API', async ({ page, request }) => {
  await page.goto('/meals');
  await expect(page).toHaveURL(/\/login$/);
  const res = await request.get('/api/flat');
  expect(res.status()).toBe(401);
  const csrf = await request.post('/api/auth/dev', { data: { name: 'X', email: 'x@example.com' } });
  expect(csrf.status()).toBe(403);
});
