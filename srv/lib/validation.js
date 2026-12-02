const { z } = require('zod');
const chatInput = z.object({
  model: z.string().min(1).max(120),
  systemPrompt: z.string().max(4000).default(''),
  userPrompt: z.string().min(1).max(8000),
  history: z.array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(8000) })).max(12).default([]),
  temperature: z.number().min(0).max(1).default(0.2),
  maxTokens: z.number().int().min(32).max(2048).default(512)
});
const incidentOutput = z.object({
  category: z.enum(['INVENTORY', 'QUALITY', 'TEMPERATURE', 'DOCUMENTATION', 'OTHER']),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH']),
  summary: z.string().min(10).max(1000),
  recommendedActions: z.array(z.string().min(5).max(300)).min(1).max(6),
  requiresHumanReview: z.literal(true)
});
function parseHistory(value) { if (!value) return []; try { return JSON.parse(value); } catch { throw new Error('historyJson must be valid JSON'); } }
function allowedModels() { return (process.env.AI_ALLOWED_MODELS || 'anthropic--claude-4.5-haiku,gpt-5-mini').split(',').map(x => x.trim()).filter(Boolean); }
function safeModel(model) { if (!allowedModels().includes(model)) throw new Error('Model is not in the configured allowlist'); return model; }
function validateSyntheticInput(text) { if (typeof text !== 'string' || text.length < 20 || text.length > 3000) throw new Error('Incident description must contain 20–3000 characters'); if (/@|\b(?:ssn|social security|patient|customer|password|secret|api key)\b/i.test(text)) throw new Error('Remove personal, customer, or secret data; use synthetic records only'); return text; }
module.exports = { chatInput, incidentOutput, parseHistory, safeModel, allowedModels, validateSyntheticInput };
