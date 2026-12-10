import { isFullPage } from '@notionhq/client';
import type { Edge } from '@/app/_types/types';
import { createNotionClient } from './client';
import { readRelationIds } from './relationValues';

export async function updateRelation(token: string, edge: Edge, add: boolean) {
    const notion = createNotionClient(token);
    const page = await notion.pages.retrieve({ page_id: edge.from });
    if (!isFullPage(page) || page.parent.type !== 'data_source_id' || page.parent.data_source_id !== edge.def.from.dbId) {
        throw new Error('Page does not belong to the selected data source');
    }

    const property = Object.values(page.properties).find((item) => item.id === edge.def.from.propertyId);
    if (property?.type !== 'relation') throw new Error('Notion relation property is unavailable');
    const ids = await readRelationIds(notion, page.id, property);
    const nextIds = add ? [...new Set([...ids, edge.to])] : ids.filter((id) => id !== edge.to);

    if (nextIds.length !== ids.length) {
        const result = await notion.pages.update({
            page_id: page.id,
            properties: { [property.id]: { relation: nextIds.map((id) => ({ id })) } },
            in_trash: false,
        });
        return result.id;
    }
    return page.id;
}
