import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { emitToUsers, notifyChatUpdated } from '../../socket/emit';
import { votePoll } from '../messages/messages.service';
import { getInvite, revokeInvite } from '../invites/invites.service';
import { listStarred, starMessage, starredIds, unstarMessage } from './starred.service';
import {
  addMembers,
  createGroup,
  getChat,
  getMessages,
  getOrCreateDirect,
  getSharedMedia,
  listChats,
  listMembers,
  messageInfo,
  pinMessage,
  removeMember,
  setDisappearing,
  searchAllMessages,
  searchInChat,
  setMemberRole,
  unpinMessage,
  updateGroup,
  updateMySettings,
} from './chats.service';
import { forwardMessage } from '../messages/messages.service';

const directSchema = z.object({ userId: z.string().min(1) });
const groupSchema = z.object({
  name: z.string().trim().min(1).max(60),
  memberIds: z.array(z.string().min(1)).min(1).max(255),
});
const updateGroupSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(500).nullable().optional(),
  avatarUrl: z.string().url().nullable().optional(),
});
const roleSchema = z.object({ role: z.enum(['ADMIN', 'MEMBER']) });
const membersSchema = z.object({ userIds: z.array(z.string().min(1)).min(1).max(100) });
const settingsSchema = z.object({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  mutedUntil: z.coerce.date().nullable().optional(),
});

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  res.json({ chats: await listChats(req.userId!, undefined, req.query.archived === '1') });
});

router.post('/direct', validateBody(directSchema), async (req, res) => {
  res.json({ chat: await getOrCreateDirect(req.userId!, req.body.userId) });
});

router.post('/group', validateBody(groupSchema), async (req, res) => {
  const chat = await createGroup(req.userId!, req.body.name, req.body.memberIds);
  await notifyChatUpdated(chat.id);
  res.json({ chat });
});

// NOTE: fixed paths must be declared before '/:id'
// invite link of a group / channel / community (admins)
router.get('/:id/invite', async (req, res) => {
  res.json(await getInvite(req.userId!, String(req.params.id)));
});
router.post('/:id/invite/reset', async (req, res) => {
  res.json(await getInvite(req.userId!, String(req.params.id), true));
});
router.delete('/:id/invite', async (req, res) => {
  await revokeInvite(req.userId!, String(req.params.id));
  res.json({ ok: true });
});

// pinned message (one per chat)
router.post('/:id/pin', validateBody(z.object({ messageId: z.string().min(1) })), async (req, res) => {
  await pinMessage(req.userId!, String(req.params.id), req.body.messageId);
  await notifyChatUpdated(String(req.params.id));
  res.json({ ok: true });
});
router.delete('/:id/pin', async (req, res) => {
  await unpinMessage(req.userId!, String(req.params.id));
  await notifyChatUpdated(String(req.params.id));
  res.json({ ok: true });
});

// disappearing messages: seconds = 86400 | 604800 | 7776000, or null to turn off
router.patch('/:id/disappearing', validateBody(z.object({ seconds: z.number().int().nullable() })), async (req, res) => {
  await setDisappearing(req.userId!, String(req.params.id), req.body.seconds);
  await notifyChatUpdated(String(req.params.id));
  res.json({ ok: true });
});

// vote in a poll: optionIds replaces my earlier choice ([] removes it)
router.post('/messages/:messageId/vote', validateBody(z.object({ optionIds: z.array(z.string()).max(12) })), async (req, res) => {
  res.json({ message: await votePoll(req.userId!, String(req.params.messageId), req.body.optionIds) });
});

// who read / got my message
router.get('/message-info/:messageId', async (req, res) => {
  res.json(await messageInfo(req.userId!, String(req.params.messageId)));
});

// starred messages (fixed paths must stay above '/:id/...')
router.get('/starred', async (req, res) => {
  res.json({ messages: await listStarred(req.userId!) });
});
router.get('/starred/ids', async (req, res) => {
  res.json({ ids: await starredIds(req.userId!) });
});
router.post('/starred/:messageId', async (req, res) => {
  await starMessage(req.userId!, String(req.params.messageId));
  res.json({ ok: true });
});
router.delete('/starred/:messageId', async (req, res) => {
  await unstarMessage(req.userId!, String(req.params.messageId));
  res.json({ ok: true });
});

router.get('/search/messages', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  res.json({ messages: q.length >= 2 ? await searchAllMessages(req.userId!, q) : [] });
});

router.post('/forward', async (req, res) => {
  res.json(await forwardMessage(req.userId!, req.body));
});

router.get('/:id', async (req, res) => {
  res.json({ chat: await getChat(req.params.id, req.userId!) });
});

router.get('/:id/search', async (req, res) => {
  const q = String(req.query.q ?? '').trim();
  res.json({ messages: q.length >= 2 ? await searchInChat(req.params.id, req.userId!, q) : [] });
});

router.get('/:id/messages', async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 40, 1), 100);
  const before = typeof req.query.before === 'string' ? req.query.before : undefined;
  res.json(await getMessages(req.params.id, req.userId!, before, limit));
});

router.get('/:id/media', async (req, res) => {
  const kind = req.query.kind === 'docs' ? 'docs' : 'media';
  res.json({ messages: await getSharedMedia(req.params.id, req.userId!, kind) });
});

router.patch('/:id', validateBody(updateGroupSchema), async (req, res) => {
  const chat = await updateGroup(req.userId!, String(String(req.params.id)), req.body);
  await notifyChatUpdated(String(String(req.params.id)));
  res.json({ chat });
});

router.patch('/:id/settings', validateBody(settingsSchema), async (req, res) => {
  res.json({ chat: await updateMySettings(req.userId!, String(String(req.params.id)), req.body) });
});

router.post('/:id/members', validateBody(membersSchema), async (req, res) => {
  const chat = await addMembers(req.userId!, String(String(req.params.id)), req.body.userIds);
  await notifyChatUpdated(String(String(req.params.id)));
  res.json({ chat });
});

router.get('/:id/members', async (req, res) => {
  res.json({ members: await listMembers(req.userId!, String(req.params.id), String(req.query.q ?? '')) });
});

router.patch('/:id/members/:userId', validateBody(roleSchema), async (req, res) => {
  await setMemberRole(req.userId!, String(req.params.id), String(req.params.userId), req.body.role);
  // only the two people involved need to refetch (a channel can have thousands of followers)
  emitToUsers([req.userId!, String(req.params.userId)], 'chat:updated', { chatId: String(req.params.id) });
  res.json({ ok: true });
});

router.delete('/:id/members/:userId', async (req, res) => {
  await removeMember(req.userId!, req.params.id, req.params.userId);
  await notifyChatUpdated(req.params.id, [req.params.userId]); // the removed user must refetch too
  res.json({ ok: true });
});

export default router;
