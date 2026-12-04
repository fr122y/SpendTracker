-- Database guards for two expense invariants the code already keeps (T-076). "projectId" gets a foreign key to "project" with ON DELETE RESTRICT: deleteProject deletes the project's operations before the project in one transaction, so it keeps working, while any other path that would leave an operation with a missing project fails. "operationType" gets a CHECK on the four values the code writes: 'expense', 'project_withdrawal', 'project_return', 'pocket_transfer' (MoneyOperationType in src/shared/types).
-- The migration does not clean data (owner decision). The DO blocks count offending rows and raise an error with the count, so the runner's transaction rolls back and the ledger row is not written; the constraints are added validated for the same reason. Adding them locks "expense" (ACCESS EXCLUSIVE) and "project" (SHARE ROW EXCLUSIVE) while both are scanned. Every statement is safe to rerun (DROP CONSTRAINT IF EXISTS before ADD).
DO $$
DECLARE
	orphan_count bigint;
BEGIN
	SELECT count(*) INTO orphan_count
	FROM "expense" e
	WHERE e."projectId" IS NOT NULL
		AND NOT EXISTS (SELECT 1 FROM "project" p WHERE p."id" = e."projectId");
	IF orphan_count > 0 THEN
		RAISE EXCEPTION 'expense rows linked to a missing project: %', orphan_count;
	END IF;
END
$$;
--> statement-breakpoint
DO $$
DECLARE
	unknown_count bigint;
BEGIN
	SELECT count(*) INTO unknown_count
	FROM "expense"
	WHERE "operationType" NOT IN ('expense', 'project_withdrawal', 'project_return', 'pocket_transfer');
	IF unknown_count > 0 THEN
		RAISE EXCEPTION 'expense rows with an unknown operationType: %', unknown_count;
	END IF;
END
$$;
--> statement-breakpoint
ALTER TABLE "expense" DROP CONSTRAINT IF EXISTS "expense_projectId_project_id_fk";
--> statement-breakpoint
ALTER TABLE "expense" ADD CONSTRAINT "expense_projectId_project_id_fk" FOREIGN KEY ("projectId") REFERENCES "public"."project"("id") ON DELETE restrict ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "expense" DROP CONSTRAINT IF EXISTS "expense_operation_type_check";
--> statement-breakpoint
ALTER TABLE "expense" ADD CONSTRAINT "expense_operation_type_check" CHECK ("operationType" IN ('expense', 'project_withdrawal', 'project_return', 'pocket_transfer'));
