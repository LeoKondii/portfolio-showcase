'use client';

import type { NorthstarInput, NorthstarState } from '@/demos/northstar';
import { northstarRecords } from '@/demos/northstar-records';
import type { StudioSpec } from '@/demos/types';
import { pair, useLocale } from './locale';
import { ProcessStudio, StudioTable } from './ProcessStudio';

const routine = pair('Could I schedule HVAC maintenance next week?', 'Posso agendar a manutenção do ar condicionado para a próxima semana?');
function preset(id: string, label: ReturnType<typeof pair>, message = routine,
  crm: NorthstarInput['crm'] = 'ok', signature: NorthstarInput['signature'] = 'valid') {
  return {
    id, label, inputs: {
      en: { text: message.en, crm, signature },
      'pt-BR': { text: message['pt-BR'], crm, signature },
    },
  };
}

const outcomes = {
  ticket_created: pair('Contact and ticket saved in the mock CRM', 'Contato e chamado gravados no CRM simulado'),
  urgent_handoff: pair('Urgent case queued without contacting the CRM', 'Caso urgente encaminhado sem consultar o CRM'),
  crm_handoff: pair('CRM unavailable. Case queued for human review', 'CRM indisponível. Caso encaminhado para revisão humana'),
  signature_rejected: pair('Signature mismatch. Webhook rejected', 'Assinatura divergente. Webhook rejeitado'),
  conflict: pair('This message ID already has different content', 'Este ID de mensagem já tem outro conteúdo'),
  replay: pair('Previous result reused. No new CRM or queue write', 'Resultado anterior reutilizado. Nenhuma nova gravação no CRM ou na fila'),
  sandbox_full: pair('Sandbox full. Reset to run a new case', 'Sandbox cheio. Reinicie para executar um novo caso'),
};

const spec: StudioSpec<NorthstarInput, NorthstarState> = {
  id: 'northstar',
  process: pair(
    'A service message arrives in a signed webhook. The system checks the sender signature and message ID, then creates a CRM ticket or queues the request for a person.',
    'Uma mensagem de serviço chega num webhook assinado. O sistema verifica a assinatura e o ID da mensagem, depois cria um chamado no CRM ou encaminha o pedido para uma pessoa.',
  ),
  risk: pair(
    'Duplicate deliveries can create duplicate tickets. Unchecked signatures allow altered messages through. An unavailable CRM can leave a request without an owner.',
    'Entregas repetidas podem criar chamados duplicados. Sem verificar a assinatura, mensagens alteradas podem passar. Um CRM indisponível pode deixar pedidos sem responsável.',
  ),
  limits: pair(
    'The outer HTTP request and HMAC verification run on the server. CRM status codes and planned backoff are simulated. Phrase-based triage and the sandbox queue have no emergency dispatch.',
    'A requisição HTTP do estúdio e a verificação de HMAC rodam no servidor. Os códigos do CRM e a espera planejada entre tentativas são simulados. A triagem por frases e a fila do sandbox não acionam equipes de emergência.',
  ),
  verification: pair(
    'Local tests verified that replay left one ticket, each intermittent 503 recovered on the next attempt, and signature tampering returned HTTP 401 without a write.',
    'Os testes locais verificaram que o reenvio deixou um único chamado, cada 503 intermitente foi resolvido na tentativa seguinte e a assinatura adulterada retornou HTTP 401 sem gravar dados.',
  ),
  nodes: [
    { id: 'signature', label: pair('Signature', 'Assinatura') },
    { id: 'dedup', label: pair('Message ID', 'ID da mensagem') },
    { id: 'triage', label: pair('Triage', 'Triagem') },
    { id: 'crm', label: pair('CRM write', 'Gravação no CRM') },
    { id: 'handoff', label: pair('Human queue', 'Fila humana') },
  ],
  outcomes,
  events: {
    ...outcomes,
    signature_verified: pair('Verified HMAC-SHA256 against the webhook body', 'HMAC-SHA256 conferido com o corpo do webhook'),
    accepted: pair('Accepted a new message ID', 'Novo ID de mensagem aceito'),
    routine: pair('Classified as routine', 'Classificado como rotina'),
    urgent: pair('Matched an urgent phrase', 'Identificada uma expressão de urgência'),
    emergency: pair('Matched an emergency phrase', 'Identificada uma expressão de emergência'),
    contact_retry: pair('Mock CRM contact write returned 503. Retry scheduled', 'Gravação de contato no CRM simulado retornou 503. Nova tentativa programada'),
    ticket_retry: pair('Mock CRM ticket write returned 503. Retry scheduled', 'Gravação de chamado no CRM simulado retornou 503. Nova tentativa programada'),
    contact_failed: pair('Contact retries exhausted', 'Tentativas de gravar contato esgotadas'),
    ticket_failed: pair('Ticket retries exhausted', 'Tentativas de gravar chamado esgotadas'),
    contact_saved: pair('Mock CRM accepted the contact', 'CRM simulado aceitou o contato'),
    ticket_saved: pair('Mock CRM accepted the ticket', 'CRM simulado aceitou o chamado'),
  },
  values: {
    ...outcomes,
    routine: pair('Routine', 'Rotina'),
    urgent: pair('Urgent', 'Urgente'),
    emergency: pair('Emergency', 'Emergência'),
    service_request: pair('Service request', 'Pedido de serviço'),
    quote: pair('Quote', 'Orçamento'),
    other: pair('Other', 'Outro'),
  },
  presets: [
    preset('routine', pair('Routine', 'Rotina')),
    preset('duplicate', pair('Duplicate delivery', 'Entrega duplicada')),
    preset('retry', pair('Intermittent 503', '503 intermitente'), routine, 'intermittent'),
    preset('outage', pair('CRM outage', 'Queda do CRM'), routine, 'offline'),
    preset('urgent', pair('Urgent request', 'Pedido urgente'), pair('No heat. I need a repair today.', 'Sem aquecimento. Preciso de conserto hoje.')),
    preset('invalid', pair('Tampered HMAC', 'HMAC adulterado'), routine, 'ok', 'tampered'),
  ],
  initialState: { deliveries: [] },
  action: (input) => ({ type: 'deliver', messageId: crypto.randomUUID(), ...input }),
};

export function NorthstarStudio() {
  const { text, label } = useLocale();
  return <ProcessStudio spec={spec} canReplay fields={(input, change) =>
    <label>{text('Service message', 'Mensagem de serviço')}
      <textarea required maxLength={2000} rows={5} value={input.text} onChange={(event) => change({ text: event.target.value })} />
    </label>
  } records={(state) => {
    const { contacts, tickets, handoffs } = northstarRecords(state);
    return <div className="record-grid">
      <StudioTable title={text('CRM contacts', 'Contatos no CRM')}
        headings={[text('Contact ID', 'ID do contato'), text('Phone', 'Telefone')]}
        rows={contacts.map(({ id, phone }) => [id, phone])} />
      <StudioTable title={text('CRM tickets', 'Chamados no CRM')}
        headings={[text('Message ID', 'ID da mensagem'), text('Intent', 'Intenção')]}
        rows={tickets.map((item) => [item.messageId, label(spec.values[item.intent])])} />
      <StudioTable title={text('Human handoff queue', 'Fila de encaminhamento humano')}
        headings={[text('Message ID', 'ID da mensagem'), text('Reason', 'Motivo')]}
        rows={handoffs
          .map((item) => [item.messageId, label(outcomes[item.reason])])} />
    </div>;
  }} />;
}
