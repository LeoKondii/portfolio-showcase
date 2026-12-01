# Demo contract

Each studio posts JSON to `/api/demos/<id>`. The browser keeps the last returned snapshot in memory. Reset discards that snapshot and cancels any pending response. Reload starts a fresh session.

## Request and response

Request: `{ version: 1, state, action }`. Both `state` and `action` use strict, demo-specific schemas. The server reads at most 256 KiB and rejects unknown fields. Northstar and LedgerFlow retain up to 32 completed runs per sandbox. Northstar can still replay previous deliveries at capacity. Meridian retains up to 100 jobs. Harborline resets to a new scenario on each run and supports replaying the last completed event.

Response: `{ version: 1, state, outcome, trace, telemetry? }`. Trace entries are ordered and contain `node`, `event`, `status` and optional structured `data`. Statuses are `ok`, `retry`, `blocked` or `review`. The UI resolves node, event and outcome codes in both languages. API responses use `Cache-Control: no-store`.

- 200: completed automation or replay. Meridian and Harborline also use 200 for valid simulator actions with blocked outcomes. Simulated upstream statuses appear in the trace and telemetry.
- 202: case queued in the synthetic human review queue.
- 401: Northstar received a simulated webhook with a mismatched signature.
- 409: a Northstar message ID conflicts with an earlier delivery, or a Northstar or LedgerFlow snapshot reached capacity. Meridian and Harborline report snapshot limits as a blocked outcome with HTTP 200 and keep the previous snapshot.
- 400/413/415/422: invalid JSON, body limit, content type or schema. These responses contain `{ error }` instead of a transition.

## Trust boundary

Snapshots are visitor-controlled simulation inputs. They represent no identity, authorization or production record. Account scope is the ticket context within the exercise, with fixtures available publicly. No external integration, global state, credentials or visitor records are used by any engine. The inspector displays the submitted data locally. Use synthetic text.

The browser calls the real Next.js route. Northstar signs and verifies the simulated upstream webhook bytes with Node crypto and a public demo key, using constant-time digest comparison. CRM HTTP statuses and planned backoff are simulated. The retry loop and deduplication decisions run on the server. One active request per studio avoids overwriting browser state. Production concurrency and cross-visitor idempotency require a durable store. This showcase sends urgent and emergency fixture messages to review. The original webhook demo bypasses the CRM for emergencies and for triage failures.

LedgerFlow adapts the Python source's deterministic decisions, policy-first execution and fixture tools to TypeScript. The cross-account preset injects a fixture tool proposal so the authorization guard can reject it. The showcase bounds the deterministic path to two fixture lookups, without loading the original Python runner. No LLM, production payment action or SQLite process runs here.

Meridian models a queue, leases, retries and partner effects inside a snapshot with a logical clock. The source project uses SQLite and a separate mock partner. Harborline uses the 136 nodes and 166 connections from three n8n exports. Its TypeScript trace models selected paths. The outage scenario records the inbound failure, responds with a simulated 500 and injects a separate execution error for the Global Error Workflow. The showcase runs without an n8n server.

## Add a studio

1. Add the state and action schemas and a deterministic transition. Accept fixture modes rather than network destinations. Keep snapshots bounded and construct new state without mutating the input.
2. Add `src/app/api/demos/<id>/route.ts` with Node runtime and the shared `demoRoute` handler.
3. Define bilingual copy, nodes, presets and initial state in a `StudioSpec`. Render `ProcessStudio` with input controls and tables specific to the engine under `/projects/<id>`.
4. Set `studio: true` in `src/demos/registry.ts` when ready. Add only verified public links to `src/config/links.ts`.
5. Test the transition, route and production-start browser flow. Record exactly what ran and which integrations remain simulated.
