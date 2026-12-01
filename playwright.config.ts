import { defineConfig } from '@playwright/test';

// Путь к установленному Chromium можно задать переменной PW_CHROMIUM; по умолчанию используется браузер, который скачивает Playwright.
const executablePath = process.env.PW_CHROMIUM || undefined;

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: false,
  workers: 1,
  // В CI один повтор отделяет нестабильный тест от сломанного: такой тест помечается как flaky в отчёте.
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: { launchOptions: { executablePath }, trace: 'retain-on-failure' },
  projects: [
    { name: 'demo', testIgnore: [/UJ-4/, /\.server\.spec\.ts$/], use: { baseURL: 'http://localhost:5174' } },
    { name: 'app', testMatch: /UJ-4/, use: { baseURL: 'http://localhost:5173' } },
    // Серверный режим (данные на сервере из server/) проверяется на собранном клиенте, как в реальном развёртывании.
    { name: 'server', testMatch: /\.server\.spec\.ts$/, use: { baseURL: 'http://localhost:5175' } },
  ],
  webServer: [
    { command: 'npm run dev:demo -w web -- --port 5174 --strictPort', url: 'http://localhost:5174', reuseExistingServer: true, timeout: 120_000 },
    { command: 'npm run dev -w web -- --port 5173 --strictPort', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 120_000 },
    { command: 'npm run build:server && node scripts/e2e-server.mjs 5175', url: 'http://localhost:5175/api/health', reuseExistingServer: false, timeout: 180_000 },
  ],
});
