import { Colors } from '../_define/const';
import type { DataSet, DbDefine, NodeItem, OptionItem, PropertyKey, RelationDefineKey } from '../_types/types';
import type { NotionProperty } from '@/shared/api/get_dblist/types';
import { DATA_SOURCE_PAGE_LIMIT } from '@/shared/notion/limits';

type LegacyProperty = {
    id: string;
    name: string;
    type: NotionProperty['type'];
    isUse?: boolean;
    useFilter?: boolean;
    options?: OptionItem[];
    select?: { options: OptionItem[] };
    multi_select?: { options: OptionItem[] };
    relation?: Partial<PropertyKey> & {
        database_id?: string;
        dual_property?: { synced_property_id: string; synced_property_name: string };
    };
};

type LegacyDb = Omit<DbDefine, 'properties'> & { properties: LegacyProperty[] };
type LegacyNode = Omit<NodeItem, 'urlPropertyValue' | 'imageGotFlag'> & {
    urlPropertyValue?: NodeItem['urlPropertyValue'];
    imageGotFlag?: boolean;
    position?: { x: number; y: number };
};

export type LegacyDataset = Omit<DataSet, 'networkDefine' | 'dataMap'> & {
    networkDefine: Omit<DataSet['networkDefine'], 'dbList'> & { dbList: LegacyDb[] };
    dataMap: Record<string, { id: string; items: LegacyNode[] }>;
};

export const normalizeNotionId = (id: string) => id.replaceAll('-', '').toLowerCase();

export function readLegacyDataset(value: unknown): LegacyDataset {
    const dataset = value as LegacyDataset;
    if (!dataset || typeof dataset.id !== 'string' || typeof dataset.name !== 'string'
        || typeof dataset.networkDefine?.workspaceId !== 'string'
        || !Array.isArray(dataset.networkDefine.dbList) || !dataset.networkDefine.dbList.length
        || !Array.isArray(dataset.networkDefine.relationList) || !Array.isArray(dataset.edges)
        || !isRecord(dataset.dataMap) || !isRecord(dataset.positionMap)) {
        throw new Error('Invalid saved dataset');
    }
    return dataset;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object' && !Array.isArray(value);
}

export function getLegacyDatabaseIds(dataset: LegacyDataset): string[] {
    const { dbList, relationList } = dataset.networkDefine;
    const ids = [...dbList.map(({ id }) => id), ...Object.keys(dataset.dataMap), ...Object.keys(dataset.positionMap)];
    for (const relation of [...relationList, ...dataset.edges.map(({ def }) => def)]) {
        ids.push(relation.from.dbId, relation.to.dbId);
    }
    if (ids.some((id) => typeof id !== 'string' || !id)) throw new Error('Invalid saved database ID');
    return [...new Map(ids.map((id) => [normalizeNotionId(id), id])).values()];
}

function thumbnailDataUrl(value?: string): string | undefined {
    if (!value) return;
    const parts = /^data:(image(?:\/[\w.+-]+)?);base64,([\w+/=\s]*)$/i.exec(value);
    if (!parts) throw new Error('Invalid saved thumbnail');
    const payload = parts[2].replace(/\s/g, '');
    if (!payload) return;

    // Sharp returned its input format. The legacy URL omitted the subtype.
    const header = atob(payload.slice(0, 48));
    let mime: string | undefined;
    if (header.startsWith('\xFF\xD8\xFF')) mime = 'image/jpeg';
    else if (header.startsWith('\x89PNG\r\n\x1A\n')) mime = 'image/png';
    else if (header.startsWith('GIF8')) mime = 'image/gif';
    else if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') mime = 'image/webp';
    else if (header.slice(4, 8) === 'ftyp' && /avif|avis/.test(header.slice(8))) mime = 'image/avif';
    else if (header.startsWith('II*\0') || header.startsWith('MM\0*')) mime = 'image/tiff';
    else if (header.startsWith('BM')) mime = 'image/bmp';
    else if (header.startsWith('\0\0\x01\0')) mime = 'image/x-icon';
    else throw new Error('Unknown saved thumbnail format');
    return `data:${mime};base64,${payload}`;
}

function convertNode(node: LegacyNode): NodeItem {
    if (typeof node.id !== 'string' || typeof node.name !== 'string' || typeof node.url !== 'string'
        || typeof node.lastEditedTime !== 'string' || !isRecord(node.filterPropertyValue)
        || (node.urlPropertyValue !== undefined && !isRecord(node.urlPropertyValue))) {
        throw new Error('Invalid saved page');
    }
    return {
        id: node.id,
        name: node.name,
        url: node.url,
        lastEditedTime: node.lastEditedTime,
        filterPropertyValue: node.filterPropertyValue,
        urlPropertyValue: node.urlPropertyValue ?? {},
        imageGotFlag: node.imageGotFlag ?? Boolean(node.imageBase64),
        imageBase64: thumbnailDataUrl(node.imageBase64),
    };
}

export function convertDataset(dataset: LegacyDataset, mappings: ReadonlyMap<string, string>, workspaceId: string): DataSet {
    const sourceId = (databaseId: string) => {
        const id = mappings.get(normalizeNotionId(databaseId));
        if (!id) throw new Error('Missing data source mapping');
        return id;
    };
    const { dbList, relationList } = dataset.networkDefine;
    const convertRelation = ({ from, to }: RelationDefineKey): RelationDefineKey => {
        if (typeof from.propertyId !== 'string') throw new Error('Invalid saved relation');
        return {
            from: { dbId: sourceId(from.dbId), propertyId: from.propertyId },
            to: { dbId: sourceId(to.dbId), propertyId: to.propertyId ?? from.propertyId },
        };
    };
    const toProperty = (db: LegacyDb, property: LegacyProperty): NotionProperty[] => {
        const { id, name, type } = property;
        if (typeof id !== 'string' || typeof name !== 'string') throw new Error('Invalid saved property');
        const isSelected = property.isUse ?? property.useFilter ?? true;
        if (type === 'title' || (type === 'url' && isSelected)) return [{ id, name, type }];
        if (type === 'select' || type === 'multi_select') {
            if (!isSelected) return [];
            const options = property.options ?? property[type]?.options ?? [];
            if (!Array.isArray(options) || options.some((option) => !option || typeof option.id !== 'string'
                || typeof option.name !== 'string' || !Object.hasOwn(Colors, option.color))) {
                throw new Error('Invalid saved filter options');
            }
            return type === 'select' ? [{ id, name, type, select: { options } }]
                : [{ id, name, type, multi_select: { options } }];
        }
        if (type !== 'relation') return [];

        const opposite = relationList.flatMap(({ from, to }) => {
            if (from.dbId === db.id && from.propertyId === id) return [to];
            if (to.dbId === db.id && to.propertyId === id) return [from];
            return [];
        })[0];
        const databaseId = property.relation?.dbId ?? property.relation?.database_id ?? opposite?.dbId;
        const targetSourceId = databaseId && mappings.get(normalizeNotionId(databaseId));
        if (!targetSourceId) return []; // The setting dialog retrieves unrelated properties from Notion.
        const relation: Extract<NotionProperty, { type: 'relation' }>['relation'] = { data_source_id: targetSourceId };
        const syncedId = property.relation?.propertyId ?? property.relation?.dual_property?.synced_property_id ?? opposite?.propertyId;
        const syncedName = dbList.find((candidate) => candidate.id === databaseId)?.properties.find((candidate) => candidate.id === syncedId)?.name
            ?? property.relation?.dual_property?.synced_property_name;
        if (syncedId && syncedName) relation.dual_property = { synced_property_id: syncedId, synced_property_name: syncedName };
        return [{ id, name, type, relation }];
    };

    const positionMap = Object.fromEntries(Object.entries(dataset.positionMap).map(([id, positions]) => {
        if (!isRecord(positions) || Object.values(positions).some((position) => !position
            || !Number.isFinite(position.x) || !Number.isFinite(position.y))) throw new Error('Invalid saved position');
        return [sourceId(id), { ...positions }];
    }));
    if (Object.keys(positionMap).length !== Object.keys(dataset.positionMap).length) {
        throw new Error('Duplicate saved positions');
    }
    const dataMap = Object.fromEntries(Object.entries(dataset.dataMap).map(([id, cache]) => {
        const dataSourceId = sourceId(id);
        const items = cache.items.map((node) => {
            if (node.position && Number.isFinite(node.position.x) && Number.isFinite(node.position.y)) {
                const positions = positionMap[dataSourceId] ?? (positionMap[dataSourceId] = {});
                if (!Object.hasOwn(positions, node.id)) positions[node.id] = node.position;
            }
            return convertNode(node);
        });
        if (items.length <= DATA_SOURCE_PAGE_LIMIT) return [dataSourceId, { id: dataSourceId, items }];
        items.sort((a, b) => b.lastEditedTime.localeCompare(a.lastEditedTime));
        return [dataSourceId, {
            id: dataSourceId,
            items: items.slice(0, DATA_SOURCE_PAGE_LIMIT),
            overflowItems: items.slice(DATA_SOURCE_PAGE_LIMIT),
        }];
    }));
    if (Object.keys(dataMap).length !== Object.keys(dataset.dataMap).length
        || new Set(dbList.map(({ id }) => sourceId(id))).size !== dbList.length) {
        throw new Error('Duplicate saved data source');
    }

    return {
        id: dataset.id,
        name: dataset.name,
        networkDefine: {
            workspaceId,
            dbList: dbList.map((db) => ({
                id: sourceId(db.id), name: db.name, icon: db.icon ?? null, nodeStyle: db.nodeStyle,
                properties: db.properties.flatMap((property) => toProperty(db, property)),
            })),
            relationList: relationList.map((relation) => ({ ...convertRelation(relation), arrowStyle: relation.arrowStyle })),
        },
        dataMap,
        positionMap,
        edges: dataset.edges.map(({ def, from, to }) => ({ def: convertRelation(def), from, to })),
    };
}
