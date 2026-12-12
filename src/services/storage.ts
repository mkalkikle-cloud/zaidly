import { mkdir, readFile, rm, writeFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '@/lib/db';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';

/** Object storage abstraction: local disk volume, any S3-compatible bucket, or PostgreSQL itself. */
export interface FileStorage {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

function safeKey(key: string): string {
  const k = key.replace(/\\/g, '/');
  if (k.includes('..') || k.startsWith('/')) throw new Error('Invalid storage key');
  return k;
}

class LocalStorage implements FileStorage {
  constructor(private root: string) {}
  private p(key: string) {
    return path.join(this.root, safeKey(key));
  }
  async put(key: string, data: Buffer): Promise<void> {
    await mkdir(path.dirname(this.p(key)), { recursive: true });
    await writeFile(this.p(key), data);
  }
  async get(key: string): Promise<Buffer> {
    return readFile(this.p(key));
  }
  async delete(key: string): Promise<void> {
    await rm(this.p(key), { force: true });
  }
  async exists(key: string): Promise<boolean> {
    return stat(this.p(key)).then(() => true).catch(() => false);
  }
}

class S3Storage implements FileStorage {
  private client: S3Client;
  constructor(private bucket: string, endpoint: string | undefined, region: string, accessKeyId: string, secretAccessKey: string) {
    this.client = new S3Client({ endpoint: endpoint || undefined, region, forcePathStyle: !!endpoint, credentials: { accessKeyId, secretAccessKey } });
  }
  async put(key: string, data: Buffer, mime: string): Promise<void> {
    await this.client.send(new PutObjectCommand({ Bucket: this.bucket, Key: safeKey(key), Body: data, ContentType: mime }));
  }
  async get(key: string): Promise<Buffer> {
    const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
    return Buffer.from(await r.Body!.transformToByteArray());
  }
  async delete(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: safeKey(key) }));
  }
  async exists(key: string): Promise<boolean> {
    return this.get(key).then(() => true).catch(() => false);
  }
}

/** Keeps file bytes in the file_blobs table — for serverless hosts with no persistent disk (Vercel). */
export class DbStorage implements FileStorage {
  async put(key: string, data: Buffer, mime: string): Promise<void> {
    const k = safeKey(key);
    const bytes = new Uint8Array(data.length);
    bytes.set(data);
    await prisma.fileBlob.upsert({ where: { key: k }, create: { key: k, mime, size: bytes.length, data: bytes }, update: { mime, size: bytes.length, data: bytes } });
  }
  async get(key: string): Promise<Buffer> {
    const row = await prisma.fileBlob.findUnique({ where: { key: safeKey(key) }, select: { data: true } });
    if (!row) throw new Error(`File not found: ${key}`);
    return Buffer.from(row.data);
  }
  async delete(key: string): Promise<void> {
    await prisma.fileBlob.deleteMany({ where: { key: safeKey(key) } });
  }
  async exists(key: string): Promise<boolean> {
    return (await prisma.fileBlob.count({ where: { key: safeKey(key) } })) > 0;
  }
}

/** Which driver is active: explicit STORAGE_DRIVER, else "db" on Vercel (no disk), else "local". */
export function storageDriver(): 'local' | 's3' | 'db' {
  const d = process.env.STORAGE_DRIVER;
  if (d === 's3' || d === 'db' || d === 'local') return d;
  return process.env.VERCEL ? 'db' : 'local';
}

let instance: FileStorage | undefined;
export function storage(): FileStorage {
  if (instance) return instance;
  const driver = storageDriver();
  if (driver === 'db') {
    instance = new DbStorage();
  } else if (driver === 's3') {
    instance = new S3Storage(process.env.S3_BUCKET!, process.env.S3_ENDPOINT, process.env.S3_REGION ?? 'auto', process.env.S3_ACCESS_KEY_ID!, process.env.S3_SECRET_ACCESS_KEY!);
  } else {
    instance = new LocalStorage(process.env.STORAGE_LOCAL_PATH ?? './storage');
  }
  return instance;
}

export function offsiteStorage(): FileStorage | null {
  if (!process.env.OFFSITE_S3_BUCKET) return null;
  return new S3Storage(process.env.OFFSITE_S3_BUCKET, process.env.OFFSITE_S3_ENDPOINT, process.env.OFFSITE_S3_REGION ?? 'auto', process.env.OFFSITE_S3_ACCESS_KEY_ID!, process.env.OFFSITE_S3_SECRET_ACCESS_KEY!);
}
