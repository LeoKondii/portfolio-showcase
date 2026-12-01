import { demoRoute } from '@/demos/api';
import { northstarState, northstarAction, runNorthstar } from '@/demos/northstar';

export const runtime = 'nodejs';
export const POST = demoRoute(northstarState, northstarAction, runNorthstar);
