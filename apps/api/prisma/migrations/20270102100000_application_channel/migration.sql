-- How the owner reached the company. Older applications do not know it.
ALTER TABLE "Application" ADD COLUMN "channel" TEXT;
