import { useCallback, useEffect, useRef } from 'react';
import { useAtomValue } from 'jotai';
import { useAtomCallback } from 'jotai/utils';
import type { NodeItem } from '../_types/types';
import { requestThumbnail, serializeThumbnail, thumbnailDay } from '../_util/thumbnailRequests';
import { dataSetsAtom } from './datasets';
import { currentDatasetAtom } from './operation';

export function useThumbnails() {
    const dataset = useAtomValue(currentDatasetAtom);
    const pending = useRef<Promise<void> | undefined>(undefined);
    const mounted = useRef(false);
    const storageFailures = useRef(new Set<string>());

    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; };
    }, []);

    const load = useAtomCallback(useCallback(async (get, set) => {
        const snapshot = get(currentDatasetAtom);
        if (!snapshot) return;
        const { id: datasetId, networkDefine: { workspaceId } } = snapshot;
        const isCurrent = () => {
            const current = get(currentDatasetAtom);
            return mounted.current && current?.id === datasetId && current.networkDefine.workspaceId === workspaceId;
        };
        let authenticationRequired = false;

        for (const [sourceId, { items }] of Object.entries(snapshot.dataMap)) {
            for (const [index, item] of items.entries()) {
                if (!isCurrent() || authenticationRequired) return;
                if (item.imageGotFlag || item.imageRetryDay === thumbnailDay()) continue;
                await serializeThumbnail(async () => {
                    const day = thumbnailDay();
                    if (!isCurrent()) return;
                    const currentItem = get(currentDatasetAtom)?.dataMap[sourceId]?.items[index];
                    if (currentItem?.id !== item.id || currentItem.lastEditedTime !== item.lastEditedTime
                        || currentItem.imageGotFlag || currentItem.imageRetryDay === day) return;

                    const key = JSON.stringify([datasetId, sourceId, item.id, item.lastEditedTime, day]);
                    if (storageFailures.current.has(key)) return;
                    const result = await requestThumbnail(workspaceId, item.id, day);
                    if (result === 'authentication') {
                        authenticationRequired = true;
                        return;
                    }
                    const imageGotFlag = result?.status === 'resized' || result?.status === 'missing';
                    const update: Partial<NodeItem> = {
                        imageGotFlag,
                        imageRetryDay: imageGotFlag ? undefined : day,
                    };
                    if (result?.status === 'resized') update.imageBase64 = `data:image/jpeg;base64,${result.base64}`;

                    try {
                        set(dataSetsAtom, (datasets) => datasets.map((data) => {
                            const source = data.dataMap[sourceId];
                            if (data.id !== datasetId || data.networkDefine.workspaceId !== workspaceId || !source) return data;
                            const index = source.items.findIndex((node) => node.id === item.id);
                            const node = source.items[index];
                            if (!node || node.lastEditedTime !== item.lastEditedTime || node.imageGotFlag) return data;
                            const items = source.items.slice();
                            items[index] = { ...node, ...update };
                            return { ...data, dataMap: { ...data.dataMap, [sourceId]: { ...source, items } } };
                        }));
                    } catch {
                        // A full localStorage must not stall the graph or cause a retry loop.
                        storageFailures.current.add(key);
                    }
                });
            }
        }
    }, []));

    const dataMap = dataset?.dataMap;
    const datasetId = dataset?.id;
    const workspaceId = dataset?.networkDefine.workspaceId;
    useEffect(() => {
        if (!dataMap) return;
        let canceled = false;
        const start = () => {
            if (canceled) return;
            pending.current = load().catch(() => {}).finally(() => { pending.current = undefined; });
        };
        if (pending.current) void pending.current.then(start);
        else start();
        return () => { canceled = true; };
    }, [dataMap, datasetId, workspaceId, load]);
}
