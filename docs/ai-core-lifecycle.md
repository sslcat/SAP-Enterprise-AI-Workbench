# SAP AI Core lifecycle and operations

This chapter explains the **read-only explorer** and a **local simulation**. It does not claim a project-created AI Core deployment. Shared deployments must never be stopped or deleted for this exercise.

## Resource relationships

```mermaid
flowchart LR
  G[Git repository with workflow or serving template] --> A[AI Core application sync]
  R[Container registry image and registry secret] --> E[Executable]
  A --> S[Scenario]
  S --> E
  E --> C[Configuration in resource group]
  C --> X[Execution: finite job]
  X --> F[Artifact: dataset or model]
  F --> C
  C --> D[Deployment: HTTPS inference server]
```

The **scenario** groups an AI use case. An **executable** is a tenant-level workflow or serving template. A **configuration** provides executable parameters and artifact bindings in a resource group. An **execution** runs finite work; its artifacts can feed a serving configuration. A **deployment** is a model server with an inference endpoint. Resource groups isolate configurations, executions, deployments, and artifacts; executables and some administration resources are tenant-level. See [SAP concepts](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/concepts), [resource scope](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/scope-of-resources), and [configuration creation](https://help.sap.com/docs/sap-ai-core/sap-ai-core-service-guide/create-configurations).

`srv/lib/explorer.js` queries these objects with `@sap-ai-sdk/ai-api`, projects operational metadata, and omits serving URLs and secrets. `srv/workbench-service.js` exposes only a read-only OData action. `app/ui/src/App.tsx` displays the authorized resource group's lists and current deployment statuses. Historical metadata reads succeeded; no tenant inventory is published here.

## Source and image integration

SAP AI Core can synchronize templates from a Git repository. Onboarding a private repository involves an authorized repository URL and access token; no repository connection is proposed for this project. A custom container image can require a Docker registry secret and an approved registry accessible to AI Core. Neither a company Git token nor a registry secret belongs in this repository. The existing orchestration deployment already supports the completed inference experiments, so onboarding a new Git repository or image would add cost and administrative scope without helping the smallest test. See [Git repository onboarding](https://help.sap.com/docs/sap-ai-core/generative-ai/add-git-repository) and [registry secrets](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/add-secret).

## Deployment state and monitoring

SAP documents `PENDING`, `RUNNING`, `STOPPING`, `STOPPED`, `DEAD`, and `UNKNOWN` deployment statuses. A RUNNING deployment can serve predictions. **A STOPPED deployment cannot be restarted**; a new deployment must be created from a configuration. Stop releases its runtime compute. Deletion is a separate lifecycle operation. The status and log tabs in Launchpad show different information: status details describe platform transitions, while deployment logs come from the workload. Metrics and replica/resource-plan views depend on runtime capabilities. See [deployment states](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/consumer-deployments), [deployment details](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/view-deployment), [logs](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/view-deployment-logs), and [stop](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/consumer-stop-deployment).

```mermaid
stateDiagram-v2
  [*] --> PENDING: create new project deployment
  PENDING --> RUNNING: ready
  PENDING --> DEAD: failed
  RUNNING --> STOPPING: stop requested
  STOPPING --> STOPPED: compute released
  STOPPED --> DELETED: delete project resource
  DEAD --> DELETED: delete project resource
```

This diagram illustrates a normal path, not every SAP runtime transition. `npm run simulate:lifecycle` runs the **local-only** `SYN-DEPLOY-01` state machine in `srv/lib/lifecycle-simulation.js`; its tests reject operations on any other ID and reject restart after STOPPED. It has no SAP SDK or network call.

## Smallest live lifecycle proposal

The lowest-scope operational demonstration is **read-only**: inspect authorized deployment statuses and their configuration/scenario relationships without opening workload logs or changing anything. This is partly verified by the explorer. A create/stop/delete demonstration needs a project resource group, a project-owned configuration and deployment, a suitable resource plan, owner-approved lifecycle permissions, a confirmed rate and a strict runtime window. Reusing or stopping a shared deployment is excluded. A new custom executable would additionally require Git/image/registry setup and is outside this portfolio experiment.

## Interview questions

**Why does a configuration exist?** It pins executable parameters and artifact bindings so a run can be reproduced. **Why is a deployment different from an execution?** A deployment serves requests; an execution runs a finite job. **Can STOPPED be resumed?** The documented Launchpad flow says no; create another deployment from the configuration. **What does RUNNING prove?** Serving compute is available, not that a particular model request is safe, authorized, or cheap. **What is the role of resource groups?** They isolate runtime entities and their permissions; they do not isolate tenant-level executables.
