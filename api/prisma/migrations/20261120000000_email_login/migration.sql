-- Login with email instead of phone number.
-- Old accounts keep their phone; new accounts only have an email.
ALTER TABLE "User" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "User" ADD COLUMN "email" TEXT;
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
ALTER TABLE "User" ALTER COLUMN "about" SET DEFAULT 'Hey there! I am using Hey Now BD';

ALTER TABLE "OtpCode" ALTER COLUMN "phone" DROP NOT NULL;
ALTER TABLE "OtpCode" ADD COLUMN "email" TEXT;
CREATE INDEX "OtpCode_email_createdAt_idx" ON "OtpCode"("email", "createdAt");

-- Privacy settings
ALTER TABLE "User" ADD COLUMN "hideLastSeen" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "hideReadReceipts" BOOLEAN NOT NULL DEFAULT false;
