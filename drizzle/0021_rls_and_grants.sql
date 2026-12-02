-- Close the Supabase Data API path to application tables (T-079). Data API is disabled by the owner in the Supabase dashboards, outside this repository, and this migration does not verify it; this migration is the second layer. It enables RLS on every table in schema "public" (found at run time, no fixed list), revokes table and sequence privileges from the API roles "anon" and "authenticated", and removes the default privileges "postgres" would grant them on future tables, sequences and functions. With RLS on and no policies, "anon" and "authenticated" see no rows even if a grant returns. The app and the migration runner connect as "postgres", which owns the tables and has BYPASSRLS, so they keep full access; RLS is not FORCEd for that reason. Policies are intentionally absent: the app never queries as an API role. "service_role", schema USAGE and the defaults of "supabase_admin" are left as they are. Every statement is idempotent and safe to rerun. Any later migration that creates a table must enable RLS on it in the same file (guarded by scripts/__tests__/migrations-rls.test.js).
DO $$
DECLARE
	t record;
BEGIN
	FOR t IN
		SELECT n.nspname, c.relname
		FROM pg_class c
		JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
	LOOP
		EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.nspname, t.relname);
	END LOOP;
END
$$;
--> statement-breakpoint
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
