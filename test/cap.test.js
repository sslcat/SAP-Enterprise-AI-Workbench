const test = require('node:test');
const assert = require('node:assert/strict');
const cds = require('@sap/cds');

const { GET, POST, defaults } = cds.test(__dirname + '/..');
defaults.auth = { username: 'developer', password: '' };
test('CAP OData metadata exposes the workbench service', async () => {
  const response = await GET('/workbench/$metadata');
  assert.equal(response.status, 200);
  assert.match(response.data, /analyzeIncident/);
});
test('CAP chat action uses mock provider and returns provider evidence', async () => {
  const response = await POST('/workbench/chat', { model: 'anthropic--claude-4.5-haiku', systemPrompt: 'Synthetic only', userPrompt: 'Explain a synthetic inventory discrepancy.', historyJson: '[]', temperature: 0.2, maxTokens: 128 });
  const data = JSON.parse(response.data.value);
  assert.equal(data.provider, 'mock');
  assert.match(data.content, /Mock response/);
  assert.ok(data.auditId);
});
test('CAP records failed provider metadata without prompt text', async () => {
  await assert.rejects(POST('/workbench/chat', { model: 'anthropic--claude-4.5-haiku', userPrompt: '[MOCK_FAILURE]', historyJson: '[]', temperature: 0.2, maxTokens: 128 }), error => error.status === 502);
  const { data } = await GET('/workbench/RequestAudits');
  assert.ok(data.value.some(x => x.status === 'FAILED' && x.errorCode === 'PROVIDER_FAILURE'));
  assert.equal(JSON.stringify(data.value).includes('[MOCK_FAILURE]'), false);
});
test('CAP synthetic incident requires review and permits independent reviewer transition', async () => {
  const response = await POST('/workbench/analyzeIncident', { model: 'anthropic--claude-4.5-haiku', description: 'Synthetic lot SYN-123 has a temperature excursion and is quarantined for quality review.' });
  const result = JSON.parse(response.data.value);
  assert.equal(result.status, 'PENDING_REVIEW');
  assert.equal(result.category, 'TEMPERATURE');
  const review = await POST('/workbench/reviewIncident', { ID: result.ID, note: 'Reviewed synthetic data and requested logger verification.' });
  assert.equal(JSON.parse(review.data.value).status, 'REVIEWED');
});
test('CAP role boundary prevents viewer from editing prompt versions', async () => {
  await assert.rejects(POST('/workbench/PromptTemplates', { name: 'Unauthorized', userPrompt: 'Test' }, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
  await assert.rejects(POST('/workbench/reviewIncident', { ID: '00000000-0000-0000-0000-000000000000', note: 'Synthetic review note.' }, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
  await assert.rejects(GET('/workbench/RequestAudits', { auth: { username: 'unknown', password: '' } }), error => error.status === 401);
  await assert.rejects(POST('/workbench/savePromptVersion', { name: 'Fictional SOP', systemPrompt: 'Synthetic only', userPrompt: 'Summarize a synthetic inventory record.', model: 'anthropic--claude-4.5-haiku' }, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
  await assert.rejects(POST('/workbench/studioRun', { configJson: '{}' }, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
  await assert.rejects(POST('/workbench/nativePromptRegistry', {}, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
});
test('CAP versions local prompt templates on the server and keeps SAP registry gated', async () => {
  const payload = { name: `Fictional SOP ${Date.now()}`, systemPrompt: 'Synthetic only', userPrompt: 'Summarize a synthetic inventory record.', model: 'anthropic--claude-4.5-haiku' };
  const first = JSON.parse((await POST('/workbench/savePromptVersion', payload)).data.value);
  const second = JSON.parse((await POST('/workbench/savePromptVersion', payload)).data.value);
  assert.equal(first.version, 1); assert.equal(second.version, 2);
  await assert.rejects(POST('/workbench/nativePromptRegistry', {}), error => error.status === 403);
});
test('CAP studio preview is local and execution is visibly mocked', async () => {
  const configJson = JSON.stringify({ model: 'anthropic--claude-4.5-haiku', template: 'Classify the fictional record: {{?record}}', variables: { record: 'Synthetic educational example. Fictional lot SYN-LOT-009 differs by 4 units.' }, inputFilter: true, outputFilter: true, filterThreshold: 'ALLOW_SAFE', masking: 'anonymization', structured: true });
  const preview = JSON.parse((await POST('/workbench/studioPreview', { configJson })).data.value);
  assert.equal(preview.nativeExecution, false);
  assert.match(preview.preview, /SYN-LOT-009/);
  const result = JSON.parse((await POST('/workbench/studioRun', { configJson })).data.value);
  assert.equal(result.provider, 'mock'); assert.equal(result.nativeExecution, false);
  assert.equal(result.output.requiresHumanReview, true);
  assert.equal(JSON.stringify(result.metadata).includes('SYN-LOT-009'), false);
  await assert.rejects(POST('/workbench/studioPreview', { configJson: configJson.replace('example.', 'patient.') }), error => error.status === 400);
});
test('CAP studio rejects provider and schema failures with sanitized durable audits', async () => {
  const payload = marker => ({ configJson: JSON.stringify({ model: 'anthropic--claude-4.5-haiku', template: 'Classify the fictional record: {{?record}}', variables: { record: `Synthetic educational example. Fictional lot SYN-LOT-009 requires review. ${marker}` }, inputFilter: true, outputFilter: true, filterThreshold: 'ALLOW_SAFE', masking: 'none', structured: true }) });
  await assert.rejects(POST('/workbench/studioRun', payload('[MOCK_FILTER_REJECTED]')), error => error.status === 502);
  await assert.rejects(POST('/workbench/studioRun', payload('[MOCK_INVALID_JSON]')), error => error.status === 502);
  await assert.rejects(POST('/workbench/studioRun', payload('[MOCK_SCHEMA_MISMATCH]')), error => error.status === 502);
  await assert.rejects(POST('/workbench/studioRun', payload('[MOCK_TRUNCATED]')), error => error.status === 502);
  const { data } = await GET('/workbench/RequestAudits');
  assert.ok(data.value.some(row => row.kind === 'studio' && row.errorCode === 'PROVIDER_FAILURE'));
  for (const code of ['INVALID_JSON', 'SCHEMA_MISMATCH', 'TRUNCATED_RESPONSE']) assert.ok(data.value.some(row => row.kind === 'studio' && row.status === 'INVALID_OUTPUT' && row.errorCode === code));
  assert.equal(JSON.stringify(data.value).includes('SYN-LOT-009'), false);
});
test('CAP serves built frontend entry point', async () => {
  const response = await GET('/workbench/index.html');
  assert.match(response.data, /SAP Enterprise AI Workbench/);
});

test('CAP indexes the synthetic library once and reuses cached vectors', async () => {
  const first = JSON.parse((await POST('/workbench/indexSyntheticCorpus', {})).data.value);
  const second = JSON.parse((await POST('/workbench/indexSyntheticCorpus', {})).data.value);
  assert.equal(first.documents, 12);
  assert.equal(second.embeddingRequests, 0);
  assert.ok(second.reusedChunks >= 12);
  const status = JSON.parse((await POST('/workbench/knowledgeStatus', {})).data.value);
  assert.ok(status.documents.filter(doc => doc.ID.startsWith('SYN-') && !doc.ID.startsWith('SYN-USER-') && !doc.ID.startsWith('SYN-TST-') && !doc.ID.startsWith('SYN-BCH-')).length >= 12);
  assert.equal(status.indexedChunks, status.totalChunks);
  assert.equal(status.embeddingProvider, 'mock');
});
test('CAP lexical search and RAG cite only indexed synthetic passages', async () => {
  const search = JSON.parse((await POST('/workbench/knowledgeSearch', { question: 'What happens after a temperature excursion?', mode: 'lexical', topK: 3, threshold: 0.2 })).data.value);
  assert.equal(search.queryEmbedding, null);
  assert.equal(search.sources[0].documentId, 'SYN-TMP-08');
  const answer = JSON.parse((await POST('/workbench/knowledgeAsk', { question: 'What happens after a temperature excursion?', model: 'anthropic--claude-4.5-haiku', mode: 'hybrid', topK: 3, threshold: 0.2 })).data.value);
  assert.equal(answer.provider, 'mock');
  assert.equal(answer.citationsValid, true);
  assert.equal(answer.factualGrounding, 'unverified');
  assert.equal(answer.complete, true);
  assert.ok(answer.citations.length);
  assert.ok(answer.sources.some(source => source.id === answer.citations[0]));
  const noEvidence = JSON.parse((await POST('/workbench/knowledgeAsk', { question: 'Who won the fictional solar football cup?', model: 'anthropic--claude-4.5-haiku', mode: 'lexical', topK: 3, threshold: 0.5 })).data.value);
  assert.equal(noEvidence.unsupported, true);
  assert.equal(noEvidence.sources.length, 0);
});
test('CAP knowledge editor permission and sensitive question validation', async () => {
  await assert.rejects(POST('/workbench/indexSyntheticCorpus', {}, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
  await assert.rejects(POST('/workbench/ingestSyntheticDocument', { documentId: 'SYN-USER-1', title: 'Fictional note', category: 'Test', text: 'Synthetic educational example. Fictional note with enough text to pass local validation.' }, { auth: { username: 'viewer', password: '' } }), error => error.status === 403);
  await assert.rejects(POST('/workbench/knowledgeSearch', { question: 'email john@example.com', mode: 'lexical', topK: 3, threshold: 0.2 }), error => error.status === 400);
});
test('CAP accepts only fictional local documents and increments their version', async () => {
  const documentId = `SYN-USER-${Date.now()}`;
  const base = { documentId, title: 'Fictional receiving note', category: 'Test', text: 'Synthetic educational example. A fictional receipt is checked by a second reviewer before any inventory correction.' };
  await assert.rejects(POST('/workbench/ingestSyntheticDocument', { ...base, text: 'patient john@example.com' }), error => error.status === 400);
  await POST('/workbench/ingestSyntheticDocument', base);
  await POST('/workbench/ingestSyntheticDocument', { ...base, text: 'Synthetic educational example. A revised fictional receipt requires an inventory controller and second reviewer before correction.' });
  const status = JSON.parse((await POST('/workbench/knowledgeStatus', {})).data.value);
  assert.equal(status.documents.find(doc => doc.ID === documentId).version, 2);
});
test('document changes increment version while retrieval excludes superseded chunks', async () => {
  const knowledge = require('../srv/lib/knowledge');
  const entities = cds.entities('workbench');
  const doc = { id: `SYN-TST-${Date.now()}`, title: 'Fictional version fixture', category: 'Test', text: 'Synthetic educational example. The fictional procedure says to check the old inventory ledger before review.' };
  await cds.db.tx(async tx => {
    await knowledge.indexCorpus(tx, entities, { documents: [doc] });
    await knowledge.indexCorpus(tx, entities, { documents: [{ ...doc, text: 'Synthetic educational example. The fictional procedure now requires a current recount and independent reviewer approval.' }] });
    const current = await knowledge.loadCurrentChunks(tx, entities);
    assert.ok(current.some(chunk => chunk.documentId === doc.id && chunk.version === 2));
    assert.ok(!current.some(chunk => chunk.documentId === doc.id && chunk.version === 1));
  });
});
test('ingestion batches two new chunks into one embedding request', async () => {
  const knowledge = require('../srv/lib/knowledge');
  const entities = cds.entities('workbench');
  const suffix = Date.now();
  const docs = [
    { id: `SYN-BCH-${suffix}1`, title: 'Fictional batch one', category: 'Test', text: `Synthetic educational example. A unique first rehearsal count ${suffix} uses fictional lot alpha and human verification.` },
    { id: `SYN-BCH-${suffix}2`, title: 'Fictional batch two', category: 'Test', text: `Synthetic educational example. A distinct second rehearsal count ${suffix} uses fictional lot beta and audit verification.` }
  ];
  await cds.db.tx(async tx => {
    const result = await knowledge.indexCorpus(tx, entities, { documents: docs });
    assert.equal(result.embeddingRequests, 1);
  });
});
test('rechunking removes stale current-version chunks without bumping document version', async () => {
  const knowledge = require('../srv/lib/knowledge');
  const entities = cds.entities('workbench');
  const doc = { id: `SYN-RCH-${Date.now()}`, title: 'Fictional chunk fixture', category: 'Test', text: `Synthetic educational example. ${Array.from({ length: 100 }, (_, i) => `fictionalword${i}`).join(' ')}` };
  const oldSize = process.env.RAG_CHUNK_WORDS, oldOverlap = process.env.RAG_CHUNK_OVERLAP;
  try {
    await cds.db.tx(async tx => {
      process.env.RAG_CHUNK_WORDS = '30'; process.env.RAG_CHUNK_OVERLAP = '5';
      await knowledge.indexCorpus(tx, entities, { documents: [doc] });
      const before = (await knowledge.loadCurrentChunks(tx, entities)).filter(chunk => chunk.documentId === doc.id);
      process.env.RAG_CHUNK_WORDS = '90'; process.env.RAG_CHUNK_OVERLAP = '15';
      await knowledge.indexCorpus(tx, entities, { documents: [doc] });
      const after = (await knowledge.loadCurrentChunks(tx, entities)).filter(chunk => chunk.documentId === doc.id);
      assert.ok(before.length > after.length);
      assert.ok(after.every(chunk => chunk.version === 1));
    });
  } finally {
    if (oldSize === undefined) delete process.env.RAG_CHUNK_WORDS; else process.env.RAG_CHUNK_WORDS = oldSize;
    if (oldOverlap === undefined) delete process.env.RAG_CHUNK_OVERLAP; else process.env.RAG_CHUNK_OVERLAP = oldOverlap;
  }
});
test('CAP RAG abstains when a numeric threshold is absent from retrieved passages', async () => {
  const response = await POST('/workbench/knowledgeAsk', { question: 'What is the exact freezer alarm threshold in Celsius?', model: 'anthropic--claude-4.5-haiku', mode: 'hybrid', topK: 3, threshold: 0.2 });
  const answer = JSON.parse(response.data.value);
  assert.equal(answer.unsupported, true);
  assert.equal(answer.generationMs, 0);
});
