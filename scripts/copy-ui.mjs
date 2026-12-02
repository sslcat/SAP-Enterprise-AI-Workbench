import { cp, mkdir, rm } from 'node:fs/promises';
await rm('app/workbench', { recursive: true, force: true });
await mkdir('app/workbench', { recursive: true });
await cp('app/ui/dist', 'app/workbench', { recursive: true });
