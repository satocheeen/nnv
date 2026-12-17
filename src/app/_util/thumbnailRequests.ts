import axios from 'axios';
import type { GetImageResult } from '@/shared/api/get_image/types';

const usageKey = 'nnvImageResizeUsage';
let usage = { day: '', count: 0 };
let queue = Promise.resolve();

export function thumbnailDay(date = new Date()) {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

export function serializeThumbnail(work: () => Promise<void>) {
    const next = queue.then(() => navigator.locks ? navigator.locks.request(usageKey, work) : work());
    queue = next.catch(() => {});
    return next;
}

function readCount(day: string) {
    if (usage.day !== day) usage = { day, count: 0 };
    try {
        const saved = JSON.parse(localStorage.getItem(usageKey) ?? 'null');
        if (saved?.day === day && Number.isSafeInteger(saved.count) && saved.count >= 0) {
            usage.count = Math.max(saved.count, usage.count);
        }
    } catch {
        // Keep counting in this tab if browser storage is unavailable.
    }
    return usage.count;
}

function countAttempt(day: string, count: number) {
    if (thumbnailDay() !== day) return;
    usage = { day, count: Math.min(count + 1, Number.MAX_SAFE_INTEGER) };
    try {
        localStorage.setItem(usageKey, JSON.stringify(usage));
    } catch {
        // The in-memory count still applies to the next request in this tab.
    }
}

export async function requestThumbnail(workspaceId: string, id: string, day: string): Promise<GetImageResult | 'authentication' | undefined> {
    const dailyCount = readCount(day);
    try {
        const response = await axios.post<GetImageResult>('/api/get_image', { workspaceId, params: { id, dailyCount } }, {
            timeout: 25_000,
            validateStatus: () => true,
        });
        if ([401, 403, 409].includes(response.status)) return 'authentication';
        const result = response.data;
        if (response.status === 200 && typeof result?.limited === 'boolean' && typeof result.attempted === 'boolean'
            && (result.status === 'failed' || result.status === 'missing' || result.status === 'daily-limit'
                || (result.status === 'resized' && typeof result.base64 === 'string' && result.base64.length > 0))) {
            if (result.limited && result.attempted) countAttempt(day, dailyCount);
            return result;
        }
        // Cloudflare may stop the Worker before it can return the classification.
        if (response.status >= 500 || response.status === 200) countAttempt(day, dailyCount);
    } catch {
        countAttempt(day, dailyCount);
    }
}
