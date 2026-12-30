'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';

import type { PollStore } from '@/lib/wrb/live';

/** Runs a PollStore for as long as the component is there. The store is made once. */
export function usePoll<T>(make: () => PollStore<T>) {
  const [store] = useState(make);
  useEffect(() => { store.start(); return () => store.stop(); }, [store]);
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}
