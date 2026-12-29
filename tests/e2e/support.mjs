import { expect } from '@playwright/test';

// Tài khoản hư cấu của DB TransConnectE2E, xem TransConnect-Backend/testdata/e2e/README.md.
export const API = process.env.E2E_API ?? 'http://localhost:5268';
const PASSWORD = 'E2e@123456';

export async function call(request, method, path, { token, data, status = 200 } = {}) {
  const response = await request.fetch(API + path, {
    method,
    data,
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  expect(response.status(), method + ' ' + path + ' ' + (await response.text())).toBe(status);
  return (await response.json()).data;
}

export async function login(request, email, accountGroup) {
  const data = await call(request, 'POST', '/auth/login', {
    data: { email, password: PASSWORD, accountGroup },
  });
  return data.accessToken;
}

export async function signIn(page, portal, email) {
  await page.goto('/login/' + portal);
  if (portal === 'admin') await page.locator('#email').selectOption('other');
  await page.locator(portal === 'admin' ? '#system-email' : '#email').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/login/);
}
