import webpWasm from '@jsquash/webp/codec/dec/webp_dec.wasm';
import { collect, ready, transform } from '@standardagents/sip';

// sip 1.0.1 uses this hook to give jSquash a precompiled module on workerd.
globalThis.__SIP_CODEC_WASM__ = { webp: webpWasm };

export async function resizeWithSip({ source, options }) {
  await ready();
  const image = transform(source, options);
  // collect() consumes the iterator before observing these promises.
  // Observe their rejections early so corrupt inputs produce a JSON error.
  image.info.catch(() => {});
  image.stats.catch(() => {});
  const { data, info } = await collect(image);
  return { data, width: info.width, height: info.height };
}
