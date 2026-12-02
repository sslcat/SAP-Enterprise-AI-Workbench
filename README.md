# SAP Enterprise AI Workbench

**An enterprise AI engineering portfolio project built with React, SAP CAP, and the SAP Cloud SDK for AI.** It combines an AI chat playground, an AI Core resource explorer, versioned local prompts, native orchestration configuration, synthetic incident review, semantic search, RAG, and metadata-only request auditing.

> **Portfolio release status:** This repository is prepared for public review, pending confirmation of publication rights. The screenshots below show the real application in **local mock mode**. Historical live SAP results are reported separately and were obtained through an authorized environment; this repository contains no tenant identifiers or credentials.

![Actual local dashboard in mock mode](docs/screenshots/01-dashboard-mock.png)

## What it demonstrates

| Area | Implemented behavior | Verification boundary |
|---|---|---|
| Full stack | React + TypeScript UI, CAP Node.js OData V4 actions, CDS entities, role checks | Local tests and browser workflows |
| SAP AI Core | Official SAP SDK adapters for AI API metadata, orchestration completions, and dedicated embeddings | Bounded historical live tests; mock by default |
| Generative AI Hub | Model invocation through an existing orchestration deployment | No deployment created by this project |
| AI Launchpad | Operational discovery and interpretation of models, deployments, and prompt registry | Launchpad is an operator UI; the app uses SDK APIs |
| Retrieval | Fictional corpus, stable chunks, embedding cache, lexical/vector/hybrid ranking, citation IDs | Local mock evaluation; one limited live RAG smoke test |
| Orchestration | Native prompt templating, optional DPI masking and content filters, JSON schema request | Individual live probes with the limitations below |
| Security | Synthetic-only input, closed live gates, bounded requests, fail-closed output validation, sanitized audit metadata | XSUAA and Cloud Foundry are packaged but not deployed |

### Application gallery

Every image was captured from the running local application with synthetic records and the mock provider. The explorer screenshot deliberately shows that live resource metadata is unavailable without an authorized binding.

| Workflow | Screenshot |
|---|---|
| Chat playground | [Mock conversation](docs/screenshots/02-chat-playground-mock.png) |
| AI Core explorer | [No live binding in public demo](docs/screenshots/03-model-explorer-mock.png) |
| Document library | [Indexed synthetic corpus](docs/screenshots/04-knowledge-library-mock.png) |
| Semantic search | [Passages, scores, and ranking comparison](docs/screenshots/05-semantic-search-mock.png) |
| Source-linked RAG | [Answer with retrieved source IDs](docs/screenshots/06-source-linked-rag-mock.png) |
| Orchestration Studio | [Local preview and mock execution](docs/screenshots/07-orchestration-studio-mock.png) |
| Prompt management | [Locally versioned template](docs/screenshots/08-prompt-management-mock.png) |
| Audit view | [Metadata-only request history](docs/screenshots/09-audit-monitoring-mock.png) |

## Architecture

```mermaid
flowchart LR
  Browser[React and TypeScript] -->|OData V4| CAP[SAP CAP Node.js]
  CAP --> Rules[Validation, role checks, approval gates]
  Rules --> Mock[Deterministic mock provider]
  Rules --> SDK[SAP Cloud SDK for AI]
  SDK --> API[SAP AI Core AI API]
  SDK --> Emb[Existing embedding deployment]
  SDK --> Orch[Existing orchestration deployment]
  CAP --> DB[(SQLite local)]
  CAP --> Retrieval[Chunking and lexical/vector/hybrid retrieval]
  Retrieval --> DB
  CAP --> Audit[Sanitized audit metadata]
  Audit --> DB
```

The local provider is selected by default. React never receives AI Core credentials. The SAP adapter uses the SDK's OAuth and service-binding mechanisms when explicitly configured by an authorized operator. The Cloud Foundry packages include AppRouter and XSUAA configuration; neither package has been deployed or validated in a cloud runtime. See [architecture](docs/architecture.md), [security](docs/security.md), and [deployment preparation](docs/deployment.md).

## Run locally without SAP credentials

Use Node.js 22 or 24, npm, and Git. From the repository root:

```powershell
npm ci
npm --prefix app/ui ci
npm run db:deploy
$env:AI_PROVIDER='mock'
npm start
```

In a second terminal:

```powershell
npm --prefix app/ui run dev
```

Open `http://localhost:5173`. Local CAP mock authentication uses the demo user `developer` with an empty password. The local UI and Postman collection use only fictional inventory and quality records. On **Knowledge search**, choose **Index synthetic corpus** before running search or RAG. `AI_PROVIDER=mock` makes no SAP request and needs no service key.

For an isolated in-memory run, use `npm run start:stateless` instead of creating `workbench.db`. Records disappear when that process stops. See [setup](docs/setup.md) and the [Postman collection](postman/SAP-Enterprise-AI-Workbench.postman_collection.json).

## Capabilities and request flow

1. **Chat and model explorer:** React calls CAP actions. The explorer projects authorized AI API metadata only when a binding is present; model names in mock mode are configured candidates, not live availability claims.
2. **Prompt Studio:** CAP stores named local template versions and supports mock comparisons. Native SAP Prompt Registry access is a separate read-only adapter; no registry write lifecycle was performed.
3. **Orchestration Studio:** The SDK configuration supports native `{{?variable}}` templating, DPI anonymization or pseudonymization, Llama Guard or Azure Content Safety filters, and JSON schema requests. CAP checks the result again and withholds invalid content.
4. **Synthetic incident review:** A Zod-validated classification becomes a `PENDING_REVIEW` record. Only a reviewer can mark it reviewed; the app does not alter any production system.
5. **Embeddings, search, and RAG:** CAP normalizes and versions fictional documents, caches embeddings, ranks passages, constructs a grounded prompt, checks source IDs, and abstains when evidence is insufficient. Source-ID validity does not prove factual entailment.

See [API reference](docs/api.md), [retrieval design](docs/knowledge.md), [orchestration](docs/orchestration.md), and the [implementation learning guide](docs/learning-guide.md).

## Optional authorized SAP connection

The source includes `@sap-ai-sdk/ai-api`, `@sap-ai-sdk/orchestration`, `@sap-ai-sdk/foundation-models`, and `@sap-ai-sdk/prompt-registry`. An operator with their own SAP AI Core permissions can provide a service binding or a privately held local service key and select approved existing deployment IDs. The default `.env.example` leaves every live gate **false**. Do not commit a key, tenant URL, deployment ID, or customer data. Approval, pricing, resource-group scope, model availability, and usage limits must be checked in the operator's own account before enabling any live action. The public CI never enables these gates.

## Verification

The public copy is tested in mock mode with:

```powershell
npm run check
npm run test:e2e
npm run eval:retrieval
```

`npm run check` runs backend tests, React tests, and a production build. Playwright runs browser workflows using an in-memory CAP database. GitHub Actions repeats the mock tests/build and runs Gitleaks secret scanning. With the [official SAP Cloud MTA Build Tool](https://github.com/SAP/cloud-mta-build-tool) installed separately and available as `mbt` (or through `MBT_BIN`), the two descriptors can be assembled locally on Windows with `npm run build:mta:windows` and `npm run build:mta:stateless`; packaging does not create cloud resources.

The historical live record contains **three successful Claude 4.5 Haiku completions, two embedding requests, one limited synthetic RAG generation, one combined orchestration response rejected by the application schema, five independent native probes, and read-only Prompt Registry queries**. These results were obtained before public release preparation; they are **not reproduced by CI**. Measured latencies and the precise verification limits are in [engineering evidence](docs/evidence.md).

## Known limits

- The isolated native JSON-schema probe returned invalid JSON with a normal finish reason. CAP returned HTTP 502 and withheld the content. The retained metadata cannot establish why it was invalid.
- Native DPI masking was observed only for one fictional email fixture. Input Llama Guard classified one safe fixture as allowed. The output-filter policy decision was inconclusive.
- Native Prompt Registry writes, real AI Core deployment lifecycle operations, and Cloud Foundry deployment were **not performed**. XSUAA and AI Core binding behavior in CF remain unverified.
- The live RAG run was one synthetic smoke test with an output cap; citations were source-ID checked, not semantically proven. Mock vector evaluation is not evidence of real embedding quality.
- Local SQLite and the optional stateless CF package are demonstration persistence choices. The HANA-capable MTA was assembled but not deployed. No GxP certification, regulatory validation, production integration, or independently verified SAP invoice is claimed.

## Documentation

- [Architecture and SAP concepts](docs/architecture.md)
- [Implementation learning guide](docs/learning-guide.md)
- [API and Postman](docs/api.md)
- [Cloud Foundry preparation](docs/deployment.md)
- [AI Core lifecycle and AI Launchpad walkthrough](docs/ai-core-lifecycle.md)
- [Security](docs/security.md)
- [Interview preparation](docs/interview.md)
- [Verified engineering evidence](docs/evidence.md)

This project uses only synthetic examples. Publication of source code and historical enterprise-platform results remains subject to rights and company authorization.
