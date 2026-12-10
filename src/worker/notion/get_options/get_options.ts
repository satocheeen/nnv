import type { Client } from '@notionhq/client';
import type { DbDefineWithRelation } from '@/app/_types/types';
import { createNotionClient } from '../client';
import { type FilterPropertyDefine, type GetOptionsParam, type GetOptionsResult } from '@/shared/api/get_options/types';

/**
 * 選択項目の選択肢一覧を返す
 */
export const getOptions = async(token: string, param: GetOptionsParam): Promise<GetOptionsResult> => {
    const notion = createNotionClient(token);
    
    const { properties, queryPropertyIds } = await getQuerySchema(notion, param.dbDefine);
    const selectedIds = new Set(param.dbDefine.properties.map(({ id }) => id));
    const filterPropOptions: FilterPropertyDefine[] = [];
    for (const property of properties) {
        if (!selectedIds.has(property.id)) continue;
        const options = property.type === 'select' ? property.select.options
            : property.type === 'multi_select' ? property.multi_select.options : undefined;
        if (!options) continue;
        filterPropOptions.push({
            propertyId: property.id,
            propertyName: property.name,
            options: options.map(({ id, name, color }) => ({ id, name, color })),
        });
    }

    return {
        filterPropertyDefines: filterPropOptions,
        queryPropertyIds,
    }
}

export async function getQuerySchema(notion: Client, define: DbDefineWithRelation) {
    const schema = await notion.dataSources.retrieve({ data_source_id: define.id });
    if (!('properties' in schema)) throw new Error('Data source schema is unavailable');

    const properties = Object.values(schema.properties);
    const configuredIds = new Set([...define.properties.map(({ id }) => id), ...define.relationColIds]);
    const queryPropertyIds = properties
        .filter((property) => property.type === 'title' || configuredIds.has(property.id))
        .map(({ id }) => id);
    return { properties, queryPropertyIds };
}
