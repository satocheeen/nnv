import { APIErrorCode, ClientErrorCode, isNotionClientError } from '@notionhq/client';
import type { Context, ErrorHandler, MiddlewareHandler } from 'hono';
import { logger } from 'hono/logger';
import { matchedRoutes } from 'hono/route';
import type { WorkerEnv } from './env';

const httpMethods = new Set(['GET', 'POST', 'HEAD', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);

function requestFields(c: Context<WorkerEnv>) {
    const route = matchedRoutes(c).at(-1);
    return {
        requestId: c.get('requestId'),
        method: httpMethods.has(c.req.method) ? c.req.method : 'UNKNOWN',
        route: route && route.method !== 'ALL' ? route.path : '<unmatched>',
    };
}

export const logRequests: MiddlewareHandler<WorkerEnv> = (c, next) => {
    c.set('requestId', crypto.randomUUID());
    const { requestId, method, route } = requestFields(c);

    return logger((line) => {
        // Hono's default line contains the raw URL, including the OAuth query.
        const request = `[${requestId}] ${method} ${route}`;
        if (line.startsWith('<--')) {
            console.log(`<-- ${request}`);
        } else {
            const elapsed = line.match(/ ([\d.,]+(?:ms|s))$/)?.[1];
            console.log(`--> ${request} ${c.res.status}${elapsed ? ` ${elapsed}` : ''}`);
        }
    })(c, next);
};

export function logBackendWarning(c: Context<WorkerEnv>, event: string, details: Record<string, string | number>) {
    console.warn(event, { ...requestFields(c), ...details });
}

const notionCodes = new Set<string>([...Object.values(APIErrorCode), ...Object.values(ClientErrorCode)]);

export function errorType(error: unknown) {
    if (error instanceof TypeError) return 'TypeError';
    if (error instanceof SyntaxError) return 'SyntaxError';
    if (error instanceof RangeError) return 'RangeError';
    if (error instanceof DOMException) return 'DOMException';
    return error instanceof Error ? 'Error' : 'NonError';
}

export const logUnhandledError: ErrorHandler<WorkerEnv> = (error, c) => {
    if (isNotionClientError(error) && notionCodes.has(error.code)) {
        console.error('notion.api_error', {
            ...requestFields(c),
            code: error.code,
            upstreamStatus: 'status' in error && Number.isInteger(error.status) ? error.status : undefined,
        });
    } else {
        // Error messages, stacks and causes can embed credentials or request data.
        console.error('worker.exception', { ...requestFields(c), errorType: errorType(error) });
    }

    if ('getResponse' in error && typeof error.getResponse === 'function') {
        const response = error.getResponse() as Response;
        return c.newResponse(response.body, response);
    }
    return c.text('Internal Server Error', 500);
};
