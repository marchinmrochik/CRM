ALTER TABLE "Company" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Vacancy" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "ApplicationEvent" DROP CONSTRAINT "ApplicationEvent_applicationId_fkey",
  ADD CONSTRAINT "ApplicationEvent_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Note" DROP CONSTRAINT "Note_applicationId_fkey",
  ADD CONSTRAINT "Note_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "NextAction" DROP CONSTRAINT "NextAction_applicationId_fkey",
  ADD CONSTRAINT "NextAction_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Interview" DROP CONSTRAINT "Interview_applicationId_fkey",
  ADD CONSTRAINT "Interview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Application" ADD COLUMN "level" TEXT, ADD COLUMN "stack" TEXT, ADD COLUMN "stopConditions" TEXT;
UPDATE "Application" SET
  "level" = "vacancySnapshot"->>'level',
  "stack" = "vacancySnapshot"->>'stack',
  "stopConditions" = "vacancySnapshot"->>'stopConditions'
WHERE "vacancySnapshot" ?| array['level','stack','stopConditions'];
