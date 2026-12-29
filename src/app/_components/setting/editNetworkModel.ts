import type { DataSet, DbDefine, NetworkDefine, NodeItem, PropertyKey, RelationDefine } from '@/app/_types/types';

const same = (a: PropertyKey, b: PropertyKey) => a.dbId === b.dbId && a.propertyId === b.propertyId;
const samePair = (a: RelationDefine, b: RelationDefine) =>
    (same(a.from, b.from) && same(a.to, b.to)) || (same(a.from, b.to) && same(a.to, b.from));

export type EditDraft = { relations?: PropertyKey[]; properties?: PropertyKey[] };
export type EditRelation = { definition: RelationDefine; name: string; existing: boolean; available: boolean };

export const editableProperty = (type: string) => ['select', 'multi_select', 'url'].includes(type);
export function initialEditDraft(base: NetworkDefine): Required<EditDraft> {
    return {
        relations: base.relationList.map(relation => relation.from),
        properties: base.dbList.flatMap(db => db.properties.filter(p => editableProperty(p.type)).map(p => ({ dbId: db.id, propertyId: p.id }))),
    };
}

function reachable(seeds: string[], relations: RelationDefine[]) {
    const included = new Set(seeds);
    let changed = true;
    while (changed) {
        changed = false;
        for (const { from, to } of relations) {
            if (included.has(from.dbId) && !included.has(to.dbId)) { included.add(to.dbId); changed = true; }
            if (included.has(to.dbId) && !included.has(from.dbId)) { included.add(from.dbId); changed = true; }
        }
    }
    return included;
}

/** Keep existing definitions and their orientation. Only the user's explicit selection changes membership. */
export function resolveNetworkEdit(base: NetworkDefine, live: DbDefine[], draft: Required<EditDraft>) {
    const liveMap = new Map(live.map(db => [db.id, db]));
    const baseMap = new Map(base.dbList.map(db => [db.id, db]));
    const liveRelations = live.flatMap(db => db.properties.flatMap(p => p.type === 'relation' ? [{
        definition: {
            from: { dbId: db.id, propertyId: p.id },
            to: { dbId: p.relation.data_source_id, propertyId: p.relation.dual_property?.synced_property_id ?? p.id },
        },
        name: p.name,
        existing: false,
        available: liveMap.has(p.relation.data_source_id),
    }] : []));
    const choices: EditRelation[] = base.relationList.map(definition => ({
        definition,
        name: liveMap.get(definition.from.dbId)?.properties.find(p => p.id === definition.from.propertyId)?.name
            ?? baseMap.get(definition.from.dbId)?.properties.find(p => p.id === definition.from.propertyId)?.name
            ?? definition.from.propertyId,
        existing: true,
        available: liveRelations.some(item => item.available
            && same(item.definition.from, definition.from) && same(item.definition.to, definition.to)),
    }));
    for (const item of liveRelations) {
        if (!choices.some(choice => samePair(choice.definition, item.definition) || same(choice.definition.from, item.definition.from))) choices.push(item);
    }

    const root = base.dbList[0]?.id;
    if (!root) return { choices: [], included: [], unavailable: [], unavailableRelations: [], removed: [], network: undefined };
    // Older definitions may have disconnected sources; do not silently remove them.
    const originalReach = reachable([root], base.relationList);
    const seeds = [root, ...base.dbList.filter(db => !originalReach.has(db.id)).map(db => db.id)];
    const selected = choices.filter(item => draft.relations.some(key => same(key, item.definition.from)));
    const includedIds = reachable(seeds, selected.map(item => item.definition));
    const selectedIncluded = selected.filter(item => includedIds.has(item.definition.from.dbId) && includedIds.has(item.definition.to.dbId));
    const ids = [...base.dbList.map(db => db.id).filter(id => includedIds.has(id)), ...Array.from(includedIds).filter(id => !baseMap.has(id))];

    const included = ids.flatMap(id => {
        const old = baseMap.get(id), current = liveMap.get(id);
        if (!old && !current) return [];
        // Retain the existing property order (it also determines node color precedence).
        const oldProperties = old?.properties ?? [];
        const properties = [
            ...oldProperties.map(p => current?.properties.find(q => p.id === q.id && p.type === q.type) ?? p),
            ...(current?.properties.filter(p => !oldProperties.some(q => q.id === p.id)) ?? []),
        ];
        return [{ ...old, ...current, properties, nodeStyle: old?.nodeStyle ?? current?.nodeStyle } as DbDefine];
    });
    const network: NetworkDefine = {
        workspaceId: base.workspaceId,
        dbList: included.map(db => ({
            ...db,
            properties: db.properties.filter(p => !editableProperty(p.type) || draft.properties.some(key => key.dbId === db.id && key.propertyId === p.id)),
        })),
        relationList: selectedIncluded.map(item => item.definition),
    };

    return {
        choices: choices.filter(item => includedIds.has(item.definition.from.dbId) || includedIds.has(item.definition.to.dbId)),
        included,
        unavailable: ids.filter(id => !liveMap.has(id)),
        unavailableRelations: selectedIncluded.filter(item => !item.available),
        removed: base.dbList.filter(db => !includedIds.has(db.id)),
        network,
    };
}

/** Preserve the graph cache and positions for all retained data sources. No full relayout. */
export function applyNetworkEdit(dataset: DataSet, definition: NetworkDefine): DataSet {
    const dbMap = new Map(definition.dbList.map(db => [db.id, db]));
    const dataMap = Object.fromEntries(Object.entries(dataset.dataMap).flatMap(([id, data]) => {
        const db = dbMap.get(id);
        if (!db) return [];
        const properties = new Set(db.properties.map(p => p.id));
        const prune = (item: NodeItem): NodeItem => ({
            ...item,
            filterPropertyValue: Object.fromEntries(Object.entries(item.filterPropertyValue).filter(([key]) => properties.has(key))),
            urlPropertyValue: Object.fromEntries(Object.entries(item.urlPropertyValue).filter(([key]) => properties.has(key))),
        });
        return [[id, { ...data, items: data.items.map(prune), overflowItems: data.overflowItems?.map(prune) }]];
    }));
    return {
        ...dataset,
        networkDefine: definition,
        dataMap,
        // Retain even hidden source positions, so re-adding it can restore its layout.
        positionMap: dataset.positionMap,
        edges: dataset.edges.filter(edge => definition.relationList.some(relation => same(relation.from, edge.def.from) && same(relation.to, edge.def.to))),
    };
}
