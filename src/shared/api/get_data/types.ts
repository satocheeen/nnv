import type { DbDefineWithRelation, Relation } from "@/app/_types/types";

/**
 * get_data
 * 指定のデータベースの最新データを取得する
 */
export type GetDataParam = {
    dbDefine: DbDefineWithRelation;
    nextCursor?: string;
    pageSize?: number;
    queryPropertyIds?: string[];
}
export type GetDataResult = {
    items: GetDataItem[];
    hasMore: boolean;
    nextCursor: string | null;
    limitExceeded: boolean;
}
export type GetDataItem = {
    id: string;
    name: string;
    filterPropertyValue: {[propertyId: string]: string[]};
    urlPropertyValue: {[propertyId: string]: string};
    // image?: string;
    // imageBase64?: string;
    url: string;
    lastEditedTime: string;
    relations: Relation[];
    hasMoreRelations: boolean;
}
