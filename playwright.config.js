import { defineConfig, devices } from '@playwright/test';

const E2E_API_PORT = 3100;
const E2E_WEB_PORT = 5174;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.js',
  globalTeardown: './e2e/global-teardown.js',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${E2E_WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    permissions: ['camera', 'microphone'],
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: 'node api/src/server.js',
      url: `http://127.0.0.1:${E2E_API_PORT}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        PORT: String(E2E_API_PORT),
        STORAGE_LOCAL_PATH: './storage/e2e',
      },
    },
    {
      command: 'npm run dev -w web -- --bypass-lock',
      url: `http://localhost:${E2E_WEB_PORT}/campo`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        WEB_PORT: String(E2E_WEB_PORT),
        API_PROXY_TARGET: `http://127.0.0.1:${E2E_API_PORT}`,
      },
    },
  ],
});
