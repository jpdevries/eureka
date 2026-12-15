// The spike's Playwright suite: axe in every mode, the no-JS links, the table-mode tab order, the grid key map, and a
// benchmark project that only runs with BENCH=1 (it records numbers into results/bench.json and asserts nothing).
import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3178);
export default defineConfig({
  testDir: './test',
  outputDir: 'results/artifacts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30000,
  expect: { timeout: 5000 },
  reporter: [['list'], ['json', { outputFile: 'results/e2e.json' }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure', locale: 'en-US', timezoneId: 'UTC' },
  webServer: { command: `node demo/server.mjs --port ${PORT}`, url: `http://localhost:${PORT}/`, reuseExistingServer: true, timeout: 10000 },
  projects: [
    { name: 'nojs', testMatch: /(nojs|frame|grouping|redacted|lang|two|cells|search|select|detail|panel|actions|format|rows)\.spec\.mjs/, use: { ...devices['Desktop Chrome'], javaScriptEnabled: false } },
    { name: 'enhanced', testMatch: /(axe|table-mode|grid-mode|frame|grouping|redacted|lang|two|cells|search|window|select|detail|panel|actions|format|rows|failed|src|src-window)\.spec\.mjs/, use: { ...devices['Desktop Chrome'] } },
    { name: 'bench', testMatch: /bench\.spec\.mjs/, timeout: 300000, use: { ...devices['Desktop Chrome'], trace: 'off' } }
  ]
});
