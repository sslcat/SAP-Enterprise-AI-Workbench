import { readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const files = readdirSync(new URL('../test/', import.meta.url))
  .filter(name => name.endsWith('.test.js'))
  .map(name => `test/${name}`);
const result = spawnSync(process.execPath, ['--test', ...files], {
  cwd: new URL('..', import.meta.url),
  env: { ...process.env, NODE_ENV: 'test', AI_PROVIDER: 'mock' },
  stdio: 'inherit',
  windowsHide: true
});
process.exitCode = result.status ?? 1;
