import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { DbDefine } from '@/app/_types/types';
import { Button, ListGroup, ListGroupItem, Modal, Spinner } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import styles from './SelectDatabaseBody.module.scss';
import type { WorkspaceInfo } from '@/shared/api/get_dblist/types';
import type { NotionSessionStatus } from '@/shared/api/oauth/types';
import useApi, { getNotionSession } from '@/app/_util/useApi';
import NotionIcon from '../common/NotionIcon';
import { Confirm } from '../Confirm';
import { DbKey } from './SettingDialog';
import { WorkSettingInfo } from './useSetting';

type Props = {
    data: WorkSettingInfo;
    onBack: () => void;
    onNext: (targetWorkspaceDbList: DbDefine[], baseDbKey: DbKey) => void;
}

/**
 * 基点データベース選択ページ
 * @param props 
 * @returns 
 */
export default function SelectDatabaseBody(props: Props) {
    const [workspaceList, setWorkspaceList] = useState([] as WorkspaceInfo[]);
    const { t } = useTranslation();
    const [selectedDb, setSelectedDb] = useState<DbKey | undefined>(props.data.type === 'edit' ? {
        workspaceId: props.data.baseNetworkDefine.workspaceId,
        dbId: props.data.baseNetworkDefine.dbList[0].id
    }: undefined);
    
    console.log('selectedDb', selectedDb)
    // DB一覧読み込み
    const { getWorkspaceList, executeOAuth } = useApi();
    const [loading, setLoading] = useState(false);
    const [notionMode, setNotionMode] = useState<NotionSessionStatus['mode']>();
    useEffect(() => {
        const loadDbList = async() => {
            setLoading(true);
            try {
                const session = await getNotionSession();
                setNotionMode(session.mode);
                const workspaceInfo = await getWorkspaceList(session);
                setWorkspaceList(workspaceInfo);
            } catch(e) {
                Confirm.call({
                    message: t('Error_GetDbList') + '\n' + e,
                })
            } finally {
                setLoading(false);
            }
        }
        loadDbList();
    }, [getWorkspaceList, t]);


    // DB選択
    const onDbSelect = useCallback((workspaceId: string, dbInfo: DbDefine) => {
        setSelectedDb({
            workspaceId,
            dbId: dbInfo.id
        });
    }, []);

    const selectedWorkspace = workspaceList.find((workspace) => workspace.workspaceId === selectedDb?.workspaceId);
    const okable = selectedWorkspace?.dbDefines.some((db) =>
        db.id === selectedDb?.dbId && db.properties.some((property) => property.type === 'relation')) ?? false;

    const onOk = useCallback(() => {
        if (okable && selectedDb && selectedWorkspace) {
            props.onNext(selectedWorkspace.dbDefines, selectedDb);
        }
    }, [okable, props, selectedDb, selectedWorkspace]);

    const oAuthLink = useMemo(() => {
        if (notionMode !== 'public') return null;

        return (
            <p className={styles.AuthMessage}>
                <a href="#" onClick={(event) => {
                    event.preventDefault();
                    void executeOAuth().catch(() => Confirm.call({ message: t('Getting_Access_Token_Error') }));
                }}>
                    {t('Msg_Auth_Database')}
                    <img src='/notion-logo.png' alt="Notion Logo" width='36' height='36' />
                </a>
            </p>
        )
    }, [executeOAuth, notionMode, t])

    return (
        <>
            <Modal.Body>
                <div className={styles.MessageArea}>
                    <p>
                        {t('Msg_Select_Database')}<br/>
                        {t('Msg_Select_Database_Sup')}
                    </p>
                    {oAuthLink}
                </div>
                {loading &&
                    <div className={styles.SpinnerArea}>
                        <Spinner animation='border' variant='info'/>
                    </div>
                }
                <ListGroup>
                    {workspaceList.map(workspace => {
                        return (
                            <ListGroupItem key={workspace.workspaceId}>
                                {workspace.workspaceName}
                                <ListGroup>
                                    {workspace.dbDefines.filter((db) => db.properties.some((property) => property.type === 'relation')).map(db => {
                                        return (
                                            <ListGroupItem action key={db.id} onClick={()=>onDbSelect(workspace.workspaceId, db)} active={selectedDb?.workspaceId === workspace.workspaceId && selectedDb?.dbId===db.id}>
                                                {db.icon &&
                                                    <NotionIcon icon={db.icon} />
                                                }
                                                {workspace.databaseNames[db.id] ? `${db.name} (${workspace.databaseNames[db.id]})` : db.name}
                                            </ListGroupItem>
                                        )
                                    })}
                                </ListGroup>
                            </ListGroupItem>
                        )
                    })}
                </ListGroup>
            </Modal.Body>
            <Modal.Footer>
                <Button disabled={!okable} onClick={onOk}>
                    {t('Next')}
                </Button>
                <Button variant="outline-secondary" onClick={props.onBack}>{t('Back')}</Button>
            </Modal.Footer>
        </>
    );
}
