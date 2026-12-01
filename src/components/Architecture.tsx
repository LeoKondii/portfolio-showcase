'use client';

import Link from 'next/link';
import { pair, useLocale } from './locale';

const patterns = [
  {
    id: 'northstar', stage: pair('Authenticate and deduplicate', 'Autenticar e deduplicar'),
    title: pair('HMAC + idempotency', 'HMAC + idempotência'),
    decision: pair('Trust the incoming bytes and identify repeated webhook deliveries.', 'Verifique a origem dos dados recebidos e identifique reenvios do webhook.'),
    evidence: pair('Northstar verifies HMAC before triage. Replay the same message ID and inspect the single CRM ticket.', 'Northstar verifica o HMAC antes da triagem. Reenvie o mesmo ID de mensagem e confira que existe um único chamado no CRM.'),
    production: pair('Keep signing secrets at the boundary. Persist claims and results atomically so concurrent deliveries cannot start the same effect.', 'Mantenha as chaves de assinatura no ponto de entrada. Persista reservas e resultados de forma atômica para evitar que entregas concorrentes iniciem o mesmo efeito.'),
  },
  {
    id: 'ledgerflow', stage: pair('Decide what is allowed', 'Decidir o que é permitido'),
    title: pair('Policy-first agent + tool calling', 'Agente policy-first + tool calling'),
    decision: pair('Decide which actions the request may trigger within its account.', 'Decida quais ações o pedido pode disparar na conta do chamado.'),
    evidence: pair('LedgerFlow sends chargebacks for review and rejects cross-account tool calls. Run both presets and inspect the audit records.', 'LedgerFlow encaminha contestações para revisão e bloqueia chamadas de ferramentas para outra conta. Execute os dois cenários e confira a auditoria.'),
    production: pair('Check mandatory policy before tool execution, enforce scope on every call, and record the reason for each decision.', 'Aplique a política obrigatória antes de executar ferramentas, confira o escopo em cada chamada e registre a justificativa de cada decisão.'),
  },
  {
    id: 'meridian', stage: pair('Deliver and recover work', 'Entregar e recuperar trabalho'),
    title: pair('Durable queue + dead-letter queue', 'Fila durável + fila de falhas'),
    decision: pair('Keep accepted work available through worker crashes and partner outages.', 'Preserve o trabalho aceito quando o worker cair ou o parceiro ficar indisponível.'),
    evidence: pair('Meridian retries with expiring leases. Requeue a rejected job and compare its delivery key with the partner ledger.', 'Meridian usa reservas com prazo de expiração. Reenfileire um job rejeitado e compare sua chave de entrega com o ledger do parceiro.'),
    production: pair('Persist jobs before acknowledging intake. Keep the partner delivery key stable across retries, lease recovery, and manual requeue.', 'Persista os jobs antes de confirmar o recebimento. Preserve a chave de entrega do parceiro nas novas tentativas, na recuperação de reservas e no reenfileiramento manual.'),
  },
  {
    id: 'harborline', stage: pair('Orchestrate and report failures', 'Orquestrar e registrar falhas'),
    title: pair('Visual n8n orchestration + error workflow', 'Orquestração visual n8n + workflow de erro'),
    decision: pair('Make branches, service calls, and failure ownership visible to operators.', 'Mostre à operação as bifurcações, as chamadas de serviço e quem trata cada falha.'),
    evidence: pair('Harborline maps the Router, Handoff Recorder, and global error handler. Select trace steps to follow an outage across workflows.', 'Harborline mapeia Router, Handoff Recorder e tratamento global de erros. Selecione etapas do trace para acompanhar uma indisponibilidade pelos workflows.'),
    production: pair('Give the error handler execution context and a place to store failures. Alert owners when recovery needs human action.', 'Forneça ao workflow de erro o contexto da execução e um destino para registrar falhas. Avise os responsáveis quando a recuperação exigir intervenção humana.'),
  },
];

export function Architecture() {
  const { text, label } = useLocale();
  return <main id="main" className="wrap project-page architecture">
    <header className="project-heading">
      <Link className="back" href="/#projects">{text('← All projects', '← Todos os projetos')}</Link>
      <h1>{text('Architecture and process comparison', 'Arquitetura e comparação de processos')}</h1>
      <p className="lede">{text('Consider a billing request that arrives through a signed webhook. The system can verify and deduplicate it, apply rules for the account, queue an authorized update, and use a workflow to route results and failures.',
        'Imagine um pedido de faturamento que chega por webhook assinado. O sistema pode verificar a assinatura e evitar duplicatas, aplicar as regras da conta, enfileirar uma atualização autorizada e usar um workflow para encaminhar resultados e falhas.')}</p>
    </header>
    <ol className="architecture-sequence" aria-label={text('Example process', 'Exemplo de processo')}>
      {patterns.map(pattern => <li key={pattern.id}><a href={'#' + pattern.id}>{label(pattern.stage)}</a></li>)}
    </ol>
    <div className="architecture-grid">
      {patterns.map(pattern => <article className="record-card" id={pattern.id} key={pattern.id}>
        <h2>{label(pattern.title)}</h2>
        <p>{label(pattern.decision)}</p>
        <dl>
          <div><dt>{text('In the studio', 'No estúdio')}</dt><dd>{label(pattern.evidence)}</dd></div>
          <div><dt>{text('In production', 'Em produção')}</dt><dd>{label(pattern.production)}</dd></div>
        </dl>
        <Link href={'/projects/' + pattern.id}>{text('Open studio', 'Abrir estúdio')} ↗</Link>
      </article>)}
    </div>
    <p className="hint architecture-note">{text('The four studios run independently. Their Next.js routes transform synthetic snapshots sent by the browser. The demos simulate partner services, persistence, and workflow execution.',
      'Os quatro estúdios são independentes. As rotas Next.js transformam snapshots sintéticos enviados pelo navegador. As demos simulam serviços parceiros, persistência e execução de workflows.')}</p>
  </main>;
}
