ALTER TABLE "Application"
  ADD COLUMN "coverLetter" TEXT,
  ADD COLUMN "letterLanguage" TEXT,
  ADD CONSTRAINT "Application_letter_pair" CHECK (
    ("coverLetter" IS NULL AND "letterLanguage" IS NULL)
    OR ("coverLetter" IS NOT NULL AND "letterLanguage" IS NOT NULL
        AND char_length(btrim("coverLetter")) BETWEEN 1 AND 4000
        AND "letterLanguage" IN ('en','ru','uk'))
  );
