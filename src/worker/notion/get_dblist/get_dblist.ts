import { isFullDatabase, isFullDataSource } from '@notionhq/client';
import type { PageIconResponse } from '@notionhq/client';
import type { Icon } from '@/app/_types/types';
import type { DbInfo, NotionProperty } from '@/shared/api/get_dblist/types';
import { createNotionClient } from '../client';

function toIcon(icon: PageIconResponse | null): Icon | null {
    if (icon?.type === 'emoji' || icon?.type === 'file') return icon;
    if (icon?.type === 'external' || icon?.type === 'custom_emoji') {
        const url = icon.type === 'external' ? icon.external.url : icon.custom_emoji.url;
        return { type: 'file', file: { url } };
    }
    return null;
}

export async function getDbList(token: string): Promise<DbInfo[]> {
    const notion = createNotionClient(token);
    const groups = new Map<string, DbInfo[]>();
    let cursor: string | null = null;
    do {
        const response = await notion.search({
            filter: { property: 'object', value: 'data_source' },
            start_cursor: cursor ?? undefined,
        });
        for (const source of response.results) {
            if (!isFullDataSource(source) || source.in_trash) continue;
            const properties: DbInfo['properties'] = {};
            for (const [name, property] of Object.entries(source.properties)) {
                switch (property.type) {
                    case 'relation': {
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
                        properties[name] = {
                            id: property.id, name: property.name, type: 'multi_select',
                            multi_select: { options: property.multi_select.options.map(({ id, name, color }) => ({ id, name, color })) },
                        };
                        break;
                    case 'select':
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
            const group = groups.get(source.parent.database_id) ?? [];
            group.push({
                id: source.id,
                title: source.title.map((part) => part.plain_text).join(''),
                icon: toIcon(source.icon),
                properties,
            });
            groups.set(source.parent.database_id, group);
        }
        cursor = response.next_cursor;
    } while (cursor);

    for (const [database_id, group] of groups) {
        if (group.length < 2) continue;
        const database = await notion.databases.retrieve({ database_id });
        if (isFullDatabase(database)) {
            const databaseName = database.title.map((part) => part.plain_text).join('');
            group.forEach((source) => { source.databaseName = databaseName; });
        }
    }
    return [...groups.values()].flat();
}
