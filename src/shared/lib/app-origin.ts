import 'server-only'

/**
 * Public origin for links the server puts in emails and invites.
 *
 * Order: `APP_ORIGIN`; on a Vercel Preview only, Vercel's system variables
 * `VERCEL_BRANCH_URL`, then `VERCEL_URL` (hostnames without protocol);
 * localhost outside production. Production without `APP_ORIGIN` throws, even
 * on Vercel. Request headers are never used: a client controls them.
 *
 * @param purpose What the origin is for, named in the error message.
 */
export function getAppOrigin(purpose: string): string {
  const configuredOrigin = process.env.APP_ORIGIN?.trim()

  if (configuredOrigin) {
    return new URL(configuredOrigin).origin
  }

  if (process.env.VERCEL_ENV === 'preview') {
    const previewHost =
      process.env.VERCEL_BRANCH_URL?.trim() || process.env.VERCEL_URL?.trim()

    if (previewHost) {
      return new URL(`https://${previewHost}`).origin
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    return 'http://localhost:3000'
  }

  throw new Error(`APP_ORIGIN is required to generate ${purpose}`)
}
