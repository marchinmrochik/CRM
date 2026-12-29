-- Result details of an operation: provider, model, shortened text.
ALTER TABLE "OperationRun" ADD COLUMN     "details" JSONB NOT NULL DEFAULT '{}';

-- AI operations are named after their task.
UPDATE "OperationRun" SET "kind" = 'resume.analyze' WHERE "kind" = 'ai_analysis';

-- The owner can cancel an operation.
ALTER TABLE "OperationRun" DROP CONSTRAINT "OperationRun_status_check";
ALTER TABLE "OperationRun" ADD CONSTRAINT "OperationRun_status_check" CHECK ("status" IN ('queued', 'running', 'retrying', 'succeeded', 'failed', 'cancelled'));

-- Providers that the worker can use.
ALTER TABLE "WorkerHeartbeat" ADD COLUMN     "ai" JSONB NOT NULL DEFAULT '{"defaultProvider": "none", "providers": {}}';

-- Owner settings, one row per key.
CREATE TABLE "Setting" (
    "ownerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("ownerId","key")
);
