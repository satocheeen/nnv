import { useCallback, useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import useApi, { oAuthRedirectStateAtom } from '../_util/useApi';
import { hasLegacyStorage } from './legacyStorage';
import { migrateLegacyData, type MigrationProgress, type MigrationReport } from './migrateLegacyData';

const emptyReport: MigrationReport = { pending: 0, canAuthorize: false, issues: [] };

export function useLegacyMigration() {
    const [running, setRunning] = useState(true);
    const [progress, setProgress] = useState<MigrationProgress | null>();
    const [report, setReport] = useState(emptyReport);
    const [dismissed, setDismissed] = useState(false);
    const active = useRef(false);
    const { executeOAuth } = useApi();
    const setOAuthRedirect = useSetAtom(oAuthRedirectStateAtom);

    const retry = useCallback(async () => {
        if (active.current) return;
        active.current = true;
        setDismissed(false);
        setProgress(undefined);
        setRunning(true);
        try {
            setReport(await migrateLegacyData((value) => setProgress(value ?? null)));
        } catch {
            const issues: MigrationReport['issues'] = [{ kind: 'storage' }];
            let hasLegacy = true;
            try {
                hasLegacy = hasLegacyStorage();
            } catch {
                // A blocked localStorage cannot be checked for old data.
            }
            setReport((previous) => (hasLegacy || previous.pending ? { ...previous, issues } : emptyReport));
        } finally {
            active.current = false;
            setRunning(false);
        }
    }, []);

    useEffect(() => { void retry(); }, [retry]);

    async function authorize() {
        setOAuthRedirect(undefined);
        try {
            await executeOAuth();
        } catch {
            setReport((previous) => ({ ...previous, issues: [...previous.issues, { kind: 'authorize' }] }));
        }
    }

    return { running, progress, report, retry, authorize, dismissed, dismiss: () => setDismissed(true) };
}
