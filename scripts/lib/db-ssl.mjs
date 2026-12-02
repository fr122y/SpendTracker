import fs from 'node:fs'

// TLS options for database scripts: encrypt and verify the server certificate
// chain and host name against the pinned Supabase root CA (certs/README.md).
const ca = fs.readFileSync(
  new URL('../../certs/supabase-root-2021-ca.crt', import.meta.url),
  'utf-8'
)

export const dbSsl = { ca, rejectUnauthorized: true }
