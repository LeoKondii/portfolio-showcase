import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const baseURL = process.env.BASE_URL ?? 'http://127.0.0.1:3000';
const chrome = process.env.CHROME_PATH ?? [
  process.env.PROGRAMFILES + '/Google/Chrome/Application/chrome.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find(existsSync);
assert(chrome, 'Set CHROME_PATH to an installed Chrome binary.');

const output = process.env.SCREENSHOT_DIR ?? 'test-output';
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, headless: true });
const forbidden = String.fromCodePoint(0x2014);
const words = {
  en: {
    run: 'Run scenario', inspect: 'Technical inspector', resend: 'Resend same webhook', reset: 'Reset sandbox',
    scenario: 'Scenario', message: 'Service message', body: 'Ticket body', tickets: 'CRM tickets',
    queue: 'Human handoff queue', review: 'Human review queue', audit: 'Audit log', open: 'Open',
  },
  'pt-BR': {
    run: 'Executar cenário', inspect: 'Inspetor técnico', resend: 'Reenviar o mesmo webhook', reset: 'Reiniciar sandbox',
    scenario: 'Cenário', message: 'Mensagem de serviço', body: 'Descrição do chamado', tickets: 'Chamados no CRM',
    queue: 'Fila de encaminhamento humano', review: 'Fila de revisão humana', audit: 'Registro de auditoria', open: 'Em aberto',
  },
};

async function verifyPage(page, language) {
  await page.locator('html[lang="' + language + '"]').waitFor();
  const fit = await page.evaluate(() => ({
    width: document.documentElement.clientWidth,
    scroll: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert(fit.scroll <= fit.width && fit.body <= fit.width, JSON.stringify(fit));
  assert(!(await page.locator('body').innerText()).includes(forbidden));
}

try {
  for (const width of [1440, 390]) {
    for (const language of ['en', 'pt-BR']) {
      const t = words[language];
      const context = await browser.newContext({ baseURL, viewport: { width, height: 920 }, reducedMotion: width === 390 ? 'reduce' : 'no-preference' });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });

      async function choose(index) {
        await page.getByRole('combobox', { name: t.scenario, exact: true }).selectOption({ index });
      }
      async function execute(outcome, status, button = t.run) {
        const pending = page.waitForResponse(async (response) => response.url().includes('/api/demos/') && response.request().method() === 'POST' && response.status() === status && (await response.json()).outcome?.code === outcome);
        await page.getByRole('button', { name: button, exact: true }).click();
        const response = await pending;
        const result = await response.json();
        assert.equal(result.outcome.code, outcome);
        await page.locator('[data-outcome="' + outcome + '"]').waitFor();
        await verifyPage(page, language);
        return result;
      }
      async function countRows(name, expected) {
        const table = page.getByRole('table', { name, exact: true });
        if (expected) await table.waitFor();
        assert.equal(await table.locator('tbody tr').count(), expected);
      }

      await page.goto('/');
      await page.locator('html[lang="en"]').waitFor();
      await page.getByRole('button', { name: language === 'en' ? 'EN' : 'PT-BR', exact: true }).click();
      await verifyPage(page, language);
      await page.reload();
      await verifyPage(page, language);
      assert.equal(await page.locator('.project-card').count(), 4);
      await page.screenshot({ path: output + '/home-' + width + '-' + language + '.png', fullPage: true });
      await page.getByRole('navigation').locator('a[href="/architecture"]').click();
      await page.getByRole('heading', { name: language === 'en' ? 'Architecture and process comparison' : 'Arquitetura e comparação de processos' }).waitFor();
      assert.equal(await page.locator('.architecture-grid article').count(), 4);
      await verifyPage(page, language);
      await page.screenshot({ path: output + '/architecture-' + width + '-' + language + '.png', fullPage: true });
      await page.locator('.back').click();

      await page.locator('.project-card a[href="/projects/northstar"]').click();
      await page.getByLabel(t.message).fill(language === 'en' ? 'Could I request a repair quote next week?' : 'Posso pedir um orçamento de conserto?');
      const routine = await execute('ticket_created', 200);
      assert.equal(routine.state.deliveries[0].intent, 'quote');
      await page.locator('.nodes button').first().click();
      assert.equal(await page.locator('.nodes button').first().getAttribute('aria-current'), 'step');
      await countRows(t.tickets, 1);
      const replay = await execute('replay', 200, t.resend);
      assert.equal(replay.state.deliveries[0].messageId, routine.state.deliveries[0].messageId);
      assert.equal(replay.telemetry.crm.calls.length, 0);
      await countRows(t.tickets, 1);

      await choose(1);
      const duplicate = await execute('replay', 200);
      assert.equal(duplicate.state.deliveries.length, 2);
      await countRows(t.tickets, 2);
      await choose(2);
      const retry = await execute('ticket_created', 200);
      assert.deepEqual(retry.telemetry.crm.calls.map((call) => call.status), [503, 200, 503, 201]);
      await choose(3);
      const outage = await execute('crm_handoff', 202);
      assert.equal(outage.telemetry.crm.calls.length, 3);
      await countRows(t.queue, 1);
      await choose(4);
      const urgent = await execute('urgent_handoff', 202);
      assert.equal(urgent.telemetry.crm.calls.length, 0);
      await countRows(t.queue, 2);
      await page.getByRole('button', { name: t.inspect }).click();
      // Check the intentional 401 through HTTP so it does not count as a page resource error.
      const rejected = await context.request.post('/api/demos/northstar', { data: {
        version: 1, state: { deliveries: [] },
        action: { type: 'deliver', messageId: 'negative-hmac', text: 'Please fix my heater.', signature: 'tampered', crm: 'ok' },
      } });
      assert.equal(rejected.status(), 401);
      assert.equal((await rejected.json()).telemetry.webhook.verified, false);
      assert.match(await page.locator('.inspector pre').last().textContent(), /x-webhook-signature/);
      await verifyPage(page, language);
      await page.getByRole('button', { name: language === 'en' ? 'Guided mode' : 'Modo guiado' }).click();
      await page.screenshot({ path: output + '/northstar-' + width + '-' + language + '.png', fullPage: true });
      await page.getByRole('button', { name: t.reset }).click();
      await countRows(t.tickets, 0);
      await countRows(t.queue, 0);
      assert(await page.getByRole('button', { name: t.resend }).isDisabled());

      await page.locator('.back').click();
      await page.locator('.project-card a[href="/projects/ledgerflow"]').click();
      await page.getByLabel(t.body).fill(language === 'en' ? 'What is the status of invoice INV-1002?' : 'Qual é o status da fatura INV-1002?');
      const lookup = await execute('routed', 200);
      assert.deepEqual(lookup.trace.filter((step) => step.data?.tool).map((step) => step.event), ['check_account_status', 'lookup_invoice']);
      assert.equal(lookup.outcome.detail, 'open');
      assert.match(await page.getByRole('table', { name: t.audit }).innerText(), new RegExp('INV-1002 / ' + t.open));
      await choose(1);
      const chargeback = await execute('mandatory_review', 202);
      assert(!chargeback.trace.some((step) => step.data?.tool));
      await choose(2);
      const scope = await execute('scope_violation', 202);
      assert.equal(scope.trace.find((step) => step.event === 'scope_violation').data.account, 'A-202');
      await choose(3);
      await execute('tool_failure', 202);
      await choose(4);
      await execute('low_confidence', 202);
      await countRows(t.audit, 5);
      await countRows(t.review, 4);
      await page.getByRole('button', { name: t.inspect }).click();
      assert.match(await page.locator('.inspector pre').last().textContent(), /low_confidence/);
      await verifyPage(page, language);
      await page.getByRole('button', { name: language === 'en' ? 'Guided mode' : 'Modo guiado' }).click();
      await page.screenshot({ path: output + '/ledgerflow-' + width + '-' + language + '.png', fullPage: true });
      await page.getByRole('button', { name: t.reset }).click();
      await countRows(t.audit, 0);
      await countRows(t.review, 0);
      const en = language === 'en';
      const worker = en ? 'Process next worker step' : 'Processar próximo passo do worker';
      const requeue = en ? 'Requeue dead-letter job with the same delivery key' : 'Reenfileirar item da DLQ preservando a chave de entrega';
      const loseAck = en ? 'Lose the acknowledgment after the partner writes' : 'Perder a confirmação após a gravação no parceiro';
      const ledger = en ? 'Partner ledger' : 'Ledger do parceiro';
      const guided = en ? 'Guided mode' : 'Modo guiado';
      await page.locator('.back').click();
      await page.locator('.project-card a[href="/projects/meridian"]').click();
      await choose(3);
      const batch = await execute('queued', 200);
      const key = batch.state.jobs[0].deliveryKey;
      const synthetic = page.locator('.studio-limit');
      assert.match(await synthetic.innerText(), en ? /simulated in your browser session/ : /simulados na sessão do navegador/);
      await execute('leased', 200, worker);
      assert.equal(await page.locator('[data-metric="1"]').textContent(), '1');
      assert(await page.getByRole('button', { name: loseAck, exact: true }).isDisabled());
      await execute('dead_letter', 200, worker);
      const failedJob = page.locator('.dlq-job');
      assert.equal(await failedJob.locator('code').textContent(), key);
      async function assertReadableRecords(selector) {
        const panel = page.locator(selector);
        for (const row of await panel.locator('tr').all()) {
          assert((await row.boundingBox()).height < 60, selector + ' must keep labels and values readable');
        }
        if (width === 390) {
          assert(await panel.locator('.table-scroll').evaluate(table => table.scrollWidth > table.clientWidth));
        }
      }
      await assertReadableRecords('.queue-table');
      await page.screenshot({ path: output + '/meridian-dlq-' + width + '-' + language + '.png', fullPage: true });
      const requeued = await execute('requeued', 200, requeue);
      assert.equal(requeued.state.jobs[0].deliveryKey, key);
      assert.equal(await failedJob.count(), 0);
      await execute('leased', 200, worker);
      const delivered = await execute('delivered', 200, worker);
      assert.deepEqual(delivered.state.ledger.map(effect => effect.deliveryKey), [key]);
      await countRows(ledger, 1);
      assert.match(await page.getByRole('table', { name: ledger }).innerText(), new RegExp(key));
      await choose(4);
      const deduplicated = await execute('duplicate_submission', 200);
      assert.equal(deduplicated.state.jobs.length, 1);
      assert.equal(deduplicated.telemetry.duplicateSubmissions, 1);
      await execute('leased', 200, worker);
      await execute('delivered', 200, worker);
      await countRows(ledger, 1);
      await choose(1);
      await execute('queued', 200);
      await execute('leased', 200, worker);
      await execute('retry_scheduled', 200, worker);
      assert.equal(await page.locator('[data-metric="2"]').textContent(), '1');
      await choose(0);
      await execute('queued', 200);
      await execute('leased', 200, worker);
      await execute('clock_advanced', 200, loseAck);
      // The second job was eligible before the first lease expired.
      await execute('leased', 200, worker);
      await execute('delivered', 200, worker);
      await execute('lease_recovered', 200, worker);
      const recovered = await execute('delivered', 200, worker);
      assert.equal(recovered.telemetry.duplicateDeliveries, 1);
      assert.equal(recovered.telemetry.duplicateEffects, 0);
      await countRows(ledger, 2);
      assert.equal(await page.locator('[data-metric="5"]').textContent(), '0');
      await assertReadableRecords('.queue-table');
      await assertReadableRecords('.partner-table');
      await page.getByRole('button', { name: t.inspect }).click();
      assert.match(await page.locator('.inspector pre').last().textContent(), /partner_replay/);
      await verifyPage(page, language);
      await page.getByRole('button', { name: guided }).click();
      await page.screenshot({ path: output + '/meridian-' + width + '-' + language + '.png', fullPage: true });

      await page.locator('.back').click();
      await page.locator('.project-card a[href="/projects/harborline"]').click();
      await execute('ticket_created', 200);
      assert.match(await synthetic.innerText(), en ? /execution in n8n have yet to be verified/ : /execução no n8n ainda precisam ser verificadas/);
      const duplicated = await execute('duplicate_blocked', 200, en ? 'Replay last event' : 'Reenviar último evento');
      assert.equal(duplicated.state.tickets.length, 1);
      await choose(5);
      const unverified = await execute('invalid_signature', 200);
      assert.deepEqual(unverified.telemetry.webhookStatuses, [401]);
      await choose(3);
      const dead = await execute('dead_lettered', 200);
      assert.deepEqual(dead.state.deadLetters.map(item => item.kind), ['inbound_failure', 'workflow_error']);
      await countRows(en ? 'Dead letters' : 'Fila de falhas', 2);
      await page.waitForFunction(() => {
        const timeline = document.querySelector('.timeline-scroll');
        const row = timeline?.querySelector('button[aria-current="step"]');
        if (!row || !timeline.scrollTop) return false;
        const container = timeline.getBoundingClientRect();
        const current = row.getBoundingClientRect();
        return current.top >= container.top && current.bottom <= container.bottom + 1;
      }, undefined, { timeout: 7500 });
      for (const [workflow, nodeCount] of [['router', 80], ['handoff', 45], ['errors', 11]]) {
        await page.locator('[data-workflow-tab="' + workflow + '"]').click();
        assert.equal(await page.locator('.workflow-node').count(), nodeCount);
        const stepIndex = dead.trace.findIndex(step => step.data.workflow === workflow);
        assert(stepIndex >= 0);
        await page.locator('.timeline li button').nth(stepIndex).click();
        const map = page.locator('.workflow-map');
        assert.equal(await map.getAttribute('data-workflow'), workflow);
        assert.equal(await map.locator('[data-active="true"]').getAttribute('data-node'), dead.trace[stepIndex].node);
        assert.equal(await map.locator('.workflow-details').getAttribute('data-selected-node'), dead.trace[stepIndex].node);
        await verifyPage(page, language);
      }
      const next = page.getByRole('button', { name: en ? 'Next step' : 'Próxima etapa' });
      await next.click();
      await page.getByRole('button', { name: '75%', exact: true }).click();
      const node = page.locator('.workflow-node[data-active="true"]');
      const nextNode = await node.getAttribute('data-node');
      await node.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('.workflow-details').getAttribute('data-selected-node'), nextNode);
      await page.getByRole('button', { name: t.inspect }).click();
      assert.match(await page.locator('.inspector pre').last().textContent(), /synthetic_error_event/);
      await verifyPage(page, language);
      await page.getByRole('button', { name: guided }).click();
      await page.screenshot({ path: output + '/harborline-' + width + '-' + language + '.png', fullPage: true });
      assert.deepEqual(errors, []);
      console.log(width + 'px ' + language + ': six pages, four studios, 0 console/page errors, 0 horizontal overflow, 0 U+2014');
      await context.close();
    }
  }
} finally {
  await browser.close();
}
