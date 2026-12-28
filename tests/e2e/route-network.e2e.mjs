import { expect, test } from '@playwright/test';

// Tài khoản hư cấu của DB TransConnectE2E, xem TransConnect-Backend/testdata/e2e/README.md.
const API = 'http://localhost:5268';
const PASSWORD = 'E2e@123456';

async function call(request, method, path, { token, data, status = 200 } = {}) {
  const response = await request.fetch(API + path, {
    method,
    data,
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  expect(response.status(), method + ' ' + path + ' ' + (await response.text())).toBe(status);
  return (await response.json()).data;
}

async function login(request, email, accountGroup) {
  const data = await call(request, 'POST', '/auth/login', {
    data: { email, password: PASSWORD, accountGroup },
  });
  return data.accessToken;
}

async function signIn(page, portal, email) {
  await page.goto('/login/' + portal);
  if (portal === 'admin') await page.locator('#email').selectOption('other');
  await page.locator(portal === 'admin' ? '#system-email' : '#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/login/);
}

async function stationId(request, token, code) {
  const page = await call(request, 'GET', '/locations/admin/shared?pageSize=100', { token });
  return page.items.find((x) => x.stationCode === code).id;
}

test('TC-NET-001/002/003 admin thêm tuyến chuẩn, nhà xe chọn và công bố', async ({
  page,
  request,
}) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const admin = await login(request, 'admin@e2e.test', 'InternalAdmin');
  const existing = await call(
    request,
    'GET',
    '/official-routes/admin?search=2936.1609&pageSize=100',
    {
      token: admin,
    },
  );
  const used = existing.items.map((x) => x.code.at(-1));
  const letter = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((x) => !used.includes(x));
  const code = '2936.1609.' + letter;

  await signIn(page, 'admin', 'admin@e2e.test');
  await page.getByRole('link', { name: 'Tuyến chuẩn' }).click();
  await expect(page.getByRole('button', { name: 'Sửa tuyến 2936.1105.A' })).toBeVisible();
  await page.getByRole('button', { name: 'Thêm tuyến chuẩn' }).click();
  const form = page.getByRole('form', { name: 'Thêm tuyến chuẩn' });
  await form.getByLabel('Mã tuyến').fill(code);
  await form.getByLabel('Tên tuyến').fill('Yên Nghĩa - Nga Sơn ' + letter);
  await form.getByLabel('Cự ly (km)').fill('130');
  await form.getByLabel('Bến thứ nhất').fill('Yên Nghĩa');
  await form.getByRole('button', { name: /^Chọn .*Yên Nghĩa/ }).click();
  await form.getByLabel('Bến thứ hai').fill('Nga Sơn');
  await form.getByRole('button', { name: /^Chọn .*Nga Sơn/ }).click();
  await form.getByLabel('Nguồn văn bản').fill('Dữ liệu test đầu cuối');
  await form.getByRole('button', { name: 'Lưu tuyến chuẩn' }).click();
  await expect(form).toBeHidden();
  await page.getByPlaceholder('Mã tuyến hoặc tên bến…').fill(code);
  await expect(page.getByRole('button', { name: 'Sửa tuyến ' + code })).toBeVisible();

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await signIn(page, 'partner', 'owner.songma@e2e.test');
  await page.goto('/partner/routes');
  const create = page.getByRole('button', { name: 'Tạo tuyến' });
  await expect(create).toBeDisabled();
  await page.getByLabel('Tìm tuyến chuẩn').fill(code);
  await page.getByRole('button', { name: 'Chọn tuyến ' + code }).click();
  await page.getByLabel('Mã nội bộ').fill('E2E-' + Date.now().toString(36).toUpperCase());
  await create.click();
  await page.getByRole('button', { name: /^Điền .*Yên Nghĩa → / }).click();
  await page.getByRole('button', { name: 'Bỏ điểm' }).last().click();
  await expect(page.getByText('Chưa đủ điều kiện công bố:')).toBeVisible();

  // Sai bến cuối: giao diện báo trước, không cho công bố.
  await page.getByLabel('Thêm điểm dừng').fill('Sầm Sơn');
  await page.getByRole('button', { name: 'Thêm', exact: true }).first().click();
  await expect(page.getByText(new RegExp('Tuyến ' + code + ' phải bắt đầu'))).toBeVisible();
  await page.getByRole('button', { name: 'Bỏ điểm' }).last().click();
  await page.getByLabel('Thêm điểm dừng').fill('Nga Sơn');
  await page.getByRole('button', { name: 'Thêm', exact: true }).first().click();
  await page.getByRole('button', { name: 'Lưu bản nháp' }).click();
  await expect(page.getByText('Có thay đổi chưa lưu.')).toBeHidden();
  await page.getByRole('button', { name: /^Công bố bản/ }).click();
  await expect(page.getByRole('heading', { name: /^Bản đang công bố/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('TC-NET-002/013 khách thấy các tuyến khác mã trên đoạn chung và không trùng ghế', async ({
  request,
}) => {
  const admin = await login(request, 'admin@e2e.test', 'InternalAdmin');
  const [from, to] = [
    await stationId(request, admin, '2911'),
    await stationId(request, admin, '9011'),
  ];
  const [one, two] = [
    await login(request, 'khach01@e2e.test', 'Customer'),
    await login(request, 'khach02@e2e.test', 'Customer'),
  ];
  const day = new Date(Date.now() + 7 * 3600_000 + 2 * 86400_000).toISOString().slice(0, 10);
  const found = await call(
    request,
    'GET',
    `/trips/search?fromLocationId=${from}&toLocationId=${to}&date=${day}`,
    { token: one },
  );
  const trips = Array.isArray(found) ? found : found.items;
  expect(new Set(trips.map((x) => x.officialRouteCode)).size).toBeGreaterThan(1);

  const offer = trips.find((x) => x.participationMode === 'InstantBooking' && x.bookable);
  const { stops } = await call(request, 'GET', `/trips/${offer.tripId}/offer`, { token: one });
  const [a, last] = [stops[0].sequence, stops.at(-1).sequence];
  const { seats } = await call(
    request,
    'GET',
    `/trips/${offer.tripId}/seats?from=${a}&to=${last}`,
    {
      token: one,
    },
  );
  const seat = seats.find((x) => x.state === 'Available').label;
  const book = (token, toSequence, status) =>
    call(request, 'POST', '/bookings', {
      token,
      status,
      data: {
        tripId: offer.tripId,
        fromSequence: a,
        toSequence,
        seats: [seat],
        passengerCount: 1,
        contactName: 'Khách đầu cuối',
        contactPhone: '0900005999',
      },
    });
  const held = await book(one, last);
  await book(two, stops[1].sequence, 409);
  await call(request, 'POST', `/bookings/me/${held.code}/cancel`, {
    token: one,
    data: { version: held.version, reason: 'Dọn dữ liệu test' },
  });
});
