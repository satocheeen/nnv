import { timingSafeEqual } from 'node:crypto';
import { inspect } from '@standardagents/sip';
import { DEFAULT_LIBRARY, RESIZE_LIBRARIES } from './libraries.js';
import { resizeWithSip } from './resize/sip.js';
import { isAnimatedWebp, resizeWithWasmImageOptimization } from './resize/wasm-image-optimization.js';

const resizeWith = {
  sip: resizeWithSip,
  'wasm-image-optimization': resizeWithWasmImageOptimization,
};

const MAX_REQUEST_BYTES = 8 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 16_000_000;
const MAX_IMAGE_SIDE = 6000;
const FETCH_TIMEOUT_MS = 10_000;
const INPUT_FORMATS = new Set(['jpeg', 'png', 'webp']);
const encoder = new TextEncoder();

class RequestError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function authorized(request, token) {
  const actual = encoder.encode(request.headers.get('authorization') ?? '');
  const expected = encoder.encode(`Bearer ${token}`);
  return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
}

async function readBytes(message, maxBytes, tooLarge) {
  if (!message.body) return new Uint8Array();
  if (Number(message.headers.get('content-length')) > maxBytes) {
    await message.body.cancel();
    throw tooLarge;
  }

  const chunks = [];
  let length = 0;
  for await (const chunk of message.body) {
    length += chunk.byteLength;
    if (length > maxBytes) throw tooLarge;
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

function integer(value, fallback, max, key) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1 || value > max) {
    throw new RequestError(400, 'invalid_parameter', `${key} must be an integer from 1 to ${max}`);
  }
  return value;
}

async function parseRequest(request, origins) {
  const bytes = await readBytes(
    request, MAX_REQUEST_BYTES, new RequestError(413, 'request_too_large', 'Request exceeds 8 KiB'),
  );
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new RequestError(400, 'invalid_json', 'Expected a JSON object');
  }

  const url = typeof body?.url === 'string' ? URL.parse(body.url) : null;
  if (!url) throw new RequestError(400, 'invalid_url', 'Expected an absolute image URL');
  if (url.protocol !== 'https:' || url.username || url.password || !origins.includes(url.origin)) {
    throw new RequestError(403, 'origin_denied', 'Image URL must use an allowed HTTPS origin');
  }

  const library = body.library === undefined ? DEFAULT_LIBRARY : body.library;
  if (!RESIZE_LIBRARIES.includes(library)) {
    throw new RequestError(400, 'invalid_parameter', `library must be one of: ${RESIZE_LIBRARIES.join(', ')}`);
  }

  return {
    url,
    library,
    options: {
      width: integer(body.width, 100, 512, 'width'),
      height: integer(body.height, 100, 512, 'height'),
      quality: integer(body.quality, 50, 100, 'quality'),
    },
  };
}

async function fetchImage(url) {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { redirect: 'manual', signal, cache: 'no-store' });
    if (!response.ok) {
      await response.body?.cancel();
      throw new RequestError(502, 'upstream_status', `Image server returned HTTP ${response.status}`);
    }
    return await readBytes(
      response, MAX_IMAGE_BYTES, new RequestError(413, 'image_too_large', 'Image exceeds 8 MiB'),
    );
  } catch (error) {
    if (error instanceof RequestError) throw error;
    if (signal.aborted) throw new RequestError(504, 'fetch_timeout', 'Image fetch exceeded 10 seconds');
    throw new RequestError(502, 'fetch_failed', 'Image fetch failed');
  }
}

export default {
  async fetch(request, env) {
    const started = performance.now();
    const suppliedId = request.headers.get('x-experiment-id');
    const requestId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(suppliedId ?? '')
      ? suppliedId : crypto.randomUUID();
    const timings = {};
    let input;
    let library;
    let options;

    function respond(status, result) {
      return Response.json(
        { ...result, requestId, library, options, input, timings: { ...timings, workerMs: performance.now() - started } },
        { status, headers: { 'cache-control': 'no-store', 'x-experiment-id': requestId } },
      );
    }

    try {
      if (new URL(request.url).pathname !== '/resize') {
        throw new RequestError(404, 'not_found', 'Use POST /resize');
      }
      if (request.method !== 'POST') {
        throw new RequestError(405, 'method_not_allowed', 'Use POST /resize');
      }

      const origins = (env.IMAGE_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean);
      if ((env.EXPERIMENT_TOKEN ?? '').length < 32 || origins.length === 0) {
        throw new RequestError(503, 'not_configured', 'Experiment access is not configured');
      }
      if (!authorized(request, env.EXPERIMENT_TOKEN)) {
        throw new RequestError(401, 'unauthorized', 'A valid Bearer token is required');
      }

      const parameters = await parseRequest(request, origins);
      options = parameters.options;
      library = parameters.library;
      console.log({ event: 'image_resize_started', experimentId: requestId, library });

      const fetchStarted = performance.now();
      let original;
      try {
        original = await fetchImage(parameters.url);
      } finally {
        timings.fetchMs = performance.now() - fetchStarted;
      }

      input = { bytes: original.byteLength };
      const resizeStarted = performance.now();
      let resized;
      try {
        const { info, source } = await inspect(original).catch(error => {
          if (error.message === 'Unsupported image format') {
            throw new RequestError(415, 'unsupported_format', error.message);
          }
          throw error;
        });
        input = { ...info, bytes: original.byteLength };
        if (!INPUT_FORMATS.has(info.format)) {
          throw new RequestError(415, 'unsupported_format', 'Input must be JPEG, PNG, or WebP');
        }
        const { width, height } = info;
        if (width < 1 || height < 1) {
          throw new RequestError(422, 'invalid_dimensions', 'Image dimensions could not be read');
        }
        if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
          throw new RequestError(413, 'image_dimensions_too_large', 'Image limit is 6000 px per side and 16 MP');
        }
        const scale = Math.min(1, options.width / width, options.height / height);
        if (Math.round(Math.min(width, height) * scale) === 0) {
          throw new RequestError(422, 'output_too_narrow', 'Increase the output box for this aspect ratio');
        }

        if (library === 'wasm-image-optimization' && info.format === 'webp' && isAnimatedWebp(original)) {
          throw new RequestError(415, 'animated_webp_not_supported', 'Animated WebP is disabled for this library');
        }
        resized = await resizeWith[library]({ original, info, source, options });
      } finally {
        timings.resizeMs = performance.now() - resizeStarted;
      }

      const base64Started = performance.now();
      const base64 = new Uint8Array(resized.data).toBase64();
      timings.base64Ms = performance.now() - base64Started;
      return respond(200, {
        ok: true,
        output: {
          format: 'jpeg',
          mimeType: 'image/jpeg',
          width: resized.width,
          height: resized.height,
          bytes: resized.data.byteLength,
          base64Bytes: base64.length,
        },
        base64,
      });
    } catch (error) {
      if (error instanceof RequestError) {
        return respond(error.status, { ok: false, error: { code: error.code, message: error.message } });
      }
      return respond(422, {
        ok: false,
        error: { code: 'resize_failed', message: error instanceof Error ? error.message : 'Image processing failed' },
      });
    }
  },
};
