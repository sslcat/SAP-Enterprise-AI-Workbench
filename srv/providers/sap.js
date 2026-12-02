const { OrchestrationClient, buildAzureContentSafetyFilter, buildDpiMaskingProvider } = require('@sap-ai-sdk/orchestration');
const { toJSONSchema } = require('zod');
const { incidentOutput } = require('../lib/validation');
const studio = require('../lib/orchestration-studio');
const { createHash } = require('node:crypto');
let liveRagRequests = 0;
let liveStudioRequests = 0;
function credentialsAvailable() {
  if (process.env.AICORE_SERVICE_KEY) return true;
  if (!process.env.VCAP_SERVICES) return false;
  try {
    const services = JSON.parse(process.env.VCAP_SERVICES);
    return Object.entries(services).some(([type, bindings]) =>
      Array.isArray(bindings) && bindings.some(binding => type === 'aicore' || binding?.label === 'aicore')
    );
  } catch {
    return false;
  }
}
function buildConfig(input, flags = process.env) {
  if (input.kind === 'studio') return studio.buildStudioConfig(input.studio);
  // SAP Orchestration defaults to two model retries; the app owns retry policy.
  const config = { promptTemplating: { model: { name: input.model, max_retries: 0, params: { temperature: input.temperature, max_tokens: input.maxTokens } } } };
  if (input.kind === 'incident') {
    config.promptTemplating.prompt = { template: [{ role: 'system', content: input.systemPrompt }, { role: 'user', content: '{{?incident}}' }] };
    if (flags.AI_NATIVE_JSON_SCHEMA === 'true') config.promptTemplating.prompt.response_format = { type: 'json_schema', json_schema: { name: 'synthetic_incident', strict: true, schema: toJSONSchema(incidentOutput) } };
  }
  // Native modules are opt-in until model support and company policy are verified live.
  if (flags.AI_NATIVE_FILTERING === 'true') config.filtering = {
    input: { filters: [buildAzureContentSafetyFilter('input', { hate: 'ALLOW_SAFE', violence: 'ALLOW_SAFE' })] },
    output: { filters: [buildAzureContentSafetyFilter('output', { hate: 'ALLOW_SAFE', violence: 'ALLOW_SAFE' })] }
  };
  if (flags.AI_NATIVE_MASKING === 'true') config.masking = { providers: [buildDpiMaskingProvider({ method: 'anonymization', entities: ['profile-email', 'profile-person'] })] };
  return config;
}
function summarizeStudioStages(stages, studioInput) {
  const record = studioInput?.variables?.record || '';
  const templating = Array.isArray(stages?.templating) ? stages.templating : null;
  const maskedTemplate = stages?.input_masking?.data?.masked_template;
  const email = record.match(/[a-z0-9._%+-]+@example\.(?:com|org|net)\b/i)?.[0];
  const llamaCategories = stage => {
    const categories = stage?.data?.llama_guard_3_8b;
    if (!categories || typeof categories !== 'object') return null;
    return Object.fromEntries(['hate', 'violent_crimes', 'self_harm'].map(key => [key, typeof categories[key] === 'boolean' ? categories[key] : null]));
  };
  return {
    templating: Boolean(stages?.templating),
    inputMasking: Boolean(stages?.input_masking),
    inputFiltering: Boolean(stages?.input_filtering),
    model: Boolean(stages?.llm),
    outputFiltering: Boolean(stages?.output_filtering),
    // Only results about the fictional fixture leave this process; intermediate text never does.
    templatingRecordPresent: templating && record ? templating.some(message => typeof message?.content === 'string' && message.content.includes(record)) : null,
    maskedTemplateEmailAbsent: typeof maskedTemplate === 'string' && email ? !maskedTemplate.includes(email) : null,
    inputLlamaCategories: llamaCategories(stages?.input_filtering),
    outputLlamaCategories: llamaCategories(stages?.output_filtering)
  };
}
function classifyOrchestrationRejection(error) {
  const status = error?.cause?.response?.status || error?.response?.status || error?.status;
  const location = error?.cause?.response?.data?.error?.location || error?.response?.data?.error?.location;
  if (status !== 400 || typeof location !== 'string') return error;
  if (/^Filtering Module - Input Filter$/i.test(location)) error.code = 'PROVIDER_INPUT_FILTERED';
  else if (/^Filtering Module - Output Filter$/i.test(location)) error.code = 'PROVIDER_OUTPUT_FILTERED';
  else if (/^Masking Module/i.test(location)) error.code = 'PROVIDER_MASKING_REJECTED';
  return error;
}
function studioFixtureDigest(studioInput) {
  const normalized = studio.validate(studioInput);
  return createHash('sha256').update(JSON.stringify({ ...normalized, variables: Object.fromEntries(Object.entries(normalized.variables).sort(([a], [b]) => a.localeCompare(b))) })).digest('hex');
}
async function complete(input) {
  if (process.env.AI_LIVE_INFERENCE_APPROVED !== 'true') throw Object.assign(new Error('Live inference disabled pending approval'), { code: 'APPROVAL_REQUIRED' });
  if (input.kind === 'studio') {
    if (process.env.AI_LIVE_ORCHESTRATION_STUDIO_APPROVED !== 'true') throw Object.assign(new Error('Native orchestration modules require new approval'), { code: 'APPROVAL_REQUIRED' });
    const cap = Number(process.env.AI_STUDIO_SESSION_MAX_REQUESTS || 0);
    const byteCap = Number(process.env.AI_STUDIO_MAX_PROMPT_UTF8_BYTES || 0);
    const approvedHash = process.env.AI_STUDIO_APPROVED_CONFIG_SHA256 || '';
    const normalized = studio.validate(input.studio);
    const digest = studioFixtureDigest(normalized);
    if (!Number.isInteger(cap) || cap !== 1 || liveStudioRequests >= cap || !Number.isInteger(byteCap) || byteCap < 1 || byteCap > 1000 || input.maxTokens > 120 || Buffer.byteLength(studio.renderPreview(normalized), 'utf8') > byteCap || !/^[a-f0-9]{64}$/.test(approvedHash) || digest !== approvedHash) throw Object.assign(new Error('Studio experiment cap or approved fixture mismatch'), { code: 'USAGE_LIMIT' });
    liveStudioRequests++;
  }
  if (input.kind === 'knowledge-rag') {
    if (process.env.AI_LIVE_RAG_APPROVED !== 'true') throw Object.assign(new Error('Live RAG requires separate approval'), { code: 'APPROVAL_REQUIRED' });
    const requestCap = Number(process.env.AI_RAG_SESSION_MAX_REQUESTS || 0);
    const byteCap = Number(process.env.AI_RAG_MAX_PROMPT_UTF8_BYTES || 0);
    if (!Number.isInteger(requestCap) || requestCap < 1 || !Number.isInteger(byteCap) || byteCap < 1 || Buffer.byteLength(`${input.systemPrompt}\n${input.userPrompt}`, 'utf8') > byteCap || input.maxTokens > 100 || liveRagRequests >= requestCap) throw Object.assign(new Error('RAG experiment limit reached or unconfigured'), { code: 'USAGE_LIMIT' });
    liveRagRequests++;
  }
  const deploymentId = process.env.AI_DEPLOYMENT_ID;
  if (!deploymentId || !/^[\w.-]{4,64}$/.test(deploymentId)) throw Object.assign(new Error('An approved orchestration deployment ID is required'), { code: 'DEPLOYMENT_REQUIRED' });
  if (!credentialsAvailable()) throw Object.assign(new Error('Authorized AI Core binding is unavailable'), { code: 'NO_BINDING' });
  const config = buildConfig(input);
  const client = new OrchestrationClient(config, { deploymentId });
  const messages = [...input.history, ...(input.systemPrompt ? [{ role: 'system', content: input.systemPrompt }] : []), { role: 'user', content: input.userPrompt }];
  const controller = new AbortController();
  const configuredTimeout = Number(process.env.AI_TIMEOUT_MS || 30000);
  const timeoutMs = Number.isFinite(configuredTimeout) ? Math.min(120000, Math.max(1000, configuredTimeout)) : 30000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try { response = await client.chatCompletion(input.kind === 'studio' ? { placeholderValues: input.studio.variables } : input.kind === 'incident' ? { placeholderValues: { incident: input.userPrompt } } : { messages }, { signal: controller.signal }); }
  catch (error) { throw classifyOrchestrationRejection(error); }
  finally { clearTimeout(timer); }
  const usage = response.getTokenUsage?.();
  const normalizedUsage = usage ? { input: usage.prompt_tokens ?? usage.input_tokens ?? null, output: usage.completion_tokens ?? usage.output_tokens ?? null } : null;
  const finishReason = response.getFinishReason?.() || null;
  const stages = input.kind === 'studio' ? response.getIntermediateResults?.() || {} : null;
  const moduleExecution = stages ? summarizeStudioStages(stages, input.studio) : null;
  if (finishReason === 'content_filter') throw Object.assign(new Error('Provider filtered output'), { code: 'PROVIDER_FILTERED', usage: normalizedUsage, httpStatus: response.rawResponse?.status ?? null });
  return { content: response.getContent(), finishReason, usage: normalizedUsage, moduleExecution, requestId: response.getRequestId?.() || null, deploymentId: response.getDeploymentId?.() || deploymentId, httpStatus: response.rawResponse?.status ?? null };
}
module.exports = { complete, credentialsAvailable, buildConfig, summarizeStudioStages, classifyOrchestrationRejection, studioFixtureDigest, mode: 'sap' };
