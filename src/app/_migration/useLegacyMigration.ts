import { useCallback, useEffect, useRef, useState } from 'react';
import { useSetAtom } from 'jotai';
import useApi, { oAuthRedirectStateAtom } from '../_util/useApi';
import { hasLegacyStorage } from './legacyStorage';
import { migrateLegacyData, type MigrationReport } from './migrateLegacyData';

const emptyReport: MigrationReport = { pending: 0, canAuthorize: false, issues: [] };

export function useLegacyMigration() {
    const [running, setRunning] = useState(true);
    const [report, setReport] = useState(emptyReport);
    const active = useRef(false);
    const { executeOAuth } = useApi();
    const setOAuthRedirect = useSetAtom(oAuthRedirectStateAtom);

    const retry = useCallback(async () => {
        if (active.current) return;
        active.current = true;
        setRunning(true);
        try {
            setReport(await migrateLegacyData());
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
            setReport((previous) => ({ ...previous, issues: [...previous.issues, { kind: 'request' }] }));
        }
    }

    return { running, report, retry, authorize };
}
