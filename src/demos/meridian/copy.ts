import type { PresetId, Status, TraceCode } from './index.ts';

type PresetCopy = { label: string; description: string };
type Translation = {
  title: string;
  description: string;
  process: string;
  failureModes: string;
  walkthrough: string;
  scope: string;
  controls: Record<'preset' | 'submit' | 'format' | 'payload' | 'sign' | 'step' | 'loseAck' | 'requeue' | 'reset', string>;
  presets: Record<PresetId, PresetCopy>;
  statuses: Record<Status, string>;
  traces: Record<TraceCode, string>;
};

export const copy = {
  en: {
    title: 'Meridian HR Sync',
    description: 'Follow a batch of synthetic hires and payroll records from the HR system to a payroll partner.',
    process: 'The intake checks the whole JSON or CSV batch before adding jobs to the queue. The worker claims a job with a lease and sends its normalized event with a delivery key. That key stays the same when the same record is retried or requeued.',
    failureModes: 'Payroll batches can arrive twice, contain an invalid row, or reach the partner during an outage. A 503 triggers backoff. A 429 can pause new deliveries for the period requested by the partner. A permanent 400 sends the job to the dead-letter queue so an operator can investigate and requeue it.',
    walkthrough: 'Choose a preset and step through claims, sends, and retries. Open a job to inspect its key and attempt history in the trace. The partner ledger lists effects by key. To see why it matters, claim a clean job, drop the acknowledgment, and watch the next lease recover without a second partner write.',
    scope: 'Meridian is fictional. This simulation uses a logical clock, synthetic records, and a serializable queue and ledger snapshot. The source project implements persistence with SQLite and sends requests to a separate mock partner. The counts here apply to the current simulation.',
    controls: {
      preset: 'Scenario', submit: 'Submit batch', format: 'Batch format', payload: 'Synthetic payload',
      sign: 'Sign batch with the demo key', step: 'Process next worker step', loseAck: 'Lose the acknowledgment after the partner writes',
      requeue: 'Requeue dead-letter job with the same delivery key', reset: 'Reset demo',
    },
    presets: {
      clean: { label: 'Clean batch', description: 'A payroll record and a hire both reach the partner.' },
      partner_503: { label: 'Partner 503, then recovery', description: 'A temporary failure schedules a retry after backoff.' },
      partner_429: { label: 'Partner 429 with Retry-After', description: 'The partner asks for a three-second pause. A second job shares that pause.' },
      partner_400: { label: 'Permanent 400 to dead letters', description: 'The worker stops automatic retries. Requeue the job to simulate retrying after the partner-side issue is fixed.' },
      duplicate: { label: 'Duplicate records in the batch', description: 'Two identical records become one job and one partner effect.' },
      mixed_20: { label: 'Burst of 20 jobs', description: 'Follow successes, partner cooldowns, transient failures, and permanent rejections in one batch.' },
    },
    statuses: { queued: 'Queued', leased: 'Leased', retry_scheduled: 'Retry scheduled', delivered: 'Delivered', dead_letter: 'Dead letter' },
    traces: {
      batch_validated: 'Batch validated', duplicate_submission: 'Existing job reused', queued: 'Job queued',
      body_too_large: 'Batch exceeds the size limit', invalid_signature: 'Signature rejected', invalid_batch: 'Batch rejected',
      leased: 'Worker claimed the job', lease_recovered: 'Worker recovered the expired lease', clock_advanced: 'Simulation clock advanced',
      idle: 'No worker steps pending', partner_response: 'Simulated partner replied', partner_replay: 'Partner returned its previous result',
      ack_lost: 'Worker lost the acknowledgment after the write', retry_scheduled: 'Worker scheduled a retry', dead_letter: 'Job moved to dead letters',
      delivered: 'Worker marked the job delivered', requeued: 'Job requeued with the original key',
      requeue_unavailable: 'Select a job in dead letters', invalid_clock: 'Enter a valid time increment', reset: 'Demo reset',
    },
  },
  'pt-BR': {
    title: 'Meridian HR Sync',
    description: 'Acompanhe um lote de admissões e lançamentos de folha sintéticos do sistema de RH até um parceiro de folha.',
    process: 'A entrada valida o lote inteiro em JSON ou CSV antes de criar jobs na fila. O worker reserva um job por um prazo e envia o evento normalizado com uma chave de entrega. A chave é preservada nas novas tentativas e no reenfileiramento do mesmo registro.',
    failureModes: 'Um lote de folha pode chegar duas vezes, conter uma linha inválida ou encontrar o parceiro fora do ar. Um 503 agenda uma nova tentativa com espera. Um 429 pode pausar novos envios pelo tempo solicitado pelo parceiro. Um 400 permanente leva o job à fila de falhas para análise e reenvio manual.',
    walkthrough: 'Escolha um cenário e avance pelas reservas, envios e novas tentativas. Abra um job para conferir sua chave e o histórico no trace. O registro do parceiro lista os efeitos por chave. Para ver a diferença, reserve um job do lote limpo, descarte a confirmação e observe a recuperação da reserva sem uma segunda gravação.',
    scope: 'Meridian é fictícia. A simulação usa um relógio lógico, registros sintéticos e um snapshot serializável da fila e do registro do parceiro. O projeto de origem persiste a fila em SQLite e envia as requisições a um parceiro simulado separado. Os contadores se referem à simulação atual.',
    controls: {
      preset: 'Cenário', submit: 'Enviar lote', format: 'Formato do lote', payload: 'Payload sintético',
      sign: 'Assinar lote com a chave da demo', step: 'Processar próximo passo do worker', loseAck: 'Perder a confirmação após a gravação no parceiro',
      requeue: 'Reenfileirar item da DLQ preservando a chave de entrega', reset: 'Reiniciar demo',
    },
    presets: {
      clean: { label: 'Lote limpo', description: 'Um lançamento de folha e uma admissão chegam ao parceiro.' },
      partner_503: { label: 'Parceiro 503 com recuperação', description: 'Uma falha temporária agenda nova tentativa após uma espera.' },
      partner_429: { label: 'Parceiro 429 com Retry-After', description: 'O parceiro pede três segundos de pausa, que valem também para o segundo job.' },
      partner_400: { label: '400 permanente para a DLQ', description: 'O worker para de tentar automaticamente. Reenfileire o job para simular o reenvio após a correção no parceiro.' },
      duplicate: { label: 'Registros duplicados no lote', description: 'Dois registros idênticos geram um job e um efeito no parceiro.' },
      mixed_20: { label: 'Rajada de 20 jobs', description: 'Veja entregas, pausas solicitadas pelo parceiro, falhas transitórias e rejeições permanentes no mesmo lote.' },
    },
    statuses: { queued: 'Na fila', leased: 'Reservado', retry_scheduled: 'Nova tentativa agendada', delivered: 'Entregue', dead_letter: 'Na fila de falhas' },
    traces: {
      batch_validated: 'Lote validado', duplicate_submission: 'Job existente reutilizado', queued: 'Job adicionado à fila',
      body_too_large: 'Lote excede o limite de tamanho', invalid_signature: 'Assinatura rejeitada', invalid_batch: 'Lote rejeitado',
      leased: 'Worker reservou o job', lease_recovered: 'Worker recuperou a reserva vencida', clock_advanced: 'Relógio da simulação avançou',
      idle: 'Nenhum passo do worker pendente', partner_response: 'Parceiro simulado respondeu', partner_replay: 'Parceiro retornou o resultado anterior',
      ack_lost: 'Worker perdeu a confirmação após a gravação', retry_scheduled: 'Worker agendou nova tentativa', dead_letter: 'Job movido para a fila de falhas',
      delivered: 'Worker marcou o job como entregue', requeued: 'Job reenfileirado com a chave original',
      requeue_unavailable: 'Selecione um job da fila de falhas', invalid_clock: 'Informe um avanço de tempo válido', reset: 'Demo reiniciada',
    },
  },
} satisfies Record<'en' | 'pt-BR', Translation>;
