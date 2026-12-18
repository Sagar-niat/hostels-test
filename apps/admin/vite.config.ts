import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  envDir: path.resolve(__dirname, '../..'),
  css: {
    postcss: path.resolve(__dirname, '../../postcss.config.js'),
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-query-supabase': ['@tanstack/react-query', '@supabase/supabase-js'],
          'vendor-charts': ['recharts'],
          'vendor-export': ['jspdf', 'jspdf-autotable', 'xlsx'],
        },
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@shared': path.resolve(__dirname, '../../packages/shared/src'),
    },
  },
});
