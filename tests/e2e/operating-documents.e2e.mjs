import { expect, test } from '@playwright/test';
import { API, call, login, signIn } from './support.mjs';

// DOC-01, chạy với Host E2E đã nạp dữ liệu. Tài khoản hư cấu.
const PDF = { mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 giấy giả lập đầu cuối') };
const day = (offset) =>
  new Date(Date.now() + 7 * 3600_000 + offset * 86400_000).toISOString().slice(0, 10);

async function switchTo(page, portal, email) {
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await signIn(page, portal, email);
}

async function organization(request, token) {
  const context = await call(request, 'GET', '/operator/context', { token });
  return context.memberships[0].organizationId;
}

test('TC-DOC-001/002/003/004 nộp, từ chối có lý do, nộp lại, duyệt', async ({ page, request }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Tuyến chuẩn chưa có giấy của nhà xe này để chạy lại được nhiều lần.
  const owner = await login(request, 'owner.songma@e2e.test', 'Operator');
  const org = await organization(request, owner);
  const { documents } = await call(request, 'GET', `/organizations/${org}/operating-documents`, {
    token: owner,
  });
  const used = new Set(documents.map((x) => x.subjectId));
  const catalog = await call(request, 'GET', '/official-routes?pageSize=100', { token: owner });
  const route = catalog.items.find((x) => !used.has(x.id));
  const number = 'E2E-' + Date.now().toString(36).toUpperCase();

  async function submit(suffix) {
    const form = page.getByRole('form', { name: 'Nộp giấy tờ' });
    await form.getByLabel('Loại giấy tờ').selectOption('ROUTE_PERMIT');
    await form.getByLabel('Tìm tuyến chuẩn').fill(route.code);
    await form.getByRole('button', { name: 'Chọn tuyến ' + route.code }).click();
    await form.getByLabel('Số giấy tờ').fill(number + suffix);
    await form.getByLabel('Ngày cấp').fill(day(-10));
    await form.getByLabel('Nơi cấp').fill('Sở Xây dựng (giả lập)');
    await form.getByLabel('File giả lập').setInputFiles({ name: 'giay.pdf', ...PDF });
    await expect(form.getByRole('button', { name: 'Nộp giấy tờ' })).toBeDisabled();
    await form.getByLabel(/chỉ chứa dữ liệu giả lập/).check();
    await form.getByRole('button', { name: 'Nộp giấy tờ' }).click();
    await expect(page.getByRole('row', { name: new RegExp(number + suffix) })).toContainText(
      'Chờ duyệt',
    );
  }
  async function open(suffix) {
    await page.getByRole('link', { name: 'Giấy tờ' }).click();
    await page.getByRole('button', { name: 'Mở giấy ' + number + suffix }).click();
    return page.getByRole('region', { name: 'Chi tiết giấy tờ' });
  }

  await signIn(page, 'partner', 'owner.songma@e2e.test');
  await page.getByRole('link', { name: 'Giấy tờ' }).click();
  await submit('-1');

  await switchTo(page, 'admin', 'admin@e2e.test');
  let detail = await open('-1');
  await expect(detail).toContainText(route.code);
  await expect(detail.getByRole('button', { name: 'Từ chối' })).toBeDisabled();
  await detail.getByLabel('Ghi chú').fill('Ảnh mờ');
  await detail.getByRole('button', { name: 'Từ chối' }).click();
  // Nút cũng mang chữ "Từ chối": chờ nút biến mất mới chắc máy chủ đã ghi xong.
  await expect(detail.getByRole('button', { name: 'Từ chối' })).toHaveCount(0);
  await expect(detail).toContainText('Từ chối');

  await switchTo(page, 'partner', 'owner.songma@e2e.test');
  await page.getByRole('link', { name: 'Giấy tờ' }).click();
  await expect(page.getByRole('row', { name: new RegExp(number + '-1') })).toContainText('Ảnh mờ');
  await submit('-2');

  await switchTo(page, 'admin', 'admin@e2e.test');
  detail = await open('-2');
  await expect(detail).toContainText('Bản 2');
  const download = page.waitForEvent('download');
  await detail.getByRole('button', { name: 'Tải file' }).click();
  expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
  await detail.getByRole('button', { name: 'Duyệt hồ sơ' }).click();
  await expect(detail).toContainText('VieGo đã duyệt hồ sơ');
  expect(errors).toEqual([]);
});

test('TC-DOC-006 phù hiệu hết hạn ngày nào thì còn phân công được tới hết ngày đó', async ({
  request,
}) => {
  const [admin, owner] = [
    await login(request, 'admin@e2e.test', 'InternalAdmin'),
    await login(request, 'owner.songma@e2e.test', 'Operator'),
  ];
  const org = await organization(request, owner);
  const base = `/organizations/${org}`;
  const vehicles = await call(request, 'GET', base + '/vehicles', { token: owner });
  const vehicle = vehicles.at(-1);
  const response = await request.fetch(`${API}${base}/operating-documents`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + owner },
    multipart: {
      documentType: 'VEHICLE_BADGE',
      subjectId: vehicle.vehicleId,
      number: 'PH-' + Date.now(),
      issuedOn: day(-10),
      issuedBy: 'Sở (giả lập)',
      expiresOn: day(6),
      syntheticDataConfirmed: 'true',
      file: { name: 'ph.pdf', ...PDF },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  const badge = (await response.json()).data;
  await call(request, 'POST', `/operating-documents/admin/${badge.id}/review`, {
    token: admin,
    data: { decision: 'Approved', version: badge.version },
  });
  const routes = await call(request, 'GET', base + '/routes', { token: owner });
  const route = routes.find((x) => x.officialRoute && x.currentRevisionId);
  for (const [offset, status] of [
    [5, 200],
    [6, 200],
    [7, 400],
  ]) {
    const trip = await call(request, 'POST', base + '/trips', {
      token: owner,
      data: {
        routeId: route.id,
        serviceDate: day(offset),
        departureTime: '00:30',
        participationMode: 'InformationOnly',
      },
    });
    await call(request, 'PUT', `${base}/trips/${trip.id}/vehicle`, {
      token: owner,
      status,
      data: { vehicleId: vehicle.vehicleId, version: trip.version },
    });
    const current = await call(request, 'GET', `${base}/trips/${trip.id}`, { token: owner });
    await call(request, 'POST', `${base}/trips/${trip.id}/cancel`, {
      token: owner,
      data: { reason: 'Dọn dữ liệu test', version: current.version },
    });
  }
});

test('TC-DOC-007/008/009/010 cảnh báo thu hồi, chặn nhà xe khác, chặn file xấu', async ({
  page,
  request,
}) => {
  const [a, b] = [
    await login(request, 'owner.songma@e2e.test', 'Operator'),
    await login(request, 'owner.hacthanh@e2e.test', 'Operator'),
  ];
  const orgB = await organization(request, b);
  await call(request, 'GET', `/organizations/${orgB}/operating-documents`, {
    token: a,
    status: 404,
  });
  await call(request, 'GET', '/operating-documents/admin', { token: a, status: 403 });
  await call(request, 'GET', '/operating-documents/admin', { status: 401 });
  // Kestrel thật: file quá 8 MB nhận 400 có giải thích. Trên 16 MB server ngắt giữa chừng.
  for (const [name, buffer] of [
    ['a.pdf', Buffer.from('MZ không phải pdf')],
    ['a.pdf', Buffer.concat([PDF.buffer, Buffer.alloc(9 * 1024 * 1024)])],
    ['a.pdf', Buffer.concat([PDF.buffer, Buffer.alloc(15 * 1024 * 1024)])],
  ]) {
    const response = await request.fetch(`${API}/organizations/${orgB}/operating-documents`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + b },
      multipart: {
        documentType: 'TRANSPORT_LICENCE',
        number: 'X',
        issuedOn: day(-1),
        issuedBy: 'Sở',
        syntheticDataConfirmed: 'true',
        file: { name, mimeType: 'application/pdf', buffer },
      },
    });
    expect(response.status(), await response.text()).toBe(400);
  }

  // Dữ liệu E2E có sẵn một giấy bị thu hồi.
  await signIn(page, 'admin', 'admin@e2e.test');
  await page.getByRole('link', { name: 'Giấy tờ' }).click();
  await expect(page.getByRole('region', { name: 'Giấy tờ cần chú ý' })).toContainText(
    'đã bị thu hồi',
  );
});

test('TC-DOC-005 duyệt dịch vụ xe khách mới cần giấy phép vận tải được duyệt', async ({
  page,
  request,
}) => {
  // Mỗi lần chạy tạo một nhà xe mới để làm lại được.
  const stamp = Date.now();
  const email = `owner.doc005.${stamp}@e2e.test`;
  const phone = '09' + String(stamp).slice(-8);
  const name = 'Nhà xe thử ' + stamp;
  await call(request, 'POST', '/auth/register', {
    data: {
      accountGroup: 'Operator',
      email,
      password: 'E2e@123456',
      fullName: 'Chủ xe thử',
      phoneNumber: phone,
    },
  });
  const applicant = await login(request, email, 'Operator');
  const { id: org } = await call(request, 'POST', '/organizations', {
    token: applicant,
    data: {
      name,
      registrationNumber: String(stamp).slice(-10),
      requestedServiceTypes: ['FIXED_ROUTE_COACH'],
      legalEntityType: 'Enterprise',
      registeredAddress: 'Số 1',
      contactPhone: phone,
      contactEmail: email,
    },
  });
  const admin = await login(request, 'admin@e2e.test', 'InternalAdmin');
  await call(request, 'POST', `/organizations/${org}/review`, {
    token: admin,
    data: { approved: true, note: 'Test' },
  });

  await signIn(page, 'admin', 'admin@e2e.test');
  await page.goto('/admin/services');
  await page.getByPlaceholder('Tên đơn vị hoặc mã số thuế…').fill(name);
  await page
    .getByRole('row', { name: new RegExp(name) })
    .getByRole('link')
    .click();
  const approve = async () => {
    await page.getByRole('button', { name: 'Duyệt dịch vụ' }).click();
    await page.getByRole('button', { name: 'Xác nhận' }).click();
  };
  await approve();
  await expect(page.getByRole('alert')).toContainText('giấy phép kinh doanh vận tải');

  const owner = await login(request, email, 'Operator');
  const response = await request.fetch(`${API}/organizations/${org}/operating-documents`, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + owner },
    multipart: {
      documentType: 'TRANSPORT_LICENCE',
      number: 'GP-' + stamp,
      issuedOn: day(-10),
      issuedBy: 'Sở (giả lập)',
      coversFixedRoute: 'true',
      syntheticDataConfirmed: 'true',
      file: { name: 'gp.pdf', ...PDF },
    },
  });
  expect(response.status(), await response.text()).toBe(200);
  const licence = (await response.json()).data;
  await call(request, 'POST', `/operating-documents/admin/${licence.id}/review`, {
    token: admin,
    data: { decision: 'Approved', version: licence.version },
  });
  await page.reload();
  await approve();
  await expect(page.getByRole('button', { name: 'Tạm ngưng dịch vụ' })).toBeVisible();
});
