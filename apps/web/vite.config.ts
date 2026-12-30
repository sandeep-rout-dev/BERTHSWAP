import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname, base: '/', plugins: [react()], logLevel: 'warn',
  build: { target: 'es2023', modulePreload: { polyfill: false }, assetsInlineLimit: 0, rollupOptions: { input: { index: `${import.meta.dirname}/index.html`, control: `${import.meta.dirname}/control.html`, staff: `${import.meta.dirname}/staff.html` } } },
});
