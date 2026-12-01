import { expect, test } from '@playwright/test';
import { startSmokeServer } from './fixtures/smoke-server.mjs';

test('interacts with an independent local browser fixture', async ({ page }, testInfo) => {
  const fixture = await startSmokeServer();
  const name = 'Playwright smoke';

  try {
    await page.goto(fixture.url);
    await expect(page.getByRole('heading', { name: 'Playwright smoke fixture' })).toBeVisible();
    await expect(page.getByRole('status')).toHaveText('Ready');
    await page.getByRole('textbox', { name: 'Test name' }).fill(name);

    const responsePromise = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.origin === fixture.url && url.pathname === '/api/smoke';
    });
    const consolePromise = page.waitForEvent('console', {
      predicate: message => message.text() === 'smoke form submitted',
    });

    await page.getByRole('button', { name: 'Run check' }).click();
    const response = await responsePromise;
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ name });
    expect((await consolePromise).type()).toBe('info');
    await expect(page.getByRole('status')).toHaveText(`Checked ${name}`);
    await testInfo.attach('smoke screenshot', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    await page.reload();
    await expect(page.getByRole('status')).toHaveText('Ready');
  } finally {
    await fixture.close();
  }
});
