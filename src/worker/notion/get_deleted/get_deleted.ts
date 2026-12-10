import type { GetDeletedParam, GetDeletedResult } from '@/shared/api/get_deleted/types';
import { createNotionClient } from '../client';

export async function getDeleted(token: string, param: GetDeletedParam): Promise<GetDeletedResult> {
    if (!param.existIds.length) return { missingIds: [], nextCursor: null, limitExceeded: false };

    const result = await createNotionClient(token).dataSources.query({
        data_source_id: param.dbDefine.id, result_type: 'page', page_size: 100, start_cursor: param.nextCursor,
    });
    if (result.request_status?.type === 'incomplete') {
        return { missingIds: [], nextCursor: null, limitExceeded: true };
    }
    if (result.has_more && !result.next_cursor) throw new Error('Missing Notion query cursor');
    const present = new Set(result.results.map(({ id }) => id));
    const missingIds = param.existIds.filter((id) => !present.has(id));
    return { missingIds, nextCursor: missingIds.length ? result.next_cursor : null, limitExceeded: false };
}
