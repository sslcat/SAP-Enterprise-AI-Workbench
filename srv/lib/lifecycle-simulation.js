// An educational state machine. It has no SAP SDK, credential, or network calls.
const transitions = Object.freeze({
  PENDING: { ready: 'RUNNING', fail: 'DEAD', stop: 'STOPPING' },
  RUNNING: { stop: 'STOPPING', fail: 'DEAD' },
  STOPPING: { stopped: 'STOPPED' },
  STOPPED: { delete: 'DELETED' },
  DEAD: { delete: 'DELETED' },
  UNKNOWN: { delete: 'DELETED' }
});

function advance(record, event) {
  if (!record?.simulation || record.id !== 'SYN-DEPLOY-01') throw new Error('Only the synthetic local deployment can be simulated');
  const next = transitions[record.status]?.[event];
  if (!next) throw new Error(`Transition ${record.status} -> ${event} is unavailable`);
  return { ...record, status: next, history: [...record.history, { event, status: next }] };
}

function sample() {
  return { id: 'SYN-DEPLOY-01', simulation: true, status: 'PENDING', history: [] };
}

module.exports = { advance, sample };
