import type { PageObjectResponse } from '@notionhq/client';
import { isFullPage } from '@notionhq/client';
import type { DbDefineWithRelation } from '@/app/_types/types';
import type { GetDataItem, GetDataParam, GetDataResult } from '@/shared/api/get_data/types';
import { DATA_SOURCE_PAGE_LIMIT } from '@/shared/notion/limits';
import { createNotionClient } from '../client';
import { isRelationTruncated } from '../relationValues';
import { getQuerySchema } from '../get_options/get_options';

export async function getData(token: string, param: GetDataParam): Promise<GetDataResult> {
    const notion = createNotionClient(token);
    const filterProperties = param.queryPropertyIds ?? (await getQuerySchema(notion, param.dbDefine)).queryPropertyIds;
    const pageSize = Math.min(100, param.pageSize ?? 100, DATA_SOURCE_PAGE_LIMIT);
    if (!Number.isInteger(pageSize) || pageSize < 1) throw new Error('Invalid page size');

    const result = await notion.dataSources.query({
        data_source_id: param.dbDefine.id,
        filter_properties: filterProperties,
        result_type: 'page',
        page_size: pageSize,
        start_cursor: param.nextCursor,
        sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }],
    });
    if (result.has_more && !result.next_cursor) throw new Error('Missing Notion query cursor');

    const pages = result.results.filter(isFullPage);
    if (pages.length !== result.results.length) throw new Error('Notion returned partial pages');
    return {
        items: pages.map((page) => createItem(param.dbDefine, page)),
        hasMore: result.has_more,
        nextCursor: result.next_cursor,
        limitExceeded: result.request_status?.type === 'incomplete',
    };
}

export function createItem(define: DbDefineWithRelation, page: PageObjectResponse): GetDataItem {
    const properties = Object.values(page.properties);
    const title = properties.find((property) => property.type === 'title');
    const filterPropertyValue: GetDataItem['filterPropertyValue'] = {};
    const urlPropertyValue: GetDataItem['urlPropertyValue'] = {};
    const selected = new Set(define.properties.map(({ id }) => id));

    for (const property of properties) {
        if (!selected.has(property.id)) continue;
        if (property.type === 'select' && property.select?.id) {
            filterPropertyValue[property.id] = [property.select.id];
        } else if (property.type === 'multi_select') {
            filterPropertyValue[property.id] = property.multi_select.flatMap(({ id }) => id ? [id] : []);
        } else if (property.type === 'url' && property.url) {
            urlPropertyValue[property.id] = property.url;
        }
    }

    const relations = [];
    let hasMoreRelations = false;
    for (const property of properties) {
        if (property.type !== 'relation' || !define.relationColIds.includes(property.id)) continue;
        if (isRelationTruncated(property)) hasMoreRelations = true;
        relations.push({ relColId: property.id, ids: property.relation.map(({ id }) => id) });
    }
    return {
        id: page.id,
        name: title?.title.map((part) => part.plain_text).join('') ?? '',
        filterPropertyValue,
        urlPropertyValue,
        url: page.url,
        lastEditedTime: page.last_edited_time,
        relations,
        hasMoreRelations,
    };
}
