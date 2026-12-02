// Deliberately local, deterministic feature hashing. No network calls or external data.
const documents = [
  { id: 'SYN-INV-01', title: 'Synthetic inventory discrepancy SOP', text: 'When a synthetic inventory count differs from the system quantity, isolate the affected lot, recount with a second reviewer, and document the variance before release.' },
  { id: 'SYN-QUA-02', title: 'Synthetic quality incident guide', text: 'A synthetic quality incident requires an initial severity assessment, a documented investigation, evidence preservation, and independent human approval of any corrective action.' },
  { id: 'SYN-TMP-03', title: 'Synthetic cold chain guide', text: 'For a synthetic temperature excursion, record duration and maximum temperature, quarantine the lot, check logger calibration, and request quality review.' },
  { id: 'SYN-DOC-04', title: 'Synthetic documentation guide', text: 'For a synthetic documentation gap, preserve the original record, identify missing fields, record an attributed correction, and seek supervisor review.' }
];
const tokenize = s => (s.toLowerCase().match(/[a-z]{3,}/g) || []).filter(x => !['the','and','for','with','from','that','this'].includes(x));
function hash(token) { let h = 2166136261; for (const c of token) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0) % 128; }
function embed(text) { const v = Array(128).fill(0); for (const token of tokenize(text)) v[hash(token)]++; const length = Math.hypot(...v) || 1; return v.map(x => x / length); }
function cosine(a, b) { return a.reduce((sum, x, i) => sum + x * b[i], 0); }
function chunks() { return documents.flatMap(d => d.text.split(/(?<=\.)\s+/).map((text, i) => ({ id: `${d.id}-${i + 1}`, documentId: d.id, title: d.title, text }))); }
function retrieve(question, count = 2) { const q = embed(question); return chunks().map(c => ({ ...c, score: cosine(q, embed(c.text)) })).sort((a,b) => b.score - a.score).slice(0,count); }
module.exports = { documents, embed, cosine, chunks, retrieve };
