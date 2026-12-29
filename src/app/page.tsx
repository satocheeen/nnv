import styles from "./page.module.scss";
import { useCallback, useEffect, useState } from "react";
import { SettingDialog } from "./_components/setting/SettingDialog";
import { dataSetsAtom } from "./_jotai/useData";
import { useThumbnails } from "./_jotai/useThumbnails";
import { useAtomCallback } from "jotai/utils";
import { Spinner } from "react-bootstrap";
import { useAtom } from "jotai";
import { loadingInfoAtom, visitedAtom, newNetworkSetupAtom } from "./_jotai/operation";
import { useNavigate } from "react-router";
import ControlPanel from "./_components/panel/ControlPanel";
import Guide from "./_components/guide/Guide";
import Graph from "./_components/chart/Graph";
import { oAuthRedirectStateAtom } from "./_util/useApi";
import { useLegacyMigration } from './_migration/useLegacyMigration';
import * as EventController from "./_util/EventController";
import InitialSetup from "./_components/onboarding/InitialSetup";
import MigrationMessages from './_migration/MigrationMessages';


// ダイアログの二重起動を防ぐためのもの
let settingDlgPromise: Promise<void> | null = null;
export default function Home() {
    useThumbnails();
    const navigate = useNavigate();
    const migration = useLegacyMigration();
    const { pending, issues, completed } = migration.report;
    const showMigration = pending > 0 || issues.length > 0;
    const [datasets] = useAtom(dataSetsAtom);
    const [visited] = useAtom(visitedAtom);
    const [newNetworkSetup, setNewNetworkSetup] = useAtom(newNetworkSetupAtom);
    const [creatingNetwork, setCreatingNetwork] = useState(false);
    const [networkCreated, setNetworkCreated] = useState(false);
    const showInitialSetup = !migration.running && (
        (visited && !showMigration && !completed && datasets.length === 0) ||
        ((newNetworkSetup || creatingNetwork) && (!showMigration || migration.dismissed))
    );

    const checkShowSettingDialog = useAtomCallback(
        useCallback(async(get, set) => {
            // OAuthのリダイレクトStateがあるなら遷移する
            const oAuthRedirectState = get(oAuthRedirectStateAtom);
            if (oAuthRedirectState?.state === 'select-database') {
                // 設定画面を開く
                set(oAuthRedirectStateAtom, undefined);
                // A legacy OAuth session for a new graph also enters the shared wizard.
                if (oAuthRedirectState.datasetId === 'new') {
                    set(newNetworkSetupAtom, true);
                    return;
                }
                return SettingDialog.call({
                    datasetId: oAuthRedirectState.datasetId,
                    resumeAtDatabase: true,
                    editDraft: oAuthRedirectState.editDraft,
                });
            }
        }, [])
    )
    
    // 起動時
    useEffect(() => {
        if (migration.running || showInitialSetup || (showMigration && !migration.dismissed)) return;
        // 最初の訪問時はWelcome画面に遷移
        if (!visited && !showMigration && !completed) {
            navigate('/welcome');
            return;
        }
        const timer = setTimeout(async() => {
            // ダイアログの二重起動を防ぐ
            if (settingDlgPromise) return;
            settingDlgPromise = checkShowSettingDialog();
            try {
                await settingDlgPromise;
            } finally {
                settingDlgPromise = null;
            }
        }, 500)
        return () => clearTimeout(timer);
    }, [checkShowSettingDialog, completed, migration.dismissed, migration.running, navigate, showMigration, showInitialSetup, visited]);

    const [ loadingInfo ] = useAtom(loadingInfoAtom);

    useEffect(() => {
        if (!networkCreated || showInitialSetup) return;
        // Graph registers its existing layout listener when it mounts.
        const frame = requestAnimationFrame(() => {
            if (datasets.some(dataset => Object.values(dataset.dataMap).some(source => source.items.length))) {
                EventController.fireEvent(EventController.Event.ChartReLayout);
            }
            setNetworkCreated(false);
        });
        return () => cancelAnimationFrame(frame);
    }, [networkCreated, showInitialSetup, datasets]);

    if (showInitialSetup) return <InitialSetup
        onCreating={setCreatingNetwork}
        onCreated={() => {
            setNetworkCreated(true);
            setNewNetworkSetup(false);
        }}
        onCancel={newNetworkSetup && datasets.length > 0 ? () => setNewNetworkSetup(false) : undefined}
    />;

    return (
        <div>
            <Guide />
            <div className={styles.Graph}>
                <Graph />
            </div>
            <ControlPanel />
            <MigrationMessages migration={migration} />
            {loadingInfo.loading &&
                <div className={styles.SpinnerOverlay}>
                    <div className={styles.GraphSpinner}>
                        <Spinner animation='border' variant='info'/>
                    </div>
                    <p>{loadingInfo.status}</p>
                </div>
            }
        </div>
    );
}
