const test = require('node:test');
const assert = require('node:assert/strict');
const { sample, advance } = require('../srv/lib/lifecycle-simulation');

test('local deployment lifecycle simulation cannot affect a cloud resource', () => {
  let record = sample();
  for (const event of ['ready', 'stop', 'stopped', 'delete']) record = advance(record, event);
  assert.deepEqual(record.history.map(x => x.status), ['RUNNING', 'STOPPING', 'STOPPED', 'DELETED']);
  assert.throws(() => advance(record, 'ready'), /unavailable/);
  assert.throws(() => advance({ ...sample(), id: 'real-deployment' }, 'stop'), /synthetic/);
  assert.throws(() => advance(advance(advance(sample(), 'ready'), 'stop'), 'ready'), /unavailable/);
});
