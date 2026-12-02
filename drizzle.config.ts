import * as fs from 'fs'
import * as path from 'path'

import { defineConfig } from 'drizzle-kit'

// Load .env.local manually — drizzle-kit only picks up .env by default.
const envPath = path.resolve(process.cwd(), '.env.local')
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf-8').split('\n')
  for (const line of lines) {
    const match = line.match(/^([^#=]+)=(.*)$/)
    if (match) {
      const key = match[1].trim()
      const value = match[2].trim().replace(/^["']|["']$/g, '')
      if (!process.env[key]) process.env[key] = value
    }
  }
}

// drizzle-kit requires a direct connection (not pgBouncer pooler).
// Use DIRECT_URL for migrations, DATABASE_URL (pooler) is for the app runtime.
// The url form of dbCredentials takes no TLS options, so the URL is split into
// fields to pass `ssl`: encrypt and verify the server certificate chain and
// host name against the pinned Supabase root CA (certs/README.md).
const dbUrl = new URL(process.env.DIRECT_URL ?? process.env.DATABASE_URL!)
const ca = fs.readFileSync(
  path.resolve(__dirname, 'certs/supabase-root-2021-ca.crt'),
  'utf-8'
)

export default defineConfig({
  schema: './src/shared/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: {
    host: dbUrl.hostname,
    port: dbUrl.port ? Number(dbUrl.port) : 5432,
    user: decodeURIComponent(dbUrl.username),
    password: decodeURIComponent(dbUrl.password),
    database: decodeURIComponent(dbUrl.pathname.slice(1)) || 'postgres',
    ssl: { ca, rejectUnauthorized: true },
  },
})
