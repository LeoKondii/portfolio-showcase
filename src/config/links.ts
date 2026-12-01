import type { DemoId } from '@/demos/types';

export const links = {
  github: 'https://github.com/LeoKondii',
  linkedin: 'https://www.linkedin.com/in/leonardocondefeitosa',
  repositories: {
    northstar: 'https://github.com/LeoKondii/whatsapp-crm-handoff-demo',
    ledgerflow: 'https://github.com/LeoKondii/ai-support-triage-agent-py',
    meridian: 'https://github.com/LeoKondii/webhook-etl-worker-ts',
    harborline: 'https://github.com/LeoKondii/n8n-whatsapp-crm-kit',
  } satisfies Record<DemoId, string>,
} as const;
