import path from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@appointly/database': path.resolve(__dirname, '../../packages/database/src/index.ts'),
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.vitest.ts'],
  },
});
