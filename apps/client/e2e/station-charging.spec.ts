import { expect, test, type Page } from '@playwright/test';

const dbName = process.env.STATION_CHARGING_TEST_DATABASE;
const email = process.env.STATION_CHARGING_E2E_EMAIL;
const password = process.env.STATION_CHARGING_E2E_PASSWORD;
const backend = 'http://127.0.0.1:3000';

test.use({ trace: 'off', screenshot: 'off' });

async function login(page: Page, credentials: { email: string; password: string }) {
  await page.locator('#auth-email').fill(credentials.email);
  await page.locator('#auth-password').fill(credentials.password);
  await page.locator('.auth-submit').click();
  await expect(page.getByRole('heading', { name: 'Điều phối giao hàng' })).toBeVisible();
  await page.locator('.drone-list').getByRole('button', { name: /UAV-02/ }).click();
}

test('station charging survives Web reload and can be stopped', async ({ page, request }) => {
  test.skip(!dbName?.startsWith('uav_delivery_charging_isolated_') || !email || !password,
    'Requires isolated charging database and test authentication');
  if (!dbName || !email || !password) return;
  const health = await request.get(backend + '/health');
  expect((await health.json()).databaseName).toBe(dbName);
  const denied = await request.get(backend + '/api/drones/uav-02/charging');
  expect(denied.status()).toBe(401);
  const credentials = { email, password };
  const panel = page.getByRole('region', { name: 'Sạc tại trạm' });
  const chargingValue = panel.getByText(/CHARGING ·/);
  const chargeButton = panel.getByRole('button', { name: 'Sạc pin' });
  const stopButton = panel.getByRole('button', { name: 'Dừng sạc' });
  await page.goto('/');
  await login(page, credentials);
  await expect(chargeButton).toBeEnabled();
  const started = page.waitForResponse(r => r.request().method() === 'POST' &&
    r.url() === backend + '/api/drones/uav-02/charging/sessions');
  await chargeButton.click();
  expect((await started).status()).toBe(201);
  try {
    await expect(chargingValue).toBeVisible();
    await expect(page.getByRole('button', { name: 'Phân công UAV-02' })).toBeDisabled();
    const before = Number((await chargingValue.textContent())?.match(/· ([\d.]+)%/)?.[1]);
    await page.reload();
    await login(page, credentials);
    await expect(chargingValue).toBeVisible();
    await expect.poll(async () => Number((await chargingValue.textContent())?.match(/· ([\d.]+)%/)?.[1])).toBeGreaterThan(before);
    await expect(panel.getByRole('progressbar')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Phân công UAV-02' })).toBeDisabled();
  } finally {
    await expect(stopButton).toBeEnabled();
    const stopped = page.waitForResponse(r => r.request().method() === 'POST' && r.url().endsWith('/stop'));
    await stopButton.click();
    const response = await stopped;
    expect(response.ok()).toBe(true);
    expect((await response.json()).status).toBe('STOPPED');
    await expect(chargeButton).toBeEnabled();
    await page.getByRole('button', { name: 'Đăng xuất' }).click();
    await expect(page.locator('#auth-email')).toBeVisible();
  }
});
