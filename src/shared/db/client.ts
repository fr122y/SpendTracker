import 'server-only'

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema'

type PostgresClient = ReturnType<typeof postgres>

const globalForDb = globalThis as typeof globalThis & {
  __postgresClient?: PostgresClient
}

const client =
  globalForDb.__postgresClient ??
  postgres(process.env.DATABASE_URL!, {
    // prepare: false — the Supabase Supavisor pooler runs in transaction mode
    // (port 6543), where named prepared statements do not survive between
    // transactions. ssl: 'require' — the connection is encrypted with TLS;
    // the certificate chain is not verified yet (Supabase signs with its own CA).
    prepare: false,
    ssl: 'require',
    connect_timeout: 10,
    idle_timeout: 20,
    max_lifetime: 60 * 30,
  })

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__postgresClient = client
}

export const db = drizzle(client, { schema })
