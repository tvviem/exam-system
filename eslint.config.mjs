// ESLint chỉ chạy các luật của React (ADR-0011, Q598). Định dạng và các luật khác do Biome lo.
import tsParser from '@typescript-eslint/parser';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';

export default defineConfig([
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    ignores: ['apps/web/src/routeTree.gen.ts'],
    languageOptions: { parser: tsParser },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.flat.recommended.rules,
      // Biome đã kiểm danh sách phụ thuộc (useExhaustiveDependencies); bật cả hai thì phải chú thích bỏ qua hai lần.
      'react-hooks/exhaustive-deps': 'off',
    },
  },
]);
