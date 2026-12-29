import { expect, test } from '@playwright/test';
import { signIn } from './support.mjs';

test('Admin xem chuyến theo trang, có tên nhà xe, nút tuần không bị kéo cao', async ({ page }) => {
  await signIn(page, 'admin', 'admin@e2e.test');
  await page.goto('/admin/trips');
  await expect(page.getByRole('columnheader', { name: 'Nhà xe' }).first()).toBeVisible();
  const rows = page.locator('tbody tr');
  await expect(rows).toHaveCount(20);
  await expect(rows.first().locator('td').nth(1)).not.toHaveText('—');
  const first = await rows.first().innerText();
  await page.getByRole('button', { name: 'Trang sau' }).click();
  await expect(rows.first()).not.toHaveText(first);
  const box = await page.getByRole('button', { name: /Tuần sau/ }).boundingBox();
  expect(box.height).toBeLessThan(56);
});

test('Nhà xe xem chuyến theo trang; đổi bộ lọc thì về trang 1', async ({ page }) => {
  await signIn(page, 'partner', 'owner.songma@e2e.test');
  await page.goto('/partner/trips');
  await expect(page.locator('tbody tr')).toHaveCount(20);
  await page.getByRole('button', { name: 'Trang sau' }).click();
  const current = page.locator('.page-number');
  await expect(current).toHaveText('2');
  await page.getByLabel('Trạng thái').selectOption('Scheduled');
  await expect(current).toHaveText('1');
});
