/**
 * Story clock (contract "Story clock"): every countdown and "minutes since alert" uses
 * `Date.now() + demo.clockOffsetMs`, never the raw client clock. The one place the live flow reads the wall clock.
 */
export const storyNow = (clockOffsetMs: number): number => Date.now() + clockOffsetMs

/**
 * Real wall-clock time, for pages that show real data (the Safety calls page, from the InsideSync backend). Its alerts
 * happen now, not in the story, so their "since" and "last checked" times use the real clock, never the story clock.
 */
export const wallNow = (): number => Date.now()
