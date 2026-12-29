import { defineConfig } from '@playwright/test';

// Test đầu cuối chỉ chạy với DB test: Host E2E cổng 5268 phải đang bật và đã nạp dữ liệu
// (TransConnect-Backend/scripts/e2e). Cổng 5174 để không đụng trang dev đang mở ở 5173.
// Bản E2E thứ hai (Start-E2EHost.ps1 -Instance Docs): E2E_INSTANCE=Docs → Host 5269, trang 5179.
const [api, port] =
  process.env.E2E_INSTANCE === 'Docs'
    ? ['http://localhost:5269', 5179]
    : ['http://localhost:5268', 5174];
process.env.E2E_API = api;

export default defineConfig({
  testDir: 'tests/e2e',
  testMatch: '*.e2e.mjs',
  outputDir: '.ui-artifacts/e2e',
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:' + port,
    channel: 'chrome',
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm run dev -- --port ' + port + ' --strictPort',
    url: 'http://localhost:' + port,
    // Docs luôn tự bật trang riêng để không test nhầm máy chủ khác đang giữ cổng.
    reuseExistingServer: !process.env.CI && process.env.E2E_INSTANCE !== 'Docs',
    env: { VITE_API_BASE_URL: api },
  },
});
