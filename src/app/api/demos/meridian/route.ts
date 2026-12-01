import { demoRoute } from '@/demos/api';
import { meridianState, meridianAction, runMeridian } from '@/demos/meridian/http';

export const runtime = 'nodejs';
export const POST = demoRoute(meridianState, meridianAction, runMeridian);
