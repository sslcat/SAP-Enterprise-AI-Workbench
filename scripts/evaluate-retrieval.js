const { retrieve } = require('../srv/lib/retrieval');
const cases = [
  ['inventory count mismatch', 'SYN-INV-01'],
  ['quality incident investigation', 'SYN-QUA-02'],
  ['temperature excursion cold chain', 'SYN-TMP-03'],
  ['documentation missing fields', 'SYN-DOC-04']
];
let hits = 0;
for (const [question, expected] of cases) {
  const top = retrieve(question, 1)[0];
  const hit = top.documentId === expected;
  if (hit) hits++;
  console.log(`${hit ? 'PASS' : 'FAIL'} ${question}: ${top.documentId} (expected ${expected}, score ${top.score.toFixed(3)})`);
}
console.log(`Hit@1: ${hits}/${cases.length} (${(100 * hits / cases.length).toFixed(0)}%) on a four-query synthetic set`);
if (hits !== cases.length) process.exitCode = 1;
