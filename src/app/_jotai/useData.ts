import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import useApi from "../_util/useApi";
import { DataSet, DbDefine, DbDefineWithRelation, Edge, NetworkDefine, NodeItem } from "@/app/_types/types";
import { useAtomCallback } from "jotai/utils";
import { currentDatasetAtom, loadingInfoAtom } from "./operation";
import { isSamePair, isSameProperty } from "../_util/utility";
import { atomWithStorage } from 'jotai/utils';
import { Confirm } from "../_components/Confirm";
import { DATA_SOURCE_PAGE_LIMIT } from '@/shared/notion/limits';
import type { GetDataItem } from '@/shared/api/get_data/types';

type NodeItemWithPosition = NodeItem & {
    position?: {x: number; y: number};
}

export const dataSetsAtom = atomWithStorage<DataSet[]>('dataSourceDataSets', []);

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

            const items = currentDataset.dataMap[payload.dbId]?.items ? currentDataset.dataMap[payload.dbId].items.concat() : [];
            const newPositionMap = Object.assign({}, currentDataset.positionMap);
            payload.items.forEach(newItem => {
                const index = items.findIndex(item => item.id === newItem.id);
                if (index === -1) {
                    items.unshift(newItem);
                } else {
                    items.splice(index, 1, newItem);
                }
        
                if (newItem.position) {
                    if (newPositionMap[payload.dbId] === undefined) {
                        newPositionMap[payload.dbId] = {};
                    }
                    newPositionMap[payload.dbId][newItem.id] = newItem.position;
                }
            })
            const newDataMap = Object.assign({}, currentDataset.dataMap);
            newDataMap[payload.dbId] = {
                id: payload.dbId,
                items: items.slice(0, DATA_SOURCE_PAGE_LIMIT),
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

                const previous = new Map(current.dataMap[dbDefine.id]?.items.map((item) => [item.id, item]));
                const definitions = new Map(current.networkDefine.relationList
                    .filter(({ from }) => from.dbId === dbDefine.id)
                    .map((definition) => [definition.from.propertyId, definition]));
                const edges = current.edges.filter(({ def, to }) =>
                    def.from.dbId !== dbDefine.id && (limitExceeded || def.to.dbId !== dbDefine.id || pages.has(to)));
                const items: NodeItem[] = [];
                for (const page of pages.values()) {
                    const oldItem = previous.get(page.id);
                    const { relations, hasMoreRelations, ...fields } = page;
                    items.push(oldItem?.lastEditedTime === page.lastEditedTime
                        ? { ...oldItem, ...fields }
                        : { ...fields, imageGotFlag: false });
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
                    dataMap: { ...current.dataMap, [dbDefine.id]: { id: dbDefine.id, items } },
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

    const updateItemImageBase64 = useAtomCallback(
        useCallback((get, set, payload: {
            datasetId: string;
            dbId: string;
            id: string;
            imageBase64: string;
        }) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                return;
            }
            const items = currentDataset.dataMap[payload.dbId]?.items ? currentDataset.dataMap[payload.dbId].items.concat() : [];
            const item = items.find(item => item.id === payload.id);
            if (!item) {
                return;
            }
            item.imageBase64 = payload.imageBase64;
            item.imageGotFlag = true;
            delete item.image;
        
            const newDataMap = Object.assign({}, currentDataset.dataMap);
            newDataMap[payload.dbId].items = items;
            replaceDataSet({
                datasetId: payload.datasetId,
                dataMap: newDataMap
            })
        
        }, [replaceDataSet])
    )

    /**
     * サムネイル画像Base64を取得
     * @param item 
     * @returns 
     */
    const getThumb = useAtomCallback(
        useCallback(async(get, set, nodeItem: NodeItem, dbDefine: DbDefine) => {
            const currentDataset= get(currentDatasetAtom);
            if (!currentDataset) {
                console.warn('current dataset nothing');
                return;
            }
            if(nodeItem.imageGotFlag) {
                return;
            }
            const res = await api.getImage(nodeItem.id);
            updateItemImageBase64({
                datasetId: currentDataset.id,
                dbId: dbDefine.id,
                id: nodeItem.id,
                imageBase64: 'data:image;base64,' + res,
            })

        }, [api, updateItemImageBase64])
    )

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
            const dataSets = get(dataSetsAtom);
            const maxId = dataSets.reduce((acc, cur) => {
                return Math.max(acc, parseInt(cur.id));
            }, 0);
            const id = maxId + 1 + '';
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
                // 位置情報以外はクリア
                newDataset.dataMap = {};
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
            })
        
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
        getThumb,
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

