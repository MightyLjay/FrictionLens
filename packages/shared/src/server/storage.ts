// Media storage: S3-compatible (MinIO locally, R2/S3 in production) or the local disk.
// Database rows store keys; the web app hands out short-lived signed /api/media URLs.
import { createHmac } from 'node:crypto';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { derivedKey, safeEqual } from './crypto';
import { env } from './env';
import { fromRepoRoot } from './paths';

export interface StorageDriver {
  readonly kind: 's3' | 'local';
  put(key: string, body: Buffer | Uint8Array | string, contentType: string): Promise<void>;
  putFile(key: string, filePath: string, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer | null>;
  delete(key: string): Promise<void>;
  deletePrefix(prefix: string): Promise<number>;
  /** S3: presigned GET URL. Local: null (the web app streams the file from localPath). */
  presignedUrl(key: string, expiresInSeconds: number, downloadName?: string): Promise<string | null>;
  localPath(key: string): string | null;
}

export function assertStorageKey(key: string): void {
  if (!/^[A-Za-z0-9][A-Za-z0-9/_.-]{0,500}$/.test(key) || key.includes('..') || key.includes('//')) {
    throw new Error(`Invalid storage key: ${key}`);
  }
}

class LocalStorage implements StorageDriver {
  readonly kind = 'local' as const;
  constructor(private readonly root: string) {}

  localPath(key: string): string {
    assertStorageKey(key);
    return path.join(this.root, ...key.split('/'));
  }

  async put(key: string, body: Buffer | Uint8Array | string, _contentType?: string): Promise<void> {
    const file = this.localPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, body);
  }

  async putFile(key: string, filePath: string, contentType?: string): Promise<void> {
    await this.put(key, await readFile(filePath), contentType);
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      return await readFile(this.localPath(key));
    } catch {
      return null;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.localPath(key), { force: true });
  }

  async deletePrefix(prefix: string): Promise<number> {
    const clean = prefix.replace(/\/+$/, '');
    assertStorageKey(clean);
    const dir = path.join(this.root, ...clean.split('/'));
    let count = 0;
    try {
      const info = await stat(dir);
      if (info.isDirectory()) {
        count = (await readdir(dir, { recursive: true })).length;
        await rm(dir, { recursive: true, force: true });
      }
    } catch {
      return 0;
    }
    return count;
  }

  async presignedUrl(): Promise<string | null> {
    return null;
  }
}

class S3Storage implements StorageDriver {
  readonly kind = 's3' as const;
  private readonly client: S3Client;
  constructor(private readonly bucket: string) {
    const e = env();
    this.client = new S3Client({
      region: e.S3_REGION,
      endpoint: e.S3_ENDPOINT || undefined,
      forcePathStyle: e.S3_FORCE_PATH_STYLE,
      credentials:
        e.S3_ACCESS_KEY_ID && e.S3_SECRET_ACCESS_KEY
          ? { accessKeyId: e.S3_ACCESS_KEY_ID, secretAccessKey: e.S3_SECRET_ACCESS_KEY }
          : undefined,
    });
  }

  localPath(): null {
    return null;
  }

  async put(key: string, body: Buffer | Uint8Array | string, contentType: string): Promise<void> {
    assertStorageKey(key);
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: key, Body: body, ContentType: contentType }));
  }

  async putFile(key: string, filePath: string, contentType: string): Promise<void> {
    await this.put(key, await readFile(filePath), contentType);
  }

  async get(key: string): Promise<Buffer | null> {
    assertStorageKey(key);
    try {
      const res = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!res.Body) return null;
      return Buffer.from(await res.Body.transformToByteArray());
    } catch (err) {
      if ((err as { name?: string }).name === 'NoSuchKey') return null;
      throw err;
    }
  }

  async delete(key: string): Promise<void> {
    assertStorageKey(key);
    await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: [{ Key: key }] } }));
  }

  async deletePrefix(prefix: string): Promise<number> {
    let deleted = 0;
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      const keys = (page.Contents ?? []).map((o) => ({ Key: o.Key! })).filter((o) => o.Key);
      if (keys.length) {
        await this.client.send(new DeleteObjectsCommand({ Bucket: this.bucket, Delete: { Objects: keys } }));
        deleted += keys.length;
      }
      token = page.IsTruncated ? page.NextContinuationToken : undefined;
    } while (token);
    return deleted;
  }

  async presignedUrl(key: string, expiresInSeconds: number, downloadName?: string): Promise<string> {
    assertStorageKey(key);
    return getSignedUrl(
      this.client,
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ResponseContentDisposition: downloadName ? `attachment; filename="${downloadName.replace(/"/g, '')}"` : undefined,
      }),
      { expiresIn: expiresInSeconds },
    );
  }
}

let driver: StorageDriver | null = null;

export function storage(): StorageDriver {
  if (!driver) {
    const e = env();
    driver = e.STORAGE_DRIVER === 'local' ? new LocalStorage(fromRepoRoot(e.LOCAL_STORAGE_DIR)) : new S3Storage(e.S3_BUCKET);
  }
  return driver;
}

/** For tests. */
export function setStorageDriver(d: StorageDriver | null): void {
  driver = d;
}

export function createLocalStorage(root: string): StorageDriver {
  return new LocalStorage(root);
}

export const storageKeys = {
  orgPrefix: (orgId: string) => `orgs/${orgId}/`,
  runPrefix: (orgId: string, runId: string) => `orgs/${orgId}/runs/${runId}/`,
  stepScreenshot: (orgId: string, runId: string, index: number) =>
    `orgs/${orgId}/runs/${runId}/steps/${String(index).padStart(3, '0')}.jpg`,
  video: (orgId: string, runId: string) => `orgs/${orgId}/runs/${runId}/video.webm`,
  trace: (orgId: string, runId: string) => `orgs/${orgId}/runs/${runId}/trace.zip`,
  reportPdf: (orgId: string, reportId: string) => `orgs/${orgId}/reports/${reportId}.pdf`,
  logo: (orgId: string, ext: string) => `orgs/${orgId}/branding/logo.${ext}`,
};

export const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  svg: 'image/svg+xml',
  webp: 'image/webp',
  webm: 'video/webm',
  zip: 'application/zip',
  pdf: 'application/pdf',
};

export function contentTypeFor(key: string): string {
  const ext = key.split('.').pop()?.toLowerCase() ?? '';
  return CONTENT_TYPES[ext] ?? 'application/octet-stream';
}

function mediaSignature(key: string, exp: number): string {
  return createHmac('sha256', derivedKey('media')).update(`${key}\n${exp}`).digest('base64url');
}

/**
 * A relative, signed URL for a stored object, valid for at least `ttlSeconds`.
 * Expiry is rounded up to the hour so URLs stay stable (and cacheable) across page loads.
 */
export function signedMediaPath(key: string, opts: { ttlSeconds?: number; download?: string } = {}): string {
  assertStorageKey(key);
  const ttl = opts.ttlSeconds ?? 6 * 3600;
  const exp = Math.ceil((Date.now() / 1000 + ttl) / 3600) * 3600;
  const params = new URLSearchParams({ exp: String(exp), sig: mediaSignature(key, exp) });
  if (opts.download) params.set('download', opts.download);
  return `/api/media/${key.split('/').map(encodeURIComponent).join('/')}?${params.toString()}`;
}

export function verifyMediaSignature(key: string, exp: string | null, sig: string | null): boolean {
  if (!exp || !sig) return false;
  const expiry = Number(exp);
  if (!Number.isFinite(expiry) || expiry < Date.now() / 1000) return false;
  try {
    assertStorageKey(key);
  } catch {
    return false;
  }
  return safeEqual(mediaSignature(key, expiry), sig);
}
