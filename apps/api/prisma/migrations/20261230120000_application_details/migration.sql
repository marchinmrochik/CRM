-- Keep historical event labels and metadata as recorded. Map the current state in place.
ALTER TYPE "ApplicationStatus" RENAME VALUE 'in_progress' TO 'responded';
ALTER TYPE "ApplicationStatus" RENAME VALUE 'offer_received' TO 'offer';
ALTER TYPE "ApplicationStatus" ADD VALUE 'interview' AFTER 'responded';
ALTER TYPE "ApplicationStatus" ADD VALUE 'no_response' AFTER 'rejected';

ALTER TABLE "Application"
  ADD COLUMN "location" TEXT,
  ADD COLUMN "workMode" TEXT,
  ADD COLUMN "url" TEXT,
  ADD COLUMN "salaryAmount" DECIMAL(14,2),
  ADD COLUMN "salaryCurrency" TEXT,
  ADD COLUMN "salaryPeriod" TEXT,
  ADD CONSTRAINT "Application_salary_check" CHECK (
    ("salaryAmount" IS NULL AND "salaryCurrency" IS NULL AND "salaryPeriod" IS NULL)
    OR ("salaryAmount" IS NOT NULL AND "salaryAmount" > 0 AND "salaryCurrency" IS NOT NULL
        AND "salaryCurrency" ~ '^[A-Z]{3}$' AND "salaryPeriod" IS NOT NULL
        AND "salaryPeriod" IN ('hour','day','week','month','year'))
  );

UPDATE "Application" a SET "location" = v."location", "workMode" = v."workMode", "url" = v."url"
FROM "Vacancy" v WHERE v.id = a."vacancyId" AND v."ownerId" = a."ownerId";

CREATE TABLE "Contact" (
  "id" TEXT PRIMARY KEY,
  "applicationId" TEXT NOT NULL REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "link" TEXT
);
CREATE INDEX "Contact_applicationId_idx" ON "Contact"("applicationId");
