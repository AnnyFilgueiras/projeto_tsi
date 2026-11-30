import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/integration/**/*.test.ts'],
    setupFiles: ['test/integration/setup.ts'],
    // Integration suites share a single panelada_test database and mutate catalog_dishes;
    // serialize test files so concurrent catalog writes do not race download-set 304 hashes or suggestion limits.
    fileParallelism: false,
  },
});
