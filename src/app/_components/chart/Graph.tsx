/* eslint-disable @typescript-eslint/no-unused-vars */
import { currentDatasetAtom, loadingInfoAtom } from '@/app/_jotai/operation';
import { useAtom } from 'jotai';
import React, { useEffect, useRef, useState } from 'react';
import styles from './Graph.module.scss';
import Chart from './Chart';
import { t } from 'i18next';
import useGuide, { GuideKind, tempGuideAtom } from '@/app/_components/guide/useGuide';
import { DbDefine } from '@/app/_types/types';
import useFilter, { filterAtom } from '@/app/_jotai/useFilter';
import useData from '@/app/_jotai/useData';
import CreatePageDialog from '../CreatePageDialog';
import { Confirm } from '../Confirm';

type CreatePageDialogTarget = {
    target: DbDefine;
    position: {x: number; y: number};
}
export default function Graph() {
    const [ currentDataset ] = useAtom(currentDatasetAtom);
    const myRef = useRef(null as HTMLDivElement | null);
    const chartRef = useRef(null as Chart | null);
    const [ filter ] = useAtom(filterAtom);
    const { clearFilter } = useFilter();
    const [ , setTempGuide ] = useAtom(tempGuideAtom);
    const [ , setLoadingInfo ] = useAtom(loadingInfoAtom);
    const { operatedGuide } = useGuide();
    const { updatePositions, createRelation, removeRelation } = useData();
    const [ createPageDialogTarget, setCreatePageDialogTarget ] = useState<CreatePageDialogTarget|null>(null);

    // Cytoscape初期化
    useEffect(() => {
        console.log('Cytoscape初期化')
        if (myRef.current === null) {
            console.warn('CytoscapeRef要素が見つかりません');
            return;
        }
        if (chartRef.current !== null) {
            return;
        }

        chartRef.current = new Chart({
            container: myRef.current, 
            t,
            guideController: {
                setTempGuide(kind, onCancel) {
                    setTempGuide({
                        kind,
                        onCancel,
                    })
                },
                clearTempGuide() {
                    setTempGuide(undefined);
                },
                operatedGuide,
            },
            onNodesMove: updatePositions,
            onRelayoutStart() {
                setLoadingInfo({
                    loading: true,
                })
            },
            onRelayoutEnd() {
                setLoadingInfo({
                    loading: false,
                })
            },
            onCreatePageMenuClicked(args) {
                operatedGuide(GuideKind.CoreClick);
                setCreatePageDialogTarget(args);
            },
            onRelationCreated(args) {
                createRelation(args)
            },
            onRelationRemoveed(args) {
                removeRelation(args);
            },
            onError(msg) {
                Confirm.call({
                    message: msg,
                })
            },
        });

        if (currentDataset) {
            chartRef.current?.setDataset(currentDataset);
            chartRef.current?.redraw();
        }

        return () => {
            chartRef.current?.destroy();
            chartRef.current = null;
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        const chart = chartRef.current;
        if (!chart) return;
        const previous = chart.dataset;
        if (currentDataset && previous?.id === currentDataset.id
            && previous.networkDefine === currentDataset.networkDefine
            && previous.dataMap === currentDataset.dataMap && previous.edges === currentDataset.edges) {
            // The chart already moved these nodes. Keep the saved positions without redrawing.
            chart.dataset = currentDataset;
            return;
        }
        chart.setDataset(currentDataset ?? null);
        chart.redraw();
    }, [currentDataset]);

    const datasetId = currentDataset?.id;
    const dataMap = currentDataset?.dataMap;
    const edges = currentDataset?.edges;
    useEffect(() => {
        clearFilter();
    }, [datasetId, clearFilter]);

    useEffect(() => {
        chartRef.current?.setFilter(filter);
    }, [filter, dataMap, edges]);

    return (
        <>
            <div className={styles.Container}>
                <div ref={myRef} className={styles.Chart} />
            </div>
            {createPageDialogTarget &&
                <CreatePageDialog show onHide={()=>setCreatePageDialogTarget(null)} target={createPageDialogTarget}/>
            }
        </>
    );
}
