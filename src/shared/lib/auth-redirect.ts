// A browser strips tab/newline and reads `\` as `/`, so `/\evil.com` leaves
// the site. Parsing with the same WHATWG rules against a dummy origin catches
// every such form instead of enumerating them.
const CALLBACK_BASE = 'http://callback.invalid'

export function getSafeCallbackUrl(
  callbackUrl: string | null | undefined,
  fallback = '/'
): string {
  if (!callbackUrl?.startsWith('/')) return fallback

  const result = resolveSameSite(callbackUrl)
  // Dot segments can collapse into a `//host` path on the base origin
  // (`/..//evil.com`), which a browser then reads as another host.
  if (!result || !/^\/(?![/\\])/.test(result)) return fallback

  // The returned string must survive the same check on its own, so any
  // future normalisation trick fails closed instead of leaking out.
  if (resolveSameSite(result) === null) return fallback

  return result
}

function resolveSameSite(value: string): string | null {
  let resolved: URL
  try {
    resolved = new URL(value, CALLBACK_BASE)
  } catch {
    return null
  }
  if (resolved.origin !== CALLBACK_BASE) return null
  return `${resolved.pathname}${resolved.search}${resolved.hash}`
}

/** `/login`, with `callbackUrl` leading back to any page other than `/`. */
export function getLoginPath({
  pathname,
  search,
}: {
  pathname: string
  search: string
}): string {
  const target = `${pathname}${search}`
  if (target === '/') return '/login'
  return `/login?${new URLSearchParams({ callbackUrl: target }).toString()}`
}
