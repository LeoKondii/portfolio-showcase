'use client';

import { copy, createState, presetIds, type Action, type PresetId, type State, type TraceCode } from '@/demos/meridian';
import type { StudioSpec } from '@/demos/types';
import { ProcessStudio, StudioTable } from './ProcessStudio';
import { pair, useLocale } from './locale';

type Input = { preset: PresetId };
const pt = copy['pt-BR'];
const en = copy.en;
const wording = {
  ...Object.fromEntries((Object.keys(en.traces) as TraceCode[]).map(code => [code, pair(en.traces[code], pt.traces[code])])),
  snapshot_limit: pair('Sandbox limit reached. Start a new batch.', 'Limite do sandbox atingido. Inicie um novo lote.'),
};
const spec: StudioSpec<Input, State> = {
  id: 'meridian', initialState: createState(),
  process: pair(en.process, pt.process),
  risk: pair(en.failureModes, pt.failureModes),
  limits: pair(en.scope, pt.scope),
  guidedLimit: pair('The queue, clock and partner ledger are simulated in your browser session. The original project persists jobs in SQLite.',
    'A fila, o relógio e o ledger do parceiro são simulados na sessão do navegador. O projeto original persiste os jobs em SQLite.'),
  verification: pair('Compare the delivery key before requeueing and after the partner writes. Recover a lost acknowledgment and count the ledger effects for that key.',
    'Compare a chave de entrega antes de reenfileirar e após a gravação no parceiro. Recupere uma confirmação perdida e conte os efeitos dessa chave no ledger.'),
  presets: presetIds.map(preset => ({
    id: preset, label: pair(en.presets[preset].label, pt.presets[preset].label),
    inputs: { en: { preset }, 'pt-BR': { preset } },
  })),
  action: ({ preset }): Action => ({ type: 'load_preset', preset }),
  nodes: [
    { id: 'intake', label: pair('Intake', 'Entrada') },
    { id: 'worker', label: pair('Worker', 'Worker') },
    { id: 'partner', label: pair('Payroll partner', 'Parceiro de folha') },
    { id: 'dlq', label: pair('Dead-letter queue', 'Fila de falhas') },
  ],
  events: wording, outcomes: wording, values: {},
};

export function MeridianStudio() {
  const { language, text } = useLocale();
  const t = copy[language];
  const time = (ms: number | null) => ms === null ? '·' : new Date(ms).toISOString().slice(11, 23) + ' UTC';

  return <ProcessStudio
    spec={spec}
    fields={({ preset }) => <p className="hint">{t.presets[preset].description}</p>}
    controls={({ state, dispatch }) => {
      const pending = state.jobs.some(job => job.status === 'queued' || job.status === 'leased' || job.status === 'retry_scheduled');
      const activeLease = state.jobs.find(job => job.status === 'leased' && job.leaseUntil! > state.now);
      const canLoseAck = activeLease && (!activeLease.replies.length ||
        state.ledger.some(effect => effect.deliveryKey === activeLease.deliveryKey));
      return <>
        <button type="button" className="button" disabled={!pending}
          onClick={() => dispatch({ type: 'process_next_step' } satisfies Action)}>{t.controls.step}</button>
        <button type="button" className="button" disabled={!canLoseAck}
          onClick={() => dispatch({ type: 'process_next_step', loseAck: true } satisfies Action)}>{t.controls.loseAck}</button>
        <p className="hint">{text('Start the clean batch and claim a job to try losing the acknowledgment after the partner writes.',
          'Execute o lote limpo e reserve um job para simular a perda de confirmação após a gravação no parceiro.')}</p>
      </>;
    }}
    records={(state, { busy, dispatch }) => {
      const dead = state.jobs.filter(job => job.status === 'dead_letter');
      const metrics = [
        [text('Simulation clock', 'Relógio simulado'), time(state.now)],
        [text('Active leases', 'Reservas ativas'), state.jobs.filter(job => job.status === 'leased' && job.leaseUntil! > state.now).length],
        [text('Scheduled retries', 'Novas tentativas agendadas'), state.jobs.filter(job => job.status === 'retry_scheduled').length],
        [text('Delivery attempts', 'Tentativas de entrega'), state.jobs.reduce((total, job) => total + job.attempts, 0)],
        [text('Duplicate deliveries', 'Envios repetidos'), state.duplicateDeliveries],
        [text('Duplicate partner effects', 'Efeitos duplicados no parceiro'), state.ledger.length - new Set(state.ledger.map(effect => effect.deliveryKey)).size],
      ];
      return <>
        <dl className="studio-metrics">{metrics.map(([name, value], index) =>
          <div key={name}><dt>{name}</dt><dd data-metric={index}>{value}</dd></div>)}</dl>
        <div className="record-stack">
          {state.jobs.length > 0 && <p className="hint table-hint">{text('Swipe or scroll the tables to see the remaining columns.', 'Deslize ou role as tabelas para ver as outras colunas.')}</p>}
          <div className="meridian-table queue-table"><StudioTable title={text('Durable queue', 'Fila durável')}
            headings={[text('Job', 'Job'), text('Event', 'Evento'), text('State', 'Estado'), text('Attempts', 'Tentativas'),
              text('Due time', 'Hora elegível'), text('Lease expires', 'Fim da reserva'), 'HTTP', text('Delivery key', 'Chave de entrega')]}
            rows={state.jobs.map(job => [job.id, job.event.externalEventId, t.statuses[job.status], String(job.attempts),
              job.status === 'queued' || job.status === 'retry_scheduled' ? time(job.dueAt) : '·',
              time(job.leaseUntil), String(job.lastStatus ?? '·'), job.deliveryKey])} /></div>
          <section className="record-card" aria-labelledby="dlq-heading">
            <h3 id="dlq-heading">{text('Dead-letter queue (DLQ)', 'Fila de falhas (DLQ)')} <span>{dead.length}</span></h3>
            {dead.length === 0 && <p className="hint">{text('No rejected jobs.', 'Nenhum job rejeitado.')}</p>}
            {dead.map(job => <div className="dlq-job" key={job.id} data-job={job.id}>
              <p><strong>{job.id}</strong> · {job.event.externalEventId} · HTTP {job.lastStatus}</p>
              <code>{job.deliveryKey}</code>
              <button type="button" className="button" disabled={busy}
                onClick={() => dispatch({ type: 'requeue_dead_letter', jobId: job.id } satisfies Action)}>{t.controls.requeue}</button>
            </div>)}
          </section>
          <div className="meridian-table partner-table"><StudioTable title={text('Partner ledger', 'Ledger do parceiro')}
            headings={[text('Event', 'Evento'), text('Committed at', 'Hora da gravação'), text('Delivery key', 'Chave de entrega')]}
            rows={state.ledger.map(effect => [effect.externalEventId, time(effect.at), effect.deliveryKey])} /></div>
        </div>
      </>;
    }}
  />;
}
