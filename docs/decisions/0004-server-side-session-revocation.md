# 0004. Check JWT Sessions Against the Database

Date: 2026-10-20

## Status

Accepted; amended 2026-12-01 (see
[Amendment 2026-12-01](#amendment-2026-12-01-absolute-session-lifetime))

## Context

Sessions are stateless JWTs (`session: { strategy: 'jwt' }`) valid for 30
days (a sliding window; the amendment below adds a 90-day absolute limit).
Signing out only cleared the browser cookie, so a copy of the token kept
working until it expired, and a password change left other devices signed in
(T-064). The owner decided on 2026-10-20 to keep the 30-day lifetime, end the
current session on sign-out, and end all other sessions on a password change.

The edge middleware cannot query the database, and each query costs about
150 ms while the dashboard already runs about 10 sequential Server Actions
(T-028).

## Decision

Keep JWT sessions and add a server-side check in the Node.js `jwt` callback:

- each token carries a random session id (`sid`) and the user's session
  version (`sv`);
- sign-out records the `sid` in `revoked_session` until the token expires
  (superseded: until the session's absolute lifetime ends, see the
  amendment);
- a password change or reset increments `user.sessionVersion`; the session
  that changed the password adopts the new version;
- page loads of /, /account, and /login, the password change, and the
  client's session probe `GET /api/auth/session` check at once (one indexed
  query); Server Actions query at most every 5 minutes per token (token
  `checkedAt` plus an in-memory cache per server instance), and a session an
  instance saw rejected is refused there without a query;
- the edge middleware keeps checking only the signature and expiry, and no
  longer redirects a signed-in visit to /login: the login page does it after
  the database check.

## Consequences

- A sign-out or password change takes effect at once on the next page load
  and session probe, and within 5 minutes for Server Actions of an already
  open page; the first rejected action makes the client probe and go to the
  login page.
- A rejected Server Action still throws `Unauthorized`, logged as a 500.
- One query per page load of /, /account, /login, per session probe, at
  sign-in, and per token every 5 minutes per instance for Server Actions.
- Tokens issued before this change have no `sid` and are rejected: every user
  signs in once more after the release.
- A database error during the check keeps the session, so an outage does not
  sign everyone out.
- Database sessions (`strategy: 'database'`) remain the alternative if an
  immediate effect everywhere becomes necessary.

## Amendment 2026-12-01: absolute session lifetime

### Context

The 30-day `maxAge` is a sliding window: every request re-signs the JWT with a
new `exp` and `iat`, so an active session, including a stolen copy, never
expired. Revocation rows were kept until the revoked token's `exp`, so a
copy renewed after that could outlive its own revocation row (T-069).

### Decision

- Each session lives at most 90 days from sign-in
  (`SESSION_MAX_LIFETIME_MS` in `src/shared/auth/config.ts`). The 30-day
  sliding window stays; it now applies inside that limit.
- At sign-in the token gets `sat`, its creation time in milliseconds. Renewals
  copy it unchanged; only a new sign-in sets it. `iat` is not used, because
  every renewal rewrites it.
- The Node.js `jwt` callback rejects a token whose `sat` is missing, not a
  finite number, more than 5 minutes ahead of the server clock, or at least
  90 days old (`now - sat >= limit` is rejected, so exactly 90 days fails). The
  check runs before the database query and the re-check window, so a fresh
  `checkedAt` does not keep an old session alive.
- Sign-out keeps the `revoked_session` row until `sat + 90 days`, not the
  token's `exp`; past that time the token is rejected by its age anyway. The
  in-memory list of rejected sessions uses the same horizon.
- The edge middleware runs the same age check (`isWithinSessionLifetime`) in
  the `jwt` callback of `config.ts`, without the database or Node.js APIs. A
  failed check drops the session, so the middleware redirects to
  `/login?callbackUrl=...` and answers a Server Action with 401, the existing
  expired-session path.

### Consequences

- Tokens issued before this change have no `sat` and are rejected, the same
  way as tokens without `sid` above: every user signs in once more after the
  release.
- An active user signs in again every 90 days.
- The edge check guarantees only the age limit and the presence of `sat`; it
  does not see revocation or password changes, which the Node.js check still
  enforces. The cookie's own expiry can lie past `sat + 90 days`; the token is
  refused there anyway.
- A server clock up to 5 minutes behind the issuing one still accepts a new
  token; the age boundary itself shifts by the clock difference between
  servers.
