import type { RequestHandler } from 'express';
import { env } from '../../config/env';
import { previewInvite } from './invites.service';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** The page people see when they open an invite link in a browser. */
export const joinLanding: RequestHandler = async (req, res) => {
  const code = String(req.params.code);
  let title = 'Invite link';
  let body = '<p>This invite link is not valid or was reset.</p>';
  try {
    const p = await previewInvite(code);
    const kind = p.type === 'CHANNEL' ? 'channel' : p.type === 'COMMUNITY' ? 'community' : 'group';
    title = p.name;
    body = `
      <p class="kind">You are invited to join a ${kind}</p>
      <h1>${esc(p.name)}</h1>
      <p class="muted">${p.memberCount} ${p.type === 'CHANNEL' ? 'followers' : 'members'}</p>
      ${p.description ? `<p>${esc(p.description)}</p>` : ''}
      <a class="btn" href="heynowbd://join/${esc(code)}">Open in Hey Now BD</a>
      ${env.WEB_APP_URL ? `<a class="btn alt" href="${esc(env.WEB_APP_URL.replace(/\/$/, ''))}/join/${esc(code)}">Open in the browser</a>` : ''}
      <p class="muted">No app yet, or the button does nothing? Install Hey Now BD, then choose
      <b>Join with invite link</b> in the chat list menu and paste this code:</p>
      <p class="code">${esc(code)}</p>`;
  } catch {
    res.status(404);
  }
  res.type('html').send(`<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} - Hey Now BD</title>
<style>
body{font-family:Arial,Helvetica,sans-serif;background:#0a3d26;margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:16px}
.card{background:#fff;border-radius:20px;padding:28px;max-width:420px;width:100%;text-align:center;color:#111b21}
h1{margin:6px 0;color:#0a6e47}.kind{color:#667781;margin:0}.muted{color:#667781;font-size:14px}
.btn{display:block;background:#12a868;color:#fff;text-decoration:none;padding:14px;border-radius:28px;font-weight:bold;margin:18px 0}
a.alt{background:#fff;color:#0a6e47;border:2px solid #12a868}.code{font-size:20px;letter-spacing:2px;font-weight:bold;background:#f0f2f5;padding:10px;border-radius:10px}
</style></head><body><div class="card">${body}</div></body></html>`);
};
