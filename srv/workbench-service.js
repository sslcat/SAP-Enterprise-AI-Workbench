const cds = require('@sap/cds');
const { randomUUID } = require('node:crypto');
const { chatInput, incidentOutput, parseHistory, safeModel, allowedModels, validateSyntheticInput } = require('./lib/validation');
const { invoke } = require('./lib/invoke');
const { classify } = require('./lib/invoke');
const { retrieve } = require('./lib/retrieval');
const { explore } = require('./lib/explorer');
const knowledge = require('./lib/knowledge');
const { checkRate } = require('./lib/limits');
const studio = require('./lib/orchestration-studio');
const { listNativePrompts, listNativeConfigurations } = require('./providers/prompt-registry');

module.exports = class WorkbenchService extends cds.ApplicationService {
  async init() {
    const { RequestAudits, IncidentReviews, KnowledgeDocuments, KnowledgeChunks, EmbeddingCache } = cds.entities('workbench');
    const knowledgeEntities = { KnowledgeDocuments, KnowledgeChunks, EmbeddingCache };
    const validateQuestion = req => {
      const question = String(req.data.question || '').trim();
      if (question.length < 8 || question.length > 500 || /@|\b(?:ssn|patient|customer|password|secret|api key)\b/i.test(question)) return req.reject(400, 'Use a synthetic question of 8-500 characters without sensitive data');
      return question;
    };
    const searchOptions = req => {
      const mode = req.data.mode || 'hybrid', topK = Number(req.data.topK ?? 3), threshold = req.data.threshold == null ? 0.25 : Number(req.data.threshold);
      if (!['lexical', 'semantic', 'hybrid'].includes(mode) || !Number.isInteger(topK) || topK < 1 || topK > 10 || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) return req.reject(400, 'Invalid ranking mode, topK, or threshold');
      return { mode, topK, threshold };
    };
    const audit = async (req, data) => { const ID = randomUUID(); await cds.tx(req).run(INSERT.into(RequestAudits).entries({ ID, ...data })); return ID; };
    const failedKnowledgeAudit = async (kind, error) => cds.db.tx(async tx => tx.run(INSERT.into(RequestAudits).entries({ ID: randomUUID(), kind, status: 'FAILED', provider: process.env.AI_PROVIDER === 'sap' ? 'sap' : 'mock', model: 'text-embedding-3-small', errorCode: classify(error), correlationId: randomUUID() })));
    const run = async (req, input, validateResponse) => {
      let result;
      try { result = await invoke(input, req.user?.id || 'local'); const validated = validateResponse ? validateResponse(result.response) : undefined; const auditId = await audit(req, result.audit); return { ...result, auditId, validated }; }
      catch (error) {
        // Commit failure metadata independently so the OData error rollback cannot erase it.
        const failedAudit = error.audit || (result && { ...result.audit, status: 'INVALID_OUTPUT', errorCode: ['INVALID_JSON', 'SCHEMA_MISMATCH', 'TRUNCATED_RESPONSE'].includes(error.code) ? error.code : 'SCHEMA_VALIDATION', outputShape: error.outputShape || null });
        if (failedAudit) await cds.db.tx(async tx => tx.run(INSERT.into(RequestAudits).entries({ ID: randomUUID(), ...failedAudit })));
        const message = failedAudit?.errorCode === 'RATE_LIMIT' ? 'Request limit reached; retry in a minute' : failedAudit?.errorCode === 'NO_BINDING' ? 'Authorized AI Core binding is unavailable' : failedAudit?.errorCode === 'APPROVAL_REQUIRED' ? 'Live inference is disabled pending authorization' : failedAudit?.errorCode === 'TRUNCATED_RESPONSE' ? 'Structured AI output was incomplete' : ['INVALID_JSON', 'SCHEMA_MISMATCH', 'SCHEMA_VALIDATION'].includes(failedAudit?.errorCode) ? 'Structured AI output failed validation' : 'AI provider request failed';
        return req.reject(failedAudit?.errorCode === 'RATE_LIMIT' ? 429 : failedAudit?.errorCode === 'NO_BINDING' ? 503 : failedAudit?.errorCode === 'APPROVAL_REQUIRED' ? 403 : 502, message);
      }
    };
    this.on('chat', async req => {
      let input;
      try { input = chatInput.parse({ ...req.data, history: parseHistory(req.data.historyJson), temperature: Number(req.data.temperature ?? 0.2), maxTokens: Number(req.data.maxTokens ?? 512) }); safeModel(input.model); }
      catch (error) { return req.reject(400, error.message); }
      const { response, auditId, audit: meta } = await run(req, { ...input, kind: 'chat' });
      return JSON.stringify({ content: response.content, usage: response.usage, latencyMs: meta.latencyMs, auditId, provider: meta.provider, model: input.model, deploymentId: meta.deploymentId, providerHttpStatus: response.httpStatus ?? null });
    });
    this.on('analyzeIncident', async req => {
      let description;
      try { safeModel(req.data.model); description = validateSyntheticInput(req.data.description); }
      catch (error) { return req.reject(400, error.message); }
      const { auditId, audit: meta, validated: result } = await run(req, { kind: 'incident', model: req.data.model, systemPrompt: 'Analyze only synthetic pharmaceutical records. Return strict JSON with category INVENTORY|QUALITY|TEMPERATURE|DOCUMENTATION|OTHER, severity LOW|MEDIUM|HIGH, summary, recommendedActions array, and requiresHumanReview true. Recommendations are for human review only.', userPrompt: description, history: [], temperature: 0, maxTokens: 600 }, response => incidentOutput.parse(JSON.parse(response.content)));
      const ID = randomUUID();
      await cds.tx(req).run(INSERT.into(IncidentReviews).entries({ ID, status: 'PENDING_REVIEW', category: result.category, severity: result.severity, summary: result.summary, actions: JSON.stringify(result.recommendedActions), audit_ID: auditId }));
      return JSON.stringify({ ID, ...result, status: 'PENDING_REVIEW', auditId, latencyMs: meta.latencyMs, provider: meta.provider });
    });
    this.on('reviewIncident', async req => {
      const { ID, note } = req.data;
      if (!ID || typeof note !== 'string' || note.trim().length < 10 || note.length > 1000) return req.reject(400, 'A review note of 10–1000 characters is required');
      const rows = await cds.tx(req).run(SELECT.from(IncidentReviews).where({ ID }));
      if (!rows.length) return req.reject(404, 'Incident review not found');
      if (rows[0].status !== 'PENDING_REVIEW') return req.reject(409, 'Incident already reviewed');
      await cds.tx(req).run(UPDATE(IncidentReviews).set({ status: 'REVIEWED', reviewerNote: note, reviewedAt: new Date().toISOString() }).where({ ID }));
      return JSON.stringify({ ID, status: 'REVIEWED' });
    });
    this.on('retrieve', async req => {
      if (process.env.AI_PROVIDER === 'sap') return req.reject(410, 'Legacy retrieval is local-only; use knowledgeAsk for authorized live RAG');
      const question = String(req.data.question || '').trim();
      if (question.length < 5 || question.length > 1000) return req.reject(400, 'Question must contain 5–1000 characters');
      try { safeModel(req.data.model); } catch (error) { return req.reject(400, error.message); }
      const sources = retrieve(question);
      const context = sources.map(s => `[${s.documentId}] ${s.text}`).join('\n');
      const { response, auditId, audit: meta } = await run(req, { kind: 'rag', model: req.data.model, systemPrompt: 'Answer using only the synthetic context. Cite source IDs in brackets. State uncertainty if unsupported.', userPrompt: `Context:\n${context}\n\nQuestion: ${question}`, history: [], temperature: 0, maxTokens: 512 });
      return JSON.stringify({ answer: response.content, sources: sources.map(({ documentId, title, score }) => ({ documentId, title, score })), retrievalMode: 'local hashed-vector', provider: meta.provider, auditId });
    });
    this.on('indexSyntheticCorpus', async req => {
      if (process.env.AI_PROVIDER === 'sap' && process.env.AI_LIVE_EMBEDDINGS_APPROVED !== 'true') return req.reject(403, 'Live embeddings require separate authorization');
      try {
        checkRate(`index:${req.user?.id}`);
        const started = performance.now();
        const approvedIds = process.env.AI_PROVIDER === 'sap' ? new Set((process.env.AI_INDEX_DOCUMENT_IDS || '').split(',').map(id => id.trim()).filter(Boolean)) : null;
        if (approvedIds && (!approvedIds.size || approvedIds.size > 2 || [...approvedIds].some(id => !knowledge.corpus.some(doc => doc.id === id)))) throw Object.assign(new Error('Bounded synthetic document selection required'), { code: 'APPROVAL_REQUIRED' });
        const documents = approvedIds ? knowledge.corpus.filter(doc => approvedIds.has(doc.id)) : knowledge.corpus;
        const result = await knowledge.indexCorpus(cds.tx(req), knowledgeEntities, { documents });
        await audit(req, { kind: 'index', status: 'SUCCEEDED', provider: result.provider, model: result.model, deploymentId: process.env.AI_PROVIDER === 'sap' ? process.env.AI_EMBED_DEPLOYMENT_ID : null, latencyMs: Math.round(performance.now() - started), inputTokens: result.inputTokens, correlationId: randomUUID() });
        return JSON.stringify(result);
      } catch (error) { await failedKnowledgeAudit('index', error); return req.reject(error.code === 'RATE_LIMIT' ? 429 : error.code === 'APPROVAL_REQUIRED' ? 403 : 502, error.code === 'RATE_LIMIT' ? 'Request limit reached' : 'Synthetic indexing failed'); }
    });
    this.on('ingestSyntheticDocument', async req => {
      if (process.env.AI_PROVIDER === 'sap') return req.reject(403, 'Custom document ingestion is local mock-only');
      const { documentId, title, category, text } = req.data;
      if (!/^SYN-USER-\d{1,16}$/.test(documentId || '') || typeof title !== 'string' || title.trim().length < 5 || title.length > 160 || typeof category !== 'string' || category.length < 3 || category.length > 60 || typeof text !== 'string' || !text.startsWith('Synthetic educational example.') || text.length < 50 || text.length > 3000 || /@|\b(?:ssn|patient|customer|password|api key|client secret)\b/i.test(text)) return req.reject(400, 'Only bounded, clearly fictional documents are accepted');
      try {
        checkRate(`ingest:${req.user?.id}`);
        return JSON.stringify(await knowledge.indexCorpus(cds.tx(req), knowledgeEntities, { documents: [{ id: documentId, title: title.trim(), category: category.trim(), text }] }));
      } catch (error) { return req.reject(error.code === 'RATE_LIMIT' ? 429 : 502, error.code === 'RATE_LIMIT' ? 'Request limit reached' : 'Synthetic document ingestion failed'); }
    });
    this.on('knowledgeStatus', async req => {
      const tx = cds.tx(req);
      const documents = await tx.run(SELECT.from(KnowledgeDocuments).columns('ID', 'title', 'category', 'version', 'status'));
      const chunks = await knowledge.loadCurrentChunks(tx, knowledgeEntities);
      return JSON.stringify({ documents, totalChunks: chunks.length, indexedChunks: chunks.filter(chunk => chunk.vector).length, embeddingModel: 'text-embedding-3-small', embeddingProvider: process.env.AI_PROVIDER === 'sap' ? 'sap' : 'mock', liveEmbeddingsApproved: process.env.AI_LIVE_EMBEDDINGS_APPROVED === 'true', liveRagApproved: process.env.AI_LIVE_RAG_APPROVED === 'true' });
    });
    this.on('knowledgeSearch', async req => {
      const question = validateQuestion(req);
      const options = searchOptions(req);
      try {
        checkRate(`search:${req.user?.id}`);
        const started = performance.now();
        const result = await knowledge.search(cds.tx(req), knowledgeEntities, question, options);
        const latencyMs = Math.round(performance.now() - started);
        await audit(req, { kind: 'search', status: 'SUCCEEDED', provider: result.queryEmbedding?.provider || 'local', model: result.queryEmbedding?.model, deploymentId: result.queryEmbedding?.deploymentId, latencyMs, inputTokens: result.queryEmbedding?.inputTokens, correlationId: randomUUID() });
        return JSON.stringify({ ...result, latencyMs });
      } catch (error) { await failedKnowledgeAudit('search', error); return req.reject(error.code === 'RATE_LIMIT' ? 429 : error.code === 'APPROVAL_REQUIRED' ? 403 : 502, error.code === 'RATE_LIMIT' ? 'Request limit reached' : error.code === 'APPROVAL_REQUIRED' ? 'Live embeddings require separate authorization' : 'Knowledge search failed'); }
    });
    this.on('knowledgeAsk', async req => {
      const question = validateQuestion(req);
      const options = searchOptions(req);
      try { safeModel(req.data.model); } catch (error) { return req.reject(400, error.message); }
      if (process.env.AI_PROVIDER === 'sap' && (process.env.AI_LIVE_EMBEDDINGS_APPROVED !== 'true' || process.env.AI_LIVE_RAG_APPROVED !== 'true' || process.env.AI_LIVE_INFERENCE_APPROVED !== 'true')) return req.reject(403, 'Live RAG requires separate authorization');
      let generationStarted = false;
      try {
        checkRate(`rag:${req.user?.id}`);
        const started = performance.now();
        const result = await knowledge.search(cds.tx(req), knowledgeEntities, question, options);
        const retrievalMs = Math.round(performance.now() - started);
        await audit(req, { kind: 'rag-embed', status: 'SUCCEEDED', provider: result.queryEmbedding?.provider || 'local', model: result.queryEmbedding?.model, deploymentId: result.queryEmbedding?.deploymentId, latencyMs: retrievalMs, inputTokens: result.queryEmbedding?.inputTokens, correlationId: randomUUID() });
        if (process.env.AI_PROVIDER === 'sap' && (result.queryEmbedding?.httpStatus !== 200 || result.queryEmbedding?.inputTokens == null || result.queryEmbedding.inputTokens > 500)) throw Object.assign(new Error('Unexpected embedding usage or status'), { code: 'USAGE_LIMIT' });
        if (!knowledge.hasMinimumEvidence(question, result.sources)) return JSON.stringify({ answer: 'The synthetic corpus does not establish an answer.', sources: result.sources, citations: [], citationsValid: false, factualGrounding: 'unverified', complete: true, unsupported: true, provider: result.queryEmbedding?.provider || 'local', retrievalMs, generationMs: 0, queryEmbedding: result.queryEmbedding });
        const prompt = knowledge.groundedPrompt(question, result.sources);
        generationStarted = true;
        const { response, auditId, audit: meta } = await run(req, { kind: 'knowledge-rag', model: req.data.model, ...prompt, history: [], temperature: 0, maxTokens: 100 });
        const assessment = knowledge.assessAnswer(response.content, result.sources, response.finishReason, response.usage?.output, 100);
        if (!assessment.acceptable) {
          await cds.tx(req).run(UPDATE(RequestAudits).set({ status: 'INVALID_OUTPUT', errorCode: assessment.incomplete ? 'TRUNCATED_RESPONSE' : assessment.citationsValid ? 'UNSUPPORTED_CLAIM' : 'CITATION_VALIDATION' }).where({ ID: auditId }));
          return JSON.stringify({ answer: assessment.incomplete ? 'The generated answer was incomplete; no answer is shown.' : 'The synthetic corpus does not establish a verifiable answer.', sources: result.sources, citations: assessment.citations, citationsValid: assessment.citationsValid, factualGrounding: 'unverified', complete: !assessment.incomplete, unsupported: true, provider: meta.provider, retrievalMs, generationMs: meta.latencyMs, queryEmbedding: result.queryEmbedding, auditId, finishReason: response.finishReason || null });
        }
        return JSON.stringify({ answer: response.content, sources: result.sources, citations: assessment.citations, citationsValid: true, factualGrounding: 'unverified', complete: true, unsupported: false, provider: meta.provider, retrievalMs, generationMs: meta.latencyMs, usage: response.usage, queryEmbedding: result.queryEmbedding, auditId, finishReason: response.finishReason || null, providerHttpStatus: response.httpStatus ?? null });
      } catch (error) { if (!generationStarted) await failedKnowledgeAudit('rag-embed', error); if (error.audit) throw error; return req.reject(error.code === 'RATE_LIMIT' ? 429 : error.code === 'APPROVAL_REQUIRED' ? 403 : 502, error.code === 'RATE_LIMIT' ? 'Request limit reached' : 'Knowledge answer failed'); }
    });
    this.on('comparePrompts', async req => {
      const model = req.data.model;
      try { safeModel(model); if (!req.data.promptA?.trim() || !req.data.promptB?.trim()) throw new Error('Both prompts are required'); }
      catch (error) { return req.reject(400, error.message); }
      const outputs = [];
      for (const prompt of [req.data.promptA, req.data.promptB]) {
        const { response, auditId, audit: meta } = await run(req, { kind: 'compare', model, systemPrompt: '', userPrompt: prompt, history: [], temperature: 0, maxTokens: 512 });
        outputs.push({ content: response.content, auditId, latencyMs: meta.latencyMs });
      }
      return JSON.stringify({ outputs, provider: process.env.AI_PROVIDER === 'sap' ? 'sap' : 'mock' });
    });
    this.on('savePromptVersion', async req => {
      const { name, systemPrompt, userPrompt, model } = req.data;
      if (typeof name !== 'string' || !/^[A-Za-z][A-Za-z0-9 _-]{2,60}$/.test(name) || typeof systemPrompt !== 'string' || systemPrompt.length > 2000 || typeof userPrompt !== 'string' || userPrompt.length < 10 || userPrompt.length > 4000) return req.reject(400, 'Invalid local prompt template');
      try { safeModel(model); studio.syntheticOnly(systemPrompt); studio.syntheticOnly(userPrompt); } catch (error) { return req.reject(400, error.message); }
      const tx = cds.tx(req);
      const rows = await tx.run(SELECT.from('workbench.PromptTemplates').columns('version').where({ name }));
      const version = rows.reduce((max, row) => Math.max(max, row.version || 0), 0) + 1;
      const ID = randomUUID();
      await tx.run(INSERT.into('workbench.PromptTemplates').entries({ ID, name, version, systemPrompt, userPrompt, model }));
      return JSON.stringify({ ID, name, version, storage: 'local CAP SQLite' });
    });
    const parseStudio = req => { try { return studio.validate(JSON.parse(req.data.configJson)); } catch (error) { return req.reject(400, error.message); } };
    this.on('studioPreview', req => {
      const input = parseStudio(req);
      try { safeModel(input.model); return JSON.stringify({ preview: studio.renderPreview(input), metadata: studio.metadata(input), provider: 'local preview', nativeExecution: false }); }
      catch (error) { return req.reject(400, error.message); }
    });
    this.on('studioRun', async req => {
      const input = parseStudio(req);
      try { safeModel(input.model); } catch (error) { return req.reject(400, error.message); }
      if (process.env.AI_PROVIDER === 'sap' && process.env.AI_LIVE_ORCHESTRATION_STUDIO_APPROVED !== 'true') return req.reject(403, 'Native orchestration studio requires new approval');
      const { response, auditId, audit: meta, validated } = await run(req, { kind: 'studio', studio: input, model: input.model, systemPrompt: '', userPrompt: studio.renderPreview(input), history: [], temperature: 0, maxTokens: 120 }, input.structured ? response => studio.parseStructured(response.content, response.finishReason, response.usage?.output, 120) : undefined);
      const output = input.structured ? validated : response.content;
      return JSON.stringify({ output, metadata: studio.metadata(input), moduleExecution: response.moduleExecution || null, auditId, provider: meta.provider, nativeExecution: meta.provider === 'sap', latencyMs: meta.latencyMs, usage: response.usage, finishReason: response.finishReason, providerHttpStatus: response.httpStatus ?? null });
    });
    this.on('nativePromptRegistry', async req => {
      if (process.env.AI_PROVIDER !== 'sap' || process.env.AI_NATIVE_PROMPT_READ_APPROVED !== 'true') return req.reject(403, 'Native prompt registry reads require separate authorization');
      try { const [prompts, configurations] = await Promise.all([listNativePrompts(), listNativeConfigurations()]); return JSON.stringify({ prompts, configurations, source: 'SAP AI Core prompt registry', readOnly: true }); }
      catch { return req.reject(502, 'Native prompt registry read failed; check service permissions'); }
    });
    this.on('explore', async req => { try { return JSON.stringify(await explore()); } catch { return req.reject(502, 'Unable to retrieve AI Core metadata; check authorized binding and permissions'); } });
    this.on('capabilities', () => JSON.stringify({ provider: process.env.AI_PROVIDER === 'sap' ? 'sap' : 'mock', inferenceApproved: process.env.AI_LIVE_INFERENCE_APPROVED === 'true', ephemeral: process.env.AI_DEMO_EPHEMERAL === 'true', models: allowedModels().map(name => ({ name, availability: process.env.AI_PROVIDER === 'sap' ? 'unverified' : 'simulated' })), nativeFiltering: process.env.AI_NATIVE_FILTERING === 'true', nativeMasking: process.env.AI_NATIVE_MASKING === 'true', nativeJsonSchema: process.env.AI_NATIVE_JSON_SCHEMA === 'true' }));
    return super.init();
  }
};
