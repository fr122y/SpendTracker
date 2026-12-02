# Certificates

`supabase-root-2021-ca.crt` is the Supabase Root 2021 CA, the trust anchor against which the app and the database scripts verify the database server certificate chain and host name. It is a public certificate, not a secret.

- Source: Supabase Dashboard → Database → Settings → SSL Configuration, downloaded by the owner on 2026-12-02.
- Subject: CN=Supabase Root 2021 CA, self-signed.
- SHA-256 fingerprint: `80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA`.
- Valid until 2031-04-26.

Users:

- `src/shared/db/supabase-root-ca.ts` holds the same PEM as a string constant for the app (no file read at runtime on Vercel).
- `scripts/lib/db-ssl.mjs` reads this file for the migration, preflight and backfill scripts.
- `drizzle.config.ts` reads this file for drizzle-kit (`db:studio`, `db:push`).

When Supabase rotates its CA, or before the expiry date, replace this file and the TS constant together and update the fingerprint in this README and in `scripts/__tests__/db-tls.test.js`. Until then every database connection fails.
