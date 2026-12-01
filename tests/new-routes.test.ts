import assert from 'node:assert/strict';
import { test } from 'node:test';
import { POST as meridian } from '../src/app/api/demos/meridian/route';
import { POST as harborline } from '../src/app/api/demos/harborline/route';
import { createState as emptyMeridian, type State as MeridianState, type Action as MeridianAction } from '../src/demos/meridian';
import { createState as emptyHarborline, type State as HarborlineState } from '../src/demos/harborline';
import type { RunResult } from '../src/demos/types';

function request(state: unknown, action: unknown) {
  return new Request('https://demo.invalid', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ version: 1, state, action }),
  });
}

test('Meridian leases, rejects and requeues the same delivery key across HTTP snapshots', async () => {
  let state = emptyMeridian();
  async function run(action: MeridianAction) {
    const response = await meridian(request(state, action));
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const result = await response.json() as RunResult<MeridianState>;
    state = result.state;
    return result;
  }
  const first = await run({ type: 'load_preset', preset: 'partner_400' });
  const job = first.state.jobs[0];
  assert.equal(job.status, 'queued');
  assert.equal((await run({ type: 'process_next_step' })).state.jobs[0].status, 'leased');
  assert.equal((await run({ type: 'process_next_step' })).outcome.code, 'dead_letter');
  assert.equal((await run({ type: 'requeue_dead_letter', jobId: job.id })).state.jobs[0].deliveryKey, job.deliveryKey);
  await run({ type: 'process_next_step' });
  const delivery = await run({ type: 'process_next_step' });
  assert.equal(delivery.state.ledger[0].deliveryKey, job.deliveryKey);
  assert.equal(delivery.telemetry?.duplicateEffects, 0);
  assert.equal((await meridian(request(first.state, { type: 'process_next_step', loseAck: false }))).status, 422);
  assert.equal((await meridian(request({
    ...first.state, jobs: [{ ...job, status: 'leased' }],
  }, { type: 'process_next_step' }))).status, 422);
});

test('Meridian rejects a snapshot overflow atomically and accepts a subsequent action', async () => {
  const state = emptyMeridian();
  const events = Array.from({ length: 101 }, (_, index) => ({
    externalEventId: 'hire-' + index, employeeId: 'synthetic', kind: 'hire',
    occurredAt: '2026-01-01T00:00:00Z', amountCents: 0,
  }));
  const response = await meridian(request(state, {
    type: 'ingest', format: 'application/json', body: JSON.stringify({ events }),
  }));
  const result = await response.json() as RunResult<MeridianState>;
  assert.equal(result.outcome.code, 'snapshot_limit');
  assert.deepEqual(result.state, state);
  assert.equal((await meridian(request(result.state, { type: 'load_preset', preset: 'mixed_20' }))).status, 200);
});

test('Harborline returns workflow references and blocks a replay without a second ticket', async () => {
  const initial = emptyHarborline();
  const response = await harborline(request(initial, { type: 'run_scenario', preset: 'routine' }));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const first = await response.json() as RunResult<HarborlineState>;
  assert(first.trace.every(step => step.data?.workflow === 'router' && typeof step.data.nodeName === 'string'));
  const replay = await harborline(request(first.state, { type: 'replay_last' }));
  const second = await replay.json() as RunResult<HarborlineState>;
  assert.equal(second.outcome.code, 'duplicate_blocked');
  assert.deepEqual(second.state.tickets, first.state.tickets);
  assert.equal(second.state.duplicateReplays, 1);
  assert.equal((await harborline(request({ ...initial, completed: ['fake'] }, { type: 'replay_last' }))).status, 422);
  assert.equal((await harborline(request(initial, { type: 'run_scenario', preset: 'made-up' }))).status, 422);
});
