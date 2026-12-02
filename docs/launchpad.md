# SAP AI Launchpad walkthrough

Use your own approved development identity. This is an observation guide; it does not authorize mutations or inference.

1. In **Workspaces**, select the permitted AI API connection and resource group. Record the selected group privately. AI Core runtime objects are group scoped.
2. In **Model Library**, inspect supported models, model versions, parameter rules, deprecation notices, and regional availability. A model being listed does not prove a running dedicated deployment or inference permission.
3. In **ML Operations → Scenarios**, inspect `foundation-models` and `orchestration`; then inspect executables, configurations, deployments, execution history and artifacts. The orchestration scenario's deployment can serve multiple foundation models. Record status and deployment ID privately.
4. In **Generative AI Hub**, inspect prompt experimentation, prompt management, orchestration and model configuration options. Do not run a prompt until billable inference is approved. Prompt management in Launchpad is distinct from the local CAP PromptTemplates table.
5. In **AI Core Administration**, inspect resource groups and permissions. Do not create a group, key, configuration or deployment without the consolidated approval.
6. In BTP Cockpit, inspect CF org/space quota, service instances and bindings using your approved login. Usage reports can show AI Core consumption after authorized tests.

The read-only project explorer uses the same AI API concepts. In a deployment detail, compare current and target status, configuration, scenario, resource plan, replica count, and status history. Avoid downloading unrelated workload logs or opening company data. A STOPPED deployment cannot be restarted; an authorized new deployment must be created from a configuration. The `npm run simulate:lifecycle` command demonstrates this locally with a fictional ID and makes no cloud call. See [AI Core lifecycle](ai-core-lifecycle.md).

Two authorized, scoped Prompt Registry metadata list operations succeeded. Their contents and tenant inventory are not published here. A template lifecycle trial would require separate authorization, a project-named template, confirmed write permission and pricing, resource-group scope, and deletion of only the resulting project UUIDs. The public workbench exposes read-only registry access only.

Helpful official guidance: [Launchpad overview](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad-user-guide/overview), [Model Library](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad-user-guide/model-library), [orchestration deployment](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/create-deployment-for-orchestration), [saved prompt versions](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/5f53a57b2beb4eac846201ecb4daae21.html), [roles](https://help.sap.com/docs/ai-launchpad/sap-ai-launchpad/security).
