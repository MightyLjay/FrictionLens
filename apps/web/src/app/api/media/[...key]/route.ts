// Serves stored screenshots, videos, traces, PDFs and logos behind short-lived HMAC-signed
// URLs (see signedMediaPath). S3 storage redirects to a presigned URL; local storage streams
// the file, with Range support so videos can seek.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { contentTypeFor, storage, verifyMediaSignature } from '@fl/shared/server';

export const dynamic = 'force-dynamic';

function disposition(download: string | null): Record<string, string> {
  if (!download) return {};
  const safe = download.replace(/[^\w.-]+/g, '_').slice(0, 120) || 'download';
  return { 'Content-Disposition': `attachment; filename="${safe}"` };
}

export async function GET(req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const segments = (await params).key;
  const key = segments.map(decodeURIComponent).join('/');
  const url = new URL(req.url);
  if (!verifyMediaSignature(key, url.searchParams.get('exp'), url.searchParams.get('sig'))) {
    return new Response('This link has expired or is invalid.', { status: 403 });
  }
  const download = url.searchParams.get('download');
  const driver = storage();
  const remote = await driver.presignedUrl(key, 15 * 60, download ?? undefined);
  if (remote) return Response.redirect(remote, 302);

  const file = driver.localPath(key);
  if (!file) return new Response('Not found', { status: 404 });
  let size: number;
  try {
    const info = await stat(file);
    if (!info.isFile()) return new Response('Not found', { status: 404 });
    size = info.size;
  } catch {
    return new Response('Not found', { status: 404 });
  }

  const headers: Record<string, string> = {
    'Content-Type': contentTypeFor(key),
    'Cache-Control': 'private, max-age=3600',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    ...disposition(download),
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (range && size > 0) {
    let start = range[1] ? Number(range[1]) : NaN;
    let end = range[2] ? Number(range[2]) : size - 1;
    if (Number.isNaN(start)) {
      start = Math.max(0, size - end);
      end = size - 1;
    }
    if (start >= size || end < start) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    end = Math.min(end, size - 1);
    const stream = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }
  const stream = Readable.toWeb(createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...headers, 'Content-Length': String(size) } });
}
