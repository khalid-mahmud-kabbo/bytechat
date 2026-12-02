import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth';
import { validateBody } from '../../middleware/validate';
import { emitToUsers } from '../../socket/emit';
import { getChat, removeMember } from '../chats/chats.service';
import * as svc from './spaces.service';

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(500).nullable().optional(),
  avatarUrl: z.string().url().nullable().optional(),
  isPublic: z.boolean().default(true),
});
const groupSchema = z.object({ name: z.string().trim().min(1).max(60) });
const linkSchema = z.object({ chatId: z.string().min(1) });

// ---------------------------------------------------------------- /channels
export const channelRoutes = Router();
channelRoutes.use(requireAuth);

// tell this person's other devices / screens that their chat list changed (only them: a channel can have thousands of followers)
const refreshFor = (userId: string, chatId: string) => emitToUsers([userId], 'chat:updated', { chatId });

channelRoutes.post('/', validateBody(createSchema), async (req, res) => {
  const chat = await svc.createChannel(req.userId!, req.body);
  refreshFor(req.userId!, chat.id);
  res.status(201).json({ chat });
});

// fixed paths before '/:id'
channelRoutes.get('/discover', async (req, res) => {
  res.json({ channels: await svc.discover(req.userId!, 'CHANNEL', String(req.query.q ?? '').trim()) });
});

channelRoutes.post('/:id/follow', async (req, res) => {
  const chat = await svc.joinPublic(req.userId!, String(req.params.id), 'CHANNEL');
  refreshFor(req.userId!, chat.id);
  res.json({ chat });
});

channelRoutes.delete('/:id/follow', async (req, res) => {
  await removeMember(req.userId!, String(req.params.id), req.userId!);
  refreshFor(req.userId!, String(req.params.id));
  res.json({ ok: true });
});

channelRoutes.delete('/:id', async (req, res) => {
  await svc.deleteSpace(req.userId!, String(req.params.id), 'CHANNEL');
  res.json({ ok: true });
});

// ------------------------------------------------------------ /communities
export const communityRoutes = Router();
communityRoutes.use(requireAuth);

communityRoutes.post('/', validateBody(createSchema), async (req, res) => {
  const community = await svc.createCommunity(req.userId!, req.body);
  refreshFor(req.userId!, community.id);
  res.status(201).json({ community });
});

communityRoutes.get('/', async (req, res) => {
  res.json({ communities: await svc.listMyCommunities(req.userId!) });
});

communityRoutes.get('/discover', async (req, res) => {
  res.json({ communities: await svc.discover(req.userId!, 'COMMUNITY', String(req.query.q ?? '').trim()) });
});

communityRoutes.get('/:id', async (req, res) => {
  res.json({ community: await svc.communityShape(String(req.params.id), req.userId!) });
});

communityRoutes.post('/:id/join', async (req, res) => {
  await svc.joinPublic(req.userId!, String(req.params.id), 'COMMUNITY');
  refreshFor(req.userId!, String(req.params.id));
  res.json({ community: await svc.communityShape(String(req.params.id), req.userId!) });
});

communityRoutes.delete('/:id/leave', async (req, res) => {
  await removeMember(req.userId!, String(req.params.id), req.userId!);
  res.json({ ok: true });
});

communityRoutes.delete('/:id', async (req, res) => {
  await svc.deleteSpace(req.userId!, String(req.params.id), 'COMMUNITY');
  res.json({ ok: true });
});

communityRoutes.post('/:id/groups', validateBody(groupSchema), async (req, res) => {
  res.status(201).json({ community: await svc.createCommunityGroup(req.userId!, String(req.params.id), req.body.name) });
});

communityRoutes.post('/:id/groups/link', validateBody(linkSchema), async (req, res) => {
  res.json({ community: await svc.linkGroup(req.userId!, String(req.params.id), req.body.chatId) });
});

communityRoutes.post('/:id/groups/:groupId/join', async (req, res) => {
  const community = await svc.joinCommunityGroup(req.userId!, String(req.params.id), String(req.params.groupId));
  refreshFor(req.userId!, String(req.params.groupId));
  res.json({ community });
});

communityRoutes.delete('/:id/groups/:groupId', async (req, res) => {
  res.json({ community: await svc.unlinkGroup(req.userId!, String(req.params.id), String(req.params.groupId)) });
});

// the announcement chat of a community is a normal chat with this id
communityRoutes.get('/:id/chat', async (req, res) => {
  res.json({ chat: await getChat(String(req.params.id), req.userId!) });
});
