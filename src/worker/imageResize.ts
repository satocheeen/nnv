import { Buffer } from 'node:buffer';
import webpWasm from '@jsquash/webp/codec/dec/webp_dec.wasm';
import { collect, inspect, ready, transform } from '@standardagents/sip';
import type { InputSource } from '@standardagents/sip';

// sip 1.0.1 uses this hook to give jSquash a precompiled module on workerd.
Object.assign(globalThis, { __SIP_CODEC_WASM__: { webp: webpWasm } });

export async function inspectImage(bytes: Uint8Array) {
    const image = await inspect(bytes);
    const { format, width, height } = image.info;
    if ((format !== 'jpeg' && format !== 'png' && format !== 'webp') || width < 1 || height < 1) {
        throw new Error('Unsupported image');
    }
    return image;
}

export async function resizeThumbnail(source: InputSource) {
    await ready();
    const image = transform(source, { width: 150, height: 150, quality: 50 });
    // collect consumes the stream before awaiting metadata. Handle corrupt input on both paths.
    void image.info.catch(() => {});
    void image.stats.catch(() => {});
    const { data } = await collect(image);
    return Buffer.from(data).toString('base64');
}
