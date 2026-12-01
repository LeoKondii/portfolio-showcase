export type Language = 'en' | 'pt-BR';
export type Localized = Record<Language, string>;

export type TraceStep = {
  node: string;
  event: string;
  status: 'ok' | 'retry' | 'blocked' | 'review';
  data?: Record<string, string | number | boolean>;
};

export type Outcome = {
  code: string;
  kind: 'ok' | 'review' | 'blocked';
  detail?: string;
};

export type RunResult<State> = {
  version: 1;
  state: State;
  outcome: Outcome;
  trace: TraceStep[];
  telemetry?: Record<string, unknown>;
};

export type Transition<State> = {
  status: number;
  result: RunResult<State>;
};

export type DemoId = 'northstar' | 'ledgerflow' | 'meridian' | 'harborline';

export type Project = {
  id: DemoId;
  name: string;
  area: Localized;
  summary: Localized;
  pipeline: Localized;
  studio: boolean;
};

export type StudioSpec<Input, State> = {
  id: DemoId;
  process: Localized;
  risk: Localized;
  limits: Localized;
  guidedLimit?: Localized;
  verification: Localized;
  nodes: { id: string; label: Localized }[];
  events: Record<string, Localized>;
  outcomes: Record<string, Localized>;
  values: Record<string, Localized>;
  presets: { id: string; label: Localized; inputs: Record<Language, Input> }[];
  initialState: State;
  action: (input: Input) => unknown;
};
