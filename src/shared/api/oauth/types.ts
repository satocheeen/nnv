export type NotionOAuthStartResult = {
    authorizationUrl: string;
    state: string;
};

export type NotionWorkspace = {
    id: string;
    name: string;
};

export type NotionSessionStatus =
    | { mode: 'internal'; authenticated: boolean }
    | { mode: 'public'; authenticated: false }
    | { mode: 'public'; authenticated: true; workspace: NotionWorkspace };
