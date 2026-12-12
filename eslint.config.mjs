import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig([
  { ignores: ['dist/**', 'coverage/**', '.yarn/**', '.venv/**', 'models/**', 'local/**', 'data/**', 'private/**'] },
  js.configs.recommended,
  {
    files: ['ui/ambiance-broadcast.js', 'ui/ambiance-desktop.js', 'ui/field-help.js'],
    languageOptions: { globals: {
      AbortController: 'readonly', AbortSignal: 'readonly', AudioContext: 'readonly', AudioWorkletNode: 'readonly',
      document: 'readonly', encodeURIComponent: 'readonly', fetch: 'readonly', MediaStream: 'readonly',
      MutationObserver: 'readonly', ResizeObserver: 'readonly',
      navigator: 'readonly', setInterval: 'readonly', structuredClone: 'readonly', window: 'readonly',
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
  {
    files: ['desktop/media-volume.cjs'],
    languageOptions: { globals: {
      document: 'readonly', HTMLMediaElement: 'readonly', location: 'readonly', performance: 'readonly', setTimeout: 'readonly',
    } },
  },
]);
