export type GetImageParam = { id: string; dailyCount: number };

// attempted records a resize attempt that is subject to the daily limit.
export type GetImageResult =
    | { status: 'resized'; base64: string; limited: boolean; attempted: boolean }
    | { status: 'missing'; limited: false; attempted: false }
    | { status: 'daily-limit'; limited: true; attempted: false }
    | { status: 'failed'; limited: boolean; attempted: boolean };
