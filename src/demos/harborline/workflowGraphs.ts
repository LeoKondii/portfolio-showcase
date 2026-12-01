import { workflowData } from './workflowData.ts';

export type WorkflowKey = keyof typeof workflowData;
export type GraphNode = {
  id: string;
  name: string;
  type: string;
  sourcePosition: { x: number; y: number };
  layer: number;
  x: number;
  y: number;
};
export type GraphEdge = {
  id: string;
  from: string;
  to: string;
  channel: string;
  output: number;
  targetType: string;
  input: number;
  loopback: boolean;
};
export type WorkflowGraph = { id: string; name: string; nodes: GraphNode[]; edges: GraphEdge[] };
export type NodeRef = { workflow: WorkflowKey; nodeId: string };
export const layout = { columnGap: 280, rowGap: 115 };

function buildGraph(data: (typeof workflowData)[WorkflowKey]): WorkflowGraph {
  const edges: GraphEdge[] = data.edges.map(([from, to, channel, output, targetType, input], index) => ({
    id: data.id + ':' + index, from, to, channel, output, targetType, input, loopback: false,
  }));
  const visited = new Set<string>();
  const active = new Set<string>();
  const order: string[] = [];
  const outgoing = new Map<string, GraphEdge[]>();
  for (const edge of edges) {
    const list = outgoing.get(edge.from) ?? [];
    list.push(edge);
    outgoing.set(edge.from, list);
  }

  // Keep cycles in the graph, but omit their back edges from the left-to-right layout.
  function visit(id: string): void {
    if (visited.has(id)) return;
    visited.add(id);
    active.add(id);
    for (const edge of outgoing.get(id) ?? []) {
      edge.loopback = active.has(edge.to);
      if (!edge.loopback) visit(edge.to);
    }
    active.delete(id);
    order.push(id);
  }

  const incoming = new Set(edges.map(edge => edge.to));
  for (const [id] of data.nodes) {
    if (!incoming.has(id)) visit(id);
  }
  for (const [id] of data.nodes) visit(id);

  const layers = new Map<string, number>();
  for (const id of order.reverse()) {
    for (const edge of outgoing.get(id) ?? []) {
      if (!edge.loopback) {
        layers.set(edge.to, Math.max(layers.get(edge.to) ?? 0, (layers.get(id) ?? 0) + 1));
      }
    }
  }

  const rows = new Map<number, number>();
  const nodes = data.nodes.map(([id, name, type, x, y]) => {
    const layer = layers.get(id) ?? 0;
    const row = rows.get(layer) ?? 0;
    rows.set(layer, row + 1);
    return { id, name, type, sourcePosition: { x, y }, layer, x: layer * layout.columnGap, y: row * layout.rowGap };
  });
  return { id: data.id, name: data.name, nodes, edges };
}

export const workflowGraphs: Record<WorkflowKey, WorkflowGraph> = {
  router: buildGraph(workflowData.router),
  handoff: buildGraph(workflowData.handoff),
  errors: buildGraph(workflowData.errors),
};

export function nodeRef(workflow: WorkflowKey, name: string): NodeRef {
  const node = workflowGraphs[workflow].nodes.find(item => item.name === name);
  if (!node) throw new Error('Unknown node in ' + workflow + ': ' + name);
  return { workflow, nodeId: node.id };
}

// These are UI navigation links. The connections exported by n8n are in each graph's edges.
export const workflowLinks = [
  { kind: 'call', from: nodeRef('router', 'Call Human Handoff'), to: nodeRef('handoff', 'Receive Handoff') },
  { kind: 'return', from: nodeRef('handoff', 'Return Accepted Handoff'), to: nodeRef('router', 'Handoff Accepted') },
  { kind: 'error_return', from: nodeRef('handoff', 'Check Handoff Record'), to: nodeRef('router', 'Handoff Accepted') },
  { kind: 'synthetic_error_event', from: nodeRef('router', 'Acknowledge Batch'), to: nodeRef('errors', 'On Workflow Error') },
] as const;
