import { cp, mkdir, rm } from 'node:fs/promises';
await rm('gen/srv/app/workbench', { recursive: true, force: true });
await mkdir('gen/srv/app/workbench', { recursive: true });
await cp('app/ui/dist', 'gen/srv/app/workbench', { recursive: true });
// The runtime knowledge module resolves this fictional corpus beside srv.
await mkdir('gen/srv/db', { recursive: true });
await cp('db/synthetic-corpus.json', 'gen/srv/db/synthetic-corpus.json');
await rm('app/router/resources', { recursive: true, force: true });
await mkdir('app/router/resources', { recursive: true });
await cp('app/ui/dist', 'app/router/resources', { recursive: true });
