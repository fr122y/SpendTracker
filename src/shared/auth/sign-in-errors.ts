/**
 * `code` of a credentials sign-in refused for too many failed attempts.
 * Auth.js puts a thrown `CredentialsSignin`'s `code` into the redirect URL,
 * and `signIn(..., { redirect: false })` returns it as `result.code`.
 * Client-safe: no imports.
 */
export const SIGN_IN_RATE_LIMITED_CODE = 'rate_limited'
