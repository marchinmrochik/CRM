-- A vacancy no longer lives without an application, so saved ones become applications in preparation.
-- Those that the owner had put away are closed.
WITH saved AS (
  INSERT INTO "Application" ("id", "ownerId", "vacancyId", "vacancySnapshot", "location", "workMode", "url", "status", "createdAt", "updatedAt")
  SELECT gen_random_uuid()::text, v."ownerId", v."id",
    jsonb_build_object(
      'title', v."title", 'company', c."name", 'description', v."description", 'url', v."url",
      'source', v."source", 'workMode', v."workMode", 'location', v."location", 'eligibility', v."eligibility"
    ),
    v."location", v."workMode", v."url",
    (CASE WHEN v."disposition" IN ('dismissed', 'archived') THEN 'withdrawn' ELSE 'draft' END)::"ApplicationStatus",
    v."createdAt", now()
  FROM "Vacancy" v JOIN "Company" c ON c."id" = v."companyId"
  WHERE NOT EXISTS (SELECT 1 FROM "Application" a WHERE a."vacancyId" = v."id")
  RETURNING "id", "ownerId"
)
INSERT INTO "ApplicationEvent" ("id", "applicationId", "type", "label", "metadata", "actor")
SELECT gen_random_uuid()::text, "id", 'created', 'Application draft created', '{}', "ownerId" FROM saved;

DELETE FROM "Company" c WHERE NOT EXISTS (SELECT 1 FROM "Vacancy" v WHERE v."companyId" = c."id");

DROP INDEX "Vacancy_ownerId_disposition_createdAt_idx";
ALTER TABLE "Vacancy" DROP COLUMN "disposition", DROP COLUMN "availability", DROP COLUMN "revision";
ALTER TABLE "Company" DROP COLUMN "website", DROP COLUMN "archived", DROP COLUMN "revision";
CREATE INDEX "Vacancy_ownerId_createdAt_idx" ON "Vacancy"("ownerId", "createdAt");
