const test = require('node:test');
const assert = require('node:assert/strict');
const studio = require('../srv/lib/orchestration-studio');
const registry = require('../srv/providers/prompt-registry');
const { buildConfig, complete, summarizeStudioStages, classifyOrchestrationRejection, studioFixtureDigest } = require('../srv/providers/sap');
const nativeProbes = require('./fixtures/native-orchestration-probes.json');
const { assessAnswer, hasConflictingEvidence, hasMinimumEvidence } = require('../srv/lib/knowledge');

const input = () => ({ model: 'anthropic--claude-4.5-haiku', template: 'Classify the fictional record: {{?record}}', variables: { record: 'Synthetic educational example. Fictional lot SYN-LOT-009 differs by 4 units; jane@example.com is invented.' }, inputFilter: true, outputFilter: true, filterThreshold: 'ALLOW_SAFE_LOW', masking: 'anonymization', structured: true });

test('studio renders native placeholders and rejects unsafe or missing variables', () => {
  assert.match(studio.renderPreview(input()), /SYN-LOT-009/);
  assert.equal(studio.metadata(input()).storesPromptContent, false);
  assert.throws(() => studio.validate({ ...input(), variables: {} }), /record/);
  assert.throws(() => studio.validate({ ...input(), variables: { record: 'Synthetic educational example. jane@realcompany.com' } }), /example/);
  assert.throws(() => studio.validate({ ...input(), variables: { record: 'Synthetic educational example. jane@example.com.evil' } }), /example/);
  assert.throws(() => studio.validate({ ...input(), variables: { record: 'Synthetic educational example. patient data.' } }), /Sensitive/);
});
test('SDK config uses native templating, filtering, masking, schema and zero model retries', () => {
  const config = buildConfig({ kind: 'studio', studio: input() });
  assert.match(config.promptTemplating.prompt.template[1].content, /{{\?record}}/);
  assert.equal(config.promptTemplating.model.max_retries, 0);
  assert.equal(config.filtering.input.filters.length, 1);
  assert.equal(config.filtering.output.filters.length, 1);
  assert.equal(config.filtering.input.filters[0].type, 'azure_content_safety');
  assert.deepEqual(config.filtering.input.filters[0].config, { hate: 2, violence: 2, sexual: 2, self_harm: 2 });
  assert.equal(config.masking.providers.length, 1);
  assert.equal(config.masking.masking_providers, undefined);
  assert.equal(config.promptTemplating.prompt.response_format.type, 'json_schema');
  assert.equal(config.promptTemplating.prompt.response_format.json_schema.strict, true);
  assert.equal(config.promptTemplating.prompt.response_format.json_schema.schema.$schema, undefined);
  assert.equal(config.promptTemplating.prompt.response_format.json_schema.schema.properties.requiresHumanReview.type, 'boolean');
  const noModules = buildConfig({ kind: 'studio', studio: { ...input(), inputFilter: false, outputFilter: false, masking: 'none', structured: false } });
  assert.equal(noModules.filtering, undefined);
  assert.equal(noModules.masking, undefined);
  const llama = buildConfig({ kind: 'studio', studio: { ...input(), filterProvider: 'llama_guard_3_8b' } });
  assert.equal(llama.filtering.input.filters[0].type, 'llama_guard_3_8b');
  assert.equal(llama.filtering.output.filters[0].type, 'llama_guard_3_8b');
});
test('installed SAP SDK serializes current V2 masking providers unchanged', async () => {
  const { constructCompletionPostRequest } = await import('../node_modules/@sap-ai-sdk/orchestration/dist/util/module-config.js');
  const body = constructCompletionPostRequest(buildConfig({ kind: 'studio', studio: input() }), { placeholderValues: input().variables }, false);
  assert.equal(body.config.modules.masking.providers.length, 1);
  assert.equal(body.config.modules.masking.masking_providers, undefined);
  assert.equal(body.placeholder_values.record, input().variables.record);
  assert.equal(body.config.modules.prompt_templating.prompt.template[1].content, input().template);
});
test('structured output requires exact schema and human review', () => {
  const good = JSON.stringify({ classification: 'INVENTORY', summary: 'Fictional inventory count requires review.', requiresHumanReview: true });
  assert.equal(studio.parseStructured(good).classification, 'INVENTORY');
  assert.throws(() => studio.parseStructured('{'), error => error.code === 'INVALID_JSON' && error.outputShape === 'json_prefix');
  assert.throws(() => studio.parseStructured('```json\n{}\n```'), error => error.code === 'INVALID_JSON' && error.outputShape === 'markdown_fence');
  assert.throws(() => studio.parseStructured(undefined), error => error.code === 'INVALID_JSON' && error.outputShape === 'non_string');
  assert.throws(() => studio.parseStructured(good.replace('true', 'false')), error => error.code === 'SCHEMA_MISMATCH');
  assert.throws(() => studio.parseStructured(good, 'length', 74, 120), error => error.code === 'TRUNCATED_RESPONSE');
  assert.throws(() => studio.parseStructured(good, null, 120, 120), error => error.code === 'TRUNCATED_RESPONSE');
});
test('native stage evidence reports only synthetic fixture outcomes', () => {
  const evidence = summarizeStudioStages({
    templating: [{ role: 'user', content: input().variables.record }],
    input_masking: { message: 'done', data: { masked_template: '[{"content":"MASKED_EMAIL"}]', privateValue: 'jane@example.com' } },
    input_filtering: { data: { llama_guard_3_8b: { hate: false, violent_crimes: true, self_harm: false, privateContent: 'jane@example.com' } } }
  }, input());
  assert.equal(evidence.templatingRecordPresent, true);
  assert.equal(evidence.maskedTemplateEmailAbsent, true);
  assert.equal(evidence.inputFiltering, true);
  assert.equal(evidence.inputLlamaCategories.violent_crimes, true);
  assert.equal(evidence.inputLlamaCategories.privateContent, undefined);
  assert.equal(JSON.stringify(evidence).includes('jane@example.com'), false);
  assert.equal(JSON.stringify(evidence).includes('MASKED_EMAIL'), false);
  assert.equal(summarizeStudioStages({ input_masking: { message: 'done' } }, input()).maskedTemplateEmailAbsent, null);
});
test('native module rejections classify from documented location without retaining response body', () => {
  const rejected = { cause: { response: { status: 400, data: { error: { location: 'Filtering Module - Input Filter', intermediate_results: { templating: 'jane@example.com' } } } } } };
  assert.equal(classifyOrchestrationRejection(rejected).code, 'PROVIDER_INPUT_FILTERED');
  assert.equal(JSON.stringify({ code: rejected.code }).includes('jane@example.com'), false);
  const output = { cause: { response: { status: 400, data: { error: { location: 'Filtering Module - Output Filter' } } } } };
  assert.equal(classifyOrchestrationRejection(output).code, 'PROVIDER_OUTPUT_FILTERED');
  const masking = { cause: { response: { status: 400, data: { error: { location: 'Masking Module - Input' } } } } };
  assert.equal(classifyOrchestrationRejection(masking).code, 'PROVIDER_MASKING_REJECTED');
});
test('five independent synthetic probes have bounded, stable approval fingerprints', () => {
  assert.deepEqual(nativeProbes.map(probe => probe.id), ['templating', 'structured', 'masking', 'input-filter', 'output-filter']);
  const hashes = nativeProbes.map(probe => {
    const validated = studio.validate(probe.config);
    assert.ok(Buffer.byteLength(studio.renderPreview(validated), 'utf8') <= 1000);
    return studioFixtureDigest(validated);
  });
  assert.equal(new Set(hashes).size, 5);
  assert.ok(hashes.every(hash => /^[a-f0-9]{64}$/.test(hash)));
  assert.deepEqual(nativeProbes.map(probe => [probe.config.inputFilter, probe.config.outputFilter, probe.config.masking !== 'none', probe.config.structured]), [
    [false, false, false, false], [false, false, false, true], [false, false, true, false], [true, false, false, false], [false, true, false, false]
  ]);
});
test('studio SAP execution is gated independently of previous inference approval', async () => {
  const previous = { inference: process.env.AI_LIVE_INFERENCE_APPROVED, studio: process.env.AI_LIVE_ORCHESTRATION_STUDIO_APPROVED };
  try {
    process.env.AI_LIVE_INFERENCE_APPROVED = 'true'; process.env.AI_LIVE_ORCHESTRATION_STUDIO_APPROVED = 'false';
    await assert.rejects(complete({ kind: 'studio', studio: input() }), error => error.code === 'APPROVAL_REQUIRED');
  } finally {
    for (const [name, value] of [['AI_LIVE_INFERENCE_APPROVED', previous.inference], ['AI_LIVE_ORCHESTRATION_STUDIO_APPROVED', previous.studio]]) value === undefined ? delete process.env[name] : process.env[name] = value;
  }
});
test('studio approval without a pinned fixture and one-request cap cannot dispatch', async () => {
  const names = ['AI_LIVE_INFERENCE_APPROVED', 'AI_LIVE_ORCHESTRATION_STUDIO_APPROVED', 'AI_STUDIO_SESSION_MAX_REQUESTS', 'AI_STUDIO_APPROVED_CONFIG_SHA256'];
  const prior = Object.fromEntries(names.map(name => [name, process.env[name]]));
  try {
    process.env.AI_LIVE_INFERENCE_APPROVED = 'true'; process.env.AI_LIVE_ORCHESTRATION_STUDIO_APPROVED = 'true';
    process.env.AI_STUDIO_SESSION_MAX_REQUESTS = '1'; delete process.env.AI_STUDIO_APPROVED_CONFIG_SHA256;
    await assert.rejects(complete({ kind: 'studio', studio: input(), maxTokens: 120 }), error => error.code === 'USAGE_LIMIT');
  } finally { for (const name of names) prior[name] === undefined ? delete process.env[name] : process.env[name] = prior[name]; }
});
test('prompt registry facade is read only and strips prompt body', async () => {
  const prior = process.env.AI_NATIVE_PROMPT_READ_APPROVED;
  try {
    process.env.AI_NATIVE_PROMPT_READ_APPROVED = 'false';
    await assert.rejects(registry.listNativePrompts(), error => error.code === 'APPROVAL_REQUIRED');
    process.env.AI_NATIVE_PROMPT_READ_APPROVED = 'true';
    const fake = { listPromptTemplates: (query, headers) => ({ execute: async () => { assert.equal(query.includeSpec, false); assert.equal(query.scenario, 'sap-enterprise-ai-workbench'); assert.equal(headers['AI-Resource-Group'], 'default'); return { count: 1, resources: [{ name: 'fictional', version: '1', spec: { template: 'secret body' } }] }; } }) };
    const result = await registry.listNativePrompts({ resourceGroup: 'default' }, fake);
    assert.equal(result.templates[0].name, 'fictional');
    assert.equal(JSON.stringify(result).includes('secret body'), false);
    const configs = await registry.listNativeConfigurations({ resourceGroup: 'default' }, { listOrchestrationConfigs: (query, headers) => ({ execute: async () => { assert.equal(query.includeSpec, false); assert.equal(query.scenario, 'sap-enterprise-ai-workbench'); assert.equal(headers['AI-Resource-Group'], 'default'); return { count: 1, resources: [{ name: 'fictional-config', version: '0.0.1', spec: { secret: 'hidden' } }] }; } }) });
    assert.equal(configs.configurations[0].version, '0.0.1');
    assert.equal(JSON.stringify(configs).includes('hidden'), false);
  } finally { prior === undefined ? delete process.env.AI_NATIVE_PROMPT_READ_APPROVED : process.env.AI_NATIVE_PROMPT_READ_APPROVED = prior; }
});
test('installed registry SDK exposes proposed lifecycle operations without invoking them', () => {
  const { PromptTemplatesApi } = require('@sap-ai-sdk/prompt-registry');
  for (const method of ['createUpdatePromptTemplate', 'getPromptTemplateByUuid', 'listPromptTemplateHistory', 'deletePromptTemplate']) {
    assert.equal(typeof PromptTemplatesApi[method], 'function', method);
  }
});
test('RAG distinguishes complete citation IDs from factual support and truncation', () => {
  const sources = [{ id: 'SYN-TMP-08-v1-c1', text: 'Synthetic educational example. Lot SYN-LOT-009 differs by 4 units.' }];
  const valid = assessAnswer('The lot differs by 4 units [SYN-TMP-08-v1-c1].', sources, 'stop', 32, 100);
  assert.equal(valid.acceptable, true); assert.equal(valid.factualGrounding, 'unverified');
  assert.equal(assessAnswer('The lot differs by 9 units [SYN-TMP-08-v1-c1].', sources, 'stop', 32, 100).acceptable, false);
  assert.equal(assessAnswer('Lot SYN-LOT-999 differs [SYN-TMP-08-v1-c1].', sources, 'stop', 32, 100).acceptable, false);
  assert.equal(assessAnswer('The lot differs by 4 units [SYN-TMP-08-v1-c1].', sources, 'max_tokens', 100, 100).incomplete, true);
  assert.equal(assessAnswer('The lot differs by 4 units [SYN-TMP-08-v1-c1].', sources, null, 100, 100).incomplete, true);
  assert.equal(assessAnswer('Unsupported [SYN-FAKE-01-v1-c1].', sources, 'stop', 10, 100).citationsValid, false);
});
test('RAG abstains on conflicting fictional lot quantities and stale document versions', () => {
  const sources = [
    { id: 'SYN-INV-02-v2-c1', documentId: 'SYN-INV-02', version: 2, text: 'Synthetic educational example. SYN-LOT-009 count is 4 units.' },
    { id: 'SYN-INV-03-v1-c1', documentId: 'SYN-INV-03', version: 1, text: 'Synthetic educational example. SYN-LOT-009 count is 7 units.' }
  ];
  assert.equal(hasConflictingEvidence(sources), true);
  assert.equal(hasMinimumEvidence('How many units does SYN-LOT-009 contain?', sources), false);
  assert.equal(assessAnswer('The count is 4 units [SYN-INV-02-v2-c1].', sources, 'stop', 20, 100).acceptable, false);
  assert.equal(hasConflictingEvidence([sources[0], { ...sources[0], id: 'SYN-INV-02-v1-c1', version: 1 }]), true);
});
