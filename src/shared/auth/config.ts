import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'

import type { NextAuthConfig } from 'next-auth'

/**
 * Absolute session lifetime, counted from sign-in (the token's `sat` claim).
 * Sliding renewal never extends it: the user signs in again after it.
 */
export const SESSION_MAX_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000

/** How far a creation time may lie ahead of this server's clock. */
const SESSION_CLOCK_SKEW_MS = 5 * 60 * 1000

/**
 * Whether a session created at `sat` (ms) is still inside its absolute
 * lifetime. A missing or malformed `sat` (tokens issued before the claim
 * existed) fails. Edge-safe: no database, no Node.js APIs.
 */
export function isWithinSessionLifetime(sat: unknown, now: number): boolean {
  return (
    typeof sat === 'number' &&
    Number.isFinite(sat) &&
    sat <= now + SESSION_CLOCK_SKEW_MS &&
    now - sat < SESSION_MAX_LIFETIME_MS
  )
}

export default {
  providers: [
    Google,
    Credentials({
      credentials: {},
      authorize: async () => null,
    }),
  ],
  pages: {
    signIn: '/login',
    error: '/login',
  },
  callbacks: {
    // Edge middleware only: `index.ts` replaces these callbacks with the
    // Node.js ones, which stamp `sat` at sign-in and check it too. `null`
    // drops the session, so the middleware redirects to /login.
    jwt({ token }) {
      return isWithinSessionLifetime(token.sat, Date.now()) ? token : null
    },
  },
} satisfies NextAuthConfig
