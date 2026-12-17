import { ImageConverter } from 'wasm-image-optimization/workerd';

let converterPromise;

export function isAnimatedWebp(bytes) {
  if (bytes.length < 21) return false;
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The VP8X flags byte follows the RIFF and chunk headers.
  return header.getUint32(12) === 0x56503858 && (header.getUint8(20) & 0x02) !== 0;
}

export async function resizeWithWasmImageOptimization({ original, info, options }) {
  // Share initialization across requests in this isolate.
  converterPromise ??= ImageConverter.create().catch(error => {
    converterPromise = undefined;
    throw error;
  });
  const converter = await converterPromise;
  // At least one source dimension is this long, including after EXIF rotation.
  // Capping both bounds here prevents the native contain mode from upscaling.
  const longestSide = Math.max(info.width, info.height);
  const { data, width, height } = await converter.optimizeImage({
    image: original,
    width: Math.min(options.width, longestSide),
    height: Math.min(options.height, longestSide),
    fit: 'contain',
    format: 'jpeg',
    quality: options.quality,
  });
  return { data, width, height };
}
