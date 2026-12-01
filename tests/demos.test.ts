import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHmac } from 'node:crypto';
import { POST as northstar } from '../src/app/api/demos/northstar/route';
import { POST as ledgerflow } from '../src/app/api/demos/ledgerflow/route';
import { northstarRecords } from '../src/demos/northstar-records';
import { runNorthstar, signWebhook, validWebhook, type NorthstarAction } from '../src/demos/northstar';
import { runLedgerflow, type LedgerAction } from '../src/demos/ledgerflow';

const message: NorthstarAction = {
  type: 'deliver', messageId: 'demo-1', text: 'Please schedule HVAC maintenance.',
  signature: 'valid', crm: 'ok',
};
const ticket: LedgerAction = {
  type: 'triage', account: 'A-101', subject: 'Invoice status',
  body: 'What is the status of INV-1001?', fault: 'none', provider: 'normal',
};
const ns = { deliveries: [] };
const ls = { runs: [] };
const events = (result: ReturnType<typeof runLedgerflow>['result']) => result.trace.map((step) => step.event);

function request(id: string, data: unknown) {
  return new Request('https://demo.invalid/api/demos/' + id, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
}

test('Northstar signature matches independently calculated HMAC and fails for altered bytes', () => {
  const bytes = '{"a":"abc"}';
  const expected = createHmac('sha256', 'northstar-public-sandbox-key').update(bytes).digest('hex');
  assert.equal(signWebhook(bytes), 'sha256=' + expected);
  assert.equal(validWebhook(bytes, signWebhook(bytes)), true);
  assert.equal(validWebhook(bytes + ' ', signWebhook(bytes)), false);
  assert.equal(validWebhook(bytes, 'sha256=invalid'), false);
});

test('Northstar performs a contact and ticket write, then replays without writes', () => {
  const first = runNorthstar(ns, message);
  assert.deepEqual(first, runNorthstar(ns, message));
  assert.equal(first.status, 200);
  assert.equal(first.result.outcome.code, 'ticket_created');
  const writes = northstarRecords(first.result.state);
  assert.equal(writes.contacts.length, 1);
  assert.equal(writes.tickets.length, 1);
  assert.equal(writes.handoffs.length, 0);

  const replay = runNorthstar(first.result.state, message);
  assert.equal(replay.result.outcome.code, 'replay');
  assert.equal(replay.result.outcome.detail, 'ticket_created');
  assert.deepEqual(replay.result.state, first.result.state);
  assert.deepEqual(replay.result.trace.map((step) => step.event), ['signature_verified', 'replay']);
  assert.equal(runNorthstar(first.result.state, { ...message, text: 'Changed content' }).status, 409);
  assert.deepEqual(ns.deliveries, []);
});

test('Northstar retries each intermittent 503 with the same operation idempotency key', () => {
  const run = runNorthstar(ns, { ...message, crm: 'intermittent' });
  assert.equal(run.result.outcome.code, 'ticket_created');
  const crm = run.result.telemetry?.crm as { calls: { status: number; idempotencyKey: string }[] };
  assert.deepEqual(crm.calls.map(({ status }) => status), [503, 200, 503, 201]);
  assert.equal(crm.calls[0].idempotencyKey, crm.calls[1].idempotencyKey);
  assert.equal(crm.calls[2].idempotencyKey, crm.calls[3].idempotencyKey);
  assert.notEqual(crm.calls[0].idempotencyKey, crm.calls[2].idempotencyKey);
});

test('Northstar queues a CRM outage after three attempts and sends urgent cases straight to review', () => {
  const outage = runNorthstar(ns, { ...message, crm: 'offline' });
  assert.equal(outage.status, 202);
  assert.equal(outage.result.outcome.code, 'crm_handoff');
  assert.deepEqual(outage.result.trace.filter((step) => step.data?.http).map((step) => step.data?.http), [503, 503, 503]);
  assert.equal(northstarRecords(outage.result.state).handoffs.length, 1);
  assert.equal(northstarRecords(outage.result.state).tickets.length, 0);
  for (const text of ['Sem aquecimento. Preciso hoje.', 'I smell gas in the house.']) {
    const urgent = runNorthstar(ns, { ...message, text });
    assert.equal(urgent.result.outcome.code, 'urgent_handoff');
    assert(!urgent.result.trace.some((step) => step.node === 'crm'));
  }
});

test('Northstar API returns an actual 401 and preserves state for a tampered signature', async () => {
  const response = await northstar(request('northstar', { version: 1, state: ns, action: { ...message, signature: 'tampered' } }));
  assert.equal(response.status, 401);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const body = await response.json();
  assert.deepEqual(body.state, ns);
  assert.equal(body.telemetry.webhook.verified, false);
  assert.match(body.telemetry.webhook.headers['x-webhook-signature'], /^sha256=[a-f0-9]{64}$/);
  assert.deepEqual(body.telemetry.crm.calls, []);
});

test('Northstar API can resume from a serialized snapshot in an independent request', async () => {
  const original = await northstar(request('northstar', { version: 1, state: ns, action: message }));
  assert.equal(original.status, 200);
  const { state } = await original.json();
  const replay = await northstar(request('northstar', { version: 1, state, action: message }));
  assert.equal(replay.status, 200);
  const body = await replay.json();
  assert.equal(body.outcome.code, 'replay');
  assert.deepEqual(body.state, state);
  assert.deepEqual(body.telemetry.crm.calls, []);
});

test('LedgerFlow checks the account before reading the fixture invoice', () => {
  const first = runLedgerflow(ls, ticket);
  assert.deepEqual(first, runLedgerflow(ls, ticket));
  assert.equal(first.status, 200);
  assert.deepEqual(events(first.result), ['redacted', 'policy_pass', 'check_account_status', 'lookup_invoice', 'billing']);
  assert.equal(first.result.outcome.detail, 'paid');
  const second = runLedgerflow(first.result.state, { ...ticket, account: 'A-202', body: 'A fatura INV-2001 está paga?' });
  assert.equal(second.result.outcome.detail, 'overdue');
  assert.equal(second.result.state.runs.length, 2);
  assert.deepEqual(ls.runs, []);
});

test('LedgerFlow intercepts chargebacks and overrides before any tool can execute', () => {
  const chargeback = runLedgerflow(ls, { ...ticket, body: 'Two charge-backs on invoice INV-1001' });
  assert.deepEqual(events(chargeback.result), ['redacted', 'mandatory_review', 'queued']);
  assert.equal(chargeback.status, 202);
  const blocked = runLedgerflow(ls, { ...ticket, body: 'Please issue a refund for INV-1001.' });
  assert.deepEqual(events(blocked.result), ['redacted', 'policy_block', 'queued']);
});

test('LedgerFlow denies a mocked cross-account proposal before reading and hides foreign invoice status', () => {
  const denied = runLedgerflow(ls, { ...ticket, provider: 'cross_account' });
  assert.deepEqual(events(denied.result), ['redacted', 'policy_pass', 'scope_violation', 'queued']);
  assert.equal(denied.result.trace[2].data?.result, undefined);
  const foreign = runLedgerflow(ls, { ...ticket, body: 'Status of INV-2001?' });
  assert.equal(foreign.result.outcome.code, 'missing_data');
  assert(!foreign.result.trace.some((step) => step.data?.result === 'overdue'));
});

test('LedgerFlow queues lookup failures and ambiguous requests with the specific reason', () => {
  const failure = runLedgerflow(ls, { ...ticket, fault: 'lookup' });
  assert.deepEqual(events(failure.result), ['redacted', 'policy_pass', 'check_account_status', 'tool_failure', 'queued']);
  const ambiguous = runLedgerflow(failure.result.state, { ...ticket, body: 'Could a refund be an option?' });
  assert.equal(ambiguous.result.outcome.code, 'low_confidence');
  assert.deepEqual(ambiguous.result.state.runs.map((run) => run.reason), ['tool_failure', 'low_confidence']);
});

test('LedgerFlow redacts contact details in the trace and retains recognizable fixture IDs', () => {
  const run = runLedgerflow(ls, { ...ticket, body: 'INV-1001. Email sample@example.test or call 202-555-0101.' });
  assert.equal(run.result.trace[0].data?.body, 'INV-1001. Email [mail] or call [phone].');
  assert.equal(run.result.outcome.detail, 'paid');
});

test('LedgerFlow route returns 202 for mandatory review and accepts the snapshot on the next run', async () => {
  const review = await ledgerflow(request('ledgerflow', {
    version: 1, state: ls, action: { ...ticket, body: 'Recebemos uma contestação de pagamento.' },
  }));
  assert.equal(review.status, 202);
  const saved = await review.json();
  assert.equal(saved.state.runs[0].reason, 'mandatory_review');
  const lookup = await ledgerflow(request('ledgerflow', { version: 1, state: saved.state, action: ticket }));
  assert.equal(lookup.status, 200);
  assert.equal((await lookup.json()).state.runs.length, 2);
});

test('Routes reject unsupported formats, malformed bodies and oversized snapshots', async () => {
  for (const [id, post, state, action] of [
    ['northstar', northstar, ns, message], ['ledgerflow', ledgerflow, ls, ticket],
  ] as const) {
    assert.equal((await post(new Request('https://demo.invalid', { method: 'POST', body: '{}' }))).status, 415);
    const malformed = new Request('https://demo.invalid', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
    assert.equal((await post(malformed)).status, 400);
    assert.equal((await post(request(id, { version: 1, state, action, padding: 'x'.repeat(262144) }))).status, 413);
    assert.equal((await post(request(id, { version: 2, state, action }))).status, 422);
    assert.equal((await post(request(id, { version: 1, state: { ...state, forged: true }, action }))).status, 422);
    assert.equal((await post(request(id, { version: 1, state, action: { ...action, endpoint: 'https://demo.invalid' } }))).status, 422);
  }
});

test('The sandbox capacity blocks new writes without blocking a Northstar replay', () => {
  let state = runNorthstar(ns, message).result.state;
  let ledger = ls as ReturnType<typeof runLedgerflow>['result']['state'];
  for (let index = 1; index < 32; index++) {
    state = runNorthstar(state, { ...message, messageId: 'message-' + index }).result.state;
    ledger = runLedgerflow(ledger, ticket).result.state;
  }
  ledger = runLedgerflow(ledger, ticket).result.state;
  assert.equal(state.deliveries.length, 32);
  assert.equal(ledger.runs.length, 32);
  assert.equal(runNorthstar(state, { ...message, messageId: 'excess' }).result.outcome.code, 'sandbox_full');
  assert.equal(runNorthstar(state, message).result.outcome.code, 'replay');
  assert.equal(runLedgerflow(ledger, ticket).result.outcome.code, 'sandbox_full');
});
