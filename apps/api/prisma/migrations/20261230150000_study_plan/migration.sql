-- CreateEnum
CREATE TYPE "StudyGrade" AS ENUM ('forgot', 'hard', 'good', 'easy');

-- CreateEnum
CREATE TYPE "StudyGrader" AS ENUM ('owner', 'ai');

-- CreateTable
CREATE TABLE "StudyPlan" (
    "ownerId" TEXT NOT NULL,
    "startedOn" DATE NOT NULL,
    "targetDate" DATE NOT NULL,
    "minutesPerDay" INTEGER NOT NULL,
    "minutesPerQuestion" INTEGER NOT NULL,
    "questions" INTEGER NOT NULL,
    "timezone" TEXT NOT NULL,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyPlan_pkey" PRIMARY KEY ("ownerId")
);

-- CreateTable
CREATE TABLE "QuestionReview" (
    "questionId" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "introducedOn" DATE NOT NULL,
    "lastOn" DATE NOT NULL,
    "dueOn" DATE NOT NULL,
    "stability" DOUBLE PRECISION NOT NULL,
    "difficulty" DOUBLE PRECISION NOT NULL,
    "repetitions" INTEGER NOT NULL,
    "lastGrade" "StudyGrade" NOT NULL,
    "lastWording" TEXT NOT NULL,

    CONSTRAINT "QuestionReview_pkey" PRIMARY KEY ("questionId")
);

-- CreateTable
CREATE TABLE "AnswerAttempt" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "repetition" INTEGER NOT NULL,
    "wording" TEXT NOT NULL,
    "answer" TEXT,
    "grade" "StudyGrade" NOT NULL,
    "gradedBy" "StudyGrader" NOT NULL DEFAULT 'owner',
    "answeredOn" DATE NOT NULL,
    "answeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnswerAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "QuestionReview_ownerId_introducedOn_idx" ON "QuestionReview"("ownerId", "introducedOn");

-- CreateIndex
CREATE INDEX "AnswerAttempt_ownerId_answeredOn_idx" ON "AnswerAttempt"("ownerId", "answeredOn");

-- CreateIndex
CREATE UNIQUE INDEX "AnswerAttempt_questionId_repetition_key" ON "AnswerAttempt"("questionId", "repetition");

-- AddForeignKey
ALTER TABLE "QuestionReview" ADD CONSTRAINT "QuestionReview_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnswerAttempt" ADD CONSTRAINT "AnswerAttempt_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
