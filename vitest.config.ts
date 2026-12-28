import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

import { SECRETS } from './test/support/credentials.ts';

Object.assign(process.env, SECRETS);

/** Runs the tests inside Cloudflare's runtime, on the version that wrangler.jsonc asks for. */
export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
    }),
  ],
  test: {
    include: ['test/{unit,integration}/**/*.test.ts'],
    coverage: {
      provider: 'istanbul',
      include: ['src/{shared,worker}/**/*.ts', 'src/client/app/format.ts'],
      thresholds: { statements: 95, branches: 90, functions: 95, lines: 95 },
    },
  },
});
