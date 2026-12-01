'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RunResult, StudioSpec, TraceStep } from '@/demos/types';
import { useLocale } from './locale';

const emptyTrace: TraceStep[] = [];

type Exchange = {
  request: unknown;
  status: number;
  headers: Record<string, string>;
  response: unknown;
};

type StudioContext<State> = {
  state: State;
  busy: boolean;
  dispatch: (action: unknown) => void;
};

type Props<Input, State> = {
  spec: StudioSpec<Input, State>;
  fields: (input: Input, change: (patch: Partial<Input>) => void) => ReactNode;
  records: (state: State, context: StudioContext<State>) => ReactNode;
  controls?: (context: StudioContext<State>, input: Input) => ReactNode;
  map?: (trace: TraceStep[], activeIndex: number, seekVersion: number, seek: (index: number) => void, pause: () => void) => ReactNode;
  canReplay?: boolean;
};

export function ProcessStudio<Input, State>({ spec, fields, records, canReplay, controls, map }: Props<Input, State>) {
  const { language, text, label } = useLocale();
  const [preset, setPreset] = useState(0);
  const [patch, setPatch] = useState<Partial<Input>>({});
  const [state, setState] = useState(spec.initialState);
  const [result, setResult] = useState<RunResult<State>>();
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [technical, setTechnical] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [lastAction, setLastAction] = useState<unknown>();
  const activeRequest = useRef<AbortController | null>(null);
  const timeline = useRef<HTMLOListElement>(null);
  const input = { ...spec.presets[preset].inputs[language], ...patch };
  const endpoint = '/api/demos/' + spec.id;

  useEffect(() => () => {
    activeRequest.current?.abort();
  }, []);
  useEffect(() => {
    if (!playing || !result || activeIndex >= result.trace.length - 1) return;
    const timer = window.setTimeout(() => setActiveIndex(activeIndex + 1), 330);
    return () => window.clearTimeout(timer);
  }, [playing, activeIndex, result]);

  useEffect(() => {
    const list = timeline.current;
    const row = list?.children[activeIndex];
    if (!list || !row) return;
    const region = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < region.top) list.scrollTop -= region.top - item.top;
    if (item.bottom > region.bottom) list.scrollTop += item.bottom - region.bottom;
  }, [activeIndex, result]);

  async function run(replay = false, override?: unknown) {
    if (activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    setBusy(true);
    setPlaying(false);
    setActiveIndex(0);
    setError(false);
    setResult(undefined);
    setExchanges([]);
    const action = override ?? (replay ? lastAction : spec.action(input));
    const duplicatePreset = override === undefined && canReplay && !replay && spec.presets[preset].id === 'duplicate';
    let next = state;
    const log: Exchange[] = [];
    try {
      for (let attempt = 0; attempt < (duplicatePreset ? 2 : 1); attempt++) {
        const request = { version: 1, state: next, action };
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(request),
          signal: controller.signal,
        });
        const body = await response.json();
        if (controller.signal.aborted) return;
        log.push({ request, status: response.status, headers: Object.fromEntries(response.headers), response: body });
        setExchanges([...log]);
        if (body.version !== 1 || !Array.isArray(body.trace)) {
          setError(true);
          break;
        }
        const transition = body as RunResult<State>;
        next = transition.state;
        setState(next);
        setLastAction(action);
        setResult(duplicatePreset && attempt === 1 ? {
          ...transition,
          trace: [...(log[0].response as RunResult<State>).trace, ...transition.trace],
        } : transition);
        if (response.status >= 400) break;
      }
      const latest = log.at(-1)?.response as RunResult<State> | undefined;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const first = log.length === 2 ? (log[0].response as RunResult<State>).trace.length : 0;
      setActiveIndex(reduceMotion ? Math.max(0, first + (latest?.trace?.length ?? 1) - 1) : 0);
      setPlaying(!reduceMotion);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setBusy(false);
      }
    }
  }

  function reset() {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setState(spec.initialState);
    setResult(undefined);
    setExchanges([]);
    setLastAction(undefined);
    setBusy(false);
    setError(false);
    setPreset(0);
    setPatch({});
    setActiveIndex(0);
    setPlaying(false);
  }

  function seek(index: number) {
    setPlaying(false);
    setSeekVersion(version => version + 1);
    setActiveIndex(index);
  }

  const context = { state, busy, dispatch: (action: unknown) => { void run(false, action); } };
  const trace = result?.trace ?? emptyTrace;
  const visible = trace.slice(0, activeIndex + 1);
  const active = visible.at(-1);
  const valueLabel = (code: string) => spec.values[code] ? label(spec.values[code]) : code;

  return <>
    <section className="studio-explainer" aria-label={text('About the process', 'Sobre o processo')}>
      <div><h2>{text('What the process does', 'O que o processo faz')}</h2><p>{label(spec.process)}</p></div>
      <div><h2>{text('Where it can fail', 'Onde pode falhar')}</h2><p>{label(spec.risk)}</p></div>
    </section>
    <section className="studio" aria-labelledby="studio-title">
      <div className="studio-bar">
        <h2 id="studio-title">{text('Process studio', 'Estúdio de processo')}</h2>
        <div className="switch" role="group" aria-label={text('Studio view', 'Modo do estúdio')}>
          <button onClick={() => setTechnical(false)} aria-pressed={!technical}>{text('Guided mode', 'Modo guiado')}</button>
          <button onClick={() => setTechnical(true)} aria-pressed={technical}>{text('Technical inspector', 'Inspetor técnico')}</button>
        </div>
      </div>
      {spec.guidedLimit && <p className="hint studio-limit">{label(spec.guidedLimit)}</p>}
      <div className="workbench">
        <form onSubmit={(event) => { event.preventDefault(); void run(); }}>
          <h3>{text('Run a scenario', 'Executar um cenário')}</h3>
          <fieldset disabled={busy}>
            <label>{text('Scenario', 'Cenário')}
              <select value={preset} onChange={(event) => { setPreset(Number(event.target.value)); setPatch({}); }}>
                {spec.presets.map((item, index) => <option key={item.id} value={index}>{label(item.label)}</option>)}
              </select>
            </label>
            {fields(input, (updates) => setPatch((previous) => ({ ...previous, ...updates })))}
            <button className="button primary" type="submit">{busy ? text('Running…', 'Executando…') : text('Run scenario', 'Executar cenário')}</button>
            {controls?.(context, input)}
            {canReplay && <button className="button" type="button" disabled={!lastAction} onClick={() => void run(true)}>
              {text('Resend same webhook', 'Reenviar o mesmo webhook')}
            </button>}
          </fieldset>
          <button className="reset" type="button" onClick={reset}>{text('Reset sandbox', 'Reiniciar sandbox')}</button>
          <p className="hint">{spec.guidedLimit
            ? text('Progress lasts until you reset or leave the page.', 'O estado dura até você reiniciar ou sair da página.')
            : text('Use synthetic text only. Progress lasts until you reset or leave the page.', 'Use apenas texto sintético. O estado dura até você reiniciar ou sair da página.')}</p>
        </form>
        <div className="run-view">
          <h3>{text('Execution path', 'Caminho da execução')}</h3>
          {map && <a className="map-jump" href="#workflow-heading">{text('Go to the workflow map', 'Ir para o mapa dos workflows')}</a>}
          {spec.nodes.length > 0 && <ol className="nodes">
            {spec.nodes.map((node, index) => {
              const latest = trace.findLastIndex((step) => step.node === node.id);
              const visited = visible.some((step) => step.node === node.id);
              return <li key={node.id}>
                <button type="button" disabled={latest === -1}
                  data-visited={visited} data-active={active?.node === node.id}
                  aria-current={active?.node === node.id ? 'step' : undefined} onClick={() => seek(latest)}>
                  <span className="node-n" aria-hidden="true">{index + 1}</span>{label(node.label)}
                </button>
              </li>;
            })}
          </ol>}
          {error && <p className="outcome" data-kind="blocked" role="alert">{text('The request could not be completed. Check the input and run it again.', 'A solicitação falhou. Confira a entrada e execute novamente.')}</p>}
          {!result && !error && <p className="hint">{text('Run a scenario to see the steps and outcome here.', 'Execute um cenário para ver as etapas e o resultado aqui.')}</p>}
          {result && <>
            <p className="outcome" data-kind={result.outcome.kind} role="status" data-outcome={result.outcome.code}>
              {label(spec.outcomes[result.outcome.code])}
              {result.outcome.detail && <span>{valueLabel(result.outcome.detail)}</span>}
            </p>
            <ol ref={map ? timeline : undefined} className={'timeline' + (map ? ' timeline-scroll' : '')} aria-label={text('Ordered execution trace', 'Etapas em ordem de execução')}>
              {trace.map((step, index) => <li key={index} data-step={step.event} data-status={step.status}>
                <button onClick={() => seek(index)} aria-current={index === activeIndex ? 'step' : undefined}>
                  <span className="trace-number" aria-hidden="true">{index + 1}</span>
                  <span>{label(spec.events[step.event])}
                    {step.data?.nodeName && <small className="trace-node-name">{step.data.nodeName}</small>}
                  </span>
                  <small>{step.data?.attempt !== undefined && text('Attempt ', 'Tentativa ') + step.data.attempt}
                    {step.data?.result && valueLabel(String(step.data.result))}
                  </small>
                </button>
              </li>)}
            </ol>
          </>}
        </div>
      </div>
      {map?.(trace, activeIndex, seekVersion, seek, () => setPlaying(false))}
      {technical && <section className="inspector" aria-label={text('HTTP exchanges and evidence', 'Trocas HTTP e evidências')}>
        <h3>{text('HTTP exchanges and trace', 'Trocas HTTP e trace')}</h3>
        <p>{text('Requests and responses from this run. Protocol fields and JSON codes use their original names.', 'Requisições e respostas desta execução. Campos de protocolo e códigos JSON mantêm os nomes originais.')}</p>
        {exchanges.map((exchange, index) => <details key={index} open={index === exchanges.length - 1}>
          <summary><code>POST {endpoint}</code><span>HTTP {exchange.status}</span></summary>
          <div className="payloads">
            <div><h4>{text('Request', 'Requisição')}</h4><pre tabIndex={0}>{JSON.stringify({ headers: { 'content-type': 'application/json' }, body: exchange.request }, null, 2)}</pre></div>
            <div><h4>{text('Response', 'Resposta')}</h4><pre tabIndex={0}>{JSON.stringify({ headers: exchange.headers, body: exchange.response }, null, 2)}</pre></div>
          </div>
        </details>)}
        <p className="hint">{label(spec.limits)}</p>
        <details><summary>{text('Repeatable checks', 'Verificações reproduzíveis')}</summary>
          <p>{label(spec.verification)}</p>
          <p>{text('In the repository, run ', 'No repositório, execute ')}<code>npm test</code>{text(' for engine and HTTP route assertions in ', ' para verificar os motores e as rotas HTTP em ')}<code>tests/</code>.</p>
        </details>
      </section>}
    </section>
    <section className="records" aria-label={text('Sandbox records', 'Registros do sandbox')}>
      <h2>{text('Sandbox records', 'Registros do sandbox')}</h2>
      {records(state, context)}
    </section>
  </>;
}

export function StudioTable({ title, headings, rows }: {
  title: string; headings: string[]; rows: string[][];
}) {
  const { text } = useLocale();
  return <div className="record-card">
    <h3>{title} <span>{rows.length}</span></h3>
    {rows.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label={title}>
      <table aria-label={title}>
        <thead><tr>{headings.map((heading) => <th scope="col" key={heading}>{heading}</th>)}</tr></thead>
        <tbody>{rows.map((row, index) => <tr key={index}>
          {row.map((cell, column) => <td key={column}>{cell}</td>)}
        </tr>)}</tbody>
      </table>
    </div> : <p className="hint">{text('No records yet.', 'Ainda não há registros.')}</p>}
  </div>;
}
