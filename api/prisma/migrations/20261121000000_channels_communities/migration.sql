-- Channels (one-way broadcast) and Communities (announcement chat + groups)
ALTER TYPE "ChatType" ADD VALUE 'CHANNEL';
ALTER TYPE "ChatType" ADD VALUE 'COMMUNITY';

ALTER TABLE "Chat" ADD COLUMN "isPublic" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Chat" ADD COLUMN "communityId" TEXT;

ALTER TABLE "Chat" ADD CONSTRAINT "Chat_communityId_fkey" FOREIGN KEY ("communityId") REFERENCES "Chat"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Chat_communityId_idx" ON "Chat"("communityId");
CREATE INDEX "Chat_type_isPublic_idx" ON "Chat"("type", "isPublic");
