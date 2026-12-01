import { demoRoute } from '@/demos/api';
import { harborlineState, harborlineAction, runHarborline } from '@/demos/harborline/http';

export const runtime = 'nodejs';
export const POST = demoRoute(harborlineState, harborlineAction, runHarborline);
