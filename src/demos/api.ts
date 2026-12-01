import { z } from 'zod';
import type { Transition } from './types';

const MAX_BYTES = 256 * 1024;
export const MAX_RUNS = 32;

export const textField = (max: number) => z.string().min(1).max(max).refine(
  (value) => value.trim().length > 0 && value.isWellFormed() &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value),
);

export function demoRoute<State, Action>(
  state: z.ZodType<State>,
  action: z.ZodType<Action>,
  transition: (state: State, action: Action) => Transition<State> | Promise<Transition<State>>,
) {
  const schema = z.strictObject({ version: z.literal(1), state, action });
  function json(body: unknown, status: number) {
    return Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
  }

  return async (request: Request) => {
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({ error: 'content_type' }, 415);
    }

    const reader = request.body?.getReader();
    if (!reader) return json({ error: 'invalid_json' }, 400);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    let size = 0;
    let body = '';
    let input: unknown;
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > MAX_BYTES) {
          await reader.cancel().catch(() => {});
          return json({ error: 'limit_bytes' }, 413);
        }
        body += decoder.decode(value, { stream: true });
      }
      input = JSON.parse(body + decoder.decode()) as unknown;
    } catch {
      await reader.cancel().catch(() => {});
      return json({ error: 'invalid_json' }, 400);
    } finally {
      reader.releaseLock();
    }

    const parsed = schema.safeParse(input);
    if (!parsed.success) return json({ error: 'invalid_input' }, 422);
    const { result, status } = await transition(parsed.data.state, parsed.data.action);
    return json(result, status);
  };
}
