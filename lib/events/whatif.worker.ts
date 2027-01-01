/** Plays the rest of an event out in a thread of its own, so the page stays quick while it counts. */
import { forecastEvent } from './simulate';
import { inputWith, type Picks, type WhatIfAnswer, type WhatIfStart } from './whatif';

self.onmessage = ({ data }: MessageEvent<{ start: WhatIfStart; picks: Picks }>) => {
  const answer: WhatIfAnswer = { odds: forecastEvent(inputWith(data.start, data.picks)) };
  self.postMessage(answer);
};
