# Architecture and SAP AI concepts

The preserved `mta.yaml` is the HANA-capable design. A separately packaged `mta.stateless.yaml` can demonstrate React + CAP + AppRouter + XSUAA configuration and an existing AI Core binding **without HANA/HDI**, using one CAP process and in-memory SQLite. Its prompt versions, audits, reviews and retrieval index disappear on restart. It is a local package validation, not a live Cloud Foundry or durable persistence accomplishment. See [deployment](deployment.md).

Historical bounded validation exercised five independent SAP orchestration requests from local CAP. Templating, a fictional-email DPI masking check and input-filter safe-category results were observed; structured JSON failed CAP validation and output-filter policy decision remained inconclusive. The CF architectures below were packaged but not deployed. See [evidence.md](evidence.md).

## What each SAP product does

**SAP AI Core** is the BTP runtime and lifecycle service for AI scenarios, serving, executions, and artifacts. **SAP AI Launchpad** is a user interface for connecting to that runtime, experimenting with generative AI, and viewing operations. **Generative AI Hub** is the model access and orchestration capability of AI Core surfaced in Launchpad. **AI API** is the runtime-neutral lifecycle API; AI Core implements it and adds extensions. These are related parts of one stack, not interchangeable products. Sources: [AI Core overview](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/d029a32c22fb45fbb607e6a2c48c8a0e.html), [AI API overview](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/716d4c38e3054c93a9d481b51cc66298.html), [Generative AI Hub](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/generative-ai-hub-in-sap-ai-core), [Launchpad overview](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad-user-guide/overview).

**Resource group** scopes runtime objects. **Scenario** describes an AI use case; **executable** is a runnable training workflow or serving template. A **configuration** selects an executable and supplies parameters or artifacts. An **execution** runs training or batch work; a **deployment** serves inference. An **artifact** is a registered input or output, such as a dataset or model. Executables can be tenant level, while configurations, deployments, executions and artifacts belong to resource groups. Sources: [concepts](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/concepts), [scope of resources](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/scope-of-resources), [models and scenarios](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/models-and-scenarios-in-generative-ai-hub-fef463b24bff4f44a33e98bb1e4f3148).

```mermaid
flowchart LR
  UI[React UI] --> CAP[CAP OData V4 service]
  CAP --> DB[(SQLite local / HANA cloud)]
  CAP --> MOCK[Mock provider local]
  CAP --> SDK[SAP Cloud SDK for AI]
  SDK --> CORE[SAP AI Core]
  CORE --> ORCH[Orchestration deployment]
  CORE --> AIAPI[AI API resources]
  LAUNCH[SAP AI Launchpad] --> CORE
```

## Request flow and trust boundary

```mermaid
sequenceDiagram
  participant U as User
  participant F as React
  participant C as CAP
  participant P as Mock or SAP SDK
  participant D as SQLite or HANA
  U->>F: Submit synthetic prompt
  F->>C: OData action with authenticated session
  C->>C: Validate, allowlist model, rate limit
  C->>P: Orchestration chat completion
  P-->>C: Content, usage if available
  C->>C: Validate structured output
  C->>D: Write status and metadata only
  C-->>F: Answer and audit ID
  F-->>U: Suggestion awaiting human review
```

CAP is the trust boundary: React never holds the AI Core service key. The SDK handles OAuth client credentials from a binding, token caching and expiry. In Cloud Foundry, `VCAP_SERVICES` provides the binding; locally, an explicitly authorized `AICORE_SERVICE_KEY` can be supplied through a secure process environment. The app does not implement its own token cache. `AI_LIVE_INFERENCE_APPROVED=true` and an exact approved `AI_DEPLOYMENT_ID` are additionally required before the adapter can send a request. CAP uses XSUAA in production and mock Basic users only in local development. Sources: [SDK sample setup](https://github.com/SAP/ai-sdk-js/blob/main/sample-code/README.md), [CAP service bindings](https://cap.cloud.sap/docs/node.js/cds-connect), [CAP authentication](https://cap.cloud.sap/docs/guides/security/authentication).

## Implementation decisions

| Decision | Reason | File |
|---|---|---|
| Official `@sap-ai-sdk/orchestration` and `@sap-ai-sdk/ai-api` 2.18.0 | SDK owns AI Core auth and current API patterns | `srv/providers/sap.js`, `srv/lib/explorer.js` |
| SAP orchestration scenario | Shared model access with native modules | `srv/providers/sap.js` |
| All cloud queries are read only | No accidental lifecycle mutations | `srv/lib/explorer.js` |
| Model allowlist and bounded inputs | Cost and prompt abuse control | `srv/lib/validation.js` |
| No prompt text in audit table | Reduce sensitive data retention | `db/schema.cds`, `srv/workbench-service.js` |
| Local vector alternative | Document Grounding is disabled | `srv/lib/retrieval.js` |
| HANA only in production profile | SQLite has no durable CF storage | `package.json`, `mta.yaml` |

The SDK's `OrchestrationClient` uses native templating for the incident workflow. Optional native input/output filtering, data masking and JSON schema response formatting are wired behind environment flags. One separately approved combined-module Studio request returned model usage but failed CAP schema validation; individual module effects remain unverified. The incident result is always checked again with Zod before storage. Source: [SDK sample](https://github.com/SAP/ai-sdk-js/blob/main/sample-code/src/orchestration.ts), [orchestration modules](https://help.sap.com/docs/sap-ai-core/generative-ai/orchestration).

Phase 3 adds a dedicated [Orchestration Studio](orchestration.md) with per-request native module configuration, an independent approval gate, read-only native prompt-registry facade, and server-assigned local prompt versions. `@sap-ai-sdk/prompt-registry` is pinned to `~2.18.0`. The registry facade excludes template specs and exposes no write methods. Two approved live registry lists succeeded with zero matching project-scenario entries. The one approved combined-module request was metered but produced an application-invalid output. The RAG path now checks SDK finish reason and labels source-ID validity separately from factual support.

After that result, local auditing gained a safe upstream HTTP status, bounded finish reason and Boolean module-presence flags; output validation gained separate invalid-JSON, schema-mismatch and truncation codes. These are **prospective** diagnostics and do not change the historical evidence. The native JSON request now uses a minimal schema subset, while Zod remains the final CAP contract. No new SAP request has tested this change. See [security.md](security.md) and [learning-guide.md](learning-guide.md).

## Embeddings and retrieval

Phase 2 adds a twelve-document fictional corpus, versioned chunk ingestion, a SQLite vector cache, lexical/semantic/hybrid ranking, and a grounded RAG action. The local test double creates deterministic 128-dimensional vectors; the SAP adapter uses the official `AzureOpenAiEmbeddingClient` in `@sap-ai-sdk/foundation-models` with a pinned existing `text-embedding-3-small` deployment and validates 1,536-dimensional output. The SAP embedding and expanded RAG gates are closed until a separate approval. The original four-guide hashed retrieval action remains a local-only legacy example. See [Phase 2 implementation and evaluation](knowledge.md) and the [SAP embedding SDK guide](https://sap.github.io/ai-sdk/docs/js/foundation-models/openai/embedding).

## Lifecycle and operations

AI Core lifecycle resources are read through the AI API `v2` client. The authorized live test checked that the pinned orchestration deployment was RUNNING immediately before each request, then completed three synthetic calls through local React and CAP. Request status, latency, token usage when returned, model and deployment IDs, error class, and correlation ID are stored in CAP. There are no execution logs or prompt bodies stored. Rate limiting is process-local and therefore suitable only for a single instance; a multi-instance cloud release needs a shared limit store. App retries default to zero to avoid duplicate billable inference; the SAP orchestration model is explicitly configured with zero internal retries. One app retry for explicit 429 or 503 remains an opt-in option outside the bounded experiment. The SDK request uses an AbortSignal with a configurable timeout; user-initiated cancellation is not exposed by this synchronous action. SAP model deployment and usage must be monitored in Launchpad and BTP usage reporting. Sources: [AI API overview](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/716d4c38e3054c93a9d481b51cc66298.html), [metering](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/metering-and-pricing-for-generative-ai).

## Deployment architecture

`mta.yaml` defines a CAP server (512 MB), an SAP AppRouter (256 MB) for browser XSUAA login, HANA HDI deployer/container, XSUAA instance, and an existing AI Core service binding placeholder. A running HANA Cloud database and entitled `hdi-shared` plan are prerequisites, not yet known to exist. The build copies Vite assets into both the local CAP app and AppRouter resources. The MTA descriptor is a proposal only; it has not been deployed. See [CAP deployment guide](https://cap.cloud.sap/docs/guides/deploy/to-cf).
