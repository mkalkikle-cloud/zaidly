import { prisma } from '@/lib/db';
import type { Actor } from '@/services/actor';
import { createContainer } from '@/services/containers.service';
import { createOrder, addCost } from '@/services/orders.service';

export async function lookup(listType: string, labelAr: string) {
  return prisma.lookupItem.findFirstOrThrow({ where: { listType, labelAr } });
}
export async function supplier(name: string) {
  return prisma.supplier.findFirstOrThrow({ where: { name } });
}
export async function containerStatus(code: string) {
  return prisma.lookupItem.findFirstOrThrow({ where: { listType: 'CONTAINER_STATUS', code } });
}

let vinSeq = 0;
/** Valid-format, unique VINs that do not start with 1–5 (no check-digit warning). */
export function vin(): string {
  vinSeq++;
  return `WDB${String(Date.now() % 1e8).padStart(8, '0')}${String(vinSeq).padStart(6, '0')}`.slice(0, 17).replace(/[IOQ]/g, 'A');
}

export async function makeContainer(actor: Actor, no: string, total: string, extra: Partial<Parameters<typeof createContainer>[1]> = {}) {
  const r = await createContainer(actor, {
    containerNo: no, shippingLineSupplierId: (await supplier('Maersk')).id, statusId: (await containerStatus('BOOKED')).id, totalShippingCost: total, currency: 'USD',
    allocationMethod: 'EQUAL', costBusinessDate: '2026-11-01', exchangeRate: '6.5', ...extra,
  });
  return r.container;
}

/** The §20.2 golden car. */
export async function goldenOrder(admin: Actor, opts: { customerId?: string; containerId?: string; lot?: string; vin?: string } = {}) {
  const auction = await lookup('AUCTION', 'Copart');
  const make = await lookup('MAKE', 'Honda');
  const r = await createOrder(admin, {
    purchaseDate: '2026-10-15', auctionId: auction.id, lotNo: opts.lot ?? '12345678', vin: opts.vin ?? '1HGCV1F30LA000000', modelYear: 2020, makeId: make.id, modelText: 'Accord',
    damageTypeId: (await lookup('DAMAGE_TYPE', 'Front End')).id, yardLocation: 'Houston TX', containerId: opts.containerId ?? null, customerId: opts.customerId ?? null,
    dealCurrency: 'USD', salePrice: '11500', costs: { k: '4200', l: '1050', m: '350' },
  });
  const o = r.order;
  const other = (await prisma.supplier.findFirst({ where: { supplierType: 'OTHER' } }))!;
  for (const [type, amt] of [['PORT_CLEARANCE', '400'], ['LOCAL_TRANSPORT', '150'], ['REPAIR', '800']] as const) {
    await addCost(admin, o.id, { costType: type, businessDate: '2026-10-15', amount: amt, currency: 'USD', exchangeRate: '6.5', settlement: 'PAYABLE', supplierId: other.id, cashAccountId: null, description: null });
  }
  return prisma.order.findUniqueOrThrow({ where: { id: o.id } });
}
