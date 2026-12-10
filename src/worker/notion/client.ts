import { Client } from '@notionhq/client';
import { errorType } from '../logging';

export function createNotionClient(token: string) {
    return new Client({
        auth: token,
        // The SDK's default logger includes raw upstream messages.
        logger: () => {},
        fetch: async (url, init) => {
            try {
                return await fetch(url, init);
            } catch (error) {
                console.error('notion.transport_error', { errorType: errorType(error) });
                throw error;
            }
        },
    });
}
