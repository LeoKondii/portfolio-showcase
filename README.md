# Leonardo Conde Feitosa | Portfolio showcase

A bilingual Next.js portfolio about support automation, webhooks, durable queues and guarded agent workflows. The four studios use fictional companies and synthetic data.

| Project | What you can inspect |
| --- | --- |
| [Northstar Home Services](src/demos/northstar.ts) | Signed webhooks, idempotent delivery, CRM retries and human handoff. |
| [LedgerFlow Support Desk](src/demos/ledgerflow.ts) | Policy-first decisions, scoped invoice lookups and mandatory review. |
| [Meridian HR Sync](src/demos/meridian/index.ts) | Logical clock, leases, retries, dead-letter requeue and the partner's effect ledger. |
| [Harborline Property Care](src/demos/harborline/index.ts) | The Router, Handoff Recorder and Global Error Workflow from three n8n exports, with a linked execution trace. |

Open `/architecture` to compare the four patterns in the context of one business process. The Next.js routes transform snapshots carried by the browser. The simulations do not call external services or persist visitor data on the server. See [the demo contract](docs/DEMO_CONTRACT.md).

## Run locally

Use Node.js 24.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Choose EN or PT-BR, open a studio and run a preset. The Technical Inspector shows the actual sandbox HTTP exchange. Use synthetic input. The snapshot is cleared on reset or page reload.

## Verify

```sh
npx tsc --noEmit
npm test
npm run build
npm run start -- --hostname 127.0.0.1
```

Run `npm run smoke` in a second terminal. The suite uses installed Chrome through Playwright. Set `CHROME_PATH` when Chrome is outside the default paths, `BASE_URL` to target another port or a deploy, and `SCREENSHOT_DIR` to override the ignored `test-output/` directory. To also compare the graph with its source exports in `npm test`, set `HARBORLINE_WORKFLOW_DIR` to the source kit's `workflows` directory.

See [desktop and mobile captures](docs/assets/) and the [final checkpoint](CHECKPOINT_FINAL.md).

## Deploy

Use the default Next.js preset on Vercel with Node.js 24. Follow the [GitHub and Vercel walkthrough](DEPLOY_GITHUB_VERCEL.md) to publish the four source repositories, configure their links and verify the API routes after deploy.
