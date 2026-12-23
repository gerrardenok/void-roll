import { defineConfig } from 'vitest/config';

/** Logic only: screens and drawing are checked on a phone by the flows in e2e/. */
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    coverage: {
      include: ['src/{api,game,i18n,state,theme,utils}/**/*.ts', 'src/screens/*.ts'],
      exclude: ['src/theme/{fonts,metrics,useColors}.ts', 'src/state/useBoard.ts'],
      reporter: ['text', 'lcov'],
    },
  },
});
