# Phase 2: embeddings, semantic search, and RAG

Status: **local implementation verified; one separately approved SAP embedding and live RAG workflow verified**. The bounded approval has been consumed, and further live requests require new authorization. Every bundled record is fictional. This project does not use SAP Document Grounding or HANA Cloud Vector Engine.

## The concepts

An **embedding model** maps text to a numeric vector. Similar ideas often have nearby vectors even when words differ. A **generative model** produces new text; this workbench uses embeddings to find passages and Claude through SAP orchestration to draft an answer. `text-embedding-3-small` produces 1,536 dimensions in the configured SAP SDK request. The deterministic 128-dimensional local mock is only a test double; its scores are not neural semantic scores.

For vectors **a** and **b**, cosine similarity is `dot(a,b) / (||a|| × ||b||)`. It measures angle rather than absolute length; 1 means identical direction, 0 means orthogonal. `srv/lib/knowledge.js` checks equal dimensions and handles zero vectors. Lexical scoring counts overlapping meaningful query terms divided by query term count. Hybrid scoring is `0.45 × lexical + 0.55 × cosine`. These score scales are heuristic; a threshold is a retrieval filter, not answer confidence.

**Chunking** splits each normalized document into up to 90-word passages with 15-word overlap by default. Overlap preserves context across boundaries at the cost of duplicated embedding input. Document IDs are stable, and chunk IDs include document version and ordinal. Content hashes determine whether a new embedding is needed. A changed document increments its version; retrieval reads only current-version chunks. Repeated content and repeated indexing reuse cached vectors. The cache key also includes provider, model, and deployment so mock and SAP vectors cannot mix.

**RAG** retrieves evidence before generation. The selected passages are included as quoted, untrusted data in the prompt. The model is instructed to use only these passages and cite chunk IDs. CAP checks that all cited IDs were actually retrieved and withholds an answer with missing or fabricated citations. A threshold and a narrow numeric-evidence guard abstain on common unsupported questions. This is a safety layer, not a proof of factual entailment; human review remains necessary.

## Architecture

```mermaid
flowchart LR
  UI[React knowledge panel] --> CAP[CAP OData actions]
  CAP --> DB[(SQLite documents, chunks, vector cache)]
  CAP --> MOCK[128D deterministic mock]
  CAP --> SDK[SAP Cloud SDK for AI]
  SDK --> E[Existing text-embedding-3-small deployment]
  SDK --> O[Existing orchestration deployment]
  DB --> R[Cosine and lexical ranker]
  R --> CAP
```

```mermaid
sequenceDiagram
  participant User
  participant React
  participant CAP
  participant SQLite
  participant Embedding as SAP embedding SDK or mock
  participant Orchestration as SAP orchestration SDK or mock
  User->>React: Ask fictional question
  React->>CAP: knowledgeAsk
  CAP->>SQLite: Read current chunks and compatible vectors
  CAP->>Embedding: Embed question (hybrid or semantic)
  Embedding-->>CAP: Vector, usage, HTTP status, latency
  CAP->>CAP: Rank, threshold, minimum evidence
  alt no sufficient evidence
    CAP-->>React: Abstain without generation
  else passages found
    CAP->>Orchestration: Grounded prompt with untrusted passages
    Orchestration-->>CAP: Answer, usage, latency
    CAP->>CAP: Validate cited chunk IDs
    CAP->>SQLite: Metadata-only audit
    CAP-->>React: Answer, passages, citations, timings
  end
```

## SAP integration and approval boundaries

The [SAP Cloud SDK for AI foundation-model package](https://sap.github.io/ai-sdk/docs/js/foundation-models) includes `AzureOpenAiEmbeddingClient`. Its [embedding guide](https://sap.github.io/ai-sdk/docs/js/foundation-models/openai/embedding) documents `run({ input })`, raw response access, cancellation, and the Azure OpenAI API version used by the SDK. This is an SAP AI Core client: it resolves a deployment in the SAP resource group, authenticates through the AI Core binding, and sends the request through SAP AI Core. It is **not** a direct OpenAI API call. The adapter pins the approved existing deployment ID and requests numeric vectors of 1,536 dimensions. The installed SDK v2.18.0 declarations confirm string or string-array input, optional dimensions, indexed output rows, and `prompt_tokens` in usage. Batched ingestion sorts returned rows by index before persisting vectors.

SAP also offers [OrchestrationEmbeddingClient](https://sap.github.io/ai-sdk/docs/js/orchestration/embedding) for a harmonized embedding API through an orchestration deployment. We chose the foundation-model client to reuse the two existing dedicated embedding deployments. The existing orchestration deployment remains the generation path. The SDK manages OAuth client credentials from `AICORE_SERVICE_KEY` in a private process environment or a future `VCAP_SERVICES` binding; React never receives credentials. A timeout and caller `AbortSignal` stop the local HTTP wait. SAP warns that cancellation may not stop upstream processing or metering.

Live embedding calls require `AI_LIVE_EMBEDDINGS_APPROVED=true`, a pinned `AI_EMBED_DEPLOYMENT_ID`, a positive per-process request cap, and a UTF-8 byte cap. Live RAG additionally requires `AI_LIVE_RAG_APPROVED=true`, the existing generation gate, a pinned orchestration deployment, a generation request cap, and a prompt byte cap. The bounded experiment uses no automatic retries. All gates default off. The legacy `retrieve` action is local only. A full corpus live reindex, paid modules, deployment changes, and CF deployment are outside the Phase 2 proposal.

## What each feature does and where

| Feature | Why and implementation | Demonstration | Interview question and answer |
|---|---|---|---|
| Synthetic corpus | Twelve invented warehouse, quality, governance, and security documents in `db/synthetic-corpus.json` make testing safe and repeatable. | Open Knowledge search; index the corpus. | **Why synthetic?** It prevents accidental disclosure and provides known expected answers. |
| Ingestion and versioning | `srv/lib/knowledge.js`, `db/schema.cds`, and `srv/workbench-service.js` normalize, chunk, hash, batch, cache, and version documents in SQLite. Custom local documents require editor role and the `SYN-USER-` prefix. | Index twice; the second run uses zero embedding calls. Edit a fictional local document and observe v2. | **How are stale vectors handled?** Retrieval uses only the latest document version and vectors matching provider/model/deployment. |
| Embedding adapter | `srv/providers/embeddings.js` validates dimensions, input limits, deployment, cancellation, usage, and errors. Mock and SAP modes are explicit. | Run `npm test`; the separately approved single-document live run is recorded in `evidence.md`. | **Why pin a deployment?** It avoids accidentally selecting another deployment and makes evidence reproducible. |
| Search | `srv/lib/knowledge.js` implements lexical, cosine, and hybrid ranking; `app/ui/src/RagWorkbench.tsx` shows passages and score bars. | Compare rankings for a fictional discrepancy. | **Why hybrid?** Exact terms and paraphrases can complement each other, though weights and thresholds need evaluation. |
| RAG | `knowledgeAsk` in `srv/workbench-service.js` builds a grounded prompt, invokes the provider, validates citations, and returns timing and usage. | Ask what to do after a temperature excursion. | **Does a citation prove an answer?** No. It proves only that the cited chunk was retrieved; entailment still needs review. |
| Evaluation | `db/retrieval-evaluation.json` and `scripts/evaluate-knowledge.js` compute retrieval metrics on ten fictional cases, excluding a conflicting historical SOP fixture from current search. | Run `npm run eval:knowledge`. | **What is MRR?** The mean reciprocal rank of the first relevant result for answerable queries. |

## Evaluation method and actual local results

The ten-case set contains direct, paraphrased, multi-passage, irrelevant, insufficient, current-version, conflicting-version, and injected-instruction questions. The evaluation injects a fictional superseded SOP that disagrees with the current one, then excludes it before ranking; a CAP test also verifies this against SQLite. `Recall@3` is relevant documents retrieved divided by all labeled relevant documents. `Precision@3` is relevant documents divided by returned documents. `MRR` averages `1 / first relevant rank` over eight answerable cases. Unsupported abstention is the fraction of two unanswerable cases with no retrieved passage. Retrieval timing is local in-process JavaScript time; it excludes SAP network latency. Reproduce with `npm run eval:knowledge`.

| Local method | Macro Recall@3 | Macro Precision@3 | MRR | Unsupported abstention |
|---|---:|---:|---:|---:|
| Lexical | 0.813 | 0.600 | 0.813 | 2/2 |
| Deterministic mock vector | 0.813 | 0.417 | 0.875 | 0/2 |
| Hybrid | 0.938 | 0.583 | 0.917 | 1/2 |

One local run measured mean in-process ranking times of 1.094 ms lexical, 0.127 ms mock vector, and 0.097 ms hybrid. A browser mock RAG flow took 72 ms from click to cited answer display. These single-run times are environment-dependent and exclude SAP network latency.

The vector test double uses a small hand-coded synonym map and 128 hash buckets; it is **not** evidence of SAP embedding quality. Hybrid missed one unsupported retrieval case at the evaluation threshold of 0.20. The UI defaults to 0.25, and the RAG action checks for missing numeric evidence before generation. These measures do not solve general answerability or prompt injection. The synthetic set is too small for quality claims. Citation correctness and abstention are checked in CAP tests. The one live SAP RAG run returned HTTP 200 and a cited answer in 1,545 ms browser time; that single case does not establish retrieval or answer quality across the corpus. See `evidence.md`.

## Enterprise replacements and limitations

SQLite stores JSON vectors and computes cosine in the CAP process. This is appropriate for a tiny local teaching corpus, not large-scale or multi-instance search. [SAP HANA Cloud Vector Engine](https://help.sap.com/docs/hana-cloud-database/sap-hana-cloud-sap-hana-database-vector-engine-guide/introduction) could persist real vector columns and execute similarity search close to governed data, with approved capacity and credentials. [SAP Document Grounding](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/grounding) can manage retrieval pipelines and vector knowledge bases through AI Core, but it is disabled here and may require a resource group, generic secret, and data source. Neither replacement has been provisioned or tested in this project.

The current local rate limiter and live experiment counters are process-local. A cloud production version needs shared request accounting, queueing, distributed cancellation semantics, retention controls, stronger semantic answer verification, data classification, and contract-specific cost monitoring. No GxP or regulatory validation is claimed.

## Phase 3 safety refinement (historical Phase 2 figures above are unchanged)

The Phase 2 live RAG answer reached its 100-token output cap and its complete text was not retained, so its completeness cannot be established after the fact. The new SAP adapter captures the SDK finish reason. `knowledgeAsk` withholds a response reported as truncated, and the UI shows `INCOMPLETE RESPONSE`. It also reports `SOURCE IDS VALID` separately from `FACTUAL SUPPORT UNVERIFIED`. A heuristic rejects unsupported numerical quantities and fictional lot identifiers, and abstains on conflicting quantities for the same lot or mixed versions in the retrieved sources. Natural-language entailment remains unsolved.

`npm run eval:rag-safety` passed **7/7 deterministic synthetic fixture checks** on 2026-12-02, plus a no-source abstention check. Fixtures cover a cited quantity, fabricated citation, unsupported quantity and lot ID, truncation, conflicting quantities, and an injected instruction that would produce an unsupported quantity. This is local rule verification, not a live model evaluation or general prompt-injection defense. See [Phase 3 details](orchestration.md).
