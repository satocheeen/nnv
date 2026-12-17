import { isFullBlock } from '@notionhq/client';
import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { GetImageParam, GetImageResult } from '@/shared/api/get_image/types';
import type { WorkerEnv } from '../env';
import { inspectImage, resizeThumbnail } from '../imageResize';
import { errorType, logBackendWarning } from '../logging';
import { createNotionClient } from './client';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 16_000_000;
const MAX_SIDE = 6000;

function configuredInteger(value: string | number | undefined, fallback: number, min: number) {
    if (typeof value === 'string' && value.trim() === '') return fallback;
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= min ? number : fallback;
}

async function fetchImage(url: string) {
    if (new URL(url).protocol !== 'https:') throw new Error('Expected HTTPS for a Notion file');
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) });
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_BYTES) {
        await response.body?.cancel();
        throw new Error('Image unavailable or too large');
    }

    const chunks: Uint8Array[] = [];
    let length = 0;
    const reader = response.body.getReader();
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > MAX_BYTES) {
                await reader.cancel();
                throw new Error('Image too large');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return bytes;
}

export async function getImage(token: string, params: GetImageParam, c: Context<WorkerEnv>): Promise<GetImageResult> {
    if (typeof params?.id !== 'string' || !/^(?:[\da-f]{32}|[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i.test(params.id)
        || !Number.isSafeInteger(params.dailyCount) || params.dailyCount < 0) {
        throw new HTTPException(400, { message: 'Invalid image request' });
    }

    let limited = false;
    let attempted = false;
    let stage = 'list_blocks';
    try {
        const notion = createNotionClient(token);
        const { results } = await notion.blocks.children.list({ block_id: params.id });
        // Match the VPS: inspect the initial list of direct children and use its first image block.
        const block = results.find((block) => isFullBlock(block) && block.type === 'image');
        if (!block || !isFullBlock(block) || block.type !== 'image' || block.image.type !== 'file') {
            return { status: 'missing', limited: false, attempted: false };
        }

        stage = 'fetch';
        const bytes = await fetchImage(block.image.file.url);
        limited = bytes.byteLength >= configuredInteger(c.env.IMAGE_RESIZE_LIMIT_BYTES, 1_048_576, 1);
        stage = 'inspect';
        const { info: { width, height }, source } = await inspectImage(bytes);
        const pixels = width * height;
        limited ||= pixels >= configuredInteger(c.env.IMAGE_RESIZE_LIMIT_PIXELS, 1_000_000, 1);
        if (limited && params.dailyCount >= configuredInteger(c.env.IMAGE_RESIZE_DAILY_LIMIT, 10, 0)) {
            return { status: 'daily-limit', limited, attempted };
        }
        if (width > MAX_SIDE || height > MAX_SIDE || pixels > MAX_PIXELS) throw new Error('Image dimensions too large');

        stage = 'resize';
        attempted = limited;
        const base64 = await resizeThumbnail(source);
        return { status: 'resized', base64, limited, attempted };
    } catch (error) {
        logBackendWarning(c, 'notion.get_image_failed', { stage, errorType: errorType(error) });
        return { status: 'failed', limited, attempted };
    }
}
