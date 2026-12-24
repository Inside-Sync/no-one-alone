/**
 * Switch and address of the "Safety calls" page: the family member's live view of InsideSync AI safety call alerts.
 *
 * The page (`/safety-call`, linked from nowhere in the demo) exists only when `VITE_INSIDESYNC_API_URL` names the InsideSync backend (for local work
 * `/insidesync-api`, which the dev server proxies, see vite.config.ts). Without it the public demo is unchanged.
 * The value must not be the demo's own core-api (`/api...`), so an empty value or one that starts with `/api` is refused.
 * Read at call time, so tests can switch it with `vi.stubEnv`.
 */
const DEMO_API_PREFIX = '/api'

/** The base URL of the InsideSync API without a trailing slash, or null when the page is off or the value is refused. */
export function insideSyncApiBase(): string | null {
  const raw = String(import.meta.env?.VITE_INSIDESYNC_API_URL ?? '').trim()
  if (raw === '' || raw.startsWith(DEMO_API_PREFIX)) return null
  return raw.replace(/\/+$/, '')
}

/** True when the Safety calls page is on. */
export const safetyCallsOn = (): boolean => insideSyncApiBase() !== null

/** The address of the Safety calls page. */
export const SAFETY_PATH = '/safety-call'

/** True when `pathname` is the Safety calls page (a trailing slash is fine) and the page is on. */
export const isSafetyPath = (pathname: string): boolean => safetyCallsOn() && pathname.replace(/\/+$/, '') === SAFETY_PATH
