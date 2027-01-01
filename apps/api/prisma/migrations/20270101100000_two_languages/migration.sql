-- The app works in English and Russian. Questions in Ukrainian leave together with their history.
DELETE FROM "Question" WHERE "language" = 'uk';
DELETE FROM "QuestionJob" WHERE "language" = 'uk';

CREATE TYPE "StudyLanguage_new" AS ENUM ('en', 'ru');
ALTER TABLE "StudySelection" ALTER COLUMN "language" TYPE "StudyLanguage_new"
  USING (CASE "language"::text WHEN 'uk' THEN 'ru' ELSE "language"::text END::"StudyLanguage_new");
ALTER TABLE "MockInterview" ALTER COLUMN "language" TYPE "StudyLanguage_new"
  USING (CASE "language"::text WHEN 'uk' THEN 'ru' ELSE "language"::text END::"StudyLanguage_new");
ALTER TABLE "Question" ALTER COLUMN "language" TYPE "StudyLanguage_new"
  USING ("language"::text::"StudyLanguage_new");
ALTER TABLE "QuestionJob" ALTER COLUMN "language" TYPE "StudyLanguage_new"
  USING ("language"::text::"StudyLanguage_new");
DROP TYPE "StudyLanguage";
ALTER TYPE "StudyLanguage_new" RENAME TO "StudyLanguage";

ALTER TABLE "Direction" DROP COLUMN "nameUk";
ALTER TABLE "Technology" DROP COLUMN "nameUk";

ALTER TABLE "Application" DROP CONSTRAINT "Application_letter_pair";
UPDATE "Application" SET "letterLanguage" = 'ru' WHERE "letterLanguage" = 'uk';
ALTER TABLE "Application" ADD CONSTRAINT "Application_letter_pair" CHECK (
  ("coverLetter" IS NULL AND "letterLanguage" IS NULL)
  OR ("coverLetter" IS NOT NULL AND "letterLanguage" IS NOT NULL
      AND char_length(btrim("coverLetter")) BETWEEN 1 AND 4000
      AND "letterLanguage" IN ('en','ru'))
);

UPDATE "Setting" SET "value" = jsonb_set("value"::jsonb, '{language}', '"ru"')
WHERE "value"::jsonb ->> 'language' = 'uk';
