import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DEFAULT_LIBRARY, RESIZE_LIBRARIES } from '../src/libraries.js';

function integer(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

async function readCases(file) {
  const { images, sizes, qualities, repeats } = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(images) || !images.length ||
      images.some(image => typeof image?.name !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/i.test(image.name) ||
        typeof image.url !== 'string' || URL.parse(image.url)?.protocol !== 'https:') ||
      new Set(images.map(image => image.name)).size !== images.length ||
      !Array.isArray(sizes) || !sizes.length ||
      sizes.some(size => !integer(size?.width, 1, 512) || !integer(size?.height, 1, 512)) ||
      new Set(sizes.map(size => `${size.width}x${size.height}`)).size !== sizes.length ||
      !Array.isArray(qualities) || !qualities.length ||
      qualities.some(quality => !integer(quality, 1, 100)) ||
      new Set(qualities).size !== qualities.length ||
      !integer(repeats, 1, 100)) {
    throw new Error('Invalid matrix. See cases.example.json and README.md.');
  }
  return { images, sizes, qualities, repeats };
}

async function execute(endpoint, token, library, image, options, repeat, directory) {
  const experimentId = randomUUID();
  const row = {
    experimentId, library, image: image.name, repeat, ...options, startedAt: new Date().toISOString(), ok: false,
  };
  const started = performance.now();
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(30_000),
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        'x-experiment-id': experimentId,
      },
      body: JSON.stringify({ url: image.url, library, ...options }),
    });
    row.status = response.status;
    row.cfRay = response.headers.get('cf-ray');
    const content = await response.text();
    row.clientMs = performance.now() - started;
    if (!response.headers.get('content-type')?.includes('application/json')) {
      row.error = {
        code: 'non_json_response',
        message: content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300),
      };
      return row;
    }

    const result = JSON.parse(content);
    row.input = result.input;
    row.output = result.output;
    row.timings = result.timings;
    if (!response.ok || !result.ok) {
      row.error = result.error ?? { code: 'unexpected_response', message: 'Response did not report success' };
      return row;
    }

    if (result.library !== library) {
      throw new Error(`Expected library ${library}, received ${result.library ?? 'no library'}`);
    }
    if (result.requestId !== experimentId || typeof result.base64 !== 'string') {
      throw new Error('Response lacks the matching request ID or Base64');
    }
    const jpeg = Buffer.from(result.base64, 'base64');
    if (jpeg.readUInt16BE(0) !== 0xffd8 || jpeg.length !== result.output.bytes ||
        result.base64.length !== result.output.base64Bytes) {
      throw new Error('JPEG signature or reported byte counts do not match');
    }
    row.file = `${image.name}-${options.width}x${options.height}-q${options.quality}-${repeat}.jpg`;
    await writeFile(path.join(directory, row.file), jpeg);
    row.ok = true;
  } catch (error) {
    row.clientMs ??= performance.now() - started;
    row.error = { code: 'benchmark_error', message: error.message };
  }
  return row;
}

function median(rows, select) {
  const sorted = rows.map(select).filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return '';
  const middle = Math.floor(sorted.length / 2);
  const value = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return Number(value.toFixed(3));
}

function summary(rows) {
  const { library, image, width, height, quality } = rows[0];
  const successful = rows.filter(row => row.ok);
  const { input, output } = successful[0] ?? rows[0];
  return {
    library, image, width, height, quality,
    inputFormat: input?.format,
    inputWidth: input?.width,
    inputHeight: input?.height,
    outputFormat: output?.format,
    outputWidth: output?.width,
    outputHeight: output?.height,
    success: successful.length,
    failure: rows.length - successful.length,
    inputBytesMedian: median(successful, row => row.input.bytes),
    outputBytesMedian: median(successful, row => row.output.bytes),
    base64BytesMedian: median(successful, row => row.output.base64Bytes),
    fetchMsMedian: median(successful, row => row.timings.fetchMs),
    resizeMsMedian: median(successful, row => row.timings.resizeMs),
    base64MsMedian: median(successful, row => row.timings.base64Ms),
    workerMsMedian: median(successful, row => row.timings.workerMs),
    clientMsMedian: median(successful, row => row.clientMs),
  };
}

async function main() {
  const token = process.env.EXPERIMENT_TOKEN;
  if ((token ?? '').length < 32) throw new Error('Set EXPERIMENT_TOKEN (at least 32 characters).');
  const endpoint = new URL('/resize', process.env.WORKER_URL ?? 'http://127.0.0.1:8787');
  if (endpoint.username || endpoint.password || (endpoint.protocol !== 'https:' &&
      !(endpoint.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(endpoint.hostname)))) {
    throw new Error('WORKER_URL must use HTTPS or local loopback HTTP.');
  }

  const library = process.env.RESIZE_LIBRARY ?? DEFAULT_LIBRARY;
  if (!RESIZE_LIBRARIES.includes(library)) {
    throw new Error(`RESIZE_LIBRARY must be one of: ${RESIZE_LIBRARIES.join(', ')}`);
  }

  const { images, sizes, qualities, repeats } = await readCases(process.argv[2] ?? 'cases.example.json');
  await mkdir('results', { recursive: true });
  const directory = await mkdtemp(path.join('results', `${new Date().toISOString().replaceAll(':', '-')}-${library}-`));
  console.log(`Results: ${directory}`);
  const summaries = [];
  let failures = 0;
  for (const image of images) {
    for (const size of sizes) {
      for (const quality of qualities) {
        const rows = [];
        for (let repeat = 1; repeat <= repeats; repeat++) {
          const row = await execute(endpoint, token, library, image, { ...size, quality }, repeat, directory);
          rows.push(row);
          await appendFile(path.join(directory, 'runs.jsonl'), `${JSON.stringify(row)}\n`);
          console.log(image.name, `${size.width}x${size.height}`, `q${quality}`, `#${repeat}`,
            row.ok ? `${row.output.width}x${row.output.height}, ${row.output.bytes} B` : row.error);
        }
        const group = summary(rows);
        summaries.push(group);
        failures += group.failure;
      }
    }
  }
  const columns = Object.keys(summaries[0]);
  const csv = [columns.join(','), ...summaries.map(group => columns.map(key => group[key] ?? '').join(','))];
  await writeFile(path.join(directory, 'summary.csv'), `${csv.join('\n')}\n`);
  if (failures) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
