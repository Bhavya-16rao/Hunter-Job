-- User verification & password reset fields
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "verificationToken" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "resetToken" TEXT;
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "resetTokenExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "User_verificationToken_key" ON "User"("verificationToken");
CREATE UNIQUE INDEX IF NOT EXISTS "User_resetToken_key" ON "User"("resetToken");

-- CandidateProfile table for per-user form autofill and LLM Q&A
CREATE TABLE IF NOT EXISTS "CandidateProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "firstName" TEXT,
    "lastName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "location" TEXT,
    "linkedinUrl" TEXT,
    "githubUrl" TEXT,
    "portfolioUrl" TEXT,
    "workAuthorized" BOOLEAN NOT NULL DEFAULT true,
    "requiresSponsorship" BOOLEAN NOT NULL DEFAULT false,
    "noticePeriod" TEXT,
    "salaryExpectation" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CandidateProfile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "CandidateProfile_userId_key" ON "CandidateProfile"("userId");

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CandidateProfile_userId_fkey'
  ) THEN
    ALTER TABLE "CandidateProfile"
      ADD CONSTRAINT "CandidateProfile_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- SearchProfile scheduling & alert fields
ALTER TABLE "SearchProfile" ADD COLUMN IF NOT EXISTS "scheduleEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "SearchProfile" ADD COLUMN IF NOT EXISTS "scheduleCron" TEXT NOT NULL DEFAULT '0 8 * * *';
ALTER TABLE "SearchProfile" ADD COLUMN IF NOT EXISTS "digestEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "SearchProfile" ADD COLUMN IF NOT EXISTS "webhookUrl" TEXT;

-- Per-user Application evaluation, tailored markdown, CRM, and S3 screenshot fields
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "score" DOUBLE PRECISION;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "fitExplanation" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "keyMatches" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "missingKeywords" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "tailoredResumeMd" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "coverLetterMd" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "pipelineStage" TEXT NOT NULL DEFAULT 'TRACKED';
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "notes" TEXT;
ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "screenshotKey" TEXT;
