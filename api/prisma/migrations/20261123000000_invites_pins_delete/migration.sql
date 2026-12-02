-- Delete account, invite links, pinned message
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

ALTER TABLE "Chat" ADD COLUMN "inviteCode" TEXT;
ALTER TABLE "Chat" ADD COLUMN "pinnedMessageId" TEXT;
CREATE UNIQUE INDEX "Chat_inviteCode_key" ON "Chat"("inviteCode");
