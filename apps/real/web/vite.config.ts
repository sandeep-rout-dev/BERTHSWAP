import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({ root: import.meta.dirname, plugins: [react()], logLevel: 'warn', build: { target: 'es2023', modulePreload: { polyfill: false }, assetsInlineLimit: 0, outDir: 'dist', emptyOutDir: true } });
