import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import path from 'path';
import { clientOrigins, env } from './config/env';
import routes from './routes';
import { joinLanding } from './modules/invites/landing';
import { UPLOAD_DIR } from './modules/media/media.routes';
import { errorHandler, notFound } from './middleware/error';

export const app = express();

app.set('trust proxy', 1); // Railway/Render sit behind a proxy
// cross-origin: the web app (another origin) must be allowed to display uploaded images
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
app.use(cors({ origin: clientOrigins, credentials: true }));
app.use(compression()); // smaller JSON = faster on mobile data
app.use(express.json({ limit: '1mb' }));
if (env.NODE_ENV !== 'test') app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

app.get('/health', (_req, res) => {
  res.json({ ok: true });
});
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', index: false }));
// the web version of the app (a static site): put its build output in the `web` folder next to package.json
app.use(
  '/web',
  (_req, res, next) => {
    // the site is built by Next.js (inline start-up scripts), so it needs a less strict policy than the API
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' blob: https:; connect-src 'self' ws: wss:; font-src 'self' data:; frame-ancestors 'none'",
    );
    next();
  },
  express.static(path.join(process.cwd(), 'web'), { index: 'index.html', maxAge: '1h' }),
);
app.get('/join/:code', joinLanding); // opened from a shared invite link
app.use('/api/v1', routes);

app.use(notFound);
app.use(errorHandler);
