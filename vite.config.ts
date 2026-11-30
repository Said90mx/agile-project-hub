/// <reference types="vitest" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' permite publicar el sitio estático en cualquier subruta (GitHub Pages, Netlify, Cloudflare Pages...)
export default defineConfig({
  base: './',
  plugins: [react()],
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
