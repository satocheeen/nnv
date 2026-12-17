import { createNotionClient } from '../client';
import type { CreatePageParam } from '@/shared/api/create_page/types';

export async function createPage(token: string, param: CreatePageParam) {
    const notion = createNotionClient(token);
    const dataSourceId = param.dbDefine.id;
    const schema = await notion.dataSources.retrieve({ data_source_id: dataSourceId });
    if (!('properties' in schema)) throw new Error('Data source schema is unavailable');

    const titleProperty = Object.values(schema.properties).find((property) => property.type === 'title');
    if (!titleProperty) throw new Error('Data source has no title property');

    const result = await notion.pages.create({
        parent: { type: 'data_source_id', data_source_id: dataSourceId },
        properties: { [titleProperty.id]: { title: [{ type: 'text', text: { content: param.title } }] } },
    });
    return { result: 'ok', id: result.id };
}
