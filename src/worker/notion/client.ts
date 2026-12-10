import { Client } from '@notionhq/client';
import { errorType } from '../logging';

export const NOTION_API_VERSION = '2026-12-01';

export function createNotionClient(token: string) {
    let subrequests = 0;
    return new Client({
        auth: token,
        notionVersion: NOTION_API_VERSION,
        retry: false,
        // The SDK's default logger includes raw upstream messages.
        logger: () => {},
        fetch: async (url, init) => {
            // Leave headroom under the 50-subrequest limit on Workers Free.
            if (++subrequests > 45) {
                console.error('notion.subrequest_budget_exceeded');
                throw new Error('Notion request budget exceeded');
            }
            try {
                return await fetch(url, init);
            } catch (error) {
                console.error('notion.transport_error', { errorType: errorType(error) });
                throw error;
            }
        },
    });
}
