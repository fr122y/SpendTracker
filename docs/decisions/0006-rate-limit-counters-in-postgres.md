# 0006. Keep Rate-Limit Counters in Postgres

Date: 2026-12-01

## Status

Accepted

## Context

Password sign-in, password-reset requests and verification-email resends had
no rate limit (T-069). The app runs on Vercel serverless functions, which do
not share memory, so an in-process counter is not enough. The app has no cache
service; its only shared store is the Postgres database. The owner asked for
minimal protection now and deferred full protection to the public launch.

## Decision

Keep the counters in one table of the existing Postgres database
(`rate_limit_counter`):

- the key is a SHA-256 hash of the bucket (`login`, `password-reset`,
  `email-verification`) and subject (normalised email or user id), so the
  table holds no email addresses;
- a fixed window per key, computed with the application clock, and one atomic
  upsert per event that returns the count;
- expired rows are deleted opportunistically on write, without a cron job; a
  failed cleanup is logged and does not affect the request;
- sign-in counts every attempt per email only, without IP, before the password
  is checked: five attempts within 15 minutes, cleared by a successful
  sign-in; reset requests five per 15 minutes per email
  (the reset link lifetime); verification resends five
  per hour per user;
- a counter error while counting a sign-in attempt refuses the sign-in
  (fail-closed); a failure to clear the counter after a correct password is
  logged and the user is signed in.

## Consequences

- No new service, secret or cost. A counted request makes one upsert and one
  best-effort cleanup delete; a successful sign-in adds one delete of its key.
- A third party who knows an address can block its sign-in for 15 minutes by
  submitting wrong passwords, and renew the block. The owner accepted this
  risk for now.
- Reset requests use a 15-minute window equal to the reset link lifetime
  (owner decision, 2026-12-01). A third party can use up an address's five
  requests, but their emails reach the address holder and a refused request
  leaves tokens alone, so the latest link stays valid until the window
  restarts. Cost: up to 20 reset emails per hour to one address, accepted
  until the public-launch protections.
- A database outage blocks sign-in, which already needs the database.
- A merge to `main` deploys Production, so the additive migration must be
  applied to production before the merge.
- Deferred alternatives for the public launch: CAPTCHA, IP-based limits at the
  edge, and a shared cache such as Redis.
