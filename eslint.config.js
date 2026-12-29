import js from '@eslint/js';
import eslintConfigPrettier from 'eslint-config-prettier';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'node_modules/**',
      '.vercel/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
      'jsx-a11y': jsxA11y,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      'no-console': ['warn', { allow: ['warn', 'error', 'info'] }],
    },
  },
  // Frontera estricta de capas (AGENTS.md §3): src/ nunca importa de api/
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../api/*', '../../api/*', '../../../api/*', 'api/*'],
              message:
                'Frontera estricta: src/ nunca puede importar código de servidor desde api/.',
            },
          ],
        },
      ],
    },
  },
  // Frontera estricta de capas (AGENTS.md §3): api/ nunca importa de src/ ni usa aliases TS sin resolver en Node ESM
  {
    files: ['api/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../src/*', '../../src/*', '../../../src/*', '@/*'],
              message: 'Frontera estricta: api/ nunca puede importar código cliente desde src/.',
            },
            {
              group: ['@shared', '@shared/*'],
              message:
                'Node.js ESM en Vercel no resuelve aliases @shared/*; usar rutas relativas explícitas con extensión .js.',
            },
            {
              regex: '^\\.\\.?/(?!.*\\.js$).*$',
              message:
                'Todo import relativo en api/ debe incluir extensión .js explícita (o /index.js) para Node.js ESM.',
            },
          ],
        },
      ],
    },
  },
  // Frontera estricta de capas (AGENTS.md §3): shared/ es isomórfico puro compatible con Node ESM
  {
    files: ['shared/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['../src/*', '../../src/*', '../api/*', '../../api/*', '@/*', 'api/*'],
              message: 'Frontera estricta: shared/ no puede importar de src/ ni api/.',
            },
            {
              group: ['@shared', '@shared/*'],
              message:
                'Node.js ESM no resuelve aliases @shared/*; usar rutas relativas explícitas con extensión .js.',
            },
            {
              regex: '^\\.\\.?/(?!.*\\.js$).*$',
              message:
                'Todo import relativo en shared/ debe incluir extensión .js explícita (o /index.js) para Node.js ESM.',
            },
          ],
        },
      ],
    },
  },
  eslintConfigPrettier,
);
