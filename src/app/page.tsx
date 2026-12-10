import styles from "./page.module.scss";
import { useCallback, useEffect } from "react";
import { SettingDialog } from "./_components/setting/SettingDialog";
import { dataSetsAtom } from "./_jotai/useData";
import { useAtomCallback } from "jotai/utils";
import { Spinner } from "react-bootstrap";
import { useAtom } from "jotai";
import { loadingInfoAtom, visitedAtom } from "./_jotai/operation";
import { useNavigate } from "react-router";
import ControlPanel from "./_components/panel/ControlPanel";
import Guide from "./_components/guide/Guide";
import Graph from "./_components/chart/Graph";
import { oAuthRedirectStateAtom } from "./_util/useApi";


// ダイアログの二重起動を防ぐためのもの
let settingDlgPromise: Promise<void> | null = null;
export default function Home() {
    const navigate = useNavigate();

    const checkShowSettingDialog = useAtomCallback(
        useCallback(async(get, set) => {
            // OAuthのリダイレクトStateがあるなら遷移する
            const oAuthRedirectState = get(oAuthRedirectStateAtom);
            if (oAuthRedirectState?.state === 'select-database') {
                // 設定画面を開く
                set(oAuthRedirectStateAtom, undefined);
                return SettingDialog.call({
                    datasetId: oAuthRedirectState.datasetId,
                    resumeAtDatabase: true,
                });
            }
            const datasets = get(dataSetsAtom);
            if (datasets.length === 0) {
                // データセットが存在しない場合も、設定画面を開く
                return SettingDialog.call({
                    datasetId: 'new',
                });
            }
        }, [])
    )
    
    const [ visited ] = useAtom(visitedAtom);
    // 起動時
    useEffect(() => {
        // 最初の訪問時はWelcome画面に遷移
        if (!visited) {
            navigate('/welcome');
            return;
        }
        setTimeout(async() => {
            // ダイアログの二重起動を防ぐ
            if (settingDlgPromise) return;
            settingDlgPromise = checkShowSettingDialog();
            await settingDlgPromise;
            settingDlgPromise = null;
        }, 500)

    }, [checkShowSettingDialog, navigate, visited]);

    const [ loadingInfo ] = useAtom(loadingInfoAtom);

    return (
        <div>
            <Guide />
            <div className={styles.Graph}>
                <Graph />
            </div>
            <ControlPanel />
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
