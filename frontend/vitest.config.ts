import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    // Bound jsdom concurrency so slow workers cannot time out mid-userEvent and
    // leave unfinished typing in the next test. Keep file isolation/timeouts.
    maxWorkers: 2,
    environment: 'jsdom',
    environmentOptions: { jsdom: { url: 'http://localhost:5173/' } },
    setupFiles: ['./src/test/setup.ts'],
    clearMocks: true,
  },
})
