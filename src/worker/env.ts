export type WorkerEnv = {
    Variables: { requestId: string };
    Bindings: {
        NOTION_INTERNAL_KEY?: string;
        NOTION_API_CLIENT_ID?: string;
        NOTION_SECRET_KEY?: string;
        NOTION_OAUTH_REDIRECT_URL?: string;
        NOTION_SESSION_KEY?: string;
        ASSETS: { fetch(url: string): Promise<Response> };
    };
};

export function isPublicIntegration(env: WorkerEnv['Bindings']) {
    // A partial Public Integration configuration must also disable Internal fallback.
    return Boolean(import.meta.env.VITE_NOTION_API_CLIENT_ID || env.NOTION_API_CLIENT_ID || env.NOTION_SECRET_KEY || env.NOTION_SESSION_KEY);
}
