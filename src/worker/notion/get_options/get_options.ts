import type { Client } from '@notionhq/client';
import type { DbDefineWithRelation } from '@/app/_types/types';
import { createNotionClient } from '../client';
import { type FilterPropertyDefine, type GetOptionsParam, type GetOptionsResult } from '@/shared/api/get_options/types';
import { Colors } from '@/app/_define/const';

export type OptionsDiagnostics = {
    stage: 'client_init' | 'request_definition' | 'sdk_data_sources_unavailable'
        | 'retrieve_schema' | 'read_schema' | 'select_options' | 'multi_select_options';
    skippedSchemaProperties: number;
    skippedOptionLists: number;
};

/**
 * 選択項目の選択肢一覧を返す
 */
export async function getOptions(token: string, param: GetOptionsParam, diagnostics: OptionsDiagnostics): Promise<GetOptionsResult> {
    const notion = createNotionClient(token);

    diagnostics.stage = 'request_definition';
    const { properties, queryPropertyIds } = await getQuerySchema(notion, param?.dbDefine, diagnostics);
    const selectedIds = new Set(param.dbDefine.properties.map(({ id }) => id));
    const filterPropOptions: FilterPropertyDefine[] = [];
    for (const property of properties) {
        if (!selectedIds.has(property.id)) continue;
        if (property.type !== 'select' && property.type !== 'multi_select') continue;
        diagnostics.stage = property.type === 'select' ? 'select_options' : 'multi_select_options';
        const options = property.type === 'select' ? property.select?.options : property.multi_select?.options;
        if (!Array.isArray(options) || !options.every((option) =>
            option && typeof option.id === 'string' && typeof option.name === 'string'
            && Object.hasOwn(Colors, option.color))) {
            // Omitting this update preserves the previously saved choices.
            diagnostics.skippedOptionLists++;
            continue;
        }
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

export async function getQuerySchema(notion: Client, define: DbDefineWithRelation | undefined, diagnostics?: OptionsDiagnostics) {
    if (!define || typeof define.id !== 'string' || !Array.isArray(define.properties)
        || !define.properties.every((property) => property && typeof property.id === 'string')
        || !Array.isArray(define.relationColIds)) {
        throw new Error('Invalid data source definition');
    }
    if (typeof notion.dataSources?.retrieve !== 'function') {
        if (diagnostics) diagnostics.stage = 'sdk_data_sources_unavailable';
        throw new Error('Installed Notion SDK does not support retrieving data sources');
    }
    if (diagnostics) diagnostics.stage = 'retrieve_schema';
    const schema = await notion.dataSources.retrieve({ data_source_id: define.id });
    if (diagnostics) diagnostics.stage = 'read_schema';
    if (!schema || typeof schema !== 'object' || !('properties' in schema)
        || !schema.properties || typeof schema.properties !== 'object' || Array.isArray(schema.properties)) {
        throw new Error('Data source schema is unavailable');
    }

    const returned = Object.values(schema.properties);
    const properties = returned.filter((property) => property && typeof property.id === 'string'
        && typeof property.type === 'string');
    if (diagnostics) diagnostics.skippedSchemaProperties = returned.length - properties.length;
    const configuredIds = new Set([...define.properties.map(({ id }) => id), ...define.relationColIds]);
    // Avoid an incomplete query projection if malformed schema entries could hide configured fields.
    if (properties.length !== returned.length) {
        const availableIds = new Set(properties.map(({ id }) => id));
        if ([...configuredIds].some((id) => !availableIds.has(id))) {
            throw new Error('Data source schema is incomplete');
        }
    }
    const queryPropertyIds = properties
        .filter((property) => property.type === 'title' || configuredIds.has(property.id))
        .map(({ id }) => id);
    return { properties, queryPropertyIds };
}
