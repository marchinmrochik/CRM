-- CreateEnum
CREATE TYPE "MockMode" AS ENUM ('ai', 'bank');

-- CreateEnum
CREATE TYPE "MockState" AS ENUM ('active', 'paused', 'finished');

-- CreateTable
CREATE TABLE "MockInterview" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "mode" "MockMode" NOT NULL,
    "state" "MockState" NOT NULL DEFAULT 'active',
    "level" "StudyLevel" NOT NULL,
    "language" "StudyLanguage" NOT NULL,
    "title" TEXT NOT NULL,
    "vacancyId" TEXT,
    "description" TEXT NOT NULL DEFAULT '',
    "topics" JSONB NOT NULL,
    "questionLimit" INTEGER NOT NULL,
    "minutes" INTEGER NOT NULL,
    "spentSeconds" INTEGER NOT NULL DEFAULT 0,
    "resumedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "MockInterview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MockTurn" (
    "interviewId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "followUp" BOOLEAN NOT NULL DEFAULT false,
    "technologyId" TEXT,
    "topic" TEXT NOT NULL,
    "question" TEXT NOT NULL,
    "keyPoints" TEXT[],
    "questionId" TEXT,
    "answer" TEXT,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),

    CONSTRAINT "MockTurn_pkey" PRIMARY KEY ("interviewId","position")
);

-- CreateIndex
CREATE INDEX "MockInterview_ownerId_createdAt_idx" ON "MockInterview"("ownerId", "createdAt");

-- AddForeignKey
ALTER TABLE "MockTurn" ADD CONSTRAINT "MockTurn_interviewId_fkey" FOREIGN KEY ("interviewId") REFERENCES "MockInterview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

