import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Form, Modal, Spinner } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { useSetAtom } from 'jotai';
import useApi, { getNotionSession, oAuthRedirectStateAtom } from '@/app/_util/useApi';
import type { DataSet, DbDefine, NetworkDefine, PropertyKey } from '@/app/_types/types';
import { editableProperty, initialEditDraft, resolveNetworkEdit, type EditDraft } from './editNetworkModel';
import styles from './EditNetworkBody.module.scss';

type Props = {
    dataset: DataSet;
    resume?: EditDraft;
    busy: boolean;
    onBusy: (value: boolean) => void;
    onSave: (definition: NetworkDefine) => Promise<void>;
    onBack: () => void;
    onCancel: () => void;
};

const same = (a: PropertyKey, b: PropertyKey) => a.dbId === b.dbId && a.propertyId === b.propertyId;
const toggle = (items: PropertyKey[], key: PropertyKey, checked: boolean) =>
    checked ? items.some(item => same(item, key)) ? items : [...items, key] : items.filter(item => !same(item, key));

export default function EditNetworkBody({ dataset, resume, busy, onBusy, onSave, onBack, onCancel }: Props) {
    const { t } = useTranslation();
    // Snapshot the existing definition when opening; a refresh/save must not replace the draft.
    const base = useRef(dataset.networkDefine).current;
    const [draft, setDraft] = useState<Required<EditDraft>>(() => {
        const original = initialEditDraft(base);
        return { relations: resume?.relations ?? original.relations, properties: resume?.properties ?? original.properties };
    });
    const [live, setLive] = useState<DbDefine[]>([]);
    const [loading, setLoading] = useState(true);
    const [canAuthorize, setCanAuthorize] = useState(false);
    const [workspaceMatches, setWorkspaceMatches] = useState(false);
    const [error, setError] = useState('');
    const setResume = useSetAtom(oAuthRedirectStateAtom);
    const { getWorkspaceList, executeOAuth } = useApi();
    const model = useMemo(() => resolveNetworkEdit(base, live, draft), [base, live, draft]);
    const inFlight = useRef(false);

    const refresh = useCallback(async () => {
        setLoading(true);
        setError('');
        setWorkspaceMatches(false);
        try {
            const session = await getNotionSession();
            setCanAuthorize(session.mode === 'public');
            if (!session.authenticated) { setLive([]); return; }
            const list = await getWorkspaceList(session);
            const workspace = list.find(item => item.workspaceId === base.workspaceId);
            setLive(workspace?.dbDefines ?? []);
            setWorkspaceMatches(!!workspace);
        } catch {
            setLive([]);
            setError(t('Error_GetDbList'));
        } finally {
            setLoading(false);
        }
    }, [base.workspaceId, getWorkspaceList, t]);
    useEffect(() => { void refresh(); }, [refresh]);

    async function authorize() {
        if (inFlight.current) return;
        inFlight.current = true;
        onBusy(true);
        setResume({ state: 'select-database', datasetId: dataset.id, editDraft: draft });
        try { await executeOAuth(); }
        catch {
            setResume(undefined);
            setError(t('Getting_Access_Token_Error'));
            onBusy(false);
            inFlight.current = false;
        }
    }
    async function save() {
        if (inFlight.current || !model.network || !workspaceMatches || model.unavailable.length || model.unavailableRelations.length) return;
        inFlight.current = true;
        onBusy(true);
        setError('');
        try { await onSave(model.network); }
        catch { setError(t('Edit_SaveFailed')); }
        finally { onBusy(false); inFlight.current = false; }
    }

    const root = base.dbList[0];
    const dbName = (id: string) => live.find(db => db.id === id)?.name ?? base.dbList.find(db => db.id === id)?.name ?? t('Setup_UnavailableTarget');
    const blocked = !workspaceMatches || model.unavailable.length > 0 || model.unavailableRelations.length > 0;
    const disabled = loading || busy;
    return <>
        <Modal.Body className={styles.body}>
            <div className={styles.root}>
                <div><small>{t('Edit_Root')}</small><strong>{root?.name}</strong></div>
                <span>{t('Edit_RootFixed')}</span>
            </div>
            <div className={styles.heading}>
                <h2>{t('Edit_Relations')}</h2>
                <div className={styles.links}>
                    {canAuthorize && <button className={styles.link} disabled={disabled} onClick={authorize}>{t('Setup_AddAccess')}</button>}
                    <button className={styles.link} disabled={disabled} onClick={refresh}>{t('Setup_Refresh')}</button>
                </div>
            </div>
            {loading ? <p role="status"><Spinner size="sm" animation="border" /> {t('Setup_Loading')}</p> : <>
                {!workspaceMatches && <p className={styles.warning}>{t('Edit_WorkspaceUnavailable')}</p>}
                {model.choices.map(item => {
                    const key = item.definition.from;
                    const checked = draft.relations.some(value => same(value, key));
                    return <label key={JSON.stringify(item.definition.from)} className={`${styles.choice} ${checked ? styles.checked : ''}`}>
                        <input type="checkbox" checked={checked} disabled={busy || (!item.available && !item.existing && !checked)} onChange={e => setDraft(old => ({ ...old, relations: toggle(old.relations, key, e.target.checked) }))} />
                        <span><strong>{item.name}</strong><small>{dbName(item.definition.from.dbId)} → {dbName(item.definition.to.dbId)}</small></span>
                        <span className={styles.badge}>{!item.available ? t('Edit_Unavailable') : item.existing ? t('Edit_Existing') : t('Edit_AddAvailable')}</span>
                    </label>;
                })}
                {!model.choices.length && workspaceMatches && <p className={styles.hint}>{t('Setup_NoRelations')}</p>}
                {workspaceMatches && canAuthorize && <p className={styles.hint}>{t('Setup_RelationHint')}</p>}
                {model.removed.length > 0 && <p className={styles.warning}>{t('Edit_RemovedSources', { names: model.removed.map(db => db.name).join(' / ') })}</p>}
                {workspaceMatches && blocked && <p className={styles.warning}>{t('Edit_AccessRequired')}</p>}
                <details className={styles.properties}>
                    <summary>{t('Edit_Properties')}</summary>
                    <p className={styles.hint}>{t('Edit_PropertiesHint')}</p>
                    {model.included.map(db => {
                        const items = db.properties.filter(p => editableProperty(p.type));
                        return <fieldset key={db.id} className={styles.propertyGroup}>
                            <legend>{db.name}</legend>
                            {items.length === 0 && <p className={styles.hint}>{t('No_Target')}</p>}
                            {items.map(p => {
                                const key = { dbId: db.id, propertyId: p.id };
                                return <Form.Check key={p.id} type="checkbox" label={`${p.name}（${t(p.type === 'url' ? 'Edit_Link' : 'Filter')}）`}
                                    disabled={busy} checked={draft.properties.some(value => same(value, key))}
                                    onChange={e => setDraft(old => ({ ...old, properties: toggle(old.properties, key, e.target.checked) }))} />;
                            })}
                        </fieldset>;
                    })}
                </details>
            </>}
            {error && <p role="alert" className={styles.warning}>{error}</p>}
        </Modal.Body>
        <Modal.Footer>
            <Button variant="outline-secondary" disabled={busy} onClick={onBack}>{t('Back')}</Button>
            <Button variant="outline-secondary" disabled={busy} onClick={onCancel}>{t('Setup_Cancel')}</Button>
            <Button disabled={disabled || blocked || !model.network} onClick={save}>{busy ? t('Edit_Saving') : t('Save')}</Button>
        </Modal.Footer>
    </>;
}
