CREATE TABLE "SentNotification" (
    "ownerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SentNotification_pkey" PRIMARY KEY ("ownerId","key")
);
ALTER TABLE "WorkerHeartbeat" ADD COLUMN "notifications" BOOLEAN NOT NULL DEFAULT false;
