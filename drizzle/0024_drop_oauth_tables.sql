-- Drop the Auth.js adapter tables left from the Google sign-in removal (T-071, T-076). Sign-in uses Credentials with JWT sessions, so no code reads or writes "account", "session" or "verificationToken"; their definitions leave src/shared/db/schema.ts in the same change. Rows in them are lost; the rollback is to recreate the tables from the definitions removed from schema.ts and restore rows from a backup.
-- No CASCADE: if another object still depends on a table, the drop fails and the transaction rolls back instead of removing that object too. Each drop takes an ACCESS EXCLUSIVE lock on its table and removes the foreign key triggers on "user" until the file commits. Every statement is safe to rerun (IF EXISTS).
DROP TABLE IF EXISTS "account";
--> statement-breakpoint
DROP TABLE IF EXISTS "session";
--> statement-breakpoint
DROP TABLE IF EXISTS "verificationToken";
