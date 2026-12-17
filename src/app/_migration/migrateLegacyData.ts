import axios from 'axios';
import type { ResolveLegacyDatabaseParam, ResolveLegacyDatabaseResult } from '@/shared/api/resolve_legacy_database/types';
import type { NotionSessionStatus } from '@/shared/api/oauth/types';
import type { DataSet } from '../_types/types';
import { findMigratedDataset, saveMigratedDataset } from '../_jotai/datasets';
import { getNotionSession } from '../_util/useApi';
import { convertDataset, getLegacyDatabaseIds, normalizeNotionId, readLegacyDataset } from './convertDataset';
import { commitLegacyEntries, restoreSelectedDataset, stageLegacyStorage } from './legacyStorage';

type Issue = { name?: string; kind: 'ambiguous' | 'unavailable' | 'invalid' | 'storage' | 'request' | 'changed' | 'authorize' };
export type MigrationReport = { pending: number; canAuthorize: boolean; issues: Issue[]; limitExceeded?: boolean; completed?: boolean };
export type MigrationProgress = { checked: number; steps: number };

export async function migrateLegacyData(onProgress: (progress?: MigrationProgress) => void): Promise<MigrationReport> {
    const staged = await stageLegacyStorage(() => onProgress());
    const issues: Issue[] = staged.changed ? [{ kind: 'changed' }] : [];
    if (!staged.pending.length) return { pending: 0, canAuthorize: false, issues, completed: staged.stagedLegacy && !issues.length };

    // Count each dataset check and the final save as separate steps.
    const steps = staged.pending.length + 1;
    onProgress({ checked: 0, steps });

    let session: NotionSessionStatus | undefined;
    try {
        session = await getNotionSession();
    } catch {
        issues.push({ kind: 'request' });
    }
    const workspaceId = session?.authenticated ? session.mode === 'public' ? session.workspace.id : '' : undefined;
    let canAuthorize = session?.mode === 'public' && !session.authenticated;

    const converted = new Map<string, DataSet>();
    const resolved = new Map<string, ResolveLegacyDatabaseResult>();
    let nextLookupTime = 0;
    for (const [checked, entry] of staged.pending.entries()) {
        onProgress({ checked, steps });
        if (findMigratedDataset(entry.key)) continue;
        let dataset;
        let databaseIds;
        try {
            dataset = readLegacyDataset(entry.value);
            databaseIds = getLegacyDatabaseIds(dataset);
        } catch {
            issues.push({ kind: 'invalid' });
            continue;
        }
        const savedWorkspace = dataset.networkDefine.workspaceId;
        if (workspaceId === undefined || normalizeNotionId(savedWorkspace) !== normalizeNotionId(workspaceId)) {
            canAuthorize ||= session?.mode === 'public';
            continue;
        }

        const mappings = new Map<string, string>();
        for (const databaseId of databaseIds) {
            const id = normalizeNotionId(databaseId);
            try {
                let result = resolved.get(id);
                if (!result) {
                    // Notion normally allows three requests per second per integration.
                    const delay = nextLookupTime - Date.now();
                    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay));
                    nextLookupTime = Date.now() + 350;
                    const params: ResolveLegacyDatabaseParam = { databaseId };
                    const response = await axios.post<ResolveLegacyDatabaseResult>('/api/resolve_legacy_database', { workspaceId, params });
                    result = response.data;
                    resolved.set(id, result);
                }
                if (result.status !== 'resolved') {
                    issues.push({ name: dataset.name, kind: result.status });
                    break;
                }
                mappings.set(id, result.dataSourceId);
            } catch {
                issues.push({ name: dataset.name, kind: 'request' });
                break;
            }
        }

        if (mappings.size !== databaseIds.length) continue;
        try {
            if (new Set(mappings.values()).size !== mappings.size) throw new Error('Conflicting data source mappings');
            converted.set(entry.key, convertDataset(dataset, mappings, workspaceId));
        } catch {
            issues.push({ name: dataset.name, kind: 'invalid' });
        }
    }

    let limitExceeded = false;
    onProgress({ checked: staged.pending.length, steps });
    const remaining = await commitLegacyEntries((entry, selectedId) => {
        const dataset = converted.get(entry.key);
        const previous = findMigratedDataset(entry.key);
        if (!previous && !dataset) return false;
        try {
            const original = readLegacyDataset(entry.value);
            if (!previous && dataset) {
                const id = saveMigratedDataset(entry.key, dataset);
                restoreSelectedDataset(selectedId, original.id, id);
                limitExceeded ||= Object.values(dataset.dataMap).some((cache) => Boolean(cache.overflowItems?.length));
            } else if (previous?.exists) {
                restoreSelectedDataset(selectedId, original.id, previous.id);
            }
            return true;
        } catch {
            issues.push({ name: dataset?.name, kind: 'storage' });
            return false;
        }
    });
    return { pending: remaining.length, canAuthorize, issues, limitExceeded, completed: !remaining.length && !issues.length };
}
