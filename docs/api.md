# CAP OData V4 API

Base path: `/workbench`. Metadata: `GET /workbench/$metadata`. Local mock Basic user: `developer` with empty password. Production: XSUAA scopes `WorkbenchUser`, `WorkbenchEditor`, and `WorkbenchReviewer`. All actions require `WorkbenchUser`; prompt writes require `WorkbenchEditor`; review requires `WorkbenchReviewer`.

OData actions return `{ "value": "<JSON string>" }`; the React client parses the inner JSON. This keeps the CDS contract simple but a typed structured return type would be preferable for a future public API revision.

For live SAP chat responses, `providerHttpStatus` is the upstream AI Core status exposed by the SAP SDK; it is `null` in mock mode. `deploymentId` identifies the pinned orchestration deployment used for the call. The actual deployment ID is omitted from public documentation. `RequestAudits` also includes nullable `providerHttpStatus`, `finishReason`, and `moduleStages` (JSON containing Boolean stage-presence flags). These diagnostics never contain prompt or response text. A stage flag says the SDK reported a stage result; it does not prove the masking or filtering effect.

| Method and route | Purpose | Request fields | Response highlights |
|---|---|---|---|
| `POST /workbench/chat` | Chat completion | `model`, `systemPrompt`, `userPrompt`, `historyJson`, `temperature`, `maxTokens` | `content`, `usage`, `latencyMs`, `auditId`, `provider`, `model`, `deploymentId`, `providerHttpStatus` |
| `POST /workbench/analyzeIncident` | Classify synthetic incident | `model`, `description` | Schema-checked category, severity, summary, actions, `PENDING_REVIEW` |
| `POST /workbench/reviewIncident` | Record human review | `ID`, `note` | `REVIEWED` |
| `POST /workbench/retrieve` | Legacy four-guide local retrieval; disabled in SAP mode | `question`, `model` | Local answer and source IDs |
| `POST /workbench/indexSyntheticCorpus` | Editor-only ingestion of bundled fictional corpus | none | Document/chunk counts, cache reuse, embedding request count |
| `POST /workbench/ingestSyntheticDocument` | Editor-only local mock ingestion and versioning | `documentId` (`SYN-USER-` plus digits), `title`, `category`, `text` | Versioned index result |
| `POST /workbench/knowledgeStatus` | Document library and provider state | none | Current documents, indexed chunks, embedding model, approval gates |
| `POST /workbench/knowledgeSearch` | Lexical, semantic, or hybrid search | `question`, `mode`, `topK` 1–10, `threshold` 0–1 | Ranked passages, lexical/cosine scores, query embedding usage and latency |
| `POST /workbench/knowledgeAsk` | Grounded RAG answer with checked citations | Search fields plus `model` | Answer or abstention, cited chunks, usage, retrieval/generation latency |
| `POST /workbench/comparePrompts` | Compare two variants | `model`, `promptA`, `promptB` | Two outputs and latencies |
| `POST /workbench/savePromptVersion` | Editor-only local prompt version creation | `name`, `systemPrompt`, `userPrompt`, `model` | Server-assigned version and local storage label |
| `POST /workbench/studioPreview` | Render a fictional orchestration template locally | `configJson` containing model, template, variables, module switches | Rendered preview and sanitized stage metadata; no AI call |
| `POST /workbench/studioRun` | Mock studio run, or separately approved SAP orchestration | Same `configJson` | Output, native/mock indicator, stage metadata, usage and latency |
| `POST /workbench/nativePromptRegistry` | Gated read-only native registry metadata | none | Prompt and orchestration configuration names/versions; no specs |
| `POST /workbench/explore` | Read AI Core metadata | none | Groups, scenarios, executables, configurations, deployments, executions, artifacts, models or `unavailable` |
| `POST /workbench/capabilities` | Show configured model candidates and native module switches | none | Candidate names, simulated/unverified status, provider mode |
| `GET/POST/PATCH/DELETE /workbench/PromptTemplates` | Local prompt versions | OData entity fields | Stored template rows |
| `GET /workbench/RequestAudits` | Metadata-only audit | OData query | Status, provider, model, latency, usage, upstream HTTP status, finish reason, stage-presence flags, error class |

Studio structured failures return a safe OData HTTP 502. The audit separates `TRUNCATED_RESPONSE`, `INVALID_JSON`, and `SCHEMA_MISMATCH`; SDK HTTP 400/422 responses are `PROVIDER_REJECTED`, while an explicit output `content_filter` finish reason is `PROVIDER_FILTERED`. The old Phase 3 record retains its historical `SCHEMA_VALIDATION` classification because the missing response metadata cannot be reconstructed. No raw provider body is exposed through the audit API.
| `GET /workbench/IncidentReviews` | Human review queue | OData query | Synthetic incident suggestion and status |
| `GET /workbench/KnowledgeDocuments` | Read-only synthetic document metadata and text | OData query | Version, category, status |

Example local mock call:

```powershell
$body = @{ model = 'anthropic--claude-4.5-haiku'; systemPrompt = 'Synthetic only'; userPrompt = 'Explain a synthetic inventory discrepancy.'; historyJson = '[]'; temperature = 0.2; maxTokens = 128 } | ConvertTo-Json
$auth = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('developer:'))
Invoke-RestMethod 'http://localhost:4004/workbench/chat' -Method Post -Headers @{ Authorization = "Basic $auth" } -ContentType 'application/json' -Body $body
```

Validation limits: max 8,000 user prompt characters, 12 history messages, temperature 0–1, max tokens 32–2,048, synthetic incident text 20–3,000 characters, and a model allowlist. Personal and secret markers are blocked for incident input. Errors are classified without returning provider internals. Provider failures return 502; missing binding 503; request limits 429. The in-memory rate limiter is per process and must be replaced for more than one cloud instance.

The read-only explorer uses the official generated AI API client. It does not call create, patch, delete, or lifecycle modification methods. SAP documents the AI API under [AI API Overview](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/716d4c38e3054c93a9d481b51cc66298.html).

Phase 3 studio templates require `{{?record}}`, all placeholder variables must be supplied, and the record must start `Synthetic educational example.`. The studio bounds template and variable lengths, accepts only fictional `example.com/.org/.net` e-mail addresses, and blocks common sensitive markers. The server-side studio output schema requires a human-review flag. Its SAP path requires a separate approval, one-attempt cap, byte cap, and exact configuration hash; registry metadata reads have their own gate. See [Phase 3 implementation](orchestration.md). The RAG response now includes `citationsValid`, `factualGrounding: "unverified"`, `complete`, and `finishReason`; it no longer claims that citation validity proves grounding.

Phase 2 actions use the same OData JSON-string envelope. Search and ask questions must be 8–500 characters and pass sensitive-marker validation. Custom documents are allowed only in local mock mode, must begin with `Synthetic educational example.`, and are limited to 50–3,000 characters. The live SAP embedding and RAG gates are separately closed by default. See [Phase 2 architecture and limitations](knowledge.md).
