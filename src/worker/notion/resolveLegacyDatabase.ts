import { APIErrorCode, isFullDatabase, isNotionClientError } from '@notionhq/client';
import type { ResolveLegacyDatabaseResult } from '@/shared/api/resolve_legacy_database/types';
import { createNotionClient } from './client';

export async function resolveLegacyDatabase(token: string, databaseId: string): Promise<ResolveLegacyDatabaseResult> {
    const notion = createNotionClient(token);
    try {
        const database = await notion.databases.retrieve({ database_id: databaseId });
        if (!isFullDatabase(database) || database.in_trash || !Array.isArray(database.data_sources)) {
            return { status: 'unavailable' };
        }
        if (database.data_sources.length > 1) return { status: 'ambiguous' };
        const sourceId = database.data_sources[0]?.id;
        return typeof sourceId === 'string' && sourceId
            ? { status: 'resolved', dataSourceId: sourceId }
            : { status: 'unavailable' };
    } catch (error) {
        if (isNotionClientError(error) && (error.code === APIErrorCode.ObjectNotFound
            || error.code === APIErrorCode.RestrictedResource)) {
            return { status: 'unavailable' };
        }
        throw error;
    }
}
