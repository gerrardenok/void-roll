declare const performance: { now: () => number };

/** Seconds that only grow, whatever happens to the clock of the phone. */
export const now = (): number => performance.now() / 1000;
export const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
