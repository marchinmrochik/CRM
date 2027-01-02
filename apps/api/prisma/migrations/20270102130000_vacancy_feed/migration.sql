CREATE TYPE "FeedState" AS ENUM ('new', 'taken', 'passed');

-- Advertisements from the feed wait here for a decision and are deleted some time later.
CREATE TABLE "FeedItem" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "salary" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "state" "FeedState" NOT NULL DEFAULT 'new',
    "reason" TEXT,
    "decidedAt" TIMESTAMP(3),
    "seenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FeedItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FeedItem_ownerId_key_key" ON "FeedItem"("ownerId", "key");
CREATE INDEX "FeedItem_ownerId_state_createdAt_idx" ON "FeedItem"("ownerId", "state", "createdAt");

-- The demo has its own feed, which disappears with it.
CREATE OR REPLACE FUNCTION erase_demo() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM "FeedItem" WHERE "ownerId" = 'demo';
  DELETE FROM "Question" WHERE "ownerId" = 'demo';
  DELETE FROM "QuestionJob" WHERE "ownerId" = 'demo';
  DELETE FROM "MockInterview" WHERE "ownerId" = 'demo';
  DELETE FROM "StudyPlan" WHERE "ownerId" = 'demo';
  DELETE FROM "StudySelection" WHERE "ownerId" = 'demo';
  DELETE FROM "EnglishCard" WHERE "ownerId" = 'demo';
  DELETE FROM "Direction" WHERE "ownerId" = 'demo';
  DELETE FROM "Technology" WHERE "ownerId" = 'demo';
  DELETE FROM "Application" WHERE "ownerId" = 'demo';
  UPDATE "ResumeDraft" SET "parentVersionId" = NULL WHERE "ownerId" = 'demo';
  UPDATE "ResumeVersion" SET "parentVersionId" = NULL WHERE "ownerId" = 'demo';
  DELETE FROM "ResumeVersion" WHERE "ownerId" = 'demo';
  DELETE FROM "ResumeDraft" WHERE "ownerId" = 'demo';
  DELETE FROM "ResumeArtifact" WHERE "ownerId" = 'demo';
  DELETE FROM "Vacancy" WHERE "ownerId" = 'demo';
  DELETE FROM "Company" WHERE "ownerId" = 'demo';
  DELETE FROM "CandidateProfile" WHERE "ownerId" = 'demo';
  DELETE FROM "OperationRun" WHERE "ownerId" = 'demo';
  DELETE FROM "SentNotification" WHERE "ownerId" = 'demo';
  DELETE FROM "Setting" WHERE "ownerId" = 'demo';
END $$;
