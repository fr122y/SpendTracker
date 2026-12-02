import 'server-only'

import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from './schema'
import { SUPABASE_ROOT_CA } from './supabase-root-ca'

type PostgresClient = ReturnType<typeof postgres>

const globalForDb = globalThis as typeof globalThis & {
  __postgresClient?: PostgresClient
}

const client =
  globalForDb.__postgresClient ??
  postgres(process.env.DATABASE_URL!, {
    // prepare: false — the Supabase Supavisor pooler runs in transaction mode
    // (port 6543), where named prepared statements do not survive between
    // transactions. ssl — the connection is encrypted with TLS, and the
    // server certificate chain and host name are verified against the pinned
    // Supabase root CA; a server without such a chain is refused.
    prepare: false,
    ssl: { ca: SUPABASE_ROOT_CA, rejectUnauthorized: true },
    connect_timeout: 10,
    idle_timeout: 20,
    max_lifetime: 60 * 30,
  })

if (process.env.NODE_ENV !== 'production') {
  globalForDb.__postgresClient = client
}

export const db = drizzle(client, { schema })
