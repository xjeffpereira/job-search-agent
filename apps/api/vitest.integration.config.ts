import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    pool: 'threads',
    fileParallelism: false,
    globalSetup: ['./src/test-integration-setup.ts'],
    include: ['src/**/*.integration.spec.ts'],
    exclude: ['dist/**'],
  },
});
