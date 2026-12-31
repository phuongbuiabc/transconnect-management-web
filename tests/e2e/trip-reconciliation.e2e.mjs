import { expect, test } from '@playwright/test';
import { call, login, signIn } from './support.mjs';

// RECON-01: chạy trọn một chuyến qua API tới lúc xuất bến, phần kết thúc và đối chiếu làm trên web.
test('Kết thúc sớm phải ghi lý do; khối đối chiếu nêu chỗ cần kiểm tra', async ({
  page,
  request,
}) => {
  const owner = await login(request, 'owner.songma@e2e.test', 'Operator');
  const driver = await login(request, 'driver1.songma@e2e.test', 'Operator');
  const as = (method, path, data) => call(request, method, path, { token: owner, data });
  const org = (await as('GET', '/operator/context')).memberships[0].organizationId;
  const local = new Date(Date.now() + 7 * 3600_000 + 40 * 60_000).toISOString();
  const [today, time] = [local.slice(0, 10), local.slice(11, 16)];
  const root = `/organizations/${org}/trips`;
  // Chuyến còn dang dở của lần chạy trước giữ xe và tài xế: dọn trong DB test.
  for (const t of await as('GET', `${root}?from=${today}&to=${today}`))
    if (t.source === 'Manual' && (t.status === 'Scheduled' || t.status === 'Departed'))
      await as('POST', `${root}/${t.id}/${t.status === 'Departed' ? 'complete' : 'cancel'}`, {
        reason: 'Dọn chuyến chạy thử',
        version: t.version,
      });

  await signIn(page, 'partner', 'owner.songma@e2e.test');
  await page.goto('/partner/trips');
  await page.getByRole('button', { name: 'Tạo chuyến nhanh' }).click();
  const option = page.getByLabel('1. Tuyến').locator('option', { hasText: /^GB-BACTH ·/ });
  await page.getByLabel('1. Tuyến').selectOption(await option.getAttribute('value'));
  await page.getByLabel('Ngày chạy').fill(today);
  await page.getByLabel('Giờ xuất bến').fill(time);
  await page.getByLabel('3. Xe (tùy chọn)').selectOption({ index: 1 });
  await page.getByLabel('Tài xế chính (tùy chọn)').selectOption({ label: 'Nguyễn Văn Dũng' });
  await page.getByRole('button', { name: 'Tạo chuyến', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Tạo chuyến nhanh' })).toBeVisible();
  const trip = (await as('GET', `${root}?from=${today}&to=${today}`)).find(
    (t) => t.source === 'Manual' && t.status === 'Scheduled',
  );
  const order = await as('POST', `${root}/${trip.id}/transport-order`, {});
  await call(request, 'POST', `/drivers/me/trips/${trip.id}/transport-order/acknowledge`, {
    token: driver,
    data: { version: order.version },
  });

  await page.reload();
  await page
    .getByRole('row', { name: new RegExp(time) })
    .first()
    .getByRole('button', { name: 'Chi tiết' })
    .click();
  const block = page.locator('section.panel', {
    has: page.getByRole('heading', { name: 'Đối chiếu chuyến' }),
  });
  await expect(page.getByRole('button', { name: 'Xuất bến', exact: true })).toBeEnabled();
  await expect(block).toHaveCount(0);

  await page.getByRole('button', { name: 'Xuất bến', exact: true }).click();
  await page.getByLabel(/Số khách thực tế/).fill('3');
  await page.getByRole('button', { name: 'Xác nhận xuất bến' }).click();
  await expect(block).toContainText(/bấm xuất bến \d\d:\d\d: sớm \d+ phút/);
  await expect(block).toContainText('Khai 3 khách, đã soát 0 vé lúc xuất bến: nhiều hơn 3');
  await expect(block.getByText('Cần kiểm tra', { exact: true })).toHaveCount(2);

  await page.getByRole('button', { name: 'Kết thúc chuyến' }).click();
  const confirm = page.getByRole('button', { name: 'Xác nhận kết thúc' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel('Lý do kết thúc sớm').fill('Xe hỏng giữa đường');
  await confirm.click();
  await expect(page.getByText(/^Kết thúc lúc/)).toBeVisible();
  await expect(block).toContainText('Lý do: Xe hỏng giữa đường');
  await expect(block.getByText('Cần kiểm tra', { exact: true })).toHaveCount(3);
  await expect(page.locator('body')).not.toContainText(/vi phạm/i);
  await page.screenshot({ path: '.ui-artifacts/doi-chieu-chuyen.png', fullPage: true });
});
