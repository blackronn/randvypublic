import { nodeConfig } from '@appointly/config/eslint';

export default [
  ...nodeConfig,
  {
    ignores: ['dist/**', 'prisma/**'],
  },
];
