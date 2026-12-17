import { Hono } from 'hono';
import type { Context, Handler } from 'hono';
import type { JSONValue } from 'hono/utils/types';
import { HTTPException } from 'hono/http-exception';
import { isPublicIntegration } from '../env';
import type { WorkerEnv } from '../env';
import { errorType, logBackendWarning } from '../logging';
import { isSameOrigin, readNotionSession } from './session';
import { createPage } from './create_page/create_page';
import { createRelation } from './create_relation/create_relation';
import { getData } from './get_data/get_data';
import { getDbList } from './get_dblist/get_dblist';
import type { DbListDiagnostics } from './get_dblist/get_dblist';
import { getDeleted } from './get_deleted/get_deleted';
import { getImage } from './getImage';
import { getOptions } from './get_options/get_options';
import type { OptionsDiagnostics } from './get_options/get_options';
import type { GetOptionsParam } from '@/shared/api/get_options/types';
import { getSingleData } from './get_singledata/get_singledata';
import { removeRelation } from './remove_relation/remove_relation';
import { resolveLegacyDatabase } from './resolveLegacyDatabase';
import type { ResolveLegacyDatabaseParam } from '@/shared/api/resolve_legacy_database/types';

function notionHandler<Params>(
    action: (token: string, params: Params, context: Context<WorkerEnv>) => Promise<JSONValue | undefined>,
): Handler<WorkerEnv> {
    return async (c) => {
        c.header('Cache-Control', 'no-store');
        if (!isSameOrigin(c)) return c.json({ err: 'invalid origin' }, 403);

        const body = await c.req.json<{ workspaceId?: unknown; params: Params }>().catch(() => null);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return c.json({ err: 'invalid request' }, 400);
        }

        let token = c.env.NOTION_INTERNAL_KEY;
        if (isPublicIntegration(c.env)) {
            const session = await readNotionSession(c);
            if (!session) return c.json({ err: 'no session' }, 401);
            if (body.workspaceId !== session.workspace.id) {
                return c.json({ err: 'workspace mismatch' }, 409);
            }
            token = session.accessToken;
        }
        if (!token) return c.json({ err: 'no token' }, 400);
        const result = await action(token, body.params, c);
        if (result === undefined) {
            logBackendWarning(c, 'notion.empty_handler_result', {});
            return c.text('Internal Server Error', 500);
        }
        return c.json(result);
    };
}

export const notionRoutes = new Hono<WorkerEnv>();
notionRoutes.post('/resolve_legacy_database', notionHandler<ResolveLegacyDatabaseParam>(async (token, params) => {
    const databaseId = params?.databaseId;
    if (typeof databaseId !== 'string' || !/^(?:[\da-f]{32}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(databaseId)) {
        throw new HTTPException(400, { message: 'Invalid database ID' });
    }
    return resolveLegacyDatabase(token, databaseId);
}));
notionRoutes.post('/get_dblist', notionHandler(async (token, _params, c) => {
    const diagnostics: DbListDiagnostics = {
        stage: 'client_init', searchPage: 0, sourceIndex: 0, propertyIndex: 0, parentLookup: 0,
        skippedInvalidSources: 0,
    };
    try {
        const sources = await getDbList(token, diagnostics);
        if (diagnostics.skippedInvalidSources > 0) {
            logBackendWarning(c, 'notion.get_dblist_invalid_sources', {
                skippedInvalidSources: diagnostics.skippedInvalidSources,
            });
        }
        return sources;
    } catch (error) {
        logBackendWarning(c, 'notion.get_dblist_failed', { ...diagnostics, errorType: errorType(error) });
        throw error;
    }
}));
notionRoutes.post('/get_data', notionHandler(getData));
notionRoutes.post('/get_image', notionHandler(getImage));
notionRoutes.post('/get_options', notionHandler<GetOptionsParam>(async (token, params, c) => {
    const diagnostics: OptionsDiagnostics = {
        stage: 'client_init', skippedSchemaProperties: 0, skippedOptionLists: 0,
    };
    try {
        const result = await getOptions(token, params, diagnostics);
        if (diagnostics.skippedSchemaProperties || diagnostics.skippedOptionLists) {
            logBackendWarning(c, 'notion.get_options_invalid_properties', {
                skippedSchemaProperties: diagnostics.skippedSchemaProperties,
                skippedOptionLists: diagnostics.skippedOptionLists,
            });
        }
        return result;
    } catch (error) {
        logBackendWarning(c, 'notion.get_options_failed', { ...diagnostics, errorType: errorType(error) });
        throw error;
    }
}));
notionRoutes.post('/get_singledata', notionHandler(getSingleData));
notionRoutes.post('/get_deleted', notionHandler(getDeleted));
notionRoutes.post('/create_page', notionHandler(createPage));
notionRoutes.post('/create_relation', notionHandler(createRelation));
notionRoutes.post('/remove_relation', notionHandler(async (token, params: Parameters<typeof removeRelation>[1]) => {
    await removeRelation(token, params);
    return { result: 'ok' };
}));
