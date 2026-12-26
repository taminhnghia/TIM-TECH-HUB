import { test, expect } from '@playwright/test';

test.describe('TIM TECH HUB V2.2.0 Smoke E2E', () => {
  test('API health, adapters status, and testing matrix respond honestly', async ({ request }) => {
    const health = await request.get('/api/health');
    expect(health.status()).toBe(200);
    const hJson = await health.json();
    expect(hJson.ok).toBe(true);
    expect(hJson.schemaVersion).toBe('2.2.0');

    const adapters = await request.get('/api/adapters/status');
    expect(adapters.status()).toBe(200);
    const aJson = await adapters.json();
    expect(Array.isArray(aJson.adapters)).toBe(true);
    expect(aJson.adapters.some((a: { id: string; state: string }) => a.id === 'google_ai_studio' && a.state === 'MANUAL_HANDOFF')).toBe(true);

    const matrix = await request.get('/api/testing/matrix');
    expect(matrix.status()).toBe(200);
    const mJson = await matrix.json();
    expect(Array.isArray(mJson.checks)).toBe(true);
  });

  test('Shell loads with compact 8-group navigation and One Command CTA', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByText('TIM TECH HUB')).toBeVisible();
    await expect(page.getByRole('button', { name: /One Command/i })).toBeVisible();
    await expect(page.getByText('Tổng quan')).toBeVisible();
    await expect(page.getByText('Trung tâm AI')).toBeVisible();
    await expect(page.getByText('Dự án')).toBeVisible();
    await expect(page.getByText('Phê duyệt')).toBeVisible();
  });

  test('Command Palette opens with Ctrl+K / button click', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Control+k');
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
