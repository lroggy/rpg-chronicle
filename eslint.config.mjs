import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  { ignores: ['dist/**', 'coverage/**', '.yarn/**', '.venv/**', 'models/**', 'local/**', 'data/**', 'private/**'] },
  js.configs.recommended,
  {
    files: ['ui/ambiance.js', 'ui/ambiance-broadcast.js', 'ui/ambiance-desktop.js'],
    languageOptions: { globals: {
      AbortController: 'readonly', AbortSignal: 'readonly', AudioContext: 'readonly', AudioWorkletNode: 'readonly',
      document: 'readonly', fetch: 'readonly', history: 'readonly', location: 'readonly', MediaStream: 'readonly',
      navigator: 'readonly', setInterval: 'readonly', URL: 'readonly', URLSearchParams: 'readonly', window: 'readonly',
    } },
  },
  {
    files: ['ui/ambiance-worklet.js'],
    languageOptions: { globals: { AudioWorkletProcessor: 'readonly', registerProcessor: 'readonly' } },
  },
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommended],
  },
  {
    files: ['tests/**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { __dirname: 'readonly', process: 'readonly' } },
  },
  {
    files: ['desktop/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: {
      __dirname: 'readonly', process: 'readonly', URL: 'readonly', setImmediate: 'readonly',
    } },
  },
]);
