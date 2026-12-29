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

export default function InitialSetup({ onCreating, onCreated }: { onCreating: (value: boolean) => void; onCreated: () => void }) {
    const { t } = useTranslation();
    const { executeOAuth, getWorkspaceList } = useApi();
    const { createDataset, removeNetworkDefine, loadLatestData } = useData();
    const [resume, setResume] = useAtom(oAuthRedirectStateAtom);
    const resumeRef = useRef(resume?.state === 'initial-setup' ? resume : undefined);
    const setCurrent = useSetAtom(currentDatasetIdAtom);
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
            setStep(2);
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
        let id: string | undefined;
        try {
            id = createDataset(definition);
            setCurrent(id);
            await loadLatestData();
            setVisited(true);
            onCreated();
        } catch {
            if (id) {
                try { removeNetworkDefine(id); }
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
    return (
        <div className={styles.page}>
            <header className={styles.header}>
                <div className={styles.brand}><img src="/icon.svg" alt="" /> <div>NNV<small>Notion Network Viewer</small></div></div>
                <span className={session?.authenticated ? styles.connected : styles.disconnected}>{session?.authenticated ? t('Setup_Connected') : t('Setup_NotConnected')}</span>
            </header>
            <main className={styles.main}>
                <div className={styles.intro}>
                    <span className={styles.eyebrow}>{t('Setup_First')}</span>
                    <h1>{t('Setup_Title')}</h1>
                    <p>{t('Setup_Intro')}</p>
                </div>
                <ol className={styles.steps} aria-label={t('Setup_First')}>
                    {labels.map((label, index) => <li key={label} aria-current={step === index + 1 ? 'step' : undefined} className={step === index + 1 ? styles.active : step > index + 1 ? styles.completed : ''}><span>{step > index + 1 ? '✓' : index + 1}</span>{label}</li>)}
                </ol>
                <div className={styles.grid}>
                    <section className={styles.card}>
                        {loading ? <p role="status">{t('Setup_Loading')}</p> : <>
                            {step === 1 && <>
                                <h2>{t('Setup_AuthTitle')}</h2>
                                <p>{t('Setup_AuthBody')}</p>
                                <div className={styles.note}><img src="/notion-logo.png" alt="" /><div><strong>{t('Setup_AuthGuide')}</strong><p>{t('Setup_AuthGuideBody')}</p></div></div>
                                <ol className={styles.instructions}>
                                    <li><strong>{t('Setup_SelectRoot')}</strong><p>{t('Setup_RootExample')}</p></li>
                                    <li><strong>{t('Setup_SelectRelated')}</strong><p>{t('Setup_RelatedExample')}</p></li>
                                </ol>
                                <p className={styles.help}>{t('Setup_AuthHint')}</p>
                            </>}
                            {step === 2 && <>
                                <h2>{t('Setup_ChooseTitle')}</h2>
                                <p>{t('Setup_ChooseBody')}</p>
                                <div className={styles.accessRow}><span>{t('Setup_DbCount', { count: sources.length })}</span>{canAuthorize && <button className={styles.link} disabled={busy} onClick={authorize}>{t('Setup_AddAccess')}</button>}</div>
                                {workspaces.length > 1 && <label className={styles.field}>{t('Setup_Workspace')}<select value={workspaceId} onChange={e => { setWorkspaceId(e.target.value); setRootId(''); setSelected([]); }}>{workspaces.map(w => <option key={w.workspaceId} value={w.workspaceId}>{w.workspaceName}</option>)}</select></label>}
                                <label className={styles.field}>{t('Setup_Root')}<select value={rootId} onChange={e => { setRootId(e.target.value); setSelected([]); }}>
                                    <option value="" disabled>{t('Setup_ChooseRoot')}</option>
                                    {sources.map(db => <option value={db.id} key={db.id}>{name(db.id)}</option>)}
                                </select></label>
                                <h3>{t('Setup_Relations')}</h3>
                                {candidates.map(item => {
                                    const checked = relations.some(relation => sameKey(relation.key, item.key));
                                    return <label className={`${styles.relation} ${checked ? styles.checked : ''}`} key={JSON.stringify(item.key)}>
                                        <input type="checkbox" checked={checked} disabled={!item.available || busy} onChange={() => toggle(item.key)} />
                                        <span><strong>{item.name}</strong><small>{name(item.sourceId)} → {name(item.targetId)}</small></span>
                                    </label>;
                                })}
                                {!rootId && <p className={styles.help}>{sources.length ? t('Setup_RootHint') : t('Setup_NoSources')}</p>}
                                {rootId && !candidates.length && <p className={styles.help}>{t('Setup_NoRelations')}</p>}
                                {missing && <div className={styles.warning}><strong>{t('Setup_MissingTitle')}</strong><p>{t('Setup_MissingBody')}</p>{canAuthorize && <button className={styles.link} disabled={busy} onClick={authorize}>{t('Setup_AddAccess')} →</button>}</div>}
                                {rootId && <p className={styles.help}>{t('Setup_RelationHint')}</p>}
                            </>}
                            {step === 3 && <>
                                <h2>{t('Setup_CreateTitle')}</h2>
                                <p>{t('Setup_CreateBody')}</p>
                                <dl className={styles.summary}>
                                    <div><dt>{t('Setup_Root')}</dt><dd>{name(rootId)}</dd></div>
                                    <div><dt>{t('Setup_Data')}</dt><dd>{dbList.map(item => name(item.id)).join(' / ')}</dd></div>
                                    <div><dt>{t('Setup_Relations')}</dt><dd>{relations.map(item => item.name).join(' / ') || t('Setup_None')}</dd></div>
                                    <div><dt>{t('Setup_NodeLabel')}</dt><dd>{t('Setup_PageName')}</dd></div>
                                </dl>
                                <p className={styles.help}>{t('Setup_CreateHint')}</p>
                            </>}
                        </>}
                        {error && <p role="alert" className={styles.warning}>{error}</p>}
                        <div className={styles.actions}>
                            {step > 1 && <button disabled={busy || loading} className={styles.secondary} onClick={() => setStep(step - 1)}>← {t('Back')}</button>}
                            {error && step < 3 && !busy && <button className={styles.secondary} onClick={refresh}>{t('Setup_Retry')}</button>}
                            {!loading && step === 1 && <button className={styles.primary} disabled={busy || !session} onClick={() => session?.authenticated ? (error ? refresh() : setStep(2)) : canAuthorize ? void authorize() : void readConnection()}>{busy ? t('Setup_Connecting') : session?.authenticated ? t('Next') : canAuthorize ? t('Setup_Authorize') : t('Setup_Retry')} →</button>}
                            {!loading && step === 2 && <button className={styles.primary} disabled={busy || !rootId} onClick={() => setStep(3)}>{t('Setup_NextCreate')} →</button>}
                            {step === 2 && !busy && <button className={styles.link} onClick={refresh}>{t('Setup_Refresh')}</button>}
                            {!loading && step === 3 && <button className={styles.primary} disabled={busy} onClick={create}>{busy ? loadingInfo.status || t('Setup_Creating') : t('Setup_CreateButton')} {!busy && '→'}</button>}
                        </div>
                    </section>
                    <aside className={styles.preview}>
                        <h3>{step === 1 ? t('Setup_Why') : t('Setup_Preview')}</h3>
                        <div className={styles.canvas}>
                            {step === 1 ? <div className={styles.example}>
                                {[t('Setup_ExampleProject'), t('Setup_ExampleTask'), t('Setup_ExampleMember')].map((label, i) => <div key={label} className={styles.exampleItem}><span className={styles.exampleDb}>{label}<b>✓</b></span>{i < 2 && <span className={styles.connector}>↓ {i === 0 ? t('Setup_ExampleTaskRel') : t('Setup_ExampleMemberRel')}</span>}</div>)}
                            </div> : <div className={styles.previewList}>
                                {dbList.length === 0 ? <p>{t('Setup_RootHint')}</p> : <svg className={styles.networkSvg} viewBox={`0 0 340 ${Math.max(220, dbList.length * 68 + 48)}`} role="img" aria-label={t('Setup_Preview')}>
                                    {relations.map(item => {
                                        const a = dbList.findIndex(db => db.id === item.sourceId);
                                        const b = dbList.findIndex(db => db.id === item.targetId);
                                        const ay = 42 + a * 68, by = 42 + b * 68;
                                        const ax = a % 2 ? 245 : 95, bx = b % 2 ? 245 : 95;
                                        const path = a === b
                                            ? `M ${ax+25} ${ay-4} C ${ax+95} ${ay-60}, ${ax+95} ${ay+60}, ${ax+25} ${ay+4}`
                                            : `M ${ax} ${ay} L ${bx} ${by}`;
                                        return <path key={JSON.stringify(item.key)} d={path} fill="none" stroke="#96a8c8" strokeWidth="2.5"><title>{item.name}</title></path>;
                                    })}
                                    {dbList.map((db, index) => {
                                        const x = index % 2 ? 245 : 95, y = 42 + index * 68;
                                        const label = name(db.id);
                                        return <g key={db.id}><title>{label}</title><rect x={x-68} y={y-18} width="136" height="36" rx="8" fill={index === 0 ? '#eef3ff' : '#e9f6f1'} stroke={index === 0 ? '#8da8dd' : '#83bcae'} /><text x={x} y={y+4} fontSize="11" fill="#31435f" fontWeight="600" textAnchor="middle">{Array.from(label).length > 13 ? Array.from(label).slice(0, 12).join('')+'…' : label}</text></g>;
                                    })}
                                </svg>}
                                {relations.map(item => <div key={JSON.stringify(item.key)} className={styles.previewRel}>{name(item.sourceId)} <span>— {item.name} →</span> {name(item.targetId)}</div>)}
                            </div>}
                        </div>
                        <p className={styles.previewFoot}>{step === 1 ? t('Setup_WhyBody') : t('Setup_PreviewBody')}</p>
                    </aside>
                </div>
                <footer className={styles.footer}><Link to="/welcome">About NNV</Link><Link to="/privacy-policy">{t('Privacy_Policy')}</Link><Link to="/terms-of-use">{t('Terms_of_Use')}</Link></footer>
            </main>
        </div>
    );
}
