import type { Project } from './types';

export const projects = [
  {
    id: 'northstar', name: 'Northstar Home Services', studio: true,
    area: { en: 'Webhook to CRM', 'pt-BR': 'Webhook para CRM' },
    summary: {
      en: 'Turn incoming maintenance messages into CRM tickets. Retry failed writes and send urgent requests to a person.',
      'pt-BR': 'Transforma mensagens de manutenção em chamados no CRM. Tenta novamente após falhas e encaminha pedidos urgentes para uma pessoa.',
    },
    pipeline: { en: 'Signed message → Triage → CRM or handoff', 'pt-BR': 'Mensagem assinada → Triagem → CRM ou fila humana' },
  },
  {
    id: 'ledgerflow', name: 'LedgerFlow Support Desk', studio: true,
    area: { en: 'Support triage agent', 'pt-BR': 'Agente de triagem' },
    summary: {
      en: 'Check invoice status within the ticket’s account. Send disputes, ambiguous requests and failed lookups to review.',
      'pt-BR': 'Consulta faturas dentro da conta do chamado. Encaminha contestações, pedidos ambíguos e falhas de consulta para revisão.',
    },
    pipeline: { en: 'Ticket → Policy → Scoped tools → Route', 'pt-BR': 'Chamado → Política → Consultas com escopo → Rota' },
  },
  {
    id: 'meridian', name: 'Meridian HR Sync', studio: true,
    area: { en: 'Durable webhook queue', 'pt-BR': 'Fila durável de webhooks' },
    summary: {
      en: 'Save HR batches before acknowledging receipt. A worker retries payroll delivery and keeps rejected jobs for inspection.',
      'pt-BR': 'Persiste lotes de RH antes de confirmar o recebimento. Um worker tenta reenviar à folha e guarda entregas rejeitadas para inspeção.',
    },
    pipeline: { en: 'JSON or CSV → Durable queue → Payroll partner', 'pt-BR': 'JSON ou CSV → Fila durável → Parceiro de folha' },
  },
  {
    id: 'harborline', name: 'Harborline Property Care', studio: true,
    area: { en: 'Workflow failure recovery', 'pt-BR': 'Recuperação de falhas em fluxos' },
    summary: {
      en: 'Coordinate intake, CRM writes and human handoff. Preserve failed events for recovery when even the handoff service is down.',
      'pt-BR': 'Coordena entrada, gravações no CRM e encaminhamento humano. Preserva eventos para recuperação quando até o serviço de encaminhamento falha.',
    },
    pipeline: { en: 'WhatsApp-style event → n8n routing → CRM, handoff or dead letters', 'pt-BR': 'Evento estilo WhatsApp → Roteamento n8n → CRM, fila humana ou fila de falhas' },
  },
] satisfies Project[];
