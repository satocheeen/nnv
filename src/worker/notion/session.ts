import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { NotionSessionStatus, NotionWorkspace } from '@/shared/api/oauth/types';
import { isPublicIntegration } from '../env';
import type { WorkerEnv } from '../env';

const sessionCookie = 'nnv-notion-session';
const sessionLifetimeSeconds = 7 * 24 * 60 * 60;
const nonceLength = 12;
const encoder = new TextEncoder();

type NotionSession = {
    accessToken: string;
    workspace: NotionWorkspace;
    expiresAt: number;
};

export function cookieOptions(url: URL) {
    return {
        httpOnly: true,
        path: '/',
        prefix: url.protocol === 'https:' ? 'host' as const : undefined,
    };
}

export function isSameOrigin(c: Context<WorkerEnv>) {
    return c.req.header('Origin') === new URL(c.req.url).origin;
}

export async function importSessionKey(secret?: string) {
    if (!secret) return;
    try {
        const key = Uint8Array.from(atob(secret), (byte) => byte.charCodeAt(0));
        if (key.length === 32) {
            return await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']);
        }
    } catch {
        // Missing or invalid key disables Public Integration.
    }
}

function additionalData(url: URL) {
    return encoder.encode(`nnv-notion-session:v1:${url.origin}`);
}

export async function setNotionSession(
    c: Context<WorkerEnv>,
    key: CryptoKey,
    accessToken: string,
    workspace: NotionWorkspace,
) {
    const url = new URL(c.req.url);
    const nonce = crypto.getRandomValues(new Uint8Array(nonceLength));
    const session: NotionSession = {
        accessToken,
        workspace,
        expiresAt: Date.now() + sessionLifetimeSeconds * 1000,
    };
    const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv: nonce, additionalData: additionalData(url) },
        key,
        encoder.encode(JSON.stringify(session)),
    );
    const bytes = new Uint8Array(nonceLength + ciphertext.byteLength);
    bytes.set(nonce);
    bytes.set(new Uint8Array(ciphertext), nonceLength);
    const value = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    // Leave room for the cookie name and attributes within browser limits.
    if (value.length > 3800) return false;

    setCookie(c, sessionCookie, value, {
        ...cookieOptions(url), sameSite: 'Strict', maxAge: sessionLifetimeSeconds,
    });
    return true;
}

export async function readNotionSession(c: Context<WorkerEnv>): Promise<NotionSession | undefined> {
    const url = new URL(c.req.url);
    const options = { ...cookieOptions(url), sameSite: 'Strict' as const };
    const value = getCookie(c, sessionCookie, options.prefix);
    if (!value) return;

    const key = await importSessionKey(c.env.NOTION_SESSION_KEY);
    if (key && value.length <= 3800) {
        try {
            const bytes = Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (byte) => byte.charCodeAt(0));
            const plaintext = await crypto.subtle.decrypt(
                { name: 'AES-GCM', iv: bytes.subarray(0, nonceLength), additionalData: additionalData(url) },
                key,
                bytes.subarray(nonceLength),
            );
            const session = JSON.parse(new TextDecoder().decode(plaintext)) as NotionSession;
            if (session.expiresAt > Date.now()) return session;
        } catch {
            // Invalid or replaced cookies are treated as an expired session.
        }
    }
    deleteCookie(c, sessionCookie, options);
}

export async function notionSessionStatus(c: Context<WorkerEnv>) {
    c.header('Cache-Control', 'no-store');
    if (!isPublicIntegration(c.env)) {
        return c.json<NotionSessionStatus>({ mode: 'internal', authenticated: Boolean(c.env.NOTION_INTERNAL_KEY) });
    }

    const session = await readNotionSession(c);
    return c.json<NotionSessionStatus>(session
        ? { mode: 'public', authenticated: true, workspace: session.workspace }
        : { mode: 'public', authenticated: false });
}
