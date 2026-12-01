import assert from 'node:assert/strict';
import test from 'node:test';
import { createState, presetIds, runAction, workflowGraphs, workflowLinks } from '../src/demos/harborline/index.ts';

const run = preset => runAction(createState(), { type: 'run_scenario', preset });
const nodeName = step => workflowGraphs[step.workflow].nodes.find(node => node.id === step.nodeId)?.name;
const attempts = (trace, operation) => trace
  .filter(s => s.code === 'http_attempt' && nodeName(s)?.startsWith(operation + ' Attempt '))
  .map(s => s.httpStatus);

const expected = {
  routine: ['ticket_created', [200], 1, 0, 0, 0, 0],
  crm_retry: ['ticket_created', [200], 1, 0, 0, 0, 0],
  urgent: ['handoff_accepted', [200], 0, 1, 1, 0, 0],
  handoff_outage: ['dead_lettered', [500], 0, 0, 0, 2, 0],
  duplicate: ['duplicate_blocked', [200, 200], 1, 0, 0, 0, 1],
  invalid_signature: ['invalid_signature', [401], 0, 0, 0, 0, 0],
};

function assertConnectedTrace(trace) {
  for (const [i, step] of trace.entries()) {
    assert.ok(nodeName(step), JSON.stringify(step));
    if (i === 0) continue;
    const previous = trace[i - 1];
    if (previous.code === 'webhook_reply' && nodeName(step) === 'WhatsApp Events') continue;
    const intra = previous.workflow === step.workflow && workflowGraphs[step.workflow].edges
      .some(e => e.from === previous.nodeId && e.to === step.nodeId);
    const inter = workflowLinks.some(link =>
      link.from.workflow === previous.workflow && link.from.nodeId === previous.nodeId &&
      link.to.workflow === step.workflow && link.to.nodeId === step.nodeId);
    assert.ok(intra || inter, nodeName(previous) + ' -> ' + nodeName(step));
    assert.ok(step.atMs >= previous.atMs);
  }
}

for (const preset of presetIds) {
  test('Harborline preset and graph trace: ' + preset, async () => {
    const result = await run(preset);
    const { tickets, handoffs, acknowledgments, deadLetters, duplicateReplays } = result.telemetry;
    assert.deepEqual([result.summary.code, result.summary.webhookStatuses, tickets, handoffs, acknowledgments, deadLetters, duplicateReplays],
      expected[preset]);
    assertConnectedTrace(result.trace);
  });
}

test('Harborline retries CRM 503 and 429 and creates exactly one ticket', async () => {
  const result = await run('crm_retry');
  assert.deepEqual(attempts(result.trace, 'Create Ticket'), [503, 429, 201]);
  assert.deepEqual(result.trace.filter(s => s.code === 'backoff').map(s => s.waitMs), [1000, 2000]);
  assert.equal(result.telemetry.elapsedMs, 3000);
  assert.equal(result.nextState.completed.length, 1);
});

test('Harborline routes urgent messages directly to human handoff', async () => {
  const result = await run('urgent');
  assert.deepEqual(attempts(result.trace, 'Create Ticket'), []);
  assert.deepEqual(attempts(result.trace, 'Store Handoff'), [201]);
  assert.equal(result.trace.find(s => s.code === 'intent_resolved').priority, 'urgent');
  assert.equal(result.telemetry.contacts, 0);
});

test('Harborline preserves separate inbound and synthetic execution dead letters', async () => {
  const result = await run('handoff_outage');
  assert.deepEqual(attempts(result.trace, 'Create Ticket'), [400]);
  assert.deepEqual(attempts(result.trace, 'Store Handoff'), [503, 503, 503]);
  assert.deepEqual(result.nextState.deadLetters.map(record => record.kind), ['inbound_failure', 'workflow_error']);
  assert.equal(result.trace.find(s => s.code === 'synthetic_error_event').workflow, 'errors');
  assert.equal(result.trace.find(s => s.code === 'execution_dead_letter').workflow, 'errors');
  assert.equal(result.nextState.completed.length, 0);
  const replay = await runAction(result.nextState, { type: 'replay_last' });
  assert.deepEqual(replay.nextState, result.nextState);
  assert.deepEqual(replay.trace, []);
});

test('Harborline stops duplicate events at claim and invalid signatures before claim', async () => {
  const duplicate = await run('duplicate');
  assert.deepEqual(attempts(duplicate.trace, 'Claim Event'), [201, 200]);
  assert.deepEqual(attempts(duplicate.trace, 'Upsert Contact'), [200]);
  assert.deepEqual(attempts(duplicate.trace, 'Create Ticket'), [201]);
  assert.equal(duplicate.nextState.completed.length, 1);
  const invalid = await run('invalid_signature');
  assert.equal(invalid.telemetry.signatureRejections, 1);
  assert.deepEqual(attempts(invalid.trace, 'Claim Event'), []);
  assert.equal(invalid.nextState.completed.length, 0);
  assert.equal(invalid.telemetry.contacts, 0);
});

test('Harborline replays a serialized prior state without modifying the input', async () => {
  const routine = await run('routine');
  const replay = await runAction(JSON.parse(JSON.stringify(routine.nextState)), { type: 'replay_last' });
  assert.equal(replay.summary.code, 'duplicate_blocked');
  assert.equal(replay.telemetry.tickets, 1);
  assert.equal(replay.telemetry.duplicateReplays, 1);
  assert.equal(routine.nextState.duplicateReplays, 0);
  assertConnectedTrace(replay.trace);
  const reset = await runAction(replay.nextState, { type: 'reset' });
  assert.deepEqual(reset.nextState, createState());
});
