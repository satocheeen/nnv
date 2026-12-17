import { isFullDatabase } from '@notionhq/client';
import type { PageIconResponse } from '@notionhq/client';
import type { Icon } from '@/app/_types/types';
import type { DbInfo, NotionProperty } from '@/shared/api/get_dblist/types';
import { createNotionClient } from '../client';

export type DbListDiagnostics = {
    stage: 'client_init' | 'search_request' | 'search_results' | 'source_check'
        | 'source_properties' | 'property_check' | 'relation_property'
        | 'multi_select_options' | 'select_options' | 'source_parent'
        | 'source_title' | 'source_icon' | 'search_cursor'
        | 'parent_database_request' | 'parent_database_title';
    searchPage: number;
    sourceIndex: number;
    propertyIndex: number;
    parentLookup: number;
    skippedInvalidSources: number;
};

function toIcon(icon: PageIconResponse | null): Icon | null {
    if (icon?.type === 'emoji' || icon?.type === 'file') return icon;
    if (icon?.type === 'external' || icon?.type === 'custom_emoji') {
        const url = icon.type === 'external' ? icon.external.url : icon.custom_emoji.url;
        return { type: 'file', file: { url } };
    }
    return null;
}

export async function getDbList(token: string, diagnostics: DbListDiagnostics): Promise<DbInfo[]> {
    const notion = createNotionClient(token);
    const groups = new Map<string, DbInfo[]>();
    let cursor: string | null = null;
    do {
        diagnostics.stage = 'search_request';
        diagnostics.searchPage++;
        diagnostics.sourceIndex = 0;
        diagnostics.propertyIndex = 0;
        const response = await notion.search({
            filter: { property: 'object', value: 'data_source' },
            start_cursor: cursor ?? undefined,
        });
        diagnostics.stage = 'search_results';
        for (const source of response.results) {
            diagnostics.stage = 'source_check';
            diagnostics.sourceIndex++;
            diagnostics.propertyIndex = 0;
            // Check the runtime value before narrowing the SDK's response type.
            if (source === null || typeof source !== 'object' || Array.isArray(source)) {
                diagnostics.skippedInvalidSources++;
                continue;
            }
            if (source.object !== 'data_source' || !('title' in source) || source.in_trash) continue;
            const properties: DbInfo['properties'] = {};
            diagnostics.stage = 'source_properties';
            for (const [name, property] of Object.entries(source.properties)) {
                diagnostics.stage = 'property_check';
                diagnostics.propertyIndex++;
                switch (property.type) {
                    case 'relation': {
                        diagnostics.stage = 'relation_property';
                        const { data_source_id } = property.relation;
                        const normalized: NotionProperty = {
                            id: property.id, name: property.name, type: 'relation',
                            relation: { data_source_id },
                        };
                        if ('dual_property' in property.relation) {
                            normalized.relation.dual_property = property.relation.dual_property;
                        }
                        properties[name] = normalized;
                        break;
                    }
                    case 'multi_select':
                        diagnostics.stage = 'multi_select_options';
                        properties[name] = {
                            id: property.id, name: property.name, type: 'multi_select',
                            multi_select: { options: property.multi_select.options.map(({ id, name, color }) => ({ id, name, color })) },
                        };
                        break;
                    case 'select':
                        diagnostics.stage = 'select_options';
                        properties[name] = {
                            id: property.id, name: property.name, type: 'select',
                            select: { options: property.select.options.map(({ id, name, color }) => ({ id, name, color })) },
                        };
                        break;
                    case 'title':
                    case 'url':
                        properties[name] = { id: property.id, name: property.name, type: property.type };
                        break;
                }
            }
            diagnostics.propertyIndex = 0;
            diagnostics.stage = 'source_parent';
            const databaseId = source.parent.database_id;
            const group = groups.get(databaseId) ?? [];
            diagnostics.stage = 'source_title';
            const title = source.title.map((part) => part.plain_text).join('');
            diagnostics.stage = 'source_icon';
            group.push({
                id: source.id,
                title,
                icon: toIcon(source.icon),
                properties,
            });
            groups.set(databaseId, group);
        }
        diagnostics.stage = 'search_cursor';
        diagnostics.sourceIndex = 0;
        diagnostics.propertyIndex = 0;
        cursor = response.next_cursor;
    } while (cursor);

    for (const [database_id, group] of groups) {
        if (group.length < 2) continue;
        diagnostics.stage = 'parent_database_request';
        diagnostics.parentLookup++;
        const database = await notion.databases.retrieve({ database_id });
        diagnostics.stage = 'parent_database_title';
        if (isFullDatabase(database)) {
            const databaseName = database.title.map((part) => part.plain_text).join('');
            group.forEach((source) => { source.databaseName = databaseName; });
        }
    }
    return [...groups.values()].flat();
}
