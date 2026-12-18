import path from 'node:path';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, './packages/shared/src'),
      '@admin': path.resolve(__dirname, './apps/admin/src'),
      '@resident': path.resolve(__dirname, './apps/resident/src'),
      '@super-admin': path.resolve(__dirname, './apps/super-admin/src'),
      '@': path.resolve(__dirname, './apps/resident/src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/test/**/*.test.{ts,tsx}'],
  },
});
