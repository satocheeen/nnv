import { useCallback, useState } from 'react';
import { Modal } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import useData, { dataSetsAtom } from '@/app/_jotai/useData';
import { useAtomCallback } from 'jotai/utils';
import { currentDatasetIdAtom, newNetworkSetupAtom } from '@/app/_jotai/operation';
import SelectDatasetBody from './SelectDatasetBody';
import type { RelationKey } from './SelectRelationBody';
import { createCallable } from 'react-call';
import type { DbDefine, NetworkDefine, PropertyKey } from '@/app/_types/types';
import { oAuthRedirectStateAtom } from '@/app/_util/useApi';
import { useAtomValue } from 'jotai';
import EditNetworkBody from './EditNetworkBody';
import { applyNetworkEdit, type EditDraft } from './editNetworkModel';

// Retain these shared types used by the advanced setting helpers.
export type DbKey = { workspaceId: string; dbId: string };
export type WorkData = {
    targetWorkspaceDbList?: DbDefine[];
    targetRelations?: RelationKey[];
    targetProperties?: PropertyKey[];
};
export type DatasetInfo = { id: string; networkDefine: NetworkDefine };

type Props = { datasetId?: string; resumeAtDatabase?: boolean; editDraft?: EditDraft };
export const SettingDialog = createCallable<Props, void>(({ call, datasetId, resumeAtDatabase, editDraft }) => {
    const [selectedDatasetId, setSelectedDatasetId] = useState<string | undefined>(resumeAtDatabase ? datasetId : undefined);
    const [resumedDraft, setResumedDraft] = useState(editDraft);
    const [busy, setBusy] = useState(false);
    const { t } = useTranslation();
    const datasets = useAtomValue(dataSetsAtom);
    const dataset = datasets.find(item => item.id === selectedDatasetId);
    const { loadLatestData } = useData();

    const close = useAtomCallback(useCallback((_get, set) => {
        if (busy) return;
        set(oAuthRedirectStateAtom, undefined);
        call.end();
    }, [busy, call]));

    const selectDataset = useAtomCallback(useCallback((_get, set, id: string) => {
        set(oAuthRedirectStateAtom, undefined);
        if (id === 'new') {
            set(newNetworkSetupAtom, true);
            call.end();
            return;
        }
        setResumedDraft(undefined);
        setSelectedDatasetId(id);
    }, [call]));

    const save = useAtomCallback(useCallback(async (get, set, definition: NetworkDefine) => {
        const previous = get(dataSetsAtom).find(item => item.id === selectedDatasetId);
        if (!previous) throw new Error('Dataset not found');
        const previousCurrent = get(currentDatasetIdAtom);

        // Keep all retained nodes, cached thumbnails and saved positions. Refresh
        // only after the safe definition update; do not trigger a whole-graph layout.
        try {
            set(dataSetsAtom, list => list.map(item => item.id === previous.id ? applyNetworkEdit(item, definition) : item));
            set(currentDatasetIdAtom, previous.id);
            await loadLatestData();
        } catch (error) {
            // Restore the original graph on an API/storage failure, not a partially loaded edit.
            set(dataSetsAtom, list => list.map(item => item.id === previous.id ? previous : item));
            set(currentDatasetIdAtom, previousCurrent);
            throw error;
        }
        set(oAuthRedirectStateAtom, undefined);
        call.end();
    }, [call, loadLatestData, selectedDatasetId]));

    return (
        <Modal show size={dataset ? 'lg' : undefined} onHide={close} backdrop="static" keyboard={!busy}>
            <Modal.Header closeButton={!busy}>
                <Modal.Title>{dataset ? t('Edit_Title') : t('Setting')}</Modal.Title>
            </Modal.Header>
            {dataset ? <EditNetworkBody
                key={dataset.id}
                dataset={dataset}
                resume={resumedDraft}
                busy={busy}
                onBusy={setBusy}
                onSave={save}
                onCancel={close}
                onBack={() => { setResumedDraft(undefined); setSelectedDatasetId(undefined); }}
            /> : <SelectDatasetBody onNext={selectDataset} onClose={close} />}
        </Modal>
    );
});
