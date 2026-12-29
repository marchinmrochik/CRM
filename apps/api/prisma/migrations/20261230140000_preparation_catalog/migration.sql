-- CreateEnum
CREATE TYPE "StudyLevel" AS ENUM ('junior', 'middle', 'senior');

-- CreateEnum
CREATE TYPE "StudyLanguage" AS ENUM ('en', 'ru', 'uk');

-- CreateEnum
CREATE TYPE "QuestionState" AS ENUM ('draft', 'approved');

-- CreateEnum
CREATE TYPE "QuestionOrigin" AS ENUM ('manual', 'ai', 'import');

-- CreateTable
CREATE TABLE "Direction" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "nameUk" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Direction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Technology" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "nameEn" TEXT NOT NULL,
    "nameRu" TEXT NOT NULL,
    "nameUk" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "system" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Technology_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DirectionTechnology" (
    "directionId" TEXT NOT NULL,
    "technologyId" TEXT NOT NULL,

    CONSTRAINT "DirectionTechnology_pkey" PRIMARY KEY ("directionId","technologyId")
);

-- CreateTable
CREATE TABLE "StudySelection" (
    "ownerId" TEXT NOT NULL,
    "language" "StudyLanguage" NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudySelection_pkey" PRIMARY KEY ("ownerId")
);

-- CreateTable
CREATE TABLE "StudyTopic" (
    "ownerId" TEXT NOT NULL,
    "technologyId" TEXT NOT NULL,
    "level" "StudyLevel" NOT NULL,

    CONSTRAINT "StudyTopic_pkey" PRIMARY KEY ("ownerId","technologyId")
);

-- CreateTable
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "technologyId" TEXT NOT NULL,
    "level" "StudyLevel" NOT NULL,
    "language" "StudyLanguage" NOT NULL,
    "state" "QuestionState" NOT NULL DEFAULT 'draft',
    "origin" "QuestionOrigin" NOT NULL DEFAULT 'manual',
    "keyPoints" TEXT[],
    "sourceUrl" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuestionVariant" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "QuestionVariant_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Direction_ownerId_key_key" ON "Direction"("ownerId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "Technology_ownerId_key_key" ON "Technology"("ownerId", "key");

-- CreateIndex
CREATE INDEX "DirectionTechnology_technologyId_idx" ON "DirectionTechnology"("technologyId");

-- CreateIndex
CREATE INDEX "StudyTopic_technologyId_idx" ON "StudyTopic"("technologyId");

-- CreateIndex
CREATE INDEX "Question_ownerId_createdAt_idx" ON "Question"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "Question_ownerId_technologyId_language_level_state_idx" ON "Question"("ownerId", "technologyId", "language", "level", "state");

-- CreateIndex
CREATE INDEX "Question_technologyId_idx" ON "Question"("technologyId");

-- CreateIndex
CREATE UNIQUE INDEX "QuestionVariant_questionId_position_key" ON "QuestionVariant"("questionId", "position");

-- AddForeignKey
ALTER TABLE "DirectionTechnology" ADD CONSTRAINT "DirectionTechnology_directionId_fkey" FOREIGN KEY ("directionId") REFERENCES "Direction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DirectionTechnology" ADD CONSTRAINT "DirectionTechnology_technologyId_fkey" FOREIGN KEY ("technologyId") REFERENCES "Technology"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyTopic" ADD CONSTRAINT "StudyTopic_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "StudySelection"("ownerId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyTopic" ADD CONSTRAINT "StudyTopic_technologyId_fkey" FOREIGN KEY ("technologyId") REFERENCES "Technology"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Question" ADD CONSTRAINT "Question_technologyId_fkey" FOREIGN KEY ("technologyId") REFERENCES "Technology"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuestionVariant" ADD CONSTRAINT "QuestionVariant_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A question has one to three wordings.
ALTER TABLE "QuestionVariant" ADD CONSTRAINT "QuestionVariant_position_check" CHECK ("position" BETWEEN 1 AND 3);
