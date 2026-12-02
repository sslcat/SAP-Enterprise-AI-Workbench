const { sample, advance } = require('../srv/lib/lifecycle-simulation');
let deployment = sample();
for (const event of ['ready', 'stop', 'stopped', 'delete']) deployment = advance(deployment, event);
console.log(JSON.stringify({ mode: 'LOCAL SIMULATION ONLY', id: deployment.id, history: deployment.history }, null, 2));
