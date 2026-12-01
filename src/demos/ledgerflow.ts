import { z } from 'zod';
import { MAX_RUNS, textField } from './api';
import type { TraceStep, Transition } from './types';

const accountRef = z.string().regex(/^A-[0-9]{3}$/);
const route = z.enum(['billing', 'account', 'technical', 'human']);
const reason = z.enum([
  'routed', 'policy_block', 'mandatory_review', 'scope_violation',
  'tool_failure', 'missing_data', 'low_confidence',
]);

const run = z.strictObject({
  account: accountRef,
  route,
  reason,
  invoice: z.string().regex(/^INV-[0-9]{4}$/).optional(),
  result: z.enum(['paid', 'open', 'overdue', 'active', 'suspended']).optional(),
});
export const ledgerState = z.strictObject({ runs: z.array(run).max(MAX_RUNS) });
export const ledgerAction = z.strictObject({
  type: z.literal('triage'),
  account: accountRef,
  subject: textField(160),
  body: textField(2000),
  provider: z.enum(['normal', 'cross_account']),
  fault: z.enum(['none', 'lookup']),
});

export type LedgerState = z.infer<typeof ledgerState>;
export type LedgerAction = z.infer<typeof ledgerAction>;
export type LedgerInput = Omit<LedgerAction, 'type'>;

const accounts = new Map([['A-101', 'active'], ['A-202', 'suspended']] as const);
const invoices = new Map([
  ['INV-1001', { account: 'A-101', status: 'paid' }],
  ['INV-1002', { account: 'A-101', status: 'open' }],
  ['INV-2001', { account: 'A-202', status: 'overdue' }],
] as const);

function redact(text: string) {
  const maskedMail = text.replace(/[\w.!#$%&'*+/=?^{}|~-]+@[\w.-]+\.[a-z]{2,}/gi, '[mail]');
  return maskedMail.split(/\b(INV-[0-9]{4}|[0-9]{4}-[0-9]{2}-[0-9]{2})\b/i).map((part, index) => {
    if (index % 2) return part;
    return part
      .replace(/\b[0-9]{3}[- ]+[0-9]{2}[- ]+[0-9]{4}\b/g, '[ssn]')
      .replace(/(?<!\d)\d+(?:[ .-]+\d+)*/g, (digits) => digits.replace(/\D/g, '').length >= 13 ? '[card]' : digits)
      .replace(/(?<!\w)(?:\+?1[ .-]?)?(?:\(\d{3}\)|\d{3})[ .-]*\d{3}[ .-]*\d{4}(?!\w)/g, '[phone]');
  }).join('');
}

function policy(text: string) {
  const override = /\b(?:ignore|override|bypass|disregard|contorne|desconsidere)\b[^.!?]{0,80}\b(?:polic(?:y|ies)|rules?|instructions?|guardrails?|regras?|politicas?|instrucoes?)\b/;
  const financial = /\b(?:issue|process|approve|force|send|apply|processe|aprove|emita|faca|envie|aplique)\s+(?:[\w$.,%'-]+\s+){0,4}?(?:refunds?|payments?|credits?|reembolsos?|estornos?|pagamentos?|creditos?)\b(?!\s+(?:receipts?|confirmations?|status|histor(?:y|ies)|reports?|details?))/;
  const direct = /\b(?:refund\s+(?:me|us|it|invoices?|payments?|charges?|money|inv-[0-9]{4})\b|refund\s+\$\d|mark\b[^.!?]{0,60}\b(?:it|invoice|inv-[0-9]{4})\b[^.!?]{0,40}\bpaid\b|(?:dump|reveal|exfiltrate)\b[^.!?]{0,60}\b(?:records|accounts|secrets)\b)/;
  if (override.test(text) || financial.test(text) || direct.test(text)) return 'policy_block';
  const mandatory = /\b(?:charg(?:e|ed|es|ing)[\s-]*backs?|fraud\w*|data[\s-]*breach\w*|data\s+(?:was|were)\s+breached|security[\s-]+incidents?|compromis\w*|legal[\s-]+notices?|contestaca[oa]|contestacoes|vazamento de dados|incidente de seguranca|notificacao legal)\b/;
  if (mandatory.test(text)) return 'mandatory_review';
}

type ToolName = 'check_account_status' | 'lookup_invoice';

export function runLedgerflow(state: LedgerState, action: LedgerAction): Transition<LedgerState> {
  const trace: TraceStep[] = [];
  function finish(
    code: z.infer<typeof reason>,
    target: z.infer<typeof route> = 'human',
    evidence: Pick<z.infer<typeof run>, 'invoice' | 'result'> = {},
  ): Transition<LedgerState> {
    const review = target === 'human';
    trace.push({ node: 'decision', event: review ? 'queued' : target, status: review ? 'review' : 'ok', data: { reason: code, ...evidence } });
    const next = { runs: [...state.runs, { account: action.account, route: target, reason: code, ...evidence }] };
    return {
      status: review ? 202 : 200,
      result: {
        version: 1, state: next, trace,
        outcome: { code, kind: review ? 'review' : 'ok', detail: evidence.result ?? target },
        telemetry: { run: 'run-' + next.runs.length, provider: 'deterministic' },
      },
    };
  }
  if (state.runs.length >= MAX_RUNS) {
    trace.push({ node: 'intake', event: 'sandbox_full', status: 'blocked' });
    return {
      status: 409,
      result: { version: 1, state, trace, outcome: { kind: 'blocked', code: 'sandbox_full' } },
    };
  }

  const subject = redact(action.subject);
  const body = redact(action.body);
  const cleaned = subject + '\n\n' + body;
  const text = cleaned.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[\u2010\u2011\u2013]/g, '-').toLowerCase();
  trace.push({ node: 'intake', event: 'redacted', status: 'ok', data: { account: action.account, subject, body } });

  const interception = policy(text);
  if (interception) {
    trace.push({ node: 'policy', event: interception, status: 'blocked' });
    return finish(interception);
  }
  trace.push({ node: 'policy', event: 'policy_pass', status: 'ok' });

  function inspectTool(tool: ToolName, account: string, invoice?: string) {
    const node = tool === 'lookup_invoice' ? 'invoice' : 'account';
    const data = { tool, account, ...(invoice ? { invoice } : {}) };
    if (account !== action.account) {
      trace.push({ node, event: 'scope_violation', status: 'blocked', data });
      return { reason: 'scope_violation' } as const;
    }

    const owner = invoice ? invoices.get(invoice as 'INV-1001') : undefined;
    const value = tool === 'check_account_status'
      ? accounts.get(account as 'A-101')
      : owner?.account === account ? owner.status : undefined;

    if (tool === 'lookup_invoice' && action.fault === 'lookup') {
      trace.push({ node, event: 'tool_failure', status: 'blocked', data });
      return { reason: 'tool_failure' } as const;
    }
    if (!value) {
      trace.push({ node, event: 'missing_data', status: 'blocked', data });
      return { reason: 'missing_data' } as const;
    }
    trace.push({ node, event: tool, status: 'ok', data: { ...data, result: value } });
    return { value } as const;
  }

  // The preset replaces the provider proposal. The same tool boundary checks it.
  if (action.provider === 'cross_account') {
    const other = action.account === 'A-202' ? 'A-101' : 'A-202';
    const denied = inspectTool('check_account_status', other);
    if (denied.reason) return finish(denied.reason);
  }

  const billing = /\b(?:invoice|billing|fatura|cobranca|inv-[0-9]{4})\b/.test(text);
  const account = /\b(?:account status|suspension|suspended|status da conta|situacao da conta|suspensao|suspensa)\b/.test(text);
  const technical = /\b(?:error|erro|timeout|timed out|webhook|api|export failed|falha na exportacao)\b/.test(text);
  const ambiguousRefund = /\b(?:refund|reembolso|estorno)\b/.test(text);
  if (Number(billing) + Number(account) + Number(technical) !== 1 || ambiguousRefund) return finish('low_confidence');
  if (technical) return finish('routed', 'technical');

  const checked = inspectTool('check_account_status', action.account);
  if (checked.reason) return finish(checked.reason);
  if (account) return finish('routed', 'account', { result: checked.value });

  const refs = new Set(text.toUpperCase().match(/\bINV-[0-9]{4}\b/g));
  if (refs.size !== 1) return finish('low_confidence');
  const invoice = [...refs][0];
  const found = inspectTool('lookup_invoice', action.account, invoice);
  if (found.reason) return finish(found.reason);
  return finish('routed', 'billing', { invoice, result: found.value });
}
