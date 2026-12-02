# Learn the workbench from first principles

**Temporary CF demonstration variant:** `mta.stateless.yaml`, `xs-security.stateless.json`, and `scripts/assemble-mta.ps1` package the same React/CAP application without HANA or an HDI container. `package.json` adds the production SQLite dependency and `start:stateless`; `scripts/copy-ui-to-gen.mjs` includes the fictional corpus in the generated server bundle. In-memory SQLite loses prompt versions, audit rows, incident reviews and retrieval indexes on restart. The variant is assembled and locally started, **not deployed**. See [deployment](deployment.md). CF app memory is reserved and metered, while durable state requires a separately approved persistence service.

This guide describes the **actual code** and separates local tests from authorized SAP results. The project uses fictional warehouse and quality records. It has no production-system connector or regulatory validation.

**Historical validation status:** Five bounded live orchestration probes verified native templating, synthetic DPI email removal, and an input Llama Guard safe-category decision. The isolated Claude JSON-schema request returned invalid JSON despite upstream HTTP 200 and a `stop` finish reason, so CAP withheld it. The output filter ran, but its category decision was not established. Native Prompt Registry writes and Cloud Foundry deployment were not performed. The read-only AI API explorer and local fake deployment lifecycle completed. See [engineering evidence](evidence.md).

## 1. The SAP stack

**SAP AI Core** runs AI workloads and exposes lifecycle APIs. **AI Launchpad** is the browser interface for operations and Generative AI Hub experiments. **Generative AI Hub** provides governed access to foundation models and orchestration inside AI Core. The **AI API** is the common interface for scenarios, executable templates, configurations, executions, deployments and artifacts. The workbench reads that API with `@sap-ai-sdk/ai-api` and invokes an existing orchestration deployment with `@sap-ai-sdk/orchestration`. See [SAP concepts](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/concepts), [AI API](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/716d4c38e3054c93a9d481b51cc66298.html), and [Generative AI Hub](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/generative-ai-hub-in-sap-ai-core).

```mermaid
sequenceDiagram
  participant Browser as React browser
  participant Router as AppRouter (cloud only)
  participant CAP as CAP OData V4
  participant SDK as SAP Cloud SDK for AI
  participant Core as SAP AI Core
  Browser->>Router: Authenticated UI and API request
  Router->>CAP: Forward XSUAA user token
  CAP->>CAP: Roles, fictional-input checks, cost gate
  CAP->>SDK: Prompt config or AI API query
  SDK->>Core: OAuth service binding and request
  Core-->>SDK: Result and usage
  SDK-->>CAP: Content, finish reason, stage metadata
  CAP->>CAP: Validate; persist sanitized audit
  CAP-->>Browser: Validated answer or safe error
```

Locally, Vite proxies directly to CAP with a mock user; there is no live XSUAA session. Deployed XSUAA and service-binding behavior remain unverified.

## 2. Read the implementation in order

| Feature | Why it exists | Actual implementation | Local demonstration | Verified SAP boundary |
|---|---|---|---|---|
| React shell and browser transport | Present one UI while keeping credentials server-side | `app/ui/src/App.tsx`, `app/ui/src/api.ts`, `app/ui/src/OrchestrationStudio.tsx` | `npm run test:e2e` | Prior live React → CAP chat and RAG flows |
| CAP business service | Validate inputs, enforce roles, publish OData actions | `srv/workbench-service.cds`, `srv/workbench-service.js`, `db/schema.cds` | `npm test` | CAP ran locally for authorized live calls |
| Chat and incidents | Demonstrate prompting and human review | `srv/lib/validation.js`, `srv/lib/invoke.js`, `srv/providers/sap.js` | Synthetic chat and incident browser flows | Three Claude chat completions; incident analysis remains mock-only |
| Resource explorer | Teach AI API lifecycle without changing resources | `srv/lib/explorer.js` | Explorer with no binding says unavailable | Authorized metadata queries succeeded |
| Prompt versions | Reuse and compare local prompts | `db/schema.cds`, `savePromptVersion` action | Save two fictional versions | Native registry read lists succeeded; no native write |
| Orchestration Studio | Configure native modules per request | `srv/lib/orchestration-studio.js`, `srv/providers/sap.js` | Preview and mock run | Five isolated probes: templating and synthetic DPI check verified; input filter allowed safe fixture; structured JSON failed; output filter decision inconclusive |
| Retrieval and RAG | Ground answers in fictional passages | `srv/lib/knowledge.js`, `srv/providers/embeddings.js`, `app/ui/src/RagWorkbench.tsx` | Index 12 docs, compare rankers, ask | Two embedding and one RAG generation requests succeeded |
| Audit and limits | Explain what happened without storing prompts | `srv/lib/invoke.js`, `srv/lib/limits.js`, `RequestAudits` entity | Operations tab and mock failures | Prior token/latency audits; new diagnostic fields are local-only |
| Cloud packaging | Prepare authenticated, durable deployment | `mta.yaml`, `xs-security.json`, `app/router/xs-app.json`, `deployment.mtaext.example` | `npm run build:mta:windows` | MTAR assembled only; no CF deployment |

## 3. Native orchestration and structured output

`buildStudioConfig()` builds a `promptTemplating` module with `{{?record}}`; runtime values are sent as `placeholderValues` through the SDK. Optional input filter, DPI masking, and output filter modules are independent toggles. The application asks for JSON schema formatting and then validates the returned string with Zod:

```js
const answer = studio.parseStructured(
  response.content, response.finishReason, response.usage?.output, 120
);
```

The native request schema now uses only object/properties/required/enum/type/additionalProperties, matching the small pattern in the [SAP SDK response-format guide](https://sap.github.io/ai-sdk/docs/js/orchestration/chat-completion). CAP's Zod schema still enforces `requiresHumanReview === true`, summary length, allowed classification, and no extra keys. The isolated approved live probe showed this smaller schema still produced **invalid JSON** with Claude 4.5 Haiku; it was **not a live fix**. The earlier combined request used a richer Zod-generated schema, but retained evidence cannot prove why that call failed. `TRUNCATED_RESPONSE`, `INVALID_JSON`, and `SCHEMA_MISMATCH` are distinct audit outcomes; no invalid content is returned.

`srv/lib/invoke.js` records upstream HTTP status, a bounded finish reason, and Boolean stage-presence flags when available. Stage presence says that the provider reported a module result; it does **not** prove that masking removed a value or a filter blocked content. A masking experiment must compare a synthetic `example.com` sentinel with the in-memory intermediate masked text and store only the comparison result. Input and output filtering each need their own controlled fixture and result check. SAP documents [filter categories](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/output-filtering) and [masking limitations](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/data-masking).

## 4. Embeddings, retrieval and RAG

An embedding turns text into a fixed-length numeric vector. The existing SAP adapter uses an authorized `text-embedding-3-small` deployment and requires 1,536 values. Local mock vectors are deterministic 128-dimensional test doubles. `srv/lib/knowledge.js` chunks fictional documents with overlap, versions them, caches vectors, and compares cosine similarity. For vectors **a** and **b**, cosine similarity is `(a·b) / (||a|| ||b||)`; higher values mean a smaller angle. Lexical ranking matches words; semantic ranking compares vector direction; hybrid combines their scores. The app retrieves source chunks, labels them untrusted, constructs a grounded prompt, and checks citation IDs and limited numeric/identifier claims. A valid citation ID alone cannot establish factual entailment. See [knowledge.md](knowledge.md) for the ten-case synthetic evaluation and the historical live RAG result.

## 5. OAuth, XSUAA and data boundaries

The AI Core service binding supplies the SDK's OAuth **client credentials**; the browser never sees that client secret. XSUAA is a separate **user authentication** boundary for the deployed app. The AppRouter protects the UI/API, and CAP CDS annotations enforce `WorkbenchUser`, `WorkbenchEditor`, and `WorkbenchReviewer`. Local mock identities are not evidence of cloud role enforcement. Request limits are process-local and would need a shared store for multi-instance production. The code keeps live gates false by default and pins a deployment before any billable request. See [security.md](security.md).

## 6. Lifecycle and deployment

The AI API explorer is read-only. `npm run simulate:lifecycle` demonstrates a fictional deployment transition locally and cannot call SAP. A STOPPED deployment cannot be reused; a new one would need the configuration. Read [ai-core-lifecycle.md](ai-core-lifecycle.md) before considering Git templates, registry secrets or resource plans. The HANA-capable Cloud Foundry package requires an approved HDI container on an **existing** HANA Cloud database; its assembled MTAR does not create a database. A separate non-durable package uses in-memory SQLite. Read [deployment.md](deployment.md).

## 7. Practice questions with concise answers

1. **AI Core versus AI Launchpad?** AI Core is the runtime/API; Launchpad is an operations and experimentation UI connected to it.
2. **What is Generative AI Hub?** AI Core's governed foundation-model access, including orchestration, shown in Launchpad.
3. **Scenario, executable and configuration?** Use case, runnable template, and bound parameters/artifacts respectively.
4. **Execution versus deployment?** A finite job versus a serving endpoint.
5. **Why resource groups?** They isolate runtime entities and permissions; shared tenant templates can still exist.
6. **Why CAP between React and AI Core?** CAP owns validation, authorization, provider credentials, audit and human-review rules.
7. **What is native orchestration?** SAP's server-side sequence of templating, optional masking/filtering, model invocation and output processing.
8. **Why validate structured output twice?** Provider formatting is a request; the application must enforce its own contract before persisting or acting.
9. **What failed in Phase 3?** CAP rejected the returned content, but the exact format/finish reason was not retained. No native module effect was proven.
10. **What is an embedding?** A numerical representation for comparing meaning; unlike a generator, it does not itself write an answer.
11. **What does cosine measure?** The angle between vectors after magnitude normalization.
12. **What is RAG?** Retrieve passages, pass them as context to generation, and show checked source references.
13. **Does a citation prove truth?** No. It proves a source ID was retrieved, not that every claim follows from it.
14. **OAuth client credentials versus XSUAA?** The former authenticates the CAP service to AI Core; the latter authenticates and authorizes the human user of this app.
15. **Why AppRouter?** It provides a single authenticated browser entry point and forwards the user token to CAP.
16. **Why HANA HDI?** It provides durable, isolated production persistence; local SQLite and CF filesystem storage are unsuitable for durable cloud records.
17. **What is the spending control?** Separate live gates, pinned fixtures, request/token limits, no retries, preflight rates, and post-run usage evidence. It is not a contractual hard cap.
18. **What should a resume claim say?** The completed chat, embedding, RAG, read-only registry, native templating, synthetic DPI check and input-filter safe classification were verified. Claude structured JSON failed CAP validation, output-filter policy behavior was inconclusive, registry writes were not performed, and CF deployment remains unverified.
