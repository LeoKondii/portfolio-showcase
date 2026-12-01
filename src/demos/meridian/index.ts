import { InputError, maxBodyBytes, parseBatch } from './events.ts';
import type { HrEvent } from './events.ts';

export type { HrEvent } from './events.ts';
export { copy } from './copy.ts';

const startTime = Date.UTC(2026, 0, 1);
const leaseMs = 15_000;
const maxFailures = 6;
const tenantId = 'demo';
const encoder = new TextEncoder();
const demoSecret = 'meridian-showcase-synthetic-key';

export type Status = 'queued' | 'leased' | 'retry_scheduled' | 'delivered' | 'dead_letter';
export type Format = 'application/json' | 'text/csv';
export type Signature = { timestamp: string; hex: string };
type PartnerReply = { status: 400 | 429 | 503; retryAfter?: string };
export type Job = {
  id: string;
  event: HrEvent;
  deliveryKey: string;
  status: Status;
  dueAt: number;
  leaseUntil: number | null;
  attempts: number;
  failures: number;
  lastStatus: number | null;
  replies: PartnerReply[];
};

export type Effect = { deliveryKey: string; externalEventId: string; at: number };
export type State = {
  now: number;
  partnerBlockedUntil: number;
  jobs: Job[];
  ledger: Effect[];
  duplicateSubmissions: number;
  duplicateDeliveries: number;
};

export const presetIds = ['clean', 'partner_503', 'partner_429', 'partner_400', 'duplicate', 'mixed_20'] as const;
export type PresetId = (typeof presetIds)[number];
export type Action =
  | { type: 'load_preset'; preset: PresetId }
  | { type: 'ingest'; format: Format; body: string; signature?: Signature }
  | { type: 'process_next_step'; loseAck?: true }
  | { type: 'advance_clock'; ms: number }
  | { type: 'requeue_dead_letter'; jobId: string }
  | { type: 'reset' };

export type TraceCode =
  | 'batch_validated' | 'duplicate_submission' | 'queued' | 'body_too_large' | 'invalid_signature'
  | 'invalid_batch' | 'leased' | 'lease_recovered' | 'clock_advanced' | 'idle'
  | 'partner_response' | 'partner_replay' | 'ack_lost' | 'retry_scheduled' | 'dead_letter'
  | 'delivered' | 'requeued' | 'requeue_unavailable' | 'invalid_clock' | 'reset';
export type TraceStep = {
  code: TraceCode;
  at: number;
  jobId?: string;
  deliveryKey?: string;
  httpStatus?: number;
  until?: number;
  retryAfter?: string;
  count?: number;
  detail?: string;
};
export type Telemetry = {
  jobs: number;
  byStatus: Record<Status, number>;
  attempts: number;
  effects: number;
  duplicateEffects: number;
  duplicateSubmissions: number;
  duplicateDeliveries: number;
};
export type Result = {
  nextState: State;
  trace: TraceStep[];
  telemetry: Telemetry;
  summary: { code: TraceCode; pending: boolean; now: number; nextDueAt: number | null };
};

export function createState(): State {
  return { now: startTime, partnerBlockedUntil: 0, jobs: [], ledger: [], duplicateSubmissions: 0, duplicateDeliveries: 0 };
}

function asHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function sha256(value: string): Promise<string> {
  return asHex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
}

async function signingKey(): Promise<CryptoKey> {
  return await crypto.subtle.importKey('raw', encoder.encode(demoSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function signBatch(body: string, now: number): Promise<Signature> {
  const timestamp = String(Math.floor(now / 1000));
  const bytes = encoder.encode(timestamp + '.' + body);
  return { timestamp, hex: asHex(await crypto.subtle.sign('HMAC', await signingKey(), bytes)) };
}

async function verifySignature(body: string, signature: Signature, now: number): Promise<boolean> {
  const { timestamp, hex } = signature;
  if (!/^\d{1,12}$/.test(timestamp) || !/^[0-9a-f]{64}$/.test(hex) ||
      Math.abs(Math.floor(now / 1000) - Number(timestamp)) > 300) return false;
  const mac = Uint8Array.from({ length: 32 }, (_, i) => Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16));
  return await crypto.subtle.verify('HMAC', await signingKey(), mac, encoder.encode(timestamp + '.' + body));
}

function event(id: string, number = 1): HrEvent {
  return {
    externalEventId: id,
    employeeId: 'synthetic-' + number,
    kind: 'payroll',
    occurredAt: new Date(startTime).toISOString(),
    amountCents: 12_500 + number,
  };
}

type Fixture = { event: HrEvent; replies?: PartnerReply[] };

function fixtures(preset: PresetId): Fixture[] {
  switch (preset) {
    case 'clean':
      return [{ event: event('pay-1') }, { event: { ...event('hire-2', 2), kind: 'hire', amountCents: 0 } }];
    case 'partner_503':
      return [{ event: event('retry-1'), replies: [{ status: 503 }] }];
    case 'partner_429':
      return [{ event: event('rate-1'), replies: [{ status: 429, retryAfter: '3' }] }, { event: event('pay-2', 2) }];
    case 'partner_400':
      return [{ event: event('reject-1'), replies: [{ status: 400 }] }];
    case 'duplicate':
      return [{ event: event('replay-1') }, { event: event('replay-1') }];
    case 'mixed_20':
      return Array.from({ length: 20 }, (_, i) => {
        const item = event('burst-' + (i + 1), i + 1);
        if (i % 10 === 0) return { event: item, replies: [{ status: 429, retryAfter: '2' }] };
        if (i % 10 === 1) return { event: item, replies: [{ status: 503 }, { status: 503 }] };
        if (i % 10 === 2) return { event: item, replies: [{ status: 400 }] };
        return { event: item };
      });
  }
}

export function presetInput(preset: PresetId): { format: Format; body: string } {
  return { format: 'application/json', body: JSON.stringify({ events: fixtures(preset).map(item => item.event) }, null, 2) };
}

type Emit = (code: TraceCode, detail?: Omit<TraceStep, 'code' | 'at'>) => void;

async function enqueue(state: State, events: HrEvent[], emit: Emit, fixture?: Fixture[]): Promise<void> {
  const keys = await Promise.all(events.map(async item => {
    const hash = await sha256(JSON.stringify(item));
    return await sha256(JSON.stringify([tenantId, item.externalEventId, hash]));
  }));
  const byKey = new Map(state.jobs.map(job => [job.deliveryKey, job]));
  emit('batch_validated', { count: events.length });
  for (const [index, deliveryKey] of keys.entries()) {
    const item = events[index]!;
    const existing = byKey.get(deliveryKey);
    if (existing) {
      state.duplicateSubmissions++;
      emit('duplicate_submission', { jobId: existing.id, deliveryKey });
      continue;
    }
    const job: Job = {
      id: 'job-' + (state.jobs.length + 1), event: item, deliveryKey, status: 'queued',
      dueAt: state.now, leaseUntil: null, attempts: 0, failures: 0, lastStatus: null,
      replies: fixture?.[index]?.replies ?? [],
    };
    state.jobs.push(job);
    byKey.set(deliveryKey, job);
    emit('queued', { jobId: job.id, deliveryKey });
  }
}

function backoff(failures: number): number {
  // Fix jitter at its midpoint so a preset always produces the same timeline.
  return Math.floor(Math.min(30_000, 100 * 2 ** Math.min(failures, 9)) * 0.75);
}

function retryAfter(value: string | undefined, now: number): number | null {
  if (value === undefined) return null;
  const target = /^\d+$/.test(value) ? now + Number(value) * 1000 :
    /^[A-Za-z]{3}, /.test(value) ? Date.parse(value) : NaN;
  return Number.isSafeInteger(target) ? Math.max(now, target) : null;
}

function nextDueAt(state: State): number | null {
  let next = Infinity;
  for (const job of state.jobs) {
    if (job.status === 'leased') {
      const due = job.leaseUntil! > state.now ? state.now : Math.max(state.now, state.partnerBlockedUntil);
      next = Math.min(next, due);
    }
    if (job.status === 'queued' || job.status === 'retry_scheduled') {
      next = Math.min(next, Math.max(state.now, job.dueAt, state.partnerBlockedUntil));
    }
  }
  return Number.isFinite(next) ? next : null;
}

function sendToPartner(state: State, job: Job, emit: Emit, loseAck: boolean): void {
  const identity = { jobId: job.id, deliveryKey: job.deliveryKey };
  const replay = state.ledger.some(effect => effect.deliveryKey === job.deliveryKey);
  const reply = replay ? undefined : job.replies.shift();
  job.lastStatus = reply?.status ?? (replay ? 200 : 201);
  emit('partner_response', { ...identity, httpStatus: job.lastStatus, retryAfter: reply?.retryAfter });
  if (reply === undefined) {
    if (replay) {
      state.duplicateDeliveries++;
      emit('partner_replay', identity);
    } else {
      state.ledger.push({ deliveryKey: job.deliveryKey, externalEventId: job.event.externalEventId, at: state.now });
    }
    if (loseAck) {
      const until = job.leaseUntil!;
      emit('ack_lost', { ...identity, until });
      state.now = until;
      emit('clock_advanced', { until });
      return;
    }
    job.leaseUntil = null;
    job.status = 'delivered';
    emit('delivered', identity);
    return;
  }
  job.leaseUntil = null;
  const earliest = state.now + backoff(job.failures);
  if (reply.status === 429) {
    state.partnerBlockedUntil = Math.max(state.partnerBlockedUntil, retryAfter(reply.retryAfter, state.now) ?? earliest);
  }
  job.failures++;
  if (reply.status === 400 || job.failures >= maxFailures) {
    job.status = 'dead_letter';
    emit('dead_letter', identity);
    return;
  }
  job.dueAt = Math.max(earliest, state.partnerBlockedUntil);
  job.status = 'retry_scheduled';
  emit('retry_scheduled', { ...identity, until: job.dueAt });
}

function processNext(state: State, emit: Emit, loseAck: boolean): void {
  const active = state.jobs.find(job => job.status === 'leased' && job.leaseUntil! > state.now);
  if (active) {
    sendToPartner(state, active, emit, loseAck);
    return;
  }

  if (state.partnerBlockedUntil <= state.now) {
    const eligible = state.jobs
      .filter(job => job.status === 'leased' || job.status === 'queued' || job.status === 'retry_scheduled')
      .sort((a, b) => (a.leaseUntil ?? a.dueAt) - (b.leaseUntil ?? b.dueAt));
    const next = eligible[0];
    if (next && (next.leaseUntil ?? next.dueAt) <= state.now) {
      const recovered = next.status === 'leased';
      next.status = 'leased';
      next.leaseUntil = state.now + leaseMs;
      next.attempts++;
      emit(recovered ? 'lease_recovered' : 'leased', {
        jobId: next.id, deliveryKey: next.deliveryKey, until: next.leaseUntil,
      });
      return;
    }
  }

  const due = nextDueAt(state);
  if (due === null) {
    emit('idle');
  } else {
    state.now = due;
    emit('clock_advanced', { until: due });
  }
}

function telemetry(state: State): Telemetry {
  const byStatus: Record<Status, number> = { queued: 0, leased: 0, retry_scheduled: 0, delivered: 0, dead_letter: 0 };
  let attempts = 0;
  for (const job of state.jobs) {
    byStatus[job.status]++;
    attempts += job.attempts;
  }
  return {
    byStatus, attempts, jobs: state.jobs.length, effects: state.ledger.length,
    duplicateEffects: state.ledger.length - new Set(state.ledger.map(effect => effect.deliveryKey)).size,
    duplicateSubmissions: state.duplicateSubmissions, duplicateDeliveries: state.duplicateDeliveries,
  };
}

export async function runAction(state: State, action: Action): Promise<Result> {
  const nextState = action.type === 'reset' || action.type === 'load_preset' ? createState() : structuredClone(state);
  const trace: TraceStep[] = [];
  const emit: Emit = (code, detail) => { trace.push({ code, at: nextState.now, ...detail }); };

  switch (action.type) {
    case 'reset':
      emit('reset');
      break;
    case 'load_preset': {
      const input = presetInput(action.preset);
      await enqueue(nextState, parseBatch(input.body, input.format), emit, fixtures(action.preset));
      break;
    }
    case 'ingest':
      if (encoder.encode(action.body).length > maxBodyBytes) {
        emit('body_too_large');
      } else if (action.signature && !await verifySignature(action.body, action.signature, nextState.now)) {
        emit('invalid_signature');
      } else {
        try {
          await enqueue(nextState, parseBatch(action.body, action.format), emit);
        } catch (error) {
          if (!(error instanceof InputError)) throw error;
          emit('invalid_batch', { detail: error.message });
        }
      }
      break;
    case 'process_next_step':
      processNext(nextState, emit, action.loseAck === true);
      break;
    case 'advance_clock': {
      const until = nextState.now + action.ms;
      if (!Number.isSafeInteger(action.ms) || action.ms < 1 || until > 8.64e15 - 30_000) {
        emit('invalid_clock');
      } else {
        nextState.now = until;
        emit('clock_advanced', { until });
      }
      break;
    }
    case 'requeue_dead_letter': {
      const job = nextState.jobs.find(item => item.id === action.jobId && item.status === 'dead_letter');
      if (!job) {
        emit('requeue_unavailable', { jobId: action.jobId });
      } else {
        job.status = 'queued';
        job.dueAt = nextState.now;
        job.failures = 0;
        job.lastStatus = null;
        emit('requeued', { jobId: job.id, deliveryKey: job.deliveryKey });
      }
      break;
    }
  }

  const due = nextDueAt(nextState);
  return {
    nextState, trace, telemetry: telemetry(nextState),
    summary: { code: trace.at(-1)!.code, pending: due !== null, now: nextState.now, nextDueAt: due },
  };
}
