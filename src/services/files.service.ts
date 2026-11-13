import sharp from 'sharp';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { sha256 } from '@/lib/crypto';
import { Errors } from '@/lib/errors';
import { storage } from './storage';
import type { Actor } from './actor';

export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const IMAGE_TYPES = new Set(['jpeg', 'png', 'webp', 'heif', 'avif', 'gif', 'tiff']);

/** Sniff real content type from bytes (never trust the browser-supplied MIME). */
export async function sniff(buf: Buffer): Promise<{ kind: 'image' | 'pdf'; mime: string; ext: string } | null> {
  if (buf.subarray(0, 5).toString() === '%PDF-') return { kind: 'pdf', mime: 'application/pdf', ext: 'pdf' };
  try {
    const m = await sharp(buf, { failOn: 'error' }).metadata();
    if (m.format && IMAGE_TYPES.has(m.format)) return { kind: 'image', mime: `image/${m.format}`, ext: m.format };
  } catch {
    /* not an image */
  }
  return null;
}

/** Attachment (receipt photo / PDF). Images are re-encoded to WebP (strips EXIF/GPS, shrinks size). */
export async function saveAttachment(actor: Actor, buf: Buffer, originalName: string | null, allowPdf = true) {
  if (buf.length === 0) throw Errors.validation('الملف فارغ.');
  if (buf.length > MAX_UPLOAD_BYTES) throw Errors.validation('حجم الملف أكبر من 15 ميغابايت.');
  const t = await sniff(buf);
  if (!t || (t.kind === 'pdf' && !allowPdf)) throw Errors.validation('نوع الملف غير مسموح. المسموح: صور (JPG/PNG/WEBP/HEIC) أو PDF.');
  let data = buf;
  let mime = t.mime;
  let ext = t.ext;
  if (t.kind === 'image') {
    data = await sharp(buf).rotate().resize({ width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    mime = 'image/webp';
    ext = 'webp';
  }
  const id = newId();
  const d = new Date();
  const key = `files/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${id}.${ext}`;
  await storage().put(key, data, mime);
  return prisma.storedFile.create({ data: { id, storageKey: key, mime, sizeBytes: data.length, sha256: sha256(data), originalName: originalName?.slice(0, 200) ?? null, uploadedById: actor.userId } });
}

export async function readFileRecord(id: string) {
  const f = await prisma.storedFile.findUnique({ where: { id } });
  if (!f) throw Errors.notFound('الملف');
  return { meta: f, data: await storage().get(f.storageKey) };
}
