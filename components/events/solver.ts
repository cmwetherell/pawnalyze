import type { Picks, WhatIfAnswer, WhatIfStart } from '@/lib/events/whatif';

/** Asks a worker for the odds of a scenario. A count that is out of date is dropped, so the last pick never waits for the ones before it. */
export function makeSolver() {
  let worker: Worker | null = null;
  let busy = false;
  const stop = () => { worker?.terminate(); worker = null; busy = false; };
  const ask = (start: WhatIfStart, picks: Picks, then: (a: WhatIfAnswer) => void) => {
    if (busy) stop();
    try {
      worker ??= new Worker(new URL('../../lib/events/whatif.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<WhatIfAnswer>) => { busy = false; then(data); };
      worker.onerror = () => { stop(); then({ failed: true }); };
      busy = true;
      worker.postMessage({ start, picks });
    } catch {
      stop();
      then({ failed: true });
    }
  };
  return { ask, /** Drops a count that is still going on. */ drop: () => { if (busy) stop(); }, stop };
}
