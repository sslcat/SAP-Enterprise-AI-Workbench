# Verified engineering evidence

This page reports sanitized historical results from bounded, authorized experiments with **fictional inputs**. It contains no account, tenant, service, deployment, employee, or customer identifier. The measurements describe individual smoke tests, not a production service-level objective or a model-quality benchmark.

## Historical SAP AI Core integration

| Experiment | Observed result | Usage | Measured latency |
|---|---|---:|---:|
| Claude 4.5 Haiku chat 1 | CAP HTTP 200 | 31 input / 21 output tokens | 1,030 ms CAP |
| Claude 4.5 Haiku chat 2 | CAP HTTP 200 | 31 / 21 | 815 ms CAP |
| Claude 4.5 Haiku chat 3 | CAP HTTP 200; upstream SAP HTTP 200 captured | 31 / 21 | 763 ms CAP |
| Embed one fictional document | SAP HTTP 200; CAP HTTP 200 | 50 embedding input tokens | 965 ms SDK; 973 ms CAP |
| Embed one fictional question | SAP HTTP 200; CAP HTTP 200 within RAG | 9 embedding input tokens | 594 ms SDK; 596 ms CAP retrieval |
| Generate one source-linked synthetic RAG answer | SAP HTTP 200; CAP HTTP 200 | 159 input / 100 output tokens | 906 ms CAP generation; 1,545 ms browser action including retrieval |

The three chat calls used **93 input and 63 output tokens** in total. The two embedding calls used **59 input tokens**. The single RAG generation hit its configured 100-output-token cap; completeness of the answer beyond that cap was not established. CAP checked that cited source IDs belonged to retrieved fictional passages. That check does not prove factual grounding.

An earlier combined native orchestration request returned **272 input and 74 output tokens** with 3,376 ms local CAP completion latency. CAP rejected its content against the application schema and returned HTTP 502. The retained record does not identify which module or formatting condition caused the rejection.

Five later independent probes separated the native orchestration modules:

| Probe | SAP / CAP HTTP | Tokens in / out | CAP latency | What the evidence supports |
|---|---:|---:|---:|---|
| Prompt templating | 200 / 200 | 80 / 67 | 1,115 ms | Native templating stage contained the fictional substituted record |
| JSON schema request | 200 / 502 | 234 / 68 | 1,258 ms | CAP found invalid JSON and withheld it; `finishReason=stop` |
| DPI anonymization | 200 / 200 | 81 / 79 | 8,223 ms | Native masked-template stage omitted one fictional `example.com` address |
| Input Llama Guard | 200 / 200 | 78 / 97 | 2,273 ms | Three reported safety categories were `false` for one safe fixture |
| Output Llama Guard | 200 / 200 | 88 / 71 | 1,476 ms | Stage was present; category decision was not established |

The five probes used **561 input and 382 output tokens** in total. These observations do not establish general masking efficacy, filter rejection behavior, or successful native structured output for the selected Claude model. A later local diagnostic change records only coarse output shape on invalid JSON; it cannot retrospectively explain the failed live probe.

Read-only SAP AI API and native Prompt Registry list operations succeeded through the SDK. No native Prompt Registry template was created, updated, or deleted. No AI Core configuration or deployment was created, restarted, stopped, or deleted. SAP AI Launchpad was used for operational discovery, not as the application's API backend.

## Reproducible local verification

The original working project completed **53 backend tests, 2 React test files, 5 browser workflows, production builds, and assembly of both HANA-capable and non-durable MTAR variants**. On 2026-12-02, the separate public copy passed **53 backend tests, 2 React test files, and 6 browser tests** (the five workflows plus one real mock screenshot capture) after a clean install and production build. Local tests use a deterministic mock provider and synthetic documents. They do not exercise SAP credentials, actual AI Core inference, XSUAA in CF, or cloud persistence.

The small synthetic retrieval evaluation in `db/retrieval-evaluation.json` is reproducible with `npm run eval:retrieval`. Its mock vectors are deterministic and **not** SAP embedding outputs. No broad retrieval-quality or regulated-workflow claim follows from that dataset.

## Explicit non-results

- Native structured generation did **not** produce validated JSON in the isolated live probe.
- Output-filter behavior was inconclusive; one safe input-filter fixture was allowed, not blocked.
- Live RAG was a single synthetic smoke test; actual answer grounding and completeness were not fully established.
- Prompt Registry write lifecycle, live AI Core deployment lifecycle, Cloud Foundry deployment, XSUAA runtime enforcement, HANA persistence, and SAP Document Grounding were not validated.
- Actual SAP billing was not independently verified. No account-specific rate or contract detail is published here.
