import { z } from 'zod';
import { presetIds, presetPayload, runAction, workflowGraphs, type State, type Action } from './index';
import type { Transition } from '../types';

const records = z.array(z.string().max(160)).max(4);
export const harborlineState = z.strictObject({
  lastPreset: z.enum(presetIds).nullable(), elapsedMs: z.int().min(0).max(1_000_000),
  completed: records, contacts: records, tickets: records, handoffs: records, outbound: records,
  deadLetters: z.array(z.strictObject({
    id: z.string().max(160), kind: z.enum(['inbound_failure', 'workflow_error']), eventKey: z.string().max(160),
  })).max(2),
  duplicateReplays: z.int().min(0).max(100_000), signatureRejections: z.int().min(0).max(4),
}).refine(state => state.completed.length === 0 || state.lastPreset !== null);

export const harborlineAction = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('run_scenario'), preset: z.enum(presetIds) }),
  z.strictObject({ type: z.literal('replay_last') }),
  z.strictObject({ type: z.literal('reset') }),
]);

export async function runHarborline(state: State, action: Action): Promise<Transition<State>> {
  const { nextState, summary, trace, telemetry } = await runAction(state, action);
  const capacity = !harborlineState.safeParse(nextState).success;
  return {
    status: 200,
    result: {
      version: 1, state: capacity ? state : nextState,
      outcome: { code: capacity ? 'snapshot_limit' : summary.code,
        kind: capacity || summary.code === 'invalid_signature' ? 'blocked' : summary.code === 'dead_lettered' ? 'review' : 'ok' },
      trace: capacity ? [] : trace.map(({ nodeId, code, ...data }) => ({
        node: nodeId, event: code,
        status: code === 'backoff' ? 'retry' : code.endsWith('dead_letter') ? 'review' : code === 'invalid_signature' ? 'blocked' : 'ok',
        data: { ...data, nodeName: workflowGraphs[data.workflow].nodes.find(node => node.id === nodeId)!.name,
          result: data.httpStatus ? 'HTTP ' + data.httpStatus : data.waitMs ? data.waitMs + ' ms' : '' },
      })),
      ...(capacity ? {} : {
        telemetry: { ...telemetry, webhookStatuses: summary.webhookStatuses,
          payload: summary.preset ? presetPayload(summary.preset) : null },
      }),
    },
  };
}
