-- Fixed-window counters for sign-in, password reset and email verification rate limits (T-069). "key" is a SHA-256 hex of bucket and normalised subject, so no email address is stored. Rows older than a day are deleted opportunistically by the application; the index keeps that delete cheap. Every statement is safe to rerun by hand (IF NOT EXISTS).
CREATE TABLE IF NOT EXISTS "rate_limit_counter" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer NOT NULL,
	"windowStart" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "rate_limit_counter_window_idx" ON "rate_limit_counter" ("windowStart");
