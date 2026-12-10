import { Client } from '@notionhq/client';

export function createNotionClient(token: string) {
    return new Client({
        auth: token,
        fetch: (url, init) => fetch(url, init),
    });
}
