/**
 * A time limit for one backend call. Without it a stalled connection never fails, so a polled list would stop
 * updating while still looking current.
 */

export const REQUEST_TIMEOUT_MS = 10_000

/** The call took longer than its limit. The request may still have reached the backend. */
export class DeadlineError extends Error {
  constructor() {
    super('InsideSync request timed out')
    this.name = 'DeadlineError'
  }
}

/** Runs `run` with a signal that aborts with `signal` or after `timeoutMs`; rejects with `DeadlineError` on timeout. */
export async function withDeadline<T>(
  run: (signal: AbortSignal) => Promise<T>,
  signal?: AbortSignal | null,
  timeoutMs: number = REQUEST_TIMEOUT_MS,
): Promise<T> {
  const ctrl = new AbortController()
  const handleAbort = () => ctrl.abort()
  if (signal?.aborted) ctrl.abort()
  else signal?.addEventListener('abort', handleAbort)

  let timer: ReturnType<typeof setTimeout> | undefined
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new DeadlineError())
      ctrl.abort()
    }, timeoutMs)
  })
  try {
    return await Promise.race([run(ctrl.signal), deadline])
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', handleAbort)
  }
}
