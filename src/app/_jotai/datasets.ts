import { atom } from 'jotai';
import type { DataSet } from '../_types/types';

const key = 'dataSourceDataSets';
const changeEvent = 'nnv-datasets-change';
type DatasetStorage = { version: 1; datasets: DataSet[]; migrated: Record<string, string> };
const empty: DatasetStorage = { version: 1, datasets: [], migrated: {} };
let savedText: string | null | undefined;
let saved: DatasetStorage = empty;

function read(): DatasetStorage {
    const text = localStorage.getItem(key);
    if (text === savedText) return saved;
    const value: DatasetStorage | DataSet[] = text === null ? empty : JSON.parse(text);
    const storage = Array.isArray(value) ? { ...empty, datasets: value } : value;
    if (storage?.version !== 1 || !Array.isArray(storage.datasets)
        || !storage.migrated || typeof storage.migrated !== 'object' || Array.isArray(storage.migrated)) {
        throw new Error('Unrecognized dataset storage format');
    }
    savedText = text;
    saved = storage;
    return saved;
}

function write(storage: DatasetStorage) {
    const text = JSON.stringify(Object.keys(storage.migrated).length ? storage : storage.datasets);
    localStorage.setItem(key, text);
    savedText = text;
    saved = storage;
    window.dispatchEvent(new Event(changeEvent));
}

function readDatasets() {
    try {
        return read().datasets;
    } catch {
        return saved.datasets;
    }
}

const datasetsAtom = atom(readDatasets());
datasetsAtom.onMount = (set) => {
    const refresh = () => set(readDatasets());
    const onStorage = (event: StorageEvent) => {
        if (event.storageArea === localStorage && (event.key === key || event.key === null)) refresh();
    };
    window.addEventListener(changeEvent, refresh);
    window.addEventListener('storage', onStorage);
    refresh();
    return () => {
        window.removeEventListener(changeEvent, refresh);
        window.removeEventListener('storage', onStorage);
    };
};

export const dataSetsAtom = atom(
    (get) => get(datasetsAtom),
    (_get, set, update: DataSet[] | ((current: DataSet[]) => DataSet[])) => {
        const storage = read();
        const datasets = typeof update === 'function' ? update(storage.datasets) : update;
        write({ ...storage, datasets });
        set(datasetsAtom, datasets);
    },
);

export function saveMigratedDataset(entryId: string, dataset: DataSet) {
    const storage = read();
    if (Object.hasOwn(storage.migrated, entryId)) return storage.migrated[entryId];
    const existingIds = usedIds(storage);
    let id = dataset.id;
    if (existingIds.includes(id) || id === 'new' || !id) {
        id = nextDatasetId(existingIds);
    }
    write({
        ...storage,
        datasets: [...storage.datasets, { ...dataset, id }],
        migrated: { ...storage.migrated, [entryId]: id },
    });
    return id;
}

export function findMigratedDataset(entryId: string) {
    const storage = read();
    if (!Object.hasOwn(storage.migrated, entryId)) return;
    const id = storage.migrated[entryId];
    return { id, exists: storage.datasets.some((dataset) => dataset.id === id) };
}

function usedIds(storage: DatasetStorage) {
    return [...storage.datasets.map(({ id }) => id), ...Object.values(storage.migrated)];
}

function nextDatasetId(ids: string[]) {
    const greatest = ids.reduce((max, id) => {
        const number = Number(id);
        return Number.isSafeInteger(number) ? Math.max(max, number) : max;
    }, 0);
    return greatest < Number.MAX_SAFE_INTEGER ? String(greatest + 1) : crypto.randomUUID();
}

export function allocateDatasetId() {
    return nextDatasetId(usedIds(read()));
}
