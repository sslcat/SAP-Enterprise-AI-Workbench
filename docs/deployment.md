# Cloud Foundry deployment preparation

Two MTA descriptors are included for architecture review. **Neither has been deployed or cloud-verified.** Both reference an existing AI Core service by a placeholder; neither creates an AI Core instance, model deployment, or service key. Every live inference gate is off by default.

| Descriptor | CAP storage | Packaged modules and services | Intended use |
|---|---|---|---|
| `mta.yaml` | Project HDI container on an **already approved** HANA Cloud database | CAP, React AppRouter, XSUAA, HDI deployer/container, existing AI Core binding reference | Persistence-capable design; requires a database owner and capacity |
| `mta.stateless.yaml` | One in-memory SQLite database inside the CAP process | CAP, React AppRouter, separate XSUAA namespace, existing AI Core binding reference | Temporary synthetic demonstration only |

The stateless variant loses all prompt versions, audit rows, incident reviews, indexed documents, vectors, and embedding cache on restart, restage, scale-out, or crash. It cannot demonstrate durable audit retention or production persistence. Use one instance only. The application contains no production-system connector.

On Windows, after `npm ci`, `npm --prefix app/ui ci`, and `npm --prefix app/router ci`, install the [official SAP Cloud MTA Build Tool](https://github.com/SAP/cloud-mta-build-tool) separately and expose `mbt` on PATH or set `MBT_BIN` to its executable. Run `npm run build` and either `npm run build:mta:windows` or `npm run build:mta:stateless`. The resulting ignored MTAR stays under `mta_archives/`. `deployment.mtaext.example` and `deployment.stateless.mtaext.example` show placeholder-only private extensions. Do not commit a populated extension.

Before any authorized deployment, verify ownership and permissions for the target space and existing AI Core instance, suitable HANA capacity if choosing the durable variant, current CF/XSUAA/HANA terms and memory cost, role collection assignments, route names, data retention, and a cleanup window. Cloud Foundry bills according to the account's contract and reserved runtime memory; an org quota alone is not free capacity. [SAP CF metering](https://help.sap.com/docs/btp/sap-business-technology-platform/service-plans-and-metering-for-cloud-foundry-runtime).

Cloud verification would need to test staging, health, anonymous denial, authenticated React and CAP routes, viewer/editor/reviewer authorization, binding resolution without printing credentials, and persistence behavior for the chosen variant. None of those cloud outcomes is claimed by this repository. Any cleanup should remove only project-created resources and preserve the shared AI Core service and deployments.
