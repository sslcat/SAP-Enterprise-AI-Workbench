import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
const root = resolve(import.meta.dirname, '../..');
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  workers: 1,
  use: { baseURL: 'http://127.0.0.1:5173', browserName: 'chromium', channel: process.env.CI ? undefined : 'msedge', headless: true, viewport: { width: 1440, height: 900 } },
  webServer: [
    { command: 'npm run start:stateless', cwd: root, url: 'http://127.0.0.1:4004/', env: { NODE_ENV: 'test', AI_PROVIDER: 'mock' }, reuseExistingServer: false, timeout: 30000 },
    { command: 'npm run dev -- --host 127.0.0.1', cwd: resolve(root, 'app/ui'), url: 'http://127.0.0.1:5173/', reuseExistingServer: false, timeout: 30000 }
  ]
});
