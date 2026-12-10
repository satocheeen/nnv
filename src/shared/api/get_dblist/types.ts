import type { DbDefine, Icon, OptionItem } from '@/app/_types/types';

export type DbInfo = {
    id: string; // Notion data source ID
    icon: Icon | null;
    title: string;
    databaseName?: string; // Display only
    properties: { [name: string]: NotionProperty };
};

export type WorkspaceInfo = {
    workspaceId: string;
    workspaceName: string;
    dbDefines: DbDefine[];
    databaseNames: Record<string, string>;
};

export type NotionProperty = { id: string; name: string } & (
    | { type: 'title' | 'url' }
    | { type: 'select'; select: { options: OptionItem[] } }
    | { type: 'multi_select'; multi_select: { options: OptionItem[] } }
    | {
        type: 'relation';
        relation: {
            data_source_id: string;
            dual_property?: { synced_property_id: string; synced_property_name: string };
        };
    }
);
