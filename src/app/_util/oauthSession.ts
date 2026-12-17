const oauthSessionKey = 'nnv-notion-oauth';

export type OAuthRedirectState = {
    state: 'select-database';
    datasetId: string;
};

export function saveOAuthSession(state: string, resume?: OAuthRedirectState) {
    sessionStorage.setItem(oauthSessionKey, JSON.stringify({ state, resume }));
}

export function consumeOAuthSession(state: string | null) {
    if (!state) return;
    const value = sessionStorage.getItem(oauthSessionKey);
    if (!value) return;
    const pending = JSON.parse(value) as { state: string; resume?: OAuthRedirectState } | null;
    if (pending?.state !== state) return;
    sessionStorage.removeItem(oauthSessionKey);
    return pending;
}
