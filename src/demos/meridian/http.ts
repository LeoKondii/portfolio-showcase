import { z } from 'zod';
import { presetIds, runAction, type Action, type State } from './index';
import { maxBodyBytes, normalizeEvent } from './events';
import type { Transition } from '../types';

const maxJobs = 100;
const counter = z.int().min(0).max(1_000_000);
const time = z.int().min(0).max(Date.UTC(2099, 0, 1));
const key = z.string().regex(/^[a-f0-9]{64}$/);
const id = z.string().regex(/^job-[1-9]\d{0,2}$/);
const externalId = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);
const job = z.strictObject({
  id,
  event: z.strictObject({
    externalEventId: externalId, employeeId: externalId, kind: z.enum(['hire', 'payroll']),
    occurredAt: z.string().max(24), amountCents: z.int().nonnegative(),
  }).refine(value => {
    try { normalizeEvent(value); return true; } catch { return false; }
  }),
  deliveryKey: key, status: z.enum(['queued', 'leased', 'retry_scheduled', 'delivered', 'dead_letter']),
  dueAt: time, leaseUntil: time.nullable(), attempts: counter, failures: z.int().min(0).max(6),
  lastStatus: z.union([z.literal(200), z.literal(201), z.literal(400), z.literal(429), z.literal(503)]).nullable(),
  replies: z.array(z.strictObject({
    status: z.union([z.literal(400), z.literal(429), z.literal(503)]),
    retryAfter: z.string().regex(/^\d{1,3}$|^[A-Za-z]{3}, \d{2} [A-Za-z]{3} 20\d\d \d{2}:\d{2}:\d{2} GMT$/).optional(),
  })).max(6),
}).refine(value => (value.leaseUntil !== null) === (value.status === 'leased'));

export const meridianState = z.strictObject({
  now: time, partnerBlockedUntil: time, jobs: z.array(job).max(maxJobs),
  ledger: z.array(z.strictObject({ deliveryKey: key, externalEventId: externalId, at: time })).max(maxJobs),
  duplicateSubmissions: counter, duplicateDeliveries: counter,
}).refine(state => {
  const jobs = new Map(state.jobs.map(item => [item.deliveryKey, item]));
  const effects = new Set(state.ledger.map(effect => effect.deliveryKey));
  return jobs.size === state.jobs.length && effects.size === state.ledger.length &&
    state.jobs.every((item, index) => item.id === 'job-' + (index + 1) &&
      (item.status !== 'delivered' || effects.has(item.deliveryKey))) &&
    state.ledger.every(effect => jobs.get(effect.deliveryKey)?.event.externalEventId === effect.externalEventId);
});

export const meridianAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('load_preset'), preset: z.enum(presetIds) }),
  z.strictObject({
    type: z.literal('ingest'), format: z.enum(['application/json', 'text/csv']),
    body: z.string().max(maxBodyBytes),
    signature: z.strictObject({ timestamp: z.string().regex(/^\d{1,10}$/), hex: key }).optional(),
  }),
  z.strictObject({ type: z.literal('process_next_step'), loseAck: z.literal(true).optional() }),
  z.strictObject({ type: z.literal('advance_clock'), ms: z.int().min(1).max(86_400_000) }),
  z.strictObject({ type: z.literal('requeue_dead_letter'), jobId: id }),
  z.strictObject({ type: z.literal('reset') }),
]);

const stages = {
  intake: ['batch_validated', 'duplicate_submission', 'queued', 'invalid_batch', 'invalid_signature', 'body_too_large'],
  partner: ['partner_response', 'partner_replay', 'delivered', 'ack_lost'],
  dlq: ['dead_letter', 'requeued', 'requeue_unavailable'],
};

export async function runMeridian(state: State, action: Action): Promise<Transition<State>> {
  const result = await runAction(state, action);
  const capacity = !meridianState.safeParse(result.nextState).success;
  const code = capacity ? 'snapshot_limit' : result.summary.code;
  const blocked = capacity || ['body_too_large', 'invalid_signature', 'invalid_batch', 'invalid_clock', 'requeue_unavailable'].includes(code);
  return {
    status: 200,
    result: {
      version: 1, state: capacity ? state : result.nextState,
      outcome: { code, kind: blocked ? 'blocked' : code === 'dead_letter' ? 'review' : 'ok' },
      trace: capacity ? [{ node: 'intake', event: code, status: 'blocked' }] : result.trace.map(({ code, ...data }) => ({
        node: Object.entries(stages).find(([, codes]) => codes.includes(code))?.[0] ?? 'worker',
        event: code,
        status: code === 'retry_scheduled' ? 'retry' : code === 'dead_letter' ? 'review' : blocked ? 'blocked' : 'ok',
        data: { ...data, result: data.httpStatus ? 'HTTP ' + data.httpStatus : '' },
      })),
      ...(capacity ? {} : { telemetry: result.telemetry }),
    },
  };
}
