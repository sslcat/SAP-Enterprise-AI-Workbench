# Security architecture and auditability

## Trust boundaries

```mermaid
flowchart LR
  B[Browser: React; no AI credential] -->|XSUAA user token via AppRouter| C[CAP OData V4]
  C -->|bound service credentials via SAP SDK| A[SAP AI Core]
  C -->|local SQLite or approved HDI binding| D[(Persistence)]
  C --> U[(Metadata-only audit)]
```

Local development uses CAP mock users and the mock provider. A deployed application must use XSUAA with AppRouter; `app/router/xs-app.json` protects the UI and `/workbench/` route, and `srv/workbench-service.cds` requires `WorkbenchUser` with narrower `WorkbenchEditor` and `WorkbenchReviewer` actions. `xs-security.json` defines those scopes. The browser never receives an AI Core service key. The SAP SDK obtains OAuth client-credentials tokens from an authorized AI Core service binding and handles token caching. See [CAP authentication](https://cap.cloud.sap/docs/guides/security/authentication), [CAP Cloud Foundry deployment](https://cap.cloud.sap/docs/guides/deploy/to-cf), and [SAP AI SDK setup](https://github.com/SAP/ai-sdk-js/blob/main/sample-code/README.md).

## Controls implemented

| Control | Actual implementation | Remaining limit |
|---|---|---|
| Fictional input only | `srv/lib/validation.js` and `srv/lib/orchestration-studio.js` reject obvious sensitive markers and non-example email domains | Pattern checks cannot classify all sensitive content; organization policy and user training are still required |
| Server-side model selection | `safeModel()` allowlist and pinned `AI_DEPLOYMENT_ID` | Availability can change; use read-only AI API metadata before approved live work |
| Live spending gate | Separate env gates, exact Studio fixture hash, one-process attempt cap, byte caps and zero Studio retries | A process-local counter is not a distributed quota or billing cap; preflight plus BTP usage monitoring remain necessary |
| Output validation | Zod schema and `TRUNCATED_RESPONSE`, `INVALID_JSON`, `SCHEMA_MISMATCH` categories | A valid schema does not prove factual correctness or safety |
| Human approval | Synthetic incident remains `PENDING_REVIEW` until a separate reviewer action | No production ERP, warehouse, or quality-system connector exists |
| Audit minimization | `RequestAudits` stores status, timing, token counts, sanitized stage-presence flags, and correlation ID | It does not store prompts or response bodies; stage presence is not proof of filter or masking effect |
| Local secrets | `.gitignore` excludes service keys, local DBs, MTARs and private `.mtaext` files | Operators must keep approved key material in a secure process environment or CF binding |

`RequestAudits` now has `providerHttpStatus`, `finishReason`, and `moduleStages` nullable columns. `srv/lib/invoke.js` writes only a sanitized HTTP code, a bounded finish-reason string and Boolean module-presence flags. `srv/lib/orchestration-studio.js` distinguishes malformed JSON from a structurally invalid object. A failed OData action writes the audit in an independent transaction so rollback cannot erase the failure. `scripts/migrate-local-audit.cjs` adds the local SQLite columns and refreshes its read-only CAP view without deleting audit rows. A backup of the pre-migration synthetic local database is ignored by Git. HANA HDI artifacts contain the new table shape for a future authorized deployment.

The SAP adapter also computes only Boolean outcomes for a fictional templated record and fictional email in SAP's intermediate masking template. When that field is absent, the outcome is unknown. Documented provider module rejection locations map to distinct safe error codes. The intermediate payload and raw provider error body are neither stored nor returned. Local tests verify this projection; native effectiveness remains to be tested under fresh approval.

Native content filtering and masking are **optional SAP orchestration modules**. The application configures them through `@sap-ai-sdk/orchestration`; a previous combined request returned metered tokens but did not retain evidence of each stage's decision. No claim of universal masking effectiveness or blocked unsafe output is made. SAP warns automated masking can miss personal data. Use synthetic inputs even when native masking is enabled. See [SAP masking](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/data-masking) and [filtering](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/output-filtering).

The later approved independent live probes verified that the fictional email was absent from SAP's masked template and that input Llama Guard classified the fictional fixture as safe in three categories. The output-filter stage was reported, but its decision was not captured; rejection behavior was not exercised. The isolated structured output was invalid JSON and withheld by CAP. These narrow observations do not establish a general privacy or content-safety guarantee. The five one-attempt ledgers contain only safe status, usage and Boolean module metadata and are ignored by Git.

## Cloud verification gate

Before company deployment, confirm the designated user's role collection assignments and the AI Core binding's scope; verify an anonymous AppRouter request redirects or denies access, an authenticated user can read only permitted OData actions, and a viewer cannot write prompt versions or review incidents. Verify CAP's own direct route is not publicly usable without XSUAA. Inspect bound services through CF metadata only; never print `VCAP_SERVICES`, tokens, service keys or prompts. The current project has **not** passed live XSUAA or cloud routing tests.
