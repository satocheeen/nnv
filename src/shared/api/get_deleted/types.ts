import type { DbDefine } from '@/app/_types/types';

export type GetDeletedParam = {
    dbDefine: DbDefine;
    existIds: string[];
    nextCursor?: string;
};

export type GetDeletedResult = {
    // While nextCursor is set, these are candidates rather than confirmed deletions.
    missingIds: string[];
    nextCursor: string | null;
    limitExceeded: boolean;
};
