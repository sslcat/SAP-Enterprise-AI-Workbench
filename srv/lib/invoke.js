const { getProvider } = require('./provider');
const { checkRate } = require('./limits');
const { randomUUID } = require('node:crypto');

function classify(error) {
  if (error.code === 'RATE_LIMIT') return 'RATE_LIMIT';
  if (error.code === 'NO_BINDING') return 'NO_BINDING';
  if (error.code === 'APPROVAL_REQUIRED') return 'APPROVAL_REQUIRED';
  if (error.code === 'PROVIDER_FILTERED') return 'PROVIDER_FILTERED';
  if (['PROVIDER_INPUT_FILTERED', 'PROVIDER_OUTPUT_FILTERED', 'PROVIDER_MASKING_REJECTED'].includes(error.code)) return error.code;
  if (error.code === 'PROVIDER_FAILURE') return 'PROVIDER_FAILURE';
  if (['INVALID_JSON', 'SCHEMA_MISMATCH', 'TRUNCATED_RESPONSE'].includes(error.code)) return error.code;
  if (['USAGE_LIMIT', 'INVALID_VECTOR', 'CANCELLED', 'INDEX_REQUIRED'].includes(error.code)) return error.code;
  if (error.name === 'AbortError') return 'TIMEOUT';
  const status = error.httpStatus || error.response?.status || error.cause?.response?.status || error.cause?.status || error.status;
  if (status === 429) return 'PROVIDER_RATE_LIMIT';
  if (status === 401 || status === 403) return 'PROVIDER_AUTH';
  if (status >= 500) return 'PROVIDER_UNAVAILABLE';
  if (status === 400 || status === 422) return 'PROVIDER_REJECTED';
  return error.code === 'PROVIDER_FAILURE' ? 'PROVIDER_FAILURE' : 'PROVIDER_ERROR';
}
async function invoke(input, identity = 'local') {
  const provider = getProvider();
  const correlationId = randomUUID();
  const started = performance.now();
  const configuredRetries = Number(process.env.AI_MAX_RETRIES || 0);
  const retries = ['knowledge-rag', 'studio'].includes(input.kind) ? 0 : Number.isFinite(configuredRetries) ? Math.min(1, Math.max(0, Math.floor(configuredRetries))) : 0;
  try {
    checkRate(identity);
    let response;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try { response = await provider.complete(input); break; }
      catch (error) {
        if (attempt === retries || ![429,503].includes(error.cause?.status || error.status)) throw error;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    }
    return { response, audit: { kind: input.kind, status: 'SUCCEEDED', provider: provider.mode, model: input.model, deploymentId: response.deploymentId, latencyMs: Math.round(performance.now() - started), inputTokens: response.usage?.input ?? null, outputTokens: response.usage?.output ?? null, providerHttpStatus: response.httpStatus ?? null, finishReason: /^[a-z_]{1,40}$/i.test(response.finishReason || '') ? response.finishReason : null, moduleStages: response.moduleExecution ? JSON.stringify(response.moduleExecution) : null, correlationId } };
  } catch (error) {
    const status = error.httpStatus || error.response?.status || error.cause?.response?.status || error.cause?.status || error.status;
    error.audit = { kind: input.kind, status: 'FAILED', provider: provider.mode, model: input.model, latencyMs: Math.round(performance.now() - started), inputTokens: error.usage?.input ?? null, outputTokens: error.usage?.output ?? null, providerHttpStatus: Number.isInteger(status) && status >= 100 && status <= 599 ? status : null, errorCode: classify(error), correlationId };
    throw error;
  }
}
module.exports = { invoke, classify };
