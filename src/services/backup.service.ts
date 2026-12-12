import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, readdir, rm, stat, mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { prisma } from '@/lib/db';
import { newId } from '@/lib/ids';
import { AppError, Errors } from '@/lib/errors';
import { audit } from './audit.service';
import { requireCapability, SYSTEM_ACTOR, type Actor } from './actor';
import { offsiteStorage } from './storage';
import { notifyAdmins } from './notification.service';
import { getSetting } from './settings.service';

const BACKUP_DIR = () => process.env.BACKUP_PATH ?? './backups';
const STORAGE_DIR = () => process.env.STORAGE_LOCAL_PATH ?? './storage';
const DB_URL = () => (process.env.DATABASE_OWNER_URL || process.env.DATABASE_URL)!.replace(/\?.*$/, '');

function run(cmd: string, args: string[], env: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err += d.toString()));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}: ${err.slice(-2000)}`))));
  });
}

async function sha256File(file: string): Promise<string> {
  const h = createHash('sha256');
  await new Promise<void>((res, rej) => createReadStream(file).on('data', (d) => h.update(d)).on('end', () => res()).on('error', rej));
  return h.digest('hex');
}

function stampName(kind: string) {
  const d = new Date();
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tripoli', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(d);
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? '00';
  return `zaidly-${kind.toLowerCase()}-${g('year')}${g('month')}${g('day')}-${g('hour')}${g('minute')}${g('second')}-${d.getMilliseconds()}.tar.gz`;
}

/** Full backup: pg_dump (custom format) + uploaded files, compressed into one timestamped archive. */
/** Vercel has no pg_dump and no disk: backups live in the database host's own panel (Neon), D-47. */
function assertBackupsAvailable() {
  if (process.env.VERCEL) throw new AppError('BACKUP_UNAVAILABLE', 'النسخ الاحتياطي من داخل المنظومة غير متاح على Vercel. نسخ قاعدة البيانات تُدار من لوحة Neon.', 409);
}

export async function createBackup(actor: Actor | null, kind: 'MANUAL' | 'SCHEDULED' | 'SAFETY' = 'MANUAL') {
  assertBackupsAvailable();
  if (actor && actor.roleCode !== 'SYSTEM') requireCapability(actor, 'backup.restore');
  const id = newId();
  const fileName = stampName(kind);
  await prisma.backup.create({ data: { id, kind, status: 'RUNNING', fileName, createdById: actor && actor.roleCode !== 'SYSTEM' ? actor.userId : null } });
  const work = await mkdtemp(path.join(os.tmpdir(), 'fc-backup-'));
  try {
    await mkdir(BACKUP_DIR(), { recursive: true });
    await run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--file=${path.join(work, 'db.dump')}`, DB_URL()]);
    await mkdir(STORAGE_DIR(), { recursive: true });
    const out = path.join(BACKUP_DIR(), fileName);
    await run('tar', ['-czf', out, '-C', work, 'db.dump', '-C', path.resolve(STORAGE_DIR()), '.']);
    const size = (await stat(out)).size;
    const checksum = await sha256File(out);
    let offsite: string | null = null;
    const sched = await getSetting<{ offsite?: boolean }>('backup.schedule');
    const off = offsiteStorage();
    if (off && sched?.offsite) {
      try {
        await off.put(`backups/${fileName}`, await readFile(out), 'application/gzip');
        offsite = 'OK';
      } catch (e) {
        offsite = `FAILED: ${(e as Error).message.slice(0, 200)}`;
      }
    }
    const b = await prisma.backup.update({ where: { id }, data: { status: 'SUCCESS', sizeBytes: BigInt(size), checksumSha256: checksum, finishedAt: new Date(), offsiteStatus: offsite } });
    await audit(prisma, actor ?? SYSTEM_ACTOR, { action: 'BACKUP', module: 'BACKUPS', entityType: 'Backup', entityId: id, descriptionAr: `نسخة احتياطية ${kind === 'MANUAL' ? 'يدوية' : kind === 'SCHEDULED' ? 'مجدولة' : 'وقائية قبل الاسترجاع'} (${(size / 1048576).toFixed(1)} MB)` });
    if (kind === 'SCHEDULED') await applyRetention();
    return b;
  } catch (e) {
    await prisma.backup.update({ where: { id }, data: { status: 'FAILED', error: (e as Error).message.slice(0, 2000), finishedAt: new Date() } });
    await notifyAdmins(prisma, { type: 'BACKUP_FAILED', titleAr: 'فشل النسخ الاحتياطي', bodyAr: `فشلت النسخة الاحتياطية ${kind === 'SCHEDULED' ? 'المجدولة' : ''}: ${(e as Error).message.slice(0, 200)}`, entityType: 'Backup', entityId: id });
    throw new AppError('BACKUP_FAILED', 'فشل إنشاء النسخة الاحتياطية. راجع سجل الأخطاء.', 500);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** Keep the last N scheduled daily backups and the first backup of each of the last M months. Manual/safety are kept. */
export async function applyRetention() {
  const s = await getSetting<{ keepDaily: number; keepMonthly: number }>('backup.schedule');
  const all = await prisma.backup.findMany({ where: { kind: 'SCHEDULED', status: 'SUCCESS' }, orderBy: { startedAt: 'desc' } });
  const keep = new Set(all.slice(0, s.keepDaily).map((b) => b.id));
  const months = new Map<string, string>();
  for (const b of [...all].reverse()) {
    const m = b.startedAt.toISOString().slice(0, 7);
    if (!months.has(m)) months.set(m, b.id);
  }
  [...months.values()].slice(-s.keepMonthly).forEach((id) => keep.add(id));
  for (const b of all) {
    if (keep.has(b.id)) continue;
    if (b.fileName) await rm(path.join(BACKUP_DIR(), b.fileName), { force: true });
    await prisma.backup.update({ where: { id: b.id }, data: { status: 'FAILED', error: 'حُذفت ضمن سياسة الاحتفاظ', fileName: null } });
  }
}

export async function listBackups(actor: Actor) {
  requireCapability(actor, 'backup.restore');
  const rows = await prisma.backup.findMany({ orderBy: { startedAt: 'desc' }, take: 200 });
  const last = rows.find((r) => r.status === 'SUCCESS');
  const lastFailed = rows.find((r) => r.status === 'FAILED' && r.error !== 'حُذفت ضمن سياسة الاحتفاظ');
  return { rows, health: { lastSuccessAt: last?.finishedAt ?? null, lastFailureAt: lastFailed?.finishedAt ?? null, ok: !!last && (!lastFailed || (lastFailed.startedAt < last.startedAt)) && Date.now() - (last.finishedAt?.getTime() ?? 0) < 36 * 3600 * 1000 } };
}

export async function backupFile(actor: Actor, id: string) {
  requireCapability(actor, 'backup.restore');
  const b = await prisma.backup.findUnique({ where: { id } });
  if (!b || b.status !== 'SUCCESS' || !b.fileName) throw Errors.notFound('النسخة');
  await audit(prisma, actor, { action: 'EXPORT', module: 'BACKUPS', entityType: 'Backup', entityId: id, descriptionAr: `تنزيل النسخة الاحتياطية ${b.fileName}` });
  return { path: path.join(BACKUP_DIR(), b.fileName), name: b.fileName };
}

export const RESTORE_CONFIRMATION = 'استرجاع';

/**
 * Restore (admin only, typed confirmation): automatic safety backup first, then pg_restore --clean, then files.
 * The restore itself is appended to the audit log afterwards (the safety backup keeps the newer audit trail, D-25).
 */
export async function restoreBackup(actor: Actor, id: string, confirmation: string) {
  assertBackupsAvailable();
  requireCapability(actor, 'backup.restore');
  if (confirmation.trim() !== RESTORE_CONFIRMATION) throw Errors.validation(`اكتب «${RESTORE_CONFIRMATION}» للتأكيد.`);
  const b = await prisma.backup.findUnique({ where: { id } });
  if (!b || b.status !== 'SUCCESS' || !b.fileName) throw Errors.notFound('النسخة');
  const file = path.join(BACKUP_DIR(), b.fileName);
  if ((await sha256File(file)) !== b.checksumSha256) throw new AppError('CHECKSUM', 'ملف النسخة تالف (لا يطابق البصمة).', 409);
  const safety = await createBackup(actor, 'SAFETY');
  const work = await mkdtemp(path.join(os.tmpdir(), 'fc-restore-'));
  const backupRows = await prisma.backup.findMany(); // keep the backups registry across the restore
  try {
    await run('tar', ['-xzf', file, '-C', work]);
    await run('pg_restore', ['--clean', '--if-exists', '--no-owner', '--no-privileges', '--single-transaction', `--dbname=${DB_URL()}`, path.join(work, 'db.dump')]);
    await rm(path.join(work, 'db.dump'), { force: true });
    await mkdir(STORAGE_DIR(), { recursive: true });
    for (const e of await readdir(STORAGE_DIR())) await rm(path.join(STORAGE_DIR(), e), { recursive: true, force: true });
    await run('cp', ['-a', `${work}/.`, path.resolve(STORAGE_DIR())]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  for (const r of backupRows) {
    await prisma.backup.upsert({ where: { id: r.id }, create: r, update: { status: r.status, fileName: r.fileName, sizeBytes: r.sizeBytes, checksumSha256: r.checksumSha256, finishedAt: r.finishedAt, error: r.error } });
  }
  const { clearAccountCache } = await import('./accounting/engine');
  clearAccountCache();
  await audit(prisma, actor, { action: 'RESTORE_BACKUP', module: 'BACKUPS', entityType: 'Backup', entityId: id, descriptionAr: `استرجاع النسخة ${b.fileName} (نسخة وقائية قبلها: ${safety.fileName})` });
  return { restored: b.fileName, safety: safety.fileName };
}

/** Full-data Excel export: one sheet per entity, following the Excel template layout where it exists. */
export async function exportAllData(actor: Actor) {
  requireCapability(actor, 'backup.restore');
  const { buildWorkbook, MONEY_FMT } = await import('./export.service');
  const [orders, containers, customers, payments, expenses, fines, suppliers] = await Promise.all([
    prisma.order.findMany({ where: { deletedAt: null }, include: { customer: true, container: true, status: true }, orderBy: { orderNo: 'asc' } }),
    prisma.container.findMany({ where: { deletedAt: null }, include: { shippingLine: true }, orderBy: { createdAt: 'asc' } }),
    prisma.customer.findMany({ where: { deletedAt: null }, orderBy: { customerCode: 'asc' } }),
    prisma.payment.findMany({ where: { deletedAt: null }, include: { customer: true }, orderBy: { businessDate: 'asc' } }),
    prisma.expense.findMany({ where: { deletedAt: null }, orderBy: { businessDate: 'asc' } }),
    prisma.fine.findMany({ where: { deletedAt: null }, include: { order: true, container: true }, orderBy: { businessDate: 'asc' } }),
    prisma.supplier.findMany({ where: { deletedAt: null } }),
  ]);
  const lk = new Map((await prisma.lookupItem.findMany()).map((l) => [l.id, l.labelAr]));
  const d = (x: Date | null) => (x ? x.toISOString().slice(0, 10) : '');
  await audit(prisma, actor, { action: 'EXPORT', module: 'BACKUPS', descriptionAr: 'تصدير جميع البيانات إلى Excel' });
  return buildWorkbook([
    { name: 'السيارات', columns: [
      { header: 'رقم الطلبية', key: 'orderNo' }, { header: 'تاريخ الشراء', key: 'b' }, { header: 'المزاد', key: 'c' }, { header: 'رقم اللوت', key: 'lotNo' }, { header: 'VIN', key: 'vin', width: 22 },
      { header: 'السنة', key: 'modelYear' }, { header: 'الماركة', key: 'g' }, { header: 'الموديل', key: 'modelText' }, { header: 'نوع الضرر', key: 'i' }, { header: 'الساحة / الولاية', key: 'yardLocation' },
      { header: 'سعر المزايدة $', key: 'kBid', numFmt: MONEY_FMT }, { header: 'رسوم المزاد $', key: 'lAuctionFees', numFmt: MONEY_FMT }, { header: 'سحب داخلي أمريكا $', key: 'mUsTowing', numFmt: MONEY_FMT },
      { header: 'إجمالي تكلفة أمريكا $', key: 'nUsTotal', numFmt: MONEY_FMT }, { header: 'رقم الحاوية', key: 'o' }, { header: 'حصة الشحن البحري $', key: 'pOceanShare', numFmt: MONEY_FMT },
      { header: 'قيمة CIF $', key: 'qCif', numFmt: MONEY_FMT }, { header: 'الجمارك والرسوم $', key: 'rCustoms', numFmt: MONEY_FMT }, { header: 'ميناء وتخليص $', key: 'sPort', numFmt: MONEY_FMT },
      { header: 'نقل محلي $', key: 'tLocal', numFmt: MONEY_FMT }, { header: 'إصلاح / صيانة $', key: 'uRepair', numFmt: MONEY_FMT }, { header: 'غرامات على الشركة $', key: 'companyFinesUsd', numFmt: MONEY_FMT },
      { header: 'إجمالي التكلفة $', key: 'vTotalCost', numFmt: MONEY_FMT }, { header: 'عملة الصفقة', key: 'dealCurrency' }, { header: 'سعر البيع', key: 'salePrice', numFmt: MONEY_FMT },
      { header: 'صافي سعر البيع', key: 'wNet', numFmt: MONEY_FMT }, { header: 'الربح $', key: 'xProfitUsd', numFmt: MONEY_FMT }, { header: 'هامش الربح', key: 'yMargin', numFmt: '0.00%' },
      { header: 'العميل', key: 'z' }, { header: 'حالة السيارة', key: 'aa' }, { header: 'المدفوع من العميل', key: 'abPaid', numFmt: MONEY_FMT }, { header: 'المتبقي على العميل', key: 'acRemaining', numFmt: MONEY_FMT },
      { header: 'آخر موعد دفع للمزاد', key: 'ad' }, { header: 'ملاحظات', key: 'internalNotes', width: 30 },
    ], rows: orders.map((o) => ({ ...o, b: d(o.purchaseDate), c: lk.get(o.auctionId), g: lk.get(o.makeId ?? ''), i: lk.get(o.damageTypeId ?? ''), o: o.container?.containerNo, z: o.customer?.name, aa: o.status.nameAr, ad: d(o.adAuctionDeadline) })) },
    { name: 'الشحنات', columns: [
      { header: 'رقم الحاوية', key: 'containerNo' }, { header: 'رقم الحجز', key: 'bookingNo' }, { header: 'خط الملاحة', key: 'line' }, { header: 'ميناء التحميل', key: 'pol' }, { header: 'ميناء الوصول', key: 'pod' },
      { header: 'ETD', key: 'etdS' }, { header: 'ETA', key: 'etaS' }, { header: 'تكلفة الشحن الكلية $', key: 'amountUsd', numFmt: MONEY_FMT }, { header: 'عدد السيارات', key: 'carCount' }, { header: 'حالة الشحنة', key: 'st' }, { header: 'ملاحظات', key: 'notes' },
    ], rows: containers.map((c) => ({ ...c, line: c.shippingLine?.name, pol: lk.get(c.portOfLoadingId ?? ''), pod: lk.get(c.portOfArrivalId ?? ''), etdS: d(c.etd), etaS: d(c.eta), st: lk.get(c.statusId) })) },
    { name: 'العملاء', columns: [{ header: 'الرمز', key: 'customerCode' }, { header: 'اسم العميل', key: 'name' }, { header: 'الهاتف', key: 'phone1' }, { header: 'هاتف 2', key: 'phone2' }, { header: 'المدينة', key: 'city' }, { header: 'العنوان', key: 'address' }, { header: 'ملاحظات', key: 'notes' }],
      rows: customers.map((c) => ({ ...c, city: lk.get(c.cityId ?? '') ?? c.cityText })) },
    { name: 'المدفوعات', columns: [{ header: 'الإيصال', key: 'receiptNo' }, { header: 'التاريخ', key: 'dt' }, { header: 'العميل', key: 'cust' }, { header: 'النوع', key: 'kind' }, { header: 'المبلغ', key: 'amount', numFmt: MONEY_FMT }, { header: 'العملة', key: 'currency' }, { header: 'السعر', key: 'exchangeRate' }, { header: 'بالدولار', key: 'amountUsd', numFmt: MONEY_FMT }, { header: 'طريقة الدفع', key: 'pm' }, { header: 'ملاحظات', key: 'notes' }],
      rows: payments.map((p) => ({ ...p, dt: d(p.businessDate), cust: p.customer.name, pm: lk.get(p.paymentMethodId ?? '') })) },
    { name: 'المصاريف', columns: [{ header: 'التاريخ', key: 'dt' }, { header: 'البند', key: 'cat' }, { header: 'الوصف', key: 'description', width: 30 }, { header: 'المبلغ', key: 'amount', numFmt: MONEY_FMT }, { header: 'العملة', key: 'currency' }, { header: 'بالدولار', key: 'amountUsd', numFmt: MONEY_FMT }, { header: 'ملاحظات', key: 'notes' }],
      rows: expenses.map((e) => ({ ...e, dt: d(e.businessDate), cat: lk.get(e.categoryId) })) },
    { name: 'الغرامات', columns: [{ header: 'التاريخ', key: 'dt' }, { header: 'النوع', key: 'tp' }, { header: 'السيارة/الحاوية', key: 'ref' }, { header: 'على', key: 'chargedTo' }, { header: 'المبلغ', key: 'amount', numFmt: MONEY_FMT }, { header: 'العملة', key: 'currency' }, { header: 'الحالة', key: 'status' }],
      rows: fines.map((f) => ({ ...f, dt: d(f.businessDate), tp: lk.get(f.fineTypeId), ref: f.order?.orderNo ?? f.container?.containerNo })) },
    { name: 'الموردون', columns: [{ header: 'النوع', key: 'supplierType' }, { header: 'الاسم', key: 'name' }, { header: 'الهاتف', key: 'phone' }], rows: suppliers },
  ]);
}
