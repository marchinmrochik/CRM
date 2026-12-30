-- AlterTable
ALTER TABLE "MockInterview" ADD COLUMN     "reviewEnglish" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "EnglishCard" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "prompt" TEXT,
    "points" TEXT[],
    "draft" TEXT NOT NULL DEFAULT '',
    "repetitions" INTEGER NOT NULL DEFAULT 0,
    "stability" DOUBLE PRECISION,
    "difficulty" DOUBLE PRECISION,
    "lastOn" DATE,
    "dueOn" DATE,
    "lastGrade" "StudyGrade",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnglishCard_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EnglishCard_ownerId_key_key" ON "EnglishCard"("ownerId", "key");

