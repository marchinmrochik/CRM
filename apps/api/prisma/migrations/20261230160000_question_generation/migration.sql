-- CreateEnum
CREATE TYPE "QuestionJobState" AS ENUM ('running', 'paused', 'finished', 'cancelled');

-- AlterTable
ALTER TABLE "AnswerAttempt" ADD COLUMN     "missed" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "QuestionReview" ADD COLUMN     "lastMissed" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "AnswerDraft" (
    "questionId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "repetition" INTEGER NOT NULL,
    "answer" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnswerDraft_pkey" PRIMARY KEY ("questionId")
);

-- CreateTable
CREATE TABLE "QuestionJob" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "language" "StudyLanguage" NOT NULL,
    "state" "QuestionJobState" NOT NULL DEFAULT 'running',
    "runId" TEXT,
    "fallback" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "QuestionJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionJobTopic" (
    "jobId" TEXT NOT NULL,
    "technologyId" TEXT NOT NULL,
    "level" "StudyLevel" NOT NULL,
    "position" INTEGER NOT NULL,
    "target" INTEGER NOT NULL,
    "created" INTEGER NOT NULL DEFAULT 0,
    "repeated" INTEGER NOT NULL DEFAULT 0,
    "batches" INTEGER NOT NULL DEFAULT 0,
    "finished" BOOLEAN NOT NULL DEFAULT false,
    "subtopics" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "QuestionJobTopic_pkey" PRIMARY KEY ("jobId","technologyId")
);

-- CreateIndex
CREATE INDEX "AnswerDraft_ownerId_idx" ON "AnswerDraft"("ownerId");

-- CreateIndex
CREATE INDEX "QuestionJob_ownerId_createdAt_idx" ON "QuestionJob"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "QuestionJobTopic_technologyId_idx" ON "QuestionJobTopic"("technologyId");

-- AddForeignKey
ALTER TABLE "AnswerDraft" ADD CONSTRAINT "AnswerDraft_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionJobTopic" ADD CONSTRAINT "QuestionJobTopic_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "QuestionJob"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionJobTopic" ADD CONSTRAINT "QuestionJobTopic_technologyId_fkey" FOREIGN KEY ("technologyId") REFERENCES "Technology"("id") ON DELETE CASCADE ON UPDATE CASCADE;
