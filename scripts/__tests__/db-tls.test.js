import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

/**
 * Guard for database TLS (T-072): every connection verifies the server
 * certificate against the pinned Supabase root CA. Files are read as text;
 * the ESM-only `postgres` driver is not loaded.
 */

const ROOT = path.resolve(__dirname, '../..')
const CERT_PATH = path.join(ROOT, 'certs/supabase-root-2021-ca.crt')
const TS_CONSTANT_PATH = path.join(ROOT, 'src/shared/db/supabase-root-ca.ts')
const EXPECTED_FINGERPRINT =
  '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'

const CONNECTION_FILES = [
  'src/shared/db/client.ts',
  'scripts/db-migrate.mjs',
  'scripts/db-migration-preflight.mjs',
  'scripts/backfill-keyword-mappings.mjs',
  'scripts/backfill-layout-config.mjs',
]

const read = (file) => fs.readFileSync(file, 'utf-8')

describe('Supabase root CA', () => {
  it('TS constant equals the certificate file', () => {
    const source = read(TS_CONSTANT_PATH)
    const match = source.match(
      /`(-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----)\s*`/
    )
    expect(match).not.toBeNull()
    expect(match[1].trimEnd()).toBe(read(CERT_PATH).trimEnd())
  })

  it('certificate is the recorded CA', () => {
    const cert = new crypto.X509Certificate(read(CERT_PATH))
    expect(cert.fingerprint256).toBe(EXPECTED_FINGERPRINT)
    expect(cert.ca).toBe(true)
  })
})

describe.each(CONNECTION_FILES)('%s', (file) => {
  const code = () => read(path.join(ROOT, file))

  it('does not skip certificate verification', () => {
    expect(code()).not.toMatch(/ssl\s*:\s*['"]require['"]/)
    expect(code()).not.toMatch(/ssl\s*:\s*false/)
    expect(code()).not.toMatch(/rejectUnauthorized\s*:\s*false/)
  })
})
