import type { Outcome, PresetId, TraceCode } from './index.ts';
import type { WorkflowKey } from './workflowGraphs.ts';

type Translation = {
  title: string;
  description: string;
  process: string;
  failureModes: string;
  walkthrough: string;
  scope: string;
  controls: Record<'preset' | 'run' | 'replay' | 'reset' | 'payload' | 'graph' | 'trace' | 'deadLetters', string>;
  workflows: Record<WorkflowKey, string>;
  presets: Record<PresetId, { label: string; description: string }>;
  outcomes: Record<Outcome | 'ready', string>;
  traces: Record<TraceCode, string>;
};

export const copy = {
  en: {
    title: 'Harborline Property Care',
    description: 'Follow an incoming WhatsApp maintenance message as it becomes a CRM ticket or reaches a human queue.',
    process: 'The Router verifies the request signature and claims the event before contacting the CRM. A routine request creates a ticket. An urgent message, such as a report of a gas leak, goes to the Handoff Recorder, which stores the request and records a simulated acknowledgment.',
    failureModes: 'WhatsApp can redeliver an event after a lost response. The claim stops completed events before CRM writes. Temporary CRM errors trigger retries. If the CRM rejects a request and the handoff store remains unavailable, the Router records the inbound failure for investigation.',
    walkthrough: 'Run a scenario and select a trace row to highlight the matching n8n node. The outage scenario shows the inbound dead letter first, then injects a separate execution error to demonstrate the Global Error Workflow.',
    scope: 'Harborline is fictional. The map preserves node IDs and connections from three exported n8n workflows. The showcase runs a TypeScript simulation with synthetic requests and effects. The source repository documents how to import and configure the exports on a real n8n instance in docs/IMPORT_AND_SETUP.md.',
    controls: {
      preset: 'Scenario', run: 'Run scenario', replay: 'Replay last event', reset: 'Reset demo',
      payload: 'Synthetic WhatsApp webhook', graph: 'Workflow map', trace: 'Execution trace', deadLetters: 'Dead letters',
    },
    workflows: { router: 'Router', handoff: 'Handoff Recorder', errors: 'Global Error Workflow' },
    presets: {
      routine: { label: 'Routine maintenance', description: 'A heater repair request creates one CRM ticket.' },
      crm_retry: { label: 'CRM retry', description: 'The CRM returns 503 and 429 before creating one ticket.' },
      urgent: { label: 'Urgent request', description: 'An urgent report goes to the handoff workflow and records one acknowledgment.' },
      handoff_outage: { label: 'Handoff outage', description: 'A CRM 400 and three handoff 503s lead to an inbound dead letter. A separate synthetic error exercises the global handler.' },
      duplicate: { label: 'Duplicate event', description: 'The second delivery stops at the claim before any new CRM write.' },
      invalid_signature: { label: 'Invalid signature', description: 'The Router rejects the webhook with HTTP 401 before claiming an event.' },
    },
    outcomes: {
      ready: 'Ready', ticket_created: 'CRM ticket created', handoff_accepted: 'Handoff recorded', dead_lettered: 'Failures recorded in dead letters',
      duplicate_blocked: 'Duplicate blocked at claim', invalid_signature: 'Signature rejected',
    },
    traces: {
      visit: 'Simulated node visit', webhook_reply: 'Webhook response', signature_verified: 'Signature verified', invalid_signature: 'Signature rejected',
      lease_acquired: 'Event claimed', duplicate_blocked: 'Event was already complete', intent_resolved: 'Intent and priority resolved',
      http_attempt: 'Simulated HTTP attempt', backoff: 'Retry wait', ticket_created: 'CRM ticket recorded', handoff_accepted: 'Handoff accepted',
      outbound_recorded: 'Simulated acknowledgment recorded', inbound_dead_letter: 'Inbound failure stored',
      synthetic_error_event: 'Synthetic execution error injected', execution_dead_letter: 'Execution error stored',
    },
  },
  'pt-BR': {
    title: 'Harborline Property Care',
    description: 'Acompanhe uma solicitação de manutenção que chega pelo WhatsApp e vira um chamado no CRM ou segue para atendimento humano.',
    process: 'O Router verifica a assinatura da requisição e reserva o evento antes de chamar o CRM. Um pedido de rotina vira um chamado. Uma mensagem urgente, como o relato de um vazamento de gás, segue para o Handoff Recorder, que guarda a solicitação e registra uma confirmação simulada.',
    failureModes: 'O WhatsApp pode reenviar um evento quando perde a resposta. A reserva bloqueia eventos já concluídos antes de uma nova gravação no CRM. Erros temporários do CRM disparam novas tentativas. Se o CRM rejeitar a solicitação e o registro do handoff continuar indisponível, o Router guarda a falha de entrada para investigação.',
    walkthrough: 'Execute um cenário e selecione uma linha do trace para destacar o nó correspondente do n8n. O cenário de indisponibilidade mostra primeiro a falha de entrada e depois injeta um erro de execução separado para demonstrar o Global Error Workflow.',
    scope: 'Harborline é fictícia. O mapa preserva os IDs dos nós e as conexões de três workflows exportados do n8n. A vitrine executa uma simulação TypeScript com requisições e efeitos sintéticos. O repositório de origem documenta a importação e configuração dos arquivos em uma instância real do n8n em docs/IMPORT_AND_SETUP.md.',
    controls: {
      preset: 'Cenário', run: 'Executar cenário', replay: 'Reenviar último evento', reset: 'Reiniciar demo',
      payload: 'Webhook sintético do WhatsApp', graph: 'Mapa dos workflows', trace: 'Trace de execução', deadLetters: 'Fila de falhas',
    },
    workflows: { router: 'Router', handoff: 'Handoff Recorder', errors: 'Global Error Workflow' },
    presets: {
      routine: { label: 'Manutenção de rotina', description: 'Um pedido de conserto do aquecedor cria um chamado no CRM.' },
      crm_retry: { label: 'Novas tentativas no CRM', description: 'O CRM responde 503 e 429 antes de criar um chamado.' },
      urgent: { label: 'Pedido urgente', description: 'O relato urgente segue para o workflow de handoff, que registra uma confirmação.' },
      handoff_outage: { label: 'Queda do handoff', description: 'Um 400 do CRM e três 503 no handoff geram um registro de falha de entrada. Um erro sintético separado exercita o workflow global.' },
      duplicate: { label: 'Evento duplicado', description: 'A segunda entrega para na reserva do evento antes de qualquer gravação no CRM.' },
      invalid_signature: { label: 'Assinatura inválida', description: 'O Router rejeita o webhook com HTTP 401 antes de reservar o evento.' },
    },
    outcomes: {
      ready: 'Pronto', ticket_created: 'Chamado criado no CRM', handoff_accepted: 'Handoff registrado', dead_lettered: 'Falhas registradas na fila de falhas',
      duplicate_blocked: 'Duplicata bloqueada na reserva', invalid_signature: 'Assinatura rejeitada',
    },
    traces: {
      visit: 'Nó percorrido na simulação', webhook_reply: 'Resposta do webhook', signature_verified: 'Assinatura verificada', invalid_signature: 'Assinatura rejeitada',
      lease_acquired: 'Evento reservado', duplicate_blocked: 'Evento já concluído', intent_resolved: 'Intenção e prioridade definidas',
      http_attempt: 'Tentativa HTTP simulada', backoff: 'Espera para nova tentativa', ticket_created: 'Chamado registrado no CRM',
      handoff_accepted: 'Handoff aceito', outbound_recorded: 'Confirmação simulada registrada', inbound_dead_letter: 'Falha de entrada armazenada',
      synthetic_error_event: 'Erro de execução sintético injetado', execution_dead_letter: 'Erro de execução armazenado',
    },
  },
} satisfies Record<'en' | 'pt-BR', Translation>;
