-- GIF messages and linked devices (web client)
ALTER TYPE "MessageType" ADD VALUE 'GIF';

ALTER TABLE "RefreshToken" ADD COLUMN "deviceName" TEXT;
ALTER TABLE "RefreshToken" ADD COLUMN "linked" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "LinkRequest" (
    "id" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "deviceName" TEXT,
    "userAgent" TEXT,
    "ip" TEXT,
    "userId" TEXT,
    "approvedAt" TIMESTAMP(3),
    "claimedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LinkRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LinkRequest_token_key" ON "LinkRequest"("token");
CREATE UNIQUE INDEX "LinkRequest_code_key" ON "LinkRequest"("code");
CREATE INDEX "LinkRequest_expiresAt_idx" ON "LinkRequest"("expiresAt");
