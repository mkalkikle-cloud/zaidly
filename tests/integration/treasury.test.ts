import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { prisma } from '@/lib/db';
import { postEntry, balanceByKey, trialBalance } from '@/services/accounting/engine';
import { createCashAccount, listCashAccounts, saveTransfer, cashBook } from '@/services/treasury.service';
import type { Actor } from '@/services/actor';

let admin: Actor;
let lydBox = '';
let usdBox = '';

async function inject(cashId: string, amount: string, currency: 'USD' | 'LYD', rate: string, date: string) {
  const ca = await prisma.cashAccount.findUniqueOrThrow({ where: { id: cashId } });
  const usd = currency === 'USD' ? amount : (Number(amount) / Number(rate)).toFixed(2);
  await prisma.$transaction((tx) => postEntry(tx, admin, 'TEST_CAPITAL', null, { businessDate: date, descriptionAr: 'رأس مال', lines: [
    { account: { id: ca.glAccountId }, debit: usd, currency, amountOriginal: amount, rate, cashAccountId: cashId },
    { account: 'CAPITAL', credit: usd, currency, amountOriginal: amount, rate }] }));
}

describe('treasury: boxes, banks, exchange', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    lydBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'LYD' } })).id;
    usdBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'USD' } })).id;
    await inject(lydBox, '6500.00', 'LYD', '6.5', '2026-01-02');
    await inject(lydBox, '7000.00', 'LYD', '7', '2026-01-03');
    await inject(usdBox, '500.00', 'USD', '6.5', '2026-01-03');
  });

  it('LYD box keeps native balance and USD carrying value', async () => {
    const l = (await listCashAccounts()).find((a) => a.id === lydBox)!;
    expect(l.balanceNative).toBe('13500.00');
    expect(l.balanceUsd).toBe('2000.00');
  });

  it('selling LYD for USD realizes FX gain at average cost', async () => {
    // avg cost 2000/13500; 6750 LYD carries 1000 USD; received 1050 → gain 50
    await saveTransfer(admin, { fromCashAccountId: lydBox, toCashAccountId: usdBox, businessDate: '2026-01-10', fromAmount: '6750', toAmount: '1050' });
    expect((await balanceByKey(prisma, 'FX_GAIN')).toFixed(2)).toBe('-50.00');
    const accs = await listCashAccounts();
    expect(accs.find((a) => a.id === lydBox)!.balanceNative).toBe('6750.00');
    expect(accs.find((a) => a.id === lydBox)!.balanceUsd).toBe('1000.00');
    expect(accs.find((a) => a.id === usdBox)!.balanceNative).toBe('1550.00');
  });

  it('selling LYD below cost realizes FX loss', async () => {
    await saveTransfer(admin, { fromCashAccountId: lydBox, toCashAccountId: usdBox, businessDate: '2026-01-11', fromAmount: '675', toAmount: '90' });
    expect((await balanceByKey(prisma, 'FX_LOSS')).toFixed(2)).toBe('10.00');
  });

  it('buying LYD with USD has no FX difference', async () => {
    const before = (await balanceByKey(prisma, 'FX_GAIN')).toFixed(2);
    await saveTransfer(admin, { fromCashAccountId: usdBox, toCashAccountId: lydBox, businessDate: '2026-01-12', fromAmount: '100', toAmount: '720' });
    expect((await balanceByKey(prisma, 'FX_GAIN')).toFixed(2)).toBe(before);
  });

  it('rejects transfers exceeding the balance', async () => {
    await expect(saveTransfer(admin, { fromCashAccountId: usdBox, toCashAccountId: lydBox, businessDate: '2026-01-12', fromAmount: '999999', toAmount: '1' })).rejects.toThrow(/غير كافٍ/);
  });

  it('bank accounts per currency, transfer with fee; box balances equal ledger', async () => {
    const bank = await createCashAccount(admin, { kind: 'BANK', nameAr: 'مصرف الجمهورية - دولار', currency: 'USD', bankName: 'مصرف الجمهورية' });
    await saveTransfer(admin, { fromCashAccountId: usdBox, toCashAccountId: bank.id, businessDate: '2026-01-13', fromAmount: '400', feeAmount: '5' });
    const accs = await listCashAccounts();
    expect(accs.find((a) => a.id === bank.id)!.balanceNative).toBe('400.00');
    expect((await balanceByKey(prisma, 'BANK_FEES')).toFixed(2)).toBe('5.00');
    const book = await cashBook(admin, usdBox);
    expect(book.closing).toBe(accs.find((a) => a.id === usdBox)!.balanceNative);
    expect((await trialBalance(prisma)).balanced).toBe(true);
  });
});
