import { Hono } from 'hono';
import type { WorkerEnv } from './env';
import { logRequests, logUnhandledError } from './logging';
import { notionRoutes } from './notion/routes';
import { notionOAuthCallback, startNotionOAuth } from './notion/oauth';
import { notionSessionStatus } from './notion/session';

const app = new Hono<WorkerEnv>({ strict: false });
app.use(logRequests);
app.onError(logUnhandledError);

app.get('/api/health', (c) => c.json({ status: 'ok' }));
app.post('/api/oauth/notion/start', startNotionOAuth);
app.get('/api/oauth/notion/session', notionSessionStatus);
app.route('/api', notionRoutes);
app.get('/callback', notionOAuthCallback);
app.notFound((c) => c.json({ error: 'Not Found' }, 404));

export default app;
