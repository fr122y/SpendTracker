const PROBE_TIMEOUT_MS = 5000

/**
 * Whether the app's server answers at all. Call it before a library request
 * that navigates away on a network failure instead of rejecting: next-auth's
 * `signIn` sends the tab to `/api/auth/error` when its providers request
 * fails, even with `redirect: false`, so offline the user would land on a
 * browser error page.
 *
 * Probes a static asset: the CDN serves it, the auth middleware does not
 * cover it, and it costs no function time. Any HTTP status counts as
 * reachable; only a failed or timed-out request does not.
 */
export async function isServerReachable(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false
  }

  // AbortController, not AbortSignal.timeout: the default browser targets
  // include versions without the latter.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS)
  try {
    await fetch('/icon.svg', {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    })
    return true
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}
