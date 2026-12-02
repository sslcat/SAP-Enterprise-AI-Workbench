const { retrieve } = require('../lib/retrieval');
function mockCompletion(input) {
  if (input.userPrompt.includes('[MOCK_FAILURE]')) throw Object.assign(new Error('Synthetic provider failure'), { code: 'PROVIDER_FAILURE' });
  if (input.kind === 'studio') {
    if (input.userPrompt.includes('[MOCK_FILTER_REJECTED]')) throw Object.assign(new Error('Synthetic filter rejection'), { status: 400, code: 'PROVIDER_FAILURE' });
    return { content: input.userPrompt.includes('[MOCK_INVALID_JSON]') ? '{invalid' : JSON.stringify({ classification: 'INVENTORY', summary: 'Fictional stock discrepancy requires an independent recount.', requiresHumanReview: !input.userPrompt.includes('[MOCK_SCHEMA_MISMATCH]') }), usage: null, deploymentId: null, requestId: null, finishReason: input.userPrompt.includes('[MOCK_TRUNCATED]') ? 'length' : 'stop', httpStatus: null };
  }
  if (input.kind === 'incident') {
    const text = input.userPrompt.toLowerCase();
    const category = /temperature|cold chain|freezer/.test(text) ? 'TEMPERATURE' : /inventory|count|stock/.test(text) ? 'INVENTORY' : /quality|defect/.test(text) ? 'QUALITY' : 'OTHER';
    return { content: JSON.stringify({ category, severity: /quarantine|excursion|contamination/.test(text) ? 'HIGH' : 'MEDIUM', summary: `Synthetic ${category.toLowerCase()} incident: evidence requires independent review.`, recommendedActions: ['Quarantine affected synthetic lot pending review', 'Reconcile the source records with a second reviewer', 'Document findings and obtain human approval'], requiresHumanReview: true }), usage: null, deploymentId: null, requestId: null };
  }
  if (input.kind === 'knowledge-rag') {
    const match = input.userPrompt.match(/SOURCE \[(SYN-[A-Z]+-\d+-v\d+-c\d+)\]\n([^\n]+)/);
    return { content: match ? `${match[2]} [${match[1]}]` : 'The synthetic corpus does not establish an answer.', usage: null, deploymentId: null, requestId: null };
  }
  const match = retrieve(input.userPrompt, 1)[0];
  return { content: input.kind === 'rag' ? `Based on ${match.documentId}: ${match.text}` : `Mock response for ${input.model}: ${input.userPrompt.slice(0,180)}`, usage: null, deploymentId: null, requestId: null };
}
module.exports = { complete: async input => mockCompletion(input), mode: 'mock' };
