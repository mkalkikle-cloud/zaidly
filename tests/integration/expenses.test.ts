import { beforeAll, describe, expect, it } from 'vitest';
import { freshDatabase } from '../helpers/db';
import { makeUser } from '../helpers/actors';
import { lookup } from '../helpers/fixtures';
import { prisma } from '@/lib/db';
import { createExpense } from '@/services/expenses.service';
import { balanceByKey, trialBalance } from '@/services/accounting/engine';
import type { Actor } from '@/services/actor';

let admin: Actor;
let lydBox = '';

describe('general expenses', () => {
  beforeAll(async () => {
    await freshDatabase();
    admin = await makeUser('ADMIN');
    lydBox = (await prisma.cashAccount.findFirstOrThrow({ where: { currency: 'LYD' } })).id;
  });

  it('posts Dr expense / Cr box at the frozen rate', async () => {
    const rent = await lookup('EXPENSE_CATEGORY', 'إيجار');
    await createExpense(admin, { businessDate: '2026-11-01', categoryId: rent.id, description: 'إيجار المعرض', amount: '6500', currency: 'LYD', exchangeRate: '6.5', cashAccountId: lydBox });
    expect((await balanceByKey(prisma, 'EXP_RENT')).toFixed(2)).toBe('1000.00');
    expect((await trialBalance(prisma)).balanced).toBe(true);
  });

  it('salaries cannot be booked as a plain expense (clear 422, not a server error)', async () => {
    const sal = await lookup('EXPENSE_CATEGORY', 'رواتب');
    await expect(createExpense(admin, { businessDate: '2026-11-01', categoryId: sal.id, description: 'رواتب', amount: '1000', currency: 'LYD', exchangeRate: '6.5', cashAccountId: lydBox }))
      .rejects.toMatchObject({ status: 422, messageAr: expect.stringMatching(/مسير الرواتب/) });
  });
});
