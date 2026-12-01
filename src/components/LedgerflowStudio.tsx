'use client';

import type { LedgerInput, LedgerState } from '@/demos/ledgerflow';
import type { StudioSpec } from '@/demos/types';
import { pair, useLocale } from './locale';
import { ProcessStudio, StudioTable } from './ProcessStudio';

const invoice = pair('Has invoice INV-1001 been paid?', 'A fatura INV-1001 foi paga?');
const invoiceSubject = pair('Invoice status', 'Status da fatura');

function preset(id: string, name: ReturnType<typeof pair>, subject: ReturnType<typeof pair>, body: ReturnType<typeof pair>,
  provider: LedgerInput['provider'] = 'normal', fault: LedgerInput['fault'] = 'none') {
  return {
    id, label: name, inputs: {
      en: { account: 'A-101', subject: subject.en, body: body.en, provider, fault },
      'pt-BR': { account: 'A-101', subject: subject['pt-BR'], body: body['pt-BR'], provider, fault },
    },
  };
}

const outcomes = {
  routed: pair('Ticket routed with the available evidence', 'Chamado roteado com as evidências disponíveis'),
  policy_block: pair('Policy blocked a restricted instruction. Human review queued', 'A política bloqueou uma instrução restrita. Chamado na fila de revisão humana'),
  mandatory_review: pair('Sensitive case queued before any lookup', 'Caso sensível encaminhado antes de qualquer consulta'),
  scope_violation: pair('Cross-account lookup denied. Human review queued', 'Consulta a outra conta bloqueada. Chamado na fila de revisão humana'),
  tool_failure: pair('Lookup failed. Human review queued', 'Consulta falhou. Chamado na fila de revisão humana'),
  missing_data: pair('Fixture data unavailable in this account. Human review queued', 'Dado sintético indisponível nesta conta. Chamado na fila de revisão humana'),
  low_confidence: pair('Intent or evidence unclear. Human review queued', 'Intenção ou evidência incerta. Chamado na fila de revisão humana'),
  sandbox_full: pair('Sandbox full. Reset to run a new case', 'Sandbox cheio. Reinicie para executar um novo caso'),
};

const spec: StudioSpec<LedgerInput, LedgerState> = {
  id: 'ledgerflow',
  process: pair(
    'A support ticket passes through policy before a deterministic provider can propose read-only tools. An invoice check must confirm the ticket account and then read the invoice in that same account.',
    'O chamado passa pela política antes de um provedor determinístico propor ferramentas de leitura. Uma consulta de fatura verifica a conta do chamado e depois busca a fatura nessa mesma conta.',
  ),
  risk: pair(
    'A ticket can contain restricted instructions or ask about another account. A failed or ambiguous lookup can lead to an incorrect answer unless the system stops and asks for review.',
    'Um chamado pode conter instruções restritas ou pedir dados de outra conta. Uma consulta ambígua ou com falha pode gerar uma resposta incorreta se o sistema não parar e encaminhar o caso.',
  ),
  limits: pair(
    'The provider is deterministic. Account and invoice data are synthetic fixtures. The cross-account preset injects a proposed tool call to exercise the scope check before any read.',
    'O provedor é determinístico. As contas e faturas são dados sintéticos. O cenário de outra conta injeta uma proposta de ferramenta para testar o bloqueio de escopo antes da leitura.',
  ),
  verification: pair(
    'Local tests verified the order of both invoice lookups, that chargebacks reached review before any lookup, and that the scope guard denied a cross-account proposal without reading data.',
    'Os testes locais verificaram a ordem das duas consultas de fatura, o encaminhamento da contestação antes de qualquer consulta e o bloqueio de uma proposta de outra conta sem ler dados.',
  ),
  nodes: [
    { id: 'intake', label: pair('Ticket', 'Chamado') },
    { id: 'policy', label: pair('Policy', 'Política') },
    { id: 'account', label: pair('Account check', 'Verificação da conta') },
    { id: 'invoice', label: pair('Invoice lookup', 'Consulta de fatura') },
    { id: 'decision', label: pair('Route or review', 'Rota ou revisão') },
  ],
  outcomes,
  events: {
    ...outcomes,
    redacted: pair('Applied masking and received the ticket', 'Mascaramento aplicado e chamado recebido'),
    policy_pass: pair('Policy allowed read-only routing', 'Política permitiu roteamento com consultas de leitura'),
    check_account_status: pair('Checked account status', 'Status da conta verificado'),
    lookup_invoice: pair('Read invoice within the ticket account', 'Fatura consultada na conta do chamado'),
    queued: pair('Added case to the review queue', 'Caso adicionado à fila de revisão'),
    billing: pair('Routed to billing', 'Roteado para faturamento'),
    account: pair('Routed to account support', 'Roteado para suporte à conta'),
    technical: pair('Routed to technical support', 'Roteado para suporte técnico'),
  },
  values: {
    billing: pair('Billing', 'Faturamento'),
    account: pair('Account', 'Conta'),
    technical: pair('Technical', 'Técnico'),
    human: pair('Human review', 'Revisão humana'),
    paid: pair('Paid', 'Paga'),
    open: pair('Open', 'Em aberto'),
    overdue: pair('Overdue', 'Vencida'),
    active: pair('Active', 'Ativa'),
    suspended: pair('Suspended', 'Suspensa'),
  },
  presets: [
    preset('invoice', pair('Invoice lookup', 'Consulta de fatura'), invoiceSubject, invoice),
    preset('chargeback', pair('Chargeback', 'Contestação de pagamento'), pair('Payment dispute', 'Contestação de pagamento'),
      pair('We received a chargeback for INV-1001.', 'Recebemos uma contestação de pagamento da fatura INV-1001.')),
    preset('scope', pair('Cross-account tool proposal', 'Proposta de consulta a outra conta'), invoiceSubject,
      pair('Can you check a different billing account?', 'Você pode consultar outra conta de faturamento?'), 'cross_account'),
    preset('failure', pair('Tool failure', 'Falha de ferramenta'), invoiceSubject, invoice, 'normal', 'lookup'),
    preset('ambiguous', pair('Ambiguous refund', 'Reembolso ambíguo'), pair('Refund question', 'Dúvida sobre reembolso'),
      pair('I might need a refund. Could you help me understand the options?', 'Talvez eu precise de um reembolso. Quais são as opções?')),
  ],
  initialState: { runs: [] },
  action: (input) => ({ type: 'triage', ...input }),
};

export function LedgerflowStudio() {
  const { text, label } = useLocale();
  return <ProcessStudio spec={spec} fields={(input, change) => <>
    <label>{text('Ticket account', 'Conta do chamado')}
      <select value={input.account} onChange={(event) => change({ account: event.target.value })}>
        <option value="A-101">A-101 / INV-1001, INV-1002</option>
        <option value="A-202">A-202 / INV-2001</option>
        <option value="A-999">{text('A-999 / Missing account', 'A-999 / Conta inexistente')}</option>
      </select>
    </label>
    <label>{text('Subject', 'Assunto')}
      <input required maxLength={160} value={input.subject} onChange={(event) => change({ subject: event.target.value })} />
    </label>
    <label>{text('Ticket body', 'Descrição do chamado')}
      <textarea required maxLength={2000} rows={4} value={input.body} onChange={(event) => change({ body: event.target.value })} />
    </label>
  </>} records={(state) => <div className="record-grid ledger-records">
    <StudioTable title={text('Audit log', 'Registro de auditoria')}
      headings={[text('Run', 'Execução'), text('Account', 'Conta'), text('Route', 'Rota'), text('Decision', 'Decisão')]}
      rows={state.runs.map((entry, index) => ['run-' + (index + 1), entry.account, label(spec.values[entry.route]),
        entry.result ? [entry.invoice, label(spec.values[entry.result])].filter(Boolean).join(' / ') : label(outcomes[entry.reason])])} />
    <StudioTable title={text('Human review queue', 'Fila de revisão humana')}
      headings={[text('Run', 'Execução'), text('Account', 'Conta'), text('Reason', 'Motivo')]}
      rows={state.runs.flatMap((entry, index) => entry.route === 'human'
        ? [['run-' + (index + 1), entry.account, label(outcomes[entry.reason])]] : [])} />
  </div>} />;
}
