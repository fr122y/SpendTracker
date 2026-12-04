-- Indexes for the per-user reads of the dashboard (T-076). Without them every getExpenses call, the project cash check under the project row lock, getProjects and the savings buckets read their whole table. "expense" (userId, date) serves the personal scope of getExpenses and its ORDER BY date; (sharedBudgetId) serves the shared scope and the ON DELETE SET NULL of shared budgets; (projectId) serves the cash check, deleteProject and the foreign key 0023 adds. "project" and "allocation_bucket" are always read by "userId".
-- Plain CREATE INDEX, not CONCURRENTLY: the runner wraps the file in a transaction. Each build holds a SHARE lock on its table until the file commits, so writes to these tables wait for a moment while reads go on. Every statement is safe to rerun (IF NOT EXISTS).
CREATE INDEX IF NOT EXISTS "expense_user_date_idx" ON "expense" USING btree ("userId", "date");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expense_shared_budget_idx" ON "expense" USING btree ("sharedBudgetId");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "expense_project_idx" ON "expense" USING btree ("projectId");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "project_user_idx" ON "project" USING btree ("userId");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "allocation_bucket_user_idx" ON "allocation_bucket" USING btree ("userId");
