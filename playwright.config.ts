import { defineConfig, devices } from '@playwright/test';

const isCI = Boolean(process.env['CI']);
/** Set this to use an installed browser, such as msedge, instead of downloading one. */
const channel = process.env['PLAYWRIGHT_CHANNEL'];

export default defineConfig({
  testDir: 'test/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Desktop Chrome'],
    ...(channel && { channel }),
    trace: 'retain-on-failure',
  },
});
