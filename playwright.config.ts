import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 30000,
  workers: process.env.QUALITY_JOB_BUDGET === '1' ? 1 : 2,
  fullyParallel: true,
  reporter: [['list']],
  use: { screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-safari', use: { ...devices['iPhone 13'] } }
  ],
  webServer: {
    command: 'pnpm exec astro preview --host 127.0.0.1 --port 0 --ignore-lock',
    wait: { stdout: /Local\s+(?<PLAYWRIGHT_TEST_BASE_URL>http:\/\/127\.0\.0\.1:\d+)\//u }
  }
})
