import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { NotionOAuthStartResult } from '@/shared/api/oauth/types';
import type { WorkerEnv } from '../env';
import { errorType, logBackendWarning } from '../logging';
import { cookieOptions, importSessionKey, isSameOrigin, setNotionSession } from './session';

const stateCookie = 'nnv-notion-oauth-state';

function getOAuthConfig(c: Context<WorkerEnv>) {
    const { NOTION_API_CLIENT_ID: clientId, NOTION_SECRET_KEY: secret } = c.env;
    const buildClientId = import.meta.env.VITE_NOTION_API_CLIENT_ID;
    if (!clientId) return { reason: 'missing_worker_client_id' } as const;
    if (!secret) return { reason: 'missing_client_secret' } as const;
    if (!buildClientId) return { reason: 'missing_vite_client_id' } as const;
    if (clientId !== buildClientId) return { reason: 'client_id_mismatch' } as const;

    const url = new URL(c.req.url);
    const isLoopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !isLoopback) return { reason: 'https_required' } as const;

    const workerRedirect = c.env.NOTION_OAUTH_REDIRECT_URL;
    const buildRedirect = import.meta.env.VITE_NOTION_OAUTH_REDIRECT_URL;
    if (workerRedirect && buildRedirect && workerRedirect !== buildRedirect) return { reason: 'redirect_uri_mismatch' } as const;

    try {
        const override = workerRedirect || buildRedirect;
        const callback = override ? new URL(override) : new URL('/callback/', url);
        if (callback.origin !== url.origin || !['/callback', '/callback/'].includes(callback.pathname)
            || callback.hash || callback.username || callback.password) return { reason: 'invalid_redirect_uri' } as const;

        return { clientId, secret, redirectUri: callback.href };
    } catch {
        return { reason: 'invalid_redirect_uri' } as const;
    }
}

export async function startNotionOAuth(c: Context<WorkerEnv>) {
    c.header('Cache-Control', 'no-store');
    const requestUrl = new URL(c.req.url);
    if (!isSameOrigin(c)) {
        return c.json({ error: 'Invalid origin' }, 403);
    }
    const config = getOAuthConfig(c);
    if (config.reason || !await importSessionKey(c.env.NOTION_SESSION_KEY)) {
        logBackendWarning(c, 'notion.oauth_configuration_error', {
            reason: config.reason ?? (c.env.NOTION_SESSION_KEY ? 'invalid_session_key' : 'missing_session_key'),
        });
        return c.json({ error: 'OAuth configuration is invalid' }, 503);
    }

    const state = crypto.randomUUID();
    setCookie(c, stateCookie, state, { ...cookieOptions(requestUrl), sameSite: 'Lax', maxAge: 600 });

    const authorizationUrl = new URL('https://api.notion.com/v1/oauth/authorize');
    authorizationUrl.search = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        response_type: 'code',
        owner: 'user',
        state,
    }).toString();

    return c.json<NotionOAuthStartResult>({ authorizationUrl: authorizationUrl.href, state });
}

async function completeNotionOAuth(c: Context<WorkerEnv>) {
    const state = c.req.query('state');
    const options = { ...cookieOptions(new URL(c.req.url)), sameSite: 'Lax' as const };
    if (!state || state !== getCookie(c, stateCookie, options.prefix)) return { ok: false };

    deleteCookie(c, stateCookie, options);
    const code = c.req.query('code');
    const config = getOAuthConfig(c);
    const key = await importSessionKey(c.env.NOTION_SESSION_KEY);
    if (!code || c.req.query('error') || config.reason || !key) {
        logBackendWarning(c, 'notion.oauth_callback_rejected', {
            reason: c.req.query('error') ? 'provider_denied' : !code ? 'missing_code'
                : config.reason ?? (c.env.NOTION_SESSION_KEY ? 'invalid_session_key' : 'missing_session_key'),
        });
        return { ok: false, state };
    }

    try {
        const response = await fetch('https://api.notion.com/v1/oauth/token', {
            method: 'POST',
            headers: {
                Authorization: `Basic ${btoa(`${config.clientId}:${config.secret}`)}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                grant_type: 'authorization_code',
                code,
                redirect_uri: config.redirectUri,
            }),
            redirect: 'manual',
        });
        if (!response.ok) {
            logBackendWarning(c, 'notion.oauth_exchange_rejected', { upstreamStatus: response.status });
        } else {
            const authorization = await response.json() as {
                access_token?: string;
                workspace_id?: string;
                workspace_name?: string | null;
            } | null;
            if (typeof authorization?.access_token === 'string' && authorization.access_token
                && typeof authorization.workspace_id === 'string' && authorization.workspace_id) {
                const ok = await setNotionSession(c, key, authorization.access_token, {
                    id: authorization.workspace_id,
                    name: typeof authorization.workspace_name === 'string' ? authorization.workspace_name : '',
                });
                if (!ok) logBackendWarning(c, 'notion.oauth_session_rejected', { reason: 'cookie_size_limit' });
                return { ok, state };
            }
            logBackendWarning(c, 'notion.oauth_exchange_rejected', { reason: 'invalid_response' });
        }
    } catch (error) {
        logBackendWarning(c, 'notion.oauth_exchange_exception', { errorType: errorType(error) });
    }
    return { ok: false, state };
}

export async function notionOAuthCallback(c: Context<WorkerEnv>) {
    c.header('Cache-Control', 'no-store');
    c.header('Referrer-Policy', 'no-referrer');
    if (['code', 'state', 'error'].some((name) => c.req.query(name) !== undefined)) {
        const { ok, state } = await completeNotionOAuth(c);
        // The fragment reports the outcome to React without placing credentials in the URL.
        const fragment = new URLSearchParams({ result: ok ? 'success' : 'error' });
        if (state) fragment.set('state', state);
        const callback = new URL(c.req.url);
        for (const parameter of ['code', 'state', 'error', 'error_description', 'error_uri']) {
            callback.searchParams.delete(parameter);
        }
        return c.redirect(`${callback.pathname}${callback.search}#${fragment}`, 303);
    }

    const asset = await c.env.ASSETS.fetch(new URL('/', c.req.url).href);
    if (!asset.ok) return c.text('Internal Server Error', 500);
    return c.html(await asset.text());
}
