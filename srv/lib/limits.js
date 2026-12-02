const buckets = new Map();
function checkRate(key, now = Date.now(), configuredLimit = Number(process.env.AI_MAX_REQUESTS_PER_MINUTE || 12)) { const limit = Number.isFinite(configuredLimit) ? Math.max(1, Math.min(60, Math.floor(configuredLimit))) : 12; const recent = (buckets.get(key) || []).filter(t => now - t < 60000); if (recent.length >= limit) throw Object.assign(new Error('Request limit reached; retry in a minute'), { code: 'RATE_LIMIT' }); recent.push(now); buckets.set(key, recent); }
function resetRates() { buckets.clear(); }
module.exports = { checkRate, resetRates };
