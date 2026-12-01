import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import * as meridian from '../src/demos/meridian/index.ts';
import * as harborline from '../src/demos/harborline/index.ts';

const sourceFiles = {
  router: '01-whatsapp-inbound-crm-router.json',
  handoff: '02-human-handoff-escalation.json',
  errors: '03-global-error-handler.json',
};
const sourcePath = process.env.HARBORLINE_WORKFLOW_DIR;

test('Harborline graph retains unique IDs, edges, and non-overlapping positions', () => {
  const allIds = new Set();
  const allEdges = new Set();
  const sizes = { router: [80, 100], handoff: [45, 54], errors: [11, 12] };
  for (const [key, graph] of Object.entries(harborline.workflowGraphs)) {
    assert.deepEqual([graph.nodes.length, graph.edges.length], sizes[key]);
    const positions = new Set();
    const nodes = new Map();
    for (const node of graph.nodes) {
      const position = node.x + ':' + node.y;
      assert.ok(!allIds.has(node.id));
      assert.ok(!positions.has(position));
      assert.ok(node.layer >= 0 && node.x === node.layer * harborline.layout.columnGap);
      allIds.add(node.id);
      positions.add(position);
      nodes.set(node.id, node);
    }
    for (const edge of graph.edges) {
      assert.ok(!allEdges.has(edge.id));
      allEdges.add(edge.id);
      const from = nodes.get(edge.from);
      const to = nodes.get(edge.to);
      assert.ok(from && to);
      if (!edge.loopback) assert.ok(from.layer < to.layer, edge.id);
    }
  }
  for (const { from, to } of harborline.workflowLinks) {
    for (const ref of [from, to]) {
      assert.ok(harborline.workflowGraphs[ref.workflow].nodes.some(node => node.id === ref.nodeId));
    }
  }
});

if (sourcePath) {
  test('Harborline graph matches all three source exports, including branch ports', () => {
    for (const [key, file] of Object.entries(sourceFiles)) {
      const original = JSON.parse(readFileSync(resolve(sourcePath, file), 'utf8'));
      const graph = harborline.workflowGraphs[key];
      assert.equal(graph.id, original.id);
      assert.equal(graph.name, original.name);
      assert.deepEqual(graph.nodes.map(n => [n.id, n.name, n.type, n.sourcePosition.x, n.sourcePosition.y]),
        original.nodes.map(n => [n.id, n.name, n.type, ...n.position]));

      const ids = new Map(original.nodes.map(node => [node.name, node.id]));
      const expected = [];
      for (const [name, channels] of Object.entries(original.connections)) {
        for (const [channel, groups] of Object.entries(channels)) {
          for (const [output, branches] of groups.entries()) {
            for (const target of branches ?? []) {
              expected.push([ids.get(name), ids.get(target.node), channel, output, target.type, target.index]);
            }
          }
        }
      }
      assert.deepEqual(graph.edges.map(e => [e.from, e.to, e.channel, e.output, e.targetType, e.input]), expected);
    }
  });
}

function assertTranslations(en, pt, field = '') {
  assert.equal(typeof en, typeof pt, field);
  if (typeof en === 'string') {
    assert.ok(en.trim() && pt.trim(), field);
    return;
  }
  assert.deepEqual(Object.keys(en).sort(), Object.keys(pt).sort(), field);
  for (const key of Object.keys(en)) assertTranslations(en[key], pt[key], field + '.' + key);
}

test('Both demos have complete EN and PT-BR text for every exposed preset', () => {
  for (const module of [meridian, harborline]) {
    const { en, 'pt-BR': pt } = module.copy;
    assertTranslations(en, pt);
    assert.deepEqual(Object.keys(en.presets).sort(), [...module.presetIds].sort());
    for (const field of ['description', 'process', 'failureModes', 'walkthrough', 'scope']) {
      assert.notEqual(en[field], pt[field]);
    }
  }
});

test('Every demo source file is UTF-8 text without U+2014 or machine paths', () => {
  const root = new URL('../src/demos/', import.meta.url);
  const files = readdirSync(root, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
  for (const file of files) {
    const contents = readFileSync(resolve(file.parentPath, file.name));
    const value = new TextDecoder('utf-8', { fatal: true }).decode(contents);
    assert.equal(value.includes('\u2014'), false, file.name);
    assert.equal(/[a-z]:[\\/]Users[\\/]/i.test(value), false, file.name);
  }
});
