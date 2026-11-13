import sharp from 'sharp';
import type { PhotoOwner, PhotoStage } from '@prisma/client';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requirePermission, type Actor } from './actor';
import { storage } from './storage';
import { MAX_UPLOAD_BYTES, sniff } from './files.service';

export const STAGES: PhotoStage[] = ['AUCTION', 'YARD', 'LOADING', 'AT_SEA_ARRIVAL', 'PORT', 'DOMESTIC', 'DELIVERY'];
export const STAGE_LABEL_AR: Record<PhotoStage, string> = {
  AUCTION: 'صور المزاد', YARD: 'الساحة', LOADING: 'التحميل في الحاوية', AT_SEA_ARRIVAL: 'في البحر / الوصول', PORT: 'الميناء', DOMESTIC: 'الشحن الداخلي', DELIVERY: 'التسليم',
};

function moduleOf(owner: PhotoOwner) {
  return owner === 'ORDER' ? 'ORDERS' : 'CONTAINERS';
}

async function assertOwner(owner: PhotoOwner, id: string) {
  const ok = owner === 'ORDER' ? await prisma.order.findFirst({ where: { id, deletedAt: null } }) : await prisma.container.findFirst({ where: { id, deletedAt: null } });
  if (!ok) throw Errors.notFound(owner === 'ORDER' ? 'الطلبية' : 'الحاوية');
}

/** Compress to WebP (max 1600px) + 400px thumbnail, strip metadata (incl. GPS). */
export async function uploadPhoto(actor: Actor, input: { ownerType: PhotoOwner; ownerId: string; stage: PhotoStage; buffer: Buffer; visibleToCustomer?: boolean }) {
  requirePermission(actor, moduleOf(input.ownerType), 'edit');
  if (!STAGES.includes(input.stage)) throw Errors.validation('مرحلة الصورة غير صالحة.');
  if (input.buffer.length > MAX_UPLOAD_BYTES) throw Errors.validation('حجم الصورة أكبر من 15 ميغابايت.');
  const t = await sniff(input.buffer);
  if (!t || t.kind !== 'image') throw Errors.validation('الملف ليس صورة صالحة.');
  await assertOwner(input.ownerType, input.ownerId);
  const img = sharp(input.buffer, { failOn: 'error' }).rotate();
  const full = await img.clone().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true });
  const thumb = await img.clone().resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 70 }).toBuffer();
  const id = newId();
  const base = `photos/${input.ownerType.toLowerCase()}/${input.ownerId}/${id}`;
  await storage().put(`${base}.webp`, full.data, 'image/webp');
  await storage().put(`${base}_t.webp`, thumb, 'image/webp');
  const count = await prisma.photo.count({ where: { ownerType: input.ownerType, ownerId: input.ownerId, deletedAt: null } });
  const p = await prisma.photo.create({
    data: {
      id, ownerType: input.ownerType, ownerId: input.ownerId, stage: input.stage, fileKey: `${base}.webp`, thumbKey: `${base}_t.webp`, width: full.info.width, height: full.info.height,
      sizeBytes: full.data.length, visibleToCustomer: input.visibleToCustomer ?? false, isMain: count === 0 && input.ownerType === 'ORDER', sortOrder: count, createdById: actor.userId,
    },
  });
  if (p.isMain) await prisma.order.update({ where: { id: input.ownerId }, data: { mainPhotoId: p.id } });
  await audit(prisma, actor, { action: 'CREATE', module: moduleOf(input.ownerType), entityType: 'Photo', entityId: p.id, descriptionAr: `رفع صورة (${STAGE_LABEL_AR[p.stage]})`, after: { ownerType: p.ownerType, ownerId: p.ownerId, stage: p.stage } });
  return p;
}

export async function updatePhoto(actor: Actor, id: string, input: { stage?: PhotoStage; visibleToCustomer?: boolean; isMain?: boolean; showOnContainerCars?: boolean; caption?: string | null }) {
  const p = await prisma.photo.findUnique({ where: { id } });
  if (!p || p.deletedAt) throw Errors.notFound('الصورة');
  requirePermission(actor, moduleOf(p.ownerType), 'edit');
  return prisma.$transaction(async (tx) => {
    if (input.isMain && p.ownerType === 'ORDER') {
      await tx.photo.updateMany({ where: { ownerType: 'ORDER', ownerId: p.ownerId, isMain: true }, data: { isMain: false } });
      await tx.order.update({ where: { id: p.ownerId }, data: { mainPhotoId: id } });
    }
    const after = await tx.photo.update({ where: { id }, data: { ...input, version: { increment: 1 }, updatedById: actor.userId } });
    await audit(tx, actor, { action: 'UPDATE', module: moduleOf(p.ownerType), entityType: 'Photo', entityId: id, descriptionAr: 'تعديل خصائص صورة', before: p, after });
    return after;
  });
}

/** Photos of an order + its container's shared photos. */
export async function listPhotos(actor: Actor, ownerType: PhotoOwner, ownerId: string) {
  requirePermission(actor, moduleOf(ownerType), 'view');
  const own = await prisma.photo.findMany({ where: { ownerType, ownerId, deletedAt: null }, orderBy: [{ isMain: 'desc' }, { sortOrder: 'asc' }, { createdAt: 'asc' }] });
  if (ownerType !== 'ORDER') return { own, shared: [] };
  const o = await prisma.order.findUnique({ where: { id: ownerId }, select: { containerId: true } });
  const shared = o?.containerId ? await prisma.photo.findMany({ where: { ownerType: 'CONTAINER', ownerId: o.containerId, deletedAt: null, showOnContainerCars: true }, orderBy: { createdAt: 'asc' } }) : [];
  return { own, shared };
}

/** Photos the customer may see on the tracking page — the ONLY source for the public gallery. */
export async function customerVisiblePhotos(orderId: string, containerId: string | null) {
  const own = await prisma.photo.findMany({ where: { ownerType: 'ORDER', ownerId: orderId, deletedAt: null, visibleToCustomer: true }, orderBy: [{ isMain: 'desc' }, { sortOrder: 'asc' }] });
  const shared = containerId ? await prisma.photo.findMany({ where: { ownerType: 'CONTAINER', ownerId: containerId, deletedAt: null, visibleToCustomer: true, showOnContainerCars: true }, orderBy: { createdAt: 'asc' } }) : [];
  return [...own, ...shared];
}

export async function readPhoto(id: string, size: 'full' | 'thumb') {
  const p = await prisma.photo.findUnique({ where: { id } });
  if (!p || p.deletedAt) throw Errors.notFound('الصورة');
  return { photo: p, data: await storage().get(size === 'thumb' ? p.thumbKey : p.fileKey) };
}
