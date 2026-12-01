'use client';

import { useEffect, useRef, useState } from 'react';
import { copy } from '@/demos/harborline/copy';
import { workflowGraphs, workflowLinks, type WorkflowKey, type NodeRef } from '@/demos/harborline/workflowGraphs';
import type { TraceStep } from '@/demos/types';
import { pair, useLocale } from './locale';

const responsibilities = {
  code: pair('Runs the workflow code for the operation named above.', 'Executa o código do workflow para a operação indicada acima.'),
  if: pair('Tests this condition and routes to its true or false output.', 'Testa esta condição e segue pela saída verdadeira ou falsa.'),
  webhook: pair('Starts the workflow when the HTTP request arrives.', 'Inicia o workflow ao receber a requisição HTTP.'),
  respondToWebhook: pair('Returns the selected status and body to the webhook caller.', 'Devolve o status e o corpo escolhidos ao emissor do webhook.'),
  splitInBatches: pair('Iterates through the message items before returning the batch result.', 'Percorre as mensagens antes de devolver o resultado do lote.'),
  httpRequest: pair('Calls the dependency for the operation named above and returns its response.', 'Chama a dependência da operação indicada acima e devolve sua resposta.'),
  wait: pair('Delays the next attempt according to the retry branch.', 'Aguarda antes da nova tentativa no ramo de retry.'),
  stopAndError: pair('Ends the execution with an error.', 'Encerra a execução com erro.'),
  executeWorkflow: pair('Calls the handoff workflow and uses its result in the Router.', 'Chama o workflow de encaminhamento e usa o resultado no Router.'),
  executeWorkflowTrigger: pair('Receives the input from the parent workflow.', 'Recebe os dados do workflow que fez a chamada.'),
  errorTrigger: pair('Receives an execution error. The outage demo supplies a separate synthetic error event.', 'Recebe um erro de execução. No cenário de indisponibilidade, a demo injeta um evento sintético separado.'),
};
const nodeResponsibilities: Record<string, ReturnType<typeof pair>> = {
  'Verify Raw Signature and Read Batch': pair('Verifies the HMAC against the original bytes, then reads and validates the incoming batch.', 'Confere o HMAC dos bytes originais e depois lê e valida o lote recebido.'),
  'Claim Event Attempt 1': pair('Tries to reserve this message before any CRM write. A previously completed claim lets the Router skip repeat work.', 'Tenta reservar a mensagem antes de gravar no CRM. Uma reserva já concluída permite ao Router pular trabalho repetido.'),
  'Call Human Handoff': pair('Sends the case context to the Handoff Recorder and waits for the result.', 'Envia o contexto do caso ao Handoff Recorder e aguarda o resultado.'),
  'Build Safe Error Record': pair('Builds the error record from the failed execution for storage and alerting.', 'Estrutura o registro de erro da execução para armazenamento e alerta.'),
  'Acknowledge Batch': pair('Returns the consolidated intake status after the message loop.', 'Devolve o status consolidado da entrada após percorrer as mensagens.'),
};
const workflowKeys = Object.keys(workflowGraphs) as WorkflowKey[];
const nodeWidth = 222;
const nodeHeight = 68;
const left = 24;
const top = 72;

export function WorkflowMap({ trace, activeIndex, seekVersion, seek, pause }: {
  trace: TraceStep[]; activeIndex: number; seekVersion: number; seek: (index: number) => void; pause: () => void;
}) {
  const { language, text, label } = useLocale();
  const t = copy[language];
  const [selection, setSelection] = useState<{ trace: TraceStep[]; index: number; version: number; ref: NodeRef }>();
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const step = trace[activeIndex];
  const manual = selection?.trace === trace && selection.index === activeIndex && selection.version === seekVersion ? selection.ref : null;
  const workflow = manual?.workflow ?? (step?.data?.workflow as WorkflowKey | undefined) ?? 'router';
  const graph = workflowGraphs[workflow];
  const node = graph.nodes.find(item => item.id === (manual?.nodeId ?? step?.node)) ?? graph.nodes[0];
  const nodes = new Map(graph.nodes.map(item => [item.id, item]));
  const visited = new Set<string>();
  const traversed = new Set<string>();
  let previous: TraceStep | undefined;
  for (const item of trace.slice(0, activeIndex + 1)) {
    if (item.data?.workflow === workflow) {
      visited.add(item.node);
      if (previous?.data?.workflow === workflow && previous.node !== item.node) traversed.add(previous.node + '/' + item.node);
    }
    previous = item;
  }

  useEffect(() => {
    const view = viewport.current;
    if (!view) return;
    view.scrollTo({
      left: (node.x + left + nodeWidth / 2) * zoom - view.clientWidth / 2,
      top: (node.y + top + nodeHeight / 2) * zoom - view.clientHeight / 2,
    });
  }, [node, zoom]);

  function select(workflow: WorkflowKey, nodeId = workflowGraphs[workflow].nodes[0].id) {
    pause();
    setSelection({ trace, index: activeIndex, version: seekVersion, ref: { workflow, nodeId } });
  }

  const width = Math.max(...graph.nodes.map(item => item.x)) + nodeWidth + left * 2;
  const height = Math.max(...graph.nodes.map(item => item.y)) + top + nodeHeight + 24;
  const type = node.type.split('.').at(-1) as keyof typeof responsibilities;
  const description = nodeResponsibilities[node.name] ?? responsibilities[type];
  const outgoing = graph.edges.filter(edge => edge.from === node.id);
  const crossWorkflow = workflowLinks.filter(link => link.from.workflow === workflow && link.from.nodeId === node.id);
  return <section className="workflow-map" aria-labelledby="workflow-heading" data-workflow={workflow}>
    <div className="workflow-heading">
      <h3 id="workflow-heading">{t.controls.graph} · n8n</h3>
      <div className="switch workflow-tabs" role="group" aria-label={text('Workflows', 'Workflows')}>
        {workflowKeys.map(key => <button key={key} type="button" data-workflow-tab={key}
          aria-pressed={key === workflow} onClick={() => select(key)}>{t.workflows[key]}</button>)}
      </div>
    </div>
    <p className="hint">{text('Select a trace step to jump to its node. Scroll the map to explore branches, or jump directly to a node.',
      'Selecione uma etapa do trace para ir ao nó. Role o mapa para explorar os ramos ou vá direto ao nó.')}</p>
    {trace.length > 0 && <div className="workflow-navigation">
      <button type="button" className="button" disabled={activeIndex === 0}
        onClick={() => seek(activeIndex - 1)}>{text('Previous step', 'Etapa anterior')}</button>
      <button type="button" className="button" disabled={activeIndex >= trace.length - 1}
        onClick={() => seek(activeIndex + 1)}>{text('Next step', 'Próxima etapa')}</button>
      <span className="hint">{text('Step', 'Etapa')} {activeIndex + 1}/{trace.length} · {step?.data?.nodeName}</span>
    </div>}
    <div className="workflow-tools">
      <label>{text('Jump to node', 'Ir para o nó')}
        <select value={node.id} onChange={event => select(workflow, event.target.value)}>
          {graph.nodes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>
      <div className="switch" role="group" aria-label={text('Map zoom', 'Zoom do mapa')}>
        {[0.5, 0.75, 1].map(value => <button key={value} type="button" aria-pressed={zoom === value}
          onClick={() => setZoom(value)}>{value * 100}%</button>)}
      </div>
    </div>
    <div className="workflow-details" data-selected-node={node.id}>
      <strong>{node.name}</strong>
      <p>{description ? label(description) : node.type}</p>
      <p className="hint">{text('Outputs', 'Saídas')}: {outgoing.length
        ? outgoing.map(edge => nodes.get(edge.to)?.name).join(', ') : text('End of branch', 'Fim do ramo')}</p>
      {crossWorkflow.length > 0 && <div className="workflow-navigation">
        {crossWorkflow.map(link => <button key={link.kind} type="button" className="button"
          onClick={() => select(link.to.workflow, link.to.nodeId)}>
          {link.kind === 'synthetic_error_event' ? text('Separate simulated error', 'Erro simulado separado') : t.workflows[link.to.workflow]} ↗
        </button>)}
      </div>}
    </div>
    <div ref={viewport} className="workflow-viewport" tabIndex={0} role="region" aria-label={t.workflows[workflow]}>
      <div className="workflow-boundary" style={{ width: width * zoom, height: height * zoom }}>
        <div className="workflow-canvas" style={{ width, height, transform: 'scale(' + zoom + ')' }}>
          <svg className="workflow-edges" width={width} height={height} aria-hidden="true">
            <defs><marker id="workflow-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto" markerUnits="strokeWidth">
              <path d="M0 0 L6 3 L0 6 Z" fill="context-stroke" />
            </marker></defs>
            {graph.edges.map(edge => {
              const from = nodes.get(edge.from)!;
              const to = nodes.get(edge.to)!;
              const x = from.x + nodeWidth + left;
              const y = from.y + top + nodeHeight / 2;
              const tx = to.x + left;
              const ty = to.y + top + nodeHeight / 2;
              const lane = 12 + edge.output * 8;
              const d = edge.loopback ? `M${x} ${y} H${x + 15} V${lane} H${tx - 16} V${ty} H${tx}`
                : `M${x} ${y} C${x + 34} ${y} ${tx - 34} ${ty} ${tx} ${ty}`;
              return <path key={edge.id} d={d} markerEnd="url(#workflow-arrow)" data-loopback={edge.loopback}
                data-visited={traversed.has(edge.from + '/' + edge.to)} />;
            })}
          </svg>
          {graph.nodes.map(item => <button key={item.id} type="button" className="workflow-node"
            style={{ left: item.x + left, top: item.y + top, width: nodeWidth, height: nodeHeight }}
            data-node={item.id} data-visited={visited.has(item.id)} data-active={step?.node === item.id}
            aria-pressed={node.id === item.id} onClick={() => select(workflow, item.id)}>{item.name}</button>)}
        </div>
      </div>
    </div>
  </section>;
}
