import { expect, test, type Page } from '@playwright/test';

const backend = 'http://127.0.0.1:3000';
const email = process.env.UAV_E2E_EMAIL;
const password = process.env.UAV_E2E_PASSWORD;

// Authenticated network traces can contain access and refresh tokens.
test.use({ trace: 'off' });

async function login(page: Page, credentials: { email: string; password: string }) {
  await expect(page.locator('#auth-email')).toBeVisible();
  await page.evaluate(({ email, password }) => {
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setValue) throw new Error('Input setter unavailable');
    for (const [id, value] of [['auth-email', email], ['auth-password', password]]) {
      const field = document.getElementById(id);
      if (!(field instanceof HTMLInputElement)) throw new Error('Login input unavailable');
      setValue.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
  }, credentials);
  await page.locator('.auth-submit').click();
  await expect(page.getByRole('heading', { name: 'Điều phối giao hàng' })).toBeVisible();
}

for (const { droneId, fixtureId } of [
  { droneId: 'uav-02', fixtureId: process.env.UAV_E2E_SOFTWARE_MISSION_ID },
  { droneId: 'uav-03', fixtureId: process.env.UAV_E2E_SOFTWARE_MISSION_03_ID },
  { droneId: 'uav-01', fixtureId: process.env.UAV_E2E_HARDWARE_MISSION_ID },
]) {
  test(`reload restores the active ${droneId} test mission`, async ({ page }) => {
    test.skip(!email || !password || !fixtureId, 'Requires credentials and an active test Mission ID');
    if (!email || !password || !fixtureId) return;

    const credentials = { email, password };
    const health = await fetch(`${backend}/health`);
    expect(health.ok).toBe(true);
    const isolated = process.env.STATION_CHARGING_TEST_DATABASE;
    const expectedDb = /^uav_delivery_charging_isolated_[a-z0-9_]+$/.test(isolated || '') ? isolated : 'uav_delivery_phase3_test';
    expect((await health.json()).databaseName).toBe(expectedDb);
    const loginResponse = await fetch(`${backend}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
    });
    expect(loginResponse.ok, 'API login succeeded').toBe(true);
    const { accessToken, refreshToken } = await loginResponse.json();

    async function execution() {
      const response = await fetch(`${backend}/api/missions/${encodeURIComponent(fixtureId!)}/execution`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      expect(response.ok, 'Execution read succeeded').toBe(true);
      return response.json();
    }
    async function expectMissionOnScreen() {
      await page.getByRole('button', { name: new RegExp(droneId, 'i') }).first().click();
      await expect(page.locator('.mission-id')).toHaveText(fixtureId!);
    }

    try {
      await page.goto('/');
      await login(page, credentials);
      await expectMissionOnScreen();
      const before = await execution();
      expect(before.drone_id).toBe(droneId);
      expect(before.execution_status).toBe('ACTIVE');
      expect(['TAKEOFF', 'EN_ROUTE', 'PAUSED', 'RETURNING']).toContain(before.snapshot.flightState);

      await page.reload();
      await login(page, credentials);
      await expectMissionOnScreen();
      const after = await execution();
      expect(after.mission_id).toBe(before.mission_id);
      expect(after.execution_status).toBe('ACTIVE');
      expect(after.revision).toBeGreaterThanOrEqual(before.revision);
      expect(after.snapshot.simTimeSec).toBeGreaterThanOrEqual(before.snapshot.simTimeSec);
      expect(after.snapshot.batteryPct).toBeLessThanOrEqual(before.snapshot.batteryPct);
      if (before.snapshot.flightState === 'PAUSED') {
        expect(after.snapshot.flightState).toBe('PAUSED');
        expect(after.snapshot.position).toEqual(before.snapshot.position);
      }
    } finally {
      const logout = page.locator('.auth-account button');
      try {
        if (await logout.isVisible()) {
          await logout.click();
          await expect(page.locator('#auth-email')).toBeVisible();
        }
      } finally {
        await fetch(`${backend}/api/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
      }
    }
  });
}
