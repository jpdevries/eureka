// Eureka conformance suite configuration.
//
// CONFORMANCE_TARGET selects the implementation under test:
//   v2  (default) the Eureka 2.0 build in client/build, served by the fixture server
//   v3  the v3 element demo page (not yet available)
// Requirements the baseline is known not to meet are skipped per test with
// `v3only()`; axe violations are reported but only fail for v3.
import { defineConfig, devices } from '@playwright/test';

export const TARGET = process.env.CONFORMANCE_TARGET ?? 'v2';
const PORT = Number(process.env.PORT ?? 3101);
const targets = {
  v2: { args: '--static ../../client/build --nojs ../fixtures/snapshots/v2-nojs-table.html' },
  v3: { args: '--static ../../packages/element/demo --render v3' }
};
const t = targets[TARGET];
// The data grid suite (spec 12) runs against GRID_URL (and GRID_INTERACTIVE_URL for grid mode); without one, against the
// package's demo server, which Playwright starts beside the fixture server.
const GRID_PORT = Number(process.env.GRID_PORT ?? 3106);
const gridServer = process.env.GRID_URL ? [] : [{ command: `node ../../packages/data-grid/demo/server.mjs --port ${GRID_PORT}`, url: `http://localhost:${GRID_PORT}/`, reuseExistingServer: true, timeout: 10000 }];

export default defineConfig({
  testDir: './tests',
  outputDir: 'results/artifacts',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 20000,
  expect: { timeout: 5000 },
  reporter: [['list'], ['html', { outputFolder: 'results/html', open: 'never' }], ['json', { outputFile: `results/${TARGET}.json` }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'en-US',
    timezoneId: 'UTC'
  },
  webServer: [
    { command: `node fixture-server.mjs --port ${PORT} ${t.args}`, url: `http://localhost:${PORT}/__fixtures/listings`, reuseExistingServer: true, timeout: 10000 },
    ...gridServer
  ],
  projects: [
    {
      name: 'level0',
      testMatch: /^(?!.*\/grid\/).*level0\/.*\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'], javaScriptEnabled: false }
    },
    {
      name: 'enhanced',
      testMatch: /^(?!.*\/grid\/).*(level1|level2)\/.*\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'] }
    },
    {
      // spec/10 §4 budgets: 5,000 items, CPU throttled 4×; v3 only
      name: 'perf',
      testMatch: /perf\/.*\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'], trace: 'off', screenshot: 'off' }
    },
    {
      // spec 12: the data grid, Level 0 with script off, then enhanced and grid mode
      name: 'grid-level0',
      testMatch: /grid\/level0\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'], javaScriptEnabled: false }
    },
    {
      name: 'grid-enhanced',
      testMatch: /grid\/(enhanced|grid-mode)\.spec\.mjs/,
      use: { ...devices['Desktop Chrome'] }
    },
    {
      name: 'enhanced-narrow',
      testMatch: /level1\/layout\.spec\.mjs/,
      use: { ...devices['Pixel 7'] }
    }
  ]
});
