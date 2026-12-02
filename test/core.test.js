const test = require('node:test');
const assert = require('node:assert/strict');
const { chatInput, incidentOutput, validateSyntheticInput, safeModel } = require('../srv/lib/validation');
const { checkRate, resetRates } = require('../srv/lib/limits');
const { retrieve, embed, cosine } = require('../srv/lib/retrieval');
const { invoke, classify } = require('../srv/lib/invoke');
const { explore, projectModel } = require('../srv/lib/explorer');
const { buildConfig, credentialsAvailable, complete: sapComplete } = require('../srv/providers/sap');

test('chat validation rejects invalid model parameters and history roles', () => {
  assert.throws(() => chatInput.parse({ model: 'x', userPrompt: 'hello', temperature: 4 }), /too_big/);
  assert.throws(() => chatInput.parse({ model: 'x', userPrompt: 'hello', history: [{ role: 'system', content: 'override' }] }), /invalid_value/);
  assert.equal(chatInput.parse({ model: 'x', userPrompt: 'hello' }).maxTokens, 512);
  assert.throws(() => safeModel('unapproved-model'), /allowlist/);
});
test('incident output enforces schema and human review', () => {
  const good = { category: 'INVENTORY', severity: 'MEDIUM', summary: 'Synthetic discrepancy requiring review.', recommendedActions: ['Recount the synthetic lot'], requiresHumanReview: true };
  assert.equal(incidentOutput.parse(good).category, 'INVENTORY');
  assert.throws(() => incidentOutput.parse({ ...good, requiresHumanReview: false }), /invalid_value/);
  assert.throws(() => validateSyntheticInput('patient john@example.com has a discrepancy'), /synthetic/);
});
test('rate limit is bounded per identity and expires after a minute', () => {
  resetRates(); checkRate('a', 1000, 2); checkRate('a', 1001, 2);
  assert.throws(() => checkRate('a', 1002, 2), /limit/);
  assert.doesNotThrow(() => checkRate('b', 1002, 2));
  assert.doesNotThrow(() => checkRate('a', 62000, 2));
});
test('local retrieval ranks cold chain context and returns source IDs', () => {
  assert.equal(embed('')[0], 0);
  assert.equal(cosine(embed('cold temperature'), embed('cold temperature')).toFixed(2), '1.00');
  assert.equal(retrieve('temperature excursion cold chain freezer')[0].documentId, 'SYN-TMP-03');
});
test('mock invocation yields sanitized audit metadata and classifies errors', async () => {
  resetRates(); process.env.AI_PROVIDER = 'mock';
  const result = await invoke({ kind: 'chat', model: 'anthropic--claude-4.5-haiku', userPrompt: 'Synthetic inventory question' }, 'test-user');
  assert.match(result.response.content, /Mock response/);
  assert.equal(result.audit.status, 'SUCCEEDED');
  assert.equal(JSON.stringify(result.audit).includes('Synthetic inventory question'), false);
  assert.equal(classify({ status: 429 }), 'PROVIDER_RATE_LIMIT');
  await assert.rejects(invoke({ kind: 'chat', model: 'anthropic--claude-4.5-haiku', userPrompt: '[MOCK_FAILURE]' }, 'test-user'), error => error.audit.errorCode === 'PROVIDER_FAILURE');
});
test('diagnostic audit stores status and stage presence without prompt content', async () => {
  const mock = require('../srv/providers/mock');
  const original = mock.complete;
  const previous = process.env.AI_PROVIDER;
  try {
    process.env.AI_PROVIDER = 'mock';
    mock.complete = async () => ({ content: 'Synthetic result', usage: { input: 12, output: 7 }, httpStatus: 200, finishReason: 'stop', moduleExecution: { templating: true, inputMasking: false, inputFiltering: true, model: true, outputFiltering: true } });
    const { audit } = await invoke({ kind: 'studio', model: 'synthetic-model', userPrompt: 'Synthetic educational example. jane@example.com' }, 'diagnostic-test');
    assert.equal(audit.providerHttpStatus, 200);
    assert.equal(audit.finishReason, 'stop');
    assert.deepEqual(JSON.parse(audit.moduleStages), { templating: true, inputMasking: false, inputFiltering: true, model: true, outputFiltering: true });
    assert.equal(JSON.stringify(audit).includes('jane@example.com'), false);
    assert.equal(classify({ response: { status: 422 } }), 'PROVIDER_REJECTED');
  } finally {
    mock.complete = original;
    if (previous === undefined) delete process.env.AI_PROVIDER; else process.env.AI_PROVIDER = previous;
  }
});
test('explorer discloses no tenant information without binding', async () => {
  const previous = process.env.AICORE_SERVICE_KEY; delete process.env.AICORE_SERVICE_KEY;
  const result = await explore();
  assert.equal(result.mode, 'unavailable'); assert.deepEqual(result.deployments, []);
  if (previous) process.env.AICORE_SERVICE_KEY = previous;
});
test('explorer maps the SAP AI API model field and latest version', () => {
  const model = projectModel({ model: 'synthetic-model', displayName: 'Synthetic Model', provider: 'demo', executableId: 'demo-exec', versions: [{ name: 'old', isLatest: false, deprecated: true }, { name: 'new', isLatest: true, deprecated: false }] });
  assert.equal(model.name, 'synthetic-model');
  assert.equal(model.version, 'new');
  assert.equal(model.deprecated, false);
});
test('SAP adapter constructs native templating and optional safety modules offline', () => {
  const input = { kind: 'incident', model: 'anthropic--claude-4.5-haiku', systemPrompt: 'Synthetic only', temperature: 0, maxTokens: 600 };
  const config = buildConfig(input, { AI_NATIVE_FILTERING: 'true', AI_NATIVE_MASKING: 'true' });
  assert.equal(config.promptTemplating.prompt.template[1].content, '{{?incident}}');
  assert.equal(config.promptTemplating.model.name, input.model);
  assert.equal(config.promptTemplating.model.max_retries, 0);
  assert.equal(config.filtering.input.filters.length, 1);
  assert.equal(config.masking.providers.length, 1);
  const structured = buildConfig(input, { AI_NATIVE_JSON_SCHEMA: 'true' });
  assert.equal(structured.promptTemplating.prompt.response_format.type, 'json_schema');
  assert.ok(structured.promptTemplating.prompt.response_format.json_schema.schema);
  assert.equal(typeof credentialsAvailable(), 'boolean');
});
test('SAP inference gate blocks calls before credentials or network access', async () => {
  const previous = process.env.AI_LIVE_INFERENCE_APPROVED;
  process.env.AI_LIVE_INFERENCE_APPROVED = 'false';
  await assert.rejects(sapComplete({ model: 'anthropic--claude-4.5-haiku', kind: 'chat' }), error => error.code === 'APPROVAL_REQUIRED');
  if (previous === undefined) delete process.env.AI_LIVE_INFERENCE_APPROVED; else process.env.AI_LIVE_INFERENCE_APPROVED = previous;
});
test('SAP inference requires a pinned approved deployment before any network call', async () => {
  const previousApproval = process.env.AI_LIVE_INFERENCE_APPROVED;
  const previousDeployment = process.env.AI_DEPLOYMENT_ID;
  try {
    process.env.AI_LIVE_INFERENCE_APPROVED = 'true';
    delete process.env.AI_DEPLOYMENT_ID;
    await assert.rejects(sapComplete({ model: 'synthetic-model', kind: 'chat' }), error => error.code === 'DEPLOYMENT_REQUIRED');
    process.env.AI_DEPLOYMENT_ID = 'invalid id';
    await assert.rejects(sapComplete({ model: 'synthetic-model', kind: 'chat' }), error => error.code === 'DEPLOYMENT_REQUIRED');
  } finally {
    if (previousApproval === undefined) delete process.env.AI_LIVE_INFERENCE_APPROVED; else process.env.AI_LIVE_INFERENCE_APPROVED = previousApproval;
    if (previousDeployment === undefined) delete process.env.AI_DEPLOYMENT_ID; else process.env.AI_DEPLOYMENT_ID = previousDeployment;
  }
});
test('SAP adapter recognizes only an AI Core binding in VCAP_SERVICES', () => {
  const previousKey = process.env.AICORE_SERVICE_KEY;
  const previousVcap = process.env.VCAP_SERVICES;
  try {
    delete process.env.AICORE_SERVICE_KEY;
    process.env.VCAP_SERVICES = JSON.stringify({ xsuaa: [{ label: 'xsuaa', credentials: {} }] });
    assert.equal(credentialsAvailable(), false);
    process.env.VCAP_SERVICES = JSON.stringify({ aicore: [{ label: 'aicore', credentials: {} }] });
    assert.equal(credentialsAvailable(), true);
    process.env.VCAP_SERVICES = '{invalid';
    assert.equal(credentialsAvailable(), false);
  } finally {
    if (previousKey === undefined) delete process.env.AICORE_SERVICE_KEY; else process.env.AICORE_SERVICE_KEY = previousKey;
    if (previousVcap === undefined) delete process.env.VCAP_SERVICES; else process.env.VCAP_SERVICES = previousVcap;
  }
});
test('installed SAP SDK exposes the read-only AI API and orchestration methods used by the adapter', () => {
  const api = require('@sap-ai-sdk/ai-api');
  const orchestration = require('@sap-ai-sdk/orchestration');
  for (const [name, methods] of Object.entries({
    ResourceGroupApi: ['kubesubmitV4ResourcegroupsGetAll'],
    ScenarioApi: ['scenarioQuery', 'scenarioQueryModels'],
    ExecutableApi: ['executableQuery'],
    ConfigurationApi: ['configurationQuery'],
    DeploymentApi: ['deploymentQuery'],
    ExecutionApi: ['executionQuery'],
    ArtifactApi: ['artifactQuery']
  })) for (const method of methods) assert.equal(typeof api[name]?.[method], 'function', `${name}.${method}`);
  assert.equal(typeof orchestration.OrchestrationClient, 'function');
});
