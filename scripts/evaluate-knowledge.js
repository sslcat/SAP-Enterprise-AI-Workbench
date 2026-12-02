const { performance } = require('node:perf_hooks');
const corpus = require('../db/synthetic-corpus.json');
const cases = require('../db/retrieval-evaluation.json');
const { mockVector } = require('../srv/providers/embeddings');
const { chunkText, rankChunks } = require('../srv/lib/knowledge');

const current = corpus.flatMap(doc => chunkText(doc.text).map((text, i) => ({ id: `${doc.id}-v1-c${i + 1}`, documentId: doc.id, version: 1, text, vector: mockVector(text) })));
const oldText = 'Synthetic educational example. Superseded fictional SOP version zero permitted a single reviewer to approve a quantity variance without independent review.';
const historical = [{ id: 'SYN-SOP-11-v0-c1', documentId: 'SYN-SOP-11', version: 0, text: oldText, vector: mockVector(oldText) }];
const latestVersion = new Map(corpus.map(doc => [doc.id, 1]));
const chunks = [...current, ...historical].filter(chunk => chunk.version === latestVersion.get(chunk.documentId));
const report = {};
for (const mode of ['lexical', 'semantic', 'hybrid']) {
  const rows = [];
  for (const item of cases) {
    const started = performance.now();
    const found = rankChunks(item.question, mode === 'lexical' ? null : mockVector(item.question), chunks, mode, 3, 0.2);
    const latencyMs = performance.now() - started;
    const ids = [...new Set(found.map(row => row.documentId))];
    const relevant = new Set(item.relevant);
    const hits = ids.filter(id => relevant.has(id)).length;
    const rank = ids.findIndex(id => relevant.has(id));
    rows.push({ id: item.id, kind: item.kind, returned: ids, expected: item.relevant, recallAt3: relevant.size ? hits / relevant.size : null, precisionAt3: ids.length ? hits / ids.length : relevant.size ? 0 : 1, reciprocalRank: relevant.size ? rank >= 0 ? 1 / (rank + 1) : 0 : null, correctAbstention: relevant.size ? null : ids.length === 0, latencyMs: Number(latencyMs.toFixed(3)) });
  }
  const mean = key => { const values = rows.map(row => row[key]).filter(value => value !== null); return values.length ? Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(3)) : null; };
  report[mode] = { macroRecallAt3: mean('recallAt3'), macroPrecisionAt3: mean('precisionAt3'), mrr: mean('reciprocalRank'), unsupportedAbstention: mean('correctAbstention'), meanRetrievalMs: mean('latencyMs'), cases: rows };
}
console.log(JSON.stringify({ provider: 'local deterministic mock', corpusDocuments: corpus.length, evaluationCases: cases.length, historicalFixtureExcluded: historical.length, topK: 3, threshold: 0.2, report }, null, 2));
