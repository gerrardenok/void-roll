import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/build/**',
      '**/coverage/**',
      '**/.esbuild/**',
      '**/.serverless/**',
      '**/vendor/**',
      '**/.emsdk/**',
      'mobile/ios/**',
      'mobile/android/**',
      'mobile/src/config/env.generated.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  sonarjs.configs.recommended,
  {
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-non-null-assertion': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }],
      // Math.random is used for looks and new tracks, never for secrets.
      'sonarjs/pseudo-random': 'off',
      // React never lets a component change its props anyway.
      'sonarjs/prefer-read-only-props': 'off',
      // TypeScript does it better: this rule is wrong about generic types.
      'sonarjs/different-types-comparison': 'off',
      // The order of code points is what we want: it is the same on every device.
      'sonarjs/no-alphabetical-sort': 'off',
      'sonarjs/cognitive-complexity': ['error', 25],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: ['**/*.{ts,tsx,mts}'],
    languageOptions: {
      parserOptions: {
        project: [
          'mobile/tsconfig.json',
          'mobile/tsconfig.test.json',
          '{backend,packages/*,prototypes}/tsconfig.json',
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // These need types: a forgotten promise or a forgotten kind of obstacle is silent otherwise.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-misused-promises': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': [
        'error',
        { considerDefaultExhaustiveForUnions: true },
      ],
    },
  },
  {
    files: ['mobile/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['**/*.{js,cjs,mjs}'],
    languageOptions: {
      globals: {
        module: 'writable',
        require: 'readonly',
        process: 'readonly',
        console: 'readonly',
        __dirname: 'readonly',
      },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  prettier,
);
