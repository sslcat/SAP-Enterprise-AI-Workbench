# Local setup and optional SAP connection

## Credential-free mock mode

Install Node.js 22 or 24 and npm. From the repository root:

```powershell
npm ci
npm --prefix app/ui ci
npm run db:deploy
$env:AI_PROVIDER='mock'
npm start
```

Start the Vite UI in another terminal with `npm --prefix app/ui run dev` and open `http://localhost:5173`. The demo `developer` user has all local roles with an empty mock password; `viewer` has read access only. These are local fixtures, **not** production authentication. All example documents are fictional. For a database that resets on exit, use `npm run start:stateless` in place of `npm start`.

Run `npm run check` for backend tests, React tests, and a production build. Run `npm run test:e2e` for browser workflows; Playwright starts its own isolated in-memory CAP process. Install Playwright Chromium with `npm --prefix app/ui exec -- playwright install chromium` if your machine does not have Microsoft Edge. In CI, the browser configuration selects bundled Chromium automatically.

## Optional SAP AI Core mode

The public repository does not contain a service key, deployment ID, or tenant URL. The SAP Cloud SDK for AI adapter supports an authorized AI Core service binding in Cloud Foundry or a securely supplied local `AICORE_SERVICE_KEY` process environment variable. Use only a credential and infrastructure that you are explicitly permitted to use. Never paste credentials into issues, screenshots, code, `.env.example`, or Git.

Set `AI_PROVIDER=sap` and an approved resource group to enable read-only metadata where your binding allows it. Billable completion, embedding, RAG, and native Studio requests have **separate flags** that default to `false`; each also needs a pinned deployment and positive per-process limits. Before any live use, establish organizational authorization, supported model/deployment compatibility, current metering, a spending bound, and synthetic-only fixtures. This repository's CI cannot dispatch live requests.

The [SAP AI SDK JavaScript documentation](https://sap.github.io/ai-sdk/docs/js/overview) describes current client setup and [SAP CAP](https://cap.cloud.sap/docs/guides/deploy/to-cf) documents production bindings and deployment. Operators should verify package/API compatibility against those current sources in their own environment.
