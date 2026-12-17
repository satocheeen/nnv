export type WorkerEnv = {
    Variables: { requestId: string };
    Bindings: {
        NOTION_INTERNAL_KEY?: string;
        NOTION_API_CLIENT_ID?: string;
        NOTION_SECRET_KEY?: string;
        NOTION_OAUTH_REDIRECT_URL?: string;
        NOTION_SESSION_KEY?: string;
        IMAGE_RESIZE_LIMIT_BYTES?: string | number;
        IMAGE_RESIZE_LIMIT_PIXELS?: string | number;
        IMAGE_RESIZE_DAILY_LIMIT?: string | number;
        ASSETS: { fetch(url: string): Promise<Response> };
    };
};

export function isPublicIntegration(env: WorkerEnv['Bindings']) {
    // A partial Public Integration configuration must also disable Internal fallback.
    return Boolean(env.NOTION_API_CLIENT_ID || env.NOTION_SECRET_KEY || env.NOTION_SESSION_KEY);
}
