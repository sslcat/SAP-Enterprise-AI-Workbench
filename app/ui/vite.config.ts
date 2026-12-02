import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
// The proxy's Basic header is a local mock identity, never a production credential.
export default defineConfig({ plugins: [react()], base: './', server: { proxy: { '/workbench': { target: 'http://localhost:4004', headers: { Authorization: 'Basic ZGV2ZWxvcGVyOg==' } } } }, build: { outDir: 'dist' }, test: { environment: 'jsdom', globals: true, include: ['src/**/*.test.{ts,tsx}'] } });
