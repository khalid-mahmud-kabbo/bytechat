import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { validateBody } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth';
import {
  approveDeviceLink,
  listSessions,
  logout,
  pollDeviceLink,
  refresh,
  removeSession,
  requestLinkOtp,
  requestOtp,
  startDeviceLink,
  verifyLinkOtp,
  verifyOtp,
} from './auth.controller';
import { deviceApproveSchema, deviceStartSchema, refreshSchema, requestOtpSchema, verifyOtpSchema } from './auth.schema';

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false });

const router = Router();

// the web page polls "was my QR code approved?" every 2 seconds, so it gets its own, higher limit
const pollLimiter = rateLimit({ windowMs: 60 * 1000, limit: 90, standardHeaders: 'draft-7', legacyHeaders: false });
router.post('/device/start', pollLimiter, validateBody(deviceStartSchema), startDeviceLink);
router.get('/device/status/:token', pollLimiter, pollDeviceLink);

router.use(limiter);
router.post('/request-otp', validateBody(requestOtpSchema), requestOtp);
router.post('/verify-otp', validateBody(verifyOtpSchema), verifyOtp);
router.post('/link/request-otp', requireAuth, validateBody(requestOtpSchema), requestLinkOtp);
router.post('/link/verify-otp', requireAuth, validateBody(verifyOtpSchema), verifyLinkOtp);
router.post('/device/approve', requireAuth, validateBody(deviceApproveSchema), approveDeviceLink);
router.get('/sessions', requireAuth, listSessions);
router.delete('/sessions/:id', requireAuth, removeSession);
router.post('/refresh', validateBody(refreshSchema), refresh);
router.post('/logout', validateBody(refreshSchema), logout);

export default router;
