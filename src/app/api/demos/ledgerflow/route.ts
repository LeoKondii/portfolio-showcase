import { demoRoute } from '@/demos/api';
import { ledgerState, ledgerAction, runLedgerflow } from '@/demos/ledgerflow';

export const runtime = 'nodejs';
export const POST = demoRoute(ledgerState, ledgerAction, runLedgerflow);
