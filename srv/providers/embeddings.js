const { performance } = require('node:perf_hooks');
const { createHash } = require('node:crypto');
const { credentialsAvailable } = require('./sap');

const MODEL = 'text-embedding-3-small';
const MOCK_DIMENSIONS = 128;
const LIVE_DIMENSIONS = 1536;
let liveRequests = 0;
const synonyms = { variance: 'discrepancy', mismatch: 'discrepancy', difference: 'discrepancy', stock: 'inventory', ledger: 'inventory', units: 'quantity', recount: 'count', counting: 'count', excursion: 'temperature', cold: 'temperature', spike: 'temperature', release: 'approval', authorize: 'approval', signoff: 'approval', trace: 'traceability', history: 'audit', records: 'audit', handled: 'handle', handling: 'handle' };
const ignored = new Set(['the','and','for','with','what','when','how','does','should','from','this','that','are','was','have','which','who','a','an','be','is','to','of','in','on','by','as','it','synthetic','educational','example','fictional']);
const words = text => (text.toLowerCase().match(/[a-z0-9]+/g) || []).filter(word => word.length > 2 && !ignored.has(word));
function mockVector(text) {
  const vector = Array(MOCK_DIMENSIONS).fill(0);
  for (const raw of words(text)) {
    const token = synonyms[raw] || raw;
    const bucket = createHash('sha256').update(token).digest().readUInt16BE(0) % MOCK_DIMENSIONS;
    vector[bucket]++;
  }
  const norm = Math.hypot(...vector) || 1;
  return vector.map(value => value / norm);
}
function validateVector(vector, dimensions) {
  if (!Array.isArray(vector) || vector.length !== dimensions || vector.some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    throw Object.assign(new Error('Embedding vector has invalid dimensions or values'), { code: 'INVALID_VECTOR' });
  }
  return vector;
}
function validateInput(input, env = process.env) {
  const texts = typeof input === 'string' ? [input] : input;
  const maxBatch = Math.min(32, Math.max(1, Number(env.AI_EMBED_MAX_BATCH || 16)));
  const maxChars = Math.min(8000, Math.max(50, Number(env.AI_EMBED_MAX_CHARS || 4000)));
  if (!Array.isArray(texts) || texts.length < 1 || texts.length > maxBatch || texts.some(text => typeof text !== 'string' || !text.trim() || text.length > maxChars)) {
    throw Object.assign(new Error('Embedding input exceeds configured limits'), { code: 'INVALID_INPUT' });
  }
  return texts;
}
function boundedSignal(signal, env) {
  const controller = new AbortController();
  const timeoutMs = Math.min(120000, Math.max(1000, Number(env.AI_EMBED_TIMEOUT_MS || 30000)));
  const abort = () => controller.abort();
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, timeoutMs);
  return { signal: controller.signal, close: () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); } };
}
async function embed(input, options = {}) {
  const env = options.env || process.env;
  const texts = validateInput(input, env);
  const provider = env.AI_PROVIDER === 'sap' ? 'sap' : 'mock';
  const started = performance.now();
  if (provider === 'mock') return { vectors: texts.map(mockVector), provider, model: MODEL, deploymentId: null, dimensions: MOCK_DIMENSIONS, inputTokens: null, latencyMs: Math.round(performance.now() - started), httpStatus: null };
  if (env.AI_LIVE_EMBEDDINGS_APPROVED !== 'true') throw Object.assign(new Error('Live embeddings require separate approval'), { code: 'APPROVAL_REQUIRED' });
  const deploymentId = options.deploymentId || env.AI_EMBED_DEPLOYMENT_ID;
  if (!deploymentId || !/^[\w.-]{4,64}$/.test(deploymentId)) throw Object.assign(new Error('Pinned embedding deployment required'), { code: 'DEPLOYMENT_REQUIRED' });
  if (!credentialsAvailable()) throw Object.assign(new Error('AI Core binding unavailable'), { code: 'NO_BINDING' });
  const sessionCap = Number(env.AI_EMBED_SESSION_MAX_REQUESTS || 0);
  const byteCap = Number(env.AI_EMBED_LIVE_MAX_UTF8_BYTES || 0);
  if (!Number.isInteger(sessionCap) || sessionCap < 1 || !Number.isInteger(byteCap) || byteCap < 1 || texts.reduce((n, text) => n + Buffer.byteLength(text, 'utf8'), 0) > byteCap || liveRequests >= sessionCap) {
    throw Object.assign(new Error('Embedding experiment limit reached or unconfigured'), { code: 'USAGE_LIMIT' });
  }
  const { AzureOpenAiEmbeddingClient } = options.sdk || await import('@sap-ai-sdk/foundation-models');
  const client = new AzureOpenAiEmbeddingClient({ deploymentId, resourceGroup: env.AI_RESOURCE_GROUP || 'default' });
  const request = { input: texts.length === 1 ? texts[0] : texts, encoding_format: 'float', dimensions: LIVE_DIMENSIONS };
  const scoped = boundedSignal(options.signal, env);
  try {
    liveRequests++;
    const response = await client.run(request, { signal: scoped.signal });
    const rows = response.rawResponse?.data?.data;
    const vectors = Array.isArray(rows) ? rows.slice().sort((a, b) => a.index - b.index).map(row => row.embedding) : response.getEmbeddings();
    if (vectors.length !== texts.length) throw Object.assign(new Error('Embedding count mismatch'), { code: 'INVALID_VECTOR' });
    vectors.forEach(vector => validateVector(vector, LIVE_DIMENSIONS));
    return { vectors, provider, model: MODEL, deploymentId, dimensions: LIVE_DIMENSIONS, inputTokens: response.rawResponse?.data?.usage?.prompt_tokens ?? null, latencyMs: Math.round(performance.now() - started), httpStatus: response.rawResponse?.status ?? null };
  } catch (error) {
    if (scoped.signal.aborted) throw Object.assign(new Error('Embedding request cancelled or timed out'), { code: 'CANCELLED' });
    throw Object.assign(new Error('SAP embedding request failed'), { code: error?.cause?.response?.status === 429 ? 'RATE_LIMIT' : 'PROVIDER_FAILURE' });
  } finally { scoped.close(); }
}
function resetLiveRequests() { liveRequests = 0; }
module.exports = { embed, mockVector, validateVector, validateInput, resetLiveRequests, MODEL, MOCK_DIMENSIONS, LIVE_DIMENSIONS };
