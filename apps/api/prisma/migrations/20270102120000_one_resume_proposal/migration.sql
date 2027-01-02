-- The task is gone, and a route of an unknown task would make the whole setting invalid.
UPDATE "Setting" SET "value" = "value" #- '{tasks,resume.analyze}' WHERE "key" = 'ai.routing';
