export type User = {
  id: string;
  phone: string | null; // people who signed up with an email have no phone
  email?: string | null;
  hideLastSeen?: boolean;
  hideReadReceipts?: boolean;
  name: string | null;
  about: string;
  avatarUrl: string | null;
  role: 'USER' | 'ADMIN';
  isOnline: boolean;
  lastSeenAt: string | null;
};

export type LiteUser = {
  id: string;
  name: string | null;
  phone: string | null;
  email?: string | null;
  avatarUrl: string | null;
  about: string;
  isOnline: boolean;
  lastSeenAt: string | null;
};

export type Member = LiteUser & { role: 'MEMBER' | 'ADMIN' | 'OWNER' };

export type MediaInfo = {
  id: string;
  url: string;
  thumbnailUrl: string | null;
  mimeType: string;
  size: number;
  fileName: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  waveform: number[];
};

export type MessageStatus = 'sent' | 'delivered' | 'read';
export type MessageType = 'TEXT' | 'IMAGE' | 'VIDEO' | 'AUDIO' | 'VOICE' | 'DOCUMENT' | 'SYSTEM' | 'LOCATION' | 'CONTACT' | 'POLL' | 'GIF';

export type PollOption = { id: string; text: string; votes: string[] };
export type Poll = { id: string; question: string; multiple: boolean; options: PollOption[] };

export type Message = {
  id: string;
  chatId: string;
  senderId: string;
  clientId: string | null;
  type: MessageType;
  text: string | null;
  media: MediaInfo | null;
  replyTo: { id: string; senderId: string; type: MessageType; text: string | null } | null;
  reactions: { userId: string; emoji: string }[];
  status: MessageStatus;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  expiresAt?: string | null; // disappearing messages
  mentionIds?: string[];
  poll?: Poll | null;
  // client-only flags
  pending?: boolean;
  failed?: boolean;
};

export type Chat = {
  id: string;
  type: 'DIRECT' | 'GROUP' | 'CHANNEL' | 'COMMUNITY';
  title: string;
  avatarUrl: string | null;
  description: string | null;
  peer: LiteUser | null;
  members: Member[];
  myRole: 'MEMBER' | 'ADMIN' | 'OWNER';
  pinnedAt: string | null;
  archivedAt: string | null;
  mutedUntil: string | null;
  unread: number;
  lastMessage: Message | null;
  lastMessageAt: string;
  createdAt: string;
  memberCount?: number;
  isPublic?: boolean;
  communityId?: string | null;
  pinnedMessage?: Message | null;
  disappearAfterSec?: number | null;
};

/** Channels and community announcements: only admins can post. */
export const isBroadcast = (c: Pick<Chat, 'type'>) => c.type === 'CHANNEL' || c.type === 'COMMUNITY';
export const canPost = (c: Pick<Chat, 'type' | 'myRole'>) => !isBroadcast(c) || c.myRole !== 'MEMBER';

/** What identifies a person: their phone (older accounts) or their email. */
export const contactOf = (u: { phone?: string | null; email?: string | null } | null | undefined) => u?.phone || u?.email || '';
export const displayName = (u: { name: string | null; phone?: string | null; email?: string | null } | null | undefined) => u?.name || contactOf(u) || 'Unknown';

export type StoryItem = {
  id: string;
  type: 'TEXT' | 'IMAGE' | 'VIDEO';
  text: string | null;
  bgColor: string | null;
  media: { id: string; url: string; mimeType: string; width: number | null; height: number | null; durationMs: number | null } | null;
  createdAt: string;
  expiresAt: string;
  viewed: boolean;
  viewCount: number | null;
};

export type StoryGroup = {
  user: LiteUser;
  isMine: boolean;
  stories: StoryItem[];
  hasUnviewed: boolean;
  latestAt: string;
};

export type CallLogItem = {
  id: string;
  type: 'AUDIO' | 'VIDEO';
  status: 'RINGING' | 'ACCEPTED' | 'ENDED' | 'MISSED' | 'DECLINED' | 'CANCELED';
  direction: 'incoming' | 'outgoing';
  peer: LiteUser;
  startedAt: string;
  durationSec: number | null;
  missed: boolean;
};
