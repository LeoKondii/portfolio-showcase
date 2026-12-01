// Batch contract adapted from webhook-etl-worker-ts/src/events.ts.
export type HrEvent = {
  externalEventId: string;
  employeeId: string;
  kind: 'hire' | 'payroll';
  occurredAt: string;
  amountCents: number;
};

export const eventFields = ['externalEventId', 'employeeId', 'kind', 'occurredAt', 'amountCents'] as const;
export const maxEvents = 500;
export const maxBodyBytes = 256 * 1024;

export class InputError extends Error {}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);
}

export function normalizeEvent(value: unknown): HrEvent {
  if (!isRecord(value) || Object.keys(value).length !== eventFields.length ||
      !eventFields.every(field => Object.hasOwn(value, field))) {
    throw new InputError('Expected exactly the five event fields');
  }

  const { externalEventId, employeeId, kind, occurredAt, amountCents } = value;
  if (!validId(externalEventId) || !validId(employeeId) || (kind !== 'hire' && kind !== 'payroll')) {
    throw new InputError('Invalid event ID, employee ID or kind');
  }
  if (typeof occurredAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(occurredAt)) {
    throw new InputError('Expected UTC date-time with seconds and optional milliseconds');
  }
  const timestamp = new Date(occurredAt);
  const canonical = occurredAt.length === 20 ? occurredAt.replace('Z', '.000Z') : occurredAt;
  if (!Number.isFinite(timestamp.getTime()) || timestamp.toISOString() !== canonical) {
    throw new InputError('Invalid calendar date-time');
  }
  if (typeof amountCents !== 'number' || !Number.isSafeInteger(amountCents) || amountCents < 0 ||
      (kind === 'hire' && amountCents !== 0)) {
    throw new InputError('Expected nonnegative integer cents, or zero for hire events');
  }
  return { externalEventId, employeeId, kind, occurredAt: canonical, amountCents: amountCents || 0 };
}

function validateJsonNumber(key: string, value: unknown, context?: { source?: string }): unknown {
  if (key !== 'amountCents' || typeof value !== 'number') return value;
  const source = context?.source;
  if (!Number.isSafeInteger(value) || value < 0) return value;
  if (source === undefined) return NaN;

  // JSON.parse can round a fractional literal to an integer before the reviver sees its value.
  const [mantissa = '', exponent = '0'] = source.replace(/^-/, '').split(/[eE]/);
  const [whole = '', fraction = ''] = mantissa.split('.');
  const digits = whole + fraction;
  let lastSignificant = digits.length - 1;
  while (lastSignificant >= 0 && digits[lastSignificant] === '0') lastSignificant--;
  const trailingZeroes = digits.length - 1 - lastSignificant;
  if (lastSignificant >= 0 && Number(exponent) + trailingZeroes < fraction.length) {
    return NaN;
  }
  return value;
}

function rejectDuplicateKeys(raw: string): void {
  // Syntax has already been validated. Skip whole strings so punctuation inside them stays opaque.
  const tokens = /"(?:[^"\\]|\\.)*"|[{}\[\]]/gs;
  const colon = /\s*:/y;
  const scopes: (Set<string> | null)[] = [];
  for (const match of raw.matchAll(tokens)) {
    const token = match[0];
    if (token === '{') {
      scopes.push(new Set());
    } else if (token === '[') {
      scopes.push(null);
    } else if (token === '}' || token === ']') {
      scopes.pop();
    } else {
      const keys = scopes.at(-1);
      colon.lastIndex = match.index + token.length;
      if (!keys || !colon.test(raw)) continue;
      const key = JSON.parse(token) as string;
      if (keys.has(key)) throw new InputError('Duplicate JSON property');
      keys.add(key);
    }
  }
}

export function parseBatch(raw: string, mediaType: 'application/json' | 'text/csv'): HrEvent[] {
  let rows: unknown[];
  if (mediaType === 'text/csv') {
    const lines = raw.replace(/\r?\n$/, '').split(/\r?\n/);
    if (lines.shift() !== eventFields.join(',')) throw new InputError('Invalid CSV header');
    rows = lines.map((line, index) => {
      const cells = line.split(',');
      const [externalEventId, employeeId, kind, occurredAt, cents] = cells;
      if (cells.length !== eventFields.length || cents === undefined || !/^\d{1,16}$/.test(cents)) {
        throw new InputError('Invalid CSV row ' + (index + 1));
      }
      return { externalEventId, employeeId, kind, occurredAt, amountCents: Number(cents) };
    });
  } else {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw, validateJsonNumber);
    } catch {
      throw new InputError('Malformed JSON');
    }
    rejectDuplicateKeys(raw);
    if (!isRecord(parsed) || Object.keys(parsed).length !== 1 || !Array.isArray(parsed.events)) {
      throw new InputError('Expected an object with an events array');
    }
    rows = parsed.events;
  }
  if (rows.length < 1 || rows.length > maxEvents) throw new InputError('Expected 1 to 500 events');
  return rows.map((row, index) => {
    try {
      return normalizeEvent(row);
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      throw new InputError('Event ' + (index + 1) + ': ' + error.message);
    }
  });
}
