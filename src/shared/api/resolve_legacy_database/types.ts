export type ResolveLegacyDatabaseParam = { databaseId: string };

export type ResolveLegacyDatabaseResult =
    | { status: 'resolved'; dataSourceId: string }
    | { status: 'ambiguous' | 'unavailable' };
