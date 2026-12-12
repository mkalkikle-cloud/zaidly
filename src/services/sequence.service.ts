import { prisma, type Tx } from '@/lib/db';
import { newId } from '@/lib/ids';

/**
 * Gapless per-type per-year counters. The row is locked (SELECT … FOR UPDATE semantics via upsert+update in the
 * same transaction), so concurrent transactions serialize and a rolled-back transaction never consumes a number.
 */
export async function nextNumber(tx: Tx, docType: string, year: number): Promise<number> {
  await tx.$executeRaw`INSERT INTO "document_sequences" ("docType", "year", "lastNumber") VALUES (${docType}, ${year}, 0) ON CONFLICT DO NOTHING`;
  const rows = await tx.$queryRaw<Array<{ lastNumber: number }>>`
    UPDATE "document_sequences" SET "lastNumber" = "lastNumber" + 1 WHERE "docType" = ${docType} AND "year" = ${year} RETURNING "lastNumber"`;
  return rows[0]!.lastNumber;
}

export const DOC_PREFIX: Record<string, { prefix: string; pad: number }> = {
  ORDER: { prefix: 'ZL', pad: 4 },
  RECEIPT: { prefix: 'RC', pad: 5 },
  INVOICE: { prefix: 'INV', pad: 5 },
  PROFORMA: { prefix: 'PF', pad: 5 },
  DELIVERY_NOTE: { prefix: 'DN', pad: 5 },
  STATEMENT: { prefix: 'ST', pad: 5 },
  MANIFEST: { prefix: 'MF', pad: 5 },
  JOURNAL: { prefix: 'JV', pad: 6 },
  CUSTOMER: { prefix: 'C', pad: 5 },
  SUPPLIER_PAYMENT: { prefix: 'SP', pad: 5 },
  WEB_REQUEST: { prefix: 'WR', pad: 5 },
};

export function formatDocNo(docType: string, year: number, n: number): string {
  const p = DOC_PREFIX[docType]!;
  if (docType === 'CUSTOMER') return `${p.prefix}-${String(n).padStart(p.pad, '0')}`;
  return `${p.prefix}-${year}-${String(n).padStart(p.pad, '0')}`;
}

export async function nextDocNo(tx: Tx, docType: string, year: number): Promise<string> {
  const y = docType === 'CUSTOMER' ? 0 : year;
  return formatDocNo(docType, year, await nextNumber(tx, docType, y));
}

/** Register a printed/issued document number (invoices, receipts, …) — kept forever, cancellable, never reused. */
export async function issueDocument(tx: Tx, docType: string, year: number, entityType: string, entityId: string, issuedById: string | null) {
  const existing = await tx.issuedDocument.findFirst({ where: { docType, entityType, entityId, status: 'ACTIVE' } });
  if (existing) return { doc: existing, reprint: true };
  const n = await nextNumber(tx, docType, year);
  const doc = await tx.issuedDocument.create({
    data: { id: newId(), docType, year, number: n, displayNo: formatDocNo(docType, year, n), entityType, entityId, issuedById },
  });
  return { doc, reprint: false };
}

export { prisma };
