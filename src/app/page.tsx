import styles from "./page.module.scss";
import { useCallback, useEffect } from "react";
import { SettingDialog } from "./_components/setting/SettingDialog";
import { dataSetsAtom } from "./_jotai/useData";
import { useAtomCallback } from "jotai/utils";
import { Alert, Button, Spinner } from "react-bootstrap";
import { useAtom } from "jotai";
import { loadingInfoAtom, visitedAtom } from "./_jotai/operation";
import { useNavigate } from "react-router";
import ControlPanel from "./_components/panel/ControlPanel";
import Guide from "./_components/guide/Guide";
import Graph from "./_components/chart/Graph";
import { oAuthRedirectStateAtom } from "./_util/useApi";
import { useLegacyMigration } from './_migration/useLegacyMigration';
import { useTranslation } from 'react-i18next';
import { Confirm } from './_components/Confirm';


// ダイアログの二重起動を防ぐためのもの
let settingDlgPromise: Promise<void> | null = null;
export default function Home() {
    const navigate = useNavigate();
    const { t } = useTranslation();
    const migration = useLegacyMigration();
    const { pending, canAuthorize, issues, limitExceeded } = migration.report;
    const showMigration = pending > 0 || issues.length > 0;

    const checkShowSettingDialog = useAtomCallback(
        useCallback(async(get, set, allowCreate: boolean) => {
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
            if (allowCreate && datasets.length === 0) {
                // データセットが存在しない場合も、設定画面を開く
                return SettingDialog.call({
                    datasetId: 'new',
                });
            }
        }, [])
    )
    
    const [ visited ] = useAtom(visitedAtom);
    useEffect(() => {
        if (limitExceeded) void Confirm.call({ message: t('Data_Source_Page_Limit') });
    }, [limitExceeded, t]);
    // 起動時
    useEffect(() => {
        if (migration.running) return;
        // 最初の訪問時はWelcome画面に遷移
        if (!visited && !showMigration) {
            navigate('/welcome');
            return;
        }
        const timer = setTimeout(async() => {
            // ダイアログの二重起動を防ぐ
            if (settingDlgPromise) return;
            settingDlgPromise = checkShowSettingDialog(!showMigration);
            try {
                await settingDlgPromise;
            } finally {
                settingDlgPromise = null;
            }
        }, 500)
        return () => clearTimeout(timer);
    }, [checkShowSettingDialog, migration.running, navigate, showMigration, visited]);

    const [ loadingInfo ] = useAtom(loadingInfoAtom);

    return (
        <div>
            <Guide />
            <div className={styles.Graph}>
                <Graph />
            </div>
            <ControlPanel />
            {showMigration && !migration.running &&
                <Alert variant="warning" className={styles.Migration}>
                    {pending > 0 && <p>{t('Migration_Pending', { count: pending })}</p>}
                    {issues.length > 0 && <ul>
                        {issues.map(({ kind, name }, index) => <li key={index}>
                            {name ? `${name} — ` : ''}{t(`Migration_${kind}`)}
                        </li>)}
                    </ul>}
                    {canAuthorize && <Button size="sm" onClick={() => void migration.authorize()}>{t('Msg_Auth_Database')}</Button>}{' '}
                    <Button size="sm" variant="outline-secondary" onClick={() => void migration.retry()}>{t('Migration_Retry')}</Button>
                </Alert>
            }
            {(loadingInfo.loading || migration.running) &&
                <div className={styles.SpinnerOverlay}>
                    <div className={styles.GraphSpinner}>
                        <Spinner animation='border' variant='info'/>
                    </div>
                    <p>{migration.running ? t('Migration_Checking') : loadingInfo.status}</p>
                </div>
            }
        </div>
    );
}
