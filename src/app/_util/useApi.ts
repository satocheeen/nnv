import axios from "axios";
import { useCallback } from "react";
import { atom } from "jotai";
import { currentDatasetAtom } from "../_jotai/operation";
import type { DbInfo, WorkspaceInfo } from "@/shared/api/get_dblist/types";
import type { GetOptionsParam, GetOptionsResult } from "@/shared/api/get_options/types";
import type { GetDataParam, GetDataResult } from "@/shared/api/get_data/types";
import type { GetSingleDataParam, GetSingleDataResult } from "@/shared/api/get_singledata/types";
import type { GetDeletedParam, GetDeletedResult } from "@/shared/api/get_deleted/types";
import type { CreatePageParam, CreatePageResult } from "@/shared/api/create_page/types";
import type { CreateRelationParam, CreateRelationResult } from "@/shared/api/create_relation/types";
import type { RemoveRelationParam } from "@/shared/api/remove_relation/types";
import { useAtomCallback } from "jotai/utils";
import { useTranslation } from "react-i18next";
import type { NotionOAuthStartResult, NotionSessionStatus } from "@/shared/api/oauth/types";
import { saveOAuthSession } from "./oauthSession";
import type { OAuthRedirectState } from "./oauthSession";

export async function getNotionSession() {
    const { data } = await axios.get<NotionSessionStatus>('/api/oauth/notion/session');
    return data;
}

export const oAuthRedirectStateAtom = atom<OAuthRedirectState | undefined>();

export default function useApi() {
    /**
     * Notion認証を行う
     */
    const executeOAuth = useAtomCallback(
        useCallback(async (get) => {
            const { data } = await axios.post<NotionOAuthStartResult>('/api/oauth/notion/start');
            saveOAuthSession(data.state, get(oAuthRedirectStateAtom));
            window.location.assign(data.authorizationUrl);
        }, [])
    );

    const getWorkspaceId = useAtomCallback(
        useCallback((get) => get(currentDatasetAtom)?.networkDefine.workspaceId, [])
    );

    const { t } = useTranslation();
    const apiAction = useCallback(async <Result>(action: string, params: unknown, workspaceId = getWorkspaceId()) => {
        try {
            const { data } = await axios.post<Result>(`/api/${action}`, { workspaceId, params });
            return data;
        } catch (error) {
            if (axios.isAxiosError(error)) {
                if (error.response?.status === 401) throw new Error(t('Getting_Access_Token_Error'));
                if (error.response?.status === 409) throw new Error(t('OAuth_Workspace_Mismatch'));
            }
            throw error;
        }
    }, [getWorkspaceId, t]);

    const getWorkspaceList = useCallback(async (): Promise<WorkspaceInfo[]> => {
        const session = await getNotionSession();
        if (session.mode === 'public' && !session.authenticated) {
            await executeOAuth();
            return [];
        }

        const workspace = session.mode === 'public' ? session.workspace : { id: '', name: '' };
        const dbInfos = await apiAction<DbInfo[]>('get_dblist', undefined, workspace.id);
        if (dbInfos.length === 0) return [];

        return [{
            workspaceId: workspace.id,
            workspaceName: workspace.name,
            dbDefines: dbInfos.map((db) => ({
                id: db.id,
                name: db.title,
                icon: db.icon,
                properties: Object.values(db.properties),
            })),
        }];
    }, [apiAction, executeOAuth]);

     /**
     * get_options
     * 指定のデータベースのフィルタ項目の選択肢一覧を返す
     */
    const getOptions = (param: GetOptionsParam) => apiAction<GetOptionsResult>('get_options', param);

    /**
     * get_data
     * 指定のデータベースの最新データを取得する
     */
    const getData = (param: GetDataParam) => apiAction<GetDataResult>('get_data', param);

    /**
     * get_singledata
     */
    const getSingleData = (param: GetSingleDataParam) => apiAction<GetSingleDataResult>('get_singledata', param);

    /**
     * get_deleted
     */
    const getDeleted = (param: GetDeletedParam) => apiAction<GetDeletedResult>('get_deleted', param);

    /**
     * create_page
     */
    const createPage = (param: CreatePageParam) => apiAction<CreatePageResult>('create_page', param);

    /**
     * create_relation
     */
    const createRelation = (param: CreateRelationParam) => apiAction<CreateRelationResult>('create_relation', param);

     /**
     * remove_relation
     */
    const removeRelation = (param: RemoveRelationParam) => apiAction<void>('remove_relation', param);

    const getImage = useCallback(async (id: string) => {
        const result = await axios.post('/api/get_image', { workspaceId: getWorkspaceId(), id });
        return result.data;
    }, [getWorkspaceId]);

    return {
        executeOAuth,
        getWorkspaceList,
        getOptions,
        getData,
        getSingleData,
        getDeleted,
        createPage,
        createRelation,
        removeRelation,
        getImage,
    } 
}

