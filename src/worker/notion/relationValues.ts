import type { Client, PageObjectResponse } from '@notionhq/client';

export type RelationValue = Extract<PageObjectResponse['properties'][string], { type: 'relation' }>;

export function isRelationTruncated(property: RelationValue) {
    return 'has_more' in property ? property.has_more === true : property.relation.length >= 25;
}

export async function readRelationIds(notion: Client, pageId: string, property: RelationValue): Promise<string[]> {
    if (!isRelationTruncated(property)) return property.relation.map(({ id }) => id);

    const ids: string[] = [];
    let cursor: string | null = null;
    do {
        const response = await notion.pages.properties.retrieve({
            page_id: pageId, property_id: property.id, start_cursor: cursor ?? undefined,
        });
        if (response.object !== 'list' || response.property_item.type !== 'relation') {
            throw new Error('Expected complete relation property values');
        }
        for (const item of response.results) {
            if (item.type !== 'relation') throw new Error('Expected a relation property item');
            ids.push(item.relation.id);
        }
        if (response.has_more && !response.next_cursor) throw new Error('Missing Notion relation cursor');
        cursor = response.next_cursor;
    } while (cursor);
    return ids;
}
