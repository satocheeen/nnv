import { GuideKind } from '../_components/guide/useGuide';

type LegacyFormat = 'redux' | 'jotai';
type Preferences = { visited?: boolean; selectedId?: string; guides?: GuideKind[] };
type Source = { fingerprint?: string; preferences: Preferences; preferencesApplied?: boolean };
export type LegacyEntry = { key: string; format: LegacyFormat; value: unknown };
type MigrationState = {
    sources: Partial<Record<LegacyFormat, Source>>;
    pending: LegacyEntry[];
};

const reduxKey = 'persist:data';
const jotaiKey = 'dataSets';
const markerKey = 'nnv-legacy-migration-v1';
const selectedKey = 'currentDataSourceDatasetId';
const initialState: MigrationState = { sources: {}, pending: [] };

export function hasLegacyStorage() {
    return [reduxKey, jotaiKey, 'persist:operation', markerKey].some((key) => localStorage.getItem(key) !== null);
}

function decodeSlice(text: string | null): Record<string, string | undefined> {
    if (text === null) return {};
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid Redux storage');
    return value as Record<string, string | undefined>;
}

function decode<T>(text: string | null | undefined): T | undefined {
    return text == null || text === 'undefined' ? undefined : JSON.parse(text) as T;
}

async function fingerprint(values: unknown[]) {
    const bytes = new TextEncoder().encode(JSON.stringify(values));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function openMigrationStorage() {
    return new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('nnv-legacy-migration', 1);
        request.onupgradeneeded = () => request.result.createObjectStore('migration');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function updateState<Result>(update: (state: MigrationState) => Result): Promise<Result> {
    const db = await openMigrationStorage();
    try {
        return await new Promise((resolve, reject) => {
            // The transaction also serializes commits from multiple tabs.
            const transaction = db.transaction('migration', 'readwrite', { durability: 'strict' });
            const store = transaction.objectStore('migration');
            const request = store.get('state');
            let result: Result;
            let failure: unknown;
            request.onsuccess = () => {
                const state = (request.result as MigrationState | undefined) ?? structuredClone(initialState);
                try {
                    result = update(state);
                    store.put(state, 'state');
                } catch (error) {
                    failure = error;
                    transaction.abort();
                }
            };
            transaction.oncomplete = () => resolve(result);
            transaction.onabort = () => reject(failure ?? transaction.error);
        });
    } finally {
        db.close();
    }
}

function writePreference(key: string, value: unknown) {
    const newValue = JSON.stringify(value);
    localStorage.setItem(key, newValue);
    window.dispatchEvent(new StorageEvent('storage', { key, newValue, storageArea: localStorage }));
}

function restorePreferences(state: MigrationState) {
    const source = state.sources.redux;
    if (!source || source.preferencesApplied) return;
    const { visited, guides } = source.preferences;
    if (visited && localStorage.getItem('visited') !== 'true') writePreference('visited', true);
    if (guides?.length) {
        const saved = decode<unknown>(localStorage.getItem('operatedGuides'));
        const merged = new Set([...(Array.isArray(saved) ? saved : []), ...guides]);
        writePreference('operatedGuides', [...merged]);
    }
    source.preferencesApplied = true;
}

export async function stageLegacyStorage(onDetected: () => void) {
    if (!hasLegacyStorage()) return updateState((state) => {
        restorePreferences(state);
        return { pending: state.pending, changed: false, stagedLegacy: false };
    });

    const reduxRaw = localStorage.getItem(reduxKey);
    const jotaiRaw = localStorage.getItem(jotaiKey);
    const operationsRaw = localStorage.getItem('persist:operation');
    if (reduxRaw !== null || jotaiRaw !== null) onDetected();
    const reduxOperation = decodeSlice(operationsRaw);
    const reduxGuides = decode<{ kind: GuideKind; operationed: boolean }[]>(reduxOperation.guides);
    const reduxPreferences: Preferences = {
        visited: decode(reduxOperation.visited),
        selectedId: decode(reduxOperation.currentDatasetId),
        guides: Array.isArray(reduxGuides) ? reduxGuides.filter((guide) => guide?.operationed
            && Object.hasOwn(GuideKind, guide.kind)).map(({ kind }) => kind) : [],
    };
    const sources = await Promise.all(([
        { format: 'redux', raw: reduxRaw, key: reduxKey, values: decode<unknown[]>(decodeSlice(reduxRaw).dataSets) ?? [], preferences: reduxPreferences },
        { format: 'jotai', raw: jotaiRaw, key: jotaiKey, values: decode<unknown[]>(jotaiRaw) ?? [], preferences: {
            selectedId: decode<string>(localStorage.getItem('currentDatasetId')),
        } },
    ] as const).map(async (input) => {
        if (!Array.isArray(input.values)) throw new Error('Invalid legacy dataset list');
        return { ...input, fingerprint: await fingerprint(input.values) };
    }));

    const staged = await updateState((state) => {
        const removable: typeof sources = [];
        let changed = false;
        let stagedLegacy = false;
        for (const source of sources) {
            const previous = state.sources[source.format];
            if (source.raw === null) {
                if (!previous && source.format === 'redux' && operationsRaw !== null) {
                    state.sources.redux = { preferences: source.preferences };
                }
                continue;
            }
            if (previous?.fingerprint !== undefined && previous.fingerprint !== source.fingerprint) {
                changed = true;
                continue;
            }
            if (previous?.fingerprint === undefined) {
                stagedLegacy = true;
                state.sources[source.format] = { fingerprint: source.fingerprint, preferences: source.preferences };
                for (const value of source.values) {
                    state.pending.push({ key: crypto.randomUUID(), format: source.format, value });
                }
            }
            if (source.raw !== null) removable.push(source);
        }
        return { removable, changed, stagedLegacy };
    });

    // Only release quota after IndexedDB has durably saved the token-free snapshot.
    for (const { key, raw } of staged.removable) {
        if (localStorage.getItem(key) === raw) localStorage.removeItem(key);
    }
    if (staged.removable.length && localStorage.getItem(markerKey) === null) {
        // Used to report a blocked IndexedDB on a later launch. Pending entries are discoverable without it.
        try { localStorage.setItem(markerKey, '1'); } catch { /* The queue is already durable. */ }
    }
    return updateState((state) => {
        const restorePendingPreferences = state.sources.redux && !state.sources.redux.preferencesApplied;
        restorePreferences(state);
        return { pending: state.pending, changed: staged.changed, stagedLegacy: staged.stagedLegacy || Boolean(restorePendingPreferences) };
    });
}

export function commitLegacyEntries(commit: (entry: LegacyEntry, selectedId?: string) => boolean) {
    return updateState((state) => {
        state.pending = state.pending.filter((entry) => !commit(entry, state.sources[entry.format]?.preferences.selectedId));
        return state.pending;
    });
}

export function restoreSelectedDataset(selectedId: string | undefined, oldId: string, newId: string) {
    // The current selection belongs to the user's newer configuration when it already exists.
    if (localStorage.getItem(selectedKey) !== null) return;
    if (selectedId === oldId) writePreference(selectedKey, newId);
}
