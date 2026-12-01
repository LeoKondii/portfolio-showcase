'use client';

import { copy, createState, presetIds, type Action, type PresetId, type State, type TraceCode } from '@/demos/harborline';
import type { StudioSpec } from '@/demos/types';
import { ProcessStudio, StudioTable } from './ProcessStudio';
import { WorkflowMap } from './WorkflowMap';
import { pair, useLocale } from './locale';

type Input = { preset: PresetId };
const en = copy.en;
const pt = copy['pt-BR'];
const spec: StudioSpec<Input, State> = {
  id: 'harborline', initialState: createState(),
  process: pair(en.process, pt.process),
  risk: pair(en.failureModes, pt.failureModes),
  limits: pair(en.scope, pt.scope),
  guidedLimit: pair('The map uses the three exported workflows. The simulation runs in TypeScript. Import and execution in n8n have yet to be verified.',
    'O mapa usa os três workflows exportados. A simulação roda em TypeScript. A importação e a execução no n8n ainda precisam ser verificadas.'),
  verification: pair('Select Handoff outage and follow the three workflows. Compare the inbound failure with the separately injected execution error.',
    'Selecione a indisponibilidade de handoff e acompanhe os três workflows. Compare a falha de entrada com o erro de execução injetado separadamente.'),
  presets: presetIds.map(preset => ({
    id: preset, label: pair(en.presets[preset].label, pt.presets[preset].label),
    inputs: { en: { preset }, 'pt-BR': { preset } },
  })),
  action: ({ preset }): Action => ({ type: 'run_scenario', preset }),
  nodes: [],
  events: Object.fromEntries((Object.keys(en.traces) as TraceCode[]).map(code => [code, pair(en.traces[code], pt.traces[code])])),
  outcomes: {
    ...Object.fromEntries((Object.keys(en.outcomes) as (keyof typeof en.outcomes)[]).map(code => [code, pair(en.outcomes[code], pt.outcomes[code])])),
    snapshot_limit: pair('Sandbox limit reached. Start a new scenario.', 'Limite do sandbox atingido. Inicie um novo cenário.'),
  },
  values: {},
};

export function HarborlineStudio() {
  const { language, text } = useLocale();
  const t = copy[language];
  return <ProcessStudio
    spec={spec}
    fields={({ preset }) => <p className="hint">{t.presets[preset].description}</p>}
    controls={({ state, dispatch }) => <button type="button" className="button" disabled={!state.completed.length}
      onClick={() => dispatch({ type: 'replay_last' } satisfies Action)}>{t.controls.replay}</button>}
    map={(trace, activeIndex, seekVersion, seek, pause) =>
      <WorkflowMap trace={trace} activeIndex={activeIndex} seekVersion={seekVersion} seek={seek} pause={pause} />}
    records={state => <>
      <dl className="studio-metrics">
        <div><dt>{text('CRM tickets', 'Chamados no CRM')}</dt><dd>{state.tickets.length}</dd></div>
        <div><dt>{text('Handoffs', 'Encaminhamentos')}</dt><dd>{state.handoffs.length}</dd></div>
        <div><dt>{text('Duplicate events blocked', 'Eventos duplicados bloqueados')}</dt><dd>{state.duplicateReplays}</dd></div>
      </dl>
      <div className="dead-letter-table"><StudioTable title={t.controls.deadLetters} headings={['ID', text('Event', 'Evento'), text('Origin', 'Origem')]}
        rows={state.deadLetters.map(item => [item.id, item.eventKey, item.kind === 'inbound_failure'
          ? text('Inbound failure', 'Falha de entrada') : text('Synthetic execution error', 'Erro de execução sintético')])} /></div>
    </>}
  />;
}
