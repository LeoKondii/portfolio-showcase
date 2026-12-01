import { nodeRef } from './workflowGraphs.ts';
import type { NodeRef, WorkflowKey } from './workflowGraphs.ts';

export { copy } from './copy.ts';
export { layout, workflowGraphs, workflowLinks } from './workflowGraphs.ts';

export const presetIds = ['routine', 'crm_retry', 'urgent', 'handoff_outage', 'duplicate', 'invalid_signature'] as const;
export type PresetId = (typeof presetIds)[number];
export type Action = { type: 'run_scenario'; preset: PresetId } | { type: 'replay_last' } | { type: 'reset' };

type Case = { id: string; text: string; ticketReplies: number[]; handoffReplies: number[]; signed: boolean };
const routineText = 'Please repair my heater.';
const cases: Record<PresetId, Case> = {
  routine: { id: 'routine', text: routineText, ticketReplies: [201], handoffReplies: [201], signed: true },
  crm_retry: { id: 'retry', text: routineText, ticketReplies: [503, 429, 201], handoffReplies: [201], signed: true },
  urgent: { id: 'urgent', text: 'There is a gas leak.', ticketReplies: [201], handoffReplies: [201], signed: true },
  handoff_outage: { id: 'outage', text: routineText, ticketReplies: [400], handoffReplies: [503, 503, 503], signed: true },
  duplicate: { id: 'duplicate', text: routineText, ticketReplies: [201], handoffReplies: [201], signed: true },
  invalid_signature: { id: 'invalid', text: routineText, ticketReplies: [201], handoffReplies: [201], signed: false },
};

export type Outcome = 'ticket_created' | 'handoff_accepted' | 'dead_lettered' | 'duplicate_blocked' | 'invalid_signature';
export type TraceCode = 'visit' | 'webhook_reply' | 'signature_verified' | 'invalid_signature' | 'lease_acquired'
  | 'duplicate_blocked' | 'intent_resolved' | 'http_attempt' | 'backoff' | 'ticket_created'
  | 'handoff_accepted' | 'outbound_recorded' | 'inbound_dead_letter' | 'synthetic_error_event' | 'execution_dead_letter';
export type TraceStep = NodeRef & {
  code: TraceCode;
  atMs: number;
  httpStatus?: number;
  waitMs?: number;
  eventKey?: string;
  intent?: 'maintenance';
  priority?: 'normal' | 'urgent';
  reason?: 'emergency' | 'crm_failure';
};
export type State = {
  lastPreset: PresetId | null;
  elapsedMs: number;
  completed: string[];
  contacts: string[];
  tickets: string[];
  handoffs: string[];
  outbound: string[];
  deadLetters: { id: string; kind: 'inbound_failure' | 'workflow_error'; eventKey: string }[];
  duplicateReplays: number;
  signatureRejections: number;
};
export type Telemetry = {
  contacts: number;
  tickets: number;
  handoffs: number;
  acknowledgments: number;
  deadLetters: number;
  duplicateReplays: number;
  signatureRejections: number;
  elapsedMs: number;
};
export type Result = {
  nextState: State;
  trace: TraceStep[];
  telemetry: Telemetry;
  summary: { code: Outcome | 'ready'; preset: PresetId | null; webhookStatuses: number[] };
};

export function createState(): State {
  return {
    lastPreset: null, elapsedMs: 0, completed: [], contacts: [], tickets: [], handoffs: [], outbound: [],
    deadLetters: [], duplicateReplays: 0, signatureRejections: 0,
  };
}

const phoneNumberId = '10001';
const demoPhone = '12025550143';
const encoder = new TextEncoder();
const signingSecret = 'harborline-showcase-synthetic-key';

export function presetPayload(preset: PresetId) {
  const item = cases[preset];
  return {
    object: 'whatsapp_business_account',
    entry: [{ changes: [{
      field: 'messages',
      value: {
        metadata: { phone_number_id: phoneNumberId },
        messages: [{ id: 'wamid.' + item.id, from: demoPhone, type: 'text', text: { body: item.text } }],
      },
    }] }],
  };
}

type Emit = (workflow: WorkflowKey, name: string, code?: TraceCode, details?: Partial<TraceStep>) => void;
type Visit = (name: string, code?: TraceCode, details?: Partial<TraceStep>) => void;

function putOnce(list: string[], key: string): void {
  if (!list.includes(key)) list.push(key);
}

function runHttp(visit: Visit, state: State, operation: string, statuses: number[]): number {
  let status = 200;
  for (let i = 0; i < statuses.length; i++) {
    status = statuses[i]!;
    const attempt = i + 1;
    visit(operation + ' Attempt ' + attempt, 'http_attempt', { httpStatus: status });
    if (attempt === 3) break;
    visit(operation + ' Retry ' + attempt);
    if (!(status === 429 || status >= 500)) break;
    // The source fixture returns Retry-After: 1. Wait 2 is clamped to at least 2 seconds.
    const waitMs = attempt * 1000;
    visit(operation + ' Backoff ' + attempt, 'backoff', { waitMs });
    state.elapsedMs += waitMs;
  }
  visit(operation + ' Result', 'visit', { httpStatus: status });
  return status;
}

function endBatch(route: Visit, status: number): void {
  for (const name of ['Loop Messages', 'Summarize Batch Results', 'Alert Sink Exhausted']) route(name);
  route('Acknowledge Batch', 'webhook_reply', { httpStatus: status });
}

async function runMessage(state: State, preset: PresetId, emit: Emit): Promise<{ code: Outcome; status: number }> {
  const selected = cases[preset];
  const payload = presetPayload(preset);
  const raw = encoder.encode(JSON.stringify(payload));
  const key = await crypto.subtle.importKey('raw', encoder.encode(signingSecret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, raw));
  if (!selected.signed) signature[0] = signature[0]! ^ 1;
  const valid = await crypto.subtle.verify('HMAC', key, signature, raw);
  const route: Visit = (name, code, detail) => emit('router', name, code, detail);
  route('WhatsApp Events');
  route('Verify Raw Signature and Read Batch', valid ? 'signature_verified' : 'invalid_signature');
  route('Has Items to Process');
  if (!valid) {
    state.signatureRejections++;
    route('Return Intake Status', 'webhook_reply', { httpStatus: 401 });
    return { code: 'invalid_signature', status: 401 };
  }

  const item = payload.entry[0]!.changes[0]!.value.messages[0]!;
  const bytes = await crypto.subtle.digest('SHA-256', encoder.encode(phoneNumberId + ':' + item.id));
  const eventKey = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
  for (const name of ['Split Messages', 'Loop Messages', 'Is Quarantine Record', 'Build Message Context']) route(name);
  const completed = state.completed.includes(eventKey);
  route('Claim Event Attempt 1', 'http_attempt', { httpStatus: completed ? 200 : 201, eventKey });
  route('Claim Event Result');
  route('Check Lease');
  route('Lease Acquired', completed ? 'visit' : 'lease_acquired', { eventKey });
  if (completed) {
    state.duplicateReplays++;
    route('Event Already Complete', 'duplicate_blocked', { eventKey });
    endBatch(route, 200);
    return { code: 'duplicate_blocked', status: 200 };
  }

  for (const name of ['Resume Committed Ticket', 'Resume Committed Handoff', 'Classifier Enabled']) route(name);
  // The showcase supports the two message texts above. The export has the full triage rules.
  const urgent = /\bgas[\s-]+leak\b/i.test(item.text.body);
  route('Resolve Intent and Priority', 'intent_resolved', { intent: 'maintenance', priority: urgent ? 'urgent' : 'normal' });
  route('Emergency');
  if (!urgent) {
    runHttp(route, state, 'Upsert Contact', [200]);
    putOnce(state.contacts, demoPhone);
    route('Contact Available');
    const status = runHttp(route, state, 'Create Ticket', selected.ticketReplies);
    if (status === 201) {
      putOnce(state.tickets, eventKey);
      route('Ticket Created', 'ticket_created', { eventKey });
      return complete(state, route, eventKey, 'ticket_created');
    }
    route('Ticket Created');
  }

  const reason = urgent ? 'emergency' : 'crm_failure';
  route(urgent ? 'Prepare Emergency' : 'Prepare CRM Fallback', 'visit', { reason });
  route('Call Human Handoff');
  const handoff: Visit = (name, code, detail) => emit('handoff', name, code, detail);
  handoff('Receive Handoff');
  handoff('Build Handoff Record', 'visit', { eventKey, reason });
  const handoffStatus = runHttp(handoff, state, 'Store Handoff', selected.handoffReplies);
  handoff('Check Handoff Record', 'visit', { httpStatus: handoffStatus });
  if (handoffStatus === 201) {
    const alreadyRecorded = state.handoffs.includes(eventKey);
    putOnce(state.handoffs, eventKey);
    handoff('Ticket Already Exists');
    if (!alreadyRecorded) {
      runHttp(handoff, state, 'Reserve Acknowledgment', [200]);
      handoff('Check Acknowledgment Reservation');
      handoff('Acknowledgment Reserved Here');
      putOnce(state.outbound, eventKey);
      handoff('Send WhatsApp Acknowledgment', 'outbound_recorded', { httpStatus: 200, eventKey });
      handoff('Capture Notification Outcome');
      runHttp(handoff, state, 'Persist Notification Outcome', [200]);
      handoff('Check Persisted Outcome');
      handoff('Delivery Needs Review');
    }
    handoff('Return Accepted Handoff');
    route('Handoff Accepted', 'handoff_accepted', { eventKey });
    return complete(state, route, eventKey, 'handoff_accepted');
  }

  route('Handoff Accepted');
  route('Mark Failed Handoff');
  route('Describe Item Failure');
  const inboundId = 'inbound-' + eventKey;
  if (!state.deadLetters.some(record => record.id === inboundId)) {
    state.deadLetters.push({ id: inboundId, kind: 'inbound_failure', eventKey });
  }
  runHttp(route, state, 'Store Item Failure', [200]);
  route('Return Failed Item With Alert Status', 'inbound_dead_letter', { eventKey });
  endBatch(route, 500);

  const errors: Visit = (name, code, detail) => emit('errors', name, code, detail);
  errors('On Workflow Error', 'synthetic_error_event', { httpStatus: handoffStatus });
  errors('Build Safe Error Record');
  runHttp(errors, state, 'Write Error and Alert', [200]);
  const executionId = 'execution-demo-' + (1 + state.deadLetters.filter(record => record.kind === 'workflow_error').length);
  state.deadLetters.push({ id: executionId, kind: 'workflow_error', eventKey });
  errors('Verify Dead Letter Write', 'execution_dead_letter', { eventKey });
  return { code: 'dead_lettered', status: 500 };
}

function complete(state: State, route: Visit, eventKey: string, code: 'ticket_created' | 'handoff_accepted') {
  route('Complete Event Attempt 1', 'http_attempt', { httpStatus: 200 });
  route('Complete Event Retry 1');
  route('Complete Event Result', 'visit', { httpStatus: 200 });
  putOnce(state.completed, eventKey);
  route('Event Completed', 'visit', { eventKey });
  endBatch(route, 200);
  return { code, status: 200 };
}

export async function runAction(state: State, action: Action): Promise<Result> {
  const nextState = action.type === 'replay_last' ? structuredClone(state) : createState();
  const trace: TraceStep[] = [];
  const emit: Emit = (workflow, name, code = 'visit', details) => {
    trace.push({ ...details, ...nodeRef(workflow, name), code, atMs: nextState.elapsedMs });
  };
  const preset = action.type === 'run_scenario' ? action.preset : nextState.lastPreset;
  let code: Outcome | 'ready' = 'ready';
  const webhookStatuses: number[] = [];
  const shouldDeliver = action.type === 'run_scenario' || nextState.completed.length > 0;
  if (preset && shouldDeliver) {
    nextState.lastPreset = preset;
    const deliveries = action.type === 'run_scenario' && preset === 'duplicate' ? 2 : 1;
    for (let delivery = 0; delivery < deliveries; delivery++) {
      const result = await runMessage(nextState, preset, emit);
      webhookStatuses.push(result.status);
      code = result.code;
    }
  }
  return {
    nextState, trace,
    telemetry: {
      contacts: nextState.contacts.length, tickets: nextState.tickets.length, handoffs: nextState.handoffs.length,
      acknowledgments: nextState.outbound.length, deadLetters: nextState.deadLetters.length,
      duplicateReplays: nextState.duplicateReplays, signatureRejections: nextState.signatureRejections,
      elapsedMs: nextState.elapsedMs,
    },
    summary: { code, preset, webhookStatuses },
  };
}
