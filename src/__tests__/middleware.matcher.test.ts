import fs from 'fs'
import path from 'path'

import { tryToParsePath } from 'next/dist/lib/try-to-parse-path'

// middleware.ts calls NextAuth at import; only `config` is under test here.
jest.mock('next-auth', () => ({
  __esModule: true,
  default: () => ({ auth: (handler: unknown) => handler }),
}))
jest.mock('@/shared/auth/config', () => ({ __esModule: true, default: {} }))

import { config } from '../middleware'

// Mirrors get-page-static-info.js in Next.js (no i18n, no basePath), so the
// test judges the pattern by the regex Next.js actually compiles.
function compileMatcher(source: string): RegExp {
  const wrapped = `/:nextData(_next/data/[^/]{1,})?${source}{(\\.json)}?`
  const { regexStr } = tryToParsePath(wrapped)
  if (!regexStr) throw new Error(`Matcher did not compile: ${source}`)
  return new RegExp(regexStr)
}

describe('middleware matcher', () => {
  const regex = compileMatcher(config.matcher[0])

  it.each([
    '/api/cron/account-email-outbox',
    '/icon.svg',
    '/apple-icon.png',
    '/favicon.ico',
    '/api/auth/session',
    '/api/webhooks/resend',
  ])('does not run on %s', (url) => {
    expect(regex.test(url)).toBe(false)
  })

  // Exclusions are anchored so that look-alike paths stay behind auth.
  it.each([
    '/',
    '/account',
    '/login',
    '/api/expenses/flush-deletes',
    '/api/cronx',
    '/icon.svgx',
    '/apple-icon.pngx',
  ])('runs on %s', (url) => {
    expect(regex.test(url)).toBe(true)
  })

  // Every API route must sit in one of these lists, so a new route forces a
  // decision about whether the session check applies to it.
  const gatedApiRoutes = ['/api/expenses/flush-deletes']
  const excludedApiRoutes = [
    '/api/auth/[...nextauth]',
    '/api/webhooks/resend',
    '/api/cron/account-email-outbox',
  ]

  it('classifies every route under src/app/api', () => {
    const apiDir = path.join(__dirname, '..', 'app', 'api')
    const found = fs
      .readdirSync(apiDir, { recursive: true, encoding: 'utf8' })
      .filter((file) => path.basename(file) === 'route.ts')
      .map((file) => `/api/${path.dirname(file).split(path.sep).join('/')}`)
      .sort()

    expect(found).toEqual([...gatedApiRoutes, ...excludedApiRoutes].sort())
  })

  // A catch-all segment is tested with a sample value in its place.
  const toSamplePath = (route: string) =>
    route.replace(/\[\.\.\.[^\]]+\]/, 'session')

  it.each(gatedApiRoutes)('runs on API route %s', (route) => {
    expect(regex.test(toSamplePath(route))).toBe(true)
  })

  it.each(excludedApiRoutes)('does not run on API route %s', (route) => {
    expect(regex.test(toSamplePath(route))).toBe(false)
  })
})
