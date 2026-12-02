import crypto from 'crypto'
import fs from 'fs'
import path from 'path'

/**
 * Guard for database TLS (T-072): every connection verifies the server
 * certificate against the pinned Supabase root CA. Files are read as text;
 * the ESM-only `postgres` driver and the `.mjs` scripts are not loaded.
 */

const ROOT = path.resolve(__dirname, '../..')
const CERT_PATH = path.join(ROOT, 'certs/supabase-root-2021-ca.crt')
const TS_CONSTANT_PATH = path.join(ROOT, 'src/shared/db/supabase-root-ca.ts')
const SSL_MODULE = 'scripts/lib/db-ssl.mjs'
const APP_CLIENT = 'src/shared/db/client.ts'
const EXPECTED_FINGERPRINT =
  '80:70:25:AD:50:D4:ED:21:9D:2C:9C:7D:29:9C:00:4F:82:4E:B0:0C:F7:F6:5A:FE:F6:07:D0:7B:72:E6:CA:FA'

const read = (file) => fs.readFileSync(path.resolve(ROOT, file), 'utf-8')

const SKIP_DIRS = new Set(['node_modules', '__tests__'])
const CODE_FILE = /\.(?:[cm]?js|tsx?)$/

function listCode(dir) {
  return fs
    .readdirSync(path.join(ROOT, dir), { withFileTypes: true })
    .flatMap((entry) => {
      const rel = path.posix.join(dir, entry.name)
      if (entry.isDirectory())
        return SKIP_DIRS.has(entry.name) ? [] : listCode(rel)
      return CODE_FILE.test(entry.name) ? [rel] : []
    })
}

const connectionFiles = ['src', 'scripts']
  .flatMap(listCode)
  .filter((file) => /\bpostgres\(/.test(read(file)))

/** The `ssl:` values in the option objects of the file's `postgres(` calls. */
function sslValues(code) {
  return [...code.matchAll(/\bssl\s*:\s*([^\n]+?),?\s*$/gm)].map((m) =>
    m[1].replace(/\s+/g, ' ').trim()
  )
}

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

describe(SSL_MODULE, () => {
  // Jest here cannot import .mjs without config changes, so the text is checked.
  const code = read(SSL_MODULE)

  it('reads the pinned certificate file', () => {
    expect(code).toMatch(
      /readFileSync\(\s*new URL\(\s*'\.\.\/\.\.\/certs\/supabase-root-2021-ca\.crt'/
    )
  })

  it('exports exactly { ca, rejectUnauthorized: true }', () => {
    expect(code).toMatch(
      /export const dbSsl = \{ ca, rejectUnauthorized: true \}/
    )
    expect(code).not.toMatch(/rejectUnauthorized\s*:\s*false/)
    expect(code).not.toMatch(/checkServerIdentity/)
  })
})

describe('drizzle.config.ts', () => {
  // drizzle-kit takes TLS options only in the host form of dbCredentials.
  const code = read('drizzle.config.ts')

  it('reads the pinned certificate file', () => {
    expect(code).toMatch(/'certs\/supabase-root-2021-ca\.crt'/)
  })

  it('verifies the certificate chain', () => {
    expect(sslValues(code)).toEqual(['{ ca, rejectUnauthorized: true }'])
    expect(code).not.toMatch(/\burl\s*:/)
    expect(code).not.toMatch(/rejectUnauthorized\s*:\s*false/)
  })
})

describe('database connections', () => {
  it('discovers the app client and the scripts', () => {
    expect(connectionFiles).toContain(APP_CLIENT)
    expect(
      connectionFiles.filter((f) => f.startsWith('scripts/')).length
    ).toBeGreaterThan(0)
  })

  it.each(connectionFiles)('%s verifies the certificate chain', (file) => {
    const code = read(file)
    const calls = code.match(/\bpostgres\(/g).length
    const values = sslValues(code)

    if (file === APP_CLIENT) {
      expect(code).toMatch(
        /import \{ SUPABASE_ROOT_CA \} from '\.\/supabase-root-ca'/
      )
      expect(values).toEqual(
        Array(calls).fill('{ ca: SUPABASE_ROOT_CA, rejectUnauthorized: true }')
      )
    } else if (file.startsWith('scripts/') && file !== SSL_MODULE) {
      expect(code).toMatch(/import \{ dbSsl \} from '\.\/lib\/db-ssl\.mjs'/)
      expect(values).toEqual(Array(calls).fill('dbSsl'))
    } else {
      throw new Error(
        `${file}: unexpected postgres( call outside the guarded files`
      )
    }
  })
})
