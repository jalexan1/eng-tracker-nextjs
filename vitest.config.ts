import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    globals:     true,
    setupFiles:  [],
    include:     ['**/__tests__/**/*.test.ts', '**/__tests__/**/*.test.tsx'],
    exclude:     ['**/node_modules/**', '**/.next/**'],
    coverage: {
      provider:   'v8',
      reporter:   ['text', 'lcov', 'html'],
      include:    ['src/app/api/english/ai/**', 'src/modules/english/ai-chat/**'],
      exclude:    ['**/*.test.*', '**/node_modules/**'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
