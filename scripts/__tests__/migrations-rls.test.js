import fs from 'fs'
import path from 'path'

/**
 * Guard for Supabase API exposure (T-079): every table in `public` keeps RLS
 * enabled. 0021 enables it on all existing tables; any later migration that
 * creates a table must enable RLS on it in the same file.
 */

const DRIZZLE_DIR = path.resolve(__dirname, '../../drizzle')
const RLS_BASELINE = 21

// TEMP/TEMPORARY tables are left out on purpose: they live in a session schema, not in public.
const CREATE_TABLE =
  /CREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:"?public"?\.)?"?([A-Za-z_][\w$]*)"?/gi

function stripComments(sql) {
  return sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[^\n]*/g, '')
}

/** Tables created in `sql` that are not given `ENABLE ROW LEVEL SECURITY` in the same SQL. */
function tablesWithoutRls(sql) {
  const code = stripComments(sql)
  const created = [...code.matchAll(CREATE_TABLE)].map((m) => m[1])
  return created.filter((name) => {
    const enable = new RegExp(
      `ALTER\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?(?:ONLY\\s+)?(?:"?public"?\\.)?"?${name}"?\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY`,
      'i'
    )
    return !enable.test(code)
  })
}

const migrationNumber = (file) => Number.parseInt(file, 10)
const sqlFiles = fs
  .readdirSync(DRIZZLE_DIR)
  .filter((f) => /^\d+_.*\.sql$/.test(f))
const read = (file) => fs.readFileSync(path.join(DRIZZLE_DIR, file), 'utf-8')

describe('RLS guard matcher', () => {
  it('accepts a table that enables RLS in the same file', () => {
    const sql = `CREATE TABLE IF NOT EXISTS "widget" ("id" text PRIMARY KEY);
--> statement-breakpoint
ALTER TABLE "widget" ENABLE ROW LEVEL SECURITY;`
    expect(tablesWithoutRls(sql)).toEqual([])
  })

  it('reports a table created without RLS', () => {
    const sql = `CREATE TABLE "widget" ("id" text PRIMARY KEY);
--> statement-breakpoint
CREATE TABLE "gadget" ("id" text PRIMARY KEY);
ALTER TABLE "gadget" ENABLE ROW LEVEL SECURITY;`
    expect(tablesWithoutRls(sql)).toEqual(['widget'])
  })

  it('does not count RLS mentioned only in a comment', () => {
    const sql = `CREATE TABLE "widget" ("id" text);
-- ALTER TABLE "widget" ENABLE ROW LEVEL SECURITY;`
    expect(tablesWithoutRls(sql)).toEqual(['widget'])
  })

  it('reports an unlogged table created without RLS', () => {
    const sql = `CREATE UNLOGGED TABLE IF NOT EXISTS "cache" ("id" text);`
    expect(tablesWithoutRls(sql)).toEqual(['cache'])
  })

  it('ignores temporary tables', () => {
    const sql = `CREATE TEMP TABLE "scratch" ("id" text);
CREATE TEMPORARY TABLE "scratch2" ("id" text);`
    expect(tablesWithoutRls(sql)).toEqual([])
  })
})

describe('migrations after the RLS baseline', () => {
  const later = sqlFiles.filter((f) => migrationNumber(f) > RLS_BASELINE)

  it.each(later.length ? later : [null])(
    '%s enables RLS on every table it creates',
    (file) => {
      if (file === null) return
      expect(tablesWithoutRls(read(file))).toEqual([])
    }
  )
})

describe('0021 RLS baseline migration', () => {
  const file = sqlFiles.find((f) => migrationNumber(f) === RLS_BASELINE)

  it('exists', () => {
    expect(file).toBeDefined()
  })

  const code = () => stripComments(read(file))

  it('enables RLS on every table in public through a loop', () => {
    expect(code()).toMatch(/DO\s+\$\$/)
    expect(code()).toMatch(/pg_class|pg_tables/)
    expect(code()).toMatch(/ENABLE\s+ROW\s+LEVEL\s+SECURITY/i)
  })

  it('revokes table and sequence privileges from anon and authenticated', () => {
    expect(code()).toMatch(
      /REVOKE\s+ALL\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+public\s+FROM\s+anon,\s*authenticated/i
    )
    expect(code()).toMatch(
      /REVOKE\s+ALL\s+ON\s+ALL\s+SEQUENCES\s+IN\s+SCHEMA\s+public\s+FROM\s+anon,\s*authenticated/i
    )
  })

  it.each(['TABLES', 'SEQUENCES', 'FUNCTIONS'])(
    'cleans default privileges of postgres on %s',
    (kind) => {
      expect(code()).toMatch(
        new RegExp(
          `ALTER\\s+DEFAULT\\s+PRIVILEGES\\s+FOR\\s+ROLE\\s+postgres\\s+IN\\s+SCHEMA\\s+public\\s+REVOKE\\s+ALL\\s+ON\\s+${kind}\\s+FROM\\s+anon,\\s*authenticated`,
          'i'
        )
      )
    }
  )

  it('does not force RLS, add policies or touch service_role', () => {
    expect(code()).not.toMatch(/FORCE/i)
    expect(code()).not.toMatch(/CREATE\s+POLICY/i)
    expect(code()).not.toMatch(/service_role/i)
  })
})
