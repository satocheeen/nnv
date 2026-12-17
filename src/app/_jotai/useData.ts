import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import useApi from "../_util/useApi";
import { DataSet, DbDefine, DbDefineWithRelation, Edge, NetworkDefine, NodeItem } from "@/app/_types/types";
import { useAtomCallback } from "jotai/utils";
import { currentDatasetAtom, currentDatasetIdAtom, loadingInfoAtom } from "./operation";
import { isSamePair, isSameProperty } from "../_util/utility";
import { Confirm } from "../_components/Confirm";
import { DATA_SOURCE_PAGE_LIMIT } from '@/shared/notion/limits';
import type { GetDataItem } from '@/shared/api/get_data/types';
import { allocateDatasetId, dataSetsAtom } from './datasets';

export { dataSetsAtom } from './datasets';

type NodeItemWithPosition = NodeItem & {
    position?: {x: number; y: number};
}

export default function useData() {
    const { t } = useTranslation();
    const api = useApi();

    const createDbDefineWithRelation = useAtomCallback(
        useCallback((get, set, dbDefine: DbDefine): DbDefineWithRelation => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                throw new Error('current dataset not found');
            }
            const relationColIds = currentDataset.networkDefine.relationList
                .filter(rel => rel.from.dbId === dbDefine.id)
                .map(rel => rel.from.propertyId);
            const def = Object.assign({}, dbDefine, {
                relationColIds,
            });
            return def;
        }, [])
    )

    /**
     * 指定のDBのプロパティ項目の定義を更新する。
     * TODO: 現状は、isUse=trueの項目のみ引数で渡されてくるが、
     * 全プロパティの最新情報が渡されてくるように変更してもいいかもしれない
     * @returns 
     */
    const replaceDataSet = useAtomCallback(
        useCallback((get, set, args: {
            datasetId: string;
            dataMap?: DataSet['dataMap'];
            positionMap?: DataSet['positionMap'];
            edges?: Edge[];
        }) => {
            set(dataSetsAtom, cur => {
                return cur.map(dataset => {
                    if (dataset.id !== args.datasetId) return dataset;
                    const newDataSet = structuredClone(dataset);
                    if (args.dataMap) {
                        newDataSet.dataMap = args.dataMap;
                    }
                    if (args.positionMap) {
                        newDataSet.positionMap = args.positionMap;
                    }
                    if (args.edges) {
                        newDataSet.edges = args.edges;
                    }
                    return newDataSet;
                })
            })

        }, [])
    )

    const addItems = useAtomCallback(
        useCallback((get, set, payload: {
            datasetId: string;
            dbId: string;
            items: NodeItemWithPosition[];
        }) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                return;
            }

            const cache = currentDataset.dataMap[payload.dbId];
            const items = cache?.items.slice() ?? [];
            const newPositionMap = Object.assign({}, currentDataset.positionMap);
            const positions = { ...newPositionMap[payload.dbId] };
            payload.items.forEach(newItem => {
                const index = items.findIndex(item => item.id === newItem.id);
                if (index === -1) {
                    items.unshift(newItem);
                } else {
                    items.splice(index, 1, newItem);
                }
        
                if (newItem.position) {
                    positions[newItem.id] = newItem.position;
                    newPositionMap[payload.dbId] = positions;
                }
            })
            const newDataMap = Object.assign({}, currentDataset.dataMap);
            const pageIds = new Set(payload.items.map(({ id }) => id));
            const overflowItems = [...items.slice(DATA_SOURCE_PAGE_LIMIT),
                ...(cache?.overflowItems?.filter(({ id }) => !pageIds.has(id)) ?? [])];
            newDataMap[payload.dbId] = {
                id: payload.dbId,
                items: items.slice(0, DATA_SOURCE_PAGE_LIMIT),
                overflowItems: overflowItems.length ? overflowItems : undefined,
            };
        
            replaceDataSet({
                datasetId: payload.datasetId,
                dataMap: newDataMap,
                positionMap: newPositionMap,
            })

        }, [replaceDataSet])
    )

    const addEdges = useAtomCallback(
        useCallback((get, set, payload: {
            datasetId: string;
            edges: Edge[];
        }) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                return;
            }

            const newEdges = currentDataset.edges.concat();
            payload.edges.forEach(edge => {
                const isSame = isSameProperty(edge.def.from, edge.def.to);
                const exist = newEdges.some(cur => {
                    if (!isSamePair(cur.def, edge.def)) return false;
                    if (cur.from === edge.from && cur.to === edge.to) {
                        return true;
                    }
                    // from,toの項目が同じ場合は、from, toが逆でも等しいものと見なす
                    if (isSame) {
                        if (cur.from === edge.to && cur.to === edge.from) {
                            return true;
                        }
                    }
                    return false;
                });
                if (!exist) {
                    newEdges.push(edge);
                }
            })
            replaceDataSet({
                datasetId: payload.datasetId,
                edges: newEdges,
            })
        
        }, [replaceDataSet])
    )

    const removeEdges = useAtomCallback(
        useCallback((get, set, payload: {
            datasetId: string;
            edges: Edge[];
        }) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                return;
            }

            const newEdges = currentDataset.edges.filter(edge => {
                const isDelTarget = payload.edges.some(delEdge => {
                    return isSamePair(edge.def, delEdge.def)
                            && edge.from === delEdge.from
                            && edge.to === delEdge.to;
                });
                return !isDelTarget;
            });
            replaceDataSet({
                datasetId: payload.datasetId,
                edges: newEdges,
            })

        }, [replaceDataSet])
    )

    const updatePositions = useAtomCallback(
        useCallback((get, set, datasetId: string, updates: DataSet['positionMap']) => {
            set(dataSetsAtom, (datasets) => datasets.map((dataset) => {
                if (dataset.id !== datasetId) return dataset;
                const positionMap = { ...dataset.positionMap };
                for (const [sourceId, positions] of Object.entries(updates)) {
                    positionMap[sourceId] = { ...positionMap[sourceId], ...positions };
                }
                return { ...dataset, positionMap };
            }));
        }, [])
    );

    const loadDbData = useAtomCallback(
        useCallback(async (get, set, dataset: DataSet, dbDefine: DbDefineWithRelation) => {
            const workspaceId = dataset.networkDefine.workspaceId;
            const options = await api.getOptions({ dbDefine }, workspaceId);
            const pages = new Map<string, GetDataItem>();
            let nextCursor: string | undefined;
            let limitExceeded = false;
            let received = 0;

            do {
                const response = await api.getData({
                    dbDefine,
                    nextCursor,
                    pageSize: Math.min(100, DATA_SOURCE_PAGE_LIMIT - received),
                    queryPropertyIds: options.queryPropertyIds,
                }, workspaceId);
                for (const item of response.items) {
                    if (received === DATA_SOURCE_PAGE_LIMIT) {
                        limitExceeded = true;
                        break;
                    }
                    received++;
                    const page = item.hasMoreRelations
                        ? (await api.getSingleData({ dbDefine, id: item.id }, workspaceId)).item
                        : item;
                    pages.set(page.id, page);
                }
                limitExceeded ||= response.limitExceeded || (received === DATA_SOURCE_PAGE_LIMIT && response.hasMore);
                nextCursor = response.nextCursor ?? undefined;
            } while (nextCursor && received < DATA_SOURCE_PAGE_LIMIT);

            set(dataSetsAtom, (datasets) => datasets.map((current) => {
                if (current.id !== dataset.id || current.networkDefine.workspaceId !== workspaceId) return current;
                const source = current.networkDefine.dbList.find(({ id }) => id === dbDefine.id);
                const original = dataset.networkDefine.dbList.find(({ id }) => id === dbDefine.id);
                if (!source || source.properties !== original?.properties
                    || current.networkDefine.relationList !== dataset.networkDefine.relationList) return current;

                const cache = current.dataMap[dbDefine.id];
                const cached = [...(cache?.overflowItems ?? []), ...(cache?.items ?? [])];
                const previous = new Map(cached.map((item) => [item.id, item]));
                const definitions = new Map(current.networkDefine.relationList
                    .filter(({ from }) => from.dbId === dbDefine.id)
                    .map((definition) => [definition.from.propertyId, definition]));
                const edges = current.edges.filter(({ def, from, to }) => {
                    if (def.from.dbId === dbDefine.id && (!limitExceeded || pages.has(from))) return false;
                    return limitExceeded || def.to.dbId !== dbDefine.id || pages.has(to);
                });
                const items: NodeItem[] = [];
                for (const page of pages.values()) {
                    const oldItem = previous.get(page.id);
                    const sameRevision = oldItem?.lastEditedTime === page.lastEditedTime;
                    const { relations, hasMoreRelations, ...fields } = page;
                    items.push({
                        ...fields,
                        imageBase64: oldItem?.imageBase64,
                        imageGotFlag: sameRevision && (oldItem?.imageGotFlag ?? false),
                        imageRetryDay: sameRevision ? oldItem?.imageRetryDay : undefined,
                    });
                    for (const relation of relations) {
                        const def = definitions.get(relation.relColId);
                        if (!def) continue;
                        for (const to of relation.ids) edges.push({ def, from: page.id, to });
                    }
                }

                const filterOptions = new Map(options.filterPropertyDefines.map((property) => [property.propertyId, property.options]));
                return {
                    ...current,
                    networkDefine: {
                        ...current.networkDefine,
                        dbList: current.networkDefine.dbList.map((item) => item.id === source.id ? {
                            ...item,
                            properties: item.properties.map((property) => {
                                const options = filterOptions.get(property.id);
                                if (options && property.type === 'select') {
                                    return { ...property, select: { ...property.select, options } };
                                }
                                if (options && property.type === 'multi_select') {
                                    return { ...property, multi_select: { ...property.multi_select, options } };
                                }
                                return property;
                            }),
                        } : item),
                    },
                    // This is the visible snapshot. Unseen rows at the cap are not confirmed deletions.
                    // Keep their saved positions for future snapshots.
                    dataMap: { ...current.dataMap, [dbDefine.id]: {
                        id: dbDefine.id,
                        items,
                        overflowItems: limitExceeded ? cached.filter(({ id }) => !pages.has(id)) : undefined,
                    } },
                    edges,
                };
            }));
            return limitExceeded;
        }, [api])
    );

    // 最新のデータ取得
    const loadLatestData = useAtomCallback(
        useCallback(async (get, set) => {
            const dataset = get(currentDatasetAtom);
            if (!dataset) return;

            let limitExceeded = false;
            try {
                for (const source of dataset.networkDefine.dbList) {
                    if (get(currentDatasetAtom)?.id !== dataset.id) break;
                    const def = createDbDefineWithRelation(source);
                    set(loadingInfoAtom, { loading: true, status: t('Loading', { name: source.name }) });
                    limitExceeded = await loadDbData(dataset, def) || limitExceeded;
                }
            } finally {
                set(loadingInfoAtom, { loading: false });
                if (limitExceeded) void Confirm.call({ message: t('Data_Source_Page_Limit') });
            }
        }, [createDbDefineWithRelation, loadDbData, t])
    );

    /**
     * リレーション作成
     */
    const createRelation = useAtomCallback(
        useCallback(async(get, set, edge: Edge) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                console.warn('current dataset nothing');
                return;
            }
            set(loadingInfoAtom, {
                loading: true,
            })
    
            try {
                console.log('create edge', edge);
                const result = await api.createRelation(edge);
                console.log('created', result);
                addEdges({
                    datasetId: currentDataset.id,
                    edges: [edge],
                })

            } catch(e) {
                Confirm.call({
                    message: t('Error_CreateRelation') + '\n' + e,
                })
    
            } finally {
                set(loadingInfoAtom, {
                    loading: false,
                })
                }
        }, [addEdges, api, t])
    
    ) 

    /**
     * リレーション削除
     */
    const removeRelation = useAtomCallback(
        useCallback(async(get, set, edge: Edge) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                console.warn('current dataset nothing');
                return;
            }
            set(loadingInfoAtom, {
                loading: true,
            })
    
            try {
                const result = await api.removeRelation(edge);
                console.log('removed', result);
                removeEdges({
                    datasetId: currentDataset.id,
                    edges: [edge],
                })

            } catch(e) {
                Confirm.call({
                message: t('Error_RemoveRelation') + '\n' + e,
            })
    
            } finally {
                set(loadingInfoAtom, {
                    loading: false,
                })
            }
        }, [api, removeEdges, t])
    ) 

    const createPage = useAtomCallback(
        useCallback(async(get, set, target: DbDefine, title: string, position:{x: number; y: number}) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                console.warn('current dataset nothing');
                return;
            }
    
            set(loadingInfoAtom, {
                loading: true,
            })
    
            try {
                // ページ作成
                const result = await api.createPage({
                    dbDefine: target,
                    title,
                });
                console.log('created', result);
                const id = result.id;
    
                // 作成ページ情報取得
                const def = createDbDefineWithRelation(target);
                const page = await api.getSingleData({
                    dbDefine: def,
                    id,
                });
                const addItem = {
                    id: page.item.id,
                    name: page.item.name,
                    filterPropertyValue: page.item.filterPropertyValue,
                    urlPropertyValue: page.item.urlPropertyValue,
                    url: page.item.url,
                    lastEditedTime: page.item.lastEditedTime,
                    imageGotFlag: false,
                    position,
                } as NodeItemWithPosition;
                addItems({
                    datasetId: currentDataset.id,
                    dbId: target.id,
                    items: [ addItem ],
                })
                if ((currentDataset.dataMap[target.id]?.items.length ?? 0) >= DATA_SOURCE_PAGE_LIMIT) {
                    void Confirm.call({ message: t('Data_Source_Page_Limit') });
                }
            } finally {
                set(loadingInfoAtom, {
                    loading: false,
                })
            }
    
        }, [api, createDbDefineWithRelation, addItems, t])
    )

    /**
     * 新規データセットを作成する
     * @return データセットid
     */
    const createDataset = useAtomCallback(
        useCallback((get, set, networkDefine: NetworkDefine) => {
            const id = allocateDatasetId();
            const name = networkDefine.dbList[0].name;
            console.log('create dataset', id);
            set(dataSetsAtom, currentDataSets => {
                return currentDataSets.concat({
                    id,
                    name,
                    networkDefine,
                    dataMap: {},
                    positionMap: {},
                    edges: [],
                })
            });
            return id;
        }, [])
    )

    const updateNetworkDefine = useAtomCallback(
        useCallback((get, set, payload: {
            datasetId: string;
            networkDefine: NetworkDefine;
            dataClear: boolean; // trueの場合、データクリアする
        }) => {
            const dataSets = get(dataSetsAtom);
            const dataset = dataSets.find(ds => ds.id === payload.datasetId);
            if (!dataset) {
                console.warn('Datasetなし');
                return;
            }
        
            const newDataset = Object.assign({}, dataset);
            newDataset.networkDefine = payload.networkDefine;
            if (payload.dataClear) {
                // Keep saved thumbnails for sources that are still part of this dataset.
                newDataset.dataMap = Object.fromEntries(payload.networkDefine.dbList.flatMap(({ id }) => {
                    const cache = dataset.dataMap[id];
                    if (!cache) return [];
                    return [[id, { id, items: [], overflowItems: [...cache.items, ...(cache.overflowItems ?? [])] }]];
                }));
                newDataset.edges = [];
            }
        
            const newDatasets = dataSets.map(ds => {
                if (ds.id === payload.datasetId) {
                    return newDataset;
                } else {
                    return ds;
                }
            });
        
            set(dataSetsAtom, newDatasets);
        
        }, [])
    )

    const removeNetworkDefine = useAtomCallback(
        useCallback((get, set, datasetId: string) => {
            set(dataSetsAtom, dataSets => {
                return dataSets.filter(ds => ds.id !== datasetId);
            });
            if (get(currentDatasetIdAtom) === datasetId) set(currentDatasetIdAtom, undefined);
        
        }, [])
    )

    const updateDatasetName = useAtomCallback(
        useCallback((get, set, payload: {
            datasetId: string;
            name: string;
        }) => {
            set(dataSetsAtom, dataSets => {
                return dataSets.map(ds => {
                    if (ds.id !== payload.datasetId) {
                        return ds;
                    }
                    const newDs = Object.assign({}, ds);
                    newDs.name = payload.name;
                    return newDs;
                });
            });
        }, [])
    )

    return {
        loadLatestData,
        createRelation,
        removeRelation,
        createPage,
        createDataset,
        updateNetworkDefine,
        removeNetworkDefine,
        updateDatasetName,
        updatePositions,
    }

}

