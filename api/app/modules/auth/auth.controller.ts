import type { Request, RequestHandler } from 'express';
import * as service from './auth.service';

const meta = (req: Request) => ({ userAgent: req.get('user-agent'), ip: req.ip });

export const requestOtp: RequestHandler = async (req, res) => {
  const extra = await service.requestOtp({ phone: req.body.phone, email: req.body.email });
  res.json({ message: 'Code sent', ...extra });
};

export const verifyOtp: RequestHandler = async (req, res) => {
  res.json(await service.verifyOtp({ phone: req.body.phone, email: req.body.email }, req.body.code, meta(req)));
};

export const refresh: RequestHandler = async (req, res) => {
  res.json(await service.refresh(req.body.refreshToken, meta(req)));
};

export const logout: RequestHandler = async (req, res) => {
  await service.logout(req.body.refreshToken);
  res.json({ message: 'Logged out' });
};

// add the other login method (email or phone) to the account that is logged in
export const requestLinkOtp: RequestHandler = async (req, res) => {
  const extra = await service.requestLinkOtp(req.userId!, { phone: req.body.phone, email: req.body.email });
  res.json({ message: 'Code sent', ...extra });
};

export const verifyLinkOtp: RequestHandler = async (req, res) => {
  res.json(await service.verifyLinkOtp(req.userId!, { phone: req.body.phone, email: req.body.email }, req.body.code));
};

export const startDeviceLink: RequestHandler = async (req, res) => {
  res.json(await service.startDeviceLink(meta(req), typeof req.body?.deviceName === 'string' ? req.body.deviceName : undefined));
};

export const pollDeviceLink: RequestHandler = async (req, res) => {
  res.json(await service.pollDeviceLink(String(req.params.token), meta(req)));
};

export const approveDeviceLink: RequestHandler = async (req, res) => {
  res.json(await service.approveDeviceLink(req.userId!, { token: req.body.token, code: req.body.code }));
};

export const listSessions: RequestHandler = async (req, res) => {
  res.json({ sessions: await service.listSessions(req.userId!) });
};

export const removeSession: RequestHandler = async (req, res) => {
  await service.removeSession(req.userId!, String(req.params.id));
  res.json({ ok: true });
};
