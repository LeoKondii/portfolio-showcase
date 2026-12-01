import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { MAX_RUNS, textField } from './api';
import type { Outcome, TraceStep, Transition } from './types';

const messageId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/);
const reason = z.enum(['ticket_created', 'urgent_handoff', 'crm_handoff']);
const phone = '+12025550101';
const timestamp = '2026-01-01T12:00:00.000Z';
const demoKey = 'northstar-public-sandbox-key';

const delivery = z.strictObject({
  messageId,
  fingerprint: z.string().regex(/^[0-9a-f]{64}$/),
  reason,
  intent: z.enum(['emergency', 'quote', 'service_request', 'other']),
  urgency: z.enum(['emergency', 'urgent', 'routine']),
});

export const northstarState = z.strictObject({
  deliveries: z.array(delivery).max(MAX_RUNS).refine(
    (items) => new Set(items.map((item) => item.messageId)).size === items.length,
  ),
});
export const northstarAction = z.strictObject({
  type: z.literal('deliver'),
  messageId,
  text: textField(2000),
  crm: z.enum(['ok', 'intermittent', 'offline']),
  signature: z.enum(['valid', 'tampered']),
});

export type NorthstarState = z.infer<typeof northstarState>;
export type NorthstarAction = z.infer<typeof northstarAction>;
export type NorthstarInput = Pick<NorthstarAction, 'text' | 'crm' | 'signature'>;

export function signWebhook(bytes: string) {
  return 'sha256=' + createHmac('sha256', demoKey).update(bytes, 'utf8').digest('hex');
}

export function validWebhook(bytes: string, signature: string) {
  if (!/^sha256=[0-9a-f]{64}$/u.test(signature)) return false;
  return timingSafeEqual(Buffer.from(signature.slice(7), 'hex'), Buffer.from(signWebhook(bytes).slice(7), 'hex'));
}

function classify(text: string): Pick<z.infer<typeof delivery>, 'intent' | 'urgency'> {
  const message = text.normalize('NFKD').replace(/\p{M}/gu, '');
  const hazard = /\b(?:gas (?:leak(?:ing)?|smell|odor)|gas is leaking|(?:smell|smells|smelling) (?:like )?(?:natural )?gas|(?:smell|odor) of (?:natural )?gas|carbon monoxide|smoke|smoking|fire|sparks?|sparking|vazamento de gas|cheiro de gas|fumaca|incendio|faiscas?)\b/i;
  if (hazard.test(message)) return { intent: 'emergency', urgency: 'emergency' };

  const urgent = /\b(?:urgent|asap|today|no (?:heat|cooling|ac|a\/c)|urgente|hoje|sem aquecimento|sem ar)\b/i.test(message);
  const quote = /\b(?:quote|estimate|pricing|orcamento|preco)\b/i.test(message);
  const service = /\b(?:hvac|ac|a\/c|furnace|heat|cooling|repair|maintenance|service|manutencao|conserto|ar condicionado)\b/i.test(message);
  const intent = quote ? 'quote' : service ? 'service_request' : 'other';
  return { intent, urgency: urgent ? 'urgent' : 'routine' };
}

export function runNorthstar(state: NorthstarState, action: NorthstarAction): Transition<NorthstarState> {
  const payload = { phone, messageId: action.messageId, text: action.text, timestamp };
  const bytes = JSON.stringify(payload);
  const signature = signWebhook(bytes);
  const deliveredSignature = action.signature === 'valid'
    ? signature
    : signature.slice(0, -1) + (signature.endsWith('0') ? '1' : '0');
  const trace: TraceStep[] = [];
  const crm: { operation: string; attempt: number; status: number; idempotencyKey: string; delayMs?: number }[] = [];
  const telemetry = {
    webhook: {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': deliveredSignature },
      rawBody: bytes,
      verified: validWebhook(bytes, deliveredSignature),
    },
    crm: { adapter: 'simulated', calls: crm },
  };

  function finish(status: number, outcome: Outcome, next = state): Transition<NorthstarState> {
    return { status, result: { version: 1, state: next, outcome, trace, telemetry } };
  }

  if (!telemetry.webhook.verified) {
    trace.push({ node: 'signature', event: 'signature_rejected', status: 'blocked' });
    return finish(401, { kind: 'blocked', code: 'signature_rejected' });
  }
  trace.push({ node: 'signature', event: 'signature_verified', status: 'ok' });

  const fingerprint = createHash('sha256').update(bytes).digest('hex');
  const previous = state.deliveries.find((entry) => entry.messageId === action.messageId);
  if (previous) {
    if (previous.fingerprint !== fingerprint) {
      trace.push({ node: 'dedup', event: 'conflict', status: 'blocked' });
      return finish(409, { kind: 'blocked', code: 'conflict' });
    }
    trace.push({ node: 'dedup', event: 'replay', status: 'ok', data: { messageId: action.messageId } });
    return finish(200, {
      kind: previous.reason === 'ticket_created' ? 'ok' : 'review',
      code: 'replay', detail: previous.reason,
    });
  }
  if (state.deliveries.length >= MAX_RUNS) {
    trace.push({ node: 'dedup', event: 'sandbox_full', status: 'blocked' });
    return finish(409, { kind: 'blocked', code: 'sandbox_full' });
  }
  trace.push({ node: 'dedup', event: 'accepted', status: 'ok', data: { messageId: action.messageId } });

  const decision = classify(action.text);
  trace.push({ node: 'triage', event: decision.urgency, status: 'ok', data: decision });
  function record(code: z.infer<typeof reason>) {
    const next = { deliveries: [...state.deliveries, { ...decision, messageId: action.messageId, fingerprint, reason: code }] };
    const review = code !== 'ticket_created';
    trace.push({ node: review ? 'handoff' : 'crm', event: code, status: review ? 'review' : 'ok' });
    return finish(review ? 202 : 200, { kind: review ? 'review' : 'ok', code }, next);
  }

  if (decision.urgency !== 'routine') return record('urgent_handoff');
  for (const operation of ['contact', 'ticket']) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const fail = action.crm === 'offline' || (action.crm === 'intermittent' && attempt === 1);
      const status = fail ? 503 : operation === 'contact' ? 200 : 201;
      const canRetry = fail && attempt < 3;
      const delayMs = canRetry ? 25 * 2 ** (attempt - 1) : undefined;
      crm.push({ operation, attempt, status, idempotencyKey: operation + ':' + action.messageId, delayMs });
      trace.push({
        node: 'crm', event: operation + (canRetry ? '_retry' : fail ? '_failed' : '_saved'),
        status: canRetry ? 'retry' : fail ? 'blocked' : 'ok',
        data: { attempt, http: status, ...(delayMs === undefined ? {} : { plannedDelayMs: delayMs }) },
      });

      if (!fail) break;
      if (!canRetry) return record('crm_handoff');
    }
  }
  return record('ticket_created');
}
