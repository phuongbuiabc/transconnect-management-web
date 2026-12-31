// Chạy thử trọn một chuyến cho người xem: nhà xe (web), khách (app Flutter web), tài xế (app Android trên máy ảo).
// Cần sẵn: Host E2E 5268 đã nạp dữ liệu, Management 5173, app khách web 5174, máy ảo đã cài app tài xế (API 10.0.2.2:5268).
// Chạy: node scripts/demo-live.mjs            Tùy chọn: SLOW=900 (ms mỗi thao tác), OUT=<thư mục ảnh>, SKIP_DRIVER=1
/* global document */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';

const API = 'http://localhost:5268';
const PASSWORD = 'E2e@123456';
const OUT = process.env.OUT ?? '.ui-artifacts/demo';
const SLOW = Number(process.env.SLOW ?? 700);
const DRIVER_APP = 'com.transconnect.transconnect_driver_app';
const ADB =
  process.env.ADB ??
  path.join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk/platform-tools/adb.exe');
mkdirSync(OUT, { recursive: true });

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let number = 0;
const results = [];
async function step(title, run) {
  number += 1;
  console.log(`\n[${number}] ${title}`);
  await caption(`Bước ${number}: ${title}`);
  await run();
  results.push(title);
  console.log('    ĐẠT');
}

// ---------- API: chỉ dùng để chuẩn bị chính sách và đối chiếu kết quả ----------
async function api(method, url, token, body) {
  const response = await fetch(API + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body && JSON.stringify(body),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(`${method} ${url} ${response.status} ${JSON.stringify(json)}`);
  return json.data;
}
const login = async (email, accountGroup) =>
  (await api('POST', '/auth/login', null, { email, password: PASSWORD, accountGroup })).accessToken;

// ---------- Máy ảo Android ----------
const adb = (...args) =>
  execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: 60_000 });
const decode = (s) =>
  s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
function nodes() {
  try {
    adb('shell', 'uiautomator', 'dump', '/sdcard/viego.xml');
  } catch {
    return [];
  }
  const xml = adb('exec-out', 'cat', '/sdcard/viego.xml');
  return [...xml.matchAll(/<node ([^>]*)>/g)].map(([, raw]) => {
    const get = (key) => decode(raw.match(new RegExp(`(?:^| )${key}="([^"]*)"`))?.[1] ?? '');
    const [x1, y1, x2, y2] = (get('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return {
      label: [get('content-desc'), get('text'), get('hint')].filter(Boolean).join('\n'),
      type: get('class'),
      enabled: get('enabled') === 'true',
      x: Math.round((x1 + x2) / 2),
      y: Math.round((y1 + y2) / 2),
      h: y2 - y1,
    };
  });
}
const phone = {
  async find(pattern, { type, scroll = false, timeout = 40_000 } = {}) {
    const end = Date.now() + timeout;
    let seen = [];
    while (Date.now() < end) {
      seen = nodes();
      const hit = seen.find(
        (n) => pattern.test(n.label) && n.h > 0 && (!type || n.type.endsWith(type)),
      );
      if (hit) return hit;
      // Máy ảo chậm có thể hiện hộp "isn't responding": bấm Wait rồi chờ tiếp.
      const wait = seen.find((n) => n.label === 'Wait');
      if (wait) adb('shell', 'input', 'tap', String(wait.x), String(wait.y));
      if (scroll) adb('shell', 'input', 'swipe', '540', '1700', '540', '900', '400');
      await pause(500);
    }
    this.shot('loi');
    const labels = seen.map((n) => n.label.replace(/\n/g, ' / ')).filter(Boolean);
    throw new Error(`Máy ảo không thấy ${pattern}. Đang có: ${labels.join(' | ').slice(0, 900)}`);
  },
  async tap(pattern, options) {
    const hit = await this.find(pattern, options);
    adb('shell', 'input', 'tap', String(hit.x), String(hit.y));
    await pause(SLOW);
  },
  async fill(index, text) {
    const field = nodes().filter((n) => n.type.endsWith('EditText'))[index];
    if (!field) throw new Error('Máy ảo thiếu ô nhập số ' + index);
    adb('shell', 'input', 'tap', String(field.x), String(field.y));
    await pause(700);
    adb('shell', 'input', 'text', text);
    await pause(500);
  },
  back: () => adb('shell', 'input', 'keyevent', '4'),
  // Chỉ bấm Back khi bàn phím mở ổn định; bấm lúc nó đang tự đóng sẽ thoát màn hình.
  async hideKeyboard() {
    const shown = () => /mInputShown=true/.test(adb('shell', 'dumpsys', 'input_method'));
    if (!shown()) return;
    await pause(1200);
    if (shown()) this.back();
  },
  // Quay lại tới khi thấy màn cần tìm (lần Back đầu có thể chỉ đóng bàn phím).
  async backTo(pattern) {
    for (let i = 0; i < 3; i += 1) {
      this.back();
      const found = await this.find(pattern, { timeout: 6000 }).catch(() => null);
      if (found) return;
    }
    throw new Error('Máy ảo không quay lại được màn ' + pattern);
  },
  shot(name) {
    const png = execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 32 * 1024 * 1024 });
    writeFileSync(path.join(OUT, `${name}.png`), png);
  },
};

// ---------- Kiểm tra đã bật đủ dịch vụ ----------
const missing = [];
for (const [name, url] of [
  ['Backend test (5268)', API],
  ['Web quản trị (5173)', 'http://localhost:5173'],
  ['App khách (5174)', 'http://localhost:5174'],
])
  await fetch(url).catch(() => missing.push(name));
if (process.env.SKIP_DRIVER !== '1')
  try {
    if (!adb('shell', 'pm', 'list', 'packages', DRIVER_APP).includes(DRIVER_APP))
      missing.push('App tài xế chưa cài trên máy ảo');
  } catch {
    missing.push('Máy ảo Android');
  }
if (missing.length) {
  console.error('Chưa chạy được, còn thiếu: ' + missing.join('; ') + '.');
  process.exit(1);
}

// ---------- Trình duyệt ----------
const open = async (x, width, height) => {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: process.env.HEADLESS === '1',
    slowMo: SLOW,
    args: [
      '--force-device-scale-factor=0.75',
      `--window-position=${x},0`,
      `--window-size=${width},${height}`,
    ],
  });
  const context = await browser.newContext({ viewport: null, locale: 'vi-VN' });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  return { browser, page };
};
const web = await open(0, 1190, 1420);
const customer = await open(1190, 700, 1420);
async function caption(text) {
  await web.page
    .evaluate((value) => {
      const id = 'viego-demo-caption';
      const bar = document.getElementById(id) ?? document.createElement('div');
      bar.id = id;
      bar.textContent = value;
      bar.style.cssText =
        'position:fixed;left:16px;right:16px;bottom:16px;z-index:99999;padding:14px 18px;border-radius:10px;background:#111;color:#fff;font:600 17px system-ui;pointer-events:none';
      document.body.append(bar);
    }, text)
    .catch(() => undefined);
}
const shot = (target, name) => target.page.screenshot({ path: path.join(OUT, `${name}.png`) });
// Flutter web chỉ dựng cây trợ năng (nơi có nhãn và nút) sau khi được bật.
async function enableSemantics(page) {
  const placeholder = page.locator('flt-semantics-placeholder');
  await placeholder.waitFor({ state: 'attached', timeout: 90_000 });
  await pause(1500);
  await placeholder.evaluate((element) => element.click());
}

// Flutter web chỉ nhận chữ sau khi đã gắn bộ nhập vào ô; điền quá sớm thì chữ bị mất.
// Vì vậy: bấm vào ô, chờ, gõ từng phím, rời ô rồi đọc lại; thiếu chữ thì nhập lại.
async function typeInto(page, field, text, { blur = true } = {}) {
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await field.click();
    await pause(300 * attempt);
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Backspace');
    await page.keyboard.type(text, { delay: 25 });
    if (blur) await page.keyboard.press('Tab');
    await pause(300 * attempt);
    if ((await field.inputValue()) === text) return;
  }
  throw new Error('App khách không nhận chữ vừa nhập, thử chạy lại khi máy bớt tải.');
}

async function signInCustomer(page) {
  await page.goto('http://localhost:5174', { timeout: 90_000 });
  await enableSemantics(page);
  await typeInto(page, page.getByLabel('Email'), 'khach01@e2e.test');
  await typeInto(page, page.getByLabel('Mật khẩu', { exact: true }), PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page
    .getByRole('button', { name: /Điểm đón/ })
    .first()
    .waitFor();
}

const vietnam = (offsetMinutes = 0) =>
  new Date(Date.now() + 7 * 3600_000 + offsetMinutes * 60_000).toISOString();

let failed = null;
try {
  // Chuẩn bị: cho nhận khách sát giờ để đặt vé và xuất bến được trong cùng một lần chạy.
  const owner = await login('owner.songma@e2e.test', 'Operator');
  const org = (await api('GET', '/operator/context', owner)).memberships[0].organizationId;
  const policy = await api('GET', `/organizations/${org}/booking-policy`, owner);
  if (policy.salesCloseMinutes !== 0)
    await api('PUT', `/organizations/${org}/booking-policy`, owner, {
      ...policy,
      decisionCutoffMinutes: 0,
      salesCloseMinutes: 0,
    });
  const today = vietnam().slice(0, 10);
  const time = vietnam(40).slice(11, 16);
  if (vietnam(40).slice(0, 10) !== today)
    throw new Error('Quá muộn trong ngày, chạy lại sau 0 giờ.');
  // Hủy chuyến của lần chạy trước còn dang dở để xe và tài xế rảnh.
  for (const t of await api('GET', `/organizations/${org}/trips?from=${today}&to=${today}`, owner))
    if (t.source === 'Manual' && t.status === 'Scheduled')
      await api('POST', `/organizations/${org}/trips/${t.id}/cancel`, owner, {
        reason: 'Dọn chuyến chạy thử',
        version: t.version,
      });

  let code;
  let ticket;
  let tripId;
  await web.page.goto('http://localhost:5173/login/partner');

  await step('Nhà xe đăng nhập và tạo chuyến nhanh hôm nay lúc ' + time, async () => {
    const { page } = web;
    await page.locator('#email').fill('owner.songma@e2e.test');
    await page.locator('#password').fill(PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    await page.getByRole('link', { name: 'Chuyến', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo chuyến nhanh' }).click();
    const option = page.getByLabel('1. Tuyến').locator('option', { hasText: /^GB-BACTH ·/ });
    await page.getByLabel('1. Tuyến').selectOption(await option.getAttribute('value'));
    await page.getByLabel('Giờ xuất bến').fill(time);
    await page.getByLabel('3. Xe (tùy chọn)').selectOption({ index: 1 });
    await page.getByLabel('Tài xế chính (tùy chọn)').selectOption({ label: 'Nguyễn Văn Dũng' });
    await page.getByRole('button', { name: 'Tạo chuyến', exact: true }).click();
    await page.getByRole('button', { name: 'Tạo chuyến nhanh' }).waitFor();
    const trips = await api('GET', `/organizations/${org}/trips?from=${today}&to=${today}`, owner);
    tripId = trips.find((t) => t.source === 'Manual' && t.status === 'Scheduled').id;
    await shot(web, '01-nha-xe-tao-chuyen');
  });

  await step('Khách đăng nhập app, tìm Giáp Bát → phía Bắc Thanh Hoá', async () => {
    // Chrome thỉnh thoảng sập tab khi nạp bản debug của Flutter: mở tab mới và đăng nhập lại.
    for (let attempt = 1; ; attempt += 1) {
      try {
        await signInCustomer(customer.page);
        break;
      } catch (error) {
        if (attempt === 3) throw error;
        console.log('    Thử lại lần ' + (attempt + 1) + ': ' + error.message.split('\n')[0]);
        const fresh = await customer.page.context().newPage();
        fresh.setDefaultTimeout(30_000);
        await customer.page.close().catch(() => undefined);
        customer.page = fresh;
      }
    }
    const { page } = customer;
    for (const [field, word] of [
      [/Điểm đón/, 'Giáp Bát'],
      [/Điểm xuống/, 'Bắc Thanh Ho'],
    ]) {
      await page.getByRole('button', { name: field }).first().click();
      await typeInto(page, page.getByRole('textbox').last(), word, { blur: false });
      await page
        .getByRole('button', { name: new RegExp(word) })
        .last()
        .click();
    }
    await page.getByRole('button', { name: 'Tìm chuyến' }).click();
    await page.getByRole('button', { name: new RegExp(`${time}[\\s\\S]*Sông Mã`) }).waitFor();
    await shot(customer, '02-khach-tim-chuyen');
  });

  await step('Khách gửi yêu cầu đặt 1 chỗ', async () => {
    const { page } = customer;
    await page.getByRole('button', { name: new RegExp(`${time}[\\s\\S]*Sông Mã`) }).click();
    await typeInto(page, page.getByLabel('Họ tên'), 'Khách chạy thử');
    await typeInto(page, page.getByLabel('Số điện thoại'), '0900005001');
    await page.getByRole('button', { name: /^Gửi yêu cầu/ }).click();
    await page
      .getByText(/VG[A-Z0-9-]+|Đặt chỗ /)
      .first()
      .waitFor();
    await shot(customer, '03-khach-gui-yeu-cau');
  });

  await step('Nhà xe thấy yêu cầu, xếp ghế và duyệt', async () => {
    const { page } = web;
    const list = await api('GET', `/organizations/${org}/trips/${tripId}/bookings`, owner);
    code = list.find((b) => b.status === 'Requested').code;
    await page
      .getByRole('row', { name: new RegExp(time) })
      .first()
      .getByRole('button', { name: 'Chi tiết' })
      .click();
    await page.getByRole('button', { name: 'Xếp ghế' }).click();
    await page
      .getByRole('button', { name: /^Ghế .*· (Trống|Còn trống)/ })
      .first()
      .click();
    await page.getByRole('button', { name: /^Duyệt và giữ 1 ghế/ }).click();
    await page.getByRole('button', { name: /^Duyệt và giữ/ }).waitFor({ state: 'detached' });
    await shot(web, '04-nha-xe-duyet');
  });

  await step('Khách xác nhận, nhận vé QR', async () => {
    const { page } = customer;
    await page.getByRole('button', { name: 'Làm mới' }).click();
    await page.getByRole('button', { name: /^Xác nhận đặt vé/ }).click();
    await page
      .getByLabel(/Mã QR vé/)
      .first()
      .waitFor();
    await shot(customer, '05-khach-ve-qr');
    const booking = await api(
      'GET',
      '/bookings/me/' + code,
      await login('khach01@e2e.test', 'Customer'),
    );
    if (booking.status !== 'Confirmed') throw new Error('Đặt chỗ chưa xác nhận: ' + booking.status);
    ticket = booking.tickets[0].ticketCode ?? booking.tickets[0].code;
  });

  await step('Nhà xe cấp lệnh vận chuyển (mô phỏng)', async () => {
    const { page } = web;
    await page.getByRole('button', { name: 'Cấp lệnh vận chuyển' }).click();
    await page.getByRole('button', { name: 'Cấp lệnh vận chuyển' }).waitFor({ state: 'detached' });
    await page.getByRole('heading', { name: 'Lệnh vận chuyển (mô phỏng)' }).waitFor();
    const order = await api('GET', `/organizations/${org}/trips/${tripId}/transport-order`, owner);
    if (!order?.number || !order.chainValid)
      throw new Error('Máy chủ chưa có lệnh hợp lệ: ' + JSON.stringify(order).slice(0, 300));
    await page.getByText(order.number).first().waitFor();
    console.log('    Lệnh ' + order.number + ' · ' + order.status);
    await shot(web, '06-nha-xe-cap-lenh');
  });

  if (process.env.SKIP_DRIVER !== '1') {
    await step('Tài xế mở app trên máy ảo, đăng nhập', async () => {
      adb('shell', 'pm', 'clear', DRIVER_APP);
      // Vẽ bằng phần mềm: máy ảo dùng GPU có thể ra màn hình đen.
      adb(
        'shell',
        'am',
        'start',
        '-n',
        DRIVER_APP + '/.MainActivity',
        '--ez',
        'enable-software-rendering',
        'true',
        '--ez',
        'enable-impeller',
        'false',
      );
      await phone.find(/Mật khẩu/, { type: 'EditText', timeout: 90_000 });
      await phone.fill(0, 'driver1.songma@e2e.test');
      await phone.fill(1, PASSWORD);
      await phone.hideKeyboard();
      await pause(800);
      await phone.tap(/^Đăng nhập$/, { type: 'Button' });
      await phone.find(/Mở chuyến|Trang chính/);
      phone.shot('07-tai-xe-trang-chinh');
    });

    await step('Tài xế nhận lệnh vận chuyển', async () => {
      await phone.tap(/Mở chuyến/, { scroll: true });
      await phone.tap(/^Nhận lệnh$/, { scroll: true });
      await phone.tap(/^Xác nhận$/);
      await phone.find(/đã nhận/i);
      phone.shot('08-tai-xe-nhan-lenh');
    });

    await step('Tắt mạng trên máy ảo, soát vé khi mất sóng', async () => {
      await phone.tap(/Danh sách vé/, { scroll: true });
      await phone.find(/Khách chạy thử/, { scroll: true });
      adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
      await pause(2500);
      adb('shell', 'input', 'swipe', '540', '900', '540', '1900', '300');
      await phone.fill(0, ticket);
      await phone.tap(/Ghi nhận mã/);
      await phone.find(/Đang mất kết nối/);
      phone.shot('09-soat-ve-mat-song');
      const server = await api('GET', `/organizations/${org}/trips/${tripId}`, owner);
      if (server.boardedCount) throw new Error('Máy chủ nhận vé dù máy ảo đang tắt mạng.');
    });

    await step('Bật mạng lại, app tự gửi vé lên máy chủ, không cần bấm gì', async () => {
      adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
      const end = Date.now() + 90_000;
      let count = 0;
      while (Date.now() < end && !count) {
        await pause(3000);
        count = (await api('GET', `/organizations/${org}/trips/${tripId}`, owner)).boardedCount;
      }
      if (count !== 1) throw new Error('Vé chưa tự gửi sau 90 giây.');
      phone.shot('10-da-dong-bo');
    });

    await step('Tài xế xuất bến, số khách được gợi ý từ vé đã soát', async () => {
      await phone.backTo(/Danh sách vé/);
      await phone.tap(/^Xuất bến$/, { scroll: true });
      await phone.find(/Số khách thực tế/);
      phone.shot('11-tai-xe-xuat-ben');
      await phone.tap(/^Xác nhận$/);
      await phone.find(/^Kết thúc chuyến$/, { scroll: true });
    });

    await step('Tài xế kết thúc sớm nên phải ghi lý do', async () => {
      await phone.tap(/^Kết thúc chuyến$/, { scroll: true });
      await phone.find(/Lý do kết thúc sớm/);
      const blocked = await phone.find(/^Xác nhận$/);
      if (blocked.enabled) throw new Error('Chưa ghi lý do mà vẫn bấm được Xác nhận.');
      await phone.fill(1, 'Chay%sthu%sbuoi%sdemo');
      await phone.hideKeyboard();
      phone.shot('12a-tai-xe-ly-do');
      await phone.tap(/^Xác nhận$/);
      await phone.find(/Hoàn thành/);
      phone.shot('12-tai-xe-ket-thuc');
    });

    await step('Nhà xe thấy chuyến hoàn thành, lệnh toàn vẹn và kết quả đối chiếu', async () => {
      const { page } = web;
      await page
        .getByRole('button', { name: 'Quay lại danh sách' })
        .or(page.getByRole('button', { name: /danh sách/i }))
        .first()
        .click();
      await page
        .getByRole('row', { name: new RegExp(time) })
        .first()
        .getByRole('button', { name: 'Chi tiết' })
        .click();
      await page.getByText(/^Kết thúc lúc/).waitFor();
      await page.getByRole('heading', { name: 'Đối chiếu chuyến' }).scrollIntoViewIfNeeded();
      await page.getByText('Khai 1 khách, đã soát 1 vé lúc xuất bến').waitFor();
      await page.getByText('Lý do: Chay thu buoi demo', { exact: true }).waitFor();
      await shot(web, '13-nha-xe-hoan-thanh');
      const order = await api(
        'GET',
        `/organizations/${org}/trips/${tripId}/transport-order`,
        owner,
      );
      if (
        !order.chainValid ||
        order.status !== 'ArrivalConfirmed' ||
        order.arrivalPassengerCount !== 1
      )
        throw new Error('Lệnh vận chuyển sai: ' + JSON.stringify(order).slice(0, 300));
    });
  }
  await caption(`Xong: ${results.length} bước đều đạt`);
} catch (error) {
  failed = error;
  await shot(web, 'loi-web').catch(() => undefined);
  await shot(customer, 'loi-khach').catch(() => undefined);
  if (process.env.DEBUG)
    console.log(
      (
        await customer.page
          .locator('body')
          .ariaSnapshot()
          .catch(() => '')
      ).slice(0, 3000),
    );
} finally {
  if (process.env.SKIP_DRIVER !== '1')
    try {
      adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
    } catch {
      // Máy ảo đã tắt thì không cần khôi phục mạng.
    }
}
console.log(`\n${results.length}/${number} bước đạt. Ảnh: ${path.resolve(OUT)}`);
if (failed) console.error('\nDỪNG Ở BƯỚC ' + number + ': ' + failed.message);
await pause(Number(process.env.HOLD ?? 0));
await web.browser.close();
await customer.browser.close();
process.exitCode = failed ? 1 : 0;
