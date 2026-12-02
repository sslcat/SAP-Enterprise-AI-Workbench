# Learning and interview guide

For a full implementation walkthrough, code pointers, diagrams and additional questions, read [learning-guide.md](learning-guide.md). The current CF archive is locally assembled but not deployed. Five later isolated SAP probes verified native templating, a synthetic DPI email-removal check and an input-filter safe classification; structured JSON failed CAP validation and output-filter policy effect remains inconclusive. Explain these distinctions in interviews rather than claiming all orchestration modules succeeded.

## Feature by feature

| Feature | What and why | Implementation files | Demonstration | Interview question and answer |
|---|---|---|---|---|
| Chat playground | Tests system/user prompts, history and parameters with visible provider mode | `app/ui/src/App.tsx`, `srv/workbench-service.js`, `srv/providers/*` | Ask a synthetic question; inspect latency and provider badge | **How do you prevent direct model bypass?** CAP owns the provider call; the browser has no AI Core credential. |
| Model explorer | Explains the AI lifecycle and shows authorized resources | `srv/lib/explorer.js`, `app/ui/src/App.tsx` | Open Explorer; without binding it states unavailable | **Why resource groups?** They scope runtime configurations, deployments, executions and artifacts. |
| Prompt studio | Local versions, variables and comparison support repeatable experiments | `db/schema.cds`, `srv/workbench-service.js`, `app/ui/src/App.tsx` | Save two versions and compare | **Is this SAP Prompt Registry?** No. The local CAP entity is separate; native registry is a future authorized integration. |
| Orchestration | One SAP SDK adapter for model calls and optional native modules | `srv/providers/sap.js` | Inspect `buildConfig` test; live use waits for approval | **Why orchestration?** A unified API can select supported models and compose templating, filtering and masking. |
| Incident workflow | Produces a structured suggestion for a synthetic quality case | `srv/lib/validation.js`, `db/schema.cds`, `srv/workbench-service.js` | Analyze synthetic lot; mark reviewed | **What prevents automatic action?** The app stores `PENDING_REVIEW` and has no production system connector or release action. |
| Retrieval and RAG | Indexes 12 synthetic documents, compares lexical and vector ranking, validates citations | `srv/lib/knowledge.js`, `srv/providers/embeddings.js`, `app/ui/src/RagWorkbench.tsx` | Index, compare, and ask about temperature excursion | **Are local vectors neural?** No. The mock is deterministic; one separately approved SAP embedding/RAG run succeeded. Further live calls require new authorization. |
| Operations | Tracks status, provider, latency and token counts without prompt bodies | `srv/lib/invoke.js`, `db/schema.cds`, `app/ui/src/App.tsx` | Run requests and open Operations | **How are failures observed?** A sanitized error code and correlation ID are stored independently of the failed OData transaction. |
| Orchestration Studio | Configures native SAP templating, optional filtering/masking and schema request; mock mode simulates responses | `srv/lib/orchestration-studio.js`, `srv/providers/sap.js`, `app/ui/src/OrchestrationStudio.tsx` | Preview the fictional record, then run a mock comparison | **What did the live test prove?** One combined native request returned 272/74 tokens, but CAP rejected the output schema; individual module effects were not captured. |
| Native prompt registry | Reads version metadata through SAP SDK behind a separate gate; local prompt saves remain in SQLite | `srv/providers/prompt-registry.js`, `srv/workbench-service.js`, `db/schema.cds` | Save two local versions; approved project-scope live lists returned zero entries | **Can this app change shared templates?** No. It has no registry write path. |
| RAG completeness | Suppresses truncated or unsupported numeric/ID claims and separates source-ID validity from factual support | `srv/lib/knowledge.js`, `srv/workbench-service.js`, `app/ui/src/RagWorkbench.tsx` | Run `npm run eval:rag-safety` | **Is a citation proof of truth?** No. It establishes only that the cited ID was retrieved. |

## SAP concepts

**What is AI Core?** BTP's runtime and lifecycle service for AI workloads. **What is AI Launchpad?** A UI that connects to an AI API runtime for experimentation and operations. **How does Generative AI Hub fit?** It is AI Core's governed model access and orchestration capability surfaced in Launchpad. **What is AI API?** A common lifecycle management interface implemented by AI Core. [SAP AI Core](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/d029a32c22fb45fbb607e6a2c48c8a0e.html), [AI API](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/716d4c38e3054c93a9d481b51cc66298.html).

**Scenario versus executable?** A scenario groups a use case; executable is its runnable serving or workflow template. **Configuration versus deployment?** Configuration binds parameters and artifacts to an executable; deployment is a running serving endpoint. **Execution versus artifact?** Execution is a run; artifact is an input/output registered for use or produced by a run. [SAP concepts](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/concepts).

**How is the app authenticated?** Local CAP uses mock Basic identities. Deployed CAP uses XSUAA. The SAP SDK uses a bound AI Core service instance's OAuth client credentials, with its own token handling. Service keys do not enter the browser. [CAP authentication](https://cap.cloud.sap/docs/guides/security/authentication), [SDK sample](https://github.com/SAP/ai-sdk-js/blob/main/sample-code/README.md).

**How are hallucinations and risk handled?** Small synthetic source set, cited retrieval context, structured output validation, refusal on invalid JSON, immutable human approval boundary, and no production connector. This is a portfolio demonstration, not regulatory validation.

**What would change before production?** Tenant verified roles and model availability, live contract tests, approved service bindings, shared rate limiting, persistent HANA, central observability, threat model, data classification, and a formal validation process. The current local tests cannot prove cloud behavior.

**Why did the Phase 3 request return HTTP 502 to React even though SAP reported tokens?** CAP rejected the generated content against its application schema. The old audit did not retain enough safe diagnostics to distinguish invalid JSON, schema mismatch or truncation. No raw output was stored. The new audit shape separates these categories only for future approved runs.

**What does a module-presence flag prove?** It proves the SDK response contained a named intermediate stage. It does not prove that a fictional email was masked or that a filter rejected content; those require independent synthetic behavior tests.

**How would you test native prompt versioning safely?** After explicit approval, create two versions of one uniquely named project template with `AI-Resource-Group-Scope: true`, retrieve and list only that template, then delete only the returned UUIDs. No scenario-wide deletion.

**Can a stopped AI Core deployment be restarted?** SAP's Launchpad guide says a stopped deployment cannot be reused. Create a new deployment from its configuration if authorized. The local simulation encodes this rule without network access.

**Why not run SQLite on Cloud Foundry as the final database?** CF app filesystem storage is temporary and a one-instance SQLite file would lose durable prompt and audit history on restage or scale-out. The prepared production MTA uses a project HDI container on an existing approved HANA Cloud database; it does not provision a new HANA Cloud database.
