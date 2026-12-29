import type { DbDefine, NetworkDefine, PropertyKey } from '@/app/_types/types';

export type RelationChoice = {
    key: PropertyKey;
    name: string;
    sourceId: string;
    targetId: string;
    targetPropertyId: string;
    available: boolean;
};

export function sameKey(a: PropertyKey, b: PropertyKey) {
    return a.dbId === b.dbId && a.propertyId === b.propertyId;
}

function allChoices(sources: DbDefine[]): RelationChoice[] {
    const ids = new Set(sources.map(db => db.id));
    return sources.flatMap(db => db.properties.flatMap((property): RelationChoice[] => {
        if (property.type !== 'relation') return [];
        return [{
            key: { dbId: db.id, propertyId: property.id },
            name: property.name,
            sourceId: db.id,
            targetId: property.relation.data_source_id,
            targetPropertyId: property.relation.dual_property?.synced_property_id ?? property.id,
            available: ids.has(property.relation.data_source_id),
        }];
    }));
}

function samePair(a: RelationChoice, b: RelationChoice) {
    return sameKey(a.key, b.key) || (
        a.sourceId === b.targetId && b.sourceId === a.targetId
        && a.key.propertyId === b.targetPropertyId && b.key.propertyId === a.targetPropertyId
    );
}

/** Keep only permitted relations reachable from the root; remove orphaned branches. */
export function resolveSetup(sources: DbDefine[], rootId: string, selected: PropertyKey[]) {
    const root = sources.find(db => db.id === rootId);
    const all = allChoices(sources);
    const reachable = new Set<string>(root ? [root.id] : []);
    const relations: RelationChoice[] = [];
    let changed = true;
    while (changed) {
        changed = false;
        for (const key of selected) {
            const choice = all.find(item => sameKey(item.key, key));
            if (!choice?.available || !reachable.has(choice.sourceId) || relations.some(item => samePair(item, choice))) continue;
            relations.push(choice);
            reachable.add(choice.targetId);
            changed = true;
        }
    }
    // Show outgoing properties for the root and each selected target, including
    // inaccessible targets when Notion exposes their relation schema.
    const candidates = [...relations];
    for (const id of reachable) {
        for (const choice of all.filter(item => item.sourceId === id)) {
            if (!candidates.some(item => samePair(item, choice))) candidates.push(choice);
        }
    }
    const dbList = [...reachable].flatMap(id => {
        const db = sources.find(item => item.id === id);
        return db ? [db] : [];
    });
    return { dbList, relations, candidates };
}

export function buildInitialNetwork(workspaceId: string, sources: DbDefine[], rootId: string, selected: PropertyKey[]): NetworkDefine | undefined {
    const { dbList, relations } = resolveSetup(sources, rootId, selected);
    if (!dbList.length) return undefined;
    return {
        workspaceId,
        dbList: dbList.map(db => ({
            ...db,
            // Filter and URL properties can be configured later in Settings.
            properties: db.properties.filter(property => property.type === 'title' || property.type === 'relation'),
        })),
        relationList: relations.map(relation => ({
            from: relation.key,
            to: { dbId: relation.targetId, propertyId: relation.targetPropertyId },
        })),
    };
}
