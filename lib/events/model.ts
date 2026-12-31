import type { ModelParams } from '@/lib/wrb/model';
import type { EventClock, EventConfig } from './types';

/** Fitted to past elite events with scripts/events/calibrate.mts; blitz and rapid follow lib/wrb/model. */
const MODELS: Record<EventClock, ModelParams> = {
  classical: { whiteEdge: 30, drawRate: 0.57, ratingSd: 55 },
  rapid: { whiteEdge: 25, drawRate: 0.42, ratingSd: 90 },
  blitz: { whiteEdge: 20, drawRate: 0.3, ratingSd: 110 },
};
/** Women's events see fewer draws. */
const WOMEN = 0.75;

export const eventModel = ({ clock, section }: Pick<EventConfig, 'clock' | 'section'>): ModelParams => {
  const m = MODELS[clock];
  return section === 'women' ? { ...m, drawRate: m.drawRate * WOMEN } : m;
};
