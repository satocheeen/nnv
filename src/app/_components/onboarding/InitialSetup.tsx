import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAtom, useAtomValue, useSetAtom } from 'jotai';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import useApi, { getNotionSession, oAuthRedirectStateAtom } from '@/app/_util/useApi';
import useData from '@/app/_jotai/useData';
import { currentDatasetIdAtom, loadingInfoAtom, visitedAtom } from '@/app/_jotai/operation';
import type { PropertyKey } from '@/app/_types/types';
import type { WorkspaceInfo } from '@/shared/api/get_dblist/types';
import type { NotionSessionStatus } from '@/shared/api/oauth/types';
import { buildInitialNetwork, resolveSetup, sameKey } from './setupModel';
import styles from './InitialSetup.module.scss';

export default function InitialSetup({ onCreating, onCreated, onCancel }: {
    onCreating: (value: boolean) => void;
    onCreated: () => void;
    onCancel?: () => void;
}) {
    const { t } = useTranslation();
    const { executeOAuth, getWorkspaceList } = useApi();
    const { createDataset, removeNetworkDefine, loadLatestData } = useData();
    const [resume, setResume] = useAtom(oAuthRedirectStateAtom);
    const resumeRef = useRef(resume?.state === 'initial-setup' ? resume : undefined);
    const [currentDatasetId, setCurrent] = useAtom(currentDatasetIdAtom);
    const setVisited = useSetAtom(visitedAtom);
    const loadingInfo = useAtomValue(loadingInfoAtom);
    const [step, setStep] = useState(1);
    const [session, setSession] = useState<NotionSessionStatus>();
    const [workspaces, setWorkspaces] = useState<WorkspaceInfo[]>([]);
    const [workspaceId, setWorkspaceId] = useState('');
    const [rootId, setRootId] = useState('');
    const [selected, setSelected] = useState<PropertyKey[]>([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const inFlight = useRef(false);
    const workspace = workspaces.find(w => w.workspaceId === workspaceId);
    const sources = workspace?.dbDefines ?? [];
    const { dbList, relations, candidates } = useMemo(() => resolveSetup(sources, rootId, selected), [sources, rootId, selected]);
    const name = (id: string) => {
        const db = sources.find(item => item.id === id);
        if (!db) return t('Setup_UnavailableTarget');
        const parent = workspace?.databaseNames[id];
        return parent ? `${db.name} (${parent})` : db.name;
    };
    const readConnection = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const nextSession = await getNotionSession();
            setSession(nextSession);
            if (!nextSession.authenticated) {
                setStep(1);
                return;
            }
            setStep(2);
            const list = await getWorkspaceList(nextSession);
            setWorkspaces(list);
            const previous = resumeRef.current;
            const restored = list.find(item => item.workspaceId === previous?.workspaceId);
            const target = restored ?? list[0];
            setWorkspaceId(target?.workspaceId ?? '');
            if (restored && previous?.rootId && restored.dbDefines.some(db => db.id === previous.rootId)) {
                setRootId(previous.rootId);
                setSelected(resolveSetup(restored.dbDefines, previous.rootId, previous.relations ?? []).relations.map(item => item.key));
            } else {
                setRootId('');
                setSelected([]);
            }
            resumeRef.current = undefined;
            setResume(undefined);
        } catch {
            setError(t('Error_GetDbList'));
        } finally {
            setLoading(false);
        }
    }, [getWorkspaceList, setResume, t]);
    useEffect(() => { void readConnection(); }, [readConnection]);

    async function authorize() {
        if (inFlight.current) return;
        inFlight.current = true;
        setBusy(true);
        setError('');
        setResume({ state: 'initial-setup', workspaceId, rootId, relations: relations.map(item => item.key) });
        try {
            await executeOAuth();
        } catch {
            setBusy(false);
            inFlight.current = false;
            setError(t('Getting_Access_Token_Error'));
        }
    }

    async function create() {
        if (inFlight.current) return;
        const definition = buildInitialNetwork(workspaceId, sources, rootId, selected);
        if (!definition) return;
        inFlight.current = true;
        setBusy(true);
        setError('');
        onCreating(true);
        const previousDatasetId = currentDatasetId;
        let id: string | undefined;
        try {
            id = createDataset(definition);
            setCurrent(id);
            await loadLatestData();
            setVisited(true);
            onCreated();
        } catch {
            if (id) {
                try {
                    removeNetworkDefine(id);
                    setCurrent(previousDatasetId);
                }
                catch { /* If browser storage fails, leave saved data available to recover. */ }
            }
            setError(t('Error_GetData'));
        } finally {
            setBusy(false);
            inFlight.current = false;
            onCreating(false);
        }
    }

    function refresh() {
        resumeRef.current = { state: 'initial-setup', workspaceId, rootId, relations: relations.map(item => item.key) };
        void readConnection();
    }

    function toggle(key: PropertyKey) {
        const next = selected.some(item => sameKey(item, key))
            ? selected.filter(item => !sameKey(item, key))
            : [...selected, key];
        setSelected(resolveSetup(sources, rootId, next).relations.map(item => item.key));
    }

    const canAuthorize = session?.mode === 'public';
    const missing = candidates.some(item => !item.available);
    const labels = [t('Setup_Permission'), t('Setup_Data'), t('Setup_Create')];
    const showPreview = !loading && step > 1 && !!rootId && dbList.length > 0;
    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <div className={styles.brand}><img src="/icon.svg" alt="" /> <div>KNV<small>Knowledge Network Viewer</small></div></div>
                <div className={styles.headerActions}>
                    {!loading && session?.authenticated && <span className={styles.connected}>✓ {t('Setup_Connected')}</span>}
                    {onCancel && <button className={styles.secondary} disabled={busy || loading} onClick={() => { setResume(undefined); onCancel(); }}>{t('Setup_Cancel')}</button>}
                </div>
            </header>
            <main className={styles.main}>
                <ol className={styles.steps} aria-label={t(onCancel ? 'Setup_New' : 'Setup_First')}>
                    {labels.map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className={step === index + 1 ? styles.active : step > index + 1 ? styles.completed : ''}><span>{step > index + 1 ? '✓' : index + 1}</span>{label}</li>)}
                </ol>
                {loading ? <div className={styles.center} role="status">{t('Setup_Loading')}</div> : <>
                    {step === 1 && <section className={styles.auth}>
                        <img className={styles.notion} src="/notion-logo.png" alt="Notion" />
                        <h1>{t('Setup_AuthTitle')}</h1>
                        <p>{t('Setup_AuthBody')}</p>
                        <figure className={styles.figure}>
                            <div className={styles.example}>
                                {[t('Setup_ExampleProject'), t('Setup_ExampleTask'), t('Setup_ExampleMember')].map(label => <div key={label} className={styles.exampleItem}><span className={styles.exampleDb}><b aria-hidden="true">✓</b>{label}</span></div>)}
                            </div>
                            <figcaption>{t('Setup_SelectRelated')}</figcaption>
                        </figure>
                        {session?.mode === 'internal' && <p className={styles.help}>{t('Setup_InternalHint')}</p>}
                        {error && <p role="alert" className={styles.warning}>{error}</p>}
                        {canAuthorize && !session?.authenticated
                            ? <button className={styles.primary} disabled={busy} onClick={authorize}>{busy ? t('Setup_Connecting') : t('Setup_Authorize')} →</button>
                            : <button className={styles.primary} disabled={busy} onClick={refresh}>{t('Setup_Retry')}</button>}
                    </section>}
                    {step > 1 && <>
                        <div className={styles.heading}>
                            <h1>{t(step === 2 ? 'Setup_ChooseTitle' : onCancel ? 'Setup_CreateAnotherTitle' : 'Setup_CreateTitle')}</h1>
                            {step === 3 && <p>{t('Setup_CreateBody')}</p>}
                        </div>
                        <div className={showPreview ? styles.grid : styles.single}>
                            <section className={styles.card}>
                                {step === 2 && <>
                                    <div className={styles.accessRow}>
                                        <span>{t('Setup_DbCount', { count: sources.length })}</span>
                                        {canAuthorize && <button className={styles.link} disabled={busy} onClick={authorize}>{t('Setup_AddAccess')}</button>}
                                    </div>
                                    {workspaces.length > 1 && <label className={styles.field}>{t('Setup_Workspace')}<select disabled={busy} value={workspaceId} onChange={e => { setWorkspaceId(e.target.value); setRootId(''); setSelected([]); }}>{workspaces.map(w => <option key={w.workspaceId} value={w.workspaceId}>{w.workspaceName}</option>)}</select></label>}
                                    {sources.length > 0 ? <label className={styles.field}>{t('Setup_Root')}<select disabled={busy} value={rootId} onChange={e => { setRootId(e.target.value); setSelected([]); }}>
                                        <option value="" disabled>{t('Setup_ChooseRoot')}</option>
                                        {sources.map(db => <option value={db.id} key={db.id}>{name(db.id)}</option>)}
                                    </select></label> : !error && <p className={styles.help}>{t('Setup_NoSources')}</p>}
                                    {rootId && <>
                                        <h2>{t('Setup_Relations')}</h2>
                                        {candidates.map(item => {
                                            const checked = relations.some(relation => sameKey(relation.key, item.key));
                                            return <label className={`${styles.relation} ${checked ? styles.checked : ''}`} key={JSON.stringify(item.key)}>
                                                <input type="checkbox" checked={checked} disabled={!item.available || busy} onChange={() => toggle(item.key)} />
                                                <span><strong>{item.name}</strong><small>{name(item.sourceId)} → {name(item.targetId)}</small></span>
                                            </label>;
                                        })}
                                        {!candidates.length && <p className={styles.help}>{t('Setup_NoRelations')}</p>}
                                        {missing && <div className={styles.warning}><p>{t('Setup_MissingBody')}</p>{canAuthorize && <button className={styles.link} disabled={busy} onClick={authorize}>{t('Setup_AddAccess')} →</button>}</div>}
                                        {!missing && canAuthorize && candidates.length > 0 && <p className={styles.help}>{t('Setup_RelationHint')}</p>}
                                    </>}
                                </>}
                                {step === 3 && <>
                                    <dl className={styles.summary}>
                                        <div><dt>{t('Setup_Root')}</dt><dd>{name(rootId)}</dd></div>
                                        <div><dt>{t('Setup_Relations')}</dt><dd>{relations.map(item => item.name).join(' / ') || t('Setup_None')}</dd></div>
                                    </dl>
                                    <p className={styles.help}>{t('Setup_CreateHint')}</p>
                                </>}
                                {error && <p role="alert" className={styles.warning}>{error}</p>}
                                <div className={styles.actions}>
                                    {step === 3 && <button disabled={busy} className={styles.secondary} onClick={() => { setError(''); setStep(2); }}>← {t('Back')}</button>}
                                    {step === 2 && <button className={styles.link} disabled={busy} onClick={refresh}>{error ? t('Setup_Retry') : t('Setup_Refresh')}</button>}
                                    {step === 2 && <button className={styles.primary} disabled={busy || !rootId || !!error} onClick={() => setStep(3)}>{t('Next')} →</button>}
                                    {step === 3 && <button className={styles.primary} disabled={busy} onClick={create}>{busy ? loadingInfo.status || t('Setup_Creating') : t('Setup_CreateButton')} {!busy && '→'}</button>}
                                </div>
                            </section>
                            {showPreview && <aside className={styles.preview}>
                                <h2>{t('Setup_Preview')}</h2>
                                <div className={styles.canvas}>
                                    <svg className={styles.networkSvg} viewBox={`0 0 340 ${Math.max(110, dbList.length * 68 + 48)}`} role="img" aria-label={t('Setup_Preview')}>
                                        {relations.map(item => {
                                            const a = dbList.findIndex(db => db.id === item.sourceId);
                                            const b = dbList.findIndex(db => db.id === item.targetId);
                                            const ay = 42 + a * 68, by = 42 + b * 68;
                                            const ax = dbList.length === 1 ? 130 : a % 2 ? 245 : 95, bx = dbList.length === 1 ? 130 : b % 2 ? 245 : 95;
                                            const path = a === b
                                                ? `M ${ax+25} ${ay-4} C ${ax+95} ${ay-60}, ${ax+95} ${ay+60}, ${ax+25} ${ay+4}`
                                                : `M ${ax} ${ay} L ${bx} ${by}`;
                                            return <path key={JSON.stringify(item.key)} className={styles.networkEdge} d={path} fill="none" strokeWidth="2.5"><title>{item.name}</title></path>;
                                        })}
                                        {dbList.map((db, index) => {
                                            const x = dbList.length === 1 ? 130 : index % 2 ? 245 : 95, y = 42 + index * 68;
                                            const label = name(db.id);
                                            return <g key={db.id}><title>{label}</title><rect className={index === 0 ? styles.rootNode : styles.relatedNode} x={x-68} y={y-18} width="136" height="36" rx="5" /><text x={x} y={y+4} fontSize="11" fontWeight="600" textAnchor="middle">{Array.from(label).length > 13 ? Array.from(label).slice(0, 12).join('')+'…' : label}</text></g>;
                                        })}
                                    </svg>
                                </div>
                            </aside>}
                        </div>
                    </>}
                </>}
                <footer className={styles.footer}><Link to="/welcome">About NNV</Link><Link to="/privacy-policy">{t('Privacy_Policy')}</Link><Link to="/terms-of-use">{t('Terms_of_Use')}</Link></footer>
            </main>
        </div>
    );
}
