-- The app may not delete published resumes. This function may, but only those of the demo owner.
CREATE FUNCTION erase_demo() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  DELETE FROM "Question" WHERE "ownerId" = 'demo';
  DELETE FROM "QuestionJob" WHERE "ownerId" = 'demo';
  DELETE FROM "MockInterview" WHERE "ownerId" = 'demo';
  DELETE FROM "StudyPlan" WHERE "ownerId" = 'demo';
  DELETE FROM "StudySelection" WHERE "ownerId" = 'demo';
  DELETE FROM "EnglishCard" WHERE "ownerId" = 'demo';
  DELETE FROM "Direction" WHERE "ownerId" = 'demo';
  DELETE FROM "Technology" WHERE "ownerId" = 'demo';
  DELETE FROM "Application" WHERE "ownerId" = 'demo';
  UPDATE "ResumeDraft" SET "parentVersionId" = NULL WHERE "ownerId" = 'demo';
  UPDATE "ResumeVersion" SET "parentVersionId" = NULL WHERE "ownerId" = 'demo';
  DELETE FROM "ResumeVersion" WHERE "ownerId" = 'demo';
  DELETE FROM "ResumeDraft" WHERE "ownerId" = 'demo';
  DELETE FROM "ResumeArtifact" WHERE "ownerId" = 'demo';
  DELETE FROM "Vacancy" WHERE "ownerId" = 'demo';
  DELETE FROM "Company" WHERE "ownerId" = 'demo';
  DELETE FROM "CandidateProfile" WHERE "ownerId" = 'demo';
  DELETE FROM "OperationRun" WHERE "ownerId" = 'demo';
  DELETE FROM "SentNotification" WHERE "ownerId" = 'demo';
  DELETE FROM "Setting" WHERE "ownerId" = 'demo';
END $$;
