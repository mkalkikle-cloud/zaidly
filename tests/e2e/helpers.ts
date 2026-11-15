import { expect, type Locator, type Page } from '@playwright/test';

export const PASSWORD = 'Forza2026Secure';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A form control by its visible Arabic label (labels wrap their controls). */
export function field(scope: Page | Locator, label: string): Locator {
  const page = 'page' in scope ? scope.page() : scope;
  return scope.locator('label', { has: page.locator(':scope > span', { hasText: new RegExp(`^${esc(label)}`) }) });
}
export async function fill(scope: Page | Locator, label: string, value: string) {
  const input = field(scope, label).locator('input:not([type=date]):not([type=checkbox]), textarea').first();
  await input.fill(value);
}
export async function choose(scope: Page | Locator, label: string, option: string | RegExp) {
  const sel = field(scope, label).locator('select').first();
  if (typeof option === 'string') return void (await sel.selectOption({ label: option }));
  const opts = await sel.locator('option').allTextContents();
  const hit = opts.find((o) => option.test(o));
  if (!hit) throw new Error(`option ${option} not found in «${label}»: ${opts.join(' | ')}`);
  await sel.selectOption({ label: hit });
}
/** SearchSelect: type, then click the first suggestion that matches. */
export async function search(scope: Page | Locator, label: string, query: string, pickText?: string | RegExp) {
  const f = field(scope, label);
  await f.locator('input').first().fill(query);
  await f.locator('button', { hasText: pickText ?? query }).first().click();
}
export function dialog(page: Page, title?: string | RegExp): Locator {
  return title ? page.getByRole('dialog').filter({ hasText: title }) : page.getByRole('dialog');
}
export async function login(page: Page, username = 'admin', password = PASSWORD) {
  await page.goto('/login');
  await page.locator('input[autocomplete=username]').fill(username);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'دخول' }).click();
  await expect(page).toHaveURL(/dashboard/);
}
/** ISO 6346: owner+serial (10 chars) → full number with the correct check digit. */
export function containerNo(ownerSerial: string): string {
  const val = (ch: string) => {
    if (/\d/.test(ch)) return Number(ch);
    let n = ch.charCodeAt(0) - 55;
    n += Math.floor((n - 1) / 10);
    return n;
  };
  let s = 0;
  for (let i = 0; i < 10; i++) s += val(ownerSerial[i]!) * 2 ** i;
  return ownerSerial + ((s % 11) % 10);
}
export const today = () => {
  const d = new Date(new Date().toLocaleString('en-US', { timeZone: 'Africa/Tripoli' }));
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
};
