import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import test from 'node:test';
import { createState, presetIds, presetInput, runAction, signBatch } from '../src/demos/meridian/index.ts';

const step = { type: 'process_next_step' };
const load = preset => runAction(createState(), { type: 'load_preset', preset });

async function drain(result) {
  const trace = [...result.trace];
  for (let i = 0; result.summary.pending && i < 200; i++) {
    result = await runAction(JSON.parse(JSON.stringify(result.nextState)), step);
    trace.push(...result.trace);
  }
  assert.equal(result.summary.pending, false);
  return { ...result, trace };
}

function assertUniqueEffects(result, count) {
  assert.equal(result.telemetry.effects, count);
  assert.equal(result.telemetry.duplicateEffects, 0);
  assert.equal(new Set(result.nextState.ledger.map(effect => effect.deliveryKey)).size, count);
}

const expected = {
  clean: { delivered: 2, dead: 0, attempts: 2, duplicates: 0, responses: [201, 201] },
  partner_503: { delivered: 1, dead: 0, attempts: 2, duplicates: 0, responses: [503, 201] },
  partner_429: { delivered: 2, dead: 0, attempts: 3, duplicates: 0, responses: [429, 201, 201] },
  partner_400: { delivered: 0, dead: 1, attempts: 1, duplicates: 0, responses: [400] },
  duplicate: { delivered: 1, dead: 0, attempts: 1, duplicates: 1, responses: [201] },
  mixed_20: { delivered: 18, dead: 2, attempts: 26, duplicates: 0 },
};

for (const preset of presetIds) {
  test('Meridian preset: ' + preset, async () => {
    const initial = await load(preset);
    const scenario = expected[preset];
    assert.ok(scenario);
    assert.equal(initial.telemetry.jobs, scenario.delivered + scenario.dead);
    const result = await drain(initial);
    assert.equal(result.telemetry.byStatus.delivered, scenario.delivered);
    assert.equal(result.telemetry.byStatus.dead_letter, scenario.dead);
    assert.equal(result.telemetry.attempts, scenario.attempts);
    assert.equal(result.telemetry.duplicateSubmissions, scenario.duplicates);
    if (scenario.responses) {
      assert.deepEqual(result.trace.filter(s => s.code === 'partner_response').map(s => s.httpStatus), scenario.responses);
    }
    assertUniqueEffects(result, scenario.delivered);
  });
}

test('Meridian preserves the key when an operator requeues a permanent rejection', async () => {
  const dead = await drain(await load('partner_400'));
  const [job] = dead.nextState.jobs;
  const requeue = { type: 'requeue_dead_letter', jobId: job.id };
  const queued = await runAction(dead.nextState, requeue);
  assert.equal(queued.nextState.jobs[0].deliveryKey, job.deliveryKey);
  assert.equal(queued.nextState.jobs[0].failures, 0);
  assert.equal(queued.nextState.jobs[0].attempts, 1);
  assert.equal(dead.nextState.jobs[0].status, 'dead_letter');
  assert.equal((await runAction(queued.nextState, requeue)).summary.code, 'requeue_unavailable');
  const delivered = await drain(queued);
  assertUniqueEffects(delivered, 1);
  assert.equal(delivered.nextState.ledger[0].deliveryKey, job.deliveryKey);
  assert.equal(delivered.nextState.jobs[0].attempts, 2);
});

test('Meridian respects Retry-After across the queue and advances a logical clock only', async () => {
  const initial = await load('partner_429');
  const leased = await runAction(initial.nextState, step);
  const retry = await runAction(leased.nextState, step);
  assert.equal(retry.nextState.jobs[0].status, 'retry_scheduled');
  assert.equal(retry.nextState.jobs[1].status, 'queued');
  assert.equal(retry.summary.nextDueAt, initial.nextState.now + 3000);
  const advanced = await runAction(retry.nextState, step);
  assert.equal(advanced.summary.now, retry.summary.nextDueAt);
  assert.equal(advanced.summary.code, 'clock_advanced');
  assert.equal(advanced.telemetry.attempts, leased.telemetry.attempts);
  const result = await drain(advanced);
  assert.ok(result.nextState.ledger.every(effect => effect.at >= retry.summary.nextDueAt));
});

test('Meridian backs off exponentially and stops after six transient failures', async () => {
  const initial = await load('partner_503');
  initial.nextState.jobs[0].replies = Array.from({ length: 6 }, () => ({ status: 503 }));
  const exhausted = await drain(initial);
  const waits = exhausted.trace.filter(s => s.code === 'retry_scheduled').map(s => s.until - s.at);
  assert.deepEqual(waits, [75, 150, 300, 600, 1200]);
  assert.equal(exhausted.telemetry.byStatus.dead_letter, 1);
  assert.equal(exhausted.telemetry.attempts, 6);
  assertUniqueEffects(exhausted, 0);
});

test('Meridian writes once across a lost acknowledgment, expired lease and partner replay', async () => {
  const initial = await load('duplicate');
  const leased = await runAction(initial.nextState, step);
  const lost = await runAction(leased.nextState, { ...step, loseAck: true });
  assert.ok(lost.trace.some(s => s.code === 'ack_lost'));
  assert.equal(lost.nextState.jobs[0].status, 'leased');
  assertUniqueEffects(lost, 1);
  const result = await drain(lost);
  assert.ok(result.trace.some(s => s.code === 'lease_recovered'));
  assert.ok(result.trace.some(s => s.code === 'partner_replay'));
  assert.equal(result.telemetry.duplicateDeliveries, 1);
  assert.equal(result.telemetry.attempts, 2);
  assertUniqueEffects(result, 1);
  assert.equal(leased.nextState.ledger.length, 0);
});

test('Meridian validates signed raw batches and rejects altered or expired signatures', async () => {
  const state = createState();
  const input = presetInput('clean');
  const signature = await signBatch(input.body, state.now);
  const expected = createHmac('sha256', 'meridian-showcase-synthetic-key')
    .update(signature.timestamp + '.' + input.body).digest('hex');
  assert.equal(signature.hex, expected);
  const ingest = { type: 'ingest', ...input, signature };
  assert.equal((await runAction(state, ingest)).telemetry.jobs, 2);
  const altered = await runAction(state, { ...ingest, body: input.body + ' ' });
  assert.equal(altered.summary.code, 'invalid_signature');
  assert.equal(altered.telemetry.jobs, 0);
  const later = await runAction(state, { type: 'advance_clock', ms: 301_000 });
  const expired = await runAction(later.nextState, ingest);
  assert.equal(expired.summary.code, 'invalid_signature');
  assert.equal(expired.telemetry.jobs, 0);
});

test('Meridian normalizes CSV/JSON and derives the same key as the source project', async () => {
  const initial = await load('clean');
  const csv = 'externalEventId,employeeId,kind,occurredAt,amountCents\r\npay-1,synthetic-1,payroll,2026-01-01T00:00:00Z,012501\r\n';
  const resent = await runAction(initial.nextState, { type: 'ingest', format: 'text/csv', body: csv });
  const [job] = resent.nextState.jobs;
  const hash = data => createHash('sha256').update(data).digest('hex');
  assert.equal(job.deliveryKey, hash(JSON.stringify(['demo', job.event.externalEventId, hash(JSON.stringify(job.event))])));
  assert.equal(resent.telemetry.jobs, 2);
  assert.equal(resent.telemetry.duplicateSubmissions, 1);
  const changed = await runAction(resent.nextState, { type: 'ingest', format: 'text/csv', body: csv.replace('012501', '012502') });
  assert.equal(changed.telemetry.jobs, 3);
  assert.notEqual(changed.nextState.jobs[2].deliveryKey, job.deliveryKey);
});

test('Meridian rejects malformed input atomically and checks the byte limit', async () => {
  const input = presetInput('clean');
  const state = createState();
  for (const body of [
    '{}',
    input.body.replace('12501', '12501.000000000000001'),
    input.body.replace('"amountCents": 12501', '"amountCents": 12, "\\u0061mountCents": 12501'),
    input.body.replace('2026-01-01', '2026-02-30'),
    input.body.replace('"amountCents": 0', '"amountCents": -1'),
  ]) {
    const result = await runAction(state, { type: 'ingest', format: input.format, body });
    assert.equal(result.summary.code, 'invalid_batch');
    assert.equal(result.telemetry.jobs, 0);
  }
  const header = 'externalEventId,employeeId,kind,occurredAt,amountCents';
  const badCsv = await runAction(state, {
    type: 'ingest', format: 'text/csv',
    body: header + '\npay-1,synthetic-1,payroll,2026-01-01T00:00:00Z,12\nbad,row',
  });
  assert.equal(badCsv.summary.code, 'invalid_batch');
  assert.equal(badCsv.telemetry.jobs, 0);
  const tooLarge = await runAction(state, { type: 'ingest', format: input.format, body: 'á'.repeat(131_073) });
  assert.equal(tooLarge.summary.code, 'body_too_large');
  assert.equal(tooLarge.telemetry.jobs, 0);
});
